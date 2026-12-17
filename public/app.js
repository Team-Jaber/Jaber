const $ = (s) => document.querySelector(s),
  dialog = $("dialog"),
  app = $("#app"),
  params = new URLSearchParams(location.search);
let s,
  view = "diagnosis",
  asset = params.get("asset") || "",
  chat = "",
  photos = [],
  photoGeneration = 0,
  preparingPhoto = false,
  scanner,
  timeout,
  loading = false,
  globalSearch = false;
const h = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const icon = (n) => '<i data-lucide="' + n + '"></i>';
const btn = (text, act, ic = "", cl = "", key = "") =>
  `<button type="button" class="${cl}" data-act="${act}" data-id="${h(key)}" aria-label="${h(text || { mic: "إملاء صوتي", menu: "القائمة", alerts: "التنبيهات", close: "إغلاق", logout: "تسجيل الخروج" }[act] || act)}">${ic ? icon(ic) : ""}${text ? "<span>" + text + "</span>" : ""}</button>`;
const pill = (t, c = "") => `<span class="pill ${c}">${h(t)}</span>`;
const box = (t) => "<section>" + t + "</section>",
  empty = (t = "لا توجد سجلات بعد") => '<p class="empty">' + t + "</p>";
const get = (arr, id) => arr.find((x) => x.id === id);
const device = (id) => get(s.assets, id) || {},
  title = (id) => h(device(id).title || "المعرفة العامة");
const time = (t) =>
  new Date(t).toLocaleString("ar-SA-u-ca-gregory", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const today = (n = 0) =>
  new Date(Date.now() + 10800000 + n * 86400000).toISOString().slice(0, 10);
const lead = () => ["lead", "manager"].includes(s.user.role),
  docs = () => lead() || s.user.role === "docs";
const list = (a, fn) => a.map(fn).join("") || empty();
const row = (a, b = "") =>
  `<div class="row"><div>${a}</div><div class="flex">${b}</div></div>`;
const options = (arr, val) =>
  arr
    .map(
      ([k, v]) =>
        `<option value="${h(k)}" ${k === val ? "selected" : ""}>${h(v)}</option>`,
    )
    .join("");
const select = (key, label, opts, val) =>
  `<label>${label}<select name="${key}" required>${options(opts, val)}</select></label>`;
const assets = () =>
  select(
    "asset",
    "الجهاز",
    s.assets.map((a) => [a.id, a.title + " • " + a.tag]),
    asset,
  );
const input = (key, label, value = "", type = "text", required = true) =>
  `<label>${label}<input name="${key}" type="${type}" value="${h(value)}" ${type === "number" ? 'min="0"' : ""} ${required ? "required" : ""}></label>`;
const area = (key, label, value = "", req = true) =>
  `<label>${label}<textarea name="${key}" ${req ? "required" : ""}>${h(value)}</textarea></label>`;
const hidden = (k, v) => `<input type="hidden" name="${k}" value="${h(v)}">`;
const form = (op, body, submit = "حفظ") =>
  `<form data-op="${op}">${body}<button class="primary">${submit}</button></form>`;
const icons = () => lucide.createIcons();
function modal(name, html) {
  dialog.innerHTML =
    row("<h2>" + name + "</h2>", btn("", "close", "x", "bare")) + html;
  dialog.showModal();
  icons();
}
function toast(msg) {
  if (dialog.open) {
    let p = dialog.querySelector(".notice");
    if (!p) {
      p = document.createElement("p");
      p.className = "notice warn";
      dialog.firstElementChild.after(p);
    }
    p.textContent = msg;
    return;
  }
  clearTimeout(timeout);
  $("#toast").textContent = msg;
  timeout = setTimeout(() => ($("#toast").textContent = ""), 4500);
}
async function api(path, body) {
  const multi = body instanceof FormData;
  const r = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: {
            "X-Jaber": "1",
            ...(multi ? {} : { "Content-Type": "application/json" }),
          },
          body: multi ? body : JSON.stringify(body),
        }
      : {},
  );
  if (r.status === 401) {
    location.reload();
    throw Error("انتهت الجلسة");
  }
  const json = await r.json().catch(() => {
    throw Error("انقطع الاتصال بالخادم. تأكد من رابط العرض وأعد المحاولة.");
  });
  if (!r.ok) throw Error(json.error || "تعذر تنفيذ الطلب");
  return json;
}
const nav = {
  diagnosis: ["messages-square", "التشخيص الذكي"],
  devices: ["boxes", "الأجهزة"],
  library: ["book-open-text", "مكتبة الوثائق"],
  history: ["history", "سجل المحادثات"],
  reports: ["clipboard-list", "أوامر العمل"],
  tasks: ["calendar-check", "الصيانة الوقائية"],
  parts: ["package", "قطع الغيار"],
  stats: ["chart-no-axes-combined", "لوحة المشرف"],
  team: ["users", "فريق العمل"],
  settings: ["settings-2", "الإعدادات"],
  platform: ["building-2", "إدارة المنصة"],
};
const logo =
  '<div class="logo"><img src="/logo.svg" width="42"><b>جابر</b></div>';
