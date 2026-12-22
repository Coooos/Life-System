/* anniversary.js — 生日 / 纪念日纯函数层（下次发生日、倒计时、近 N 天提醒、年龄/周年、排序、增删校验）
 * 依赖：lunar.js（window.Lunar，农历换算）；不碰 DOM / Vue，可 node 单测
 * 数据元素结构（ls_anniversaries）：
 *   { id, name, type:"birthday"|"anniversary"|"once", lunar:Boolean,
 *     year:Number|null（出生/起始年，可空；农历时为农历年）, month:1-12, day:1-31,
 *     leap:Boolean（仅农历，是否闰月）, note:String }
 * 口径：统一提前 5 天 + 当天提醒（lead 由调用方从 RULES.REMIND.leadDays 传入，默认 5）。
 */
(function (global) {
  "use strict";
  const L = global.Lunar;

  const DEFAULT_LEAD = 5;

  const TYPE_META = {
    birthday: { ico: "🎂", label: "生日", recurring: true },
    anniversary: { ico: "💞", label: "纪念日", recurring: true },
    once: { ico: "📌", label: "特别的日子", recurring: false }
  };
  const TYPES = ["birthday", "anniversary", "once"];

  function uid() { return global.Store ? global.Store.uid() : Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function ymdStr(y, m, d) { return y + "-" + pad(m) + "-" + pad(d); }
  function day0(s) { const p = String(s).split("-").map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
  /* 两个 YYYY-MM-DD 之间的整天数（b - a），UTC 计算，不受时区/夏令时影响 */
  function diffDays(a, b) { return Math.round((day0(b) - day0(a)) / 86400000); }
  function isLeapYear(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

  /* 该事件在「公历 year 年」内的发生日（公历日期）；农历按当年换算，闰月年用闰月、无闰月年回退正常月。
   * 返回 { y,m,d,ly }（ly 为年序：公历=公历年，农历=农历年），该年不发生（once 不落在该年）返回 null。 */
  function occurrenceInYear(a, year) {
    if (a.type === "once") {
      if (a.year == null || year !== a.year) return null;
      return { y: a.year, m: a.month, d: a.day, ly: a.year };
    }
    if (a.lunar) {
      let r = null;
      if (a.leap) r = L.lunar2solar(year, a.month, a.day, true);
      if (!r) r = L.lunar2solar(year, a.month, a.day, false);   // 该年无此闰月 → 民间惯例过正常月
      if (!r && a.day === 30) r = L.lunar2solar(year, a.month, 29, !!a.leap) || L.lunar2solar(year, a.month, 29, false); // 小月无三十 → 廿九
      if (!r) return null;
      return { y: r.y, m: r.m, d: r.d, ly: year };
    }
    // 公历：2/29 在非闰年落到 2/28
    let d = a.day;
    if (a.month === 2 && a.day === 29 && !isLeapYear(year)) d = 28;
    return { y: year, m: a.month, d: d, ly: year };
  }

  /* 出生 / 起始那天的公历日期（用于算周岁、周年）；无年份返回 null */
  function anchorSolar(a) {
    if (a.year == null) return null;
    if (!a.lunar) return { y: a.year, m: a.month, d: a.day };
    const r = L.lunar2solar(a.year, a.month, a.day, !!a.leap) || L.lunar2solar(a.year, a.month, a.day, false);
    return r ? { y: r.y, m: r.m, d: r.d } : null;
  }

  /* 下一次发生（相对 today，today=YYYY-MM-DD）。返回带展示信息的对象；once 已过返回 passed:true。 */
  function nextOccurrence(a, today) {
    const meta = TYPE_META[a.type] || TYPE_META.once;
    const ty = Number(today.slice(0, 4));

    let o;
    if (a.type === "once") {
      o = occurrenceInYear(a, a.year == null ? ty : a.year);
      if (!o) return { passed: true, date: null, days: null, meta };
      const ds = ymdStr(o.y, o.m, o.d);
      const days = diffDays(today, ds);
      return { passed: days < 0, date: ds, days: days < 0 ? days : days, meta, ly: o.ly };
    }

    let ds;
    if (a.lunar) {
      /* 农历腊月（12 月）的公历日落入次年 1-2 月：公历年初（1-2 月）时，真正临近的一次
       * 可能属于上一农历年 ty-1（如农历 2025 腊月廿九 = 公历 2026-02-16）。
       * 若只按公历年 ty 换算，会把它当成农历 2026 腊月（公历 2027-02）而跳过眼前这次，
       * 倒计时多算近一年、周岁/周年也错一年。取 ty-1/ty/ty+1 三个农历年候选，选 >= today 的最早一次。 */
      let best = null;
      for (const ly of [ty - 1, ty, ty + 1]) {
        const cand = occurrenceInYear(a, ly);
        if (!cand) continue;
        const cds = ymdStr(cand.y, cand.m, cand.d);
        if (cds >= today && (!best || cds < best.date)) best = { cand, date: cds };
      }
      if (best) { o = best.cand; ds = best.date; }
      else { o = occurrenceInYear(a, ty); ds = ymdStr(o.y, o.m, o.d); }
    } else {
      o = occurrenceInYear(a, ty);
      ds = ymdStr(o.y, o.m, o.d);
      if (ds < today) { o = occurrenceInYear(a, ty + 1); ds = ymdStr(o.y, o.m, o.d); }
    }
    const days = diffDays(today, ds);

    let age = null, ordinal = null;
    if (a.year != null) {
      if (a.type === "birthday") age = o.ly - a.year;        // 到本次生日满 N 周岁
      if (a.type === "anniversary") ordinal = o.ly - a.year; // 满 N 周年
    }
    return { passed: false, date: ds, days, meta, ly: o.ly, age, ordinal };
  }

  /* 农历月日中文，如「闰六月十五」「腊月廿九」；公历返回「M月D日」 */
  function dateLabel(a) {
    if (a.lunar) return L.chinaMonth(a.month, !!a.leap) + L.chinaDay(a.day);
    return a.month + "月" + a.day + "日";
  }

  /* 给一条记录附上本次发生 / 倒计时等展示字段 */
  function decorate(a, today) {
    const nx = nextOccurrence(a, today);
    return Object.assign({}, a, {
      meta: nx.meta,
      occDate: nx.date,
      days: nx.days,
      passed: !!nx.passed,
      isToday: nx.days === 0,
      age: nx.age == null ? null : nx.age,
      ordinal: nx.ordinal == null ? null : nx.ordinal,
      dateLabel: dateLabel(a)
    });
  }

  /* 落在提前提醒窗口内（0..lead 天），按天数升序；once 已过排除 */
  function upcoming(list, today, lead) {
    const n = lead == null ? DEFAULT_LEAD : lead;
    return (list || [])
      .map((a) => decorate(a, today))
      .filter((d) => !d.passed && d.days >= 0 && d.days <= n)
      .sort((x, y) => x.days - y.days);
  }

  /* 全部记录排序：未发生按天数升序，已过期的 once 沉底 */
  function sortedAll(list, today) {
    return (list || [])
      .map((a) => decorate(a, today))
      .sort((x, y) => {
        if (x.passed && y.passed) return (x.occDate || "") < (y.occDate || "") ? 1 : -1;
        if (x.passed) return 1;
        if (y.passed) return -1;
        return x.days - y.days;
      });
  }

  function nextOne(list, today) {
    const all = sortedAll(list, today).filter((d) => !d.passed);
    return all.length ? all[0] : null;
  }

  /* ---- 增删与校验（纯函数，落库在 mixin） ---- */
  function validate(input, today) {
    const errors = [];
    const name = (input.name || "").trim();
    if (!name) errors.push("名称不能为空");
    const type = TYPES.includes(input.type) ? input.type : null;
    if (!type) errors.push("类型无效");
    const lunar = !!input.lunar;
    const month = Number(input.month);
    const day = Number(input.day);
    let year = input.year === "" || input.year == null ? null : Number(input.year);
    const leap = !!input.leap;
    if (!(month >= 1 && month <= 12)) errors.push("月份需在 1-12");
    if (!(day >= 1 && day <= 31)) errors.push("日期需在 1-31");
    if (year != null && isNaN(year)) errors.push("年份无效");

    if (type === "once" && year == null) errors.push("一次性日子需要填写年份");

    if (type && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      if (!lunar) {
        if (month === 2) {
          // 2/29 一律放行：非闰年运行时 occurrenceInYear 自动落到 2/28
          if (day > 29) errors.push("2 月没有" + day + "日");
        } else {
          const dim = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
          if (day > dim) errors.push(month + "月没有" + day + "日");
        }
      } else if (L) {
        if (day > 30) errors.push("农历一个月最多三十天");
        else {
          const cy = year || Number(today.slice(0, 4));
          if (leap) {
            if (year == null) errors.push("闰月生日需要填写出生/起始年（闰月不是每年都有）");
            else if (L.leapMonth(cy) !== month) errors.push(cy + "年没有闰" + L.chinaMonth(month, false));
            else if (day > L.leapDays(cy)) errors.push("闰" + L.chinaMonth(month, false) + "只有" + L.leapDays(cy) + "天");
          } else if (year != null && day > L.monthDays(cy, month)) {
            errors.push(L.chinaMonth(month, false) + "只有" + L.monthDays(cy, month) + "天");
          }
        }
      }
    }
    return { ok: errors.length === 0, errors };
  }

  function makeItem(input, today) {
    const v = validate(input, today);
    if (!v.ok) return { ok: false, errors: v.errors, msg: v.errors[0] };
    return {
      ok: true,
      item: {
        id: uid(),
        name: input.name.trim(),
        type: input.type,
        lunar: !!input.lunar,
        year: input.year === "" || input.year == null ? null : Number(input.year),
        month: Number(input.month),
        day: Number(input.day),
        leap: !!input.leap,
        note: (input.note || "").trim()
      }
    };
  }

  function withoutItem(list, id) { return (list || []).filter((a) => a.id !== id); }

  const Anni = {
    DEFAULT_LEAD, TYPE_META, TYPES,
    diffDays, occurrenceInYear, anchorSolar, nextOccurrence, dateLabel,
    decorate, upcoming, sortedAll, nextOne, validate, makeItem, withoutItem, ymdStr
  };

  global.Anni = Anni;
  if (typeof module !== "undefined" && module.exports) module.exports = Anni;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.anniversary", ["domain.lunar"], Anni);
})(typeof window !== "undefined" ? window : global);
