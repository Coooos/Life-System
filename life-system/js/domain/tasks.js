(function (global) {
  "use strict";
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
  function todayTasks(tasks, today) {
    return (Array.isArray(tasks) ? tasks : []).filter(t => t && isOpenStatus(t.status) && (!t.dueDate || t.dueDate <= today))
      .slice().sort((a,b) => {
        const ad = a.dueDate || "9999-99-99", bd = b.dueDate || "9999-99-99";
        const ao = a.dueDate && a.dueDate < today ? 0 : 1, bo = b.dueDate && b.dueDate < today ? 0 : 1;
        return (ao-bo) || ad.localeCompare(bd) || ((Number(a.sortOrder)||0)-(Number(b.sortOrder)||0));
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
  const api = { migrateActions, weekStart, inWeekRange, todayTasks, isOpenStatus, BOARD_COLUMNS, boardColumnOf, boardSource, sortBoardColumn, boardColumns };
  global.Tasks = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.tasks", [], api);
})(typeof window !== "undefined" ? window : globalThis);
