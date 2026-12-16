import { DatabaseSync } from "node:sqlite";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import fs from "node:fs";
import pg from "pg";
import { workspace } from "./engine.js";
const folder = process.env.JABER_DIR || "data";
fs.mkdirSync(folder, { recursive: true });
const file = folder + "/local.key";
if (!fs.existsSync(file))
  fs.writeFileSync(file, randomBytes(32), { mode: 0o600 });
const key = process.env.JABER_KEY
  ? Buffer.from(process.env.JABER_KEY, "hex")
  : fs.readFileSync(file);
function seal(b) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key, iv);
  return Buffer.concat([iv, c.update(b), c.final(), c.getAuthTag()]);
}
function open(b) {
  const c = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  c.setAuthTag(b.subarray(-16));
  return Buffer.concat([c.update(b.subarray(12, -16)), c.final()]);
}
const pool = process.env.DATABASE_URL
  ? new pg.Pool({ connectionString: process.env.DATABASE_URL })
  : null;
const db = pool ? null : new DatabaseSync(folder + "/jaber.db");
db?.exec(
  "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS records(org text, k text, payload blob, PRIMARY KEY(org,k))",
);
async function record(org, k, b) {
  const write = b !== undefined;
  const sql = write
    ? "INSERT INTO records VALUES ($1,$2,$3) ON CONFLICT(org,k) DO UPDATE SET payload=excluded.payload"
    : "SELECT payload FROM records WHERE org=$1 AND k=$2";
  const params = write ? [org, k, seal(b)] : [org, k];
  let row;
  if (db) {
    const st = db.prepare(sql.replace(/\$\d/g, "?"));
    if (write) st.run(...params);
    else row = st.get(...params);
  } else {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT set_config('jaber.org',$1,true)", [org]);
      row = (await c.query(sql, params)).rows[0];
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  if (row) return open(row.payload);
}
export const spaces = new Map();
export async function save(org) {
  await record(org, "state", JSON.stringify(spaces.get(org)));
}
export const blob = (org, k, b) => record(org, "file:" + k, b);
export async function create(org, name) {
  const s = workspace(name, org === "demo");
  spaces.set(org, s);
  await save(org);
  await record("directory", "list", JSON.stringify([...spaces.keys()]));
  return s;
}
const list = await record("directory", "list");
if (list)
  for (const org of JSON.parse(list))
    spaces.set(org, JSON.parse(await record(org, "state")));
else await create("demo", "مصنع الأفق");

export async function vectorSearch(s, d, query, from) {
  if (!pool) return null;
  const org = [...spaces].find(([, value]) => value === s)[0];
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('jaber.org',$1,true)", [org]);
    if (!from)
      await c.query("DELETE FROM passages WHERE org=$1 AND doc=$2", [
        org,
        d.id,
      ]);
    for (let i = from; i < d.vectors.length; i++) {
      await c.query(
        "INSERT INTO passages VALUES($1,$2,$3,$4::vector) ON CONFLICT(org,doc,ord) DO UPDATE SET embedding=excluded.embedding",
        [org, d.id, i, JSON.stringify(d.vectors[i])],
      );
    }
    const { rows } = await c.query(
      "SELECT ord AS i,1-(embedding <=> $3::vector) AS score FROM passages WHERE org=$1 AND doc=$2 ORDER BY score DESC LIMIT 6",
      [org, d.id, JSON.stringify(query)],
    );
    await c.query("COMMIT");
    return rows;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
