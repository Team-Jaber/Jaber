// Compatible embeddings service. The operator must explicitly enable document transfer.
import { codes, tokens, blocked } from "./engine.js";
import { vectorSearch } from "./store.js";
async function embed(s, input) {
  if (s.calls >= s.limit) throw Error("quota");
  s.calls++;
  const r = await fetch(process.env.EMBED_URL, {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (process.env.EMBED_KEY || process.env.AI_KEY),
    },
    body: JSON.stringify({ model: process.env.EMBED_MODEL, input }),
  });
  if (!r.ok) throw Error("embedding request failed");
  const data = (await r.json()).data.sort((a, b) => a.index - b.index);
  if (
    data.length !== input.length ||
    !data.every(
      (x) => x.embedding?.length && x.embedding.every(Number.isFinite),
    )
  )
    throw Error("invalid embeddings");
  return data.map((x) => x.embedding);
}
function cosine(a, b) {
  let n = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < a.length; i++) {
    n += a[i] * b[i];
    x += a[i] ** 2;
    y += b[i] ** 2;
  }
  return n / Math.sqrt(x * y);
}
export async function similar(s, asset, q, skip) {
  const model = process.env.EMBED_MODEL;
  if (
    !model ||
    !process.env.EMBED_URL ||
    !s.allowAI ||
    codes(q).length ||
    blocked(q) ||
    !tokens(q).length
  )
    return [];
  const a = s.assets.find((x) => x.id === asset);
  const docs = s.docs.filter(
    (d) =>
      !d.old &&
      d.status === "ready" &&
      (!a || a.id === d.asset || (a.model === d.model && a.maker === d.maker)),
  );
  const items = [];
  try {
    const [query] = await embed(s, [q]);
    for (const d of docs) {
      if (d.modelKey !== model) {
        d.vectors = [];
        d.modelKey = model;
      }
      const from = d.vectors.length;
      for (let i = from; i < d.chunks.length; i += 24) {
        const batch = d.chunks.slice(i, i + 24).map((c) => c.text);
        d.vectors.push(...(await embed(s, batch)));
      }
      const dbHits = await vectorSearch(s, d, query, from);
      const matches =
        dbHits || d.vectors.map((v, i) => ({ i, score: cosine(v, query) }));
      for (const { i, score } of matches) {
        const c = d.chunks[i];
        if (
          !c ||
          skip.includes(c.text) ||
          !(score >= Number(process.env.EMBED_MIN || 0.79))
        )
          continue;
        items.push({
          ...c,
          doc: d.id,
          name: d.name,
          level: "تشابه دلالي للمراجعة",
          score: score * 0.4,
        });
      }
    }
  } catch {
    /* local search remains available */
  }
  return items.sort((a, b) => b.score - a.score).slice(0, 5);
}