const roles = () => Object.entries(s.roles);
function login() {
  return (
    '<main class="login">' +
    box(
      logo +
        "<h2>أهلًا بك في جابر</h2><p>مساحة تجريبية مفتوحة • استخدم بيانات وهمية فقط</p>" +
        form(
          "login",
          input("name", "الاسم", "أحمد سالم") +
            select("role", "الدخول بصفة", roles(), "manager"),
          "دخول التجربة",
        ) +
        "<details><summary>إنشاء جهة تجريبية</summary>" +
        form(
          "login",
          input("org", "اسم الجهة") + input("name", "اسم المدير"),
          "إنشاء",
        ) +
        "</details>",
    ) +
    "</main>"
  );
}
function render() {
  app.classList.remove("show");
  if (!s.user) {
    app.innerHTML = login();
    return;
  }
  const admin = s.user.role === "admin";
  if (admin) view = "platform";
  const links = admin
    ? ["platform"]
    : Object.keys(nav).filter(
        (k) =>
          k !== "platform" &&
          (k !== "stats" || lead()) &&
          (!["team", "settings"].includes(k) || s.user.role === "manager"),
      );
  if (!links.includes(view)) view = links[0];
  const due = s.tasks.filter((t) => t.due <= today(3));
  const body = {
    diagnosis,
    devices,
    library,
    history: conversations,
    reports,
    tasks,
    parts,
    stats,
    team,
    settings,
    platform,
  }[view]();
  app.innerHTML = `<aside>${logo}<div class="org">${icon("building-2")}<strong>${h(s.name)}</strong>${pill("تجريبي")}</div><nav>${links.map((k) => (k === "stats" ? "<small>الإدارة</small>" : "") + btn(nav[k][1], "nav", nav[k][0], k === view ? "active" : "", k)).join("")}</nav><footer><span class="avatar">${h(s.user.name[0])}</span><div><strong>${h(s.user.name)}</strong><small>${s.roles[s.user.role]}</small></div>${btn("", "logout", "log-out", "bare")}</footer></aside><div class="shade" data-act="menu"></div>
 <main><header><div class="flex">${btn("", "menu", "menu", "mobile bare")}<h2>${nav[view][1]}</h2></div><div class="flex">${admin ? "" : btn("مسح QR", "scan", "scan-line", "outline") + btn("", "alerts", "bell", due.length ? "notify bare" : "bare")}</div></header><article class="${view}">${body}</article></main>`;
  icons();
}
function diagnosis() {
  const a = device(asset),
    c = get(s.chats, chat);
  if (!a.id && !globalSearch)
    return box(
      "<h2>ابدأ بإضافة جهاز</h2>" +
        btn("الأجهزة", "nav", "boxes", "primary", "devices") +
        btn("البحث العام", "general", "search"),
    );
  const samples = globalSearch
    ? ["وش جدول الصيانة؟", "E04"]
    : a.tag === "AC-001"
      ? [
          "رجعت الكهرباء والكمبروسر يتأخر ثلاث دقايق",
          "الريموت شاشته فاضية",
          "وش معنى E99؟",
        ]
      : a.tag === "P-002"
        ? ["تدفق الطرمبة ضعيف", "L01", "اهتزاز المضخة"]
        : a.tag === "LB-003"
          ? ["الشاشة سوداء", "قراءة الوزن تتذبذب"]
          : ["وش جدول الصيانة؟", "تمت صيانة الجهاز"];
  const info = globalSearch
    ? "<h2>بحث في جميع الأدلة</h2>"
    : `<div class="eyebrow">${icon("focus")} الجهاز المحدد</div><h1>${h(a.title)} <bdi>${h(a.model)}</bdi></h1><div class="meta">${icon("map-pin")}${h(a.location)} <span>•</span> <bdi>${h(a.tag)}</bdi></div>`;
  return `<div class="hero"><div>${info}<div class="flex">${btn("تغيير الجهاز", "choose", "chevrons-up-down", "outline")}${globalSearch ? "" : btn("تفاصيل الجهاز", "device", "arrow-up-left", "bare", asset)}</div></div>${a.tag === "AC-001" ? '<img src="/unit.svg" alt="">' : icon(globalSearch ? "library-big" : "cpu")}</div>
 <section class="chat"><div class="chathead">${row('<div class="flex"><span class="dot"></span><strong>محادثة جابر</strong></div>', btn("محادثة جديدة", "new", "plus", "bare"))}</div>
 <div id="stream">${c ? c.messages.map((m, i) => message(m, c, i)).join("") + (c.status === "closed" ? pill("تم إغلاق الحالة") : c.status === "escalated" ? pill("بمتابعة المشرف") : "") : `<div class="intro"><div class="spark">${icon("sparkles")}</div><h1>اكتشف الأعطال وسجّل أعمال الصيانة</h1><p>اوصف اللي لاحظته بكلامك، أو صوّر رمز الخطأ على الشاشة.</p><div class="flex examples">${samples.map((t) => btn(t, "sample", "", "chip", t)).join("")}</div></div>`}</div>
 ${c?.status === "closed" ? btn("بدء محادثة جديدة", "new", "plus", "primary") : `<form data-op="ask" class="composer"><div id="attachment" class="photo-list"></div><p id="analysis-progress" role="status"></p><textarea name="q" placeholder="اكتب وصف العطل أو أرفق صورة..." rows="2"></textarea><div class="tools"><div class="flex">${btn("إرفاق صورة", "photo", "image-plus", "bare")}${btn("الكاميرا", "camera", "camera", "bare")}<input id="photo" type="file" accept="image/*" multiple hidden><input id="camera" type="file" accept="image/*" capture="environment" hidden>${btn("", "mic", "mic", "voice")}</div><button class="primary">إرسال ${icon("send-horizontal")}</button></div></form>`}
 <small class="hint">${icon("shield-check")} راجع المصدر قبل التنفيذ. جابر مساعد للفني المؤهل.</small></section>`;
}
function source(x) {
  if (x.order) return btn("حل معتمد", "print", "file-check", "bare", x.order);
  const d = get(s.docs, x.doc);
  if (!d || d.status !== "ready") return "";
  return `<a target="_blank" rel="noopener" href="/api/${d.ext === "pdf" || ["jpg", "jpeg", "png"].includes(d.ext) ? "file/" + d.id + "#page=" + x.page : "page/" + d.id + "/" + x.page}">${icon("book-open")}${h(x.name)} • صفحة PDF ${x.page}</a>`;
}
function maintenanceHistory(history, used) {
  if (!history?.length) return "";
  const entries = history
    .map(
      (record) =>
        "<li>" +
        h(record.issue) +
        " • " +
        h(record.type) +
        (record.time ? " • " + h(record.time.slice(0, 10)) : "") +
        (record.sample ? " • تجريبي" : "") +
        (used === record.id ? " • استعان به النموذج" : "") +
        (get(s.orders, record.id)
          ? " " + btn("عرض التقرير", "print", "file-text", "bare", record.id)
          : "") +
        "</li>",
    )
    .join("");
  return (
    '<details class="evidence"><summary>سجل صيانة الجهاز (' +
    history.length +
    ")</summary><ul>" +
    entries +
    "</ul></details>"
  );
}
function message(m, c, i) {
  const r = m.answer,
    last = i === c.messages.length - 1 && c.status !== "closed";
  const entries = r.items
    .map((x, n) => {
      const [, cause, steps] = x.text.split("|");
      const structured = x.order || get(s.docs, x.doc)?.demo;
      return `<div class="evidence">${pill(x.level)}<h3>${h(x.cause || (structured && cause) || "مقطع ذو صلة")}</h3>${x.steps || (structured && steps) ? "<ol>" + (x.steps || steps.split(".").filter((t) => t.trim())).map((t) => "<li>" + h(t) + "</li>").join("") + "</ol>" : ""}${r.evidenceOnly ? "<p>" + h(x.text.slice(0, 260)) + (x.text.length > 260 ? "…" : "") + "</p>" : ""}<details ${x.quote ? "open" : ""}><summary>النص الأصلي</summary><p>${h(x.quote || x.text)}</p></details>${source(x)}${last && asset && !r.evidenceOnly ? btn("انحلّت بهذا السبب", "order", "check", "outline", String(n)) : ""}</div>`;
    })
    .join("");
  const suggestions = s.parts.filter(
    (p) =>
      p.asset === asset &&
      r.items.some((x) => x.text.includes(p.sku) || x.text.includes(p.title)),
  );
  return `<div class="mine">${h(m.retry ? "ما انحلّت" : m.q)}${photoThumbnails(m)}</div>
 <div class="answer"><strong>جابر</strong> <small>${h(r.mode)} • ${time(m.time)}</small>
 ${visualOutput(r.visual)}
 ${r.normalized ? "<p><strong>فهم الوصف:</strong> <bdi>" + h(r.normalized) + "</bdi></p>" : ""}
 ${maintenanceHistory(r.history, r.historyUsed)}
 ${r.aiError ? '<p class="warn">' + h(r.aiError) + "</p>" : ""}
 ${r.evidenceOnly ? "<p>مقاطع بحث محلي للمراجعة، وليست إجابة تشخيصية من نموذج.</p>" : ""}
 ${r.danger ? '<p class="warn">توقّف عن الفحص وصعّد الحالة لمختص مؤهل. لن تُعرض خطوات لهذا الخطر.</p>' : r.done ? "<p>جهّزت لك مسودة صيانة. راجعها واعتمدها للحفظ.</p>" : r.aiError && !entries ? "<p>لم يتم التحقق من إجابة. جرّب مرة أخرى أو راجع الدليل الأصلي.</p>" : entries ? '<p class="warn">للفني المؤهل فقط. اتبع إجراء عزل الطاقة والقفل والتعليق المعتمد قبل فتح الجهاز. النتائج للمراجعة وليست تشخيصًا مؤكدًا.</p>' + entries : r.notFound ? "<p>ما لقيت جوابًا موثّقًا في الأدلة المتاحة. " + h(r.question) + "</p>" : r.question ? "<p>" + h(r.question) + "</p>" : ""}
 ${m.note ? "<p>" + h(m.note) + "</p>" : ""}
 ${last ? '<div class="flex">' + (entries ? btn("ما انحلّت", "retry", "rotate-ccw", "outline") : "") + (c.status !== "escalated" ? btn("أحتاج مساعدة", "escalate", "headset", "outline") : "") + (asset ? btn("أمر عمل", "order", "clipboard-plus", "primary") : "") + suggestions.map((p) => btn("طلب " + h(p.title), "request", "package", "outline", p.id)).join("") + "</div>" : ""}</div>`;
}
function devices() {
  return (
    '<div class="bar"><input id="search" placeholder="ابحث بالاسم أو رقم الأصل">' +
    (docs()
      ? btn("إضافة جهاز", "addAsset", "plus", "primary") +
        btn("استيراد", "importAssets", "upload", "outline")
      : "") +
    '</div><div class="grid">' +
    list(s.assets, (a) =>
      box(
        '<div class="flex">' +
          icon("cpu") +
          pill(a.tag) +
          "</div><h2>" +
          h(a.title) +
          "</h2><p>" +
          h(a.model) +
          " • " +
          h(a.location) +
          "</p>" +
          btn("صفحة الجهاز", "device", "arrow-up-left", "outline", a.id) +
          btn("تشخيص", "start", "messages-square", "primary", a.id),
      ),
    ) +
    "</div>"
  );
}
const docrow = (d) =>
  row(
    "<strong>" +
      h(d.name) +
      "</strong><p>" +
      title(d.asset) +
      " • " +
      h(d.type) +
      " • إصدار " +
      d.version +
      " • " +
      (d.count || 0) +
      " مقطع</p>" +
      (d.weak?.length
        ? '<p class="warn">نص غير واضح في الصفحات ' + d.weak.join("، ") + "</p>"
        : "") +
      h(d.error),
    pill(
      d.old
        ? "مؤرشف"
        : { pending: "قيد المعالجة", ready: "جاهز", failed: "تعذرت القراءة" }[
            d.status
          ],
      d.status === "failed" ? "red" : "",
    ) +
      source({ doc: d.id, page: 1, name: "عرض" }) +
      (d.ext && d.status === "ready"
        ? '<a href="/api/file/' + d.id + '" target="_blank">الأصل</a>'
        : "") +
      (docs() && !d.old
        ? btn("أرشفة", "archive", "archive", "bare", d.id)
        : ""),
  );
