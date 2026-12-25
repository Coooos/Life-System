/* reminder-engine.js — 提醒到点判定纯函数层（零 IO，可单测）
 *
 * 职责：把「任务提醒」和「生日 / 纪念日提醒」汇总成一份待弹通知清单，
 * 每项带稳定 key（当天同一事件只弹一次，崩溃重启也不重弹）。
 * 判定口径复用 js/domain 下的既有纯函数，规则数字只从 rules-config 取。
 *
 * 注意：本模块被 node 服务端 require。domain 模块是 UMD，先在 globalThis 上挂
 * window 再 require，require 时它们会把自身挂到 globalThis，不污染其它测试进程。
 */
"use strict";
if (typeof globalThis.window === "undefined") globalThis.window = globalThis;
require("../js/domain/lunar.js");
const Anni = require("../js/domain/anniversary.js");
const Tasks = require("../js/domain/tasks.js");
const RULES = require("../js/core/rules-config.js");

/* 归一化成数组；脏数据（null / 非数组 / 原始类型）一律按空处理，不抛异常 */
function asArray(v) { return Array.isArray(v) ? v : []; }
function asObject(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }

/* 计算生日 / 纪念日项的附加文案：年龄 / 周年数；不适用则为空串 */
function extraOf(d) {
  if (d.type === "birthday" && d.age != null) return " · 满 " + d.age + " 岁";
  if (d.type === "anniversary" && d.ordinal != null) {
    return " · " + (d.ordinal > 0 ? d.ordinal + " 周年" : "第 1 年");
  }
  return "";
}

/**
 * planReminders({ tasks, taskLogs, anniversaries, today, nowHHMM, leadDays, notified })
 * → 数组，每项 { key, kind, title, body }
 *   - kind: "task"   任务到点提醒（remindTime <= nowHHMM，且今天该做）
 *   - kind: "anni"   生日 / 纪念日提前窗口内提醒
 * notified 是「当天已弹 key 集合」，命中的直接跳过，不进结果。
 * 顺序：任务在前（按 dueReminders 顺序），纪念日在后（按 upcoming 顺序）。
 * 任何入参为 null / 非数组 / 脏数据都不抛异常，也不修改入参。
 */
function planReminders(input) {
  const out = [];
  try {
    const args = asObject(input);
    const tasks = asArray(args.tasks);
    const taskLogs = asObject(args.taskLogs);
    const anniversaries = asArray(args.anniversaries);
    const today = typeof args.today === "string" ? args.today : "";
    const nowHHMM = typeof args.nowHHMM === "string" ? args.nowHHMM : "";
    const notified = asObject(args.notified);
    /* 只有真正弹过（ok）或因环境关闭跳过的（skipped）才算「已处理」；fail 的下一轮还要补 */
    const isDone = (key) => {
      const v = notified[key];
      return v === "ok" || v === "skipped" || v === true;
    };
    const lead = args.leadDays || (RULES.REMIND && RULES.REMIND.leadDays) || 5;

    /* 任务提醒：dueReminders 本身只返回 remindTime <= nowHHMM 且今天到点的项；
     * 电脑睡眠错过时段的，当天之后任意一次 tick 都会补上，天然实现「当天内补弹一次」。 */
    let due = [];
    try { due = asArray(Tasks.dueReminders(tasks, taskLogs, today, nowHHMM)); } catch (e) { due = []; }
    for (const r of due) {
      if (!r || !r.id) continue;
      const key = "task:" + r.id + "@" + today + "@" + r.remindTime;
      if (isDone(key)) continue;
      out.push({
        key,
        kind: "task",
        title: "⏰ " + r.title,
        body: "提醒时间到了（" + r.remindTime + "）"
      });
    }

    /* 生日 / 纪念日：upcoming 已按天数升序；同一次发生只弹一次 */
    let upcoming = [];
    try { upcoming = asArray(Anni.upcoming(anniversaries, today, lead)); } catch (e) { upcoming = []; }
    for (const d of upcoming) {
      if (!d || !d.id) continue;
      const key = "anni:" + d.id + "@" + d.occDate;
      if (isDone(key)) continue;
      const meta = asObject(d.meta);
      const ico = meta.ico || "";
      const label = meta.label || "";
      const title = d.isToday
        ? ico + " 今天是" + d.name + "的" + label
        : d.name + "的" + label + "还有 " + d.days + " 天";
      const body = d.occDate + "（" + d.dateLabel + "）" + extraOf(d) + (d.note ? " · " + d.note : "");
      out.push({ key, kind: "anni", title, body });
    }
  } catch (e) {
    /* 整体计算失败：返回已经算出来的部分；一行都没算出来就返回 [] */
    return out.length ? out : [];
  }
  return out;
}

module.exports = { planReminders };
