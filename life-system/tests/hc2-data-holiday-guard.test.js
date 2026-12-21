/* hc2-data-holiday-guard.test.js — 体检第二轮线索6/7：CnHoliday.dayInfo 非法日期不产 NaN
 * 修前：dayInfo("not-a-date") 经 Date.UTC(NaN) 得到 weekday=NaN（fuzz 探针命中）。
 * 修后：严格校验 YYYY-MM-DD 真实日历日，非法输入返回键形一致的空结构（weekday=null）。
 * 运行：node tests/hc2-data-holiday-guard.test.js
 */
"use strict";
const assert = require("node:assert/strict");
const H = require("../js/domain/holiday.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

const KEYS = ["date", "weekday", "isWeekend", "isHoliday", "isMakeupWorkday", "isRestDay",
  "holiday", "holidayFirst", "holidayLast", "holidayDay", "restTip"];

for (const bad of ["not-a-date", "", null, undefined, "2026-13-01", "2026-00-10", "2026-02-30",
  "2026-1-1", "2026/12/25", "2026-12-25T00:00:00", "abc"]) {
  const d = H.dayInfo(bad);
  ok(d && typeof d === "object", "dayInfo(" + JSON.stringify(bad) + ") 返回对象");
  ok(Object.keys(d).sort().join(",") === KEYS.slice().sort().join(","), "返回键形与正常一致");
  ok(d.weekday === null, "非法日期 weekday=null（非 NaN）", d.weekday);
  ok(d.isWeekend === false && d.isHoliday === false && d.isMakeupWorkday === false && d.isRestDay === false,
    "非法日期布尔标志全 false");
  ok(d.holiday === "" && d.restTip === "" && d.holidayDay === 0, "非法日期假期字段为空");
  const finite = Object.values(d).every((v) => v === null || typeof v !== "number" || Number.isFinite(v));
  ok(finite, "非法日期返回值无 NaN/Infinity");
}

/* 合法日期零影响（含跨年/调休/周末） */
let d = H.dayInfo("2026-01-01");
ok(d.weekday === 4 && d.isHoliday === true && d.holiday === "元旦" && d.isRestDay === true, "2026-01-01 元旦（周四）");
d = H.dayInfo("2026-01-04");
ok(d.isWeekend === true && d.isMakeupWorkday === true && d.isRestDay === false, "2026-01-04 周日调休上班");
d = H.dayInfo("2026-12-19");
ok(d.isWeekend === true && d.isRestDay === true && d.restTip === "周末休息", "2026-12-19 普通周末");
d = H.dayInfo("2027-02-05");
ok(d.holiday === "春节" && d.holidayFirst === true, "2027 春节首日");
d = H.dayInfo("2028-01-01");
ok(d.isWeekend === true && d.holiday === "", "未收录年份只按周末判断");

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
