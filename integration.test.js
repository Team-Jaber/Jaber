import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createCanvas } from "@napi-rs/canvas";
import ExcelJS from "exceljs";
import { extract, ocr } from "./files.js";
test("محرك OCR واستخراج Excel", async () => {
  const c = createCanvas(500, 200),
    x = c.getContext("2d");
  x.fillStyle = "white";
  x.fillRect(0, 0, 500, 200);
  x.fillStyle = "black";
  x.font = "bold 90px Arial";
  x.fillText("E04", 150, 130);
  assert.equal(await ocr(c.toBuffer("image/png"), true), "E04");
  const book = new ExcelJS.Workbook();
  book.addWorksheet("codes").addRow(["H05", "مرجع"]);
  assert.deepEqual(await extract(await book.xlsx.writeBuffer(), "xlsx"), [
    "H05 | مرجع",
  ]);
});
test("عزل الجهات ومنع الرفع وإدارة الطلبات", async () => {
  const server = spawn(process.execPath, ["server.js"], {
    env: {
      ...process.env,
      PORT: "3092",
      JABER_DIR: "data/test-" + Date.now(),
      DATABASE_URL: "",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  try {
    await once(server.stdout, "data");
    let cookie = "";
    async function call(path, b, expected = 200) {
      const res = await fetch("http://127.0.0.1:3092/api/" + path, {
        method: b ? "POST" : "GET",
        headers: {
          Cookie: cookie,
          "Content-Type": "application/json",
          "X-Jaber": "1",
        },
        body: JSON.stringify(b),
      });
      cookie = res.headers.get("set-cookie")?.split(";")[0] || cookie;
      assert.equal(res.status, expected);
      return res.json();
    }
    await call("login", { role: "tech" });
    const s = await call("state");
    await call("do/assets", { tag: "X" }, 403);
    await call("do/document", {}, 403);
    await call("do/review", {}, 403);
    await call("do/request", { id: s.parts[0].id });
    await call("login", { role: "manager" });
    const r = (await call("state")).requests[0];
    await call("do/issue", { id: r.id });
    await call("do/issue", { id: r.id }, 400);
    assert.equal((await call("state")).parts[0].qty, 3);
    await call("login", { org: "شركة الاختبار", name: "مشرف" });
    assert.equal((await call("state")).assets.length, 0);
    await call("do/ask", { asset: s.assets[0].id, q: "E04" }, 400);
    await call("page/" + s.docs[0].id + "/1", undefined, 400);
    await call("do/assets", { title: "جهاز", tag: "AC-001", model: "AX-240" });
    await call("do/invite", {
      role: "tech",
      email: "tech@example.org",
      name: "فني",
    });
    const invite = (await call("state")).people.find(
      (p) => p.role === "tech",
    ).token;
    await call("login", { invite });
    const copy = await call("state");
    assert.equal(copy.name, "شركة الاختبار");
    assert.equal(copy.people.length, 0);
    assert.equal(copy.docs.length, 0);
    await call("do/settings", {}, 403);
  } finally {
    server.kill();
  }
});
