"use strict";

/* holiday.test.js — 中国法定节假日 / 调休上班 / 休息日口径（2026、2027 官方安排） */
const assert = require("node:assert/strict");
const H = require("../js/domain/holiday.js");

assert.deepEqual(H.supportedYears(), [2026, 2027]);

/* 2026 元旦：1/1-1/3 休，1/4 周日调休上班 */
let d = H.dayInfo("2026-01-01");
assert.equal(d.holiday, "元旦");
assert.equal(d.isHoliday, true);
assert.equal(d.holidayFirst, true);
assert.equal(d.isRestDay, true);
assert.equal(d.holidayDay, 1);
d = H.dayInfo("2026-01-03");
assert.equal(d.holiday, "元旦");
assert.equal(d.holidayFirst, false);
assert.equal(d.holidayLast, true);
assert.equal(d.isRestDay, true);
d = H.dayInfo("2026-01-04");
assert.equal(d.isWeekend, true);
assert.equal(d.isMakeupWorkday, true);
assert.equal(d.isRestDay, false, "调休上班的周日不算休息日");
assert.equal(d.restTip, "调休上班");
assert.equal(d.holiday, "");

/* 2026 春节：2/15-2/23 休 9 天，2/14、2/28 周六上班 */
d = H.dayInfo("2026-02-15");
assert.equal(d.holiday, "春节");
assert.equal(d.holidayFirst, true);
assert.equal(d.isRestDay, true);
assert.equal(d.holidayDay, 1);
d = H.dayInfo("2026-02-23");
assert.equal(d.holiday, "春节");
assert.equal(d.holidayLast, true);
assert.equal(d.holidayDay, 9);
d = H.dayInfo("2026-02-24");
assert.equal(d.isHoliday, false);
assert.equal(d.isRestDay, false, "节后周二正常上班");
assert.equal(H.dayInfo("2026-02-14").isMakeupWorkday, true);
assert.equal(H.dayInfo("2026-02-28").isMakeupWorkday, true);

/* 2026 其余假期与调休 */
assert.equal(H.dayInfo("2026-04-04").holiday, "清明节");
assert.equal(H.dayInfo("2026-04-06").holidayLast, true);
assert.equal(H.dayInfo("2026-05-01").holiday, "劳动节");
assert.equal(H.dayInfo("2026-05-05").holidayLast, true);
assert.equal(H.dayInfo("2026-05-09").isMakeupWorkday, true);
assert.equal(H.dayInfo("2026-06-19").holiday, "端午节");
assert.equal(H.dayInfo("2026-09-20").isMakeupWorkday, true);
assert.equal(H.dayInfo("2026-09-25").holiday, "中秋节");
assert.equal(H.dayInfo("2026-10-01").holiday, "国庆节");
assert.equal(H.dayInfo("2026-10-07").holidayLast, true);
assert.equal(H.dayInfo("2026-10-10").isMakeupWorkday, true);

/* 2027 官方安排：春节 2/5-2/13（除夕至初八），1/31、2/14 调休 */
d = H.dayInfo("2027-02-05");
assert.equal(d.holiday, "春节");
assert.equal(d.holidayFirst, true);
assert.equal(d.isRestDay, true);
d = H.dayInfo("2027-02-13");
assert.equal(d.holidayLast, true);
assert.equal(d.holidayDay, 9);
assert.equal(H.dayInfo("2027-01-31").isMakeupWorkday, true);
assert.equal(H.dayInfo("2027-02-14").isMakeupWorkday, true);
assert.equal(H.dayInfo("2027-01-01").holiday, "元旦");
assert.equal(H.dayInfo("2027-04-03").holiday, "清明节");
assert.equal(H.dayInfo("2027-05-01").holiday, "劳动节");
assert.equal(H.dayInfo("2027-05-08").isMakeupWorkday, true);
d = H.dayInfo("2027-06-09");
assert.equal(d.holiday, "端午节");
assert.equal(d.holidayFirst, true);
assert.equal(d.holidayLast, true);
assert.equal(d.isRestDay, true);
d = H.dayInfo("2027-09-15");
assert.equal(d.holiday, "中秋节");
assert.equal(d.holidayFirst, true);
assert.equal(H.dayInfo("2027-09-26").isMakeupWorkday, true);
assert.equal(H.dayInfo("2027-10-01").holiday, "国庆节");
assert.equal(H.dayInfo("2027-10-07").holidayLast, true);
assert.equal(H.dayInfo("2027-10-09").isMakeupWorkday, true);

/* 普通周末 / 工作日 */
d = H.dayInfo("2026-12-19");
assert.equal(d.isWeekend, true);
assert.equal(d.isRestDay, true);
assert.equal(d.restTip, "周末休息");
d = H.dayInfo("2026-12-16");
assert.equal(d.isWeekend, false);
assert.equal(d.isRestDay, false);
assert.equal(d.restTip, "");

/* 未收录年份：只按周末判断，不猜节假日 */
d = H.dayInfo("2028-01-01");
assert.equal(d.isWeekend, true);
assert.equal(d.isRestDay, true);
assert.equal(d.holiday, "");
assert.equal(H.dayInfo("2028-01-03").isRestDay, false);

/* 放假天数合计：2026 = 3+9+3+5+3+3+7 = 33；2027 = 3+9+3+5+1+1+7 = 29 */
function countHolidayDays(year) {
  let n = 0;
  H.schedule(year).holidays.forEach((h) => {
    const s = Date.parse(h.start + "T00:00:00Z"), e = Date.parse(h.end + "T00:00:00Z");
    n += Math.round((e - s) / 86400000) + 1;
  });
  return n;
}
assert.equal(countHolidayDays(2026), 33);
assert.equal(countHolidayDays(2027), 29);

console.log("holiday tests passed");