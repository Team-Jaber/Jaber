import fs from "node:fs";
import { spaces, save, blob } from "../store.js";
import { chunks, id, seedDemoMaintenance, workspace } from "../engine.js";
import { extract } from "../files.js";
const source = "https://library.mitsubishielectric.co.uk/pdf/download_full/934";
const filename = process.argv[2];
const buffer = filename
  ? fs.readFileSync(filename)
  : Buffer.from(await (await fetch(source)).arrayBuffer());
if (!buffer.subarray(0, 5).equals(Buffer.from("%PDF-")))
  throw Error("Not a PDF");
const pages = await extract(buffer, "pdf");
if (!pages[0].includes("OBH634") || !pages[0].includes("MSZ-GF60VE"))
  throw Error("Unexpected manual/model");
const s = spaces.get("demo");
// Replace synthetic demonstration records only in the demo workspace.
Object.assign(s, workspace("جابر — دليل Mitsubishi الحقيقي"));
s.allowAI = true;
s.limit = 500;
const asset = id(),
  doc = id();
s.assets.push({
  id: asset,
  tag: "AC-001",
  title: "مكيف سبليت — الوحدة الداخلية",
  model: "MSZ-GF60VE",
  maker: "Mitsubishi Electric",
  location: "عرض الهاكثون",
});
s.docs.push({
  id: doc,
  asset,
  model: "MSZ-GF60VE",
  maker: "Mitsubishi Electric",
  name: "Mitsubishi OBH634 — MSZ-GF60VE / MSZ-GF71VE",
  ext: "pdf",
  type: "دليل خدمة",
  version: 1,
  status: "ready",
  source,
  imported: new Date().toISOString(),
  pageCount: pages.length,
  chunks: chunks(pages),
});
seedDemoMaintenance(s);
await blob("demo", doc, buffer);
await save("demo");
fs.writeFileSync("data/manual-pages.json", JSON.stringify(pages));
console.log(
  JSON.stringify(
    {
      pages: pages.length,
      chunks: s.docs[0].chunks.length,
      model: s.assets[0].model,
      source,
    },
    null,
    2,
  ),
);
