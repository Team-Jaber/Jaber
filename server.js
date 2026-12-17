import { aiConfig, observePhotos } from "./ai.js";
import { loadImage, createCanvas } from "@napi-rs/canvas";
import express from "express";
import multer from "multer";
import QRCode from "qrcode";
import { createHash } from "node:crypto";
import { spaces, create, save, blob } from "./store.js";
import {
  blocked,
  chunks,
  diagnose,
  seedDemoMaintenance,
  id,
  now,
  date,
  tokens,
  codes,
} from "./engine.js";
import { ocr, extract, spreadsheet } from "./files.js";
if (seedDemoMaintenance(spaces.get("demo"))) await save("demo");

const app = express(),
  sessions = new Map();
if (process.env.JABER_TUNNEL === "1") app.set("trust proxy", "loopback");
const upload = multer({
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
}).single("file");
const photoUpload = multer({
  limits: {
    fileSize: 2 * 1024 * 1024,
    files: 4,
    fields: 8,
    fieldSize: 16 * 1024,
  },
}).fields([
  { name: "photos", maxCount: 3 },
  { name: "file", maxCount: 1 },
]);
const progressBySession = new Map();
let paidAttempts = 0;
function meter(s, progress) {
  return {
    progress,
    reserve() {
      if (paidAttempts >= Number(process.env.DEMO_AI_LIMIT || 200))
        throw Error("demo_ai_limit");
      paidAttempts++;
    },
    record(entry) {
      (s.aiUsage ||= []).push(entry);
    },
  };
}
async function preparePhoto(file) {
  const bytes = file.buffer;
  check(
    (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
      bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    "ارفع صورة JPG أو PNG صالحة",
  );
  const image = await loadImage(bytes);
  check(
    image.width > 0 &&
      image.height > 0 &&
      image.width * image.height <= 4_194_304,
    "أبعاد الصورة كبيرة",
  );
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, image.width, image.height);
  ctx.drawImage(image, 0, 0);
  return canvas.toBuffer("image/jpeg", { quality: 85 });
}
const roles = {
  manager: "مدير المنشأة",
  tech: "فني",
  lead: "مشرف",
  docs: "مسؤول الوثائق",
  admin: "مدير المنصة",
};
const rights = {
  assets: ["docs", "lead"],
  document: ["docs", "lead"],
  part: ["lead"],
  task: ["lead"],
  review: ["lead"],
  invite: [],
  settings: [],
  issue: ["lead"],
  remove: ["docs", "lead"],
};
function validMinutes(value) {
  return (
    String(value ?? "").trim() !== "" &&
    Number.isSafeInteger(Number(value)) &&
    Number(value) >= 0
  );
}
function check(ok, msg = "تحقق من البيانات المدخلة") {
  if (!ok) throw new Error(msg);
}
function find(list, key) {
  const r = list.find((x) => x.id === key);
  check(r, "السجل غير موجود");
  return r;
}
function login(res, org, role, name) {
  const token = id();
  sessions.set(token, { org, role, name });
  res.cookie("jaber", token, {
    httpOnly: true,
    sameSite: "strict",
    maxAge: 86400000,
  });
  res.json({ ok: true });
}
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "same-origin");
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; object-src 'none'",
  );
  if (
    req.method === "POST" &&
    (!req.get("X-Jaber") ||
      (req.get("origin") &&
        new URL(req.get("origin")).host !==
          (process.env.BASE_URL
            ? new URL(process.env.BASE_URL).host
            : req.get("host"))))
  )
    return res.sendStatus(403);
  next();
});
app.use(express.static("public"));
app.use("/fonts", express.static("node_modules/@fontsource/tajawal/files"));
app.get("/icons.js", (r, res) =>
  res.sendFile("node_modules/lucide/dist/umd/lucide.min.js", {
    root: process.cwd(),
  }),
);
app.get("/scanner.js", (r, res) =>
  res.sendFile("node_modules/html5-qrcode/html5-qrcode.min.js", {
    root: process.cwd(),
  }),
);
app.use("/api", express.json({ limit: "150kb" }), (req, res, next) => {
  res.set("Cache-Control", "no-store");
  req.token = req.headers.cookie?.match(/(?:^|; )jaber=([^;]+)/)?.[1];
  req.user = sessions.get(req.token);
  next();
});
app.post("/api/login", async ({ body: b }, res) => {
  if (b.invite) {
    for (const [org, s] of spaces) {
      const u = s.people.find((u) => u.token === b.invite);
      if (u) return login(res, org, u.role, u.name);
    }
    throw Error("الدعوة غير صالحة");
  }
  if (b.org) {
    const org = id();
    check(b.org.trim() && b.name.trim());
    const s = await create(org, b.org);
    s.people.push({ token: id(), name: b.name, role: "manager", id: id() });
    await save(org);
    return login(res, org, "manager", b.name);
  }
  check(Object.hasOwn(roles, b.role));
  login(res, "demo", b.role, b.name || "أحمد سالم");
});
app.post("/api/logout", (req, res) => {
  sessions.delete(req.token);
  res.json({ ok: true });
});
app.get("/api/state", (req, res) => {
  const user = req.user;
  if (!user) return res.json({ roles });
  const s = spaces.get(user.org);
  const platform =
    user.role === "admin"
      ? [...spaces.values()].map((x) => ({
          name: x.name,
          calls: x.calls,
          questions: x.chats.reduce((n, c) => n + c.messages.length, 0),
          approved: x.orders.filter((o) => o.review === "approved").length,
          orders: x.orders.length,
          usage: x.aiUsage || [],
        }))
      : undefined;
  const manage = user.role === "manager";
  res.json({
    ...s,
    aiUsage: undefined,
    roles,
    user,
    platform,
    ai: aiConfig().ready,
    aiProvider: aiConfig().provider,
    people: manage ? s.people : [],
    audit: manage ? s.audit.slice(0, 100) : [],
    docs: s.docs.map(({ chunks, vectors, ...d }) => ({
      ...d,
      count: chunks?.length,
      pm: chunks?.find((c) => /كل \d+ يوم|every \d+ days/i.test(c.text)),
    })),
  });
});
app.use("/api", (req, res, next) => (req.user ? next() : res.sendStatus(401)));
app.get("/api/qr/:asset", async (req, res) => {
  find(spaces.get(req.user.org).assets, req.params.asset);
  const url =
    (process.env.BASE_URL || req.protocol + "://" + req.get("host")) +
    "/?asset=" +
    req.params.asset;
  res.type("png").send(await QRCode.toBuffer(url, { width: 420 }));
});
app.get("/api/page/:doc/:page", (req, res) => {
  const d = find(spaces.get(req.user.org).docs, req.params.doc);
  res.type("text/plain; charset=utf-8").send(
    d.name +
      "\n\n" +
      d.chunks
        .filter((c) => c.page === +req.params.page)
        .map((c) => c.text)
        .join("\n\n"),
  );
});
app.get("/api/file/:key", async (req, res) => {
  const s = spaces.get(req.user.org),
    key = req.params.key,
    d = s.docs.find((d) => d.id === key);
  check(
    d ||
      s.chats.some((c) =>
        c.messages.some((m) => m.image === key || m.images?.includes(key)),
      ),
  );
  if (["xlsx", "csv"].includes(d?.ext)) res.attachment("original." + d.ext);
  res.type(d?.ext || "jpg").send(await blob(req.user.org, key));
});
let pending = Promise.resolve();
function processDoc(org, d) {
  pending = pending
    .then(async () => {
      try {
        const pages = await extract(await blob(org, d.id), d.ext);
        d.weak = pages.flatMap((t, i) => (t.trim().length < 12 ? [i + 1] : []));
        d.chunks = chunks(pages);
        check(d.chunks.length, "لم أستطع قراءة النص. جرّب نسخة أوضح.");
        d.status = "ready";
        for (const x of spaces.get(org).docs)
          if (
            x.asset === d.asset &&
            x.name === d.name &&
            x.status === "ready" &&
            x.version < d.version
          )
            x.old = true;
      } catch (e) {
        d.status = "failed";
        d.error = e.message.slice(0, 180);
      }
      await save(org);
    })
    .catch(console.error);
}
for (const [org, s] of spaces)
  for (const d of s.docs) if (d.status === "pending") processDoc(org, d);
