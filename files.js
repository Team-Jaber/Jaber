import fs from "node:fs";
import ExcelJS from "exceljs";
import { createWorker } from "tesseract.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { Readable } from "node:stream";
import { resolve } from "node:path";
let queue = Promise.resolve();
export function ocr(buffer, photo = false) {
  const task = queue.then(async () => {
    const langPath = resolve("data/lang");
    fs.mkdirSync(langPath, { recursive: true });
    for (const l of ["ara", "eng"]) {
      const f = l + ".traineddata.gz";
      if (!fs.existsSync(resolve(langPath, f)))
        fs.copyFileSync(
          "node_modules/@tesseract.js-data/" + l + "/4.0.0_best_int/" + f,
          resolve(langPath, f),
        );
    }
    const worker = await createWorker(photo ? "eng" : "ara+eng", 1, {
      langPath,
      cacheMethod: "none",
    });
    try {
      if (photo)
        await worker.setParameters({
          tessedit_pageseg_mode: "11",
          tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789- ",
        });
      const { data } = await worker.recognize(buffer);
      return data.confidence < 30 ? "" : data.text.trim();
    } finally {
      await worker.terminate();
    }
  });
  queue = task.catch(() => {});
  return task;
}
export async function spreadsheet(buffer, ext) {
  const book = new ExcelJS.Workbook();
  if (ext === "csv") await book.csv.read(Readable.from([buffer]));
  else await book.xlsx.load(buffer);
  const rows = [];
  book.worksheets[0].eachRow((row) => {
    if (rows.length >= 10000) throw Error("الحد ١٠ آلاف صف");
    const line = [];
    row.eachCell({ includeEmpty: true }, (c) =>
      line.push(
        c.value instanceof Date
          ? c.value.toISOString().slice(0, 10)
          : c.text.trim(),
      ),
    );
    rows.push(line);
  });
  return rows;
}
export async function extract(buffer, ext) {
  const pages = [];
  if (ext === "pdf") {
    const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdf.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      isEvalSupported: false,
    });
    try {
      const doc = await task.promise;
      if (doc.numPages > 600) throw Error("الحد ٦٠٠ صفحة");
      for (let n = 1; n <= doc.numPages; n++) {
        const p = await doc.getPage(n),
          content = await p.getTextContent();
        let t = content.items
          .map((x) => (x.str || "") + (x.hasEOL ? "\n" : " "))
          .join("")
          .trim();
        if (t.length < 14) {
          const viewport = p.getViewport({
            scale: 1800 / Math.max(...p.view.slice(2)),
          });
          const canvas = createCanvas(
            Math.ceil(viewport.width),
            Math.ceil(viewport.height),
          );
          await p.render({ canvasContext: canvas.getContext("2d"), viewport })
            .promise;
          t = (await ocr(canvas.toBuffer("image/png"))) || t;
        }
        pages.push(t);
        p.cleanup();
      }
    } finally {
      await task.destroy();
    }
  } else if (["xlsx", "csv"].includes(ext)) {
    const rows = await spreadsheet(buffer, ext);
    pages.push(rows.map((r) => r.join(" | ")).join("\n\n"));
  } else if (ext === "txt") pages.push(...buffer.toString().split("\f"));
  else {
    await loadImage(buffer);
    pages.push(await ocr(buffer));
  }
  return pages;
}
