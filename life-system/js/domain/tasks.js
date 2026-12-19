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
  const TASK_SCHED_DEFAULTS = {
    schedules: ["none", "daily", "everyN", "weekly", "monthly"],
    limits: {
      everyN: { min: 2, max: 365, def: 2 },
      weekly: { min: 1, max: 7, def: 1 },
      monthly: { min: 1, max: 12, def: 1 }
    }
  };

  /* ---------- 日期小工具（纯字符串 YYYY-MM-DD，UTC 计算避开时区/夏令时） ---------- */
  function pad2(n) { return String(n).padStart(2, "0"); }
  function isValidDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return false;
    const y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1970 || mo < 1 || mo > 12 || d < 1) return false;
    return d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
  }
  function parseYmd(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function dayNumber(ymd) {
    const p = parseYmd(ymd);
    return p ? Math.floor(Date.UTC(p.y, p.m - 1, p.d) / 86400000) : NaN;
  }
  function daysBetween(a, b) { return dayNumber(b) - dayNumber(a); }
  function shiftDateDays(ymd, n) {
    const p = parseYmd(ymd); if (!p) return "";
    const d = new Date(Date.UTC(p.y, p.m - 1, p.d + Number(n || 0)));
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }
  /* 周一为一周第一天（与习惯排程的「每周 N 次」口径一致） */
  function weekStartMon(ymd) {
    const p = parseYmd(ymd); if (!p) return "";
    const d = new Date(Date.UTC(p.y, p.m - 1, p.d));
    const dow = d.getUTCDay() || 7; // 周一=1 ... 周日=7
    d.setUTCDate(d.getUTCDate() - (dow - 1));
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }
  function isDoneVal(v) { return v === true || v === "done"; }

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

  /* ============ 任务周期排程（与习惯排程同构：每天 / 每 N 天 / 每周 N 次 / 每月） ============
   * tasks.schedType：none（默认，单次任务，旧数据缺字段一律按单次）/ daily / everyN / weekly / monthly
   * tasks.schedN：everyN = 间隔天数；weekly = 每周次数；monthly = 每隔几个月
   * tasks.dueDate：单次任务 = 截止日；周期任务 = 排程锚点（首次/固定日期，如每月 19 日）
   * tasks.active：周期任务生命周期（true 启用 / false 停用）；单次任务不看这个字段
   * taskLogs[taskId][YYYY-MM-DD] = true：周期任务某天完成记一笔（与 habitLogs 同形）
   */
  function taskSchedule(t) {
    const R = rules() || {};
    const types = Array.isArray(R.TASK_SCHEDULES) && R.TASK_SCHEDULES.length ? R.TASK_SCHEDULES : TASK_SCHED_DEFAULTS.schedules;
    const raw = t && t.schedType;
    const type = types.indexOf(raw) >= 0 ? raw : "none";
    if (type === "none") return { type: "none", n: 0 };
    if (type === "daily") return { type: "daily", n: 1 };
    const lims = (R.TASK_SCHEDULE_LIMITS && typeof R.TASK_SCHEDULE_LIMITS === "object") ? R.TASK_SCHEDULE_LIMITS : TASK_SCHED_DEFAULTS.limits;
    const lim = lims[type] || TASK_SCHED_DEFAULTS.limits[type] || { min: 1, max: 1, def: 1 };
    let n = Number(t && t.schedN);
    if (!Number.isFinite(n)) n = lim.def;
    n = Math.max(lim.min, Math.min(lim.max, Math.round(n)));
    return { type: type, n: n };
  }
  function isRecurring(t) { return taskSchedule(t).type !== "none"; }
  function isRecurringActive(t) {
    if (!t || !isRecurring(t)) return false;
    if (t.status === "archived" || t.status === "done") return false;
    return t.active !== false;
  }
  /* 排程锚点：优先 dueDate（用户设定的固定日期），否则用任务创建日期 */
  function anchorOf(t, fallback) {
    if (t && isValidDate(t.dueDate)) return t.dueDate;
    if (t && isValidDate(t.createdAt)) return t.createdAt;
    return isValidDate(fallback) ? fallback : "";
  }
  /* 排程文案：单次 / 每天 / 隔天 / 每 N 天 / 每周 N 次 / 每月 19 日 / 每 2 个月 19 日 */
  function scheduleLabel(t, today) {
    const sc = taskSchedule(t);
    if (sc.type === "none") return "单次";
    if (sc.type === "daily") return "每天";
    if (sc.type === "everyN") return sc.n === 2 ? "隔天" : "每 " + sc.n + " 天";
    if (sc.type === "weekly") return "每周 " + sc.n + " 次";
    const a = parseYmd(anchorOf(t, today));
    const day = a ? a.d : "?";
    return (sc.n === 1 ? "每月 " : "每 " + sc.n + " 个月 ") + day + " 日";
  }
  /* 下一次排程日期（everyN / monthly 用；occ 必须是排程日，monthly 按锚点日号并处理月末截断） */
  function nextOccurrence(occ, sc, anchorDay) {
    if (sc.type === "everyN") return shiftDateDays(occ, sc.n);
    if (sc.type === "monthly") {
      const p = parseYmd(occ); if (!p) return "";
      let y = p.y, m = p.m + sc.n;
      y += Math.floor((m - 1) / 12);
      m = ((m - 1) % 12) + 1;
      const d = Math.min(anchorDay, daysInMonth(y, m));
      return y + "-" + pad2(m) + "-" + pad2(d);
    }
    return "";
  }
  /* 周期任务某天的状态：
   *   state: "due"（今天该做 / 已到期未做）| "overdue"（过了排程日还没做，每 N 天/每月会一直留着）
   *          | "done"（今天已完成）| "rest"（今日无需）| "none"
   *   daily：只看今天有没有完成；
   *   weekly：本周（周一起）完成次数 < N 就每天提醒；打满后本周剩余天数 rest；
   *   everyN / monthly：从锚点起每个排程窗（occ → 下一次排程日前）至少完成一次即算覆盖；
   *     过期未完成会一直保持 due/overdue，直到补做；下一次仍按固定锚点周期排，不从完成日重算。 */
  function recurState(t, logs, today) {
    const sc = taskSchedule(t);
    const base = {
      recurring: sc.type !== "none", type: sc.type, n: sc.n,
      state: "none", due: false, overdue: false, doneToday: false,
      dueSince: "", next: "", weekDone: 0, weekTarget: 0
    };
    if (sc.type === "none" || !isValidDate(today)) return base;
    const anchor = anchorOf(t, today);
    if (!anchor) return base;
    const lg = (logs && typeof logs === "object") ? logs : {};
    const doneOn = (d) => isDoneVal(lg[d]);
    if (today < anchor) return Object.assign({}, base, { state: "rest", next: anchor });
    const anchorP = parseYmd(anchor);
    const anchorDay = anchorP ? anchorP.d : 1;

    if (sc.type === "daily") {
      const doneToday = doneOn(today);
      return Object.assign({}, base, {
        state: doneToday ? "done" : "due",
        due: !doneToday, overdue: false, doneToday: doneToday,
        dueSince: today, next: doneToday ? shiftDateDays(today, 1) : today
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
        next: met ? nextMonday : today,
        weekDone: Math.min(doneWeek, sc.n), weekTarget: sc.n
      });
    }

    /* everyN / monthly：按排程窗逐段核对，找到第一个还没被完成记录覆盖的排程日 */
    let occ = anchor;
    let guard = 0;
    while (occ <= today && guard++ < 20000) {
      const nxt = nextOccurrence(occ, sc, anchorDay);
      let covered = false;
      for (const d in lg) {
        if (!doneOn(d)) continue;
        if (d >= occ && d < nxt && d <= today) { covered = true; break; }
      }
      if (!covered) {
        return Object.assign({}, base, {
          state: occ < today ? "overdue" : "due",
          due: true, overdue: occ < today, doneToday: false,
          dueSince: occ, next: occ
        });
      }
      occ = nxt;
    }
    const doneToday = doneOn(today);
    return Object.assign({}, base, {
      state: doneToday ? "done" : "rest",
      due: false, overdue: false, doneToday: doneToday,
      next: occ
    });
  }
  /* 日历用：某天是否是周期任务的「应做/排程日」（周 N 次的口径：当天之前本周完成 < N 才亮） */
  function isScheduledOn(t, ymd, logs) {
    const sc = taskSchedule(t);
    if (sc.type === "none" || !isValidDate(ymd)) return false;
    const anchor = anchorOf(t, ymd);
    if (!anchor || ymd < anchor) return false;
    if (sc.type === "daily") return true;
    if (sc.type === "everyN") return daysBetween(anchor, ymd) % sc.n === 0;
    if (sc.type === "monthly") {
      const a = parseYmd(anchor), p = parseYmd(ymd);
      if (!a || !p) return false;
      const diff = (p.y - a.y) * 12 + (p.m - a.m);
      if (diff < 0 || diff % sc.n !== 0) return false;
      return p.d === Math.min(a.d, daysInMonth(p.y, p.m));
    }
    /* weekly */
    const ws = weekStartMon(ymd);
    let done = 0;
    const lg = (logs && typeof logs === "object") ? logs : {};
    for (let d = ws; d < ymd; d = shiftDateDays(d, 1)) if (isDoneVal(lg[d])) done++;
    return done < sc.n;
  }

  function todayTasks(tasks, today, taskLogs) {
    const logs = (taskLogs && typeof taskLogs === "object") ? taskLogs : {};
    const rows = [];
    (Array.isArray(tasks) ? tasks : []).forEach((t) => {
      if (!t) return;
      if (isRecurring(t)) {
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
    taskSchedule, scheduleLabel, isRecurring, isRecurringActive, anchorOf, recurState, isScheduledOn, recurringRest, recurringDoneToday,
    daysBetween, weekStartMon, shiftDateDays
  };
  global.Tasks = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.tasks", ["core.rules"], api);
})(typeof window !== "undefined" ? window : globalThis);