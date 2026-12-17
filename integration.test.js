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
    const asset = s.assets[0].id;
    const ask = (q, id = "") => call("do/ask", { asset, q, id });
    const current = async (id) =>
      (await call("state")).chats.find((c) => c.id === id);
    const latest = async (id) => (await current(id)).messages.at(-1).answer;
    const { chat } = await ask("E04");
    assert.equal((await latest(chat)).items[0].page, 1);
    await call("do/feedback", { id: chat, status: "retry", note: "جربنا" });
    assert.equal((await latest(chat)).items.length, 0);
    await call("do/feedback", {
      id: chat,
      status: "escalated",
      note: "متابعة",
    });
    assert.equal((await current(chat)).status, "escalated");
    const work = {
      asset,
      chat,
      issue: "R849",
      cause: "سبب الاختبار",
      action: "إجراء الاختبار",
      minutes: 0,
    };
    await call("do/order", { ...work, minutes: -1 }, 400);
    const { order } = await call("do/order", work);
    await call("do/order", work, 400);
    assert.equal((await current(chat)).status, "closed");
    assert.equal((await latest((await ask("R849")).chat)).items.length, 0);
    await call("do/review", { id: order, review: "approved" });
    assert.equal(
      (await latest((await ask("R849")).chat)).items[0].order,
      order,
    );
    await call("do/review", { id: order, review: "rejected" }, 400);
    assert.equal(
      (await latest((await ask("تمت صيانة الجهاز")).chat)).done,
      true,
    );
    assert.equal(
      (await latest((await ask("غيرت البطارية ولسه ما اشتغل")).chat)).done,
      undefined,
    );
    assert.equal(
      (await latest((await ask("تم فحص الجهاز وفيه دخان")).chat)).danger,
      true,
    );
    assert.equal(
      (await latest((await ask("هل يرجع المكيف بعد انقطاع الكهرباء؟")).chat))
        .danger,
      undefined,
    );
    const t = {
      asset,
      title: "دورية",
      checks: "فحص\nتسجيل",
      days: 7,
      due: "2031-05-01",
    };
    await call("do/task", { ...t, due: "2031-02-30" }, 400);
    await call("do/task", t);
    const task = (await call("state")).tasks.at(-1);
    const finish = {
      id: task.id,
      checked: "فحص\r\nتسجيل",
      minutes: 5,
      due: task.due,
    };
    await call("do/complete", { ...finish, minutes: -5 }, 400);
    await call("do/complete", finish);
    await call("do/complete", finish, 400);
    assert.equal((await call("state")).tasks.at(-1).due, "2031-05-08");
    const upload = async (
      op,
      filename,
      content,
      extra = {},
      expected = 200,
    ) => {
      const form = new FormData();
      form.set("file", new Blob([content]), filename);
      for (const [key, value] of Object.entries(extra)) form.set(key, value);
      const r = await fetch("http://127.0.0.1:3092/api/do/" + op, {
        method: "POST",
        headers: { Cookie: cookie, "X-Jaber": "1" },
        body: form,
      });
      assert.equal(r.status, expected);
      return r.json();
    };
    const csv = "رقم,اسم,موديل\nTEST1,جهاز,MOD1";
    await upload("assets", "assets.csv", csv);
    await upload("assets", "assets.csv", csv, {}, 400);
    const content = "K202 reference from the uploaded file";
    await upload("document", "دليل.txt", content, { asset });
    assert.equal(
      (await upload("document", "copy.txt", content, { asset })).duplicate,
      true,
    );
    await upload("document", "copy.txt", content, { asset, replace: "yes" });
    const records = (await call("state")).docs;
    assert.equal(records[0].version, 2);
    assert.equal(records[1].old, true);
    assert.equal((await latest((await ask("K202")).chat)).items.length, 1);
    await call("do/remove", { id: records[0].id });
    assert.equal((await latest((await ask("K202")).chat)).items.length, 0);
    await upload("ask", "invalid.jpg", "wrong", { asset }, 400);
    await upload("document", "empty.txt", "", { asset }, 400);
    await call("login", { role: "docs" });
    await call("do/task", t, 403);
    await call("login", { role: "lead" });
    await call("do/settings", { name: "اختبار", limit: 0 }, 403);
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
