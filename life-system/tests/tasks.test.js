"use strict";

const assert = require("node:assert/strict");
const Tasks = require("../js/domain/tasks.js");

const legacy = [
  { id: "a-inbox", title: "收件", status: "inbox", source: "manual", note: "n" },
  { id: "a-next", title: "行动", status: "next", dueDate: "2026-10-30", source: "goal", sourceId: "g1" },
  { id: "a-done", title: "完成", status: "done", completedAt: "2026-10-20" },
  { id: "a-arch", title: "归档", status: "archived" }
];
const migrated = Tasks.migrateActions(legacy, [], "default");
assert.deepEqual(migrated.map(t => t.status), ["inbox", "todo", "done", "archived"]);
assert.equal(migrated[1].listId, "default");
assert.equal(migrated[1].sourceId, "g1");
assert.equal(migrated[0].note, "n");
assert.deepEqual(Tasks.migrateActions(legacy, migrated, "default"), migrated);
assert.equal(Tasks.inWeekRange("2026-10-25", "2026-10-25", 2), true);
assert.equal(Tasks.inWeekRange("2026-11-08", "2026-10-25", 2), false);
assert.equal(Tasks.weekStart("2026-10-25"), "2026-10-25");
assert.equal(Tasks.weekStart("2026-10-26"), "2026-10-25");
assert.deepEqual(Tasks.todayTasks([{id:"later",status:"todo",dueDate:"2026-11-01"},{id:"none",status:"todo",dueDate:""},{id:"inbox",status:"inbox"},{id:"overdue",status:"todo",dueDate:"2026-10-20"}],"2026-10-27").map(t=>t.id), ["overdue","none"]);
/* ---- 看板（任务工作台第三视图）：三列 待办/进行中/已完成，inbox 并入待办列 ---- */
assert.deepEqual(Tasks.BOARD_COLUMNS.map(c => c.key), ["todo", "doing", "done"]);
assert.equal(Tasks.boardColumnOf({ status: "inbox" }), "todo");
assert.equal(Tasks.boardColumnOf({ status: "todo" }), "todo");
assert.equal(Tasks.boardColumnOf({ status: "doing" }), "doing");
assert.equal(Tasks.boardColumnOf({ status: "done" }), "done");
assert.equal(Tasks.isOpenStatus("doing"), true);
assert.equal(Tasks.isOpenStatus("todo"), true);
assert.equal(Tasks.isOpenStatus("inbox"), false);
assert.deepEqual(Tasks.todayTasks([
  { id: "d", status: "doing", dueDate: "2026-10-27" },
  { id: "i", status: "inbox", dueDate: "2026-10-27" },
  { id: "x", status: "doing", dueDate: "" }
], "2026-10-27").map(t => t.id), ["d", "x"], "进行中算今日任务（无日期也算），inbox 不算");

const sample = [
  { id: "a", status: "todo", listId: "L", sortOrder: 2 },
  { id: "b", status: "inbox", listId: "L", sortOrder: 1 },
  { id: "c", status: "doing", listId: "L", sortOrder: 0 },
  { id: "d", status: "done", listId: "L", completedAt: "2026-10-20" },
  { id: "e", status: "done", listId: "L", completedAt: "2026-10-25" },
  { id: "f", status: "archived", listId: "L" },
  { id: "g", status: "todo", listId: "other" }
];
const cols = Tasks.boardColumns(sample, "L", "2026-10-27");
assert.deepEqual(cols.map(c => c.key), ["todo", "doing", "done"]);
assert.deepEqual(cols[0].tasks.map(t => t.id), ["b", "a"], "待办列按 sortOrder，inbox 并入待办列");
assert.deepEqual(cols[1].tasks.map(t => t.id), ["c"]);
assert.deepEqual(cols[2].tasks.map(t => t.id), ["e", "d"], "已完成列按 completedAt 倒序");
assert.deepEqual(Tasks.boardColumns(sample, "done", "2026-10-27")[2].tasks.map(t => t.id), ["e", "d"]);
assert.deepEqual(Tasks.boardColumns(sample, "inbox", "2026-10-27")[0].tasks.map(t => t.id), ["b"]);
assert.deepEqual(Tasks.boardColumns(sample, "today", "2026-10-27").map(c => c.tasks.length), [0, 0, 0]);
assert.deepEqual(Tasks.boardColumns(sample, "other", "2026-10-27")[0].tasks.map(t => t.id), ["g"]);
/* 行动中心看板：all = 全部未归档任务（跨清单，inbox 并入待办列，已完成列同规则） */
const allCols = Tasks.boardColumns(sample, "all", "2026-10-27");
assert.deepEqual(allCols.map(c => c.key), ["todo", "doing", "done"]);
assert.deepEqual(allCols[0].tasks.map(t => t.id), ["g", "b", "a"]);
assert.deepEqual(allCols[1].tasks.map(t => t.id), ["c"]);
assert.deepEqual(allCols[2].tasks.map(t => t.id), ["e", "d"]);
assert.ok(!allCols.flatMap(c => c.tasks).some(t => t.id === "f"), "归档任务不上看板");
assert.deepEqual(Tasks.sortBoardColumn([{ id: "1", sortOrder: 2 }, { id: "2", sortOrder: 0 }], "todo").map(t => t.id), ["2", "1"]);
console.log("tasks tests passed");
