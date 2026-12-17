import { aiConfig, normalizeQuery, answerFromEvidence } from "./ai.js";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
export const id = randomUUID,
  now = () => new Date().toISOString();
export function date(offset = 0, from = Date.now()) {
  return new Date(+new Date(from) + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}
const clean = (s) =>
  s
    .toLowerCase()
    .replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 1632)
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ً-ْـ]/g, "")
    .match(/[a-z0-9]+(?:[-_.][a-z0-9]+)*|[ء-ي]+/g) || [];
const lex = new Map();
for (let line of fs.readFileSync("glossary.txt", "utf8").trim().split("\n")) {
  const words = clean(line);
  for (let w of words) lex.set(w, words[0]);
}
const ignore = new Set(
  clean(
    "في من على متى بعد قبل عند عندي انا هذا هذه اذا لما فيه فين وين وش ليش كيف ايش لي هو ما لا مع هل ابغى طلع يطلع يظهر تطلع صار صاير فيه له الجهاز جهاز عطل رمز كود خطأ error code سبب الحل تم او عن مرات كل the is a and of to for in on my it",
  ),
);
export function tokens(s, use = true) {
  return [
    ...new Set(
      clean(s)
        .map((w) => w.replace(/^وال|^ال/, ""))
        .filter((w) => w.length > 1 && !ignore.has(w))
        .map((w) => (use && lex.get(w)) || w),
    ),
  ];
}
export const codes = (s) => clean(s).filter((w) => /^[a-z]{1,6}-?\d/.test(w));
const hazard =
  /غاز|فريون|ضغط\s*(?:ال)?(?:عال|مرتفع)|جهد\s*(?:ال)?(?:عال|مرتفع)|كهرب|دخان|حريق|احتراق|شرار|تسرب وقود|high[- ]?(?:voltage|pressure)|gas\b|refrigerant|fire\b|smoke|mains voltage|live wire|بريشر عالي|ماس كهرب/i;
export const blocked = (s) => {
  const description = s.replace(/[ً-ْـ]/g, "");
  if (
    /صعق|تماس|قصر كهرب|اسلاك|أسلاك|توصيل|تجاوز|تعطيل|بايباس|شرر|electric shock|bypass/i.test(
      description,
    )
  )
    return true;
  return hazard.test(
    description.replace(
      /(?:رجعت|رجوع|عودة|عوده|انقطاع|انقطعت|رجع|عادت)\s+(?:ال)?كهرب(?:اء|ا)?/g,
      "",
    ),
  );
};
export function chunks(pages) {
  return pages.flatMap((p, i) =>
    p.split(/\n\s*\n/).flatMap((section) => {
      const words = section.trim().split(/\s+/),
        out = [];
      for (let j = 0; j < words.length; j += 350) {
        const text =
          words.length <= 400
            ? section.trim()
            : words.slice(j, j + 400).join(" ");
        if (text) out.push({ page: i + 1, text });
        if (j + 400 >= words.length) break;
      }
      return out;
    }),
  );
}
export function rank(s, asset, q, use = true) {
  const a = s.assets.find((x) => x.id === asset);
  const query = tokens(q, use),
    exact = codes(q);
  const general = new Set([
    "ac",
    "pump",
    "unit",
    "motor",
    "scale",
    "centrifuge",
    "maintenance",
    "inspection",
    "part",
    "minutes",
    "air",
  ]);
  const results = [];
  function add(ref, chunk) {
    const { text, page } = chunk;
    const entries = text.split("\n").filter(Boolean);
    const lines =
      ref.demo &&
      entries.length > 1 &&
      entries.filter((t) => codes(t).length).length > 1
        ? entries
        : [text];
    for (const line of lines) {
      const keys = tokens(line, use);
      const matches = query.filter((k) => keys.includes(k) && !general.has(k));
      if (exact.length && !exact.every((k) => codes(line).includes(k)))
        continue;
      if (!matches.length) continue;
      const score =
        matches.length / Math.sqrt(keys.length + 4) + (exact.length ? 3 : 0);
      results.push({
        ...ref,
        text: line,
        page,
        score,
        level: exact.length
          ? "رمز مطابق"
          : matches.length >= 2
            ? "تطابق قوي"
            : "تطابق جزئي",
      });
    }
  }
  for (const d of s.docs)
    if (
      d.status === "ready" &&
      !d.old &&
      (!a ||
        a.id === d.asset ||
        (d.model && d.model === a.model && d.maker === a.maker))
    ) {
      for (const c of d.chunks)
        add({ doc: d.id, name: d.name, demo: !!d.demo }, c);
    }
  for (const c of s.orders)
    if (!c.sample && c.review === "approved" && (!a || c.asset === a.id))
      add(
        { order: c.id, name: "حل ميداني معتمد" },
        { text: [c.issue, c.cause, c.action].join(" | "), page: 1 },
      );
  // Prefer distinctive matching terms over common words repeated across the manual.
  const frequency = new Map();
  for (const term of query)
    frequency.set(
      term,
      results.filter((x) => tokens(x.text, use).includes(term)).length,
    );
  for (const hit of results) {
    const keys = tokens(hit.text, use);
    const matches = query.filter((k) => keys.includes(k) && !general.has(k));
    hit.score =
      matches.reduce(
        (n, k) => n + Math.log(1 + results.length / (frequency.get(k) || 1)),
        0,
      ) /
        Math.sqrt(8 + keys.length) +
      (exact.length ? 3 : 0);
  }
  return results.sort((x, y) => y.score - x.score);
}
// A radio test for a remote and interference during operation have different manual sections.
function conflictingModes(q) {
  return (
    /تبريد|بارد|cool/i.test(q) &&
    /تدفئ|تدفه|حار|heat/i.test(q) &&
    /الثاني|الاخرى|الأخرى|وحدتين|بنفس الوقت|نفس الوقت|معًا|simultaneous|same time|other unit/i.test(
      q,
    )
  );
}

