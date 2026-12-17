import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
const child = spawn(process.execPath, ["server.js"], {
  env: {
    ...process.env,
    PORT: "3091",
    JABER_DIR: "data/test-" + Date.now(),
    DATABASE_URL: "",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  await once(child.stdout, "data");
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1380, height: 940 },
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror", console.error);
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  await page.goto("http://127.0.0.1:3091");
  const click = (t) => page.getByText(t, { exact: true }).first().click();
  await page.waitForSelector(".intro");
  await page.screenshot({ path: "data/desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "data/mobile.png" });
  await page.fill("[name=q]", "E04");
  await click("إرسال");
  await page.waitForSelector(".evidence");
  await click("أمر عمل");
  await page.fill("[name=cause]", "سبب مؤكد من الفني");
  await page.fill("[name=action]", "تم تسجيل محاكاة");
  await click("اعتماد التقرير");
  await page.waitForSelector("#paper");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1380, height: 940 });
  await click("مراجعة");
  await click("اعتماد");
  await page.waitForSelector("text=معتمد");
  for (const n of [
    "لوحة المشرف",
    "قطع الغيار",
    "الصيانة الوقائية",
    "فريق العمل",
    "الإعدادات",
    "الأجهزة",
    "مكتبة الوثائق",
  ])
    await click(n);
  await click("رفع وثيقة");
  await page.setInputFiles("[name=file]", {
    name: "test.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Z75 example reference"),
  });
  await click("رفع ومعالجة");
  await page.waitForSelector("text=test.txt");
  await page.waitForTimeout(2100);
  await page.emulateMedia({ media: "screen" });
  const pdf = await page.pdf({ format: "A4" });
  const { extract } = await import("./files.js");
  assert((await extract(pdf, "pdf")).some((p) => p.includes("test.txt")));
  await click("التشخيص الذكي");
  await page.fill("[name=q]", "Z75");
  await click("إرسال");
  await page.waitForSelector("text=Z75 example reference");
  assert.equal(await page.locator(".evidence").count(), 1);
  console.log("Smoke OK");
} finally {
  await browser?.close();
  child.kill();
}
