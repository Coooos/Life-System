/* holiday.js — 中国法定节假日 / 调休上班 / 周末休息日（纯函数，不碰 DOM）
 *
 * 数据来源（国务院办公厅通知，官方公布后才收录，不猜未公布的年份）：
 *   2026：国办发明电〔2025〕7号（2025-11-04）
 *   2027：国办发明电〔2026〕10号（2026-11-05）
 *
 * 口径：
 *   - isHoliday：法定放假日（含调休放假日），如 2026-02-15 ~ 2026-02-23 春节
 *   - isMakeupWorkday：调休上班的周末（周末但需要上班），如 2026-02-14
 *   - isRestDay：真正休息的日子 = isHoliday || (周末 && !调休上班)
 *   - 其它年份没有官方排期：只按周末判断休息日，不显示节假日名
 * 新增年份：往 SCHEDULES 里加一条（holidays 区间 + workdays 名单）即可，不动其它代码。
 */
(function (global) {
  "use strict";

  const SCHEDULES = {
    2026: {
      holidays: [
        { name: "元旦", start: "2026-01-01", end: "2026-01-03" },
        { name: "春节", start: "2026-02-15", end: "2026-02-23" },
        { name: "清明节", start: "2026-04-04", end: "2026-04-06" },
        { name: "劳动节", start: "2026-05-01", end: "2026-05-05" },
        { name: "端午节", start: "2026-06-19", end: "2026-06-21" },
        { name: "中秋节", start: "2026-09-25", end: "2026-09-27" },
        { name: "国庆节", start: "2026-10-01", end: "2026-10-07" }
      ],
      workdays: ["2026-01-04", "2026-02-14", "2026-02-28", "2026-05-09", "2026-09-20", "2026-10-10"]
    },
    2027: {
      holidays: [
        { name: "元旦", start: "2027-01-01", end: "2027-01-03" },
        { name: "春节", start: "2027-02-05", end: "2027-02-13" },
        { name: "清明节", start: "2027-04-03", end: "2027-04-05" },
        { name: "劳动节", start: "2027-05-01", end: "2027-05-05" },
        { name: "端午节", start: "2027-06-09", end: "2027-06-09" },
        { name: "中秋节", start: "2027-09-15", end: "2027-09-15" },
        { name: "国庆节", start: "2027-10-01", end: "2027-10-07" }
      ],
      workdays: ["2027-01-31", "2027-02-14", "2027-05-08", "2027-09-26", "2027-10-09"]
    }
  };

  const DAY_MS = 86400000;

  function parseYmd(s) {
    const p = String(s || "").split("-").map(Number);
    return Date.UTC(p[0], p[1] - 1, p[2]);
  }
  /* 严格 YYYY-MM-DD 且是真实日历日（拒绝 2026-13-01 / 2026-02-30 / 乱码；
   * parseYmd 对非法月日会静默滚动到相邻日期，dayInfo 不能把它当合法日返回 weekday=NaN）。 */
  function isValidYmd(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    if (!m) return false;
    const y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  }
  /* 非法日期的同形空结构（键与正常 dayInfo 一致，weekday 用 null 而非 NaN） */
  function emptyDayInfo(ds) {
    return {
      date: ds, weekday: null, isWeekend: false, isHoliday: false, isMakeupWorkday: false,
      isRestDay: false, holiday: "", holidayFirst: false, holidayLast: false, holidayDay: 0, restTip: ""
    };
  }
  function ymd(ts) {
    const d = new Date(ts);
    return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0");
  }

  /* 预展开成 date → 假期信息 的索引，运行时 O(1) */
  const holidayIndex = new Map();
  const workdaySet = new Set();
  Object.keys(SCHEDULES).forEach((year) => {
    const sch = SCHEDULES[year];
    (sch.workdays || []).forEach((d) => workdaySet.add(d));
    (sch.holidays || []).forEach((h) => {
      const s = parseYmd(h.start), e = parseYmd(h.end);
      for (let t = s; t <= e; t += DAY_MS) {
        holidayIndex.set(ymd(t), {
          name: h.name,
          first: t === s,
          last: t === e,
          day: Math.round((t - s) / DAY_MS) + 1
        });
      }
    });
  });

  /* 某一天的完整日历信息；date 为 YYYY-MM-DD；非法输入返回同形空结构（不抛、不产 NaN） */
  function dayInfo(date) {
    const ds = String(date || "");
    if (!isValidYmd(ds)) return emptyDayInfo(ds);
    const ts = parseYmd(ds);
    const dow = new Date(ts).getUTCDay();
    const isWeekend = dow === 0 || dow === 6;
    const h = holidayIndex.get(ds) || null;
    const isHoliday = !!h;
    const isMakeupWorkday = workdaySet.has(ds) && !isHoliday;
    const isRestDay = isHoliday || (isWeekend && !isMakeupWorkday);
    let restTip = "";
    if (isHoliday) restTip = h.name + "假期";
    else if (isMakeupWorkday) restTip = "调休上班";
    else if (isWeekend) restTip = "周末休息";
    return {
      date: ds,
      weekday: dow,
      isWeekend,
      isHoliday,
      isMakeupWorkday,
      isRestDay,
      holiday: h ? h.name : "",
      holidayFirst: !!(h && h.first),
      holidayLast: !!(h && h.last),
      holidayDay: h ? h.day : 0,
      restTip
    };
  }

  function schedule(year) { return SCHEDULES[year] || null; }
  function supportedYears() { return Object.keys(SCHEDULES).map(Number).sort((a, b) => a - b); }

  const api = { SCHEDULES, dayInfo, schedule, supportedYears };
  global.CnHoliday = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.holiday", [], api);
})(typeof window !== "undefined" ? window : global);