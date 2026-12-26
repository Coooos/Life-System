"use strict";

const assert = require("node:assert/strict");
require("../js/core/rules-config.js");
const Tasks = require("../js/domain/tasks.js");
const SE = require("../js/domain/schedule-engine.js");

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
assert.deepEqual(Tasks.taskSchedule({ schedType: "nope" }), { type: "none", n: 0, extra: "" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "daily", schedN: 9 }), { type: "daily", n: 1, extra: "" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "everyN", schedN: 1 }), { type: "everyN", n: 2, extra: "" }, "每 N 天最小 2");
assert.deepEqual(Tasks.taskSchedule({ schedType: "everyN", schedN: 9999 }), { type: "everyN", n: 365, extra: "" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "weekly", schedN: 9 }), { type: "weekly", n: 7, extra: "" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "weekly", schedN: 0 }), { type: "weekly", n: 1, extra: "" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "weeklyOn" }), { type: "weeklyOn", n: 3, extra: "" }, "每周几默认周三");
assert.deepEqual(Tasks.taskSchedule({ schedType: "weeklyOn", schedN: 9 }), { type: "weeklyOn", n: 7, extra: "" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "weeklyOn", schedN: 0 }), { type: "weeklyOn", n: 1, extra: "" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "monthly", schedN: 13 }), { type: "monthly", n: 12, extra: "" });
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

/* ================= P1② 任务完成事实源：taskCompletionSummary / weeklyGoalProgress ================= */
const P12_TODAY = "2026-12-21";

/* A. 单次任务：status done + completedAt 取前 10 位（兼容 ISO 日期时间）；非 done / 坏日期 / 区间外忽略 */
const p12Single = [
  { id: "s-done", title: "写完周报", status: "done", completedAt: "2026-12-15T09:30:00" },
  { id: "s-done2", title: "剪头发", status: "done", completedAt: "2026-12-16" },
  { id: "s-todo", title: "未完成", status: "todo" },
  { id: "s-bad", title: "坏日期", status: "done", completedAt: "not-a-date" },
  { id: "s-out", title: "区间外", status: "done", completedAt: "2026-11-30" }
];
const p12SumA = Tasks.taskCompletionSummary(p12Single, {}, "2026-12-01", "2026-12-21", P12_TODAY);
assert.equal(p12SumA.counts.done, 2);
assert.deepEqual(p12SumA.done.map((x) => x.taskId), ["s-done", "s-done2"]);
assert.equal(p12SumA.done[0].date, "2026-12-15");
assert.equal(p12SumA.done[0].recurring, false);
assert.equal(p12SumA.done[1].date, "2026-12-16");
assert.equal(p12SumA.counts.skipped + p12SumA.counts.moved + p12SumA.counts.missed, 0);