function library() {
  return (
    '<div class="bar">' +
    (docs() ? btn("رفع وثيقة", "upload", "upload", "primary") : "") +
    btn("بحث في كل الأدلة", "general", "search", "outline") +
    "</div>" +
    box(list(s.docs, docrow))
  );
}
const chatrow = (c) =>
  row(
    "<strong>" +
      h(c.messages[0].q || c.messages[0].query || "صورة مرفقة") +
      "</strong><p>" +
      title(c.asset) +
      " • " +
      h(c.name) +
      " • " +
      time(c.start) +
      "</p>",
    pill(
      { open: "مفتوح", closed: "مغلق", escalated: "طلب مساعدة" }[c.status],
      c.status === "escalated" ? "red" : "",
    ) + btn("فتح", "chat", "arrow-up-left", "outline", c.id),
  );
function conversations() {
  return box(list(s.chats, chatrow));
}
const orderrow = (o) =>
  row(
    "<strong>" +
      h(o.issue) +
      "</strong><p>" +
      title(o.asset) +
      " • " +
      h(o.name) +
      " • " +
      time(o.time) +
      "</p>",
    pill(
      {
        pm: "وقائي",
        pending: "بانتظار المراجعة",
        approved: "معتمد",
        rejected: "مرفوض",
      }[o.review],
    ) +
      btn("التقرير", "print", "file-text", "outline", o.id) +
      (lead() && o.review === "pending"
        ? btn("مراجعة", "review", "check-check", "primary", o.id)
        : ""),
  );
