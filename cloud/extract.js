async function script(src) {
  await new Promise((resolve, reject) => {
    const t = document.createElement("script");
    t.src = src;
    t.onload = resolve;
    t.onerror = () => reject(Error("فشل تحميل قارئ الملف"));
    document.head.append(t);
  });
}
export async function prepare(body) {
  const f = body.get("file");
  if (!f?.size || body.has("_pages")) return;
  if (f.size > 25 * 1024 * 1024) throw Error("الحد 25 ميجابايت");
  const ext = f.name.split(".").pop().toLowerCase();
  let worker,
    pages = [];
  const ocr = async (image) => {
    if (!window.Tesseract) await script("/tesseract.min.js");
    worker ??= await Tesseract.createWorker(["ara", "eng"], 1, {
      workerPath: location.origin + "/worker.min.js",
      corePath: location.origin + "/tesseract-core-lstm.wasm.js",
      langPath: location.origin,
      workerBlobURL: false,
    });
    return (await worker.recognize(image)).data.text;
  };
  try {
    if (ext === "pdf") {
      const pdf = await import("/pdf.mjs");
      pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";
      const task = pdf.getDocument({
        data: new Uint8Array(await f.arrayBuffer()),
        isEvalSupported: false,
        useSystemFonts: true,
      });
      try {
        const doc = await task.promise;
        if (doc.numPages > 600) throw Error("الحد ٦٠٠ صفحة");
        for (let i = 1; i <= doc.numPages; i++) {
          const p = await doc.getPage(i);
          let t = (await p.getTextContent()).items
            .map((x) => (x.str || "") + (x.hasEOL ? "\n" : " "))
            .join("")
            .trim();
          if (t.length < 14) {
            const viewport = p.getViewport({
                scale: 1800 / Math.max(...p.view.slice(2)),
              }),
              c = document.createElement("canvas");
            c.width = viewport.width;
            c.height = viewport.height;
            await p.render({ canvasContext: c.getContext("2d"), viewport })
              .promise;
            t = (await ocr(c)) || t;
          }
          pages.push(t);
          p.cleanup();
        }
      } finally {
        await task.destroy();
      }
    } else if (ext === "xlsx" || ext === "csv") {
      const rows = [];
      if (ext === "xlsx") {
        if (!window.ExcelJS) await script("/exceljs.min.js");
        const book = new ExcelJS.Workbook();
        await book.xlsx.load(await f.arrayBuffer());
        book.worksheets[0].eachRow((row) => {
          let line = [];
          row.eachCell({ includeEmpty: true }, (c) =>
            line.push(
              c.value instanceof Date
                ? c.value.toISOString().slice(0, 10)
                : c.text.trim(),
            ),
          );
          rows.push(line);
        });
      } else {
        let field = "",
          row = [],
          quoted = false;
        const raw = (await f.text()).replace(/\r\n?/g, "\n") + "\n";
        for (let i = 0; i < raw.length; i++) {
          const c = raw[i];
          if (c === '"') {
            if (quoted && raw[i + 1] === '"') {
              field += '"';
              i++;
            } else quoted = !quoted;
          } else if (!quoted && (c === "," || c === "\n")) {
            row.push(field.trim());
            field = "";
            if (c === "\n") {
              if (row.some(Boolean)) rows.push(row);
              row = [];
            }
          } else field += c;
        }
      }
      if (rows.length > 10000) throw Error("الحد ١٠ آلاف صف");
      body.set("_rows", JSON.stringify(rows));
      pages = [rows.map((r) => r.join(" | ")).join("\n\n")];
    } else if (ext === "txt") pages = (await f.text()).split("\f");
    else if (["png", "jpg", "jpeg"].includes(ext)) pages = [await ocr(f)];
    body.set("_pages", JSON.stringify(pages));
  } finally {
    await worker?.terminate();
  }
}
