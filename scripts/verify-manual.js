import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { extract } from "../files.js";
const base = process.env.TEST_URL || "http://127.0.0.1:3094";
const login = await fetch(base + "/api/login", {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Jaber": "1" },
  body: JSON.stringify({ role: "manager" }),
});
const headers = {
  Cookie: login.headers.get("set-cookie").split(";")[0],
  "X-Jaber": "1",
  "Content-Type": "application/json",
};
const state = await (await fetch(base + "/api/state", { headers })).json();
assert.equal(state.docs.length, 1);
assert(!state.docs[0].demo);
assert.equal(state.docs[0].pageCount, 36);
const original = fs.readFileSync(process.argv[2] || "../manuals/OBH634.pdf");
const served = Buffer.from(
  await (
    await fetch(base + "/api/file/" + state.docs[0].id, { headers })
  ).arrayBuffer(),
);
const hash = (b) => createHash("sha256").update(b).digest("hex");
assert.equal(hash(served), hash(original));
const pages = await extract(served, "pdf");
const ask = async (q) => {
  const r = await fetch(base + "/api/do/ask", {
    method: "POST",
    headers,
    body: JSON.stringify({ asset: state.assets[0].id, q }),
  });
  assert.equal(r.status, 200);
  const { chat } = await r.json();
  const s = await (await fetch(base + "/api/state", { headers })).json();
  return s.chats.find((x) => x.id === chat).messages.at(-1).answer;
};
for (const q of [
  "الريموت شاشته فاضية",
  "المروحة الداخلية توقف بعد 12 ثانية",
  "المكيف يشوش على التلفزيون",
]) {
  const answer = await ask(q);
  assert(answer.items.length);
  for (const x of answer.items) {
    assert.equal(x.doc, state.docs[0].id);
    assert(x.page >= 1 && x.page <= 36);
    const norm = (t) => t.replace(/\s+/g, " ").trim();
    assert(norm(pages[x.page - 1]).includes(norm(x.text)));
  }
}
for (const q of ["E99", "Z404", "وش سعر الاشتراك؟"]) {
  const a = await ask(q);
  assert.equal(a.items.length, 0);
  assert(a.notFound);
}
console.log(
  "PASS: original PDF bytes, 36 pages, 3 supported questions with source/page consistency, 3 unsupported questions. No live model claims.",
);
