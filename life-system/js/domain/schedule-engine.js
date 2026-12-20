/* schedule-engine.js — 习惯（engine.js）与任务（tasks.js）共用的排程引擎核心
 *
 * 抽取自两套各自实现的「排程归一 + 中文标签 + 某天是否该做 + 周起点/日期位移/星期名」，
 * 只放纯函数：不依赖 DOM / Vue / RULES（clamp 边界由调用方把 limits 传进来），
 * 可被 index.html 与 node 测试 / MCP 同时复用。
 *
 * 约定（与历史实现逐位对齐，勿擅自改语义）：
 *   - 日期一律用 YYYY-MM-DD 字符串，UTC 计算，避开时区/夏令时；
 *   - weekdayMon1：1=周一 … 7=周日（tasks.js 原 weekdayOf 约定）；
 *   - weekdayMon0：0=周一 … 6=周日（engine.js 原 weekdayLabel 内部约定）；
 *   - 非法日期：shiftDateDays / weekStartOf 等共享原语统一返回 ""；
 *     engine.js 对外的同名方法保留「非法输入原样返回」的旧行为，由 engine 包装层兜底。
 *
 * 加载顺序：rules-config.js 之后、engine.js / tasks.js 之前（见 index.html）。
 */
(function (global) {
  "use strict";

  function pad2(n) { return String(n).padStart(2, "0"); }

  /* ============ 日期基础工具（纯字符串 YYYY-MM-DD） ============ */

  /* 严格校验：正则 + 年 >=1970 + 月/日边界（2026-02-30 这类溢出日期判非法） */
  function isValidYmd(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return false;
    const y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1970 || mo < 1 || mo > 12 || d < 1) return false;
    return d <= daysInMonth(y, mo);
  }

  function parseYmd(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }

  /* Date 对象 → 本地 YYYY-MM-DD（与 engine.ymd 原口径一致） */
  function ymdOfDate(d) {
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

  function isLeapYear(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

  function dayNumber(ymd) {
    const p = parseYmd(ymd);
    return p ? Math.floor(Date.UTC(p.y, p.m - 1, p.d) / 86400000) : NaN;
  }

  /* 两个日期字符串相差天数（b - a）；非法输入得 NaN（与 tasks 原 dayNumber 口径一致） */
  function daysBetween(a, b) { return dayNumber(b) - dayNumber(a); }

  /* 日期字符串平移 N 天；非法输入返回 ""（tasks.js 原 shiftDateDays 约定）。
   * engine.js 对外同名方法在包装层把 "" 还原成原输入，保持旧行为。 */
  function shiftDateDays(ymd, n) {
    const p = parseYmd(ymd);
    if (!p) return "";
    const d = new Date(Date.UTC(p.y, p.m - 1, p.d + Number(n || 0)));
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }

  /* 周一为一周第一天（习惯「每周 N 次」与任务 weekly 共用口径）；非法输入返回 "" */
  function weekStartOf(ymd) {
    const p = parseYmd(ymd);
    if (!p) return "";
    const d = new Date(Date.UTC(p.y, p.m - 1, p.d));
    const dow = d.getUTCDay() || 7; // 周一=1 ... 周日=7
    d.setUTCDate(d.getUTCDate() - (dow - 1));
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }

  /* 星期几：1=周一 … 7=周日（tasks.js 原 weekdayOf 约定）；非法返回 0 */
  function weekdayMon1(ymd) {
    const p = parseYmd(ymd);
    if (!p) return 0;
    const d = new Date(Date.UTC(p.y, p.m - 1, p.d));
    return d.getUTCDay() || 7;
  }

  /* 星期几：0=周一 … 6=周日（engine.js 原 weekdayLabel 内部约定）；非法返回 -1 */
  function weekdayMon0(ymd) {
    const p = parseYmd(ymd);
    if (!p) return -1;
    const d = new Date(Date.UTC(p.y, p.m - 1, p.d));
    return (d.getUTCDay() + 6) % 7;
  }

  const WEEKDAY_NAMES = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  /* n 取 1..7（周一=1）；非法 / 越界返回 ""（与 tasks.js 原 weekdayName 一致） */
  function weekdayName(n) { return WEEKDAY_NAMES[Math.round(Number(n)) - 1] || ""; }

  /* 日期字符串 → 中文星期（如 2026-12-08 → 周二）；非法日期返回空串（engine.weekdayLabel 口径） */
  function weekdayLabel(ymd) { return weekdayName(weekdayMon1(ymd)); }

  /* 今天的本地 YYYY-MM-DD（engine.today 口径） */
  function todayYmd() { return ymdOfDate(new Date()); }

  /* ============ 排程公共核心（daily / everyN / weekly 每周 N 次） ============ */

  function defaultIsDone(v) { return v === true || v === "done"; }

  /* 归一公共排程类型。
   * type：已解析的公共类型（daily/everyN/weekly）；非这三者时回退 defType（默认 daily）。
   * rawN：原始 N（可能 undefined / 小数 / 字符串）；limits：{ everyN:{min,max,def}, weekly:{...} }。
   * 与 habitSchedule / taskSchedule 原实现逐位一致：Number 转换 → 非有限取 def → Math.round 后 clamp。
   * daily 恒返回 n:1（两处原实现都忽略入参 N）。 */
  function normalizeBaseSchedule(type, rawN, limits, defType) {
    let ty = type;
    if (ty !== "daily" && ty !== "everyN" && ty !== "weekly") ty = defType || "daily";
    if (ty === "daily") return { type: "daily", n: 1 };
    const lim = (limits && limits[ty]) || { min: 1, max: 7, def: 1 };
    let n = Number(rawN);
    if (!Number.isFinite(n)) n = lim.def;
    n = Math.max(lim.min, Math.min(lim.max, Math.round(n)));
    return { type: ty, n: n };
  }

  /* 公共类型中文标签，习惯与任务逐字共用：
   * daily→每天；everyN→隔天(n=2)/每 N 天；weekly→每周 N 次。 */
  function baseScheduleLabel(sc) {
    if (!sc) return "";
    if (sc.type === "daily") return "每天";
    if (sc.type === "everyN") return sc.n === 2 ? "隔天" : "每 " + sc.n + " 天";
    if (sc.type === "weekly") return "每周 " + sc.n + " 次";
    return "";
  }

  /* 某天是否属于公共排程的应做日。
   * ctx：{ from, logs, isDoneVal }——
   *   everyN 用 from（锚点/统计起点）起算 diff；
   *   weekly 统计 [本周一, ymd) 内已完成次数，< n 即应做（打满后剩余日子不做）；
   *   daily 恒 true。
   * 调用方负责锚点/endDate/生命周期等外层闸门，本函数不依赖 engine/tasks。 */
  function isBaseDue(sc, ymd, ctx) {
    if (!sc || !isValidYmd(ymd)) return false;
    const c = ctx || {};
    const logs = c.logs || {};
    const isDoneVal = typeof c.isDoneVal === "function" ? c.isDoneVal : defaultIsDone;
    if (sc.type === "daily") return true;
    if (sc.type === "everyN") {
      const from = c.from;
      if (!from || ymd < from) return false;
      const diff = daysBetween(from, ymd);
      return diff >= 0 && diff % sc.n === 0;
    }
    if (sc.type === "weekly") {
      const start = weekStartOf(ymd);
      let done = 0;
      for (let d = start; d < ymd; d = shiftDateDays(d, 1)) {
        if (isDoneVal(logs[d])) done++;
      }
      return done < sc.n;
    }
    return false;
  }

  const api = {
    /* 日期工具 */
    isValidYmd: isValidYmd,
    isValidDate: isValidYmd,
    parseYmd: parseYmd,
    ymdOfDate: ymdOfDate,
    daysInMonth: daysInMonth,
    isLeapYear: isLeapYear,
    daysBetween: daysBetween,
    shiftDateDays: shiftDateDays,
    weekStartOf: weekStartOf,
    weekdayMon1: weekdayMon1,
    weekdayMon0: weekdayMon0,
    weekdayName: weekdayName,
    weekdayLabel: weekdayLabel,
    todayYmd: todayYmd,
    /* 排程核心 */
    normalizeBaseSchedule: normalizeBaseSchedule,
    baseScheduleLabel: baseScheduleLabel,
    isBaseDue: isBaseDue,
    defaultIsDone: defaultIsDone
  };

  global.ScheduleEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.schedule", ["core.rules"], api);
})(typeof window !== "undefined" ? window : globalThis);
