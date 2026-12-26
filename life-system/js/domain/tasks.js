(function (global) {
  "use strict";
  /* 规则数字统一来自 rules-config（浏览器里先加载；node 测试/工具里 require 兜底补上） */
  function rules() {
    if (global.RULES) return global.RULES;
    if (typeof require === "function") {
      try { require("../core/rules-config.js"); } catch (e) { /* ignore */ }
    }
    return global.RULES || {};
  }
  /* 农历模块懒加载（浏览器 index.html 先加载 lunar.js；node 测试 / MCP 经 require 兜底） */
  function lunar() {
    if (global.Lunar) return global.Lunar;
    if (typeof require === "function") {
      try { require("./lunar.js"); } catch (e) { /* ignore */ }
    }
    return global.Lunar || null;
  }
  /* 共享排程引擎（浏览器 index.html 先加载 schedule-engine.js；node 经 require 兜底） */
  function scheduleEngine() {
    if (global.ScheduleEngine) return global.ScheduleEngine;
    if (typeof require === "function") {
      try { require("./schedule-engine.js"); } catch (e) { /* ignore */ }
    }
    return global.ScheduleEngine || null;
  }
  const TASK_SCHED_DEFAULTS = {
    schedules: ["none", "daily", "everyN", "weekly", "weeklyOn", "monthly", "weeklyDays", "monthlyWeekday", "yearly", "lunarYearly"],
    limits: {
      everyN: { min: 2, max: 365, def: 2 },
      weekly: { min: 1, max: 7, def: 1 },
      weeklyOn: { min: 1, max: 7, def: 3 },
      monthly: { min: 1, max: 12, def: 1 },
      weeklyDays: { min: 1, max: 7, def: 1 },
      monthlyWeekday: { min: 1, max: 5, def: 1 },
      yearly: { min: 1, max: 1, def: 1 },
      lunarYearly: { min: 1, max: 1, def: 1 }
    }
  };

  /* ---------- 日期小工具：收敛到共享 schedule-engine（UTC 纯函数） ----------
   * 任务侧历史约定：weekdayOf 周一=1…周日=7；shiftDateDays/weekStartMon 非法输入返回 ""。
   * 本地函数名保留（内部大量调用 + api 导出），全部转发到共享实现，行为不变。 */
  function pad2(n) { return String(n).padStart(2, "0"); }
  function isValidDate(s) { return scheduleEngine().isValidYmd(s); }
  function parseYmd(s) { return scheduleEngine().parseYmd(s); }
  function daysInMonth(y, m) { return scheduleEngine().daysInMonth(y, m); }
  function isLeapYear(y) { return scheduleEngine().isLeapYear(y); }
  function daysBetween(a, b) { return scheduleEngine().daysBetween(a, b); }
  function shiftDateDays(ymd, n) { return scheduleEngine().shiftDateDays(ymd, n); }
  /* 周一为一周第一天（与习惯排程的「每周 N 次」口径一致） */
  function weekStartMon(ymd) { return scheduleEngine().weekStartOf(ymd); }
  const WEEKDAY_NAMES = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  /* 星期几：1=周一 … 7=周日 */
  function weekdayOf(ymd) { return scheduleEngine().weekdayMon1(ymd); }
  function weekdayName(n) { return scheduleEngine().weekdayName(n); }
  function isDoneVal(v) { return v === true || v === "done"; }
  /* 例外值：skip（跳过本次）/ moved:YYYY-MM-DD（改期到指定日） */
  function isSkipVal(v) { return v === "skip"; }
  function moveTargetOf(v) {
    if (typeof v !== "string" || v.indexOf("moved:") !== 0) return "";
    const target = v.slice("moved:".length);
    return isValidDate(target) ? target : "";
  }
  function isExceptionVal(v) { return isSkipVal(v) || !!moveTargetOf(v); }
  /* 结束重复 endDate：仅周期任务、合法 YYYY-MM-DD 生效；空串/缺失/单次一律按永不结束 */
  function endDateOf(t) {
    if (!t || !isRecurring(t)) return "";
    return isValidDate(t.endDate) ? t.endDate : "";
  }
  /* 固定日排程：everyN / weeklyOn / monthly / weeklyDays / monthlyWeekday / yearly / lunarYearly
   * （daily / weekly 滚动型不做错过留痕；新类型同样只在排程日 due、可跳过改期） */
  function isFixedDaySchedule(t) {
    const ty = taskSchedule(t).type;
    return ty === "everyN" || ty === "weeklyOn" || ty === "monthly" ||
      ty === "weeklyDays" || ty === "monthlyWeekday" || ty === "yearly" || ty === "lunarYearly";
  }
  /* endDate 当天仍算有效，次日才 ended */
  function isRecurringEnded(t, today) {
    const end = endDateOf(t);
    return !!isRecurring(t) && end !== "" && isValidDate(today) && end < today;
  }
  function endDateLabel(t, today) {
    const end = endDateOf(t);
    if (end === "") return "";
    if (isValidDate(today) && today > end) return "已于 " + end + " 结束";
    return "至 " + end;
  }

  function migrateActions(actions, existing, defaultListId) {
    const byId = new Map((existing || []).map(t => [t.id, t]));
    (Array.isArray(actions) ? actions : []).forEach(a => {
      if (!a || !a.id || byId.has(a.id)) return;
      byId.set(a.id, { id: a.id, title: a.title || "", listId: defaultListId,
        status: ({ inbox: "inbox", next: "todo", done: "done", archived: "archived" })[a.status] || "todo",
        dueDate: a.dueDate || "", priority: "none", note: a.note || "", source: a.source || "manual",
        sourceId: a.sourceId || "", createdAt: a.createdAt || "", completedAt: a.completedAt || "", sortOrder: Number(a.sortOrder) || 0 });
    });
    return Array.from(byId.values());
  }
  function weekStart(ymd) {
    const d = new Date(String(ymd) + "T00:00:00"); d.setDate(d.getDate() - d.getDay());
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
  }
  function inWeekRange(date, anchor, weeks) {
    const start = new Date(weekStart(anchor) + "T00:00:00"), d = new Date(String(date) + "T00:00:00");
    return d >= start && d < new Date(start.getTime() + Number(weeks) * 7 * 86400000);
  }
  /* 未完成且「今天该推进」的状态：待办 + 进行中（等待类状态不参与） */
  function isOpenStatus(status) { return status === "todo" || status === "doing"; }

  /* ============ 任务周期排程（每天 / 每 N 天 / 每周 N 次 / 每周几 / 每月） ============
   * tasks.schedType：none（默认，单次任务，旧数据缺字段一律按单次）/ daily / everyN / weekly / weeklyOn / monthly
   * tasks.schedN：everyN = 间隔天数；weekly = 每周次数；weeklyOn = 星期几（1=周一…7=周日）；monthly = 每隔几个月
   * tasks.dueDate：单次任务 = 截止日；周期任务 = 排程锚点（首次/固定日期，如每月 19 日）
   * tasks.active：周期任务生命周期（true 启用 / false 停用）；单次任务不看这个字段
   * taskLogs[taskId][YYYY-MM-DD] = true：周期任务某天完成记一笔（与 habitLogs 同形）
   */
  /* weeklyDays 的 extra：逗号串 / 数组 → 去重升序 "1,3,5"；无合法星期 → 默认 "1,3,5"（读入口容错） */
  function normalizeWeeklyDaysExtra(raw) {
    const arr = Array.isArray(raw) ? raw : (typeof raw === "string" ? raw.split(",") : []);
    const nums = [];
    for (const token of arr) {
      const s = String(token == null ? "" : token).trim();
      if (!/^[1-7]$/.test(s)) continue;
      const n = Number(s);
      if (nums.indexOf(n) < 0) nums.push(n);
    }
    if (!nums.length) return "1,3,5";
    nums.sort((a, b) => a - b);
    return nums.join(",");
  }
  /* monthlyWeekday 的 extra：单个星期 1..7；非法 / 空 → 默认 "3"（周三） */
  function normalizeWeekdayExtra(raw, def) {
    const n = Number(raw);
    return Number.isInteger(n) && n >= 1 && n <= 7 ? String(n) : def;
  }
  /* lunarYearly 的 extra：规范 "M-D"（无前导零，M 1..12、D 1..30）；非法 / 空时从锚点农历推导，再不行 "1-1" */
  function normalizeLunarExtra(raw, t) {
    if (typeof raw === "string") {
      const m = /^(\d{1,2})-(\d{1,2})$/.exec(raw.trim());
      if (m) {
        const mo = +m[1], da = +m[2];
        if (mo >= 1 && mo <= 12 && da >= 1 && da <= 30) return mo + "-" + da;
      }
    }
    const anchor = anchorOf(t, "");
    const L = lunar();
    if (anchor && L && typeof L.solar2lunar === "function") {
      const lu = L.solar2lunar(anchor);
      if (lu) return lu.month + "-" + lu.day;
    }
    return "1-1";
  }
  function taskSchedule(t) {
    const R = rules() || {};
    const types = Array.isArray(R.TASK_SCHEDULES) && R.TASK_SCHEDULES.length ? R.TASK_SCHEDULES : TASK_SCHED_DEFAULTS.schedules;
    const raw = t && t.schedType;
    const type = types.indexOf(raw) >= 0 ? raw : "none";
    if (type === "none") return { type: "none", n: 0, extra: "" };
    if (type === "daily") return { type: "daily", n: 1, extra: "" };
    const lims = (R.TASK_SCHEDULE_LIMITS && typeof R.TASK_SCHEDULE_LIMITS === "object") ? R.TASK_SCHEDULE_LIMITS : TASK_SCHED_DEFAULTS.limits;
    /* 公共滚动型 everyN / weekly：归一与 clamp 走共享层（任务口径 everyN min2、weekly 1..7） */
    if (type === "everyN" || type === "weekly") {
      const base = scheduleEngine().normalizeBaseSchedule(type, t && t.schedN, lims, "none");
      return { type: base.type, n: base.n, extra: "" };
    }
    /* 任务特有固定日 / 年度类型：保留本文件 extra 归一与各自 clamp */
    const lim = lims[type] || TASK_SCHED_DEFAULTS.limits[type] || { min: 1, max: 1, def: 1 };
    let n = Number(t && t.schedN);
    if (!Number.isFinite(n)) n = lim.def;
    n = Math.max(lim.min, Math.min(lim.max, Math.round(n)));
    let extra = "";
    if (type === "weeklyDays") extra = normalizeWeeklyDaysExtra(t && t.schedExtra);
    else if (type === "monthlyWeekday") extra = normalizeWeekdayExtra(t && t.schedExtra, "3");
    else if (type === "yearly") extra = "";
    else if (type === "lunarYearly") extra = normalizeLunarExtra(t && t.schedExtra, t);
    return { type: type, n: n, extra: extra };
  }
  function isRecurring(t) { return taskSchedule(t).type !== "none"; }

  /* ============ 写入口 / 导入共用的任务字段校验（UI 表单 · store.validateDump · MCP 三层唯一来源） ============
   * 规则数字只来自 rules-config 的 TASK_SCHEDULE_LIMITS（缺省回退本文件 TASK_SCHED_DEFAULTS）。
   * scheduleParamBlock：单个排程参数（type + n）的写入门禁，null = 放行。
   *   - type 必须在 TASK_SCHEDULES 内，否则 invalid_type；
   *   - none / daily 的 n 不参与（忽略，允许缺省），直接放行；
   *   - n 缺省（undefined / null）放行，由调用方取该类型 def；
   *   - 显式给值必须是整数（拒绝小数 / 布尔 / 空串 / 非数字字符串），否则 not_integer；
   *   - 整数但越界 → out_of_range。
   * 注意：这是「写入口严格校验」；旧脏数据读取仍走 taskSchedule 静默 clamp 容错，不在此拦。 */
  function scheduleLimit(type) {
    const R = rules() || {};
    const lims = (R.TASK_SCHEDULE_LIMITS && typeof R.TASK_SCHEDULE_LIMITS === "object") ? R.TASK_SCHEDULE_LIMITS : TASK_SCHED_DEFAULTS.limits;
    return lims[type] || null;
  }
  function scheduleDefaultN(type) {
    if (type === "daily") return 1;
    const lim = scheduleLimit(type);
    return lim ? lim.def : 1;
  }
  /* 写入口：schedExtra 校验（UI 表单 · store.validateDump · MCP 三层共用）。
   * 返回 null = 放行；否则 { field:"schedExtra", code, message }。
   * weeklyDays：逗号分隔 1-7（至少 1 个，重复允许归一）；monthlyWeekday：单个 1-7；
   * lunarYearly：M-D（M 1..12、D 1..30）；其余类型必须为空（传非空报 extra_not_allowed）。 */
  function scheduleExtraBlock(type, extra) {
    const R = rules() || {};
    const types = Array.isArray(R.TASK_SCHEDULES) && R.TASK_SCHEDULES.length ? R.TASK_SCHEDULES : TASK_SCHED_DEFAULTS.schedules;
    if (types.indexOf(type) < 0) return null; // type 合法性归 scheduleParamBlock
    const has = extra !== undefined && extra !== null && String(extra).trim() !== "";
    if (type === "weeklyDays") {
      if (!has) return { field: "schedExtra", code: "extra_required", message: "schedExtra 非法：每周多选至少选择 1 天（1-7 逗号分隔，如 1,3,5）" };
      let arr;
      if (Array.isArray(extra)) arr = extra;
      else if (typeof extra === "string") arr = extra.split(",");
      else return { field: "schedExtra", code: "extra_invalid", message: "schedExtra 非法：每周多选应为逗号分隔的 1-7 数字（如 1,3,5）" };
      const nums = [];
      for (const tok of arr) {
        const s = String(tok == null ? "" : tok).trim();
        if (!/^[1-7]$/.test(s)) return { field: "schedExtra", code: "extra_invalid", message: "schedExtra 非法：每周多选只允许 1-7 数字、逗号分隔（如 1,3,5）" };
        const n = Number(s);
        if (nums.indexOf(n) < 0) nums.push(n);
      }
      if (!nums.length) return { field: "schedExtra", code: "extra_required", message: "schedExtra 非法：每周多选至少选择 1 天" };
      return null;
    }
    if (type === "monthlyWeekday") {
      if (!has) return { field: "schedExtra", code: "extra_required", message: "schedExtra 非法：每月第 N 个周几需要指定星期（1-7）" };
      if (!/^[1-7]$/.test(String(extra).trim())) {
        return { field: "schedExtra", code: "extra_invalid", message: "schedExtra 非法：星期必须是 1-7（1=周一 … 7=周日）" };
      }
      return null;
    }
    if (type === "lunarYearly") {
      if (!has) return { field: "schedExtra", code: "extra_required", message: "schedExtra 非法：每年农历需要指定农历月-日（如 8-15）" };
      const m = /^(\d{1,2})-(\d{1,2})$/.exec(String(extra).trim());
      if (!m) return { field: "schedExtra", code: "extra_invalid", message: "schedExtra 非法：农历日期格式应为 M-D（如 8-15）" };
      const mo = +m[1], da = +m[2];
      if (mo < 1 || mo > 12 || da < 1 || da > 30) {
        return { field: "schedExtra", code: "extra_out_of_range", message: "schedExtra 非法：农历月 1-12、日 1-30" };
      }
      return null;
    }
    /* yearly / none / daily / everyN / weekly / weeklyOn / monthly：不允许 extra */
    if (has) return { field: "schedExtra", code: "extra_not_allowed", message: "schedExtra 非法：该排程类型不支持额外参数" };
    return null;
  }
  /* 新建 / 换类型时的默认 extra（UI 表单与 MCP 共用）：
   * weeklyDays "1,3,5"；monthlyWeekday "3"；yearly ""；lunarYearly 从 anchorYmd（缺省今天）农历推导，再不行 "1-1"；其余 ""。 */
  function scheduleDefaultExtra(type, anchorYmd) {
    if (type === "weeklyDays") return "1,3,5";
    if (type === "monthlyWeekday") return "3";
    if (type === "lunarYearly") {
      const L = lunar();
      const ymd = isValidDate(anchorYmd) ? anchorYmd : summaryToday();
      if (L && typeof L.solar2lunar === "function") {
        const lu = L.solar2lunar(ymd);
        if (lu) return lu.month + "-" + lu.day;
      }
      return "1-1";
    }
    return "";
  }
  function scheduleParamBlock(type, n) {
    const R = rules() || {};
    const types = Array.isArray(R.TASK_SCHEDULES) && R.TASK_SCHEDULES.length ? R.TASK_SCHEDULES : TASK_SCHED_DEFAULTS.schedules;
    if (types.indexOf(type) < 0) {
      return { field: "schedType", code: "invalid_type", message: "排程类型非法（应为 none/daily/everyN/weekly/weeklyOn/monthly/weeklyDays/monthlyWeekday/yearly/lunarYearly 之一）" };
    }
    /* weeklyDays / yearly / lunarYearly 的 n 不参与（恒 1，忽略任意 / 缺省值），与 none/daily 同 */
    if (type === "none" || type === "daily" || type === "weeklyDays" || type === "yearly" || type === "lunarYearly") return null;
    if (n === undefined || n === null) return null;
    let num;
    if (typeof n === "number") {
      num = n;
    } else if (typeof n === "string" && n.trim() !== "" && /^[+-]?\d+$/.test(n.trim())) {
      num = Number(n.trim());
    } else {
      return { field: "schedN", code: "not_integer", message: "排程参数必须是整数" };
    }
    if (!Number.isFinite(num) || !Number.isInteger(num)) {
      return { field: "schedN", code: "not_integer", message: "排程参数必须是整数" };
    }
    const lim = scheduleLimit(type) || TASK_SCHED_DEFAULTS.limits[type] || { min: 1, max: 1, def: 1 };
    if (num < lim.min || num > lim.max) {
      return { field: "schedN", code: "out_of_range", message: "排程参数超出范围（" + type + " 允许 " + lim.min + "–" + lim.max + "）" };
    }
    return null;
  }
  /* ---------- 任务子项清单（checklist）----------
   * 大任务拆步骤用的轻量勾选项：挂在任务上的 [{id, text}]，不是独立任务（不单独进今日/日历/统计/积分）。
   * 存储：tasks.checklist 一个 TEXT 列，空串 = 没有子任务；JSON 形如
   *   {"items":[{"id":"c1","text":".."}],"done":{"once":["c1"]}}            // 单次任务（scope = "once"）
   *   {"items":[{"id":"c1","text":".."}],"done":{"2026-12-25":["c1"]}}      // 周期任务（按天记，每次出现重新勾）
   * 读写宽容（坏 JSON 当空清单）；写入字段校验走 checklistFieldError。 */
  const TASK_CHECKLIST_DEFAULTS = { MAX_ITEMS: 30, MAX_TEXT: 120 };
  function checklistLimits() {
    const R = rules() || {};
    const l = R.TASK_CHECKLIST || {};
    return {
      MAX_ITEMS: (typeof l.MAX_ITEMS === "number" && l.MAX_ITEMS > 0) ? l.MAX_ITEMS : TASK_CHECKLIST_DEFAULTS.MAX_ITEMS,
      MAX_TEXT: (typeof l.MAX_TEXT === "number" && l.MAX_TEXT > 0) ? l.MAX_TEXT : TASK_CHECKLIST_DEFAULTS.MAX_TEXT
    };
  }
  /* 勾选状态的作用域：单次任务固定 "once"；周期任务按当天日期；日期非法返回 ""（不匹配任何勾选） */
  function checklistScope(t, today) {
    if (isRecurring(t)) return isValidDate(today) ? today : "";
    return "once";
  }
  /* 宽容规整成 { items:[{id,text}], done:{scope:[id]} }：坏数据丢掉，不抛错 */
  function normalizeChecklist(raw) {
    const out = { items: [], done: {} };
    let obj = raw;
    if (typeof raw === "string") {
      const s = raw.trim();
      if (!s) return out;
      try { obj = JSON.parse(s); } catch (e) { return out; }
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
    const seen = {};
    if (Array.isArray(obj.items)) {
      obj.items.forEach((it) => {
        if (!it || typeof it !== "object" || Array.isArray(it)) return;
        const id = typeof it.id === "string" ? it.id.trim() : "";
        const text = typeof it.text === "string" ? it.text.trim() : "";
        if (!id || !text || seen[id]) return;
        seen[id] = true;
        out.items.push({ id: id, text: text });
      });
    }
    if (obj.done && typeof obj.done === "object" && !Array.isArray(obj.done)) {
      Object.keys(obj.done).forEach((key) => {
        const arr = obj.done[key];
        if (!Array.isArray(arr)) return;
        const ids = [];
        arr.forEach((id) => { if (typeof id === "string" && seen[id] && ids.indexOf(id) < 0) ids.push(id); });
        if (ids.length) out.done[key] = ids;
      });
    }
    return out;
  }
  /* 规整对象 → 存库字符串（没有子项时统一存空串） */
  function checklistRaw(model) {
    const m = normalizeChecklist(model);
    if (!m.items.length) return "";
    const done = {};
    Object.keys(m.done).forEach((k) => { if (m.done[k] && m.done[k].length) done[k] = m.done[k]; });
    return JSON.stringify({ items: m.items, done: done });
  }
  /* 展示用：按当前作用域算出每项是否已勾 + 进度 */
  function checklistItems(t, today) {
    const m = normalizeChecklist(t && t.checklist);
    const scope = checklistScope(t, today);
    const doneIds = (scope && m.done[scope]) || [];
    return m.items.map((it) => ({ id: it.id, text: it.text, done: doneIds.indexOf(it.id) >= 0 }));
  }
  function checklistSummary(t, today) {
    const items = checklistItems(t, today);
    const done = items.filter((it) => it.done).length;
    return { total: items.length, done: done, allDone: items.length > 0 && done === items.length };
  }
  /* 追加一条子项（id 由调用方生成；返回 { ok, raw, error }） */
  function checklistAdd(t, text, id) {
    const lim = checklistLimits();
    const s = String(text === undefined || text === null ? "" : text).trim();
    if (!s) return { ok: false, error: "子任务内容不能为空" };
    if (s.length > lim.MAX_TEXT) return { ok: false, error: "子任务太长（最多 " + lim.MAX_TEXT + " 字）" };
    const m = normalizeChecklist(t && t.checklist);
    if (m.items.length >= lim.MAX_ITEMS) return { ok: false, error: "子任务最多 " + lim.MAX_ITEMS + " 条" };
    const cid = String(id || "").trim();
    if (!cid || m.items.some((it) => it.id === cid)) return { ok: false, error: "子任务 id 不合法" };
    m.items.push({ id: cid, text: s });
    return { ok: true, raw: checklistRaw(m) };
  }
  /* 勾 / 取消勾一条：只动当前作用域（周期任务 = 今天），顺手清掉别的日期残留，避免 JSON 越滚越大 */
  function checklistToggle(t, id, today) {
    const m = normalizeChecklist(t && t.checklist);
    if (!m.items.some((it) => it.id === id)) return { ok: false, error: "子任务不存在" };
    const scope = checklistScope(t, today);
    if (!scope) return { ok: false, error: "日期不合法" };
    const cur = m.done[scope] ? m.done[scope].slice() : [];
    const at = cur.indexOf(id);
    const checked = at < 0;
    if (checked) cur.push(id); else cur.splice(at, 1);
    const done = {};
    if (cur.length) done[scope] = cur;
    const allDone = m.items.length > 0 && cur.length === m.items.length;
    return { ok: true, raw: checklistRaw({ items: m.items, done: done }), checked: checked, allDone: allDone };
  }
  /* 改一条子项的文字 */
  function checklistRename(t, id, text) {
    const lim = checklistLimits();
    const s = String(text === undefined || text === null ? "" : text).trim();
    if (!s) return { ok: false, error: "子任务内容不能为空" };
    if (s.length > lim.MAX_TEXT) return { ok: false, error: "子任务太长（最多 " + lim.MAX_TEXT + " 字）" };
    const m = normalizeChecklist(t && t.checklist);
    const item = m.items.find((it) => it.id === id);
    if (!item) return { ok: false, error: "子任务不存在" };
    item.text = s;
    return { ok: true, raw: checklistRaw(m) };
  }
  /* 删一条子项（各作用域的勾选也一起清掉） */
  function checklistRemove(t, id) {
    const m = normalizeChecklist(t && t.checklist);
    if (!m.items.some((it) => it.id === id)) return { ok: false, error: "子任务不存在" };
    const items = m.items.filter((it) => it.id !== id);
    const done = {};
    Object.keys(m.done).forEach((k) => {
      const rest = m.done[k].filter((x) => x !== id);
      if (rest.length) done[k] = rest;
    });
    return { ok: true, raw: checklistRaw({ items: items, done: done }) };
  }
  /* 整组替换（MCP life_update_task 用）：输入元素 = 字符串（新子项）或 {id?, text, done?}。
   * - 带已存在的 id：保留 id（勾选状态跟着走），text 必填并按传入更新；done 没传就沿用当前作用域的勾选
   * - 没 id / id 不存在：算新子项，分配新 id（优先用传入的 id，重复或空则 makeId()），done 默认 false
   * - 旧子项没出现在输入里 = 删除
   * 返回 { ok, raw, items:[{id,text,done}], allDone, wasAllDone, error }；items 带合并后的 done。 */
  function checklistReplace(t, input, today, makeId) {
    const lim = checklistLimits();
    if (!Array.isArray(input)) return { ok: false, error: "checklist 必须是数组" };
    if (input.length > lim.MAX_ITEMS) return { ok: false, error: "子任务最多 " + lim.MAX_ITEMS + " 条" };
    const scope = checklistScope(t, today);
    if (!scope) return { ok: false, error: "日期不合法" };
    const old = normalizeChecklist(t && t.checklist);
    const oldDone = old.done[scope] || [];
    const wasAllDone = old.items.length > 0 && oldDone.length >= old.items.length;
    let seq = 0;
    const gen = typeof makeId === "function" ? makeId : () => ("c" + (++seq));
    const used = {};
    const items = [];
    const doneIds = [];
    for (let i = 0; i < input.length; i++) {
      const entry = input[i];
      let id = "";
      let text = "";
      let hasDone = false;
      let doneVal = false;
      if (typeof entry === "string") {
        text = entry;
      } else if (entry && typeof entry === "object" && !Array.isArray(entry)) {
        if (entry.id !== undefined && entry.id !== null) id = String(entry.id).trim();
        text = entry.text === undefined || entry.text === null ? "" : String(entry.text);
        if (entry.done !== undefined) { hasDone = true; doneVal = !!entry.done; }
      } else {
        return { ok: false, error: "checklist 第 " + (i + 1) + " 项格式不对" };
      }
      text = text.trim();
      if (!text) return { ok: false, error: "checklist 第 " + (i + 1) + " 项缺少文字 text" };
      if (text.length > lim.MAX_TEXT) return { ok: false, error: "子任务太长（最多 " + lim.MAX_TEXT + " 字）：" + text.slice(0, 20) + "…" };
      const oldItem = id ? old.items.find((it) => it.id === id) : null;
      if (oldItem) {
        if (used[id]) return { ok: false, error: "checklist 里有重复 id：" + id };
        used[id] = true;
        items.push({ id: id, text: text });
        const doneNow = hasDone ? doneVal : oldDone.indexOf(id) >= 0;
        if (doneNow) doneIds.push(id);
      } else {
        let nid = id && !used[id] ? id : "";
        let guard = 0;
        while (!nid || used[nid]) {
          nid = String(gen() || "").trim();
          if (!nid || used[nid]) nid = "c" + Date.now().toString(36) + (++guard);
          if (guard > 50) break;
        }
        used[nid] = true;
        items.push({ id: nid, text: text });
        if (hasDone && doneVal) doneIds.push(nid);
      }
    }
    const done = {};
    if (doneIds.length) done[scope] = doneIds;
    const allDone = items.length > 0 && doneIds.length === items.length;
    return {
      ok: true,
      raw: checklistRaw({ items: items, done: done }),
      items: items.map((it) => ({ id: it.id, text: it.text, done: doneIds.indexOf(it.id) >= 0 })),
      allDone: allDone,
      wasAllDone: wasAllDone
    };
  }
  /* 字段校验：返回 "" = 合法，否则中文错误说明；空串 / 缺省合法（旧数据兼容） */
  function checklistFieldError(raw) {
    const lim = checklistLimits();
    let obj = raw;
    if (typeof raw === "string") {
      const s = raw.trim();
      if (!s) return "";
      try { obj = JSON.parse(s); } catch (e) { return "不是合法 JSON"; }
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "应为 {items, done} 对象";
    if (obj.items !== undefined && !Array.isArray(obj.items)) return "items 必须是数组";
    const list = Array.isArray(obj.items) ? obj.items : [];
    if (list.length > lim.MAX_ITEMS) return "子任务最多 " + lim.MAX_ITEMS + " 条";
    const known = {};
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it || typeof it !== "object" || Array.isArray(it)) return "items[" + i + "] 不是对象";
      if (typeof it.id !== "string" || !it.id.trim()) return "items[" + i + "] 缺少 id";
      if (typeof it.text !== "string" || !it.text.trim()) return "items[" + i + "] 缺少文字 text";
      if (it.text.trim().length > lim.MAX_TEXT) return "items[" + i + "] 文字太长（最多 " + lim.MAX_TEXT + " 字）";
      if (known[it.id]) return "items 里有重复 id：" + it.id;
      known[it.id] = true;
    }
    if (obj.done !== undefined) {
      if (!obj.done || typeof obj.done !== "object" || Array.isArray(obj.done)) return "done 必须是对象";
      const keys = Object.keys(obj.done);
      for (let k = 0; k < keys.length; k++) {
        const arr = obj.done[keys[k]];
        if (!Array.isArray(arr)) return "done." + keys[k] + " 必须是数组";
        for (let j = 0; j < arr.length; j++) {
          if (typeof arr[j] !== "string" || !known[arr[j]]) return "done." + keys[k] + " 里有不存在的子任务 id：" + String(arr[j]);
        }
      }
    }
    return "";
  }

  /* ---------- 习惯子任务清单（habit checklist，方案 B）----------
   * 与任务 checklist 同形：habit.checklist 存一个 TEXT，JSON 为 {items:[{id,text}], done:{日期:[id]}}。
   * 轻量勾选项，不是独立任务：不进今日 / 日历 / 统计 / 积分，勾选也不自动打卡习惯（由用户自己点习惯打卡）。
   * 作用域固定「按天」：习惯每天都要做，勾选状态按当天日期记，跨天自动复位。
   * 实现上把 habit 适配成 schedType=daily 的周期任务，直接复用上面的 checklist* 纯函数
   * （add/rename/remove 走 normalize→raw，会保留其它日期桶；toggle 只动当天并清掉其它日期残留，与周期任务一致）。 */
  function habitChecklistModel(h) {
    return { schedType: "daily", checklist: h && h.checklist };
  }
  function habitChecklistItems(h, today) {
    return checklistItems(habitChecklistModel(h), today);
  }
  function habitChecklistSummary(h, today) {
    return checklistSummary(habitChecklistModel(h), today);
  }
  /* today 仅为与 toggle 的调用签名对齐而保留：新增子项不涉及勾选作用域 */
  function habitChecklistAdd(h, text, id, today) {
    return checklistAdd(habitChecklistModel(h), text, id);
  }
  function habitChecklistToggle(h, id, today) {
    return checklistToggle(habitChecklistModel(h), id, today);
  }
  function habitChecklistRename(h, id, text) {
    return checklistRename(habitChecklistModel(h), id, text);
  }
  function habitChecklistRemove(h, id) {
    return checklistRemove(habitChecklistModel(h), id);
  }

  /* 整条任务对象的字段校验（store.validateDump 导入与 MCP 最终对象兜底共用）。
   * 返回 [{ field, code, message }]，空数组 = 合法；纯函数、不改入参、不依赖 today。
   * 覆盖：status（单次 inbox/todo/doing/done/archived；周期仅 todo/archived）、schedType 枚举、
   * schedN 类型 + 按类型整数范围、active 布尔、dueDate 合法、endDate（仅周期 / 合法 / 不早于锚点）。
   * 缺省字段按旧数据兼容（无 schedType/schedN 视为单次 / 缺省 N，不报错）；显式非法值必报错。 */
  function taskFieldErrors(t, opts) {
    const errors = [];
    if (!t || typeof t !== "object") return errors;
    const R = rules() || {};
    const types = Array.isArray(R.TASK_SCHEDULES) && R.TASK_SCHEDULES.length ? R.TASK_SCHEDULES : TASK_SCHED_DEFAULTS.schedules;
    const push = (field, code, message) => errors.push({ field: field, code: code, message: message });

    /* schedType 枚举（缺省按单次，不报错） */
    const rawType = t.schedType;
    const typeMissing = rawType === undefined || rawType === null;
    const typeKnown = typeMissing || types.indexOf(rawType) >= 0;
    if (!typeMissing && types.indexOf(rawType) < 0) push("schedType", "invalid_type", "schedType 非法");
    const isRec = typeKnown && !typeMissing && rawType !== "none";

    /* status：单次五态；周期仅 todo/archived（缺省按 todo） */
    const status = (t.status === undefined || t.status === null) ? "todo" : t.status;
    const ONE_OFF_STATUSES = ["inbox", "todo", "doing", "done", "archived"];
    if (isRec) {
      if (RECURRING_STATUSES.indexOf(status) < 0) {
        push("status", "invalid_recurring_status", "周期任务 status 非法（周期任务只允许 todo 或 archived；完成请写 taskLogs，不要改 status）");
      }
    } else if (ONE_OFF_STATUSES.indexOf(status) < 0) {
      push("status", "invalid_status", "status 非法");
    }

    /* schedN：显式给出必须是有限数字（保留旧「schedN 必须是数字」文案）；
     * 周期类型再走 scheduleParamBlock 的整数 / 范围校验。none/daily 的数值语义不参与（只查类型）。 */
    if (t.schedN !== undefined && t.schedN !== null) {
      if (typeof t.schedN !== "number" || !Number.isFinite(t.schedN)) {
        push("schedN", "not_number", "schedN 必须是数字");
      } else if (isRec && rawType !== "daily") {
        const block = scheduleParamBlock(rawType, t.schedN);
        if (block) push("schedN", block.code, "schedN " + block.message);
      }
    }

    /* schedExtra：按类型走 scheduleExtraBlock（缺省 / 旧备份无字段兼容；显式非法值必报错） */
    if (t.schedExtra !== undefined && t.schedExtra !== null) {
      const eb = scheduleExtraBlock(typeMissing ? "none" : rawType, t.schedExtra);
      if (eb) push("schedExtra", eb.code, eb.message);
    }

    /* remindTime：空串（清除）或 HH:MM 24 小时制；缺省兼容 */
    if (t.remindTime !== undefined && t.remindTime !== null && t.remindTime !== "") {
      if (typeof t.remindTime !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t.remindTime)) {
        push("remindTime", "invalid_time", "remindTime 非法：应为 HH:MM（24 小时制，如 09:30）或空串");
      }
    }

    /* active：缺省允许；显式必须布尔 */
    if (t.active !== undefined && t.active !== null && typeof t.active !== "boolean") {
      push("active", "not_boolean", "active 必须是布尔值");
    }

    /* dueDate：非空必须是合法 YYYY-MM-DD */
    if (t.dueDate !== undefined && t.dueDate !== null && t.dueDate !== "" && !isValidDate(t.dueDate)) {
      push("dueDate", "invalid_date", "dueDate 必须是合法日期 YYYY-MM-DD");
    }

    /* endDate：仅周期可设；必须合法日期；不早于锚点（anchorOf 优先 dueDate，回退 createdAt） */
    if (t.endDate !== undefined && t.endDate !== null && t.endDate !== "") {
      if (typeof t.endDate !== "string" || !isValidDate(t.endDate)) {
        push("endDate", "invalid_date", "endDate 必须是合法日期 YYYY-MM-DD 或空串");
      } else if (!isRec) {
        push("endDate", "single_not_allowed", "单次任务不能设置 endDate");
      } else {
        const anchor = anchorOf(t, t.dueDate || t.createdAt || "");
        if (anchor && t.endDate < anchor) {
          push("endDate", "before_anchor", "endDate 不能早于 dueDate（周期起始日）");
        }
      }
    }

    /* checklist：缺省 / 空串合法（旧数据兼容）；显式给了非法 JSON / 形状不对 / 超限 / id 重复必报错 */
    if (t.checklist !== undefined && t.checklist !== null && t.checklist !== "") {
      const cErr = checklistFieldError(t.checklist);
      if (cErr) push("checklist", "invalid_checklist", "checklist 非法：" + cErr);
    }
    return errors;
  }

  /* 周期任务的 status 只有两种合法值：todo（启用 / 暂停看 active）与 archived。
   * done / inbox / doing 对周期任务都是脏数据——done 会让它从今日任务、今日无需、今日已完成、
   * 已暂停池、已归档池、看板、日历里同时消失，界面上没有任何入口能再找到它（完成记录只在 taskLogs）。 */
  const RECURRING_STATUSES = ["todo", "archived"];
  function isRecurringStatusValid(t) {
    if (!t || !isRecurring(t)) return true;
    return RECURRING_STATUSES.indexOf(t.status) >= 0;
  }
  /* 自愈：把周期任务的脏状态纠正成 todo（保留 taskLogs 完成记录），返回新数组与被修的 id；不改原数组与原对象 */
  function normalizeRecurringStatus(tasks) {
    const fixed = [];
    const out = (Array.isArray(tasks) ? tasks : []).map((t) => {
      if (isRecurringStatusValid(t)) return t;
      fixed.push(t && t.id);
      return Object.assign({}, t, { status: "todo", completedAt: "" });
    });
    return { tasks: out, fixed: fixed };
  }

  /* ---- P2-B 任务提醒：remindTime 归一 + 到点提醒派生（纯函数，不改入参，node/browser 同构） ---- */
  const REMIND_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  /* 合法 HH:MM（24 小时、补零）原样返回；非法 / 缺失返回 ""。入参可为任务对象或裸字符串。 */
  function remindTimeOf(t) {
    const raw = (t && typeof t === "object") ? t.remindTime : t;
    const v = raw == null ? "" : String(raw);
    return REMIND_TIME_RE.test(v) ? v : "";
  }
  /* 到点提醒：只看「今天这一次」，不扫描历史逾期 occurrence（昨天及更早不补提醒）。
   *  - 单次：未完成未归档（inbox/todo/doing）且 dueDate === today；
   *  - 周期：isRecurringActive 排除归档/暂停，isRecurringEnded 排除已结束，
   *          recurState(today).state === "due" 才提醒（done/rest/skip/none 不提醒）。
   * 结果按 remindTime 升序、再按 title 升序；补零 HH:MM 的字符串字典序与时间序一致。 */
  function dueReminders(tasks, taskLogs, today, nowHHMM) {
    if (!Array.isArray(tasks)) return [];
    if (!isValidDate(today) || !REMIND_TIME_RE.test(nowHHMM || "")) return [];
    const logs = (taskLogs && typeof taskLogs === "object") ? taskLogs : {};
    const out = [];
    for (const t of tasks) {
      if (!t || typeof t !== "object" || !t.id || !t.title) continue;
      const remind = remindTimeOf(t);
      if (!remind || remind > nowHHMM) continue;
      let due = false;
      if (isRecurring(t)) {
        if (!isRecurringActive(t)) continue;
        if (isRecurringEnded(t, today)) continue;
        const st = recurState(t, logs[t.id] || {}, today);
        due = !!(st && st.state === "due");
      } else {
        due = t.status !== "done" && t.status !== "archived" && t.dueDate === today;
      }
      if (due) out.push({ id: t.id, title: t.title, remindTime: remind, recurring: isRecurring(t) });
    }
    out.sort((a, b) => {
      if (a.remindTime !== b.remindTime) return a.remindTime < b.remindTime ? -1 : 1;
      if (a.title === b.title) return 0;
      return a.title < b.title ? -1 : 1;
    });
    return out;
  }

  function isRecurringActive(t) {
    if (!t || !isRecurring(t)) return false;
    /* 只认归档与暂停；脏状态 done / inbox / doing 一律按启用处理，绝不因为脏数据让任务从所有列表消失 */
    if (t.status === "archived") return false;
    return t.active !== false;
  }
  /* 排程锚点：优先 dueDate（用户设定的固定日期），否则用任务创建日期 */
  function anchorOf(t, fallback) {
    if (t && isValidDate(t.dueDate)) return t.dueDate;
    if (t && isValidDate(t.createdAt)) return t.createdAt;
    return isValidDate(fallback) ? fallback : "";
  }
  /* 周期任务「周期起始日」修改守卫（UI 抽屉 setTaskAnchor 与 MCP life_update_task 共用同一套规则）：
   *   null                  = 允许修改；
   *   { code: "empty" }     = 空串 / 非法 YYYY-MM-DD：清空会让锚点静默回退 createdAt（实测每月 19 日变每月 5 日）；
   *   { code: "past" }      = 固定日排程（everyN / weeklyOn / monthly）改到今天之前：会按新锚点重算并改写历史排程日期。
   * daily / weekly（每周 N 次）允许任意合法日期（它们按「今天 / 本周」滚动，不存在固定日号被改写的问题）；
   * nextValue === today 视为今天，允许（严格小于才判过去）。
   * 单次任务（!isRecurring）不设限：日期可清空、可改成任意日期。 */
  function anchorChangeBlock(t, nextValue, today) {
    if (!t || !isRecurring(t)) return null;
    if (!isValidDate(nextValue)) return { code: "empty" };
    const sc = taskSchedule(t);
    if ((sc.type === "everyN" || sc.type === "weeklyOn" || sc.type === "monthly" ||
      sc.type === "weeklyDays" || sc.type === "monthlyWeekday" || sc.type === "yearly" || sc.type === "lunarYearly") && nextValue < today) {
      return { code: "past" };
    }
    /* 结束日上限：新锚点晚于 endDate 会让重复在结束后仍按新起点排程；past 优先于 past_end */
    const end = endDateOf(t);
    if (end && nextValue > end) return { code: "past_end" };
    return null;
  }
  /* 「结束重复」日期修改守卫（与 anchorChangeBlock 同风格，null=放行）：
   *   单次任务设非空 endDate → { code:"single" }（单次没有重复，结束日无意义）；
   *   空串 / null / 缺失 → 永不结束，放行；
   *   非法 YYYY-MM-DD → { code:"invalid" }；
   *   早于排程锚点（dueDate / createdAt / today）→ { code:"before_anchor" }。 */
  function endDateChangeBlock(t, nextValue, today) {
    if (!t || !isRecurring(t)) {
      const raw = nextValue == null ? "" : String(nextValue);
      return raw === "" ? null : { code: "single" };
    }
    const val = String(nextValue == null ? "" : nextValue);
    if (val === "") return null;
    if (!isValidDate(val)) return { code: "invalid" };
    const anchor = anchorOf(t, today);
    if (anchor && val < anchor) return { code: "before_anchor" };
    return null;
  }
  /* 排程文案：单次 / 每天 / 隔天 / 每 N 天 / 每周 N 次 / 每周三 / 每月 19 日 / 每 2 个月 19 日 */
  function scheduleLabel(t, today) {
    const sc = taskSchedule(t);
    if (sc.type === "none") return "单次";
    if (sc.type === "daily" || sc.type === "everyN" || sc.type === "weekly") {
      return scheduleEngine().baseScheduleLabel(sc);
    }
    if (sc.type === "weeklyOn") return "每周" + (WEEKDAY_NAMES[sc.n - 1] || "").slice(1);
    if (sc.type === "weeklyDays") {
      const days = String(sc.extra || "").split(",").map((s) => Number(s)).filter((n) => n >= 1 && n <= 7).sort((a, b) => a - b);
      return "每周" + days.map((n) => WEEKDAY_NAMES[n - 1].slice(1)).join("、");
    }
    if (sc.type === "monthlyWeekday") {
      const wd = WEEKDAY_NAMES[Number(sc.extra) - 1] || "";
      if (sc.n === 5) return "每月最后一个" + wd;
      const ord = ["一", "二", "三", "四"][sc.n - 1] || String(sc.n);
      return "每月第" + ord + "个" + wd;
    }
    if (sc.type === "yearly") {
      const ya = parseYmd(anchorOf(t, today));
      return ya ? "每年 " + ya.m + " 月 " + ya.d + " 日" : "每年";
    }
    if (sc.type === "lunarYearly") {
      const lm = /^(\d{1,2})-(\d{1,2})$/.exec(sc.extra || "");
      const L = lunar();
      if (lm && L && typeof L.chinaMonth === "function") {
        return "每年农历" + L.chinaMonth(+lm[1]) + L.chinaDay(+lm[2]);
      }
      return "每年农历";
    }
    const a = parseYmd(anchorOf(t, today));
    const day = a ? a.d : "?";
    return (sc.n === 1 ? "每月 " : "每 " + sc.n + " 个月 ") + day + " 日";
  }
  /* 每 N 天 / 每月：只在排程日当天出现，错过不补，直接给下一次排程日（对齐滴答清单重复任务） */
  function isMonthlyOccurrence(anchor, n, ymd) {
    const a = parseYmd(anchor), p = parseYmd(ymd);
    if (!a || !p || ymd < anchor) return false;
    const diff = (p.y - a.y) * 12 + (p.m - a.m);
    if (diff < 0 || diff % n !== 0) return false;
    return p.d === Math.min(a.d, daysInMonth(p.y, p.m));
  }
  /* 从 start（含）起找第一个「有效出现的非完成日期」：
   * 改期移入（movedIn）且当天未完成/未跳过 → 当天；否则当天不是 done/skip/moved 且 isScheduledOn → 当天。
   * 最多扫 800 天，不越过 endDate；找不到返回 ""。weekly 的 isScheduledOn 依赖 logs 已记录的完成数。 */
  function nextOccurrenceOnOrAfter(t, lg, start) {
    if (!isValidDate(start)) return "";
    const anchor = anchorOf(t, start);
    let d = start;
    if (anchor && d < anchor) d = anchor;
    const end = endDateOf(t);
    /* 1500 天 ≈ 4 年：yearly / lunarYearly 间隔最长约 384 天，保证未来 ≥2 年的下一次能扫到 */
    for (let guard = 0; guard < 1500; guard++) {
      if (end && d > end) return "";
      const v = lg[d];
      if (movedInFrom(lg, d) && !isDoneVal(v) && !isSkipVal(v)) return d;
      if (!isDoneVal(v) && !isSkipVal(v) && !moveTargetOf(v) && isScheduledOn(t, d, lg)) return d;
      d = shiftDateDays(d, 1);
    }
    return "";
  }
  /* weekly 本周（周一起到 today，含今天）完成数与目标数 */
  function weeklyDoneWeek(lg, today, n) {
    const ws = weekStartMon(today);
    let doneWeek = 0;
    for (let d = ws; d <= today; d = shiftDateDays(d, 1)) if (isDoneVal(lg[d])) doneWeek++;
    return { done: Math.min(doneWeek, n), target: n };
  }
  /* 周期任务某天的状态：
   *   state: "due"（今天该做）| "done"（今天已完成）| "rest"（今日无需）| "skip"（今天被跳过/改期移出）| "none"
   *   daily：只看今天有没有完成；
   *   weekly：本周（周一起）完成次数 < N 就每天提醒；打满后本周剩余天数 rest；
   *   weeklyOn（固定星期几）/ everyN / monthly（固定日号）：**只在当天出现**；
   *     非排程日一律 rest（next = 下一个排程日）；错过不补、不累积 overdue，直接等下一次。 */
  function recurState(t, logs, today) {
    const sc = taskSchedule(t);
    const end = endDateOf(t);
    const base = {
      recurring: sc.type !== "none", type: sc.type, n: sc.n,
      state: "none", due: false, overdue: false, doneToday: false,
      dueSince: "", next: "", weekDone: 0, weekTarget: 0,
      endDate: end, ended: false, skippedToday: false
    };
    if (sc.type === "none" || !isValidDate(today)) return base;
    const anchor = anchorOf(t, today);
    if (!anchor) return base;
    const lg = (logs && typeof logs === "object") ? logs : {};
    const doneOn = (d) => isDoneVal(lg[d]);
    /* 结束重复：today > endDate 直接 none（endDate 当天仍可 due/done） */
    if (end && today > end) {
      return Object.assign({}, base, { ended: true, state: "none" });
    }
    if (today < anchor) {
      return Object.assign({}, base, { state: "rest", next: nextOccurrenceOnOrAfter(t, lg, anchor) });
    }

    /* 今天的例外优先：skip / 改期移出 → skip 态；改期移入 → 按完成与否 due/done */
    if (isSkipVal(lg[today]) || moveTargetOf(lg[today])) {
      const wp = sc.type === "weekly" ? weeklyDoneWeek(lg, today, sc.n) : null;
      return Object.assign({}, base, {
        state: "skip", skippedToday: true, due: false, overdue: false, doneToday: false, dueSince: "",
        next: nextOccurrenceOnOrAfter(t, lg, shiftDateDays(today, 1)),
        weekDone: wp ? wp.done : 0, weekTarget: wp ? wp.target : 0
      });
    }
    if (movedInFrom(lg, today)) {
      const doneToday = doneOn(today);
      const wp = sc.type === "weekly" ? weeklyDoneWeek(lg, today, sc.n) : null;
      return Object.assign({}, base, {
        state: doneToday ? "done" : "due",
        due: !doneToday, overdue: false, doneToday: doneToday,
        dueSince: doneToday ? "" : today,
        next: doneToday ? nextOccurrenceOnOrAfter(t, lg, shiftDateDays(today, 1)) : today,
        weekDone: wp ? wp.done : 0, weekTarget: wp ? wp.target : 0
      });
    }

    if (sc.type === "daily") {
      const doneToday = doneOn(today);
      return Object.assign({}, base, {
        state: doneToday ? "done" : "due",
        due: !doneToday, overdue: false, doneToday: doneToday,
        dueSince: today, next: doneToday ? nextOccurrenceOnOrAfter(t, lg, shiftDateDays(today, 1)) : today
      });
    }

    if (sc.type === "weekly") {
      const ws = weekStartMon(today);
      let doneWeek = 0;
      for (let d = ws; d <= today; d = shiftDateDays(d, 1)) if (doneOn(d)) doneWeek++;
      const doneToday = doneOn(today);
      const met = doneWeek >= sc.n;
      const nextMonday = shiftDateDays(ws, 7);
      return Object.assign({}, base, {
        state: doneToday ? "done" : (met ? "rest" : "due"),
        due: !doneToday && !met,
        overdue: false, doneToday: doneToday,
        dueSince: (doneToday || met) ? "" : today,
        next: met ? nextOccurrenceOnOrAfter(t, lg, nextMonday) : today,
        weekDone: Math.min(doneWeek, sc.n), weekTarget: sc.n
      });
    }

    if (sc.type === "weeklyOn") {
      const isDay = weekdayOf(today) === sc.n;
      const doneToday = doneOn(today);
      const nextAfter = nextOccurrenceOnOrAfter(t, lg, shiftDateDays(today, 1));
      if (isDay) {
        return Object.assign({}, base, {
          state: doneToday ? "done" : "due",
          due: !doneToday, overdue: false, doneToday: doneToday,
          dueSince: today, next: doneToday ? nextAfter : today
        });
      }
      return Object.assign({}, base, {
        state: "rest", due: false, overdue: false, doneToday: false, next: nextAfter
      });
    }

    /* everyN / monthly / weeklyDays / monthlyWeekday / yearly / lunarYearly 固定日：
     * 只在排程日当天出现；错过不补，自动跳到下一个排程日（weeklyOn 已在上面分支处理）。
     * 统一走 isScheduledOn，新类型无需再写一份判定。 */
    const isOcc = isScheduledOn(t, today, lg);
    const nextAfter = nextOccurrenceOnOrAfter(t, lg, shiftDateDays(today, 1));
    const doneToday = doneOn(today);
    if (isOcc) {
      return Object.assign({}, base, {
        state: doneToday ? "done" : "due",
        due: !doneToday, overdue: false, doneToday: doneToday,
        dueSince: today, next: doneToday ? nextAfter : today
      });
    }
    return Object.assign({}, base, {
      state: "rest", due: false, overdue: false, doneToday: false, next: nextAfter
    });
  }
  /* 周期任务今天能不能记一笔「完成」：null = 可以；否则返回 { code, next }：
   *   archived：已归档（要先恢复 / 启用，归档期间不接受新的完成记录）
   *   paused  ：已暂停 active=false（要先启用）
   *   rest    ：固定日非排程日 / 每周 N 次本周已打满（今天无需，next = 下次排程日）
   * 暂停 / 归档期间任务不在任何今日列表里，若还允许记完成，会在 taskLogs 里悄悄多出一笔、
   * 恢复后凭空显示「已完成」——UI 的 completeAction 与 MCP 的 life_complete_task 都必须先过这道闸。 */
  function recurringCompleteBlock(t, logs, today) {
    if (!t || !isRecurring(t)) return null;
    if (t.status === "archived") return { code: "archived", next: "" };
    if (isRecurringEnded(t, today)) return { code: "ended", next: "" };
    if (!isRecurringActive(t)) return { code: "paused", next: "" };
    const st = recurState(t, logs || {}, today);
    if (st.state === "skip") return { code: "skipped", next: st.next || "" };
    if (st.state === "rest") return { code: "rest", next: st.next || "" };
    return null;
  }
  /* 日历用：某天是否是周期任务的「应做/排程日」（周 N 次的口径：当天之前本周完成 < N 才亮） */
  function isScheduledOn(t, ymd, logs) {
    const sc = taskSchedule(t);
    if (sc.type === "none" || !isValidDate(ymd)) return false;
    const end = endDateOf(t);
    if (end && ymd > end) return false;
    const anchor = anchorOf(t, ymd);
    if (!anchor || ymd < anchor) return false;
    const lg = (logs && typeof logs === "object") ? logs : {};
    if (sc.type === "daily") return scheduleEngine().isBaseDue(sc, ymd, { logs: lg, isDoneVal: isDoneVal });
    if (sc.type === "everyN") return scheduleEngine().isBaseDue(sc, ymd, { from: anchor, logs: lg, isDoneVal: isDoneVal });
    if (sc.type === "weeklyOn") return weekdayOf(ymd) === sc.n;
    if (sc.type === "monthly") return isMonthlyOccurrence(anchor, sc.n, ymd);
    /* 每周多选：星期在 extra 集合内（1=周一…7=周日） */
    if (sc.type === "weeklyDays") {
      const set = String(sc.extra || "").split(",").map((s) => Number(s));
      return set.indexOf(weekdayOf(ymd)) >= 0;
    }
    /* 每月第 N 个周几：星期匹配 extra；n=1..4 要求序数===n，n=5 要求是当月最后一个该星期 */
    if (sc.type === "monthlyWeekday") {
      if (weekdayOf(ymd) !== Number(sc.extra)) return false;
      const p = parseYmd(ymd);
      const ordinal = Math.ceil(p.d / 7);
      if (sc.n >= 1 && sc.n <= 4) return ordinal === sc.n;
      if (sc.n === 5) return p.d + 7 > daysInMonth(p.y, p.m);
      return false;
    }
    /* 每年：月-日等于锚点月-日；锚点 2/29 在非闰年落 2/28（与 anniversary.js 一致） */
    if (sc.type === "yearly") {
      const a = parseYmd(anchor);
      const p = parseYmd(ymd);
      if (!a || !p) return false;
      if (a.m === p.m && a.d === p.d) return true;
      if (a.m === 2 && a.d === 29 && p.m === 2 && p.d === 28 && !isLeapYear(p.y)) return true;
      return false;
    }
    /* 每年农历：ymd 所在农历年的 M-D 换算成公历日；该农历月只有 29 天时三十落廿九 */
    if (sc.type === "lunarYearly") {
      const L = lunar();
      if (!L || typeof L.solar2lunar !== "function" || typeof L.lunar2solar !== "function") return false;
      const lm = /^(\d{1,2})-(\d{1,2})$/.exec(sc.extra || "");
      if (!lm) return false;
      const lu = L.solar2lunar(ymd);
      if (!lu) return false;
      const m = +lm[1], d = +lm[2];
      let occ = L.lunar2solar(lu.lunarYear, m, d, false);
      if (!occ && d === 30) occ = L.lunar2solar(lu.lunarYear, m, 29, false);
      const p = parseYmd(ymd);
      return !!occ && occ.y === p.y && occ.m === p.m && occ.d === p.d;
    }
    /* weekly 每周 N 次预算型：[本周一, ymd) 已完成 < N 即应做（共享判定；打满后 rest 逻辑不变） */
    return scheduleEngine().isBaseDue(sc, ymd, { logs: lg, isDoneVal: isDoneVal });
  }

  /* 改期移入：lg 中是否有别的日期把这次改期到 date，返回来源键（第一个），否则 "" */
  function movedInFrom(lg, date) {
    if (!lg || typeof lg !== "object") return "";
    const keys = Object.keys(lg);
    for (let i = 0; i < keys.length; i++) {
      if (moveTargetOf(lg[keys[i]]) === date) return keys[i];
    }
    return "";
  }
  /* 跳过某次排程：返回码顺序见规格；null=放行。date 已有 moved: 允许改成 skip，已有 skip 报 already */
  function skipOccurrenceBlock(t, logs, date, today) {
    if (!t || !isRecurring(t)) return { code: "not_recurring" };
    if (t.status === "archived") return { code: "archived" };
    if (!isRecurringActive(t)) return { code: "paused" };
    if (!isValidDate(date)) return { code: "invalid_date" };
    if (date < today) return { code: "past" };
    const end = endDateOf(t);
    if (end && date > end) return { code: "after_end" };
    const lg = (logs && typeof logs === "object") ? logs : {};
    if (isDoneVal(lg[date])) return { code: "done" };
    if (isSkipVal(lg[date])) return { code: "already" };
    if (movedInFrom(lg, date)) return { code: "moved_in" };
    if (!isScheduledOn(t, date, lg)) return { code: "not_scheduled" };
    return null;
  }
  /* 把 date 这次改期到 toDate；date 已有 moved/skip 允许覆盖，toDate 已是排程日/别的 moved 目标也允许 */
  function moveOccurrenceBlock(t, logs, date, toDate, today) {
    if (!t || !isRecurring(t)) return { code: "not_recurring" };
    if (t.status === "archived") return { code: "archived" };
    if (!isRecurringActive(t)) return { code: "paused" };
    if (!isValidDate(date) || !isValidDate(toDate)) return { code: "invalid_date" };
    if (date < today) return { code: "past" };
    if (toDate < today) return { code: "invalid_target" };
    if (toDate === date) return { code: "same_date" };
    const end = endDateOf(t);
    if (end && (date > end || toDate > end)) return { code: "after_end" };
    const lg = (logs && typeof logs === "object") ? logs : {};
    if (isDoneVal(lg[date])) return { code: "done" };
    if (movedInFrom(lg, date)) return { code: "moved_in" };
    if (!isScheduledOn(t, date, lg)) return { code: "not_scheduled" };
    if (isDoneVal(lg[toDate])) return { code: "target_done" };
    return null;
  }
  /* 清除某次例外（skip/move）；过去日期的例外也允许清除，不改历史完成记录 */
  function clearExceptionBlock(t, logs, date) {
    if (!t || !isRecurring(t)) return { code: "not_recurring" };
    if (!isValidDate(date)) return { code: "invalid_date" };
    const lg = (logs && typeof logs === "object") ? logs : {};
    if (!isExceptionVal(lg[date])) return { code: "none" };
    return null;
  }
  /* 例外列表：按日期升序，skip → {kind:"skip",to:""}，move → {kind:"move",to:目标日} */
  function exceptionsOf(t, logs) {
    if (!t || !isRecurring(t)) return [];
    const lg = (logs && typeof logs === "object") ? logs : {};
    return Object.keys(lg)
      .filter((d) => isExceptionVal(lg[d]))
      .sort()
      .map((d) => isSkipVal(lg[d])
        ? { date: d, kind: "skip", to: "" }
        : { date: d, kind: "move", to: moveTargetOf(lg[d]) });
  }
  /* 错过留痕：仅固定日排程（everyN/weeklyOn/monthly）；暂停/归档/非固定日返回 [] */
  function missedOccurrences(t, logs, today, opts) {
    if (!t || !isRecurring(t) || !isValidDate(today) || !isFixedDaySchedule(t)) return [];
    if (t.status === "archived" || t.active === false) return [];
    const o = opts || {};
    /* yearly / lunarYearly 间隔约一年，默认回看 730 天（2 年）避免跨年错过永远为空；其余固定日默认 30 天 */
    const ty = taskSchedule(t).type;
    const defaultDays = (ty === "yearly" || ty === "lunarYearly") ? 730 : 30;
    const days = Math.max(1, Math.min(3660, Number(o.days) || defaultDays));
    const limit = Math.max(1, Math.min(200, Number(o.limit) || 30));
    const anchor = anchorOf(t, today);
    if (!anchor) return [];
    const lg = (logs && typeof logs === "object") ? logs : {};
    const end = endDateOf(t);
    const todayMinus = shiftDateDays(today, -days);
    const start = anchor > todayMinus ? anchor : todayMinus;
    const yesterday = shiftDateDays(today, -1);
    const stop = end ? (end < yesterday ? end : yesterday) : yesterday;
    const out = [];
    for (let d = start; d <= stop; d = shiftDateDays(d, 1)) {
      const v = lg[d];
      if (isDoneVal(v) || isSkipVal(v) || moveTargetOf(v)) continue;
      if (movedInFrom(lg, d) || isScheduledOn(t, d, lg)) out.push(d);
    }
    return out.slice(-limit);
  }
  /* 日历/展示用：某天的出现标记 done/skip/moved/missed/scheduled/""。
   * 固定日排程（everyN/weeklyOn/monthly）：排程日保持 scheduled/missed（过去未做=missed）；
   * daily/weekly 滚动型：过去无记录、未来未完成的日子一律 ""（不再每天出 chip），
   *   只有日志信号（done/skip/moved 源日/moved-in 日）或当天仍 due（scheduled）才非空；
   *   weekly 本周打满后的当天 isScheduledOn=false → ""（rest），endDate 之后 / 锚点之前已在前面拦截。 */
  function occurrenceMark(t, logs, ymd, today) {
    if (!t || !isRecurring(t) || !isValidDate(ymd)) return "";
    const end = endDateOf(t);
    if (end && ymd > end) return "";
    const anchor = anchorOf(t, ymd);
    if (!anchor || ymd < anchor) return "";
    const lg = (logs && typeof logs === "object") ? logs : {};
    if (isDoneVal(lg[ymd])) return "done";
    if (isSkipVal(lg[ymd])) return "skip";
    if (moveTargetOf(lg[ymd])) return "moved";
    if (movedInFrom(lg, ymd)) return ymd < today ? "missed" : "scheduled";
    if (isFixedDaySchedule(t)) {
      if (isScheduledOn(t, ymd, lg)) return ymd < today ? "missed" : "scheduled";
      return "";
    }
    /* daily / weekly：仅当天仍应做时给 scheduled；过去无记录与未来未完成都不显示 */
    if (ymd === today && isScheduledOn(t, ymd, lg)) return "scheduled";
    return "";
  }
  /* 周期任务完成历史（③ 抽屉）：仅周期任务，按日期倒序返回 isDoneVal 为真的日期（true / "done"）。
   * 默认最多 12 条；limit 可传（正整数，上限 10000），非法 limit 或非周期任务返回 []；不改入参。
   * "skip" / "moved:..." 是例外，不计入完成。 */
  function completionHistory(t, logs, limit) {
    if (!t || !isRecurring(t)) return [];
    const lg = (logs && typeof logs === "object") ? logs : {};
    let max = 12;
    if (limit !== undefined && limit !== null && limit !== "") {
      const n = Number(limit);
      if (!Number.isFinite(n) || n <= 0) return [];
      max = Math.min(10000, Math.floor(n));
    }
    return Object.keys(lg)
      .filter((d) => isValidDate(d) && isDoneVal(lg[d]))
      .sort()
      .reverse()
      .slice(0, max);
  }
  /* 未来排程：从今天（或锚点）起向后扫，跳过 done/skip/moved，收进 moved-in 或排程日，最多 count 条 */
  function upcomingOccurrences(t, logs, today, count) {
    if (!t || !isRecurring(t) || !isValidDate(today)) return [];
    const n = Math.max(1, Math.min(20, Number(count) || 5));
    const lg = (logs && typeof logs === "object") ? logs : {};
    const anchor = anchorOf(t, today);
    let d = today;
    if (anchor && today < anchor) d = anchor;
    const end = endDateOf(t);
    const out = [];
    for (let guard = 0; guard < 1500 && out.length < n; guard++) {
      if (end && d > end) break;
      const v = lg[d];
      if (!isDoneVal(v) && !isSkipVal(v) && !moveTargetOf(v)) {
        if (movedInFrom(lg, d) || isScheduledOn(t, d, lg)) out.push(d);
      }
      d = shiftDateDays(d, 1);
    }
    return out;
  }
  /* 周期任务汇总：结束信息 + 当前状态 + 例外/错过/未来 */
  function recurrenceSummary(t, logs, today) {
    if (!t || !isRecurring(t)) return null;
    const lg = (logs && typeof logs === "object") ? logs : {};
    const st = recurState(t, lg, today);
    return {
      endDate: endDateOf(t),
      endLabel: endDateLabel(t, today),
      ended: isRecurringEnded(t, today),
      state: st.state,
      next: st.next || "",
      label: scheduleLabel(t, today),
      exceptions: exceptionsOf(t, lg),
      missed: missedOccurrences(t, lg, today),
      upcoming: upcomingOccurrences(t, lg, today, 5)
    };
  }

  /* P1② 任务完成事实源（统一口径，供积分 / 仪表盘 / 月报 / 周报消费）：
   * 单次任务：status==="done" 且 completedAt 合法，完成日 = completedAt.slice(0,10)；
   * 周期任务：只看 taskLogs[taskId][date]——isDoneVal（true/"done"）=完成；"skip"=跳过不算；
   *   "moved:YYYY-MM-DD"=改期源日不算完成（目标日 done 日志才算完成）；
   *   missed 仅固定日排程（everyN/weeklyOn/monthly）的排程日、<today、无 done/skip/moved、
   *   且无 moved-in 完成，在 [anchor,endDate] 内、未归档且 active!==false；
   *   改期移入（movedInFrom）的日期未完成且 <today 也计 missed（与 occurrenceMark 同口径）。
   * 区间闭区间本地日期串 [from,to]；非法 from/to 或 from>to 返回空结构；扫描最多 800 天。
   * archived/paused 周期任务的既有 done/skip/moved 仍统计，只有 missed 不判（无法还原暂停期）。 */
  function summaryToday(today) {
    if (isValidDate(today)) return today;
    if (global.Engine && typeof global.Engine.today === "function") return global.Engine.today();
    const d = new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function emptySummary(from, to, asOf) {
    return {
      from: from == null ? "" : String(from), to: to == null ? "" : String(to), asOf: asOf || "",
      counts: { done: 0, skipped: 0, moved: 0, missed: 0 },
      done: [], skipped: [], moved: [], missed: []
    };
  }
  function taskCompletionSummary(tasks, taskLogs, from, to, today) {
    const asOf = summaryToday(today);
    if (!isValidDate(from) || !isValidDate(to) || from > to) return emptySummary(from, to, asOf);
    /* 防误传超大区间：最多扫 800 个闭区间日期（from 起 799 天） */
    let effTo = to;
    if (daysBetween(from, effTo) > 800) effTo = shiftDateDays(from, 799);

    const done = [], skipped = [], moved = [], missed = [];
    const logsAll = (taskLogs && typeof taskLogs === "object") ? taskLogs : {};

    (Array.isArray(tasks) ? tasks : []).forEach((t) => {
      if (!t || typeof t !== "object" || !t.id) return; // 非任务对象忽略
      const title = String(t.title || "");
      if (!isRecurring(t)) {
        /* 单次任务：完成态 + 合法 completedAt（兼容 "YYYY-MM-DD" 与 ISO 日期时间，取前 10 位） */
        if (t.status === "done" && t.completedAt) {
          const d = String(t.completedAt).slice(0, 10);
          if (isValidDate(d) && d >= from && d <= effTo) {
            done.push({ taskId: t.id, title: title, date: d, recurring: false });
          }
        }
        return;
      }

      const lg = (logsAll[t.id] && typeof logsAll[t.id] === "object") ? logsAll[t.id] : {};
      /* done / skip / moved：直接扫日志键，区间内即收（归档/暂停的历史记录也保留） */
      Object.keys(lg).forEach((d) => {
        if (!isValidDate(d) || d < from || d > effTo) return;
        const v = lg[d];
        if (isDoneVal(v)) done.push({ taskId: t.id, title: title, date: d, recurring: true });
        else if (isSkipVal(v)) skipped.push({ taskId: t.id, title: title, date: d });
        else {
          const target = moveTargetOf(v);
          if (target) moved.push({ taskId: t.id, title: title, date: d, to: target });
        }
      });

      /* missed：归档 / 暂停不判；日期循环夹在 [anchor,endDate] 与 [from,effTo] 交集，且 < asOf */
      if (t.status === "archived" || t.active === false) return;
      const anchor = anchorOf(t, asOf);
      const end = endDateOf(t);
      let lo = from, hi = effTo;
      if (anchor && anchor > lo) lo = anchor;
      if (end && end < hi) hi = end;
      if (lo > hi) return;
      for (let d = lo; d <= hi; d = shiftDateDays(d, 1)) {
        if (d >= asOf) break; // 未来日期不计 missed
        /* occurrenceMark 已统一：固定日过去未做 → missed；moved-in 过去未完成 → missed；
         * daily/weekly 普通排程日返回 scheduled（不判错过）；done/skip/moved 先被拦截 */
        if (occurrenceMark(t, lg, d, asOf) === "missed") {
          missed.push({ taskId: t.id, title: title, date: d });
        }
      }
    });

    const byDateTitle = (a, b) =>
      a.date.localeCompare(b.date) || String(a.title || "").localeCompare(String(b.title || "")) || String(a.taskId).localeCompare(String(b.taskId));
    done.sort(byDateTitle);
    skipped.sort(byDateTitle);
    moved.sort(byDateTitle);
    missed.sort(byDateTitle);

    return {
      from: from, to: effTo, asOf: asOf,
      counts: { done: done.length, skipped: skipped.length, moved: moved.length, missed: missed.length },
      done: done, skipped: skipped, moved: moved, missed: missed
    };
  }

  /* 「每周 N 次」周期任务的自然周目标进度（给积分周目标奖用）：
   * 仅 taskSchedule.type==="weekly" 返回对象，其他（含单次 / weeklyOn / daily / everyN / monthly）返回 null。
   * ws=周一，扫 ws..ws+6 内 isDoneVal 日期（且在 anchor..endDate 内）；
   * metDate = 按日期顺序累计首次达到 target 的那天，未达成为 ""。 */
  function weeklyGoalProgress(t, logs, ymd) {
    if (!t || !isRecurring(t)) return null;
    const sc = taskSchedule(t);
    if (sc.type !== "weekly") return null;
    if (!isValidDate(ymd)) return null;
    const lg = (logs && typeof logs === "object") ? logs : {};
    const ws = weekStartMon(ymd);
    const anchor = anchorOf(t, ymd);
    const end = endDateOf(t);
    let done = 0, metDate = "";
    for (let i = 0; i < 7; i++) {
      const d = shiftDateDays(ws, i);
      if (anchor && d < anchor) continue;
      if (end && d > end) continue;
      if (isDoneVal(lg[d])) {
        done++;
        if (!metDate && done >= sc.n) metDate = d;
      }
    }
    return { weekStart: ws, target: sc.n, done: done, met: done >= sc.n, metDate: metDate };
  }

  function todayTasks(tasks, today, taskLogs) {
    const logs = (taskLogs && typeof taskLogs === "object") ? taskLogs : {};
    const rows = [];
    (Array.isArray(tasks) ? tasks : []).forEach((t) => {
      if (!t) return;
      if (isRecurring(t)) {
        if (isRecurringEnded(t, today)) return;
        if (!isRecurringActive(t)) return;
        const st = recurState(t, logs[t.id] || {}, today);
        if (st.due) rows.push({ t: t, due: st.overdue ? st.dueSince : today, overdue: st.overdue ? 0 : 1 });
        return;
      }
      if (isOpenStatus(t.status) && (!t.dueDate || t.dueDate <= today)) {
        rows.push({ t: t, due: t.dueDate || "9999-99-99", overdue: (t.dueDate && t.dueDate < today) ? 0 : 1 });
      }
    });
    rows.sort((a, b) => (a.overdue - b.overdue) || a.due.localeCompare(b.due) || ((Number(a.t.sortOrder) || 0) - (Number(b.t.sortOrder) || 0)));
    return rows.map((r) => r.t);
  }
  /* 启用的周期任务里今天「今日无需」的（用于行动中心列表沉底展示 / 管理排程） */
  function recurringRest(tasks, taskLogs, today) {
    const logs = (taskLogs && typeof taskLogs === "object") ? taskLogs : {};
    return (Array.isArray(tasks) ? tasks : []).filter((t) => {
      if (!isRecurringActive(t)) return false;
      return recurState(t, logs[t.id] || {}, today).state === "rest";
    }).slice().sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
  }
  /* 今天已完成的周期任务（用于「今日已完成」沉底区） */
  function recurringDoneToday(tasks, taskLogs, today) {
    const logs = (taskLogs && typeof taskLogs === "object") ? taskLogs : {};
    return (Array.isArray(tasks) ? tasks : []).filter((t) => {
      if (!isRecurringActive(t)) return false;
      return recurState(t, logs[t.id] || {}, today).state === "done";
    });
  }

  /* ---- 任务看板（任务工作台第三视图） ----
   * 三列：待办(todo) / 进行中(doing) / 已完成(done)；收集箱 inbox 与 todo 同列展示（待办列），归档不上板。 */
  const BOARD_COLUMNS = [
    { key: "todo", name: "待办" },
    { key: "doing", name: "进行中" },
    { key: "done", name: "已完成" }
  ];
  function boardColumnOf(task) {
    const st = task && task.status;
    if (st === "done") return "done";
    if (st === "doing") return "doing";
    return "todo"; // todo / inbox → 待办列
  }
  /* 当前任务视图下进入看板的全部任务（除已归档）：
   *   all        全部未归档任务（行动中心看板默认：跨清单看全部，inbox 并入待办列）
   *   done / inbox / today / upcoming / 某个 listId 沿用任务页旧口径 */
  function boardSource(tasks, view, today) {
    return (Array.isArray(tasks) ? tasks : []).filter(t => {
      if (!t || t.status === "archived") return false;
      if (isRecurring(t) && isRecurringEnded(t, today)) return false;
      if (view === "all") return true;
      if (view === "done") return t.status === "done";
      if (view === "inbox") return t.status === "inbox";
      if (view === "today") return isOpenStatus(t.status) && !!t.dueDate && t.dueDate <= today;
      if (view === "upcoming") return isOpenStatus(t.status) && !!t.dueDate && t.dueDate >= today;
      return t.listId === view;
    });
  }
  function sortBoardColumn(list, colKey) {
    const arr = (Array.isArray(list) ? list : []).slice();
    if (colKey === "done") {
      arr.sort((a, b) => String(b.completedAt || "").localeCompare(String(a.completedAt || "")) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    } else {
      arr.sort((a, b) => ((Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)) ||
        String(a.dueDate || "9999-99-99").localeCompare(String(b.dueDate || "9999-99-99")) ||
        String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
    }
    return arr;
  }
  function boardColumns(tasks, view, today) {
    const rows = boardSource(tasks, view, today);
    return BOARD_COLUMNS.map(c => ({
      key: c.key, name: c.name,
      tasks: sortBoardColumn(rows.filter(t => boardColumnOf(t) === c.key), c.key)
    }));
  }
  const api = {
    migrateActions, weekStart, inWeekRange, todayTasks, isOpenStatus, BOARD_COLUMNS, boardColumnOf, boardSource, sortBoardColumn, boardColumns,
    taskSchedule, scheduleLabel, isRecurring, isRecurringActive, anchorChangeBlock, endDateChangeBlock, recurState, isScheduledOn, recurringRest, recurringDoneToday,
    scheduleParamBlock, scheduleLimit, scheduleDefaultN, scheduleExtraBlock, scheduleDefaultExtra, taskFieldErrors,
    checklistScope, normalizeChecklist, checklistRaw, checklistItems, checklistSummary, checklistAdd, checklistToggle,
    checklistRename, checklistRemove, checklistReplace, checklistFieldError,
    habitChecklistItems, habitChecklistSummary, habitChecklistAdd, habitChecklistToggle, habitChecklistRename, habitChecklistRemove,
    remindTimeOf, dueReminders,
    recurringCompleteBlock,
isDoneVal, endDateOf, isRecurringEnded, endDateLabel,
    skipOccurrenceBlock, moveOccurrenceBlock, clearExceptionBlock, exceptionsOf, missedOccurrences, occurrenceMark, completionHistory, upcomingOccurrences, recurrenceSummary,
    taskCompletionSummary, weeklyGoalProgress,
    RECURRING_STATUSES, isRecurringStatusValid, normalizeRecurringStatus,
    daysBetween, weekStartMon, shiftDateDays, weekdayOf, weekdayName
  };
  global.Tasks = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.tasks", ["core.rules", "domain.schedule", "domain.lunar"], api);
})(typeof window !== "undefined" ? window : globalThis);