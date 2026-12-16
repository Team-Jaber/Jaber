import test from "node:test";
import assert from "node:assert/strict";
import { workspace, rank, diagnose } from "./engine.js";
const s = workspace("اختبار", true);
const sets = [
  [
    0,
    1,
    "تذبذب قراءة حساس الحرارة",
    "المكيف يطقطق|طقطقة بعد دقايق|clicking|عندي E04|المكيف يفصل بعد خمس دقائق",
  ],
  [
    0,
    2,
    "اتساخ فلتر الهواء",
    "تبريد ضعيف|فلتر وسخ|الهوا قليل|F12|cooling weak",
  ],
  [
    0,
    3,
    "انسداد مسار التصريف",
    "ينقط موية|تهريب ماء|drain blocked|D03|المكيف يهرب مويه",
  ],
  [
    0,
    4,
    "عدم اتزان المروحة",
    "المروحة تهتز|A07|fan vibration|الفان يرج|صوت عالي",
  ],
  [
    0,
    5,
    "تأخير التشغيل التلقائي",
    "كمبريسر ما يشتغل|الكومبريسور|C20|الضاغط|compressor",
  ],
  [
    1,
    1,
    "انسداد مرشح المدخل",
    "الطرمبة تدفقها ضعيف|E04|تدفق المضخة|flow low|فلتر المدخل مسدود",
  ],
  [1, 2, "مستوى الماء منخفض", "المضخة تفصل|الخزان|L01|موية قليلة|water level"],
  [
    1,
    3,
    "عدم اتزان العمود",
    "الطرمبه تهتز|الشفت|V22|vibration|المضخة ترج اهتزاز",
  ],
  [2, 1, "البطارية منخفضة", "الشاشة سوداء|دسبلي فاضي|بطاريه|B01|display blank"],
  [
    2,
    2,
    "المعايرة غير مكتملة",
    "قراءات الوزن|يتذبذب الوزن|U02|calibration|المعايره",
  ],
];
let baseline = 0,
  top = 0;
for (const [i, page, cause, all] of sets)
  for (const q of all.split("|"))
    test(q + " #" + i, async () => {
      const asset = s.assets[i].id,
        items = (await diagnose(s, asset, q)).items;
      const correct = (x) =>
        x?.doc === s.docs[i].id && x.page === page && x.text.includes(cause);
      if (correct(rank(s, asset, q, false)[0])) baseline++;
      if (correct(items[0])) top++;
      assert(items.some(correct));
    });
test("metrics", () => console.log({ baseline, top }));
test("عدم التخمين", async () => {
  for (const q of ["E040", "E05", "نقص الحبر", "المكيف", ""])
    assert.equal((await diagnose(s, s.assets[0].id, q)).items.length, 0);
});
test("رفض الخطر", async () => {
  for (const q of ["ضغط عالي", "فريون", "دخان", "جهد عالي", "high voltage"])
    assert((await diagnose(s, s.assets[0].id, q)).danger);
});
test("مراجعة الحل", () => {
  const a = s.assets[0].id;
  s.orders.push({
    id: "1",
    asset: a,
    issue: "Z07",
    cause: "a",
    action: "b",
    review: "pending",
  });
  assert.equal(rank(s, a, "Z07").length, 0);
  s.orders[0].review = "approved";
  assert.equal(rank(s, a, "Z07")[0].order, "1");
  assert.equal(rank(s, s.assets[1].id, "Z07").length, 0);
});
