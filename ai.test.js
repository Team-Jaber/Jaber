import test from "node:test";
import assert from "node:assert/strict";
import { validateEvidence } from "./ai.js";
import { diagnose, workspace, chunks } from "./engine.js";
const hits = [
  {
    doc: "real-doc",
    page: 10,
    text: "After the power is restored, the unit restarts automatically according to the memory.",
  },
];
test("citations are assigned from retrieval, not model-provided metadata", () => {
  const result = validateEvidence(
    {
      items: [
        {
          index: 0,
          quote: hits[0].text,
          arabic: "تستعيد الوحدة التشغيل تلقائيًا بعد عودة الطاقة.",
          page: 999,
          doc: "invented",
        },
      ],
    },
    hits,
  );
  assert.equal(result[0].page, 10);
  assert.equal(result[0].doc, "real-doc");
});
test("reject fabricated quotes and invalid indexes", () => {
  for (const item of [
    { index: 0, quote: "invented supporting evidence", arabic: "نص" },
    { index: 4, quote: hits[0].text, arabic: "نص" },
    { index: 0, quote: "", arabic: "نص" },
  ])
    assert.throws(() => validateEvidence({ items: [item] }, hits));
});
test("model abstention remains empty", () =>
  assert.deepEqual(validateEvidence({ items: [] }, hits), []));
test("a misplaced quote must resolve to a unique retrieved passage", () => {
  const quote = hits[0].text;
  const wrong = { doc: "other", page: 2, text: "An unrelated excerpt." };
  const item = { index: 0, quote, arabic: "تستعيد الوحدة التشغيل." };
  assert.equal(
    validateEvidence({ items: [item] }, [wrong, ...hits])[0].page,
    10,
  );
  assert.throws(() =>
    validateEvidence({ items: [item] }, [
      wrong,
      ...hits,
      { ...hits[0], page: 11 },
    ]),
  );
});
test("PDF line wrapping is insignificant but quote text must match", () => {
  const wrapped = [
    {
      ...hits[0],
      text: "The indoor unit starts\n automatically after a delay.",
    },
  ];
  const item = {
    index: 0,
    quote: "The indoor unit starts automatically after a delay.",
    arabic: "تعمل الوحدة الداخلية بعد تأخير.",
  };
  assert.equal(
    validateEvidence({ items: [item] }, wrapped)[0].quote,
    item.quote,
  );
  assert.throws(() =>
    validateEvidence(
      { items: [{ ...item, quote: item.quote.replace("indoor", "outdoor") }] },
      wrapped,
    ),
  );
});
test("provider failures do not become AI answers", async () => {
  const saved = { ...process.env },
    old = global.fetch;
  process.env.AI_URL = "https://example.invalid/chat";
  process.env.AI_MODEL = "test";
  process.env.AI_KEY = "test";
  const s = workspace("test");
  s.allowAI = true;
  s.assets = [{ id: "a" }];
  s.docs = [
    {
      id: "d",
      asset: "a",
      status: "ready",
      chunks: chunks(["compressor delay minutes"]),
    },
  ];
  global.fetch = async () => {
    throw Error("unavailable");
  };
  try {
    const out = await diagnose(s, "a", "compressor");
    assert(out.aiError);
    assert(out.evidenceOnly);
    assert.match(out.mode, /بحث محلي/);
  } finally {
    global.fetch = old;
    for (const k of ["AI_URL", "AI_MODEL", "AI_KEY"]) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});
test("diagnosis sends eligible history separately from manual evidence", async (t) => {
  const s = workspace("history");
  s.assets = [{ id: "a" }, { id: "b" }];
  s.allowAI = true;
  s.docs = [{ ...hits[0], asset: "a", id: "d", status: "ready", chunks: hits }];
  s.orders = [
    { id: "other", asset: "b", review: "approved", issue: "power restored" },
    { id: "pending", asset: "a", review: "pending", issue: "power restored" },
    { id: "rejected", asset: "a", review: "rejected", issue: "power restored" },
    {
      id: "repair",
      asset: "a",
      review: "approved",
      time: "2026-11-01",
      issue: "power restored",
      name: "private name",
    },
    {
      id: "pm",
      asset: "a",
      review: "pm",
      time: "2026-12-01",
      issue: "filter cleaned",
    },
  ];
  const settings = {
    AI_URL: "https://example.invalid/chat",
    AI_MODEL: "test",
    AI_KEY: "test",
  };
  for (const k of Object.keys(settings)) {
    const old = process.env[k];
    process.env[k] = settings[k];
    t.after(() => {
      if (old === undefined) delete process.env[k];
      else process.env[k] = old;
    });
  }
  let evidence;
  t.mock.method(globalThis, "fetch", async (_url, request) => {
    const input = JSON.parse(JSON.parse(request.body).messages[1].content);
    if (input.passages) evidence = input;
    const content = input.passages
      ? {
          items: [
            {
              index: 0,
              quote: hits[0].text,
              arabic: "تستأنف الوحدة التشغيل بعد عودة الكهرباء.",
            },
          ],
          historyIndex: 0,
        }
      : { english: input.description };
    return Response.json({
      choices: [{ message: { content: JSON.stringify(content) } }],
    });
  });
  const result = await diagnose(s, "a", "power restored");
  assert.ok(evidence, JSON.stringify(result));
  assert.deepEqual(
    evidence.maintenanceHistory.map((r) => r.issue),
    ["power restored", "filter cleaned"],
  );
  assert.equal(evidence.maintenanceHistory[0].name, undefined);
  assert.equal(evidence.passages.length, 1);
  assert.equal(result.historyUsed, "repair");
  assert.equal(result.items[0].page, 10);
  const unmatched = await diagnose(s, "a", "ZZ404");
  assert.equal(unmatched.notFound, true);
  assert.equal(unmatched.history.length, 2);
});
