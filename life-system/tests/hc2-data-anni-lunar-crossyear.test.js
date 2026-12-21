/* hc2-data-anni-lunar-crossyear.test.js — 体检第二轮线索7：农历腊月（12月）跨年窗口
 * 修前：nextOccurrence 把公历年 ty 直接当农历年换算。公历年初 1-2 月时，农历腊月事件
 *       （其公历日落在次年 1-2 月，属于上一农历年 ty-1）被跳过，错算到下一农历年，
 *       倒计时多算近一年、周岁/周年也错一年（2026-02-16 除夕当天仍报 2027-02-05）。
 * 修后：农历事件取 ty-1/ty/ty+1 三个农历年候选，选 >= today 的最早一次，age/ordinal 用候选农历年。
 * 运行：node tests/hc2-data-anni-lunar-crossyear.test.js
 */
"use strict";
global.window = global;
require("../js/domain/lunar.js");
require("../js/domain/anniversary.js");
const A = global.Anni;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

const lunar1229 = { type: "birthday", lunar: true, year: 1990, month: 12, day: 29 };

/* 2026-01-15：眼前的腊月廿九是农历 2025 年（公历 2026-02-16），不是 2027-02-05 */
let n = A.nextOccurrence(lunar1229, "2026-01-15");
ok(n.date === "2026-02-16", "公历年初 1 月：取上一农历年腊月廿九 2026-02-16", n.date);
ok(n.days === 32, "倒计时 32 天", n.days);
ok(n.age === 35, "周岁按候选农历年 2025-1990=35", n.age);

/* 除夕当天 */
n = A.nextOccurrence(lunar1229, "2026-02-16");
ok(n.date === "2026-02-16" && n.days === 0, "除夕当天 days=0", n);
ok(n.age === 35, "除夕当天周岁 35", n.age);

/* 春节后：本次已过，滚到农历 2026 腊月（2027-02-05），年龄 36 */
n = A.nextOccurrence(lunar1229, "2026-02-17");
ok(n.date === "2027-02-05" && n.age === 36, "春节后滚到次年腊月 2027-02-05 / 36 岁", n);

/* 既有行为不回归：2026-10-01 时农历 2026 腊月尚未到 */
n = A.nextOccurrence(lunar1229, "2026-10-01");
ok(n.date === "2027-02-05" && n.days === 127 && n.age === 36, "10 月视角仍为 2027-02-05 / 127 天 / 36 岁", n);

/* 农历八月十五（不跨年）既有行为 */
n = A.nextOccurrence({ type: "birthday", lunar: true, year: 1990, month: 8, day: 15 }, "2026-10-01");
ok(n.date === "2027-09-15" && n.age === 37, "农历八月十五今年已过 → 2027-09-15 / 37 岁", n);

/* 纪念日 ordinal 同样按候选农历年 */
n = A.nextOccurrence({ type: "anniversary", lunar: true, year: 2020, month: 12, day: 29 }, "2026-01-15");
ok(n.date === "2026-02-16" && n.ordinal === 5, "农历纪念日 2026-02-16 为第 5 周年", n);

/* upcoming 窗口在年初能纳入临近的腊月事件 */
const up10 = A.upcoming([lunar1229], "2026-02-10", 10);
ok(up10.length === 1 && up10[0].occDate === "2026-02-16" && up10[0].days === 6, "提前 10 天窗口含 2026-02-16（6 天）", up10.map((d) => d.occDate + ":" + d.days));
const up5 = A.upcoming([lunar1229], "2026-02-10", 5);
ok(up5.length === 0, "提前 5 天窗口不含 6 天后的事件", up5.map((d) => d.date));

/* 公历 2/29 平年回落不受影响 */
n = A.nextOccurrence({ type: "birthday", lunar: false, year: 1996, month: 2, day: 29 }, "2026-03-01");
ok(n.date === "2027-02-28", "公历 2/29 平年落 2/28", n.date);

/* 全年 365 天扫描：农历腊月事件的下一次日期必须 >= today，且无 NaN */
let bad = 0;
for (let m = 1; m <= 12; m++) {
  for (let d = 1; d <= 28; d++) {
    const t = "2026-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    const r = A.nextOccurrence(lunar1229, t);
    if (!r.date || r.date < t || typeof r.days !== "number" || !Number.isFinite(r.days)) bad++;
  }
}
ok(bad === 0, "2026 全年逐日扫描：下次日期均 >= today 且 days 有限（bad=" + bad + "）");

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
