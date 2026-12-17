import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
const child = spawn(process.execPath, ["server.js"], {
  env: {
    ...process.env,
    PORT: "3097",
    JABER_DIR: "data/flow-" + Date.now(),
    DATABASE_URL: "",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser, page;
try {
  await once(child.stdout, "data");
  browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  });
  page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  page.setDefaultTimeout(3800);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:3097");
  const click = (action, scope = "") =>
    page
      .locator(scope + " [data-act=" + action + "]")
      .first()
      .click();
  const submit = async (op) => {
    const wait = page.waitForResponse(
      (r) => r.url().endsWith("/" + op) && r.request().method() === "POST",
    );
    await page
      .locator("form[data-op=" + op + "] button.primary")
      .first()
      .click();
    const response = await wait;
    assert(response.ok(), await response.text());
    await page.waitForFunction(
      () =>
        !document.querySelector("dialog[open] form") &&
        !document.querySelector("button.primary:disabled"),
    );
  };
  const nav = async (key) => {
    if (page.viewportSize().width < 970) await click("menu", "header");
    await page.locator('nav [data-id="' + key + '"]').click();
    await page.waitForSelector("article." + key);
    assert(
      !(await page
        .locator("#app")
        .evaluate((e) => e.classList.contains("show"))),
    );
  };
  await page.waitForSelector(".composer");
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 850 });
    for (const k of [
      "devices",
      "library",
      "history",
      "tasks",
      "parts",
      "reports",
      "stats",
      "team",
      "settings",
      "diagnosis",
    ]) {
      await nav(k);
      const diff = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      if (diff > 1) console.log("overflow", width, k, diff);
    }
  }
  console.log("Navigation OK");
  await click("choose");
  await page.locator("dialog #search").fill("P-002");
  await page.locator("dialog .row:visible [data-act=start]").click();
  await click("device");
  await page.waitForFunction(
    () => document.querySelector("dialog img")?.naturalWidth > 1,
  );
  await click("close", "dialog");
  await page.fill("[name=q]", "E04");
  await submit("ask");
  await page.waitForSelector(".evidence");
  await click("escalate");
  await submit("feedback");
  await nav("stats");
  await click("chat");
  await page.waitForSelector(".answer");
  console.log("QR, search and escalation OK");
  await nav("tasks");
  await click("complete");
  for (const el of await page.locator("dialog [type=checkbox]").all())
    await el.check();
  await submit("complete");
  await nav("reports");
  await click("print");
  await page.waitForSelector("#paper");
  await click("close", "dialog");
  await nav("parts");
  await click("request");
  await click("issue");
  await page.getByText("صُرفت").waitFor();
  console.log("Maintenance and inventory OK");
  await nav("team");
  await page.fill("[name=name]", "فني الاختبار");
  await page.fill("[name=email]", "test@example.org");
  await submit("invite");
  await page.waitForSelector("[data-act=copy]");
  await click("logout");
  await page.waitForSelector(".login");
  await page.selectOption("[name=role]", "tech");
  await submit("login");
  await page.waitForSelector("article.diagnosis");
  assert.equal(await page.locator("nav [data-id=stats]").count(), 0);
  await nav("library");
  assert.equal(await page.locator("[data-act=upload]").count(), 0);
  await nav("diagnosis");
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        this.onresult({ results: [[{ transcript: "اختبار صوتي" }]] });
        this.onend();
      }
    };
  });
  await click("mic");
  assert.equal(
    (await page.locator("textarea").inputValue()).trim(),
    "اختبار صوتي",
  );
  await click("new");
  await click("scan");
  await page.locator("dialog .notice").waitFor();
  await click("choose", "dialog");
  await click("close", "dialog");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.waitForSelector(".composer");
  await page.context().setOffline(true);
  await page.reload();
  await page.fill("[name=offline]", "مسودة اختبار");
  await page.context().setOffline(false);
  await page.reload();
  await page.waitForSelector(".composer");
  assert.equal(
    await page.locator(".composer textarea").inputValue(),
    "مسودة اختبار",
  );
  console.log("Voice mock, denied camera, offline and reconnect OK");
  assert.deepEqual(errors, []);
  console.log("Roles OK");
} finally {
  await browser?.close();
  child.kill();
}