/* B. 周期：旧布尔 true / "done" 算完成；skip / moved 源日不算完成；moved-in 未完成计 missed */
const p12RecB = [
  { id: "r-wo", title: "每周三电话", status: "todo", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", active: true },
  { id: "r-daily", title: "每天喝水", status: "todo", schedType: "daily", dueDate: "2026-12-19", active: true },
  { id: "r-mi", title: "改期移入", status: "todo", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", active: true }
];
const p12LogsB = {
  "r-wo": { "2026-12-16": true, "2026-12-09": "skip" },
  "r-daily": { "2026-12-20": "skip", "2026-12-19": "moved:2026-12-22" },
  "r-mi": { "2026-12-09": "moved:2026-12-16" }
};
const p12SumB = Tasks.taskCompletionSummary(p12RecB, p12LogsB, "2026-12-01", "2026-12-21", P12_TODAY);
assert.deepEqual(p12SumB.done.map((x) => x.taskId + "@" + x.date), ["r-wo@2026-12-16"]);
assert.equal(p12SumB.done[0].recurring, true);
assert.deepEqual(p12SumB.skipped.map((x) => x.taskId + "@" + x.date), ["r-wo@2026-12-09", "r-daily@2026-12-20"]);
assert.deepEqual(p12SumB.moved.map((x) => x.taskId + "@" + x.date + ">" + x.to), ["r-mi@2026-12-09>2026-12-16", "r-daily@2026-12-19>2026-12-22"]);
assert.deepEqual(p12SumB.missed.map((x) => x.taskId + "@" + x.date), ["r-mi@2026-12-16"]);
assert.deepEqual(p12SumB.counts, { done: 1, skipped: 2, moved: 2, missed: 1 });

/* B2. 字符串 "done" 日志兼容 */
const p12StrDone = Tasks.taskCompletionSummary(
  [{ id: "rs", title: "字符串done", status: "todo", schedType: "daily", dueDate: "2026-12-19", active: true }],
  { rs: { "2026-12-20": "done" } }, "2026-12-01", "2026-12-21", P12_TODAY);
assert.equal(p12StrDone.counts.done, 1);
assert.equal(p12StrDone.done[0].date, "2026-12-20");

/* C. moved-in 目标日 done → 计完成、不判 missed；源日 moved 仍记录 */
const p12MiDone = Tasks.taskCompletionSummary(
  [{ id: "r-mid", title: "移入完成", status: "todo", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", active: true }],
  { "r-mid": { "2026-12-09": "moved:2026-12-16", "2026-12-16": "done" } },
  "2026-12-01", "2026-12-21", P12_TODAY);
assert.deepEqual(p12MiDone.done.map((x) => x.date), ["2026-12-16"]);
assert.equal(p12MiDone.missed.length, 0);
assert.equal(p12MiDone.moved.length, 1);

/* D. missed 仅固定日排程；daily/weekly 滚动不判；归档/暂停不判 missed 但既有 done/skip 仍统计 */
const p12MissedTasks = [
  { id: "m-wo", title: "每周三", status: "todo", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", active: true },
  { id: "m-en", title: "每7天", status: "todo", schedType: "everyN", schedN: 7, dueDate: "2026-12-13", active: true },
  { id: "m-mo", title: "每月19", status: "todo", schedType: "monthly", schedN: 1, dueDate: "2026-12-19", active: true },
  { id: "m-daily", title: "每天", status: "todo", schedType: "daily", dueDate: "2026-12-19", active: true },
  { id: "m-weekly", title: "每周2次", status: "todo", schedType: "weekly", schedN: 2, dueDate: "2026-12-14", active: true },
  { id: "m-arch", title: "已归档", status: "archived", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", active: true },
  { id: "m-pause", title: "已暂停", status: "todo", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", active: false }
];
const p12MissedLogs = {
  "m-arch": { "2026-12-16": true, "2026-12-09": "skip" },
  "m-pause": { "2026-12-16": "skip" }
};
const p12SumD = Tasks.taskCompletionSummary(p12MissedTasks, p12MissedLogs, "2026-12-01", "2026-12-21", P12_TODAY);
const p12MissedIds = p12SumD.missed.map((x) => x.taskId);
assert.ok(p12MissedIds.includes("m-wo"), "weeklyOn 固定日错过");
assert.ok(p12MissedIds.includes("m-en"), "everyN 固定日错过");
assert.ok(p12MissedIds.includes("m-mo"), "monthly 固定日错过");
assert.ok(!p12MissedIds.includes("m-daily"), "daily 滚动不判错过");
assert.ok(!p12MissedIds.includes("m-weekly"), "weekly 滚动不判错过");
assert.ok(!p12MissedIds.includes("m-arch"), "归档不判错过");
assert.ok(!p12MissedIds.includes("m-pause"), "暂停不判错过");
assert.ok(p12SumD.done.some((x) => x.taskId === "m-arch" && x.date === "2026-12-16"), "归档既有 done 仍统计");
assert.ok(p12SumD.skipped.some((x) => x.taskId === "m-arch" && x.date === "2026-12-09"), "归档既有 skip 仍统计");
assert.ok(p12SumD.skipped.some((x) => x.taskId === "m-pause" && x.date === "2026-12-16"), "暂停既有 skip 仍统计");

/* E. 区间闭区间边界 / 非法输入 / 容错 / 超大区间保护 */
const p12SumE = Tasks.taskCompletionSummary(
  [{ id: "e1", title: "边界", status: "done", completedAt: "2026-12-15" }],
  {}, "2026-12-15", "2026-12-15", P12_TODAY);
assert.equal(p12SumE.counts.done, 1, "from=to 当天闭区间");
const p12SumE2 = Tasks.taskCompletionSummary(
  [{ id: "e1", title: "边界", status: "done", completedAt: "2026-12-14" }],
  {}, "2026-12-15", "2026-12-15", P12_TODAY);
assert.equal(p12SumE2.counts.done, 0, "区间外排除");
assert.deepEqual(Tasks.taskCompletionSummary([], {}, "bad", "2026-12-21", P12_TODAY).counts, { done: 0, skipped: 0, moved: 0, missed: 0 });
assert.equal(Tasks.taskCompletionSummary([], {}, "2026-12-21", "2026-12-01", P12_TODAY).counts.done, 0, "from>to 空结构");
assert.equal(Tasks.taskCompletionSummary(null, null, "2026-12-01", "2026-12-21", P12_TODAY).counts.done, 0, "tasks/taskLogs 非对象容错");
const p12BadObjs = Tasks.taskCompletionSummary(
  [null, "x", { id: "ok", title: "ok", status: "done", completedAt: "2026-12-10" }],
  null, "2026-12-01", "2026-12-21", P12_TODAY);
assert.equal(p12BadObjs.counts.done, 1, "非任务对象忽略、taskLogs 非对象按 {}");
const p12Big = Tasks.taskCompletionSummary([], {}, "2026-01-01", "2030-01-01", P12_TODAY);
assert.ok(Tasks.daysBetween(p12Big.from, p12Big.to) <= 799, "超大区间截断到 800 天内", p12Big.to);

/* F. 排序：date 升序，同日 title / taskId 升序 */
const p12Sort = Tasks.taskCompletionSummary([
  { id: "z", title: "乙", status: "done", completedAt: "2026-12-10" },
  { id: "a", title: "甲", status: "done", completedAt: "2026-12-10" },
  { id: "m", title: "丙", status: "done", completedAt: "2026-12-01" }
], {}, "2026-12-01", "2026-12-21", P12_TODAY);
assert.deepEqual(p12Sort.done.map((x) => x.taskId), ["m", "a", "z"]);

/* G. weeklyGoalProgress：仅 weekly；目标 / 完成数 / 达成日 / 跨月周 / anchor 与 endDate 截断 */
assert.equal(Tasks.weeklyGoalProgress({ schedType: "weeklyOn", schedN: 3 }, {}, "2026-12-23"), null);
assert.equal(Tasks.weeklyGoalProgress({ schedType: "daily" }, {}, "2026-12-21"), null);
assert.equal(Tasks.weeklyGoalProgress({ schedType: "none" }, {}, "2026-12-21"), null);
assert.equal(Tasks.weeklyGoalProgress({ schedType: "weekly", schedN: 2 }, {}, "bad"), null);
const wg1 = Tasks.weeklyGoalProgress({ id: "w", schedType: "weekly", schedN: 2, dueDate: "2026-12-14" }, { "2026-12-14": true, "2026-12-15": true }, "2026-12-16");
assert.deepEqual(wg1, { weekStart: "2026-12-14", target: 2, done: 2, met: true, metDate: "2026-12-15" });
const wg2 = Tasks.weeklyGoalProgress({ id: "w", schedType: "weekly", schedN: 3, dueDate: "2026-12-14" }, { "2026-12-14": true, "2026-12-15": true }, "2026-12-16");
assert.equal(wg2.met, false); assert.equal(wg2.metDate, ""); assert.equal(wg2.done, 2);
const wg3 = Tasks.weeklyGoalProgress({ id: "w", schedType: "weekly", schedN: 2, dueDate: "2026-12-14" }, { "2026-12-15": true, "2026-12-16": true }, "2026-12-16");
assert.equal(wg3.metDate, "2026-12-16", "首次累计达标日");
const wg4 = Tasks.weeklyGoalProgress({ id: "w", schedType: "weekly", schedN: 1, dueDate: "2026-12-28" }, { "2027-01-01": true }, "2026-12-31");
assert.equal(wg4.weekStart, "2026-12-28"); assert.equal(wg4.done, 1); assert.equal(wg4.metDate, "2027-01-01", "跨月周（周一 12-28 ~ 周日 01-03）");
const wg5 = Tasks.weeklyGoalProgress({ id: "w", schedType: "weekly", schedN: 2, dueDate: "2026-12-16" }, { "2026-12-14": true, "2026-12-16": true }, "2026-12-16");
assert.equal(wg5.done, 1); assert.equal(wg5.met, false, "锚点之前的完成不计");
const wg6 = Tasks.weeklyGoalProgress({ id: "w", schedType: "weekly", schedN: 1, dueDate: "2026-12-14", endDate: "2026-12-15" }, { "2026-12-16": true }, "2026-12-16");
assert.equal(wg6.done, 0); assert.equal(wg6.met, false, "endDate 之后的完成不计");
/* 12. P1⑥ 三层校验统一：scheduleParamBlock / taskFieldErrors（UI · store.validateDump · MCP 唯一来源） */
const blockCode = (type, n) => { const b = Tasks.scheduleParamBlock(type, n); return b ? b.code : null; };
/* none / daily 的 n 不参与（忽略，允许缺省 / 任意值） */
assert.equal(blockCode("none", 999), null);
assert.equal(blockCode("none", 1.5), null);
assert.equal(blockCode("daily", 999), null);
assert.equal(blockCode("daily", ""), null);
assert.equal(blockCode("none", undefined), null);
/* everyN：2–365 整数 */
assert.equal(blockCode("everyN", 2), null);
assert.equal(blockCode("everyN", 365), null);
assert.equal(blockCode("everyN", 1), "out_of_range");
assert.equal(blockCode("everyN", 366), "out_of_range");
assert.equal(blockCode("everyN", 1.5), "not_integer");
assert.equal(blockCode("everyN", "2"), null);
assert.equal(blockCode("everyN", ""), "not_integer");
assert.equal(blockCode("everyN", true), "not_integer");
assert.equal(blockCode("everyN", undefined), null);
/* weekly：1–7 */
assert.equal(blockCode("weekly", 1), null);
assert.equal(blockCode("weekly", 7), null);
assert.equal(blockCode("weekly", 0), "out_of_range");
assert.equal(blockCode("weekly", 8), "out_of_range");
assert.equal(blockCode("weekly", 1.5), "not_integer");
/* weeklyOn：1–7 */
assert.equal(blockCode("weeklyOn", 1), null);
assert.equal(blockCode("weeklyOn", 7), null);
assert.equal(blockCode("weeklyOn", 0), "out_of_range");
assert.equal(blockCode("weeklyOn", 8), "out_of_range");
/* monthly：1–12 */
assert.equal(blockCode("monthly", 1), null);
assert.equal(blockCode("monthly", 12), null);
assert.equal(blockCode("monthly", 0), "out_of_range");
assert.equal(blockCode("monthly", 13), "out_of_range");
assert.equal(blockCode("monthly", 2.0), null);
/* 非法类型 */
assert.equal(blockCode("bad", 1), "invalid_type");
assert.equal(blockCode(undefined, 1), "invalid_type");
/* 各类型默认 N（换类型回默认） */
assert.equal(Tasks.scheduleDefaultN("everyN"), 2);
assert.equal(Tasks.scheduleDefaultN("weekly"), 1);
assert.equal(Tasks.scheduleDefaultN("weeklyOn"), 3);
assert.equal(Tasks.scheduleDefaultN("monthly"), 1);
assert.equal(Tasks.scheduleDefaultN("daily"), 1);
assert.equal(Tasks.scheduleDefaultN("none"), 1);

const fieldCodes = (t) => Tasks.taskFieldErrors(t).map((e) => e.code);
/* 合法：单次五态 + 周期 todo/archived */
assert.deepEqual(fieldCodes({ id: "a", title: "x", status: "done", schedType: "none" }), []);
assert.deepEqual(fieldCodes({ id: "a", title: "x", status: "archived" }), []);
assert.deepEqual(fieldCodes({ id: "a", title: "x", status: "todo", schedType: "monthly", schedN: 1, dueDate: "2026-12-19", endDate: "2026-12-31", active: true }), []);
assert.deepEqual(fieldCodes({ id: "a", title: "x", status: "archived", schedType: "weekly", schedN: 2, active: false }), []);
/* 旧数据缺 schedType/schedN：按单次 / 缺省 N 兼容，不报错 */
assert.deepEqual(fieldCodes({ id: "a", title: "x", status: "todo" }), []);
/* 周期 status 脏值：done/inbox/doing 均拒（P0① 不回归） */
["done", "inbox", "doing"].forEach((s) => {
  assert.ok(fieldCodes({ id: "a", title: "x", status: s, schedType: "weekly", schedN: 1 }).includes("invalid_recurring_status"), "周期 status=" + s + " 应拒");
});
/* 单次非法 status */
assert.ok(fieldCodes({ id: "a", title: "x", status: "wat", schedType: "none" }).includes("invalid_status"));
/* schedType 枚举 */
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "nope" }).includes("invalid_type"));
/* schedN 类型：daily 下字符串仍按「必须是数字」拒（保留旧导入文案），但数值语义不参与 */
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "daily", schedN: "2" }).includes("not_number"));
assert.deepEqual(fieldCodes({ id: "a", title: "x", schedType: "daily", schedN: 1.5 }), []);
/* schedN 按类型范围 / 整数 */
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "everyN", schedN: 1 }).includes("out_of_range"));
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "weekly", schedN: 8 }).includes("out_of_range"));
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "weeklyOn", schedN: 0 }).includes("out_of_range"));
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "monthly", schedN: 13 }).includes("out_of_range"));
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "everyN", schedN: 1.5 }).includes("not_integer"));
/* active 布尔 */
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "weekly", schedN: 1, active: "yes" }).includes("not_boolean"));
assert.deepEqual(fieldCodes({ id: "a", title: "x", schedType: "weekly", schedN: 1 }), []);
/* endDate：仅周期 / 合法日期 / 不早于锚点 */
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "none", endDate: "2026-12-31" }).includes("single_not_allowed"));
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "weekly", schedN: 1, endDate: "2026-13-01" }).includes("invalid_date"));
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "weekly", schedN: 1, dueDate: "2026-12-31", endDate: "2026-12-20" }).includes("before_anchor"));
/* 无 dueDate 时锚点回退 createdAt */
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "monthly", schedN: 1, createdAt: "2026-12-10", endDate: "2026-12-01" }).includes("before_anchor"));
assert.deepEqual(fieldCodes({ id: "a", title: "x", schedType: "monthly", schedN: 1, createdAt: "2026-12-10", endDate: "2026-12-10" }), []);
/* dueDate 非空须合法 */
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "none", dueDate: "2026-13-40" }).includes("invalid_date"));
/* 纯函数：不改入参 */
const fieldInput = { id: "a", title: "x", status: "done", schedType: "weekly", schedN: 8, active: "y", dueDate: "2026-12-31", endDate: "2026-12-01" };
const fieldSnapshot = JSON.stringify(fieldInput);
Tasks.taskFieldErrors(fieldInput);
assert.equal(JSON.stringify(fieldInput), fieldSnapshot);

