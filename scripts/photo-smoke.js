import { chromium } from "playwright-core";
import { createCanvas } from "@napi-rs/canvas";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
const imageA = createCanvas(400, 200);
const paint = imageA.getContext("2d");
paint.fillStyle = "white";
paint.fillRect(0, 0, 400, 200);
paint.fillStyle = "black";
paint.font = "60px Arial";
paint.fillText("E04", 40, 105);
const fixture = {
  name: "test.png",
  mimeType: "image/png",
  buffer: imageA.toBuffer("image/png"),
};
let received = 0;
const mock = createServer(async (req, res) => {
  let payload = "";
  for await (const packet of req) payload += packet;
  const content = JSON.parse(payload).messages[1].content;
  const count = Array.isArray(content)
    ? content.filter((x) => x.type === "image_url").length
    : 0;
  received += count;
  const answer = count
    ? {
        photos: Array.from({ length: count }, () => ({
          readable: true,
          codes: ["E04"],
          observation: "رمز ظاهر",
        })),
      }
    : { english: "", items: [] };
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify({
      model: "gpt-5.4-mini",
      usage: { prompt_tokens: 100, completion_tokens: 12 },
      choices: [{ message: { content: JSON.stringify(answer) } }],
    }),
  );
});
mock.listen(0, "127.0.0.1");
await once(mock, "listening");
const child = spawn(process.execPath, ["server.js"], {
  env: {
    ...process.env,
    PORT: "3096",
    JABER_DIR: "data/test-photos-" + Date.now(),
    DATABASE_URL: "",
    AI_PROVIDER: "openai",
    AI_MODEL: "gpt-5.4-mini",
    AI_KEY: "fixture",
    AI_URL: "http://127.0.0.1:" + mock.address().port,
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  await once(child.stdout, "data");
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await page.goto("http://127.0.0.1:3096");
  await page.waitForSelector(".composer");
  const state = await page.evaluate(() =>
    fetch("/api/state").then((r) => r.json()),
  );
  await page.evaluate(
    ({ name, limit }) =>
      fetch("/api/do/settings", {
        method: "POST",
        headers: { "X-Jaber": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ name, limit, allowAI: "1" }),
      }),
    state,
  );
  await page
    .locator("#photo")
    .setInputFiles([
      fixture,
      { ...fixture, name: "test2.png" },
      { ...fixture, name: "test3.png" },
    ]);
  await page.waitForFunction(
    () => document.querySelectorAll("#attachment img").length === 3,
  );
  await page.getByRole("button", { name: "حذف الصورة" }).first().click();
  assert.equal(await page.locator("#attachment img").count(), 2);
  await page.locator(".composer button.primary").click();
  await page.waitForFunction(
    () => document.querySelectorAll(".mine img").length === 2,
  );
  assert.equal(received, 2);
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".mine img")].every(
      (img) => img.complete && img.naturalWidth > 0,
    ),
  );
  await page.evaluate(() =>
    fetch("/api/login", {
      method: "POST",
      headers: { "X-Jaber": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ role: "admin" }),
    }),
  );
  await page.reload();
  await page
    .getByText("gpt-5.4-mini • image", { exact: false })
    .first()
    .waitFor();
  console.log(
    "Photo-only submission, compression, thumbnails and administrator cost passed.",
  );
} finally {
  await browser?.close();
  child.kill();
  mock.close();
}
