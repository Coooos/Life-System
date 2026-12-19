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

/* ---- 任务周期排程：每天 / 每 N 天 / 每周 N 次 / 每月（与习惯排程同构 + 固定日） ---- */
assert.equal(Tasks.isRecurring({ id: "old", title: "旧任务" }), false, "老任务缺 schedType → 单次");
assert.deepEqual(Tasks.taskSchedule({ schedType: "nope" }), { type: "none", n: 0 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "daily", schedN: 9 }), { type: "daily", n: 1 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "everyN", schedN: 1 }), { type: "everyN", n: 2 }, "每 N 天最小 2");
assert.deepEqual(Tasks.taskSchedule({ schedType: "everyN", schedN: 9999 }), { type: "everyN", n: 365 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "weekly", schedN: 9 }), { type: "weekly", n: 7 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "weekly", schedN: 0 }), { type: "weekly", n: 1 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "monthly", schedN: 13 }), { type: "monthly", n: 12 });
assert.equal(Tasks.scheduleLabel({ schedType: "none" }), "单次");
assert.equal(Tasks.scheduleLabel({ schedType: "daily" }), "每天");
assert.equal(Tasks.scheduleLabel({ schedType: "everyN", schedN: 2 }), "隔天");
assert.equal(Tasks.scheduleLabel({ schedType: "everyN", schedN: 30 }), "每 30 天");
assert.equal(Tasks.scheduleLabel({ schedType: "weekly", schedN: 1 }), "每周 1 次");
assert.equal(Tasks.scheduleLabel({ schedType: "monthly", schedN: 1, dueDate: "2026-12-19" }, "2026-12-19"), "每月 19 日");
assert.equal(Tasks.scheduleLabel({ schedType: "monthly", schedN: 2, dueDate: "2026-12-19" }, "2026-12-19"), "每 2 个月 19 日");

/* 每天：只看今天有没有完成，明天自动回来 */
const dailyT = { id: "d1", schedType: "daily", dueDate: "2026-12-19", active: true, status: "todo" };
assert.equal(Tasks.recurState(dailyT, {}, "2026-12-18").state, "rest", "锚点前还没开始");
assert.equal(Tasks.recurState(dailyT, {}, "2026-12-19").state, "due");
assert.equal(Tasks.recurState(dailyT, { "2026-12-19": true }, "2026-12-19").state, "done");
assert.equal(Tasks.recurState(dailyT, { "2026-12-19": true }, "2026-12-20").state, "due", "第二天重新到期");
assert.equal(Tasks.recurState(dailyT, { "2026-12-19": true }, "2026-12-20").doneToday, false);

/* 每周 N 次：周一起算，打满后本周剩余天「今日无需」 */
const weeklyT = { id: "w1", schedType: "weekly", schedN: 2, dueDate: "2026-12-14", active: true, status: "todo" };
assert.equal(Tasks.recurState(weeklyT, {}, "2026-12-15").state, "due");
assert.deepEqual(
  [Tasks.recurState(weeklyT, { "2026-12-15": true }, "2026-12-15").state,
   Tasks.recurState(weeklyT, { "2026-12-15": true }, "2026-12-15").weekDone], ["done", 1]);
let wst = Tasks.recurState(weeklyT, { "2026-12-15": true }, "2026-12-16");
assert.equal(wst.state, "due", "还差 1 次");
assert.equal(wst.weekDone, 1);
assert.equal(wst.weekTarget, 2);
assert.equal(Tasks.recurState(weeklyT, { "2026-12-15": true, "2026-12-16": true }, "2026-12-16").state, "done");
wst = Tasks.recurState(weeklyT, { "2026-12-15": true, "2026-12-16": true }, "2026-12-20");
assert.equal(wst.state, "rest", "本周（周日）已打满");
assert.equal(wst.next, "2026-12-21");
assert.equal(Tasks.recurState(weeklyT, { "2026-12-15": true, "2026-12-16": true }, "2026-12-21").state, "due", "下周一重新开始");

/* 每 N 天：过期未做会一直留着（overdue），补做后下一次仍按固定锚点周期 */
const everyT = { id: "e1", schedType: "everyN", schedN: 30, dueDate: "2026-12-19", active: true, status: "todo" };
assert.equal(Tasks.recurState(everyT, {}, "2026-12-18").state, "rest");
assert.equal(Tasks.recurState(everyT, {}, "2026-12-19").state, "due");
let est = Tasks.recurState(everyT, {}, "2026-12-25");
assert.equal(est.state, "overdue");
assert.equal(est.overdue, true);
assert.equal(est.dueSince, "2026-12-19");
est = Tasks.recurState(everyT, { "2026-12-25": true }, "2026-12-25");
assert.equal(est.state, "done", "过期后补做覆盖这一期");
assert.equal(est.next, "2027-01-18", "30 天后：12-19 + 30 = 01-18");
assert.equal(Tasks.recurState(everyT, { "2026-12-25": true }, "2027-01-17").state, "rest");
assert.equal(Tasks.recurState(everyT, { "2026-12-25": true }, "2027-01-18").state, "due");
assert.equal(Tasks.isScheduledOn(everyT, "2027-01-18", { "2026-12-25": true }), true);
assert.equal(Tasks.isScheduledOn(everyT, "2027-01-19", { "2026-12-25": true }), false);