/* 13. P2-A 新排程类型：weeklyDays / monthlyWeekday / yearly / lunarYearly */
/* 13.1 scheduleParamBlock：weeklyDays/yearly/lunarYearly 的 n 不参与；monthlyWeekday 1..5 */
assert.equal(blockCode("weeklyDays", 999), null);
assert.equal(blockCode("weeklyDays", 1.5), null);
assert.equal(blockCode("yearly", 999), null);
assert.equal(blockCode("yearly", ""), null);
assert.equal(blockCode("lunarYearly", undefined), null);
assert.equal(blockCode("lunarYearly", 1.5), null);
assert.equal(blockCode("monthlyWeekday", 1), null);
assert.equal(blockCode("monthlyWeekday", 5), null);
assert.equal(blockCode("monthlyWeekday", 0), "out_of_range");
assert.equal(blockCode("monthlyWeekday", 6), "out_of_range");
assert.equal(blockCode("monthlyWeekday", 1.5), "not_integer");
/* 13.2 scheduleExtraBlock */
const extraCode = (type, extra) => { const b = Tasks.scheduleExtraBlock(type, extra); return b ? b.code : null; };
assert.equal(extraCode("weeklyDays", "1,3,5"), null);
assert.equal(extraCode("weeklyDays", ["1", "3"]), null);
assert.equal(extraCode("weeklyDays", "1,1,3"), null, "重复允许归一");
assert.equal(extraCode("weeklyDays", ""), "extra_required");
assert.equal(extraCode("weeklyDays", "1,8"), "extra_invalid");
assert.equal(extraCode("weeklyDays", "abc"), "extra_invalid");
assert.equal(extraCode("weeklyDays", "1,,3"), "extra_invalid");
assert.equal(extraCode("monthlyWeekday", "3"), null);
assert.equal(extraCode("monthlyWeekday", "0"), "extra_invalid");
assert.equal(extraCode("monthlyWeekday", "8"), "extra_invalid");
assert.equal(extraCode("monthlyWeekday", "3.5"), "extra_invalid");
assert.equal(extraCode("monthlyWeekday", ""), "extra_required");
assert.equal(extraCode("lunarYearly", "8-15"), null);
assert.equal(extraCode("lunarYearly", "08-15"), null, "前导零可过（读入口归一）");
assert.equal(extraCode("lunarYearly", "13-1"), "extra_out_of_range");
assert.equal(extraCode("lunarYearly", "8-31"), "extra_out_of_range");
assert.equal(extraCode("lunarYearly", "1-32"), "extra_out_of_range");
assert.equal(extraCode("lunarYearly", "8"), "extra_invalid");
assert.equal(extraCode("lunarYearly", ""), "extra_required");
["yearly", "none", "daily", "everyN", "weekly", "weeklyOn", "monthly"].forEach((ty) => {
  assert.equal(extraCode(ty, "x"), "extra_not_allowed", ty + " 不允许 extra");
  assert.equal(extraCode(ty, ""), null, ty + " 空 extra 放行");
});
/* 13.3 scheduleDefaultExtra */
assert.equal(Tasks.scheduleDefaultExtra("weeklyDays"), "1,3,5");
assert.equal(Tasks.scheduleDefaultExtra("monthlyWeekday"), "3");
assert.equal(Tasks.scheduleDefaultExtra("yearly"), "");
assert.equal(Tasks.scheduleDefaultExtra("lunarYearly", "2026-09-25"), "8-15", "农历默认从锚点推导");
assert.equal(Tasks.scheduleDefaultExtra("lunarYearly", "2025-10-06"), "8-15");
assert.equal(Tasks.scheduleDefaultExtra("weeklyOn"), "");
/* 13.4 taskSchedule 读入口归一 */
assert.deepEqual(Tasks.taskSchedule({ schedType: "weeklyDays", schedExtra: "5,1,3,1" }), { type: "weeklyDays", n: 1, extra: "1,3,5" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "weeklyDays", schedExtra: "9" }), { type: "weeklyDays", n: 1, extra: "1,3,5" }, "非法 extra 回默认");
assert.deepEqual(Tasks.taskSchedule({ schedType: "monthlyWeekday", schedN: 5, schedExtra: "5" }), { type: "monthlyWeekday", n: 5, extra: "5" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "monthlyWeekday", schedExtra: "9" }), { type: "monthlyWeekday", n: 1, extra: "3" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "yearly" }), { type: "yearly", n: 1, extra: "" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "lunarYearly", schedExtra: "8-15" }), { type: "lunarYearly", n: 1, extra: "8-15" });
assert.deepEqual(Tasks.taskSchedule({ schedType: "lunarYearly", dueDate: "2026-09-25" }), { type: "lunarYearly", n: 1, extra: "8-15" }, "缺 extra 从锚点农历推导");
/* 13.5 taskFieldErrors：新类型合法 / 非法 + remindTime */
assert.deepEqual(fieldCodes({ id: "a", title: "x", status: "todo", schedType: "weeklyDays", schedN: 1, schedExtra: "1,3,5", dueDate: "2026-12-21" }), []);
assert.deepEqual(fieldCodes({ id: "a", title: "x", status: "todo", schedType: "monthlyWeekday", schedN: 2, schedExtra: "5", dueDate: "2026-12-01" }), []);
assert.deepEqual(fieldCodes({ id: "a", title: "x", status: "todo", schedType: "yearly", dueDate: "2026-12-21" }), []);
assert.deepEqual(fieldCodes({ id: "a", title: "x", status: "todo", schedType: "lunarYearly", schedExtra: "8-15", dueDate: "2026-09-25" }), []);
const errFields = (t) => Tasks.taskFieldErrors(t).map((e) => e.field);
assert.ok(errFields({ id: "a", title: "x", schedType: "weeklyDays", schedExtra: "1,8" }).includes("schedExtra"));
assert.ok(fieldCodes({ id: "a", title: "x", schedType: "monthlyWeekday", schedN: 6, schedExtra: "3" }).includes("out_of_range"));
assert.ok(errFields({ id: "a", title: "x", schedType: "yearly", schedExtra: "x" }).includes("schedExtra"));
assert.ok(errFields({ id: "a", title: "x", schedType: "lunarYearly", schedExtra: "13-1" }).includes("schedExtra"));
assert.deepEqual(fieldCodes({ id: "a", title: "x", schedType: "none", remindTime: "" }), []);
assert.deepEqual(fieldCodes({ id: "a", title: "x", schedType: "none", remindTime: "09:30" }), []);
assert.ok(errFields({ id: "a", title: "x", schedType: "none", remindTime: "25:00" }).includes("remindTime"));
assert.ok(errFields({ id: "a", title: "x", schedType: "none", remindTime: "9:30" }).includes("remindTime"));
/* 13.6 isScheduledOn 语义 */
const on = (t, ymd) => Tasks.isScheduledOn(t, ymd, {});
const wdT = { schedType: "weeklyDays", schedN: 1, schedExtra: "1,3,5", dueDate: "2026-12-21" };
assert.equal(on(wdT, "2026-12-21"), true, "周一在集合内");
assert.equal(on(wdT, "2026-12-22"), false, "周二不在");
assert.equal(on(wdT, "2026-12-23"), true, "周三在集合内");
const mw2 = { schedType: "monthlyWeekday", schedN: 2, schedExtra: "3", dueDate: "2026-12-01" };
assert.equal(on(mw2, "2026-12-09"), true, "12 月第 2 个周三 = 12-09");
assert.equal(on(mw2, "2026-12-16"), false, "第 3 个周三不是第 2 个");
const mwLast = { schedType: "monthlyWeekday", schedN: 5, schedExtra: "3", dueDate: "2026-12-01" };
assert.equal(on(mwLast, "2026-12-30"), true, "12 月最后一个周三 = 12-30");
assert.equal(on(mwLast, "2026-12-23"), false, "12-23 不是最后一个周三");
const yrT = { schedType: "yearly", schedN: 1, dueDate: "2026-12-21" };
assert.equal(on(yrT, "2027-12-21"), true, "每年 12-21");
assert.equal(on(yrT, "2027-12-20"), false);
const leapYr = { schedType: "yearly", schedN: 1, dueDate: "2024-02-29" };
assert.equal(on(leapYr, "2025-02-28"), true, "锚点 2/29 非闰年落 2/28");
assert.equal(on(leapYr, "2025-03-01"), false);
const luT = { schedType: "lunarYearly", schedN: 1, schedExtra: "8-15", dueDate: "2025-01-01" };
assert.equal(on(luT, "2025-10-06"), true, "2025 农历八月十五 = 10-06");
assert.equal(on(luT, "2026-09-25"), true, "2026 农历八月十五 = 09-25");
assert.equal(on(luT, "2026-09-24"), false);
/* 13.7 scheduleLabel 中文 */
assert.equal(Tasks.scheduleLabel(wdT, "2026-12-21"), "每周一、三、五");
assert.equal(Tasks.scheduleLabel(mw2, "2026-12-01"), "每月第二个周三");
assert.equal(Tasks.scheduleLabel(mwLast, "2026-12-01"), "每月最后一个周三");
assert.equal(Tasks.scheduleLabel(yrT, "2026-12-21"), "每年 12 月 21 日");
assert.equal(Tasks.scheduleLabel(luT, "2025-01-01"), "每年农历八月十五");
/* 13.8 recurState：weeklyDays 周一 due、周二 rest 并跳到周三 */
const wdStateMon = Tasks.recurState(wdT, {}, "2026-12-21");
assert.equal(wdStateMon.state, "due"); assert.equal(wdStateMon.due, true);
const wdStateTue = Tasks.recurState(wdT, {}, "2026-12-22");
assert.equal(wdStateTue.state, "rest"); assert.equal(wdStateTue.due, false); assert.equal(wdStateTue.next, "2026-12-23");
/* 13.9 occurrenceMark：新固定日类型过去未做 = missed */
assert.equal(Tasks.occurrenceMark(wdT, {}, "2026-12-21", "2026-12-22"), "missed");
/* 13.10 missedOccurrences：yearly 默认回看 730 天，跨年不漏 */
const yrOld = { schedType: "yearly", schedN: 1, dueDate: "2025-12-21" };
assert.deepEqual(Tasks.missedOccurrences(yrOld, {}, "2026-12-21"), ["2025-12-21"], "yearly 跨年错过在默认窗口内");
/* 13.11 锚点守卫：新固定日类型同样禁止改到过去 */
assert.deepEqual(Tasks.anchorChangeBlock(wdT, "2026-12-20", "2026-12-21"), { code: "past" });
assert.deepEqual(Tasks.anchorChangeBlock(yrT, "2026-12-20", "2026-12-21"), { code: "past" });
assert.deepEqual(Tasks.anchorChangeBlock(luT, "2026-12-20", "2026-12-21"), { code: "past" });

