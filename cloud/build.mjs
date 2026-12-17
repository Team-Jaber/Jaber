import fs from "node:fs";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { spaces } from "../store.js";
import { workspace } from "../engine.js";
const read = (p) =>
  fs
    .readFileSync(p, "utf8")
    .replace(/^\uFEFF/, "")
    .replaceAll("\r\n", "\n");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const files = {};
const add = (name, path) => (files[name] = fs.readFileSync(path));
for (const name of [
  "index.html",
  "style.css",
  "logo.svg",
  "unit.svg",
  "sw.js",
  "manifest.json",
])
  add("/" + name, "public/" + name);
files["/app.js"] = Buffer.from(
  read("public/app.js").replace(
    "const multi = body instanceof FormData;",
    'const multi = body instanceof FormData; if(multi && body.get("file")?.size && path!=="do/ask") await (await import("/extract.js")).prepare(body);',
  ),
);
add("/extract.js", "cloud/extract.js");
for (const n of [400, 500, 700, 800]) {
  const name = "tajawal-arabic-" + n + "-normal.woff2";
  add("/fonts/" + name, "node_modules/@fontsource/tajawal/files/" + name);
}
for (const [name, path] of Object.entries({
  "icons.js": "lucide/dist/umd/lucide.min.js",
  "scanner.js": "html5-qrcode/html5-qrcode.min.js",
  "pdf.mjs": "pdfjs-dist/build/pdf.min.mjs",
  "pdf.worker.mjs": "pdfjs-dist/build/pdf.worker.min.mjs",
  "exceljs.min.js": "exceljs/dist/exceljs.min.js",
  "worker.min.js": "tesseract.js/dist/worker.min.js",
  "tesseract.min.js": "tesseract.js/dist/tesseract.min.js",
  "tesseract-core-lstm.wasm.js":
    "tesseract.js-core/tesseract-core-lstm.wasm.js",
}))
  add("/" + name, "node_modules/" + path);
for (const lang of ["ara", "eng"])
  add(
    "/" + lang + ".traineddata.gz",
    "node_modules/@tesseract.js-data/" +
      lang +
      "/4.0.0_best_int/" +
      lang +
      ".traineddata.gz",
  );
const demo = spaces.get("demo"),
  seed = workspace("جابر — دليل Mitsubishi الحقيقي");
const doc = demo.docs.find((d) => d.source?.endsWith("/934") && !d.old);
if (!doc || doc.pageCount !== 36 || !process.env.AI_KEY)
  throw Error("Missing demo source");
const pdf = fs.readFileSync("OBH634.local.pdf");
Object.assign(seed, {
  assets: [demo.assets.find((a) => a.id === doc.asset)],
  docs: [{ ...doc, hash: sha(pdf) }],
  allowAI: true,
  limit: 500,
});
files["/private/manual"] = pdf;
files["/private/demo"] = Buffer.from(JSON.stringify(seed));
files["/private/gateway"] = Buffer.from(process.env.AI_KEY);
const manifest = Object.fromEntries(
  Object.entries(files).map(([k, b]) => [k, sha(b)]),
);
if (process.argv.includes("--upload")) {
  const base = process.env.JABER_DEPLOY_ORIGIN;
  if (!base || new URL(base).origin !== base || !base.startsWith("https://"))
    throw Error("Set JABER_DEPLOY_ORIGIN to the HTTPS origin of your own Jaber Worker");
  for (const [k, body] of Object.entries(files)) {
    let r;
    for (let i = 0; i < 4; i++) {
      r = await fetch(base + "/install" + k, {
        method: "PUT",
        body,
        redirect: "error",
      }).catch(() => null);
      if (r?.ok) break;
      await new Promise((resolve) => setTimeout(resolve, 1800));
    }
    if (!r) throw Error("Upload failed for " + k);
    if (!r.ok)
      throw Error(k + " " + r.status + " " + (await r.text()).slice(0, 100));
    console.log(k, r.status);
  }
  process.exit(0);
}
if (!process.env.AI_URL) throw Error("Set AI_URL to your gateway endpoint");
const server = read("server.js");
function part(a, b) {
  let i = server.indexOf(a),
    j = server.indexOf(b, i + 1);
  if (i < 0 || j < 0) throw Error(a);
  return server.slice(i, j);
}
const routes = (
  part("const progressBySession", "  const image = await loadImage") +
  "return bytes;}\n" +
  part("const roles =", "app.use(") +
  part('app.post("/api/login"', 'app.use("/api"') +
  part('app.get("/api/qr', "let pending") +
  part('app.get("/api/progress', "app.use((err")
)
  .replace("let paidAttempts = 0;", "")
  .replace(
    "paidAttempts >= Number(process.env.DEMO_AI_LIMIT || 200)",
    "attempts() >= 150",
  )
  .replace("paidAttempts++;", "reserveAttempt();")
  .replace("process.env.BASE_URL || ", "")
  .replace(
    'res.type("png").send(await QRCode.toBuffer(url, { width: 420 }))',
    'res.type("image/svg+xml").send(await QRCode.toString(url,{type:"svg",width:420}))',
  )
  .replace(
    "return (await spreadsheet(f.buffer, ext)).slice(1);",
    "const rows=JSON.parse(b._rows);check(Array.isArray(rows)&&rows.length<=10000&&rows.every(Array.isArray));return rows.slice(1);",
  )
  .replace("processDoc(org, d);", "processDoc(s,d,b);")
  .replace(
    "const t = await ocr(f.buffer, true);",
    "const t = JSON.parse(b._pages)[0];",
  )
  .replace(
    '"data:image/jpeg;base64,"',
    '(image[0]===137?"data:image/png;base64,":"data:image/jpeg;base64,")',
  )
  .replace(
    'res.type(d?.ext || "jpg").send(await blob(req.user.org, key));',
    'const bytes=await blob(req.user.org,key);res.type(d?.ext || (bytes[0]===137?"png":"jpg")).send(bytes);',
  );
const engine = read("engine.js")
  .replace('import fs from "node:fs";', "")
  .replace(
    'fs.readFileSync("glossary.txt", "utf8")',
    JSON.stringify(read("glossary.txt")),
  )
  .replace("s.allowAI && process.env.EMBED_URL", "false");
const ai = read("ai.js")
  .replace('redirect: "error"', 'redirect: "manual"')
  .replace(
    "const transient =",
    'status=error.message.startsWith("provider_http_")?error.message:error.name; const transient =',
  )
  .replace(/process.env.AI_KEY\b/g, "gatewayKey")
  .replace(/process.env.AI_URL\b/g, JSON.stringify(process.env.AI_URL))
  .replace(/process.env.AI_PROVIDER\b/g, '"openai"')
  .replace(/process.env.[A-Z_]+/g, "undefined")
  .replace("await fetch(c.url,", "await gateway.fetch(c.url,");
const code = read("cloud/worker.js")
  .replace("/*MANIFEST*/", JSON.stringify(manifest))
  .replace("/*ROUTES*/", () => routes)
  .replace("/*ENGINE*/", () =>
    engine.slice(engine.indexOf("export const id")).replaceAll("export ", ""),
  )
  .replace("/*AI*/", () => ai.replaceAll("export ", ""));
const out = await build({
  stdin: { contents: code, resolveDir: process.cwd() },
  format: "esm",
  platform: "browser",
  external: ["node:*", "cloudflare:*"],
  bundle: true,
  minify: true,
  write: false,
  charset: "utf8",
});
fs.writeFileSync("data/jaber-worker.mjs", out.outputFiles[0].contents);
console.log(out.outputFiles[0].contents.length, Object.keys(files).length);