/* 每月：按锚点日号重复；月末自动截断到当月最后一天 */
const monthlyT = { id: "m1", schedType: "monthly", schedN: 1, dueDate: "2026-12-19", active: true, status: "todo" };
assert.equal(Tasks.scheduleLabel(monthlyT, "2026-12-19"), "每月 19 日");
assert.equal(Tasks.recurState(monthlyT, {}, "2026-12-19").state, "due");
assert.equal(Tasks.recurState(monthlyT, {}, "2026-12-20").state, "overdue");
est = Tasks.recurState(monthlyT, { "2026-12-21": true }, "2026-12-21");
assert.equal(est.state, "done");
assert.equal(est.next, "2027-01-19");
assert.equal(Tasks.recurState(monthlyT, { "2026-12-21": true }, "2027-01-18").state, "rest");
assert.equal(Tasks.recurState(monthlyT, { "2026-12-21": true }, "2027-01-19").state, "due");
assert.equal(Tasks.isScheduledOn(monthlyT, "2027-01-19", {}), true);
assert.equal(Tasks.isScheduledOn(monthlyT, "2027-01-20", {}), false);
const monthEndT = { id: "m2", schedType: "monthly", schedN: 1, dueDate: "2027-01-31", active: true, status: "todo" };
assert.equal(Tasks.recurState(monthEndT, { "2027-01-31": true }, "2027-02-28").state, "due", "1 月 31 日做完 → 2 月 28 日到期（月末截断）");
est = Tasks.recurState(monthEndT, { "2027-01-31": true, "2027-02-28": true }, "2027-02-28");
assert.equal(est.state, "done");
assert.equal(est.next, "2027-03-31");
assert.equal(Tasks.recurState(monthEndT, { "2027-01-31": true }, "2027-03-01").state, "overdue", "2 月这一期没做会留到 3 月");
assert.equal(Tasks.isScheduledOn(monthEndT, "2027-02-28", {}), true);
assert.equal(Tasks.isScheduledOn(monthEndT, "2027-03-31", {}), true);

/* 生命周期：停用（active=false）/ 归档（status=archived）都不出现；单次任务转周期后不丢 */
assert.equal(Tasks.isRecurringActive({ schedType: "daily", status: "todo", active: true }), true);
assert.equal(Tasks.isRecurringActive({ schedType: "daily", status: "todo", active: false }), false);
assert.equal(Tasks.isRecurringActive({ schedType: "daily", status: "archived", active: true }), false);
assert.equal(Tasks.isRecurringActive({ schedType: "daily", status: "done", active: true }), false);
assert.equal(Tasks.isRecurringActive({ status: "todo" }), false, "单次任务不算周期任务");

/* 今日任务：单次到期 + 周期到期/过期的合并排序；今日无需 / 已完成 / 暂停 / 归档不进 */
const mix = [
  { id: "once-today", title: "今天单次", status: "todo", dueDate: "2026-12-19", sortOrder: 5 },
  { id: "once-later", title: "以后", status: "todo", dueDate: "2026-12-25", sortOrder: 0 },
  { id: "rec-daily", title: "每天", status: "todo", schedType: "daily", schedN: 1, dueDate: "2026-12-19", active: true, sortOrder: 2 },
  { id: "rec-monthly", title: "理发", status: "todo", schedType: "monthly", schedN: 1, dueDate: "2026-11-19", active: true, sortOrder: 1 },
  { id: "rec-rest", title: "每周电话", status: "todo", schedType: "weekly", schedN: 1, dueDate: "2026-12-19", active: true, sortOrder: 3 },
  { id: "rec-paused", title: "暂停", status: "todo", schedType: "daily", schedN: 1, dueDate: "2026-12-19", active: false, sortOrder: 4 },
  { id: "rec-arch", title: "归档", status: "archived", schedType: "daily", schedN: 1, dueDate: "2026-12-19", active: true, sortOrder: 6 }
];
const mixLogs = { "rec-rest": { "2026-12-19": true }, "rec-daily": {} };
assert.deepEqual(Tasks.todayTasks(mix, "2026-12-19", mixLogs).map(t => t.id), ["rec-monthly", "rec-daily", "once-today"], "过期周期任务排最前；已完成的每周任务不出现");
assert.deepEqual(Tasks.recurringRest(mix, mixLogs, "2026-12-19").map(t => t.id), [], "今天已完成的不算今日无需");
assert.deepEqual(Tasks.recurringRest(mix, mixLogs, "2026-12-20").map(t => t.id), ["rec-rest"], "每周已打满 → 次日今日无需");
assert.deepEqual(Tasks.recurringDoneToday(mix, mixLogs, "2026-12-19").map(t => t.id), ["rec-rest"]);
assert.equal(Tasks.isScheduledOn(mix[4], "2026-12-19", mixLogs["rec-rest"]), true, "完成当天（12-19）原本是应做日");
assert.equal(Tasks.isScheduledOn(mix[4], "2026-12-20", mixLogs["rec-rest"]), false, "本周打满后日历不再显示应做");
assert.equal(Tasks.isScheduledOn(mix[4], "2026-12-21", mixLogs["rec-rest"]), true, "下周一重新应做");

console.log("tasks tests passed");