/* ============ P2-D 共享排程引擎 domain.schedule（tasks 委托层对照） ============ */
assert.ok(SE && typeof SE.isBaseDue === "function" && typeof SE.normalizeBaseSchedule === "function", "ScheduleEngine 共享模块导出");

/* 日期工具：Tasks 导出与共享实现一致，且保留任务侧非法输入约定（返回 ""） */
assert.strictEqual(Tasks.daysBetween("2026-12-21", "2026-12-28"), 7);
assert.strictEqual(Tasks.weekStartMon("2026-12-20"), "2026-12-14");
assert.strictEqual(Tasks.shiftDateDays("2026-12-31", 1), "2027-01-01");
assert.strictEqual(Tasks.weekdayOf("2026-12-21"), 1);
assert.strictEqual(Tasks.weekdayOf("2026-12-20"), 7);
assert.strictEqual(Tasks.weekdayName(3), "周三");
assert.strictEqual(Tasks.weekdayName(7), "周日");
assert.strictEqual(Tasks.shiftDateDays("bad", 1), "", "任务侧 shiftDateDays 非法输入返回空串");
assert.strictEqual(Tasks.weekStartMon("bad"), "", "任务侧 weekStartMon 非法输入返回空串");

/* common 类型：taskSchedule 归一与共享 normalizeBaseSchedule 同输入同输出（任务 limits） */
const taskLim = (global.RULES && global.RULES.TASK_SCHEDULE_LIMITS) || { everyN: { min: 2, max: 365, def: 2 }, weekly: { min: 1, max: 7, def: 1 } };
const taskCommonCases = [
  { t: { schedType: "daily" }, want: { type: "daily", n: 1, extra: "" } },
  { t: { schedType: "everyN", schedN: 2 }, want: { type: "everyN", n: 2, extra: "" } },
  { t: { schedType: "everyN", schedN: 1 }, want: { type: "everyN", n: 2, extra: "" } },
  { t: { schedType: "everyN", schedN: 999 }, want: { type: "everyN", n: 365, extra: "" } },
  { t: { schedType: "weekly", schedN: 3 }, want: { type: "weekly", n: 3, extra: "" } },
  { t: { schedType: "weekly", schedN: 9 }, want: { type: "weekly", n: 7, extra: "" } },
  { t: { schedType: "weekly", schedN: 0 }, want: { type: "weekly", n: 1, extra: "" } },
  { t: { schedType: "everyN" }, want: { type: "everyN", n: 2, extra: "" } },
  { t: { schedType: "weekly" }, want: { type: "weekly", n: 1, extra: "" } }
];
taskCommonCases.forEach((c, i) => {
  const got = Tasks.taskSchedule(c.t);
  assert.deepStrictEqual(got, c.want, "taskSchedule common #" + i);
  if (got.type === "everyN" || got.type === "weekly") {
    const shared = SE.normalizeBaseSchedule(got.type, c.t.schedN, taskLim, "none");
    assert.deepStrictEqual({ type: shared.type, n: shared.n }, { type: got.type, n: got.n }, "共享归一一致 #" + i);
  }
  assert.strictEqual(Tasks.scheduleLabel(c.t), SE.baseScheduleLabel(got), "任务标签与共享层一致 #" + i);
});

/* common 类型应做判定：Tasks.isScheduledOn 与共享 isBaseDue 一致（锚点=dueDate） */
const taskDueCases = [
  { t: { schedType: "daily", dueDate: "2026-12-01" }, ymd: "2026-12-21", logs: {} },
  { t: { schedType: "everyN", schedN: 2, dueDate: "2026-12-19" }, ymd: "2026-12-21", logs: {} },
  { t: { schedType: "everyN", schedN: 2, dueDate: "2026-12-19" }, ymd: "2026-12-20", logs: {} },
  { t: { schedType: "everyN", schedN: 3, dueDate: "2026-12-21" }, ymd: "2026-12-24", logs: {} },
  { t: { schedType: "weekly", schedN: 2, dueDate: "2026-12-14" }, ymd: "2026-12-21", logs: {} },
  { t: { schedType: "weekly", schedN: 2, dueDate: "2026-12-14" }, ymd: "2026-12-23", logs: { "2026-12-21": true } },
  { t: { schedType: "weekly", schedN: 2, dueDate: "2026-12-14" }, ymd: "2026-12-23", logs: { "2026-12-21": true, "2026-12-22": true } }
];
taskDueCases.forEach((c, i) => {
  const sc = Tasks.taskSchedule(c.t);
  const tDue = Tasks.isScheduledOn(c.t, c.ymd, c.logs);
  const sDue = SE.isBaseDue(sc, c.ymd, { from: c.t.dueDate, logs: c.logs, isDoneVal: SE.defaultIsDone });
  assert.strictEqual(tDue, sDue, "任务应做判定与共享层一致 #" + i);
});