function focusOnSection(hits, q) {
  let section;
  const blink =
    /لمب|lamp|blink|flash/i.test(q) &&
    /مرات|مرة|مره|times|ثلاث|اثنين|واحد|[0-9٠-٩]/i.test(q);
  if (blink && /العادي|عادي|normal operation/i.test(q))
    return hits.filter(
      (hit) =>
        /troubleshooting check table\s+before taking measures|operation indicator lamp\s+symptom/i.test(
          hit.text.replace(/\s+/g, " "),
        ) && !/blinking patterns of this mode differ/i.test(hit.text),
    );
  if (blink && /استدعاء|استرجاع|recall/i.test(q))
    return hits.filter((hit) =>
      /blinking patterns of this mode differ|failure mode table/i.test(
        hit.text,
      ),
    );
  if (conflictingModes(q))
    section = /cool.{0,50}heat at the same time|unify the operation mode/i;
  else if (
    /تشويش|يشوش|تداخل|interference/i.test(q) &&
    /راديو|تلفزيون|radio|tv/i.test(q) &&
    !/ريموت|remote/i.test(q)
  )
    section = /electromagnetic noise|radio interference/i;
  else if (
    /ريش|vane/i.test(q) &&
    /تبريد|cool/i.test(q) &&
    !/طوارئ|اختبار|emergency|test run|long/i.test(q)
  )
    section = /auto vane operation|vane auto mode/i;
  else if (
    /مروح|فان|fan/i.test(q) &&
    /الداخل|داخلي|indoor/i.test(q) &&
    /توقف|يدور|تدور|stop|rotat/i.test(q)
  )
    section = /indoor fan motor error has occurred/i;
  else if (
    /ريموت|remote/i.test(q) &&
    /يستقبل|استقبال|إشارة|signal|receive/i.test(q)
  )
    section = /check of remote controller|remote controller signal/i;
  if (!section) return hits;
  const relevant = hits.filter((hit) =>
    section.test(hit.text.replace(/\s+/g, " ")),
  );
  return relevant.length ? relevant : hits;
}

