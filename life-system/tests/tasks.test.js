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

/* ---- 任务周期排程：每天 / 每 N 天 / 每周 N 次 / 每周几 / 每月几号 ---- */
assert.equal(Tasks.isRecurring({ id: "old", title: "旧任务" }), false, "老任务缺 schedType → 单次");
assert.deepEqual(Tasks.taskSchedule({ schedType: "nope" }), { type: "none", n: 0 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "daily", schedN: 9 }), { type: "daily", n: 1 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "everyN", schedN: 1 }), { type: "everyN", n: 2 }, "每 N 天最小 2");
assert.deepEqual(Tasks.taskSchedule({ schedType: "everyN", schedN: 9999 }), { type: "everyN", n: 365 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "weekly", schedN: 9 }), { type: "weekly", n: 7 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "weekly", schedN: 0 }), { type: "weekly", n: 1 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "weeklyOn" }), { type: "weeklyOn", n: 3 }, "每周几默认周三");
assert.deepEqual(Tasks.taskSchedule({ schedType: "weeklyOn", schedN: 9 }), { type: "weeklyOn", n: 7 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "weeklyOn", schedN: 0 }), { type: "weeklyOn", n: 1 });
assert.deepEqual(Tasks.taskSchedule({ schedType: "monthly", schedN: 13 }), { type: "monthly", n: 12 });
assert.equal(Tasks.scheduleLabel({ schedType: "none" }), "单次");
assert.equal(Tasks.scheduleLabel({ schedType: "daily" }), "每天");
assert.equal(Tasks.scheduleLabel({ schedType: "everyN", schedN: 2 }), "隔天");
assert.equal(Tasks.scheduleLabel({ schedType: "everyN", schedN: 30 }), "每 30 天");
assert.equal(Tasks.scheduleLabel({ schedType: "weekly", schedN: 1 }), "每周 1 次");
assert.equal(Tasks.scheduleLabel({ schedType: "weeklyOn", schedN: 3 }), "每周三");
assert.equal(Tasks.scheduleLabel({ schedType: "weeklyOn", schedN: 7 }), "每周日");
assert.equal(Tasks.scheduleLabel({ schedType: "monthly", schedN: 1, dueDate: "2026-12-19" }, "2026-12-19"), "每月 19 日");
assert.equal(Tasks.scheduleLabel({ schedType: "monthly", schedN: 2, dueDate: "2026-12-19" }, "2026-12-19"), "每 2 个月 19 日");
assert.equal(Tasks.weekdayOf("2026-12-19"), 6, "2026-12-19 是周六");
assert.equal(Tasks.weekdayName(3), "周三");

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