app.get("/api/progress/:job", (req, res) => {
  res.json({ stage: progressBySession.get(req.token + ":" + req.params.job) });
});
app.post(
  "/api/do/:op",
  (req, res, next) =>
    (req.params.op === "ask" ? photoUpload : upload)(req, res, next),
  async (req, res) => {
    const { org, role, name } = req.user,
      s = spaces.get(org),
      b = req.body,
      op = req.params.op,
      f = req.file;
    const audit = (action) =>
      s.audit.unshift({
        action,
        name,
        time: now(),
        target: b.id || b.asset || b.title || "",
      });
    if (
      role === "admin" ||
      (rights[op] && role !== "manager" && !rights[op].includes(role))
    ) {
      audit("رفض " + op);
      await save(org);
      return res.status(403).json({ error: "لا تملك الصلاحية" });
    }
    const ext = f?.originalname.split(".").pop().toLowerCase();
    const asset = () => find(s.assets, b.asset);
    const fields = (...keys) =>
      Object.fromEntries(
        keys.map((k) => [
          k,
          String(b[k] ?? "")
            .trim()
            .slice(0, 5000),
        ]),
      );
    const rows = async () => {
      check(f && ["xlsx", "csv"].includes(ext));
      return (await spreadsheet(f.buffer, ext)).slice(1);
    };
    let result = {};
    switch (op) {
      case "assets": {
        const data = f
          ? await rows()
          : [
              [
                b.tag,
                b.title,
                b.model,
                b.maker,
                b.location,
                b.installed,
                b.warranty,
              ],
            ];
        const tags = new Set(s.assets.map((x) => x.tag));
        const incoming = data.map(
          ([tag, title, model, maker, location, installed, warranty]) => {
            check(
              title && model && tag && !tags.has(tag),
              "رقم الأصل مكرر أو البيانات ناقصة",
            );
            tags.add(tag);
            return {
              id: id(),
              tag,
              title,
              model,
              maker,
              location,
              installed,
              warranty,
            };
          },
        );
        check(incoming.length);
        s.assets.push(...incoming);
        result.asset = incoming[0].id;
        break;
      }
      case "document": {
        const a = asset();
        check(
          f &&
            f.size > 0 &&
            ["xlsx", "csv", "pdf", "txt", "png", "jpg", "jpeg"].includes(ext),
          "صيغة غير مدعومة",
        );
        const hash = createHash("sha256").update(f.buffer).digest("hex");
        const prev = s.docs.filter((x) => x.asset === a.id);
        if (prev.some((x) => x.hash === hash) && !b.replace)
          return res.json({ duplicate: true });
        const filename =
          prev.find((x) => x.hash === hash && !x.old)?.name ||
          Buffer.from(f.originalname, "latin1").toString("utf8");
        const d = {
          asset: a.id,
          model: a.model,
          maker: a.maker,
          id: id(),
          type: b.type,
          name: filename,
          hash,
          ext,
          status: "pending",
          version:
            1 +
            Math.max(
              0,
              ...prev.filter((x) => x.name === filename).map((x) => x.version),
            ),
        };
        await blob(org, d.id, f.buffer);
        s.docs.unshift(d);
        processDoc(org, d);
        break;
      }
      case "remove": {
        const d = find(s.docs, b.id);
        d.old = true;
        break;
      }
      case "photo": {
        check(f && ["jpg", "jpeg", "png"].includes(ext));
        const t = await ocr(f.buffer, true);
        result.text = codes(t).join(" ") || t.slice(0, 300);
        check(result.text, "قرّب الكاميرا من الرمز وأعد التصوير بدون وهج");
        break;
      }
      case "ask": {
        if (b.asset) asset();
        const q = fields("q").q;
        const incoming = [
          ...(req.files?.photos || []),
          ...(req.files?.file || []),
        ];
        check((q || incoming.length) && incoming.length <= 3);
        const progressKey = req.token + ":" + String(b.job || "").slice(0, 80);
        check(!progressBySession.has(progressKey), "المحادثة قيد المعالجة");
        const progress = (stage) => progressBySession.set(progressKey, stage);
        const options = meter(s, progress);
        progress("التحقق من الصور");
        try {
          let c = b.id
            ? find(s.chats, b.id)
            : {
                id: id(),
                asset: b.asset,
                name,
                start: now(),
                status: "open",
                messages: [],
              };
          check(c.asset === b.asset && c.status !== "closed");
          const last = c.messages.at(-1);
          const photos = await Promise.all(incoming.map(preparePhoto));
          let observations = [],
            imageNotice = "";
          if (photos.length) {
            progress("قراءة الصور المرفقة");
            try {
              check(s.allowAI && s.calls < s.limit && aiConfig().ready);
              s.calls++;
              observations = await observePhotos(
                photos.map(
                  (image) =>
                    "data:image/jpeg;base64," + image.toString("base64"),
                ),
                q,
                options,
              );
            } catch {
              imageNotice =
                "تعذّر تحليل الصور بالنموذج. حاول مرة أخرى أو اكتب الوصف ورمز الخطأ.";
            }
          }
          const readable = observations.filter((photo) => photo.readable);
          const model = b.asset ? asset().model : "";
          const mismatch =
            model &&
            readable.some(
              (photo) =>
                photo.model &&
                photo.model.toUpperCase().replace(/[^A-Z0-9]/g, "") !==
                  model.toUpperCase().replace(/[^A-Z0-9]/g, ""),
            );
          const visualTerms = readable
            .flatMap((photo) => [
              ...photo.codes,
              photo.model
                ? photo.observation.replaceAll(photo.model, "")
                : photo.observation,
            ])
            .filter(Boolean)
            .join(" ");
          const query = [
            q &&
            last?.answer.question &&
            !last.answer.notFound &&
            !last.answer.items.length &&
            !codes(q).length &&
            !photos.length
              ? last.q
              : "",
            q,
            visualTerms,
          ]
            .filter(Boolean)
            .join(" ");
          const done =
            !photos.length &&
            /^(?:تمت? (?:صيانة|صيانه|تغيير|تبديل|إصلاح|اصلاح|استبدال|تركيب|تنظيف|فحص)|قمت ب|بدلت|غيرت|صلحت|استبدلت)/.test(
              q,
            ) &&
            !/لسه|لسا|ما زال|مازال|ما انحل|ما اشتغل|باقي|[?؟]/.test(q);
          const answer = blocked(q)
            ? { danger: true, items: [] }
            : done
              ? { done: true, items: [] }
              : mismatch
                ? {
                    items: [],
                    question:
                      "موديل الصورة يبدو مختلفًا. تأكد من الجهاز المحدد أو ارفع صورة أوضح للملصق.",
                  }
                : !query || (photos.length && !b.asset)
                  ? {
                      items: [],
                      question:
                        photos.length && !b.asset
                          ? "حدد الجهاز للبحث في دليله."
                          : "",
                    }
                  : await diagnose(s, b.asset, query, [], options);
          if (photos.length)
            answer.visual = { observations, notice: imageNotice };
          progress("حفظ المحادثة والصور");
          const images = [];
          for (const photo of photos) {
            const key = id();
            await blob(org, key, photo);
            images.push(key);
          }
          check(
            c.status !== "closed" && last === c.messages.at(-1),
            "تغيّرت المحادثة. افتح السجل للتحديث.",
          );
          if (!b.id) s.chats.unshift(c);
          c.messages.push({
            q,
            query,
            images,
            normal: tokens(q),
            answer,
            time: now(),
            author: name,
          });
          result.chat = c.id;
        } catch (error) {
          await save(org);
          throw error;
        } finally {
          progressBySession.delete(progressKey);
        }
        break;
      }
      case "feedback": {
        const c = find(s.chats, b.id),
          m = c.messages.at(-1);
        check(c.status !== "closed");
        check(["escalated", "retry"].includes(b.status));
        if (b.status === "escalated") c.status = "escalated";
        else {
          check(m.answer.items.length, "لا توجد نتائج إضافية لهذه الرسالة");
          const skip = c.messages
            .filter((x) => x.rejected || x === m)
            .flatMap((x) => x.answer.items.map((y) => y.text));
          const answer = await diagnose(s, c.asset, m.query, skip, meter(s));
          check(
            c.status !== "closed" && c.messages.at(-1) === m,
            "تغيّرت المحادثة. افتح السجل للتحديث.",
          );
          m.rejected = true;
          c.messages.push({
            q: m.q,
            query: m.query,
            author: name,
            time: now(),
            retry: true,
            answer,
          });
        }
        m.note = b.note;
        break;
      }
      case "order": {
        asset();
        const c = b.chat && find(s.chats, b.chat);
        const { issue, action, cause } = fields("issue", "action", "cause");
        check(
          issue && action && cause && validMinutes(b.minutes),
          "أكمل بيانات التقرير وتأكد من مدة الإصلاح",
        );
        if (c) {
          check(c.asset === b.asset && c.status !== "closed");
          c.status = "closed";
          c.end = now();
        }
        const order = {
          id: id(),
          name,
          time: now(),
          review: "pending",
          ...fields(
            "chat",
            "asset",
            "issue",
            "cause",
            "action",
            "sku",
            "minutes",
            "note",
          ),
        };
        s.orders.unshift(order);
        result.order = order.id;
        break;
      }
      case "review": {
        const o = find(s.orders, b.id);
        check(
          ["approved", "rejected"].includes(b.review) && o.review === "pending",
        );
        o.review = b.review;
        o.reviewer = name;
        break;
      }
      case "part":
        asset();
        check(b.title && b.sku && Number.isInteger(+b.qty) && +b.qty >= 0);
        s.parts.push({
          ...fields("asset", "title", "sku"),
          qty: +b.qty,
          id: id(),
        });
        break;
      case "request": {
        const part = find(s.parts, b.id);
        s.requests.unshift({ id: id(), part: part.id, name, time: now() });
        break;
      }
      case "issue": {
        const r = find(s.requests, b.id),
          p = find(s.parts, r.part);
        check(!r.issued && p.qty > 0, "الرصيد لا يكفي");
        p.qty--;
        r.issued = now();
        break;
      }
      case "task": {
        const data = f
          ? await rows()
          : [[asset().tag, b.title, b.due, b.days, b.checks]];
        const tasks = data.map(([tag, title, due, days, checks]) => {
          const a = s.assets.find((x) => x.tag === tag);
          check(
            a &&
              title &&
              due &&
              /^\d{4}-\d{2}-\d{2}$/.test(due) &&
              Number.isFinite(Date.parse(due)) &&
              date(0, due) === due &&
              Number.isInteger(+days) &&
              +days > 0 &&
              +days <= 3650,
          );
          return {
            id: id(),
            asset: a.id,
            title,
            due: date(0, due),
            days: +days,
            checks: checks || title,
          };
        });
        check(tasks.length);
        s.tasks.push(...tasks);
        break;
      }
      case "complete": {
        const t = find(s.tasks, b.id);
        check(
          b.checked?.replace(/\r\n?/g, "\n") ===
            t.checks.replace(/\r\n?/g, "\n") &&
            b.due === t.due &&
            validMinutes(b.minutes),
        );
        t.due = date(
          t.days,
          Math.max(Date.parse(t.due), Date.now() + 10800000),
        );
        t.last = now();
        s.orders.unshift({
          id: id(),
          asset: t.asset,
          name,
          time: now(),
          issue: t.title,
          cause: "صيانة وقائية",
          action: t.checks,
          review: "pm",
          minutes: b.minutes,
        });
        break;
      }
      case "invite":
        check(
          ["docs", "manager", "lead", "tech"].includes(b.role) &&
            b.name &&
            b.email,
        );
        s.people.unshift({
          ...fields("name", "role", "email"),
          token: id(),
          id: id(),
        });
        break;
      case "settings":
        check(
          b.name?.trim() && Number.isSafeInteger(+b.limit) && +b.limit >= 0,
        );
        s.name = b.name;
        s.limit = +b.limit;
        s.allowAI = !!b.allowAI;
        break;
      default:
        throw Error("عملية غير معروفة");
    }
    audit(op);
    await save(org);
    res.json(result);
  },
);
app.use((err, req, res, next) => res.status(400).json({ error: err.message }));
app.listen(Number(process.env.PORT || 3090), "127.0.0.1", () =>
  console.log("http://127.0.0.1:" + (process.env.PORT || 3090)),
);
