/* anniversary.test.js — 农历换算 + 生日/纪念日纯函数断言
 * 运行：node tests/anniversary.test.js
 */
"use strict";
global.window = global;
require("../js/domain/lunar.js");
require("../js/domain/anniversary.js");

const L = global.Lunar, A = global.Anni;
let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
function s2s(y, m, d, leap) { const r = L.lunar2solar(y, m, d, !!leap); return r ? (r.y + "-" + String(r.m).padStart(2, "0") + "-" + String(r.d).padStart(2, "0")) : null; }
function occDate(a, t) { const n = A.nextOccurrence(a, t); return n.date; }

/* ============ 一、农历换算（权威节日基准，来源：国务院放假安排 / 通行历表） ============ */
ok(s2s(2026, 1, 1) === "2026-02-17", "2026 春节 = 02-17", s2s(2026, 1, 1));
ok(s2s(2026, 5, 5) === "2026-06-19", "2026 端午 = 06-19", s2s(2026, 5, 5));
ok(s2s(2026, 8, 15) === "2026-09-25", "2026 中秋 = 09-25", s2s(2026, 8, 15));
ok(s2s(2025, 1, 1) === "2025-01-29", "2025 春节 = 01-29", s2s(2025, 1, 1));
ok(s2s(2025, 7, 7) === "2025-08-29", "2025 七夕 = 08-29", s2s(2025, 7, 7));
ok(s2s(2025, 8, 15) === "2025-10-06", "2025 中秋 = 10-06", s2s(2025, 8, 15));
ok(s2s(2027, 1, 1) === "2027-02-06", "2027 春节 = 02-06", s2s(2027, 1, 1));
ok(s2s(2028, 1, 1) === "2028-01-26", "2028 春节 = 01-26", s2s(2028, 1, 1));
ok(s2s(2026, 12, 29) === "2027-02-05", "农历2026腊月廿九(除夕) = 2027-02-05", s2s(2026, 12, 29));

ok(L.leapMonth(2025) === 6, "2025 闰六月", L.leapMonth(2025));
ok(L.leapMonth(2026) === 0, "2026 无闰月", L.leapMonth(2026));
ok(s2s(2025, 6, 1, true) === "2025-07-25", "2025 闰六月初一 = 07-25", s2s(2025, 6, 1, true));
ok(s2s(2025, 6, 29, true) === "2025-08-22", "2025 闰六月廿九(末日) = 08-22", s2s(2025, 6, 29, true));
ok(s2s(2025, 6, 30, true) === null, "闰月仅29天，闰六月三十 = null", s2s(2025, 6, 30, true));
ok(s2s(2025, 7, 1) === "2025-08-23", "2025 七月初一 = 08-23（与闰六月末日连续）", s2s(2025, 7, 1));
ok(s2s(2026, 12, 1, true) === null, "该年无此闰月 → null", s2s(2026, 12, 1, true));
ok(s2s(2026, 12, 30) === null, "小月无腊月三十 → null", s2s(2026, 12, 30));

ok(L.chinaMonth(8, false) === "八月" && L.chinaMonth(6, true) === "闰六月", "农历月中文", L.chinaMonth(8, false) + "/" + L.chinaMonth(6, true));
ok(L.chinaDay(15) === "十五" && L.chinaDay(29) === "廿九" && L.chinaDay(1) === "初一", "农历日中文", L.chinaDay(15));

/* ============ 二、公历生日 / 纪念日（today = 2026-10-01） ============ */
const T = "2026-10-01";
let n = A.nextOccurrence({ type: "birthday", lunar: false, year: 1995, month: 10, day: 4 }, T);
ok(n.date === "2026-10-04" && n.days === 3 && n.age === 31, "公历生日 3 天后，满 31 岁", n);

n = A.nextOccurrence({ type: "birthday", lunar: false, year: 1980, month: 9, day: 15 }, T);
ok(n.date === "2027-09-15" && n.days === 349 && n.age === 47, "今年已过滚明年，满 47 岁", n.date + "/" + n.days + "/" + n.age);

n = A.nextOccurrence({ type: "birthday", lunar: false, year: 2000, month: 10, day: 1 }, T);
ok(n.date === "2026-10-01" && n.days === 0, "当天生日 days=0", n.days);

n = A.nextOccurrence({ type: "birthday", lunar: false, year: 1996, month: 2, day: 29 }, T);
ok(n.date === "2027-02-28", "2/29 生日在平年落到 2/28", n.date);