/* 每周几（对齐滴答清单）：只在指定的星期几当天出现，其他日子完全休息；错过不补 */
const weeklyOnT = { id: "wo1", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-19", active: true, status: "todo" }; // 周六起始，每周三
let wost = Tasks.recurState(weeklyOnT, {}, "2026-12-19");
assert.deepEqual([wost.state, wost.due, wost.next], ["rest", false, "2026-12-23"], "起始日（周六）不显示，下次周三 12-23");
assert.equal(Tasks.recurState(weeklyOnT, {}, "2026-12-22").state, "rest", "周二不显示");
wost = Tasks.recurState(weeklyOnT, {}, "2026-12-23");
assert.deepEqual([wost.state, wost.due, wost.overdue], ["due", true, false], "周三当天出现");
wost = Tasks.recurState(weeklyOnT, { "2026-12-23": true }, "2026-12-23");
assert.deepEqual([wost.state, wost.doneToday, wost.next], ["done", true, "2026-12-30"], "周三当天完成");
wost = Tasks.recurState(weeklyOnT, { "2026-12-23": true }, "2026-12-24");
assert.deepEqual([wost.state, wost.due, wost.next], ["rest", false, "2026-12-30"], "周四不显示，不会因为周三没做/做了而变化");
assert.equal(Tasks.recurState(weeklyOnT, {}, "2026-12-24").state, "rest", "错过周三也不留到周四");
assert.equal(Tasks.recurState(weeklyOnT, {}, "2026-12-30").state, "due", "下周三照常出现（错过不累积）");
assert.equal(Tasks.recurState(weeklyOnT, { "2026-12-23": true }, "2026-12-30").state, "due", "上周做过不影响本周三");
assert.equal(Tasks.isScheduledOn(weeklyOnT, "2026-12-16", {}), false, "锚点之前的周三不算");
assert.equal(Tasks.isScheduledOn(weeklyOnT, "2026-12-23", {}), true);
assert.equal(Tasks.isScheduledOn(weeklyOnT, "2026-12-24", {}), false);
assert.equal(Tasks.isScheduledOn(weeklyOnT, "2026-12-30", {}), true);
const futureOnT = { id: "wo2", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-25", active: true, status: "todo" }; // 周五开始
assert.equal(Tasks.recurState(futureOnT, {}, "2026-12-24").next, "2026-12-30", "起始日在周五 → 第一个周三取 12-30");

/* 每 N 天：只在排程日当天出现，错过不补、不留 overdue；补做也不从完成日重算 */
const everyT = { id: "e1", schedType: "everyN", schedN: 30, dueDate: "2026-12-19", active: true, status: "todo" };
assert.equal(Tasks.recurState(everyT, {}, "2026-12-18").state, "rest");
assert.equal(Tasks.recurState(everyT, {}, "2026-12-19").state, "due");
let est = Tasks.recurState(everyT, {}, "2026-12-20");
assert.deepEqual([est.state, est.due, est.overdue, est.next], ["rest", false, false, "2027-01-18"], "12-20 不再显示，直接等 01-18");
assert.equal(Tasks.recurState(everyT, {}, "2026-12-25").state, "rest", "12-25 不显示（不是排程日）");
assert.equal(Tasks.recurState(everyT, { "2026-12-25": true }, "2027-01-18").state, "due", "非排程日的记录不覆盖下一期");
est = Tasks.recurState(everyT, { "2027-01-18": true }, "2027-01-18");
assert.deepEqual([est.state, est.next], ["done", "2027-02-17"], "排程日当天完成 → 下一次 30 天后");
assert.deepEqual([Tasks.recurState(everyT, {}, "2027-01-17").state, Tasks.recurState(everyT, {}, "2027-01-17").next], ["rest", "2027-01-18"]);
assert.equal(Tasks.recurState(everyT, {}, "2027-01-18").state, "due");
assert.equal(Tasks.isScheduledOn(everyT, "2027-01-18", {}), true);
assert.equal(Tasks.isScheduledOn(everyT, "2027-01-19", {}), false);

/* 每月几号（对齐滴答清单）：只在当天出现，20 号看不到；错过不补到下一月；月末自动截断 */
const monthlyT = { id: "m1", schedType: "monthly", schedN: 1, dueDate: "2026-12-19", active: true, status: "todo" };
assert.equal(Tasks.scheduleLabel(monthlyT, "2026-12-19"), "每月 19 日");
assert.deepEqual([Tasks.recurState(monthlyT, {}, "2026-12-17").state, Tasks.recurState(monthlyT, {}, "2026-12-17").next], ["rest", "2026-12-19"], "17 号不显示");
assert.equal(Tasks.recurState(monthlyT, {}, "2026-12-18").state, "rest", "18 号不显示");
assert.equal(Tasks.recurState(monthlyT, {}, "2026-12-19").state, "due", "19 号当天显示");
est = Tasks.recurState(monthlyT, { "2026-12-19": true }, "2026-12-19");
assert.deepEqual([est.state, est.doneToday, est.next], ["done", true, "2027-01-19"]);
est = Tasks.recurState(monthlyT, {}, "2026-12-20");
assert.deepEqual([est.state, est.due, est.overdue, est.next], ["rest", false, false, "2027-01-19"], "20 号绝对看不到，不留逾期，直接等 1 月 19 日");
assert.equal(Tasks.recurState(monthlyT, {}, "2027-01-18").state, "rest");
assert.equal(Tasks.recurState(monthlyT, {}, "2027-01-19").state, "due", "下个月 19 号照常出现");
assert.equal(Tasks.recurState(monthlyT, { "2026-12-21": true }, "2027-01-19").state, "due", "非当天的记录不算完成");
assert.equal(Tasks.isScheduledOn(monthlyT, "2027-01-19", {}), true);
assert.equal(Tasks.isScheduledOn(monthlyT, "2027-01-20", {}), false);
const monthEndT = { id: "m2", schedType: "monthly", schedN: 1, dueDate: "2027-01-31", active: true, status: "todo" };
assert.deepEqual([Tasks.recurState(monthEndT, {}, "2027-02-27").state, Tasks.recurState(monthEndT, {}, "2027-02-27").next], ["rest", "2027-02-28"]);
assert.equal(Tasks.recurState(monthEndT, { "2027-01-31": true }, "2027-02-28").state, "due", "1 月 31 日做完 → 2 月 28 日到期（月末截断）");
est = Tasks.recurState(monthEndT, { "2027-01-31": true, "2027-02-28": true }, "2027-02-28");
assert.deepEqual([est.state, est.next], ["done", "2027-03-31"]);
est = Tasks.recurState(monthEndT, { "2027-01-31": true }, "2027-03-01");
assert.deepEqual([est.state, est.due, est.next], ["rest", false, "2027-03-31"], "2 月这一期没做也不会留到 3 月 1 日");
assert.equal(Tasks.recurState(monthEndT, { "2027-01-31": true }, "2027-03-31").state, "due", "3 月 31 日照常出现");
assert.equal(Tasks.isScheduledOn(monthEndT, "2027-02-28", {}), true);
assert.equal(Tasks.isScheduledOn(monthEndT, "2027-03-01", {}), false);
assert.equal(Tasks.isScheduledOn(monthEndT, "2027-03-31", {}), true);
const biMonthlyT = { id: "m3", schedType: "monthly", schedN: 2, dueDate: "2026-12-19", active: true, status: "todo" };
assert.deepEqual([Tasks.recurState(biMonthlyT, {}, "2027-01-19").state, Tasks.recurState(biMonthlyT, {}, "2027-01-19").next], ["rest", "2027-02-19"], "每 2 个月：中间那个月不显示");
assert.equal(Tasks.recurState(biMonthlyT, {}, "2027-02-19").state, "due");

/* 生命周期：停用（active=false）/ 归档（status=archived）都不出现；
   脏状态 done / inbox / doing 不再让周期任务从所有列表消失（读侧按启用处理），由 normalizeRecurringStatus 纠正 */
assert.equal(Tasks.isRecurringActive({ schedType: "daily", status: "todo", active: true }), true);
assert.equal(Tasks.isRecurringActive({ schedType: "daily", status: "todo", active: false }), false);
assert.equal(Tasks.isRecurringActive({ schedType: "daily", status: "archived", active: true }), false);
assert.equal(Tasks.isRecurringActive({ schedType: "daily", status: "done", active: true }), true, "脏状态 done 不再让周期任务消失");
assert.equal(Tasks.isRecurringActive({ schedType: "daily", status: "inbox", active: true }), true);
assert.equal(Tasks.isRecurringActive({ schedType: "daily", status: "doing", active: true }), true);
assert.equal(Tasks.isRecurringActive({ status: "todo" }), false, "单次任务不算周期任务");

/* 状态不变量：周期任务只允许 todo / archived；其余（done / inbox / doing）纠正为 todo 并清 completedAt，单次任务不动 */
assert.deepEqual(Tasks.RECURRING_STATUSES, ["todo", "archived"]);
assert.equal(Tasks.isRecurringStatusValid({ schedType: "daily", status: "todo" }), true);
assert.equal(Tasks.isRecurringStatusValid({ schedType: "daily", status: "archived" }), true);
assert.equal(Tasks.isRecurringStatusValid({ schedType: "daily", status: "done" }), false);
assert.equal(Tasks.isRecurringStatusValid({ schedType: "daily", status: "inbox" }), false);
assert.equal(Tasks.isRecurringStatusValid({ schedType: "daily", status: "doing" }), false);
assert.equal(Tasks.isRecurringStatusValid({ status: "done", completedAt: "2026-12-19" }), true, "单次任务的 done 是合法的");
const dirty = [
  { id: "ok-rec", schedType: "daily", status: "todo", active: true },
  { id: "arch-rec", schedType: "weekly", status: "archived", active: true },
  { id: "done-rec", schedType: "weeklyOn", schedN: 3, status: "done", completedAt: "2026-12-19", active: true, dueDate: "2026-12-19" },
  { id: "inbox-rec", schedType: "monthly", schedN: 1, status: "inbox", active: true, dueDate: "2026-12-19" },
  { id: "doing-rec", schedType: "everyN", schedN: 3, status: "doing", active: true, dueDate: "2026-12-19" },
  { id: "done-once", status: "done", completedAt: "2026-12-19" }
];
const healedOnce = Tasks.normalizeRecurringStatus(dirty);
assert.deepEqual(healedOnce.fixed, ["done-rec", "inbox-rec", "doing-rec"]);
assert.deepEqual(healedOnce.tasks.map(t => t.status), ["todo", "archived", "todo", "todo", "todo", "done"]);
assert.equal(healedOnce.tasks[2].completedAt, "", "纠正时清掉 completedAt");
assert.equal(healedOnce.tasks[2].schedType, "weeklyOn", "排程字段不动");
assert.equal(healedOnce.tasks[5].completedAt, "2026-12-19", "单次任务的完成时间不动");
assert.equal(dirty[2].status, "done", "原数组与原对象不被改写");
assert.deepEqual(Tasks.normalizeRecurringStatus(healedOnce.tasks).fixed, [], "幂等：再跑一次没有可修的");
/* 黑洞回归：脏 done 的每周三任务，周三必须在今日任务里，非排程日进 rest，日历照常显示 */
const dirtyWed = { id: "dw", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-19", status: "done", active: true };
assert.deepEqual(Tasks.todayTasks([dirtyWed], "2026-12-23", {}).map(t => t.id), ["dw"], "脏 done 不再让任务从今日列表消失");
assert.deepEqual(Tasks.recurringRest([dirtyWed], {}, "2026-12-24").map(t => t.id), ["dw"]);
assert.equal(Tasks.isScheduledOn(dirtyWed, "2026-12-23", {}), true);

/* 完成闸门 recurringCompleteBlock：已归档 / 已暂停的周期任务不接受新的完成记录；固定日非排程日 / weekly 打满 → rest */
const gateDaily = { id: "g-daily", schedType: "daily", schedN: 1, dueDate: "2026-12-19", active: true, status: "todo" };
const gatePaused = { id: "g-paused", schedType: "daily", schedN: 1, dueDate: "2026-12-19", active: false, status: "todo" };
const gateArchived = { id: "g-arch", schedType: "daily", schedN: 1, dueDate: "2026-12-19", active: true, status: "archived" };
const gateArchivedPaused = { id: "g-arch-paused", schedType: "daily", schedN: 1, dueDate: "2026-12-19", active: false, status: "archived" };
const gateMonthly = { id: "g-monthly", schedType: "monthly", schedN: 1, dueDate: "2026-12-19", active: true, status: "todo" };
const gateWeekly = { id: "g-weekly", schedType: "weekly", schedN: 1, dueDate: "2026-12-15", active: true, status: "todo" };
assert.equal(Tasks.recurringCompleteBlock(gateDaily, {}, "2026-12-19"), null, "启用中且今天应做 → 可以完成");
assert.equal(Tasks.recurringCompleteBlock(gateDaily, { "2026-12-19": true }, "2026-12-19"), null, "今天已完成再点（幂等）不拦");
assert.deepEqual(Tasks.recurringCompleteBlock(gatePaused, {}, "2026-12-19"), { code: "paused", next: "" }, "已暂停 → 不能记完成");
assert.deepEqual(Tasks.recurringCompleteBlock(gateArchived, {}, "2026-12-19"), { code: "archived", next: "" }, "已归档 → 不能记完成");
assert.equal(Tasks.recurringCompleteBlock(gateArchivedPaused, {}, "2026-12-19").code, "archived", "又归档又暂停 → 按归档报");
assert.deepEqual(Tasks.recurringCompleteBlock(gateMonthly, {}, "2026-12-20"), { code: "rest", next: "2027-01-19" }, "固定日非排程日 → rest + 下次日期");
assert.equal(Tasks.recurringCompleteBlock(gateMonthly, {}, "2026-12-19"), null);
assert.equal(Tasks.recurringCompleteBlock(gateWeekly, { "2026-12-15": true }, "2026-12-19").code, "rest", "weekly 本周已打满 → rest");
assert.equal(Tasks.recurringCompleteBlock(gateWeekly, { "2026-12-15": true }, "2026-12-21"), null, "下周一重新可做");
assert.equal(Tasks.recurringCompleteBlock({ id: "once", status: "todo", schedType: "none" }, {}, "2026-12-19"), null, "单次任务不走这个闸");
assert.equal(Tasks.recurringCompleteBlock(null, {}, "2026-12-19"), null);
/* 与今日列表口径一致：暂停 / 归档的任务既不在今日任务里，也不能被记完成 */
const gateMix = [gateDaily, gatePaused, gateArchived];
assert.deepEqual(Tasks.todayTasks(gateMix, "2026-12-19", {}).map(t => t.id), ["g-daily"]);
assert.deepEqual(gateMix.filter(t => Tasks.recurringCompleteBlock(t, {}, "2026-12-19") === null).map(t => t.id), ["g-daily"]);
/* 暂停 / 归档期间今天的日志不会被「补记」：完成只认启用中的任务，recurState 本身仍是纯排程语义（不看生命周期） */
assert.equal(Tasks.recurState(gatePaused, {}, "2026-12-19").state, "due", "recurState 只是排程状态，不掺生命周期");
assert.equal(Tasks.recurringDoneToday([gatePaused, gateArchived], { "g-paused": { "2026-12-19": true }, "g-arch": { "2026-12-19": true } }, "2026-12-19").length, 0, "暂停 / 归档的不进今日已完成");

/* 今日任务：单次到期 + 周期当天合并排序；固定日非排程日 / 今日无需 / 已完成 / 暂停 / 归档不进 */
const mix = [
  { id: "once-today", title: "今天单次", status: "todo", dueDate: "2026-12-19", sortOrder: 5 },
  { id: "once-later", title: "以后", status: "todo", dueDate: "2026-12-25", sortOrder: 0 },
  { id: "rec-daily", title: "每天", status: "todo", schedType: "daily", schedN: 1, dueDate: "2026-12-19", active: true, sortOrder: 2 },
  { id: "rec-monthly", title: "理发", status: "todo", schedType: "monthly", schedN: 1, dueDate: "2026-11-19", active: true, sortOrder: 1 },
  { id: "rec-weeklydone", title: "每周电话", status: "todo", schedType: "weekly", schedN: 1, dueDate: "2026-12-19", active: true, sortOrder: 3 },
  { id: "rec-paused", title: "暂停", status: "todo", schedType: "daily", schedN: 1, dueDate: "2026-12-19", active: false, sortOrder: 4 },
  { id: "rec-arch", title: "归档", status: "archived", schedType: "daily", schedN: 1, dueDate: "2026-12-19", active: true, sortOrder: 6 }
];
const mixLogs = { "rec-weeklydone": { "2026-12-19": true }, "rec-daily": {} };
assert.deepEqual(Tasks.todayTasks(mix, "2026-12-19", mixLogs).map(t => t.id), ["rec-monthly", "rec-daily", "once-today"], "19 号：理发 + 每天 + 单次；已完成的每周任务不出现");
assert.ok(!Tasks.todayTasks(mix, "2026-12-18", mixLogs).some(t => t.id === "rec-monthly"), "18 号看不到 19 号的理发任务");
assert.ok(!Tasks.todayTasks(mix, "2026-12-20", mixLogs).some(t => t.id === "rec-monthly"), "20 号也看不到 19 号的理发任务");
assert.deepEqual(Tasks.recurringRest(mix, mixLogs, "2026-12-19").map(t => t.id), [], "今天已完成的不算今日无需");
assert.deepEqual(Tasks.recurringRest(mix, mixLogs, "2026-12-20").map(t => t.id), ["rec-monthly", "rec-weeklydone"], "20 号：理发进入 rest（UI 列表会隐藏它），每周已打满的进 rest");
assert.deepEqual(Tasks.recurringDoneToday(mix, mixLogs, "2026-12-19").map(t => t.id), ["rec-weeklydone"]);
assert.equal(Tasks.isScheduledOn(mix[4], "2026-12-19", mixLogs["rec-weeklydone"]), true, "完成当天（12-19）原本是应做日");
assert.equal(Tasks.isScheduledOn(mix[4], "2026-12-20", mixLogs["rec-weeklydone"]), false, "本周打满后日历不再显示应做");
assert.equal(Tasks.isScheduledOn(mix[4], "2026-12-21", mixLogs["rec-weeklydone"]), true, "下周一重新应做");

/* ---- P0④ 周期起始日修改守卫 anchorChangeBlock：清空 / 非法 → empty；固定日改到过去 → past；其余放行 ---- */
const anchorToday = "2026-12-20";
/* 单次任务：任意日期（含清空、过去）都不拦 */
assert.equal(Tasks.anchorChangeBlock({ id: "once", schedType: "none", dueDate: "2026-12-19" }, "", anchorToday), null, "单次任务清空日期允许");
assert.equal(Tasks.anchorChangeBlock({ id: "once", status: "todo", dueDate: "2026-12-19" }, "2026-12-01", anchorToday), null, "单次任务改到过去允许");
assert.equal(Tasks.anchorChangeBlock(null, "", anchorToday), null, "空任务不拦");
/* 周期任务：清空 / 非法日期 → empty（防止锚点静默回退 createdAt） */
for (const ty of ["monthly", "weeklyOn", "everyN", "daily", "weekly"]) {
  assert.deepEqual(Tasks.anchorChangeBlock({ id: "r", schedType: ty, schedN: 1, dueDate: "2026-12-19" }, "", anchorToday), { code: "empty" }, ty + " 周期清空起始日 → empty");
  assert.deepEqual(Tasks.anchorChangeBlock({ id: "r", schedType: ty, schedN: 1, dueDate: "2026-12-19" }, "2026-13-40", anchorToday), { code: "empty" }, ty + " 非法日期 → empty");
  assert.deepEqual(Tasks.anchorChangeBlock({ id: "r", schedType: ty, schedN: 1, dueDate: "2026-12-19" }, "not-a-date", anchorToday), { code: "empty" }, ty + " 非日期字符串 → empty");
}
/* 固定日排程（everyN / weeklyOn / monthly）：改到昨天（早于今天）→ past */
for (const ty of ["everyN", "weeklyOn", "monthly"]) {
  assert.deepEqual(Tasks.anchorChangeBlock({ id: "r", schedType: ty, schedN: 1, dueDate: "2026-11-19" }, "2026-12-19", anchorToday), { code: "past" }, ty + " 改到昨天 → past");
  assert.deepEqual(Tasks.anchorChangeBlock({ id: "r", schedType: ty, schedN: 1, dueDate: "2026-11-19" }, "2026-12-01", anchorToday), { code: "past" }, ty + " 改到更早的过去 → past");
}
/* 固定日排程：改到今天（边界，严格小于才拦）或未来 → null */
for (const ty of ["everyN", "weeklyOn", "monthly"]) {
  assert.equal(Tasks.anchorChangeBlock({ id: "r", schedType: ty, schedN: 1, dueDate: "2026-11-19" }, anchorToday, anchorToday), null, ty + " 改到今天（=== today）允许");
  assert.equal(Tasks.anchorChangeBlock({ id: "r", schedType: ty, schedN: 1, dueDate: "2026-11-19" }, "2026-12-25", anchorToday), null, ty + " 改到未来允许");
}
/* daily / weekly（每周 N 次滚动型）：任意合法日期，包括过去，都允许 */
assert.equal(Tasks.anchorChangeBlock({ id: "d", schedType: "daily", dueDate: "2026-12-19" }, "2026-12-01", anchorToday), null, "daily 改到过去允许");
assert.equal(Tasks.anchorChangeBlock({ id: "w", schedType: "weekly", schedN: 2, dueDate: "2026-12-19" }, "2026-12-01", anchorToday), null, "weekly 改到过去允许");
assert.equal(Tasks.anchorChangeBlock({ id: "d", schedType: "daily", dueDate: "2026-12-19" }, anchorToday, anchorToday), null, "daily 改到今天允许");

/* ================= P1① 结束重复：endDate + 例外（skip/move）+ 错过/未来/汇总 ================= */
const P1_TODAY = "2026-12-20";
function p1Rec(over) {
  return Object.assign({ id: "p1r", title: "周期", status: "todo", schedType: "daily", schedN: 1, dueDate: "2026-12-19", active: true }, over);
}

/* 1. endDateOf / isRecurringEnded / endDateLabel */
assert.equal(Tasks.endDateOf({ schedType: "daily", endDate: "2026-12-31" }), "2026-12-31");
assert.equal(Tasks.endDateOf({ schedType: "daily" }), "");
assert.equal(Tasks.endDateOf({ schedType: "daily", endDate: "" }), "");
assert.equal(Tasks.endDateOf({ schedType: "daily", endDate: "2026-13-01" }), "");
assert.equal(Tasks.endDateOf({ schedType: "none", endDate: "2026-12-31" }), "", "单次任务 endDate 被忽略");
assert.equal(Tasks.isRecurringEnded({ schedType: "daily", endDate: "2026-12-20" }, "2026-12-20"), false, "endDate 当天不算 ended");
assert.equal(Tasks.isRecurringEnded({ schedType: "daily", endDate: "2026-12-19" }, "2026-12-20"), true);
assert.equal(Tasks.isRecurringEnded({ schedType: "daily" }, "2026-12-20"), false);
assert.equal(Tasks.isRecurringEnded({ schedType: "none", endDate: "2026-12-19" }, "2026-12-20"), false);
assert.equal(Tasks.endDateLabel({ schedType: "daily", endDate: "2026-12-31" }, "2026-12-20"), "至 2026-12-31");
assert.equal(Tasks.endDateLabel({ schedType: "daily", endDate: "2026-12-31" }, "2027-01-01"), "已于 2026-12-31 结束");
assert.equal(Tasks.endDateLabel({ schedType: "daily" }, "2026-12-20"), "");
assert.equal(Tasks.endDateLabel({ schedType: "none", endDate: "2026-12-31" }, "2026-12-20"), "");
assert.equal(Tasks.endDateLabel({ schedType: "daily", endDate: "2026-12-31" }, "bad-date"), "至 2026-12-31", "today 非法按「至 ...」");

/* 2. endDateChangeBlock */
assert.deepEqual(Tasks.endDateChangeBlock({ schedType: "none" }, "2026-12-31", P1_TODAY), { code: "single" });
assert.equal(Tasks.endDateChangeBlock({ schedType: "none" }, "", P1_TODAY), null);
assert.equal(Tasks.endDateChangeBlock({ schedType: "none" }, null, P1_TODAY), null);
assert.equal(Tasks.endDateChangeBlock(p1Rec(), "", P1_TODAY), null);
assert.equal(Tasks.endDateChangeBlock(p1Rec(), null, P1_TODAY), null);
assert.deepEqual(Tasks.endDateChangeBlock(p1Rec(), "2026-13-01", P1_TODAY), { code: "invalid" });
assert.deepEqual(Tasks.endDateChangeBlock(p1Rec({ dueDate: "2026-12-19" }), "2026-12-10", P1_TODAY), { code: "before_anchor" });
assert.equal(Tasks.endDateChangeBlock(p1Rec({ dueDate: "2026-12-19" }), "2026-12-19", P1_TODAY), null, "等于 anchor 放行");
assert.equal(Tasks.endDateChangeBlock(p1Rec({ dueDate: "2026-12-19" }), "2026-12-25", P1_TODAY), null, "晚于 anchor 放行");
assert.deepEqual(Tasks.endDateChangeBlock(p1Rec({ dueDate: "", createdAt: "2026-12-15" }), "2026-12-10", P1_TODAY), { code: "before_anchor" }, "anchor 回退 createdAt");
assert.equal(Tasks.endDateChangeBlock(p1Rec({ dueDate: "", createdAt: "2026-12-15" }), "2026-12-15", P1_TODAY), null);
assert.equal(Tasks.endDateChangeBlock(p1Rec({ dueDate: "", createdAt: "" }), "2026-12-31", "bad"), null, "无 anchor 不拦");

/* 3. anchorChangeBlock 追加 past_end（past 优先） */
assert.deepEqual(Tasks.anchorChangeBlock(p1Rec({ schedType: "monthly", schedN: 1, dueDate: "2026-12-19", endDate: "2026-12-25" }), "2026-12-31", P1_TODAY), { code: "past_end" });
assert.deepEqual(Tasks.anchorChangeBlock(p1Rec({ schedType: "monthly", dueDate: "2026-12-19", endDate: "2026-12-31" }), "2026-12-01", P1_TODAY), { code: "past" }, "固定日 past 优先于 past_end");
assert.deepEqual(Tasks.anchorChangeBlock(p1Rec({ schedType: "daily", dueDate: "2026-12-19", endDate: "2026-12-25" }), "2026-12-31", P1_TODAY), { code: "past_end" });
assert.deepEqual(Tasks.anchorChangeBlock(p1Rec({ schedType: "weekly", schedN: 2, dueDate: "2026-12-14", endDate: "2026-12-25" }), "2026-12-31", P1_TODAY), { code: "past_end" });
assert.equal(Tasks.anchorChangeBlock(p1Rec({ schedType: "daily", dueDate: "2026-12-19", endDate: "2026-12-31" }), "2026-12-31", P1_TODAY), null, "等于 endDate 放行");
assert.equal(Tasks.anchorChangeBlock(p1Rec({ schedType: "daily", dueDate: "2026-12-19" }), "2026-12-01", P1_TODAY), null, "无 endDate 行为不变");
assert.equal(Tasks.anchorChangeBlock(p1Rec({ schedType: "monthly", dueDate: "2026-12-19" }), "2026-12-25", P1_TODAY), null);

/* 4. isScheduledOn 尊重 endDate */
assert.equal(Tasks.isScheduledOn(p1Rec({ endDate: "2026-12-20" }), "2026-12-20", {}), true, "endDate 当天仍排程");
assert.equal(Tasks.isScheduledOn(p1Rec({ endDate: "2026-12-20" }), "2026-12-21", {}), false, "endDate 之后 false");
assert.equal(Tasks.isScheduledOn(p1Rec({ endDate: "2026-12-20" }), "2026-12-19", {}), true);
assert.equal(Tasks.isScheduledOn(p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-16", endDate: "2026-12-23" }), "2026-12-23", {}), true);
assert.equal(Tasks.isScheduledOn(p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-16", endDate: "2026-12-23" }), "2026-12-30", {}), false);
assert.equal(Tasks.isScheduledOn(p1Rec({ schedType: "daily" }), "2027-01-01", {}), true, "无 endDate 不变");

/* 5. recurState：ended / 当天边界 / skip / moved / movedIn / 各排程 next 不越 endDate */
const p1EndedSt = Tasks.recurState(p1Rec({ endDate: "2026-12-19" }), {}, P1_TODAY);
assert.equal(p1EndedSt.ended, true); assert.equal(p1EndedSt.state, "none"); assert.equal(p1EndedSt.due, false); assert.equal(p1EndedSt.next, "");
const p1SameDay = Tasks.recurState(p1Rec({ endDate: "2026-12-20" }), {}, P1_TODAY);
assert.equal(p1SameDay.state, "due"); assert.equal(p1SameDay.due, true); assert.equal(p1SameDay.ended, false);
const p1SameDone = Tasks.recurState(p1Rec({ endDate: "2026-12-20" }), { "2026-12-20": true }, P1_TODAY);
assert.equal(p1SameDone.state, "done"); assert.equal(p1SameDone.next, "");
const p1SkipDaily = Tasks.recurState(p1Rec(), { "2026-12-20": "skip" }, P1_TODAY);
assert.equal(p1SkipDaily.state, "skip"); assert.equal(p1SkipDaily.skippedToday, true); assert.equal(p1SkipDaily.due, false); assert.equal(p1SkipDaily.next, "2026-12-21");
const p1MovedOut = Tasks.recurState(p1Rec(), { "2026-12-20": "moved:2026-12-22" }, P1_TODAY);
assert.equal(p1MovedOut.state, "skip"); assert.equal(p1MovedOut.skippedToday, true); assert.equal(p1MovedOut.next, "2026-12-21");
const p1MiDue = Tasks.recurState(p1Rec(), { "2026-12-18": "moved:2026-12-20" }, P1_TODAY);
assert.equal(p1MiDue.state, "due"); assert.equal(p1MiDue.due, true); assert.equal(p1MiDue.doneToday, false); assert.equal(p1MiDue.dueSince, "2026-12-20"); assert.equal(p1MiDue.next, "2026-12-20");
const p1MiDone = Tasks.recurState(p1Rec(), { "2026-12-18": "moved:2026-12-20", "2026-12-20": true }, P1_TODAY);
assert.equal(p1MiDone.state, "done"); assert.equal(p1MiDone.doneToday, true); assert.equal(p1MiDone.due, false); assert.equal(p1MiDone.next, "2026-12-21");
const p1WoSkip = Tasks.recurState(p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-16" }), { "2026-12-23": "skip" }, "2026-12-23");
assert.equal(p1WoSkip.state, "skip"); assert.equal(p1WoSkip.next, "2026-12-30", "weeklyOn 跳过本周三 → 下周三");
const p1EnSkip = Tasks.recurState(p1Rec({ schedType: "everyN", schedN: 7, dueDate: "2026-12-13" }), { "2026-12-20": "skip" }, P1_TODAY);
assert.equal(p1EnSkip.state, "skip"); assert.equal(p1EnSkip.next, "2026-12-27", "everyN 跳过排程日 → 下下次");
const p1WkSkip = Tasks.recurState(p1Rec({ schedType: "weekly", schedN: 2, dueDate: "2026-12-14" }), { "2026-12-15": true, "2026-12-20": "skip" }, P1_TODAY);
assert.equal(p1WkSkip.state, "skip"); assert.equal(p1WkSkip.weekDone, 1); assert.equal(p1WkSkip.weekTarget, 2);
assert.equal(Tasks.recurState(p1Rec({ endDate: "2026-12-21" }), { "2026-12-20": true }, P1_TODAY).next, "2026-12-21");
assert.equal(Tasks.recurState(p1Rec({ endDate: "2026-12-21" }), { "2026-12-21": true }, "2026-12-21").next, "");
assert.equal(Tasks.recurState(p1Rec({ schedType: "weekly", schedN: 1, dueDate: "2026-12-14", endDate: "2026-12-20" }), { "2026-12-20": true }, P1_TODAY).next, "", "weekly 打满后扫到 endDate 之后 → 空");
assert.equal(Tasks.recurState(p1Rec({ schedType: "weekly", schedN: 2, dueDate: "2026-12-14", endDate: "2026-12-20" }), { "2026-12-20": true }, P1_TODAY).next, "2026-12-20", "weekly 未打满 next=today（等于 endDate，不越过）");
assert.equal(Tasks.recurState(p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-16", endDate: "2026-12-23" }), { "2026-12-23": true }, "2026-12-23").next, "");
assert.equal(Tasks.recurState(p1Rec({ schedType: "everyN", schedN: 7, dueDate: "2026-12-13", endDate: "2026-12-20" }), { "2026-12-20": true }, P1_TODAY).next, "");
assert.equal(Tasks.recurState(p1Rec({ schedType: "monthly", schedN: 1, dueDate: "2026-12-19", endDate: "2026-12-19" }), { "2026-12-19": true }, "2026-12-19").next, "");
assert.equal(Tasks.recurState(p1Rec(), { "2026-12-20": true }, P1_TODAY).next, "2026-12-21", "无 endDate 旧行为");
assert.equal(Tasks.recurState(p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-16" }), {}, "2026-12-22").next, "2026-12-23");

/* 6. recurringCompleteBlock 新顺序 */
assert.deepEqual(Tasks.recurringCompleteBlock(p1Rec({ endDate: "2026-12-19" }), {}, P1_TODAY), { code: "ended", next: "" });
assert.equal(Tasks.recurringCompleteBlock(p1Rec({ status: "archived", endDate: "2026-12-19" }), {}, P1_TODAY).code, "archived", "archived 优先于 ended");
assert.deepEqual(Tasks.recurringCompleteBlock(p1Rec({ active: false }), {}, P1_TODAY), { code: "paused", next: "" });
assert.deepEqual(Tasks.recurringCompleteBlock(p1Rec(), { "2026-12-20": "skip" }, P1_TODAY), { code: "skipped", next: "2026-12-21" });
assert.deepEqual(Tasks.recurringCompleteBlock(p1Rec({ schedType: "monthly", schedN: 1, dueDate: "2026-12-19" }), {}, P1_TODAY), { code: "rest", next: "2027-01-19" });
assert.equal(Tasks.recurringCompleteBlock(p1Rec(), {}, P1_TODAY), null);

/* 7. todayTasks / recurringRest / recurringDoneToday */
assert.deepEqual(Tasks.todayTasks([p1Rec({ endDate: "2026-12-19" })], P1_TODAY, {}).map(t => t.id), [], "ended 不进 todayTasks");
const p1SkipT = p1Rec();
assert.deepEqual(Tasks.todayTasks([p1SkipT], P1_TODAY, { p1r: { "2026-12-20": "skip" } }).map(t => t.id), [], "skip 今天不进 todayTasks");
assert.deepEqual(Tasks.recurringRest([p1SkipT], { p1r: { "2026-12-20": "skip" } }, P1_TODAY).map(t => t.id), [], "skip 不进 rest");
assert.deepEqual(Tasks.recurringDoneToday([p1SkipT], { p1r: { "2026-12-20": "skip" } }, P1_TODAY).map(t => t.id), [], "skip 不进 done");
assert.deepEqual(Tasks.todayTasks([p1SkipT], P1_TODAY, { p1r: { "2026-12-20": "moved:2026-12-22" } }).map(t => t.id), [], "moved-out 今天不进 todayTasks");
assert.deepEqual(Tasks.todayTasks([p1SkipT], P1_TODAY, { p1r: { "2026-12-18": "moved:2026-12-20" } }).map(t => t.id), ["p1r"], "movedIn 今天未完成进入 todayTasks");
assert.deepEqual(Tasks.recurringRest([p1Rec({ endDate: "2026-12-19" })], {}, P1_TODAY).map(t => t.id), []);
assert.deepEqual(Tasks.recurringDoneToday([p1Rec({ endDate: "2026-12-19" })], {}, P1_TODAY).map(t => t.id), []);

/* 8. boardSource：ended 所有视图不上看板 */
const p1EndedBoard = p1Rec({ endDate: "2026-12-19", dueDate: "2026-12-25" });
for (const p1View of ["all", "today", "upcoming", "L1"]) {
  assert.equal(Tasks.boardSource([p1EndedBoard], p1View, P1_TODAY).length, 0, "ended 周期任务在 " + p1View + " 视图不上看板");
}
assert.equal(Tasks.boardSource([p1Rec()], "all", P1_TODAY).length, 1, "未结束周期任务照旧上 all");
assert.equal(Tasks.boardSource([{ id: "once-arch", status: "archived" }], "all", P1_TODAY).length, 0, "单次 archived 排除照旧");

/* 9. skip / move / clear 守卫返回码 */
const p1G = p1Rec();
assert.deepEqual(Tasks.skipOccurrenceBlock({ id: "x", schedType: "none" }, {}, "2026-12-21", P1_TODAY), { code: "not_recurring" });
assert.deepEqual(Tasks.skipOccurrenceBlock(p1Rec({ status: "archived" }), {}, "2026-12-21", P1_TODAY), { code: "archived" });
assert.deepEqual(Tasks.skipOccurrenceBlock(p1Rec({ active: false }), {}, "2026-12-21", P1_TODAY), { code: "paused" });
assert.deepEqual(Tasks.skipOccurrenceBlock(p1G, {}, "bad", P1_TODAY), { code: "invalid_date" });
assert.deepEqual(Tasks.skipOccurrenceBlock(p1G, {}, "2026-12-19", P1_TODAY), { code: "past" });
assert.deepEqual(Tasks.skipOccurrenceBlock(p1Rec({ endDate: "2026-12-21" }), {}, "2026-12-22", P1_TODAY), { code: "after_end" });
assert.deepEqual(Tasks.skipOccurrenceBlock(p1G, { "2026-12-21": true }, "2026-12-21", P1_TODAY), { code: "done" });
assert.deepEqual(Tasks.skipOccurrenceBlock(p1G, { "2026-12-21": "skip" }, "2026-12-21", P1_TODAY), { code: "already" });
assert.deepEqual(Tasks.skipOccurrenceBlock(p1G, { "2026-12-18": "moved:2026-12-21" }, "2026-12-21", P1_TODAY), { code: "moved_in" });
assert.deepEqual(Tasks.skipOccurrenceBlock(p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-16" }), {}, "2026-12-21", P1_TODAY), { code: "not_scheduled" });
assert.equal(Tasks.skipOccurrenceBlock(p1G, {}, "2026-12-21", P1_TODAY), null, "未来排程日可跳过");
assert.equal(Tasks.skipOccurrenceBlock(p1G, { "2026-12-21": "moved:2026-12-23" }, "2026-12-21", P1_TODAY), null, "已有 moved 允许改成 skip");

assert.deepEqual(Tasks.moveOccurrenceBlock({ id: "x", schedType: "none" }, {}, "2026-12-21", "2026-12-22", P1_TODAY), { code: "not_recurring" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1Rec({ status: "archived" }), {}, "2026-12-21", "2026-12-22", P1_TODAY), { code: "archived" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1Rec({ active: false }), {}, "2026-12-21", "2026-12-22", P1_TODAY), { code: "paused" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1G, {}, "bad", "2026-12-22", P1_TODAY), { code: "invalid_date" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1G, {}, "2026-12-21", "bad", P1_TODAY), { code: "invalid_date" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1G, {}, "2026-12-19", "2026-12-22", P1_TODAY), { code: "past" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1G, {}, "2026-12-21", "2026-12-19", P1_TODAY), { code: "invalid_target" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1G, {}, "2026-12-21", "2026-12-21", P1_TODAY), { code: "same_date" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1Rec({ endDate: "2026-12-22" }), {}, "2026-12-23", "2026-12-24", P1_TODAY), { code: "after_end" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1Rec({ endDate: "2026-12-22" }), {}, "2026-12-21", "2026-12-23", P1_TODAY), { code: "after_end" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1G, { "2026-12-21": true }, "2026-12-21", "2026-12-22", P1_TODAY), { code: "done" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1G, { "2026-12-18": "moved:2026-12-21" }, "2026-12-21", "2026-12-22", P1_TODAY), { code: "moved_in" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-16" }), {}, "2026-12-21", "2026-12-23", P1_TODAY), { code: "not_scheduled" });
assert.deepEqual(Tasks.moveOccurrenceBlock(p1G, { "2026-12-22": true }, "2026-12-21", "2026-12-22", P1_TODAY), { code: "target_done" });
assert.equal(Tasks.moveOccurrenceBlock(p1G, {}, "2026-12-21", "2026-12-22", P1_TODAY), null, "正常改期放行");
assert.equal(Tasks.moveOccurrenceBlock(p1G, { "2026-12-21": "skip" }, "2026-12-21", "2026-12-22", P1_TODAY), null, "源已有 skip 允许覆盖");

assert.deepEqual(Tasks.clearExceptionBlock({ id: "x", schedType: "none" }, {}, "2026-12-21"), { code: "not_recurring" });
assert.deepEqual(Tasks.clearExceptionBlock(p1G, {}, "bad"), { code: "invalid_date" });
assert.deepEqual(Tasks.clearExceptionBlock(p1G, { "2026-12-21": true }, "2026-12-21"), { code: "none" });
assert.deepEqual(Tasks.clearExceptionBlock(p1G, {}, "2026-12-21"), { code: "none" });
assert.equal(Tasks.clearExceptionBlock(p1G, { "2026-12-21": "skip" }, "2026-12-21"), null);
assert.equal(Tasks.clearExceptionBlock(p1G, { "2026-12-21": "moved:2026-12-25" }, "2026-12-21"), null);
assert.equal(Tasks.clearExceptionBlock(p1G, { "2026-12-19": "skip" }, "2026-12-19"), null, "过去日期的例外也允许清除");

/* 10. exceptionsOf / missedOccurrences / occurrenceMark / upcomingOccurrences / recurrenceSummary */
assert.deepEqual(Tasks.exceptionsOf(p1Rec(), {
  "2026-12-21": "skip", "2026-12-19": true, "2026-12-22": "moved:2026-12-25", "2026-12-20": "done"
}), [
  { date: "2026-12-21", kind: "skip", to: "" },
  { date: "2026-12-22", kind: "move", to: "2026-12-25" }
]);
assert.deepEqual(Tasks.exceptionsOf({ schedType: "none" }, { "2026-12-21": "skip" }), []);

const p1Wo = p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09" });
assert.deepEqual(Tasks.missedOccurrences(p1Wo, {}, P1_TODAY), ["2026-12-09", "2026-12-16"]);
assert.deepEqual(Tasks.missedOccurrences(p1Wo, { "2026-12-16": true }, P1_TODAY), ["2026-12-09"]);
assert.deepEqual(Tasks.missedOccurrences(p1Wo, { "2026-12-16": "skip" }, P1_TODAY), ["2026-12-09"]);
assert.deepEqual(Tasks.missedOccurrences(p1Wo, { "2026-12-16": "moved:2026-12-23" }, P1_TODAY), ["2026-12-09"]);
assert.deepEqual(Tasks.missedOccurrences(p1Wo, { "2026-12-15": "moved:2026-12-16" }, P1_TODAY), ["2026-12-09", "2026-12-16"], "被改期进入但未完成也算错过");
assert.deepEqual(Tasks.missedOccurrences(p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", endDate: "2026-12-15" }), {}, P1_TODAY), ["2026-12-09"]);
assert.deepEqual(Tasks.missedOccurrences(p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", active: false }), {}, P1_TODAY), []);
assert.deepEqual(Tasks.missedOccurrences(p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", status: "archived" }), {}, P1_TODAY), []);
assert.deepEqual(Tasks.missedOccurrences(p1Rec({ schedType: "daily" }), {}, P1_TODAY), [], "daily 不做错过留痕");
assert.deepEqual(Tasks.missedOccurrences(p1Rec({ schedType: "weekly", schedN: 2, dueDate: "2026-12-14" }), {}, P1_TODAY), [], "weekly 不做错过留痕");
assert.deepEqual(Tasks.missedOccurrences(p1Rec({ schedType: "everyN", schedN: 7, dueDate: "2026-12-13" }), {}, P1_TODAY), ["2026-12-13"]);
assert.deepEqual(Tasks.missedOccurrences(p1Rec({ schedType: "monthly", schedN: 1, dueDate: "2026-12-19" }), {}, P1_TODAY), ["2026-12-19"]);
assert.deepEqual(Tasks.missedOccurrences(p1Wo, {}, P1_TODAY, { days: 7 }), ["2026-12-16"]);
assert.deepEqual(Tasks.missedOccurrences(p1Wo, {}, P1_TODAY, { limit: 1 }), ["2026-12-16"]);
assert.deepEqual(Tasks.missedOccurrences(p1Wo, {}, "bad"), []);

const p1WoMark = p1Rec({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09" });
assert.equal(Tasks.occurrenceMark(p1WoMark, { "2026-12-16": true }, "2026-12-16", P1_TODAY), "done");
assert.equal(Tasks.occurrenceMark(p1WoMark, { "2026-12-16": "skip" }, "2026-12-16", P1_TODAY), "skip");
assert.equal(Tasks.occurrenceMark(p1WoMark, { "2026-12-16": "moved:2026-12-23" }, "2026-12-16", P1_TODAY), "moved");
assert.equal(Tasks.occurrenceMark(p1WoMark, { "2026-12-15": "moved:2026-12-16" }, "2026-12-16", P1_TODAY), "missed");
assert.equal(Tasks.occurrenceMark(p1WoMark, { "2026-12-15": "moved:2026-12-23" }, "2026-12-23", P1_TODAY), "scheduled");
assert.equal(Tasks.occurrenceMark(p1WoMark, {}, "2026-12-16", P1_TODAY), "missed", "固定日过去未做 → missed");
assert.equal(Tasks.occurrenceMark(p1WoMark, {}, "2026-12-23", P1_TODAY), "scheduled");
assert.equal(Tasks.occurrenceMark(p1Rec({ endDate: "2026-12-20" }), {}, "2026-12-21", P1_TODAY), "");
assert.equal(Tasks.occurrenceMark(p1WoMark, {}, "2026-12-08", P1_TODAY), "", "锚点之前");
assert.equal(Tasks.occurrenceMark({ schedType: "none" }, {}, "2026-12-21", P1_TODAY), "");

assert.deepEqual(Tasks.upcomingOccurrences(p1Rec(), {}, P1_TODAY, 3), ["2026-12-20", "2026-12-21", "2026-12-22"]);
assert.deepEqual(Tasks.upcomingOccurrences(p1Rec(), { "2026-12-20": "skip" }, P1_TODAY, 3), ["2026-12-21", "2026-12-22", "2026-12-23"]);
assert.deepEqual(Tasks.upcomingOccurrences(p1Rec(), { "2026-12-19": "moved:2026-12-22" }, P1_TODAY, 3), ["2026-12-20", "2026-12-21", "2026-12-22"]);
assert.deepEqual(Tasks.upcomingOccurrences(p1Rec({ endDate: "2026-12-21" }), {}, P1_TODAY, 5), ["2026-12-20", "2026-12-21"]);
assert.deepEqual(Tasks.upcomingOccurrences({ schedType: "none" }, {}, P1_TODAY, 5), []);
assert.equal(Tasks.upcomingOccurrences(p1Rec(), {}, P1_TODAY, 999).length <= 20, true, "count 上限 20");

assert.equal(Tasks.recurrenceSummary({ schedType: "none" }, {}, P1_TODAY), null);
const p1Sum = Tasks.recurrenceSummary(p1Rec({ endDate: "2026-12-31" }), { "2026-12-20": "skip" }, P1_TODAY);
assert.deepEqual(Object.keys(p1Sum), ["endDate", "endLabel", "ended", "state", "next", "label", "exceptions", "missed", "upcoming"]);
assert.equal(p1Sum.endDate, "2026-12-31"); assert.equal(p1Sum.endLabel, "至 2026-12-31"); assert.equal(p1Sum.ended, false);
assert.equal(p1Sum.state, "skip"); assert.equal(p1Sum.next, "2026-12-21"); assert.equal(p1Sum.label, "每天");
assert.deepEqual(p1Sum.exceptions, [{ date: "2026-12-20", kind: "skip", to: "" }]);
assert.deepEqual(p1Sum.missed, []); assert.equal(p1Sum.upcoming.length, 5);
const p1SumEnded = Tasks.recurrenceSummary(p1Rec({ endDate: "2026-12-19" }), {}, P1_TODAY);
assert.equal(p1SumEnded.ended, true); assert.equal(p1SumEnded.state, "none"); assert.equal(p1SumEnded.next, "");

/* 10b. completionHistory 完成历史（P1③ 抽屉）：倒序、只收 true/"done"、过滤 skip/moved、limit、非周期空、不改入参 */
const histT = p1Rec({ schedType: "daily", dueDate: "2026-12-01" });
const histLogs = {
  "2026-12-20": true,
  "2026-12-19": "done",
  "2026-12-18": "skip",
  "2026-12-17": "moved:2026-12-22",
  "2026-12-16": true,
  "2026-12-15": "done"
};
assert.deepEqual(Tasks.completionHistory(histT, histLogs), ["2026-12-20", "2026-12-19", "2026-12-16", "2026-12-15"], "倒序且只收 true/done，过滤 skip/moved");
assert.deepEqual(Tasks.completionHistory(histT, histLogs, 2), ["2026-12-20", "2026-12-19"], "limit 截断");
assert.deepEqual(Tasks.completionHistory(histT, histLogs, 0), [], "非法 limit（0）→ []");
assert.deepEqual(Tasks.completionHistory(histT, histLogs, NaN), [], "非法 limit（NaN）→ []");
assert.deepEqual(Tasks.completionHistory({ schedType: "none" }, histLogs), [], "非周期任务 → []");
assert.deepEqual(Tasks.completionHistory(null, histLogs), [], "空任务 → []");
assert.deepEqual(Tasks.completionHistory(histT, null), [], "无 logs → []");
const histLogsCopy = JSON.parse(JSON.stringify(histLogs));
Tasks.completionHistory(histT, histLogs);
assert.deepEqual(histLogs, histLogsCopy, "不改入参 logs");
const manyLogs = {};
for (let i = 1; i <= 15; i++) manyLogs["2026-12-" + String(i).padStart(2, "0")] = true;
assert.equal(Tasks.completionHistory(histT, manyLogs).length, 12, "默认最多 12 条");
assert.equal(Tasks.completionHistory(histT, manyLogs, 100).length, 15, "limit 可放大到全部");

/* 10c. occurrenceMark daily/weekly 降噪（P1④ 日历）：滚动型仅信号日 / 当天 due 非空，固定日不回归 */
const mkDaily = p1Rec({ schedType: "daily", dueDate: "2026-12-14" });
assert.equal(Tasks.occurrenceMark(mkDaily, {}, "2026-12-13", P1_TODAY), "", "daily 锚点前 → ''");
assert.equal(Tasks.occurrenceMark(mkDaily, {}, "2026-12-15", P1_TODAY), "", "daily 过去无记录 → ''（不再每天出 chip）");
assert.equal(Tasks.occurrenceMark(mkDaily, {}, "2026-12-25", P1_TODAY), "", "daily 未来无记录 → ''");
assert.equal(Tasks.occurrenceMark(mkDaily, {}, P1_TODAY, P1_TODAY), "scheduled", "daily 今天 due → scheduled");
assert.equal(Tasks.occurrenceMark(mkDaily, { [P1_TODAY]: true }, P1_TODAY, P1_TODAY), "done", "daily 今天 done → done");
assert.equal(Tasks.occurrenceMark(mkDaily, { [P1_TODAY]: "skip" }, P1_TODAY, P1_TODAY), "skip", "daily 今天 skip → skip");
assert.equal(Tasks.occurrenceMark(mkDaily, { "2026-12-15": true }, "2026-12-15", P1_TODAY), "done", "daily 过去 done 仍显示");
assert.equal(Tasks.occurrenceMark(mkDaily, { "2026-12-15": "skip" }, "2026-12-15", P1_TODAY), "skip", "daily 过去 skip 仍显示");
assert.equal(Tasks.occurrenceMark(mkDaily, { "2026-12-15": "moved:2026-12-18" }, "2026-12-15", P1_TODAY), "moved", "daily 过去 moved 源日仍显示");
assert.equal(Tasks.occurrenceMark(p1Rec({ schedType: "daily", endDate: "2026-12-19" }), {}, P1_TODAY, P1_TODAY), "", "daily endDate 已过 → ''");

const mkWeekly = p1Rec({ schedType: "weekly", schedN: 1, dueDate: "2026-12-14" });
assert.equal(Tasks.occurrenceMark(mkWeekly, {}, P1_TODAY, P1_TODAY), "scheduled", "weekly 本周未打满、今天 due → scheduled");
assert.equal(Tasks.occurrenceMark(mkWeekly, {}, "2026-12-15", P1_TODAY), "", "weekly 过去无记录 → ''（滚动型不留痕）");
assert.equal(Tasks.occurrenceMark(mkWeekly, {}, "2026-12-23", P1_TODAY), "", "weekly 未来无记录 → ''");
assert.equal(Tasks.occurrenceMark(mkWeekly, { "2026-12-15": true }, "2026-12-15", P1_TODAY), "done", "weekly 过去 done 显示");
assert.equal(Tasks.occurrenceMark(mkWeekly, { "2026-12-15": "skip" }, "2026-12-15", P1_TODAY), "skip", "weekly 过去 skip 显示");
assert.equal(Tasks.occurrenceMark(mkWeekly, { "2026-12-15": "moved:2026-12-18" }, "2026-12-15", P1_TODAY), "moved", "weekly 过去 moved 源日显示");
/* 本周打满（n=1，周一 12-14 已完成）后今天 12-20（周日）rest → ''；当天若另有 done 仍优先 done */
assert.equal(Tasks.occurrenceMark(mkWeekly, { "2026-12-14": true }, P1_TODAY, P1_TODAY), "", "weekly 本周打满后的今天 rest → ''");
assert.equal(Tasks.occurrenceMark(mkWeekly, { "2026-12-14": true, [P1_TODAY]: true }, P1_TODAY, P1_TODAY), "done", "weekly 打满后今天有 done 记录 → done");

/* 固定日排程不回归：weeklyOn / monthly / everyN 排程日仍 scheduled/missed，非排程日 '' */
assert.equal(Tasks.occurrenceMark(p1WoMark, {}, "2026-12-23", P1_TODAY), "scheduled", "weeklyOn 未来排程日 scheduled");
assert.equal(Tasks.occurrenceMark(p1WoMark, {}, "2026-12-24", P1_TODAY), "", "weeklyOn 非排程日 ''");
const mkMonthly = p1Rec({ schedType: "monthly", schedN: 1, dueDate: "2026-12-19" });
assert.equal(Tasks.occurrenceMark(mkMonthly, {}, "2026-12-19", P1_TODAY), "missed", "monthly 过去排程日未做 → missed");
assert.equal(Tasks.occurrenceMark(mkMonthly, {}, "2027-01-19", P1_TODAY), "scheduled", "monthly 未来排程日 scheduled");
assert.equal(Tasks.occurrenceMark(mkMonthly, {}, "2026-12-20", P1_TODAY), "", "monthly 非排程日 ''");
const mkEveryN = p1Rec({ schedType: "everyN", schedN: 7, dueDate: "2026-12-13" });
assert.equal(Tasks.occurrenceMark(mkEveryN, {}, "2026-12-13", P1_TODAY), "missed", "everyN 过去排程日 missed");
assert.equal(Tasks.occurrenceMark(mkEveryN, {}, "2026-12-27", P1_TODAY), "scheduled", "everyN 未来排程日 scheduled");

/* 11. P0 既有不变量回归 */
assert.deepEqual(Tasks.normalizeRecurringStatus([{ id: "d", schedType: "daily", status: "done" }]).fixed, ["d"]);
assert.deepEqual(Tasks.anchorChangeBlock(p1Rec(), "", P1_TODAY), { code: "empty" });
assert.deepEqual(Tasks.anchorChangeBlock(p1Rec({ schedType: "monthly", dueDate: "2026-12-19" }), "2026-12-01", P1_TODAY), { code: "past" });
assert.equal(Tasks.recurringCompleteBlock(p1Rec({ status: "archived" }), {}, P1_TODAY).code, "archived");

console.log("tasks tests passed");