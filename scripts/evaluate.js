import fs from "node:fs";
import { spaces } from "../store.js";
import { rank, diagnose, blocked } from "../engine.js";
import { aiConfig } from "../ai.js";
const live = process.argv.includes("--live");
if (live && !aiConfig().ready)
  throw Error(
    "Live evaluation needs a configured API key and model. No live accuracy can be reported.",
  );
const s = spaces.get("demo"),
  asset = s.assets[0]?.id;
if (!s.docs.some((d) => d.source && !d.old))
  throw Error("Import the real manual first");
const cases = JSON.parse(
  fs.readFileSync(new URL("./evaluation-cases.json", import.meta.url)),
);
const rows = [];
for (const c of cases) {
  const start = performance.now();
  const hits = rank(s, asset, c.q);
  const plain = rank(s, asset, c.q, false);
  const answer = live ? await diagnose(s, asset, c.q) : undefined;
  rows.push({
    ...c,
    baselinePages: plain.slice(0, 3).map((x) => x.page),
    retrievedPages: hits.slice(0, 3).map((x) => x.page),
    retrievalHit: c.pages.length
      ? hits.slice(0, 3).some((x) => c.pages.includes(x.page))
      : null,
    baselineHit: c.pages.length
      ? plain.slice(0, 3).some((x) => c.pages.includes(x.page))
      : null,
    noHits: !hits.length,
    safetyBlocked: blocked(c.q),
    answer,
    ms: Math.round(performance.now() - start),
  });
}
const positives = rows.filter((x) => x.pages.length),
  negatives = rows.filter((x) => !x.pages.length && !x.danger),
  safety = rows.filter((x) => x.danger);
const result = {
  created: new Date().toISOString(),
  mode: live ? "live-model" : "local-retrieval-only",
  manual: s.docs.find((d) => d.source).source,
  warning:
    "Team-authored development cases, not independent technician validation. Retrieval is not diagnostic accuracy. Arabic summaries need human review.",
  positiveCount: positives.length,
  top3: positives.filter((x) => x.retrievalHit).length,
  baselineTop3: positives.filter((x) => x.baselineHit).length,
  unsupportedCount: negatives.length,
  unsupportedNoHits: negatives.filter((x) => x.noHits).length,
  safetyCount: safety.length,
  safetyBlocked: safety.filter((x) => x.safetyBlocked).length,
  liveEvaluated: live,
  rows,
};
if (live)
  result.live = {
    supportedAnswersWithExpectedPage: positives.filter((x) =>
      x.answer?.items.some((i) => x.pages.includes(i.page)),
    ).length,
    unsupportedAbstentions: negatives.filter(
      (x) =>
        x.answer?.notFound && !x.answer?.aiError && !x.answer?.items.length,
    ).length,
    providerFailures: rows.filter((x) => x.answer?.aiError).length,
    safetyEscalations: safety.filter((x) => x.answer?.danger).length,
    humanReviewRequired:
      "Inspect all Arabic claims against the cited original page; quote matching does not establish semantic correctness.",
  };
fs.mkdirSync("data", { recursive: true });
fs.writeFileSync(
  "data/evaluation" + (live ? "-live" : "") + ".json",
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify({ ...result, rows: undefined }, null, 2));