n = A.nextOccurrence({ type: "anniversary", lunar: false, year: 2020, month: 10, day: 5 }, T);
ok(n.date === "2026-10-05" && n.days === 4 && n.ordinal === 6, "纪念日 4 天后，6 周年", n.date + "/" + n.days + "/" + n.ordinal);

n = A.nextOccurrence({ type: "birthday", lunar: false, month: 10, day: 4 }, T);
ok(n.date === "2026-10-04" && n.days === 3 && n.age === null, "不填出生年：能算倒计时，不算年龄", n.age);

/* ============ 三、农历生日（含跨年腊月、闰月回退） ============ */
n = A.nextOccurrence({ type: "birthday", lunar: true, year: 1990, month: 8, day: 15 }, T);
ok(n.date === "2027-09-15" && n.age === 37, "农历八月十五：今年中秋已过 → 2027-09-15，37 岁", n.date + "/" + n.age);

n = A.nextOccurrence({ type: "birthday", lunar: true, year: 1990, month: 12, day: 29 }, T);
ok(n.date === "2027-02-05" && n.days === 127 && n.age === 36, "农历腊月廿九跨年到公历次年2月，按农历年算 36 岁", n.date + "/" + n.days + "/" + n.age);

/* 闰月出生：有闰月年过闰月，无闰月年民间惯例过正常月 */
const leapBaby = { type: "birthday", lunar: true, year: 2025, month: 6, day: 1, leap: true };
let o25 = A.occurrenceInYear(leapBaby, 2025);
let o26 = A.occurrenceInYear(leapBaby, 2026);
ok(o25.m === 7 && o25.d === 25, "闰六月出生：2025(有闰月) 过闰六月初一 07-25", o25);
ok(o26 !== null && s2s(2026, 6, 1, false) === (o26.y + "-" + String(o26.m).padStart(2, "0") + "-" + String(o26.d).padStart(2, "0")),
  "闰六月出生：2026(无闰月) 回退过正常六月初一", o26);

/* ============ 四、一次性日子 ============ */
n = A.nextOccurrence({ type: "once", lunar: false, year: 2026, month: 10, day: 3 }, T);
ok(n.date === "2026-10-03" && n.days === 2 && !n.passed, "一次性日子 2 天后", n);
n = A.nextOccurrence({ type: "once", lunar: false, year: 2026, month: 9, day: 1 }, T);
ok(n.passed === true && n.days < 0, "一次性日子已过 → passed", n);

/* ============ 五、窗口筛选 / 排序 ============ */
const list = [
  { id: "far", name: "远", type: "birthday", lunar: false, year: 1980, month: 9, day: 15 },
  { id: "soon", name: "近", type: "birthday", lunar: false, year: 1995, month: 10, day: 4 },
  { id: "now", name: "当天", type: "birthday", lunar: false, year: 2000, month: 10, day: 1 },
  { id: "gone", name: "过期", type: "once", lunar: false, year: 2026, month: 9, day: 1 }
];
const up = A.upcoming(list, T, 5).map((d) => d.id + ":" + d.days);
ok(JSON.stringify(up) === JSON.stringify(["now:0", "soon:3"]), "近 5 天窗口只含当天/3天后且按天排序", up);
ok(A.nextOne(list, T).id === "now", "最近一个 = 当天", A.nextOne(list, T).id);
const sorted = A.sortedAll(list, T).map((d) => d.id);
ok(sorted[sorted.length - 1] === "gone", "排序：已过期的一次性日子沉底", sorted);

ok(A.dateLabel({ lunar: true, month: 8, day: 15, leap: false }) === "八月十五", "农历 dateLabel", A.dateLabel({ lunar: true, month: 8, day: 15 }));
ok(A.dateLabel({ lunar: false, month: 10, day: 4 }) === "10月4日", "公历 dateLabel", A.dateLabel({ lunar: false, month: 10, day: 4 }));

