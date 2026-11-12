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
  function todayTasks(tasks, today) {
    return (Array.isArray(tasks) ? tasks : []).filter(t => t && t.status === "todo" && (!t.dueDate || t.dueDate <= today))
      .slice().sort((a,b) => {
        const ad = a.dueDate || "9999-99-99", bd = b.dueDate || "9999-99-99";
        const ao = a.dueDate && a.dueDate < today ? 0 : 1, bo = b.dueDate && b.dueDate < today ? 0 : 1;
        return (ao-bo) || ad.localeCompare(bd) || ((Number(a.sortOrder)||0)-(Number(b.sortOrder)||0));
      });
  }
  const api = { migrateActions, weekStart, inWeekRange, todayTasks };
  global.Tasks = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof LS !== "undefined" && LS.register) LS.register("domain.tasks", [], api);
})(typeof window !== "undefined" ? window : globalThis);
