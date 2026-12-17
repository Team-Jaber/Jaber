import test from "node:test";
import assert from "node:assert/strict";
import { observePhotos } from "./ai.js";
import worker from "./cloudflare-worker.js";

test("photo content is sent as an image and blurry codes are discarded", async () => {
  const fetchBefore = globalThis.fetch;
  const envBefore = process.env;
  process.env = {
    ...envBefore,
    AI_PROVIDER: "openai",
    OPENAI_API_KEY: "fixture",
    AI_URL: "https://example.invalid/vision",
    AI_MODEL: "gpt-5.4-mini",
  };
  const usage = [];
  globalThis.fetch = async (_url, request) => {
    const body = JSON.parse(request.body);
    assert.equal(
      body.messages[1].content[1].image_url.url,
      "data:image/jpeg;base64,AQ==",
    );
    const photos = [{ readable: false, observation: "guess", codes: ["E04"] }];
    return Response.json({
      model: "gpt-5.4-mini",
      usage: { prompt_tokens: 100, completion_tokens: 10 },
      choices: [{ message: { content: JSON.stringify({ photos }) } }],
    });
  };
  try {
    const [photo] = await observePhotos(["data:image/jpeg;base64,AQ=="], "", {
      record: (entry) => usage.push(entry),
    });
    assert.deepEqual(photo.codes, []);
    assert.match(photo.guidance, /أعد التصوير/);
    assert(usage[0].usd > 0);
  } finally {
    globalThis.fetch = fetchBefore;
    process.env = envBefore;
  }
});
test("the authenticated gateway falls back automatically when OpenAI fails", async () => {
  const fetchBefore = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    return url.includes("openai.com")
      ? new Response(null, { status: 429 })
      : Response.json({ usage: {} });
  };
  const env = {
    JABER_GATEWAY_TOKEN: "demo",
    OPENAI_API_KEY: "fixture",
    GEMINI_API_KEY: "fixture",
    GEMINI_FALLBACK_MODEL: "gemini",
  };
  const send = (token, bindings = env) =>
    worker.fetch(
      new Request("https://localhost/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify({ model: "gpt-5.4-mini", messages: [] }),
      }),
      bindings,
    );
  try {
    assert.equal((await send("wrong")).status, 401);
    assert.equal(calls.length, 0);
    const result = await send("demo");
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("X-Jaber-Provider"), "gemini");
    assert.equal(result.headers.get("X-Jaber-Primary-Status"), "429");
    assert.equal(calls.length, 2);
    assert.equal(
      (await send("demo", { ...env, GEMINI_API_KEY: undefined })).status,
      429,
    );
    assert.equal(calls.length, 3);
  } finally {
    globalThis.fetch = fetchBefore;
  }
});