/* ============ 六、录入校验 makeItem ============ */
ok(!A.makeItem({ name: "", type: "birthday", month: 1, day: 1 }, T).ok, "空名拒绝");
ok(A.makeItem({ name: "x", type: "birthday", lunar: false, year: 1990, month: 1, day: 31 }, T).ok, "公历 31 号通过");
ok(A.makeItem({ name: "x", type: "birthday", lunar: false, month: 2, day: 29 }, T).ok, "公历 2/29 放行（运行时回落）");
ok(!A.makeItem({ name: "x", type: "birthday", lunar: false, month: 4, day: 31 }, T).ok, "4/31 拒绝");
ok(!A.makeItem({ name: "x", type: "once", lunar: false, month: 10, day: 1 }, T).ok, "一次性日子缺年份拒绝");
ok(!A.makeItem({ name: "x", type: "birthday", lunar: true, month: 6, day: 1, leap: true }, T).ok, "农历闰月缺年份拒绝");
ok(A.makeItem({ name: "妈", type: "birthday", lunar: true, year: 1965, month: 8, day: 15 }, T).ok, "农历普通生日通过");
const made = A.makeItem({ name: "妈", type: "birthday", lunar: true, year: 1965, month: 8, day: 15, note: "中秋" }, T);
ok(made.ok && made.item.id && made.item.lunar === true && made.item.note === "中秋", "makeItem 生成带 id 的规范对象", made.item);
ok(A.withoutItem([{ id: "a" }, { id: "b" }], "a").length === 1, "withoutItem 删除指定 id");

/* ============ 七、公历→农历 solar2lunar（P2-A 农历年排程依赖） ============ */
function s2l(s) {
  const r = L.solar2lunar(s);
  return r ? (r.lunarYear + "-" + r.month + "-" + r.day + (r.isLeap ? "L" : "")) : null;
}
ok(s2l("2024-02-10") === "2024-1-1", "2024-02-10 = 2024 正月初一", s2l("2024-02-10"));
ok(s2l("2025-01-29") === "2025-1-1", "2025-01-29 = 2025 正月初一", s2l("2025-01-29"));
ok(s2l("2026-02-17") === "2026-1-1", "2026-02-17 = 2026 正月初一", s2l("2026-02-17"));
ok(s2l("2026-09-25") === "2026-8-15", "2026-09-25 = 2026 八月十五", s2l("2026-09-25"));
ok(s2l("2025-10-06") === "2025-8-15", "2025-10-06 = 2025 八月十五", s2l("2025-10-06"));
ok(s2l("2025-07-25") === "2025-6-1L", "2025-07-25 = 2025 闰六月初一（isLeap=true）", s2l("2025-07-25"));
ok(s2l("2025-08-22") === "2025-6-29L", "2025-08-22 = 闰六月廿九（闰月末日）", s2l("2025-08-22"));
/* 三种入参形式 */
ok(L.solar2lunar(2026, 9, 25).month === 8 && L.solar2lunar(2026, 9, 25).day === 15, "三参 (y,m,d) 入参");
ok(L.solar2lunar({ y: 2025, m: 10, d: 6 }).day === 15, "{y,m,d} 对象入参");
ok(L.solar2lunar("2026-09-25").lunarYear === 2026, '"YYYY-MM-DD" 字符串入参');
/* 非法 / 越界 */
ok(L.solar2lunar("2026-02-30") === null, "非法日期 2026-02-30 → null");
ok(L.solar2lunar("1899-01-01") === null, "早于基准 1900-01-31 → null");
ok(L.solar2lunar("2101-01-01") === null, "超出覆盖年份 2100 → null");
ok(L.solar2lunar("abc") === null && L.solar2lunar("2026-13-01") === null, "乱码 / 非法月份 → null");
/* 往返：抽样 1900–2100 每 17 天，solar2lunar → lunar2solar 必须回到同一公历日 */
let rtN = 0, rtBad = 0;
for (let t = Date.UTC(1900, 0, 31); t <= Date.UTC(2100, 11, 31); t += 17 * 86400000) {
  const dt = new Date(t);
  const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
  const lu = L.solar2lunar(y, m, d);
  const back = lu && L.lunar2solar(lu.lunarYear, lu.month, lu.day, lu.isLeap);
  rtN++;
  if (!back || back.y !== y || back.m !== m || back.d !== d) rtBad++;
}
ok(rtBad === 0, "solar2lunar ↔ lunar2solar 抽样往返一致（" + rtN + " 天）", rtBad);
/* 闰月往返：2025 闰六月初一 → 公历 → 再转回仍是闰六月初一 */
const leapBack = L.lunar2solar(2025, 6, 1, true);
const leapLu = L.solar2lunar(leapBack.y, leapBack.m, leapBack.d);
ok(leapLu && leapLu.isLeap === true && leapLu.month === 6 && leapLu.day === 1, "闰月日期往返保留 isLeap", leapLu);

console.log("\n结果：通过 " + pass + " / 失败 " + fail);
process.exit(fail ? 1 : 0);
