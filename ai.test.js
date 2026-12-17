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