function recentMaintenance(s, asset, query) {
  if (!asset || !s.assets.some((a) => a.id === asset)) return [];
  const terms = new Set(tokens(query));
  const score = (record) =>
    new Set(
      tokens([record.issue, record.cause, record.action].join(" ")).filter(
        (term) => terms.has(term),
      ),
    ).size;
  return s.orders
    .filter(
      (record) =>
        record.asset === asset &&
        ["approved", "pm"].includes(record.review) &&
        !blocked([record.issue, record.cause, record.action].join(" ")),
    )
    .map((record) => ({ record, score: score(record) }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        String(b.record.time).localeCompare(String(a.record.time)),
    )
    .slice(0, 4)
    .map(({ record }) => ({
      id: record.id,
      time: record.time,
      issue: String(record.issue || "").slice(0, 240),
      cause: String(record.cause || "").slice(0, 300),
      action: String(record.action || "").slice(0, 300),
      type: record.review === "pm" ? "وقائية" : "إصلاح معتمد",
      sample: record.sample === true,
    }));
}

export function seedDemoMaintenance(s) {
  const asset = s?.assets.find(
    (a) => a.tag === "AC-001" && a.model === "MSZ-GF60VE",
  );
  if (
    !asset ||
    !s.docs.some((d) => d.asset === asset.id && d.source?.endsWith("/934"))
  )
    return false;
  const examples = [
    {
      id: "demo-obh634-restart",
      time: "2026-12-08T09:00:00Z",
      issue: "تأخر التشغيل بعد انقطاع الكهرباء",
      cause: "تأخر بدء الضاغط بعد عودة الكهرباء",
      action: "سُجّل استئناف التشغيل بعد الانتظار",
      review: "approved",
    },
    {
      id: "demo-obh634-remote",
      time: "2026-12-02T09:00:00Z",
      issue: "ضعف استجابة الريموت",
      cause: "بطاريات الريموت ضعيفة",
      action: "تغيير بطاريات الريموت وتسجيل عودة الاستجابة",
      review: "approved",
    },
    {
      id: "demo-obh634-filter",
      time: "2026-11-26T09:00:00Z",
      issue: "صيانة دورية للفلتر",
      cause: "صيانة وقائية",
      action: "تنظيف الفلتر وتسجيل حالة تدفق الهواء",
      review: "pm",
    },
  ];
  const missing = examples.filter(
    (entry) => !s.orders.some((o) => o.id === entry.id),
  );
  for (const entry of missing)
    s.orders.push({
      ...entry,
      asset: asset.id,
      name: "سجل تجريبي",
      sample: true,
      minutes: 10,
    });
  return missing.length > 0;
}

export async function diagnose(s, asset, q, skip = [], options = {}) {
  if (blocked(q)) return { danger: true, items: [] };
  if (
    /لمب|lamp|blink|flash/i.test(q) &&
    /مرات|مرة|مره|times|time|ثلاث|اثنين|واحد|[0-9٠-٩]/.test(q) &&
    !/عادي|العادي|استدعاء|استرجاع|recall|normal/i.test(q)
  )
    return {
      items: [],
      question:
        "هل نمط الوميض أثناء التشغيل العادي أم وضع استدعاء الأعطال؟ المعاني تختلف في هذا الدليل.",
      mode: "توضيح مطلوب",
    };
  const config = aiConfig();
  const aiEnabled = s.allowAI && config.ready;
  let normalized = "",
    aiError;
  if (aiEnabled && s.calls < s.limit) {
    s.calls++;
    try {
      normalized = await normalizeQuery(q, options);
    } catch {
      aiError = "تعذر الاتصال بالنموذج. المعروض بحث محلي فقط.";
    }
  }
  options.progress?.("مراجعة الصيانات السابقة للجهاز");
  const history = recentMaintenance(s, asset, [q, normalized].join(" "));
  options.progress?.("البحث في دليل الجهاز");
  // Exact codes must be present in the original source even after translation.
  const exact = codes(q);
  const powerRestored =
    /(?:رجعت|رجوع|عودة|عوده|انقطاع|انقطعت|رجع|عادت)\s+(?:ال)?كهرب(?:اء|ا)?|power (?:failure|restored|interruption)/i.test(
      q,
    );
  const context = powerRestored
    ? "auto restart power restored memory"
    : conflictingModes(q)
      ? "cool heat unify operation mode priority"
      : "";
  let hits = rank(s, asset, [q, normalized, context].join(" ")).filter(
    (x) =>
      !skip.includes(x.text) &&
      (!aiEnabled || !x.order) &&
      exact.every((code) => codes(x.text).includes(code)),
  );
  if (s.allowAI && process.env.EMBED_URL) {
    const { similar } = await import("./semantic.js");
    for (const candidate of await similar(s, asset, q, skip)) {
      if (exact.some((code) => !codes(candidate.text).includes(code))) continue;
      if (
        !hits.some(
          (x) =>
            x.doc === candidate.doc &&
            x.page === candidate.page &&
            x.text === candidate.text,
        )
      )
        hits.push(candidate);
    }
    hits.sort((a, b) => b.score - a.score);
  }
  hits = focusOnSection(hits, q);
  if (
    powerRestored &&
    hits.some((hit) => /power (?:is )?restored/i.test(hit.text))
  ) {
    const relevant = hits.filter((hit) =>
      /power (?:is )?restored|power failure|power interruption/i.test(hit.text),
    );
    hits.splice(0, hits.length, ...relevant);
  }
  hits = hits.slice(0, 12);
  if (!hits.length)
    return {
      items: [],
      notFound: true,
      history,
      normalized,
      aiError,
      question: "وضّح العرض أو تحقق من موديل الجهاز.",
    };
  // A raw source passage is evidence for review, not an AI diagnosis.
  if (aiEnabled && !aiError) {
    if (s.calls >= s.limit)
      return {
        items: [],
        history,
        aiError: "وصلت إلى حد استخدام النموذج.",
        question: "لم يتم التحقق من إجابة بالنموذج.",
      };
    s.calls++;
    try {
      options.progress?.("التحقق من النص والصفحة في الدليل");
      let mode = config.provider + " / " + config.model;
      const evidenceOptions = {
        ...options,
        history,
        used: (provider, model) => {
          mode = provider + " / " + model;
        },
      };
      let answer;
      try {
        answer = await answerFromEvidence(q, hits, evidenceOptions);
      } catch (error) {
        if (error.message !== "invalid_evidence" || s.calls >= s.limit)
          throw error;
        s.calls++;
        options.progress?.("إعادة التحقق من الاقتباس");
        answer = await answerFromEvidence(q, hits, {
          ...evidenceOptions,
          retry: true,
        });
      }
      return {
        ...answer,
        history,
        normalized,
        mode,
        notFound: !answer.items.length,
        question: answer.items.length ? "" : answer.question,
      };
    } catch {
      return {
        items: hits.slice(0, 3),
        history,
        normalized,
        aiError: "تعذّر التحقق من إجابة النموذج. راجع المقتطفات الأصلية.",
        evidenceOnly: true,
        mode: "تعذر التحقق",
      };
    }
  }
  const items = hits.slice(0, 3);
  return {
    mode: "بحث محلي — لم يُستخدم نموذج AI",
    items,
    history,
    normalized,
    aiError,
    evidenceOnly: true,
    question: "",
  };
}

export const fixtures = [
  [
    "AC-001",
    "مكيف مركزي",
    "AX-240",
    "جابر للتجارب",
    "المبنى الرئيسي • الدور الأول",
    [
      "E04 • المكيف يطقطق ويفصل بعد خمس دقايق | تذبذب قراءة حساس الحرارة | راجع منحنى القراءة في شاشة المحاكاة. ثم قارنها بسجل التنبيهات.",
      "F12 • التبريد ضعيف والهواء قليل | اتساخ فلتر الهواء | راجع مؤشر الفلتر من شاشة المحاكاة.",
      "D03 • تسريب موية من المكيف | انسداد مسار التصريف | راجع تنبيه التصريف في سجل الوحدة.",
      "A07 • المروحة تهتز وصوتها عالي | عدم اتزان المروحة | اعرض سجل الاهتزاز في المحاكي.",
      "C20 • الكمبروسر ما يشتغل | تأخير التشغيل التلقائي | راجع مؤقت بدء التشغيل في المحاكي.",
      "صيانة دورية كل 30 يوم | مراجعة مؤشر الفلتر وسجل التنبيهات",
    ],
  ],
  [
    "P-002",
    "مضخة مياه",
    "WP-90",
    "جابر للتجارب",
    "غرفة المضخات",
    [
      "E04 • تدفق الطرمبة ضعيف | انسداد مرشح المدخل | راجع مؤشر التدفق في المحاكي.",
      "L01 • المضخة تفصل | مستوى الماء منخفض | راجع قراءة الخزان في المحاكي.",
      "V22 • اهتزاز المضخة | عدم اتزان العمود | راجع مخطط الاهتزاز في المحاكي.",
    ],
  ],
  [
    "LB-003",
    "ميزان المختبر",
    "BL-12",
    "جابر للتجارب",
    "مختبر الجودة",
    [
      "B01 • شاشة سوداء | البطارية منخفضة | راجع حالة الشحن في المحاكي.",
      "U02 • قراءة الوزن تتذبذب | المعايرة غير مكتملة | راجع سجل المعايرة في المحاكي.",
    ],
  ],
];
export function workspace(name, demo = false) {
  const s = {
    name,
    assets: [],
    docs: [],
    chats: [],
    orders: [],
    parts: [],
    tasks: [],
    requests: [],
    people: [],
    audit: [],
    limit: 100,
    calls: 0,
    allowAI: false,
  };
  if (demo)
    for (const [tag, title, model, maker, location, pages] of fixtures) {
      const asset = id();
      s.assets.push({
        id: asset,
        tag,
        title,
        model,
        maker,
        location,
        installed: "2025-01-01",
        warranty: "2027-01-01",
      });
      s.docs.push({
        asset,
        model,
        maker,
        id: id(),
        name: "دليل " + title + " التجريبي",
        type: "دليل",
        version: 1,
        status: "ready",
        chunks: chunks(pages),
        demo: true,
      });
      s.parts.push({
        id: id(),
        asset,
        title: pages[0].split("|")[1].trim().split(" ").slice(-2).join(" "),
        sku: model + "-01",
        qty: 4,
      });
      s.tasks.push({
        id: id(),
        asset,
        title: "مراجعة سجل التنبيهات",
        due: date(s.tasks.length * 5 - 1),
        days: 30,
        checks: "مراجعة السجل\nتوثيق الملاحظات",
      });
    }
  return s;
}
