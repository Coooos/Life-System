/* lunar.js — 农历转公历（1900-2100），零依赖、可 node 单测
 * 依赖：无；挂到 window.Lunar（node 端 module.exports 同构）
 * 历表为通行的公历-农历对照位编码（lunarInfo，基准 1900 农历正月初一 = 公历 1900-01-31），
 * 换算采用经典 lunar2solar 偏移量算法（与 npm solarlunar / jjonline calendar.js 同源）。
 * 本项目只需要「农历 → 公历」方向：按农历录入的生日/纪念日，换算成当年公历再算倒计时。
 */
(function (global) {
  "use strict";

  const MIN_YEAR = 1900;
  const MAX_YEAR = 2100;

  /* 1900-2100 各农历年的大小月、闰月信息（每年一个位编码数，共 201 项）。
   * 低 4 位：闰月月份（0=无闰月）；bit16：闰月大小；bit16..bit4：12 个农历月大小（1=30 天）。 */
  const lunarInfo = [
    0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, // 1900-1909
    0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, // 1910-1919
    0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, // 1920-1929
    0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950, // 1930-1939
    0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557, // 1940-1949
    0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0, // 1950-1959
    0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, // 1960-1969
    0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6, // 1970-1979
    0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570, // 1980-1989
    0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5, 0x092e0, // 1990-1999
    0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5, // 2000-2009
    0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930, // 2010-2019
    0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, // 2020-2029
    0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, // 2030-2039
    0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, // 2040-2049
    0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0, // 2050-2059
    0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4, // 2060-2069
    0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0, // 2070-2079
    0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160, // 2080-2089
    0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a4d0, 0x0d150, 0x0f252, // 2090-2099
    0x0d520 // 2100
  ];

  /* 农历 y 年闰哪个月（0=无闰月） */
  function leapMonth(y) { return lunarInfo[y - 1900] & 0xf; }
  /* 闰月天数（0/29/30） */
  function leapDays(y) {
    if (leapMonth(y)) return lunarInfo[y - 1900] & 0x10000 ? 30 : 29;
    return 0;
  }
  /* 农历 y 年 m 月（非闰）天数（29/30） */
  function monthDays(y, m) {
    if (m < 1 || m > 12) return 0;
    return lunarInfo[y - 1900] & (0x10000 >> m) ? 30 : 29;
  }
  /* 农历 y 年总天数 */
  function lYearDays(y) {
    let sum = 348; // 12 个小月基准
    for (let i = 0x8000; i > 0x8; i >>= 1) sum += lunarInfo[y - 1900] & i ? 1 : 0;
    return sum + leapDays(y);
  }

  /* 农历 y 年 m 月 d 日 → 公历 { y, m, d }；isLeap=该月是否闰月。非法入参返回 null。 */
  function lunar2solar(y, m, d, isLeap) {
    y = Number(y); m = Number(m); d = Number(d); isLeap = !!isLeap;
    if (isNaN(y) || isNaN(m) || isNaN(d) || y < MIN_YEAR || y > MAX_YEAR) return null;
    const lm = leapMonth(y);
    if (m < 1 || m > 12) return null;
    if (isLeap && lm !== m) return null;                 // 该年根本没有这个闰月
    const normalDays = monthDays(y, m);                  // 正常 m 月的天数
    const maxDay = isLeap ? leapDays(y) : normalDays;    // 闰月日期上限取闰月自身天数
    if (d < 1 || d > maxDay) return null;                // 这月没有这一天（如腊月三十遇小月）

    let offset = 0;
    for (let i = 1900; i < y; i++) offset += lYearDays(i);
    let addedLeap = false;
    for (let i = 1; i < m; i++) {
      const leap = leapMonth(y);
      if (!addedLeap && leap > 0 && leap <= i) { offset += leapDays(y); addedLeap = true; }
      offset += monthDays(y, i);
    }
    // 闰月排在「正常 m 月」之后：求闰月日期要先补上整个正常 m 月（注意是 normalDays 不是闰月天数）
    if (isLeap) offset += normalDays;

    // 1900 农历正月初一 = 公历 1900-01-31；offset+d-1 即距基准的天数
    const base = Date.UTC(1900, 0, 31);
    const cal = new Date(base + (offset + d - 1) * 86400000);
    return { y: cal.getUTCFullYear(), m: cal.getUTCMonth() + 1, d: cal.getUTCDate() };
  }

  /* 公历 y-m-d → 农历 { lunarYear, month, day, isLeap }（月 1..12；闰月时 isLeap=true、month 为闰月月号）。
   * 接受 (y,m,d)、"YYYY-MM-DD" 字符串或 {y,m,d} 对象；基准 1900 农历正月初一 = 公历 1900-01-31，覆盖 1900–2100。
   * 非法日期 / 越界 / 早于基准返回 null。与 lunar2solar 互为逆运算（闰月按当年闰月月号回传）。 */
  function solar2lunar(y, m, d) {
    if (typeof y === "string") {
      const p = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(y.trim());
      if (!p) return null;
      y = +p[1]; m = +p[2]; d = +p[3];
    } else if (y && typeof y === "object") {
      d = y.d; m = y.m; y = y.y;
    }
    y = Number(y); m = Number(m); d = Number(d);
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
    if (y < MIN_YEAR || y > MAX_YEAR || m < 1 || m > 12 || d < 1) return null;
    /* 严格日期校验：拒绝 2026-02-30 这类被 Date 顺延的溢出日期 */
    const check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
    const base = Date.UTC(MIN_YEAR, 0, 31);
    const target = Date.UTC(y, m - 1, d);
    if (target < base) return null;
    let offset = Math.round((target - base) / 86400000); // 距 1900-01-31 的天数；0 = 农历 1900 正月初一

    /* 1) 定位农历年：逐年减去该农历年总天数 */
    let lunarYear = MIN_YEAR;
    while (lunarYear <= MAX_YEAR && offset >= lYearDays(lunarYear)) {
      offset -= lYearDays(lunarYear);
      lunarYear++;
    }
    if (lunarYear > MAX_YEAR) return null;

    /* 2) 定位农历月：先过正常月，闰月排在同名正常月之后（如 2025 六月 → 闰六月） */
    const leap = leapMonth(lunarYear);
    let month = 1;
    while (month <= 12) {
      const normalDays = monthDays(lunarYear, month);
      if (offset < normalDays) {
        return { lunarYear: lunarYear, month: month, day: offset + 1, isLeap: false };
      }
      offset -= normalDays;
      if (leap === month) {
        const ld = leapDays(lunarYear);
        if (offset < ld) {
          return { lunarYear: lunarYear, month: month, day: offset + 1, isLeap: true };
        }
        offset -= ld;
      }
      month++;
    }
    return null;
  }

  /* 农历月日的中文叫法（用于回显，如「闰六月」「八月十五」「腊月廿九」） */
  const CN_MONTH = ["正", "二", "三", "四", "五", "六", "七", "八", "九", "十", "冬", "腊"];
  const CN_DAY_PREFIX = ["初", "十", "廿", "卅"];
  const CN_NUM = ["日", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  function chinaMonth(m, isLeap) { return (isLeap ? "闰" : "") + CN_MONTH[m - 1] + "月"; }
  function chinaDay(d) {
    if (d === 10) return "初十";
    if (d === 20) return "二十";
    if (d === 30) return "三十";
    return CN_DAY_PREFIX[Math.floor(d / 10)] + CN_NUM[d % 10];
  }

  const Lunar = {
    MIN_YEAR, MAX_YEAR,
    leapMonth, leapDays, monthDays, lYearDays,
    lunar2solar, solar2lunar, chinaMonth, chinaDay
  };

  global.Lunar = Lunar;
  if (typeof module !== "undefined" && module.exports) module.exports = Lunar;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.lunar", [], Lunar);
})(typeof window !== "undefined" ? window : global);