function reports() {
  return (
    btn("تسجيل صيانة", "standalone", "plus", "primary") +
    box(list(s.orders, orderrow))
  );
}
const taskrow = (t) =>
  row(
    "<strong>" +
      h(t.title) +
      "</strong><p>" +
      title(t.asset) +
      " • كل " +
      h(t.days) +
      " يوم</p>",
    pill(t.due, t.due < today() ? "red" : "") +
      btn("تنفيذ", "complete", "list-checks", "outline", t.id),
  );
function tasks() {
  return (
    (lead()
      ? '<div class="bar">' +
        btn("جدولة مهمة", "task", "plus", "primary") +
        btn("استيراد", "importTasks", "upload", "outline") +
        "</div>"
      : "") +
    box(
      '<h2>تقويم المهام</h2><input id="calendar" type="date"><div id="agenda">' +
        list(
          [...s.tasks].sort((a, b) => a.due.localeCompare(b.due)),
          taskrow,
        ) +
        "</div>",
    ) +
    (lead()
      ? box(
          "<h2>مقترحات من الأدلة</h2>" +
            list(
              s.docs.filter((d) => !d.old && d.pm),
              (d) =>
                row(
                  h(d.pm.text) + source({ ...d.pm, doc: d.id, name: d.name }),
                  btn("جدولة", "task", "calendar-plus", "outline", d.id),
                ),
            ),
        )
      : "")
  );
}
function parts() {
  return (
    (lead() ? btn("إضافة قطعة", "part", "plus", "primary") : "") +
    box(
      list(s.parts, (p) =>
        row(
          "<strong>" +
            h(p.title) +
            "</strong><p>" +
            h(p.sku) +
            " • " +
            title(p.asset) +
            "</p>",
          pill("المتوفر " + p.qty) +
            btn("طلب قطعة", "request", "package-plus", "outline", p.id),
        ),
      ),
    ) +
    box(
      "<h2>الطلبات</h2>" +
        list(s.requests, (r) =>
          row(
            h(get(s.parts, r.part)?.title) + " • " + h(r.name),
            r.issued
              ? pill("صُرفت")
              : lead()
                ? btn("صرف", "issue", "check", "primary", r.id)
                : pill("معلّق"),
          ),
        ),
    )
  );
}
function stats() {
  const orders = s.orders.filter((o) => o.review !== "pm"),
    avg = (a) =>
      a.length
        ? (a.reduce((n, x) => n + Number(x), 0) / a.length).toFixed(1)
        : "—";
  const group = (fn) =>
    Object.entries(
      orders.reduce((acc, x) => {
        const k = fn(x);
        acc[k] = (acc[k] || 0) + 1;
        return acc;
      }, Object.create(null)),
    ).sort((a, b) => b[1] - a[1]);
  const chart = (name, data) =>
    box(
      "<h2>" +
        name +
        "</h2>" +
        list(data, ([label, n]) =>
          row(
            h(label),
            '<meter min="0" max="' +
              orders.length +
              '" value="' +
              n +
              '"></meter> ' +
              n,
          ),
        ),
    );
  return (
    '<div class="grid">' +
    [
      ["أوامر الإصلاح", orders.length],
      [
        "نسبة اعتماد الحلول",
        orders.length
          ? Math.round(
              (orders.filter((o) => o.review === "approved").length /
                orders.length) *
                100,
            ) + "%"
          : "—",
      ],
      ["متوسط الإصلاح بالدقائق", avg(orders.map((o) => o.minutes))],
      [
        "متوسط الجلسة بالدقائق",
        avg(
          s.chats
            .filter((c) => c.end)
            .map((c) => (Date.parse(c.end) - Date.parse(c.start)) / 60000),
        ),
      ],
    ]
      .map(([k, v]) => box(k + "<h1>" + v + "</h1>"))
      .join("") +
    "</div>" +
    box(
      "<h2>طلبات المساعدة</h2>" +
        list(
          s.chats.filter((c) => c.status === "escalated"),
          chatrow,
        ),
    ) +
    box(
      "<h2>بانتظار المراجعة</h2>" +
        list(
          orders.filter((o) => o.review === "pending"),
          orderrow,
        ),
    ) +
    chart(
      "الأجهزة الأكثر تعطلًا",
      group((o) => device(o.asset).tag),
    ) +
    chart(
      "الأسباب الأكثر تكرارًا",
      group((o) => o.cause),
    ) +
    chart(
      "تكرار السبب في نفس الجهاز",
      group((o) => device(o.asset).tag + " • " + o.cause).filter(
        (x) => x[1] > 1,
      ),
    ) +
    box(
      "<h2>المهام المتأخرة</h2>" +
        list(
          s.tasks.filter((t) => t.due < today()),
          taskrow,
        ),
    )
  );
}
function team() {
  return (
    box(
      "<h2>دعوة عضو</h2><p>انسخ رابط حسابك قبل الخروج للعودة إلى جهتك التجريبية. كل رابط يتيح الدخول مباشرةً لصاحبه.</p>" +
        form(
          "invite",
          input("name", "الاسم") +
            input("email", "البريد الإلكتروني", "", "email") +
            select(
              "role",
              "الدور",
              roles().filter(([k]) => k !== "admin"),
              "tech",
            ),
          "إنشاء رابط",
        ),
    ) +
    box(
      list(s.people, (p) =>
        row(
          h(p.name) + " • " + s.roles[p.role],
          btn("نسخ الرابط", "copy", "copy", "outline", p.token),
        ),
      ),
    )
  );
}
function settings() {
  return (
    box(
      "<h2>إعدادات الجهة</h2><p>بيئة عرض مفتوحة. لا ترفع مستندات سرية. قد يرسل المتصفح الصوت لخدمة التعرف التابعة له. البحث المحلي لا يرسل النصوص. عند تفعيل النموذج الخارجي تُرسل الصور والسؤال والمقاطع إلى OpenAI وقد تُرسل إلى Gemini تلقائيًا عند التعذّر، وقد تُرسل نصوص الأدلة كاملةً لإنشاء متجهات البحث.</p>" +
        form(
          "settings",
          input("name", "الجهة", s.name) +
            input(
              "limit",
              "سقف طلبات النموذج • المستهلك " + s.calls,
              s.limit,
              "number",
            ) +
            '<label><input type="checkbox" name="allowAI" ' +
            (s.allowAI ? "checked" : "") +
            (s.ai ? "" : " disabled") +
            "> استخدام المزوّد الخارجي " +
            (s.ai ? "" : "(غير مهيأ)") +
            "</label>",
        ),
    ) +
    box(
      "<h2>سجل التدقيق</h2>" +
        list(s.audit, (a) =>
          row(
            h(a.name) + " • " + h(a.action) + " • " + h(a.target),
            time(a.time),
          ),
        ),
    )
  );
}
function platform() {
  return list(s.platform, (p) =>
    box(
      "<h2>" +
        h(p.name) +
        "</h2><p>تكلفة الطلبات المسعّرة بالدولار $" +
        p.usage.reduce((sum, item) => sum + (item.usd ?? 0), 0).toFixed(5) +
        "</p>" +
        list([...p.usage].reverse(), (item) =>
          row(
            h(item.model) + " • " + h(item.purpose) + " • " + time(item.time),
            item.usd == null ? "التكلفة غير متاحة" : "$" + item.usd.toFixed(6),
          ),
        ),
    ),
  );
}
function devicePage(key) {
  const a = device(key),
    filter = (x) => x.asset === key;
  modal(
    h(a.title),
    '<div id="paper"><h3>' +
      h(a.tag) +
      " • " +
      h(a.model) +
      "</h3><p>" +
      h(a.maker) +
      " • " +
      h(a.location) +
      "</p><p>التركيب " +
      h(a.installed) +
      " • الضمان حتى " +
      h(a.warranty) +
      '</p><img width="145" src="/api/qr/' +
      key +
      '"></div><div class="flex">' +
      btn("طباعة الرمز", "pdf", "printer", "outline") +
      btn("بدء تشخيص", "start", "messages-square", "primary", key) +
      "</div><h3>الوثائق</h3>" +
      list(s.docs.filter(filter), docrow) +
      "<h3>سجل الصيانة</h3>" +
      list(s.orders.filter(filter), orderrow) +
      "<h3>المهام</h3>" +
      list(s.tasks.filter(filter), taskrow),
  );
}
function report(o) {
  return (
    '<div id="paper">' +
    logo +
    "<h2>تقرير صيانة • " +
    h(s.name) +
    "</h2><p>بيانات تجريبية</p>" +
    [
      ["الجهاز", device(o.asset).title + " • " + device(o.asset).tag],
      ["الفني", o.name],
      ["التاريخ", time(o.time)],
      ["الشكوى", o.issue],
      ["السبب", o.cause],
      ["الإجراء", o.action],
      ["القطع", o.sku],
      ["المدة بالدقائق", o.minutes],
      ["ملاحظات", o.note],
      ["المراجع", o.reviewer],
    ]
      .map(([k, v]) => row(k, h(v || "—")))
      .join("") +
    "</div>"
  );
}
function order(index, standalone = false) {
  const c = !standalone && get(s.chats, chat),
    m = c?.messages.at(-1),
    q = m?.q || "",
    x = index !== "" && m?.answer.items[+index];
  const cause =
    x?.cause ||
    (x?.order || get(s.docs, x?.doc)?.demo ? x?.text.split("|")[1] : "");
  modal(
    "مراجعة أمر العمل",
    form(
      "order",
      (c
        ? hidden("chat", c.id) +
          hidden("asset", asset) +
          "<strong>" +
          title(asset) +
          "</strong>"
        : assets()) +
        area("issue", "الشكوى", c?.messages[0].q || c?.messages[0].query) +
        area("cause", "السبب الفعلي", cause) +
        area("action", "الإجراء المنفذ", m?.answer.done ? q : "") +
        input(
          "sku",
          "القطع المستبدلة",
          q.match(/[a-z]+-\d+[\w-]*/i)?.[0] || "",
          "text",
          false,
        ) +
        input(
          "minutes",
          "الوقت بالدقائق",
          c ? Math.ceil((Date.now() - Date.parse(c.start)) / 60000) : 0,
          "number",
        ) +
        area("note", "ملاحظات", "", false),
      "اعتماد التقرير",
    ),
  );
}
async function refresh() {
  s = await api("state");
  if (!s.user) return render();
  if (!get(s.assets, asset) && !globalSearch) asset = s.assets?.[0]?.id || "";
  render();
  if (photos.length) renderPhotos();
  if ($("#stream")) $("#stream").scrollTop = $("#stream").scrollHeight;
}
function navigate(next) {
  dialog.close();
  view = next;
  resetPhotos();
  render();
  window.scrollTo(0, 0);
  if ($("#stream")) $("#stream").scrollTop = $("#stream").scrollHeight;
}
function start(key) {
  if (key && !device(key).id) throw Error("الجهاز غير موجود في هذه الجهة");
  globalSearch = !key;
  asset = key;
  chat = "";
  navigate("diagnosis");
}
async function run(op, b) {
  const result = await api("do/" + op, b);
  if (result.duplicate) {
    if (confirm("الملف مكرر، هل تحفظه كإصدار جديد؟")) {
      b.set("replace", "yes");
      return run(op, b);
    }
    return;
  }
  dialog.close();
  if (result.chat) {
    chat = result.chat;
    resetPhotos();
  }
  if (result.asset) {
    asset = result.asset;
    resetPhotos();
    chat = "";
    globalSearch = false;
  }
  if (result.order) view = "reports";
  await refresh();
  if (result.order)
    modal(
      "تم تسجيل الصيانة",
      report(get(s.orders, result.order)) +
        btn("طباعة / PDF", "pdf", "printer", "primary"),
    );
  else if (!result.chat) toast("تم الحفظ");
}
async function action(act, key) {
  switch (act) {
    case "menu":
      app.classList.toggle("show");
      break;
    case "nav":
      if (key === "diagnosis" && get(s.chats, chat)?.status === "closed")
        chat = "";
      navigate(key);
      break;
    case "close":
      dialog.close();
      break;
    case "logout":
      await api("logout", {});
      resetPhotos();
      chat = "";
      view = "diagnosis";
      globalSearch = false;
      await refresh();
      break;
    case "new":
      start(asset);
      break;
    case "start":
      start(key);
      break;
    case "general":
      start("");
      break;
    case "chat": {
      const c = get(s.chats, key);
      chat = key;
      asset = c.asset;
      globalSearch = !asset;
      navigate("diagnosis");
      break;
    }
    case "choose":
      if (scanner?.isScanning) await scanner.stop();
      modal(
        "اختر الجهاز",
        '<input id="search" placeholder="اسم الجهاز أو رقم الأصل">' +
          list(s.assets, (a) =>
            row(
              h(a.title) + " • " + h(a.tag),
              btn("اختيار", "start", "arrow-up-left", "outline", a.id),
            ),
          ) +
          btn("بحث في كل الأدلة", "general", "search", "bare"),
      );
      break;
    case "device":
      devicePage(key);
      break;
    case "sample":
      $("textarea").value = key;
      $("textarea").focus();
      break;
    case "mic": {
      const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Speech) throw Error("الإملاء الصوتي غير مدعوم في هذا المتصفح");
      const rec = new Speech(),
        mic = $(".voice"),
        field = $("textarea");
      rec.lang = "ar-SA";
      rec.onresult = (e) => (field.value += " " + e.results[0][0].transcript);
      rec.onerror = () => toast("تعذّر التقاط الصوت. تحقق من الإذن والاتصال.");
      rec.onend = () => mic.classList.remove("listening");
      rec.start();
      mic.classList.add("listening");
      toast("تكلّم الآن…");
      break;
    }
    case "photo":
      $("#photo").click();
      break;
    case "camera":
      $("#camera").click();
      break;
    case "clear": {
      const [removed] = photos.splice(Number(key), 1);
      if (removed) URL.revokeObjectURL(removed.preview);
      renderPhotos();
      break;
    }
    case "scan": {
      modal(
        "امسح رمز الجهاز",
        '<div id="reader"></div>' +
          btn("بحث يدوي", "choose", "search", "outline"),
      );
      scanner = new Html5Qrcode("reader");
      try {
        await scanner.start(
          { facingMode: "environment" },
          { fps: 8 },
          (value) => {
            try {
              const k = new URL(value).searchParams.get("asset");
              if (k) start(k);
            } catch {
              toast("رمز غير صالح لهذه الجهة");
            }
          },
        );
      } catch {
        toast("تعذّر فتح الكاميرا. استخدم البحث اليدوي.");
      }
      break;
    }
    case "alerts":
      modal(
        "التنبيهات",
        list(
          s.tasks.filter((t) => t.due <= today(3)),
          taskrow,
        ) +
          (lead()
            ? list(
                s.chats.filter((c) => c.status === "escalated"),
                chatrow,
              )
            : ""),
      );
      break;
    case "addAsset":
      modal(
        "إضافة جهاز",
        form(
          "assets",
          input("tag", "رقم الأصل") +
            input("title", "اسم الجهاز") +
            input("model", "الموديل") +
            input("maker", "الشركة") +
            input("location", "الموقع") +
            input("installed", "التركيب", "", "date", false) +
            input("warranty", "نهاية الضمان", "", "date", false),
        ),
      );
      break;
    case "importAssets":
    case "importTasks": {
      const a = act === "importAssets";
      modal(
        "استيراد Excel أو CSV",
        "<p>الصف الأول للعناوين، وترتيب الأعمدة هو " +
          (a
            ? "رقم الأصل، الاسم، الموديل، الشركة، الموقع، التركيب، الضمان"
            : "رقم الأصل، المهمة، الموعد، التكرار بالأيام، قائمة الفحص") +
          "</p>" +
          form(
            a ? "assets" : "task",
            input("file", "الملف", "", "file"),
            "استيراد",
          ),
      );
      break;
    }
    case "upload":
      modal(
        "رفع وثيقة",
        form(
          "document",
          assets() +
            select(
              "type",
              "النوع",
              ["دليل", "كتالوج", "أخطاء", "إجراء سلامة", "قطع", "سجل"].map(
                (x) => [x, x],
              ),
            ) +
            input(
              "file",
              "PDF، صور JPG أو PNG، XLSX، CSV، TXT حتى 25 MB",
              "",
              "file",
            ),
          "رفع ومعالجة",
        ),
      );
      break;
    case "archive":
      if (confirm("استبعاد الملف من البحث مع الحفاظ على مراجع التقارير؟"))
        await run("remove", { id: key });
      break;
    case "order":
      order(key);
      break;
    case "standalone":
      order("", true);
      break;
    case "review":
      modal(
        "مراجعة الحل",
        report(get(s.orders, key)) +
          btn("اعتماد", "approved", "check", "primary", key) +
          btn("رفض", "rejected", "x", "outline", key),
      );
      break;
    case "approved":
    case "rejected":
      await run("review", { id: key, review: act });
      break;
    case "print":
      modal(
        "أمر العمل",
        report(get(s.orders, key)) +
          btn("طباعة / PDF", "pdf", "printer", "primary"),
      );
      break;
    case "pdf":
      window.print();
      break;
    case "escalate":
    case "retry":
      modal(
        act === "retry" ? "تجربة سبب آخر" : "إرسال المحادثة للمشرف",
        form(
          "feedback",
          hidden("id", chat) +
            hidden("status", act === "retry" ? "retry" : "escalated") +
            area("note", "وش جرّبت؟", "", false),
          "متابعة",
        ),
      );
      break;
    case "task": {
      const d = get(s.docs, key);
      const before = asset;
      if (d) asset = d.asset;
      modal(
        "مهمة وقائية",
        form(
          "task",
          assets() +
            input("title", "المهمة", d?.pm.text.split("|").at(-1)) +
            input("due", "الموعد", today(1), "date") +
            input(
              "days",
              "التكرار بالأيام",
              d?.pm.text.match(/\d+/)?.[0] || 30,
              "number",
            ) +
            area("checks", "قائمة الفحص، بند لكل سطر"),
        ),
      );
      asset = before;
      break;
    }
    case "complete": {
      const t = get(s.tasks, key);
      modal(
        h(t.title),
        form(
          "complete",
          hidden("id", key) +
            hidden("due", t.due) +
            area("checked", "قائمة الفحص", t.checks).replace(
              "<textarea",
              "<textarea readonly",
            ) +
            t.checks
              .split("\n")
              .map(
                (x) =>
                  '<label><input required type="checkbox"> ' +
                  h(x) +
                  "</label>",
              )
              .join("") +
            input("minutes", "الوقت بالدقائق", 1, "number"),
          "تسجيل وإعادة جدولة",
        ),
      );
      break;
    }
    case "part":
      modal(
        "إضافة قطعة",
        form(
          "part",
          assets() +
            input("title", "القطعة") +
            input("sku", "رقم القطعة") +
            input("qty", "الكمية", 1, "number"),
        ),
      );
      break;
    case "issue":
    case "request":
      await run(act, { id: key });
      break;
    case "copy":
      await navigator.clipboard.writeText(location.origin + "/?invite=" + key);
      toast("تم نسخ الرابط");
      break;
  }
}
dialog.onclose = async () => {
  if (scanner?.isScanning) await scanner.stop();
  scanner = null;
};
document.onclick = (e) => {
  const b = e.target.closest("[data-act]");
  if (!b || loading) return;
  if (preparingPhoto && ["photo", "camera", "clear"].includes(b.dataset.act))
    return;
  action(b.dataset.act, b.dataset.id).catch((e) => toast(e.message));
};
document.oninput = (e) => {
  if (e.target.id === "search")
    for (const x of document.querySelectorAll(
      dialog.open ? "dialog>.row:not(:first-child)" : ".grid section",
    ))
      x.hidden = !x.textContent
        .toLowerCase()
        .includes(e.target.value.toLowerCase());
  if (e.target.id === "calendar") {
    $("#agenda").innerHTML = list(
      s.tasks.filter((t) => !e.target.value || t.due === e.target.value),
      taskrow,
    );
    icons();
  }
};
function photoThumbnails(message) {
  const all = message.images || (message.image ? [message.image] : []);
  return (
    '<div class="photo-list">' +
    all
      .map(
        (key) =>
          '<a href="/api/file/' +
          h(key) +
          '" target="_blank" rel="noopener"><img alt="صورة مرفقة" src="/api/file/' +
          h(key) +
          '"></a>',
      )
      .join("") +
    "</div>"
  );
}
function visualOutput(result) {
  if (!result) return "";
  const notice = result.notice
    ? '<p class="warn">' + h(result.notice) + "</p>"
    : "";
  return (
    notice +
    result.observations
      .map(
        (photo, i) =>
          "<p><strong>الصورة " +
          (i + 1) +
          "</strong> " +
          h(
            [photo.observation, photo.model, ...photo.codes, photo.guidance]
              .filter(Boolean)
              .join(" • "),
          ) +
          "</p>",
      )
      .join("")
  );
}
function resetPhotos() {
  photoGeneration++;
  for (const photo of photos) URL.revokeObjectURL(photo.preview);
  photos = [];
}
function renderPhotos() {
  const target = $("#attachment");
  if (!target) return;
  target.innerHTML = photos
    .map(
      (photo, i) =>
        '<div><img alt="معاينة الصورة ' +
        (i + 1) +
        '" src="' +
        photo.preview +
        '">' +
        btn("حذف الصورة", "clear", "x", "bare", i) +
        "</div>",
    )
    .join("");
  icons();
}
async function compressPhoto(file) {
  if (file.size > 20 * 1024 * 1024)
    throw Error("حجم الصورة يتجاوز ٢٠ ميغابايت");
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (!data || data.size > 2 * 1024 * 1024) throw Error("تعذّر ضغط الصورة");
    return data;
  } finally {
    image.close();
  }
}
document.onchange = async (e) => {
  if (!["photo", "camera"].includes(e.target.id) || preparingPhoto || loading)
    return;
  const incoming = Array.from(e.target.files);
  if (!incoming.length) return;
  e.target.value = "";
  const generation = photoGeneration;
  preparingPhoto = true;
  const stage = $("#analysis-progress");
  if (stage) stage.textContent = "ضغط الصور ومعاينتها…";
  if (incoming.length > 3 - photos.length)
    toast("يمكن إرفاق ثلاث صور لكل رسالة");
  try {
    for (const file of incoming.slice(0, 3 - photos.length)) {
      const data = await compressPhoto(file);
      if (generation !== photoGeneration) return;
      photos.push({ data, preview: URL.createObjectURL(data) });
      renderPhotos();
    }
  } catch {
    toast("تعذّر فتح الصورة. جرّب JPG أو PNG بحجم أصغر.");
  } finally {
    preparingPhoto = false;
    if (stage) stage.textContent = "";
  }
};
document.onkeydown = (e) => {
  if (
    e.target.closest(".composer") &&
    e.target.tagName === "TEXTAREA" &&
    e.key === "Enter" &&
    !e.shiftKey
  ) {
    e.preventDefault();
    e.target.form.requestSubmit();
  }
};
document.onsubmit = async (e) => {
  e.preventDefault();
  if (loading || preparingPhoto) return;
  loading = true;
  let progressTimer;
  const f = e.target,
    b = new FormData(f),
    op = f.dataset.op,
    button = f.querySelector("button.primary");
  button.disabled = true;
  try {
    if (op === "login") {
      await api("login", Object.fromEntries(b));
      await refresh();
    } else {
      if (op === "ask") {
        b.set("id", chat);
        b.set("asset", asset);
        if (!String(b.get("q")).trim() && !photos.length)
          throw Error("اكتب وصفًا أو أرفق صورة");
        for (const photo of photos) b.append("photos", photo.data, "photo.jpg");
        const job = crypto.randomUUID();
        b.set("job", job);
        const stage = $("#analysis-progress");
        stage.textContent = photos.length ? "إرسال الصور…" : "إرسال الوصف…";
        progressTimer = setInterval(async () => {
          try {
            const { stage: current } = await api("progress/" + job);
            if (current && stage.isConnected) stage.textContent = current + "…";
          } catch {}
        }, 450);
      }
      await run(op, b);
    }
  } catch (e) {
    toast(e.message);
  } finally {
    clearInterval(progressTimer);
    if ($("#analysis-progress")) $("#analysis-progress").textContent = "";
    button.disabled = false;
    loading = false;
  }
};
async function init() {
  try {
    s = await api("state");
    if (params.has("invite")) {
      try {
        await api("login", { invite: params.get("invite") });
      } catch (error) {
        if (error.message !== "الدعوة غير صالحة") throw error;
        toast(error.message);
      }
      history.replaceState(null, "", "/");
    } else if (!s.user && !sessionStorage.visited)
      await api("login", { role: "manager" });
    sessionStorage.visited = "1";
    await refresh();
    if (s.user && params.has("asset") && asset !== params.get("asset")) {
      toast("الجهاز غير متاح في هذه الجهة. اختر الجهاز الصحيح.");
      navigate("devices");
    }
  } catch (e) {
    app.innerHTML =
      '<main class="login">' +
      box(
        logo +
          "<h2>تعذّر الاتصال بجابر</h2><p>" +
          h(e.message) +
          "</p><p>تقدر تكتب مسودة محلية إلى أن يعود الاتصال. لا تضع بيانات سرية.</p>" +
          area("offline", "وصف العطل", localStorage.jaberDraft) +
          '<a href="/">إعادة الاتصال</a>',
      ) +
      "</main>";
    $("[name=offline]").oninput = (e) =>
      (localStorage.jaberDraft = e.target.value);
  }
  if (localStorage.jaberDraft && $(".composer textarea")) {
    $(".composer textarea").value = localStorage.jaberDraft;
    toast("تم استرجاع مسودة محلية، راجع الجهاز قبل الإرسال");
    localStorage.removeItem("jaberDraft");
  }
}
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
init();
setInterval(async () => {
  if (
    view === "library" &&
    s?.docs?.some((d) => d.status === "pending") &&
    !dialog.open &&
    !loading
  )
    await refresh().catch(() =>
      toast("انقطع الاتصال. ستتم إعادة المحاولة تلقائيًا."),
    );
}, 1800);