/* 任务特有类型（P2-A）不经过共享 common 分支，行为不回归 */
assert.strictEqual(Tasks.taskSchedule({ schedType: "weeklyOn", schedN: 3 }).type, "weeklyOn");
assert.strictEqual(Tasks.scheduleLabel({ schedType: "weeklyOn", schedN: 3 }), "每周三");
const wd = Tasks.taskSchedule({ schedType: "weeklyDays", schedExtra: "1,3,5" });
assert.strictEqual(wd.type, "weeklyDays");
assert.strictEqual(wd.extra, "1,3,5");
assert.strictEqual(Tasks.scheduleLabel({ schedType: "weeklyDays", schedExtra: "1,3,5" }), "每周一、三、五");
assert.strictEqual(Tasks.taskSchedule({ schedType: "monthlyWeekday", schedN: 3, schedExtra: "1" }).type, "monthlyWeekday");
assert.strictEqual(Tasks.scheduleLabel({ schedType: "monthlyWeekday", schedN: 3, schedExtra: "1" }), "每月第三个周一");
assert.strictEqual(Tasks.taskSchedule({ schedType: "yearly", schedN: 1 }).type, "yearly");
assert.strictEqual(Tasks.taskSchedule({ schedType: "lunarYearly", schedExtra: "1-15" }).type, "lunarYearly");
assert.strictEqual(Tasks.taskSchedule({ schedType: "monthly", schedN: 2 }).type, "monthly");
assert.strictEqual(Tasks.taskSchedule({ schedType: "none" }).type, "none");
assert.strictEqual(Tasks.scheduleLabel({ schedType: "none" }), "单次");
/* weeklyOn 固定日判定仍走 tasks 自身（周三=3） */
assert.strictEqual(Tasks.isScheduledOn({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-01" }, "2026-12-23", {}), true);
assert.strictEqual(Tasks.isScheduledOn({ schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-01" }, "2026-12-22", {}), false);

/* 14. P2-B 任务提醒：remindTimeOf 归一 + dueReminders 到点派生（纯函数、不改入参） */
assert.equal(Tasks.remindTimeOf({ remindTime: "09:30" }), "09:30");
assert.equal(Tasks.remindTimeOf({ remindTime: "00:00" }), "00:00");
assert.equal(Tasks.remindTimeOf({ remindTime: "23:59" }), "23:59");
assert.equal(Tasks.remindTimeOf("08:15"), "08:15", "裸字符串也可归一");
["9:30", "24:00", "23:60", "25:00", "abc", "", null, undefined].forEach((v) => {
  assert.equal(Tasks.remindTimeOf({ remindTime: v }), "", "非法 remindTime 归一为空：" + JSON.stringify(v));
});
const RT = "2026-12-21", RN = "10:00"; /* 2026-12-21 周一 */
const rtask = (id, title, extra) => Object.assign({
  id, title, listId: "default", status: "todo", dueDate: RT, endDate: "", priority: "none",
  note: "", source: "manual", sourceId: "", createdAt: RT, completedAt: "", sortOrder: 1,
  schedType: "none", schedN: 1, schedExtra: "", remindTime: "00:00", active: true
}, extra);
/* 14.1 单次任务：今天到点 / 等于边界 / doing / inbox 提醒；未到点 / 完成 / 归档 / 昨天 / 无日期 / 空 / 非法不提醒 */
const singleTasks = [
  rtask("s-due", "单次今天到点", { remindTime: "09:00" }),
  rtask("s-eq", "边界等于", { remindTime: "10:00" }),
  rtask("s-future", "未到点", { remindTime: "11:00" }),
  rtask("s-done", "已完成", { status: "done", completedAt: RT }),
  rtask("s-arch", "已归档", { status: "archived" }),
  rtask("s-yest", "昨天到期", { dueDate: "2026-12-20" }),
  rtask("s-doing", "进行中", { status: "doing" }),
  rtask("s-inbox", "收集箱", { status: "inbox" }),
  rtask("s-nodate", "无日期", { dueDate: "" }),
  rtask("s-empty", "空提醒", { remindTime: "" }),
  rtask("s-bad", "非法提醒", { remindTime: "9:30" })
];
const singleDue = Tasks.dueReminders(singleTasks, {}, RT, RN).map((r) => r.id);
assert.deepEqual([...singleDue].sort(), ["s-due", "s-eq", "s-doing", "s-inbox"].sort(), "单次：今天到点/等于/进行中/收集箱提醒；其余不提醒", singleDue);
const sOne = Tasks.dueReminders([rtask("s-due", "单次今天到点", { remindTime: "09:00" })], {}, RT, RN)[0];
assert.deepEqual(sOne, { id: "s-due", title: "单次今天到点", remindTime: "09:00", recurring: false }, "单次提醒项字段固定");
/* 14.2 周期任务：daily 今天 due、weekly 未达上限提醒；done / rest / 暂停 / 结束 / 归档 / skip 不提醒 */
const recTasks = [
  rtask("r-daily", "每日到点", { schedType: "daily", schedN: 1, remindTime: "00:00" }),
  rtask("r-daily-done", "每日今天已完成", { schedType: "daily", schedN: 1, remindTime: "00:00" }),
  rtask("r-weeklyon-rest", "每周三非今天", { schedType: "weeklyOn", schedN: 3, remindTime: "00:00" }),
  rtask("r-weekly-cap", "每周未达上限", { schedType: "weekly", schedN: 1, remindTime: "00:00" }),
  rtask("r-paused", "暂停每日", { schedType: "daily", schedN: 1, active: false, remindTime: "00:00" }),
  rtask("r-ended", "已结束每日", { schedType: "daily", schedN: 1, dueDate: "2026-12-01", createdAt: "2026-12-01", endDate: "2026-12-10", remindTime: "00:00" }),
  rtask("r-arch", "归档每日", { schedType: "daily", schedN: 1, status: "archived", remindTime: "00:00" }),
  rtask("r-skip", "今天跳过", { schedType: "daily", schedN: 1, remindTime: "00:00" })
];
const recLogs = { "r-daily-done": { [RT]: true }, "r-skip": { [RT]: "skip" } };
const recDue = Tasks.dueReminders(recTasks, recLogs, RT, RN).map((r) => r.id);
assert.deepEqual([...recDue].sort(), ["r-daily", "r-weekly-cap"].sort(), "周期：daily 今天 due、weekly 未达上限提醒；done/rest/暂停/结束/归档/skip 不提醒", recDue);
const rOne = Tasks.dueReminders([rtask("r-daily", "每日到点", { schedType: "daily", schedN: 1 })], {}, RT, RN)[0];
assert.equal(rOne.recurring, true, "周期提醒项 recurring=true");
/* 14.3 排序：remindTime 升序，同时间按 title 升序 */
const sortTasks = [
  rtask("z", "B 晚", { remindTime: "09:00" }),
  rtask("a", "A 早", { remindTime: "08:00" }),
  rtask("b", "C 早", { remindTime: "08:00" })
];
assert.deepEqual(Tasks.dueReminders(sortTasks, {}, RT, RN).map((r) => r.id), ["a", "b", "z"], "按 remindTime 升序、同时间按 title 升序");
/* 14.4 不改入参 */
const mut = [rtask("m", "不改入参", { remindTime: "09:00" })];
const mutSnap = JSON.stringify(mut);
Tasks.dueReminders(mut, {}, RT, RN);
assert.equal(JSON.stringify(mut), mutSnap, "dueReminders 不改入参数组 / 对象");
/* 14.5 空参 / 非法参数返回 [] */
assert.deepEqual(Tasks.dueReminders([], {}, RT, RN), []);
assert.deepEqual(Tasks.dueReminders(null, {}, RT, RN), []);
assert.deepEqual(Tasks.dueReminders(undefined, {}, RT, RN), []);
assert.deepEqual(Tasks.dueReminders([], {}, "2026-13-40", RN), []);
assert.deepEqual(Tasks.dueReminders([], {}, RT, "10:0"), []);
assert.deepEqual(Tasks.dueReminders([], {}, RT, ""), []);
assert.deepEqual(Tasks.dueReminders([{ id: "x" }], {}, RT, RN), [], "缺 title 跳过");
assert.deepEqual(Tasks.dueReminders([{ title: "x" }], {}, RT, RN), [], "缺 id 跳过");

/* ============ 15. P2-E 补测：异常数据 / 农历与周序边界 / 提醒边界 / 共享原语一致性 ============ */

/* 15.1 completionHistory 异常数据与 limit 边界（P1③ 抽屉完成历史） */
const histT2 = p1Rec({ schedType: "daily", dueDate: "2026-12-01" });
const dirtyLogs = {
  "2026-12-20": true,
  "2026-12-19": "done",
  "2026-13-99": true,      /* 非法日期键 */
  "not-a-date": true,      /* 非法日期键 */
  "2026-12-18": 1,         /* 非 done 真值（数字） */
  "2026-12-17": "yes",     /* 非 done 真值（字符串） */
  "2026-12-16": {},        /* 非 done 真值（对象） */
  "2026-12-15": false,     /* 假值 */
  "2026-12-14": "skip"     /* 例外值不计完成 */
};
assert.deepEqual(Tasks.completionHistory(histT2, dirtyLogs), ["2026-12-20", "2026-12-19"], "异常键 / 非 done 真值 / skip 均被过滤");
assert.deepEqual(Tasks.completionHistory(histT2, histLogs, 2.9), ["2026-12-20", "2026-12-19"], "小数 limit 向下取整");
assert.deepEqual(Tasks.completionHistory(histT2, histLogs, ""), ["2026-12-20", "2026-12-19", "2026-12-16", "2026-12-15"], "空串 limit 回退默认 12（样本 4 条全收）");
const many15 = {};
for (let i = 1; i <= 15; i++) many15["2026-12-" + String(i).padStart(2, "0")] = true;
assert.equal(Tasks.completionHistory(histT2, many15, 99999).length, 15, "超大 limit 不报错且收全部（内部上限 10000）");
assert.deepEqual(Tasks.completionHistory(histT2, histLogs, -3), [], "负 limit → []");

/* 15.2 monthlyWeekday 第 5 个 = 当月最后一个该星期（当月仅 4 个时仍成立） */
const mw4 = { schedType: "monthlyWeekday", schedN: 5, schedExtra: "3", dueDate: "2026-11-01" };
assert.equal(on(mw4, "2026-11-25"), true, "2026-11 仅 4 个周三，最后一个 11-25 仍算 n=5（最后一个）");
assert.equal(on(mw4, "2026-11-18"), false, "非最后一个周三不匹配 n=5");

/* 15.3 yearly 2-29 闰年正日（平年回退已在 13.6 覆盖） */
assert.equal(on(leapYr, "2024-02-29"), true, "闰年锚点正日 2024-02-29 匹配");
assert.equal(on(leapYr, "2028-02-29"), true, "下一个闰年 2028-02-29 匹配");

/* 15.4 lunarYearly 跨年正月初一 / 月小三十回退廿九 / 闰月按非闰月匹配 */
const luCNY = { schedType: "lunarYearly", schedN: 1, schedExtra: "1-1", dueDate: "2026-01-01" };
assert.equal(on(luCNY, "2026-02-17"), true, "农历正月初一 2026 = 公历 02-17（跨年公历）");
assert.equal(on(luCNY, "2026-02-16"), false, "正月初一前一天不匹配");
assert.equal(on(luCNY, "2027-02-06"), true, "2027 正月初一 = 公历 02-06");
const luSmall = { schedType: "lunarYearly", schedN: 1, schedExtra: "2-30", dueDate: "2026-01-01" };
assert.equal(on(luSmall, "2026-04-16"), true, "农历二月小（29 天）三十回退到廿九 2026-04-16");
assert.equal(on(luSmall, "2026-04-15"), false, "回退日前一天不匹配");
const luLeap = { schedType: "lunarYearly", schedN: 1, schedExtra: "6-1", dueDate: "2025-01-01" };
assert.equal(on(luLeap, "2025-06-25"), true, "lunarYearly 匹配正常六月初一 2025-06-25");
assert.equal(on(luLeap, "2025-07-25"), false, "闰六月初一 2025-07-25 不按闰月匹配（lookup 固定非闰月）");

/* 15.5 dueReminders 边界补充：weekly 打满 rest / monthly 非排程日 / null 日志 / 非法提醒时间 */
const capped = rtask("r-capped", "每周打满", { schedType: "weekly", schedN: 1, remindTime: "09:00" });
assert.deepEqual(Tasks.dueReminders([capped], { "r-capped": { "2026-12-21": true } }, "2026-12-22", "10:00"), [], "weekly 本周打满后 rest 不提醒");
const monthlyRest = rtask("r-monthrest", "每月 15", { schedType: "monthly", schedN: 15, dueDate: "2026-12-15", remindTime: "09:00" });
assert.deepEqual(Tasks.dueReminders([monthlyRest], {}, "2026-12-21", "10:00"), [], "monthly 非排程日 rest 不提醒");
assert.deepEqual(Tasks.dueReminders([rtask("r-null", "空日志", { remindTime: "09:00" })], null, RT, RN).map((r) => r.id), ["r-null"], "taskLogs=null 按空对象处理且正常提醒");
assert.deepEqual(Tasks.dueReminders([rtask("r-badrm", "坏提醒", { remindTime: "9:30" })], {}, RT, RN), [], "非法 remindTime 归一为空、不产生提醒");

/* 15.6 weeklyDays 多选：集合内周五 due、集合外周六 rest */
const wdFri = { schedType: "weeklyDays", schedN: 1, schedExtra: "1,3,5", dueDate: "2026-12-21" };
assert.equal(Tasks.recurState(wdFri, {}, "2026-12-25").state, "due", "周五在多选集合内 → due");
assert.equal(Tasks.recurState(wdFri, {}, "2026-12-26").state, "rest", "周六不在集合 → rest");

/* 15.7 P2-D 共享日期原语：Tasks 委托层与 ScheduleEngine 同输入同输出 */
const probeDates = ["2026-01-01", "2026-02-28", "2026-03-01", "2026-12-31", "2027-01-01", "2024-02-29", "2026-12-21", "2026-12-20"];
probeDates.forEach((d) => {
  assert.strictEqual(Tasks.shiftDateDays(d, 1), SE.shiftDateDays(d, 1), "shiftDateDays +1 一致 " + d);
  assert.strictEqual(Tasks.shiftDateDays(d, -3), SE.shiftDateDays(d, -3), "shiftDateDays -3 一致 " + d);
  assert.strictEqual(Tasks.weekStartMon(d), SE.weekStartOf(d), "weekStart 一致 " + d);
  assert.strictEqual(Tasks.weekdayOf(d), SE.weekdayMon1(d), "weekday 周一=1 一致 " + d);
  assert.strictEqual(Tasks.daysBetween(d, "2026-12-31"), SE.daysBetween(d, "2026-12-31"), "daysBetween 一致 " + d);
});
assert.strictEqual(Tasks.shiftDateDays("bad", 1), SE.shiftDateDays("bad", 1), "非法日期两侧都返回空串");

/* ---- 16. 任务子项清单 checklist（方案 A：挂在大任务上的轻量勾选项） ---- */
{
  const goodRaw = JSON.stringify({ items: [{ id: "c1", text: "一" }], done: { once: ["c1"] } });
  /* 16.1 读取宽容：空串 / 坏 JSON / 畸形结构都当空清单，不抛错 */
  assert.deepEqual(Tasks.normalizeChecklist(""), { items: [], done: {} });
  assert.deepEqual(Tasks.normalizeChecklist("{坏 json"), { items: [], done: {} });
  assert.deepEqual(Tasks.normalizeChecklist(JSON.stringify({ items: [{ id: "a", text: " " }, { text: "无id" }, "x", { id: "a", text: "1" }, { id: "a", text: "重复" }], done: { once: ["a", "不存在", 5] } })),
    { items: [{ id: "a", text: "1" }], done: { once: ["a"] } }, "坏项丢掉、done 里未知 id 丢掉");
  assert.equal(Tasks.checklistRaw({ items: [], done: {} }), "", "空清单统一存空串");

  /* 16.2 单次任务：追加 → 勾选 → 全勾 → 取消勾 */
  let t = { id: "t1", title: "大任务", status: "todo" };
  assert.deepEqual(Tasks.checklistSummary(t, "2026-12-25"), { total: 0, done: 0, allDone: false });
  let r = Tasks.checklistAdd(t, "   ", "c1");
  assert.equal(r.ok, false);
  r = Tasks.checklistAdd(t, "写方案", "c1");
  assert.equal(r.ok, true);
  t = { id: "t1", title: "大任务", status: "todo", checklist: r.raw };
  r = Tasks.checklistAdd(t, "做实现", "c1");
  assert.equal(r.ok, false, "id 重复拒绝");
  r = Tasks.checklistAdd(t, "x".repeat(121), "c2");
  assert.equal(r.ok, false, "超长拒绝");
  r = Tasks.checklistAdd(t, "做实现", "c2");
  assert.equal(r.ok, true);
  t.checklist = r.raw;
  assert.deepEqual(Tasks.checklistItems(t, "2026-12-25"), [{ id: "c1", text: "写方案", done: false }, { id: "c2", text: "做实现", done: false }]);
  let tg = Tasks.checklistToggle(t, "c1", "2026-12-25");
  assert.equal(tg.ok && tg.checked && !tg.allDone, true);
  t.checklist = tg.raw;
  assert.deepEqual(Tasks.checklistSummary(t, "2099-01-01"), { total: 2, done: 1, allDone: false }, "单次任务作用域固定 once，与日期无关");
  tg = Tasks.checklistToggle(t, "c2", "2026-12-25");
  assert.equal(tg.ok && tg.checked && tg.allDone, true, "全勾 allDone=true");
  t.checklist = tg.raw;
  assert.deepEqual(Tasks.checklistSummary(t, "2026-12-25"), { total: 2, done: 2, allDone: true });
  tg = Tasks.checklistToggle(t, "c2", "2026-12-25");
  assert.equal(tg.ok && !tg.checked && !tg.allDone, true, "取消勾 allDone=false");
  assert.equal(Tasks.checklistToggle(t, "不存在", "2026-12-25").ok, false);

  /* 16.3 改名 / 删除 */
  let rn = Tasks.checklistRename(t, "c1", "写清方案");
  assert.equal(rn.ok, true);
  assert.equal(Tasks.checklistItems({ checklist: rn.raw }, "2026-12-25")[0].text, "写清方案");
  assert.equal(Tasks.checklistRename(t, "c1", "").ok, false);
  assert.equal(Tasks.checklistRename(t, "不存在", "x").ok, false);
  t.checklist = tg.raw; /* c1 已勾、c2 已勾 → 取消后只 c1 勾 */
  let rm = Tasks.checklistRemove(t, "c1");
  assert.equal(rm.ok, true);
  assert.deepEqual(Tasks.checklistItems({ checklist: rm.raw }, "2026-12-25").map((x) => [x.id, x.done]), [["c2", false]], "删掉已勾项后剩余项勾选状态不串");
  rm = Tasks.checklistRemove({ checklist: rm.raw }, "c2");
  assert.equal(rm.raw, "", "删光后回空串");

  /* 16.4 周期任务：按天记，每次出现重新勾；toggle 清掉别的日期残留 */
  const rec = (raw) => ({ id: "r1", title: "周期大任务", schedType: "daily", schedN: 1, status: "todo", checklist: raw });
  let ra = Tasks.checklistAdd(rec(""), "步骤A", "s1");
  let rb = Tasks.checklistAdd({ checklist: ra.raw }, "步骤B", "s2");
  let rRaw = rb.raw;
  let d1 = Tasks.checklistToggle(rec(rRaw), "s1", "2026-12-25");
  let d2 = Tasks.checklistToggle(rec(d1.raw), "s2", "2026-12-25");
  assert.equal(d2.allDone, true, "周期任务当天全勾 allDone=true");
  assert.deepEqual(Tasks.checklistSummary(rec(d2.raw), "2026-12-26"), { total: 2, done: 0, allDone: false }, "次日重新从 0 开始");
  assert.equal(JSON.parse(d2.raw).done["2026-12-25"].length, 2);
  const nextDay = Tasks.checklistToggle(rec(d2.raw), "s1", "2026-12-26");
  const dj = JSON.parse(nextDay.raw).done;
  assert.deepEqual(Object.keys(dj), ["2026-12-26"], "切到新一天勾选时清掉旧日期残留");
  assert.equal(nextDay.allDone, false);
  assert.equal(Tasks.checklistToggle(rec(rRaw), "s1", "bad-date").ok, false, "日期非法拒绝");

  /* 16.5 整组替换（MCP 用）：字符串新建、旧 id 保勾选、done 显式覆盖、未出现即删除、全勾判断 */
  let seq = 0;
  const mk = () => "new" + (++seq);
  let rp = Tasks.checklistReplace(rec(""), ["第一步", { text: "第二步" }], "2026-12-25", mk);
  assert.equal(rp.ok, true);
  assert.deepEqual(rp.items, [{ id: "new1", text: "第一步", done: false }, { id: "new2", text: "第二步", done: false }]);
  assert.equal(rp.allDone, false);
  assert.equal(rp.wasAllDone, false);
  rp = Tasks.checklistReplace(rec(rp.raw), [{ id: "new1", text: "第一步(改)", done: true }, "第三步"], "2026-12-25", mk);
  assert.deepEqual(rp.items, [{ id: "new1", text: "第一步(改)", done: true }, { id: "new3", text: "第三步", done: false }]);
  assert.equal(rp.allDone, false, "新增未勾项后不是全勾");
  rp = Tasks.checklistReplace(rec(rp.raw), [{ id: "new1", text: "第一步(改)" }, { id: "new3", text: "第三步", done: true }], "2026-12-25", mk);
  assert.deepEqual(rp.items.map((x) => x.done), [true, true], "旧的勾选不带 done 也沿用");
  assert.equal(rp.allDone, true);
  assert.equal(rp.wasAllDone, false);
  rp = Tasks.checklistReplace(rec(rp.raw), [{ id: "new1", text: "第一步(改)" }, { id: "new3", text: "第三步" }], "2026-12-25", mk);
  assert.equal(rp.wasAllDone, true, "替换前已全勾 wasAllDone=true");
  assert.equal(rp.allDone, true);
  rp = Tasks.checklistReplace(rec(rp.raw), [], "2026-12-25", mk);
  assert.equal(rp.ok, true);
  assert.equal(rp.raw, "", "传空数组 = 清空清单");
  assert.equal(rp.allDone, false, "空清单不算全勾");
  assert.equal(Tasks.checklistReplace(rec(""), "不是数组", "2026-12-25", mk).ok, false);
  assert.equal(Tasks.checklistReplace(rec(""), ["  "], "2026-12-25", mk).ok, false);
  assert.equal(Tasks.checklistReplace(rec(""), [123], "2026-12-25", mk).ok, false);
  const dupNew = Tasks.checklistReplace(rec(""), [{ id: "a", text: "1" }, { id: "a", text: "2" }], "2026-12-25", mk);
  assert.equal(dupNew.ok, true, "新项 id 撞车时自动换新 id");
  assert.notEqual(dupNew.items[0].id, dupNew.items[1].id);
  assert.equal(Tasks.checklistReplace(rec(goodRaw), [{ id: "c1", text: "1" }, { id: "c1", text: "2" }], "2026-12-25", mk).ok, false, "重复引用已有 id 拒绝");
  assert.equal(Tasks.checklistReplace(rec(""), new Array(31).fill("项").map((x, i) => x + i), "2026-12-25", mk).ok, false, "超过 30 条拒绝");
  const rep = Tasks.checklistReplace(rec(""), [{ id: "固定id", text: "保留指定 id" }], "2026-12-25", mk);
  assert.equal(rep.items[0].id, "固定id", "新项允许自带 id");
  /* 周期任务替换：按今天作用域判断，次日重置 */
  let cr = Tasks.checklistReplace(rec(""), ["A", "B"], "2026-12-25", mk);
  cr = Tasks.checklistReplace(rec(cr.raw), [{ id: "new4", text: "A", done: true }, { id: "new5", text: "B", done: true }], "2026-12-25", mk);
  assert.equal(cr.allDone, true);
  assert.deepEqual(Tasks.checklistItems(rec(cr.raw), "2026-12-26").map((x) => x.done), [false, false], "周期替换只作用于当天");

  /* 16.6 字段校验 + taskFieldErrors 集成 */
  assert.equal(Tasks.checklistFieldError(""), "");
  assert.equal(Tasks.checklistFieldError(goodRaw), "");
  assert.ok(Tasks.checklistFieldError("{坏").includes("JSON"));
  assert.ok(Tasks.checklistFieldError("[]").includes("对象"));
  assert.ok(Tasks.checklistFieldError(JSON.stringify({ items: "x" })).includes("items"));
  assert.ok(Tasks.checklistFieldError(JSON.stringify({ items: [{ id: "", text: "x" }] })).includes("id"));
  assert.ok(Tasks.checklistFieldError(JSON.stringify({ items: [{ id: "a", text: "" }] })).includes("text"));
  assert.ok(Tasks.checklistFieldError(JSON.stringify({ items: [{ id: "a", text: "x" }, { id: "a", text: "y" }] })).includes("重复"));
  assert.ok(Tasks.checklistFieldError(JSON.stringify({ items: [{ id: "a", text: "x" }], done: { once: ["b"] } })).includes("不存在"));
  assert.ok(Tasks.checklistFieldError(JSON.stringify({ items: [{ id: "a", text: "x" }], done: { once: "a" } })).includes("数组"));
  const errsOf = (obj) => Tasks.taskFieldErrors(obj).filter((e) => e.field === "checklist");
  assert.deepEqual(errsOf({ title: "无 checklist 字段" }), [], "缺省合法（旧数据兼容）");
  assert.deepEqual(errsOf({ title: "空 checklist", checklist: "" }), []);
  assert.deepEqual(errsOf({ title: "好 checklist", checklist: goodRaw }), []);
  const badErrs = errsOf({ title: "坏 checklist", checklist: "{坏" });
  assert.equal(badErrs.length, 1);
  assert.equal(badErrs[0].code, "invalid_checklist");
}

/* ---- 17. 习惯子任务清单 habitChecklist*（方案 B：按天作用域的轻量勾选项） ----
 * 与任务 checklist 同形，但固定按天记勾选、跨天复位；不与习惯打卡 / 积分联动（纯函数不产生副作用）。 */
{
  const H = (raw) => ({ id: "h1", name: "早睡", checklist: raw });

  /* 17.1 空清单 / 坏 JSON / 缺字段宽容读取，不抛错 */
  assert.deepEqual(Tasks.habitChecklistItems(H(""), "2026-12-26"), []);
  assert.deepEqual(Tasks.habitChecklistSummary(H("{坏 json"), "2026-12-26"),
    { total: 0, done: 0, allDone: false }, "坏 JSON 当空清单");
  assert.deepEqual(Tasks.habitChecklistSummary(H(null), "2026-12-26"),
    { total: 0, done: 0, allDone: false }, "checklist 缺省当空清单");

  /* 17.2 追加：空文字 / 重复 id / 超长拒绝，正常追加并按天展示 */
  let r = Tasks.habitChecklistAdd(H(""), "   ", "a1", "2026-12-26");
  assert.equal(r.ok, false, "空文字拒绝");
  r = Tasks.habitChecklistAdd(H(""), "喝水", "a1", "2026-12-26");
  assert.equal(r.ok, true);
  let h = H(r.raw);
  r = Tasks.habitChecklistAdd(h, "跑步", "a1", "2026-12-26");
  assert.equal(r.ok, false, "id 重复拒绝");
  r = Tasks.habitChecklistAdd(h, "x".repeat(121), "a2", "2026-12-26");
  assert.equal(r.ok, false, "超长拒绝（沿用 TASK_CHECKLIST.MAX_TEXT=120）");
  r = Tasks.habitChecklistAdd(h, "跑步", "a2", "2026-12-26");
  assert.equal(r.ok, true);
  h.checklist = r.raw;
  assert.deepEqual(Tasks.habitChecklistItems(h, "2026-12-26"), [
    { id: "a1", text: "喝水", done: false },
    { id: "a2", text: "跑步", done: false }
  ]);
  assert.equal(Tasks.habitChecklistSummary(h, "2026-12-26").total, 2);

  /* 17.3 勾选 / 取消勾：当天进度与 allDone；不存在的 id、非法日期拒绝 */
  let tg = Tasks.habitChecklistToggle(h, "a1", "2026-12-26");
  assert.equal(tg.ok && tg.checked && !tg.allDone, true, "勾第一项：checked=true、未全勾");
  h.checklist = tg.raw;
  assert.deepEqual(Tasks.habitChecklistSummary(h, "2026-12-26"), { total: 2, done: 1, allDone: false });
  tg = Tasks.habitChecklistToggle(h, "a2", "2026-12-26");
  assert.equal(tg.checked && tg.allDone, true, "全勾 allDone=true");
  h.checklist = tg.raw;
  tg = Tasks.habitChecklistToggle(h, "a2", "2026-12-26");
  assert.equal(!tg.checked && !tg.allDone, true, "取消勾后 allDone=false");
  assert.equal(Tasks.habitChecklistToggle(h, "不存在", "2026-12-26").ok, false);
  assert.equal(Tasks.habitChecklistToggle(h, "a1", "bad-date").ok, false, "非法日期拒绝");

  /* 17.4 按天作用域：今天勾的明天不生效；次日勾选清掉其它日期残留（与周期任务一致） */
  const day1 = Tasks.habitChecklistToggle(H(r.raw), "a1", "2026-12-26");
  const day2 = Tasks.habitChecklistToggle({ checklist: day1.raw }, "a2", "2026-12-26");
  assert.equal(day2.allDone, true, "当天两项全勾");
  assert.deepEqual(Tasks.habitChecklistSummary({ checklist: day2.raw }, "2026-12-27"),
    { total: 2, done: 0, allDone: false }, "跨天自动复位，昨天的勾选不带过来");
  const nextDay = Tasks.habitChecklistToggle({ checklist: day2.raw }, "a1", "2026-12-27");
  assert.deepEqual(Object.keys(JSON.parse(nextDay.raw).done), ["2026-12-27"], "切到新一天勾选时清掉旧日期桶");

  /* 17.5 改名 / 删除 */
  let rn = Tasks.habitChecklistRename(h, "a1", "喝一杯水");
  assert.equal(rn.ok, true);
  assert.equal(Tasks.habitChecklistItems({ checklist: rn.raw }, "2026-12-26")[0].text, "喝一杯水");
  assert.equal(Tasks.habitChecklistRename(h, "a1", "  ").ok, false, "改名空文字拒绝");
  assert.equal(Tasks.habitChecklistRename(h, "不存在", "x").ok, false);
  let rm = Tasks.habitChecklistRemove(h, "a1");
  assert.equal(rm.ok, true);
  assert.deepEqual(Tasks.habitChecklistItems({ checklist: rm.raw }, "2026-12-26").map((x) => x.id), ["a2"]);
  rm = Tasks.habitChecklistRemove({ checklist: rm.raw }, "a2");
  assert.equal(rm.raw, "", "删光后回空串");

  /* 17.6 新增 / 改名 / 删除保留其它日期桶（只有 toggle 会清残留）；删除项时各日期引用一起清 */
  const seeded = JSON.stringify({
    items: [{ id: "a1", text: "喝水" }, { id: "a2", text: "跑步" }],
    done: { "2026-12-25": ["a1"] }
  });
  let keep = Tasks.habitChecklistAdd(H(seeded), "拉伸", "a3", "2026-12-26");
  assert.deepEqual(JSON.parse(keep.raw).done["2026-12-25"], ["a1"], "add 保留历史日期勾选桶");
  keep = Tasks.habitChecklistRename({ checklist: keep.raw }, "a1", "喝水2");
  assert.deepEqual(JSON.parse(keep.raw).done["2026-12-25"], ["a1"], "rename 保留历史日期勾选桶");
  keep = Tasks.habitChecklistRemove({ checklist: keep.raw }, "a3");
  assert.deepEqual(JSON.parse(keep.raw).done["2026-12-25"], ["a1"], "remove 保留其它日期桶");
  const rmA1 = Tasks.habitChecklistRemove({ checklist: seeded }, "a1");
  assert.equal(JSON.parse(rmA1.raw).done["2026-12-25"], undefined, "删掉的项在历史日期桶里的引用一并清除");

  /* 17.7 数量上限复用 RULES.TASK_CHECKLIST.MAX_ITEMS=30：30 条可加，第 31 条拒绝 */
  let many = H("");
  for (let i = 1; i <= 30; i++) {
    const rr = Tasks.habitChecklistAdd(many, "项" + i, "m" + i, "2026-12-26");
    assert.equal(rr.ok, true, "第 " + i + " 条可加");
    many = { checklist: rr.raw };
  }
  const over = Tasks.habitChecklistAdd(many, "第31条", "m31", "2026-12-26");
  assert.equal(over.ok, false);
  assert.ok(over.error.includes("30"), "超限错误文案带上限数字：" + over.error);
}

console.log("tasks tests passed");