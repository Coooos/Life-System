#!/usr/bin/env node
/* daily-brief.js — 每日早报 / 晚报 / 周报：确定性文本 + 自动存档 + 逾期顺延
 *
 * 用法（在 life-system/ 目录下）：
 *   node tools/daily-brief.js morning [--date YYYY-MM-DD] [--rollover] [--no-save] [--json]
 *   node tools/daily-brief.js evening [--date YYYY-MM-DD] [--no-save] [--json]
 *   node tools/daily-brief.js week [--week YYYY-Www | --last] [--no-save] [--json]
 *   node tools/daily-brief.js list [--limit N]
 *   node tools/daily-brief.js show --date YYYY-MM-DD
 *   node tools/daily-brief.js help
 *
 * 设计：
 *   - 直连 SQLite（LifeDb），不依赖 8848 服务；--rollover 时通过 LifeDb.replace 写回 tasks。
 *   - 存档目录默认 <db 所在目录>/briefs/：
 *       YYYY-MM-DD.json   当天早报 + 晚报
 *       week-YYYY-Www.json 周报
 *   - 默认 stdout 只打印消息正文（定时任务原样转发）；--json 打印 { text, facts, ... }。
 *   - 零第三方依赖（只用 node 内置模块）。
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const RULES = require("../js/core/rules-config.js");
require("../js/domain/lunar.js");   // 挂 global.Lunar：Anniversary 的农历换算要用（与 reminder-engine.js 一致）
const Engine = require("../js/domain/engine.js");
const Tasks = require("../js/domain/tasks.js");
const Anniversary = require("../js/domain/anniversary.js");
const { LifeDb } = require("../db/index.js");

const SCHEMA = "daily-brief/1";
const MORNING_LIMIT = 200;
const EVENING_LIMIT = 250;
const WEEK_LIMIT = 400;
const ANNI_LEAD = 3;
const DEFAULT_DB = path.join(__dirname, "..", "db", "life-system.db");

/* ---------- 小工具 ---------- */

function asArray(v) { return Array.isArray(v) ? v : []; }
function asObject(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
function len(s) { return Array.from(String(s)).length; }
function safeTitle(t) { return String((t && t.title) || "").trim() || "（未命名）"; }
function pad2(n) { return String(n).padStart(2, "0"); }

function mdLabel(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ""));
  if (!m) return String(day || "");
  return Number(m[2]) + "月" + Number(m[3]) + "日";
}

function weekdayName(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ""));
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getUTCDay()];
}

function fmtMoney(n) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const s = Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return "¥" + s;
}

/* 截短单条文字，超长加省略号 */
function clip(s, max) {
  const arr = Array.from(String(s == null ? "" : s));
  if (arr.length <= max) return arr.join("");
  return arr.slice(0, Math.max(1, max - 1)).join("") + "…";
}

/* 拼消息并卡字数：head + 若干 {label, items, empty, sep} + foot
 * 超长时从「条数最多」的清单里逐条裁，裁完补「等N项」；仍超长再整体兜底截断。 */
function compose(head, sections, foot, limit) {
  const state = asArray(sections).map((s) => ({
    label: s.label || "",
    items: asArray(s.items).map((x) => String(x)),
    empty: s.empty || "",
    sep: s.sep == null ? "、" : s.sep,
    shown: asArray(s.items).length
  }));
  const build = () => {
    const lines = [];
    if (head) lines.push(head);
    for (const s of state) {
      if (!s.items.length) {
        if (s.empty) lines.push(s.label + s.empty);
        continue;
      }
      const shown = s.items.slice(0, s.shown);
      const rest = s.items.length - shown.length;
      lines.push(s.label + shown.join(s.sep) + (rest > 0 ? "等" + s.items.length + "项" : ""));
    }
    if (foot) lines.push(foot);
    return lines.join("\n");
  };
  let text = build();
  let guard = 0;
  while (len(text) > limit && guard++ < 1000) {
    let pick = null;
    for (const s of state) {
      if (s.shown > 1) {
        const save = len(s.items[s.shown - 1]) + 1;
        if (!pick || save > pick.save) pick = { s, save };
      }
    }
    if (!pick) break;
    pick.s.shown -= 1;
    text = build();
  }
  if (len(text) > limit) {
    const arr = Array.from(text);
    text = arr.slice(0, Math.max(1, limit - 1)).join("") + "…";
  }
  return text;
}

function taskLabel(t, opts) {
  opts = opts || {};
  let s = safeTitle(t);
  let rt = "";
  try { rt = Tasks.remindTimeOf ? String(Tasks.remindTimeOf(t) || "") : ""; } catch (e) { rt = ""; }
  if (rt) s += "（" + rt + "）";
  if (t && t.priority === "high") s += "[高]";
  else if (t && t.priority === "medium") s += "[中]";
  if (opts.rolled) s += "（顺延）";
  return clip(s, 40);
}

/* 单次、未完成、已过期的任务（按到期日升序） */
function overdueSingleTasks(store, day) {
  return asArray(store.tasks)
    .filter((t) => t && !Tasks.isRecurring(t) && Tasks.isOpenStatus(t.status) &&
      t.dueDate && Engine.isValidDate(t.dueDate) && t.dueDate < day)
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)) ||
      ((Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)));
}

/* 逾期顺延：把「单次、未完成、dueDate < day」的任务 dueDate 改成 day，写回 tasks。
 * 只改 dueDate；返回 [{ id, title, from, to }]（没有可顺延的就不写库）。 */
function rolloverOverdue(db, day) {
  const tasks = asArray(db.read("tasks"));
  const moved = [];
  const next = tasks.map((t) => {
    if (!t || Tasks.isRecurring(t) || !Tasks.isOpenStatus(t.status)) return t;
    if (!t.dueDate || !Engine.isValidDate(t.dueDate) || t.dueDate >= day) return t;
    moved.push({ id: t.id, title: safeTitle(t), from: t.dueDate, to: day });
    return Object.assign({}, t, { dueDate: day });
  });
  if (moved.length) {
    db.replace("tasks", next, { source: "daily-brief", sourceRef: day, note: "tools/daily-brief.js rollover" });
  }
  return moved;
}

/* ---------- 早报 ---------- */

/* buildMorning(store, day, { rolled }) → { text, facts }
 * rolled：本次已顺延的 [{ id, title, from, to }]（由 rolloverOverdue 返回） */
function buildMorning(store, day, opts) {
  opts = opts || {};
  const rolled = asArray(opts.rolled);
  const rolledIds = new Set(rolled.map((r) => r.id));
  const tasks = asArray(store.tasks);
  const taskLogs = asObject(store.taskLogs);
  const habitLogs = asObject(store.habitLogs);
  const anniversaries = asArray(store.anniversaries);

  /* 还没顺延的逾期单次任务（--rollover 时这里为空） */
  const overdueLeft = overdueSingleTasks(store, day);
  const overdueIds = new Set(overdueLeft.map((t) => t.id));

  const todayList = Tasks.todayTasks(tasks, day, taskLogs);
  const mainTasks = todayList.filter((t) => !rolledIds.has(t.id) && !overdueIds.has(t.id));
  const taskItems = mainTasks.map((t) => taskLabel(t));

  const overdueItems = rolled.length
    ? rolled.map((r) => clip(r.title, 40))
    : overdueLeft.map((t) => taskLabel(t));

  const dueHabits = asArray(Engine.dueHabitsOn(store, day));
  const habitDone = dueHabits.filter((h) => Engine.isDoneVal((asObject(habitLogs[h.id]))[day]));
  const habitItems = dueHabits.map((h) => {
    const done = Engine.isDoneVal((asObject(habitLogs[h.id]))[day]);
    return String(h.name || "").trim() + (done ? "✅" : "");
  });

  const up = asArray(Anniversary.upcoming(anniversaries, day, ANNI_LEAD));
  const anniItems = up.map((d) =>
    String(d.name || "").trim() + " " + (d.days === 0 ? "今天" : d.days + "天后"));

  const ym = String(day).slice(0, 7);
  const budget = Number(asObject(store.budgets)[ym]);
  let budgetLine = "";
  let spent = 0;
  if (Number.isFinite(budget) && budget > 0) {
    const fin = Engine.financeStats(store, ym);
    spent = Number(fin.out) || 0;
    budgetLine = "本月已花 " + fmtMoney(spent) + " / 预算 " + fmtMoney(budget);
  }

  const sections = [];
  if (overdueItems.length) {
    sections.push({
      label: rolled.length ? "逾期没做完（已顺延）：" : "已逾期：",
      items: overdueItems
    });
  }
  sections.push({ label: "今日任务：", items: taskItems, empty: "今天没有待办任务" });
  sections.push({
    label: "今日习惯" + (dueHabits.length ? "（" + habitDone.length + "/" + dueHabits.length + "）：" : "："),
    items: habitItems,
    empty: "今天没有要打卡的习惯"
  });
  if (anniItems.length) sections.push({ label: "倒数日：", items: anniItems });
  if (budgetLine) sections.push({ label: "", items: [budgetLine], sep: "" });

  const head = mdLabel(day) + " " + weekdayName(day);
  const text = compose(head, sections, "", MORNING_LIMIT);

  const facts = {
    date: day,
    weekday: weekdayName(day),
    overdue: overdueLeft.map((t) => ({ id: t.id, title: safeTitle(t), dueDate: t.dueDate })),
    rolled: rolled.map((r) => ({ id: r.id, title: r.title, from: r.from, to: r.to })),
    tasks: todayList.map((t) => ({
      id: t.id,
      title: safeTitle(t),
      recurring: Tasks.isRecurring(t),
      priority: t.priority || "none",
      remindTime: (() => { try { return Tasks.remindTimeOf ? String(Tasks.remindTimeOf(t) || "") : ""; } catch (e) { return ""; } })(),
      rolled: rolledIds.has(t.id)
    })),
    habits: {
      due: dueHabits.length,
      done: habitDone.length,
      items: dueHabits.map((h) => ({ id: h.id, name: String(h.name || ""), done: Engine.isDoneVal((asObject(habitLogs[h.id]))[day]) }))
    },
    anniversaries: up.map((d) => ({ id: d.id, name: d.name, days: d.days, occDate: d.occDate })),
    budget: budgetLine ? { month: ym, spent: spent, budget: budget } : null
  };
  return { text: text, facts: facts };
}

/* ---------- 晚报 ---------- */

/* buildEvening(store, day) → { text, facts } */
function buildEvening(store, day) {
  const tomorrow = Tasks.shiftDateDays(day, 1);
  const tasks = asArray(store.tasks);
  const taskLogs = asObject(store.taskLogs);
  const habitLogs = asObject(store.habitLogs);
  const anniversaries = asArray(store.anniversaries);

  /* 今天完成（单次按 completedAt，周期按 taskLogs，口径与周报一致） */
  const sum = Tasks.taskCompletionSummary(tasks, taskLogs, day, day, day);
  const doneSeen = new Set();
  const doneTitles = [];
  for (const d of asArray(sum.done)) {
    const k = d.taskId + "|" + (d.title || "");
    if (doneSeen.has(k)) continue;
    doneSeen.add(k);
    doneTitles.push(clip(String(d.title || "（未命名）"), 30));
  }
  const doneIds = new Set(asArray(sum.done).map((d) => d.taskId));

  /* 习惯 */
  const dueHabits = asArray(Engine.dueHabitsOn(store, day));
  const habitDone = dueHabits.filter((h) => Engine.isDoneVal((asObject(habitLogs[h.id]))[day]));
  const habitMiss = dueHabits.filter((h) => !Engine.isDoneVal((asObject(habitLogs[h.id]))[day]));
  let habitLine;
  if (!dueHabits.length) habitLine = "习惯打卡：今天没有要打卡的习惯";
  else habitLine = "习惯打卡：" + habitDone.length + "/" + dueHabits.length +
    (habitMiss.length ? "（没打卡：" + habitMiss.map((h) => String(h.name || "").trim()).join("、") + "）" : "，全勤✅");

  /* 今天到期 / 逾期但没做完 */
  const undone = Tasks.todayTasks(tasks, day, taskLogs).filter((t) => !doneIds.has(t.id));
  const undoneItems = undone.map((t) => taskLabel(t));

  /* 今天记的账 / 体重 / 训练 */
  const txs = asArray(store.transactions).filter((x) => x && x.date === day);
  const outSum = txs.filter((x) => x.type === "out").reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const inSum = txs.filter((x) => x.type === "in").reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const outCount = txs.filter((x) => x.type === "out").length;
  const weightRec = asArray(store.bodyMetrics).filter((b) => b && b.date === day && b.weight != null && b.weight !== "").pop();
  const workouts = asArray(store.workouts).filter((w) => w && w.date === day);
  const workoutMin = workouts.reduce((s, w) => s + (Number(w.minutes) || 0), 0);
  const logBits = [];
  if (outSum > 0) logBits.push("支出 " + fmtMoney(outSum) + "（" + outCount + " 笔）");
  if (inSum > 0) logBits.push("收入 " + fmtMoney(inSum));
  if (weightRec) logBits.push("体重 " + Number(weightRec.weight) + "kg");
  if (workouts.length) logBits.push("训练 " + workouts.length + " 次" + (workoutMin ? " " + workoutMin + " 分钟" : ""));
  const logLine = logBits.length ? "今天记了：" + logBits.join(" · ") : "";

  /* 明天安排 */
  const singleTomorrow = tasks.filter((t) => t && !Tasks.isRecurring(t) &&
    Tasks.isOpenStatus(t.status) && t.dueDate === tomorrow);
  const recurringTomorrow = tasks.filter((t) => {
    if (!t || !Tasks.isRecurring(t)) return false;
    if (typeof Tasks.isRecurringActive === "function" && !Tasks.isRecurringActive(t)) return false;
    if (Tasks.isRecurringEnded(t, tomorrow)) return false;
    const st = Tasks.recurState(t, asObject(taskLogs[t.id]), tomorrow);
    return st && st.state === "due";
  });
  const tomorrowTasks = singleTomorrow.concat(recurringTomorrow);
  const tomorrowTaskItems = tomorrowTasks.map((t) => taskLabel(t));

  const tomorrowHabits = asArray(Engine.dueHabitsOn(store, tomorrow));
  const tomorrowHabitItems = tomorrowHabits.map((h) => String(h.name || "").trim());

  const up = asArray(Anniversary.upcoming(anniversaries, day, ANNI_LEAD)).filter((d) => d.days >= 1);
  const anniItems = up.map((d) =>
    String(d.name || "").trim() + (d.days === 1 ? " 明天" : " " + d.days + "天后"));

  const head = mdLabel(day) + " " + weekdayName(day) + " 晚报";
  const sections = [
    { label: "今天完成：", items: doneTitles, empty: "今天没有勾选完成的任务" }
  ];
  sections.push({ label: "", items: [habitLine], sep: "" });
  if (logLine) sections.push({ label: "", items: [logLine], sep: "" });
  sections.push({ label: "今天没做完：", items: undoneItems, empty: "今天没有没做完的✅" });
  sections.push({ label: "明天任务：", items: tomorrowTaskItems, empty: "明天没有安排任务" });
  sections.push({ label: "明天习惯：", items: tomorrowHabitItems, empty: "明天没有要打卡的习惯" });
  if (anniItems.length) sections.push({ label: "倒数日：", items: anniItems });

  const text = compose(head, sections, "晚安，早点休息。", EVENING_LIMIT);

  const facts = {
    date: day,
    tomorrow: tomorrow,
    done: asArray(sum.done).map((d) => ({ taskId: d.taskId, title: d.title, recurring: !!d.recurring })),
    habits: { due: dueHabits.length, done: habitDone.length, missed: habitMiss.map((h) => String(h.name || "")) },
    undone: undone.map((t) => ({ id: t.id, title: safeTitle(t) })),
    log: { outSum: outSum, inSum: inSum, outCount: outCount, weight: weightRec ? Number(weightRec.weight) : null, workouts: workouts.length, workoutMin: workoutMin },
    tomorrowTasks: tomorrowTasks.map((t) => ({ id: t.id, title: safeTitle(t), recurring: Tasks.isRecurring(t) })),
    tomorrowHabits: tomorrowHabits.map((h) => String(h.name || "")),
    anniversaries: up.map((d) => ({ id: d.id, name: d.name, days: d.days, occDate: d.occDate }))
  };
  return { text: text, facts: facts };
}

/* ---------- 周报（自动周复盘） ---------- */

function parseWeekKey(weekKey) {
  const m = /^(\d{4})-W(\d{2})$/.exec(String(weekKey || ""));
  if (!m) throw new Error("周格式应为 YYYY-Www，例如 2026-W52");
  return { year: Number(m[1]), week: Number(m[2]) };
}

/* buildWeek(store, weekKey, today) → { text, facts, since, until } */
function buildWeek(store, weekKey, today) {
  const wk = parseWeekKey(weekKey);
  const since = Engine.mondayOfWeek(wk.year, wk.week);
  const until = Tasks.shiftDateDays(since, 6);
  const end = today < until ? today : until; /* 只统计到今天 */
  const tasks = asArray(store.tasks);
  const taskLogs = asObject(store.taskLogs);
  const habitLogs = asObject(store.habitLogs);

  const sum = Tasks.taskCompletionSummary(tasks, taskLogs, since, end, today);
  const doneSeen = new Set();
  const doneTitles = [];
  for (const d of asArray(sum.done)) {
    const k = d.taskId + "|" + (d.title || "");
    if (doneSeen.has(k)) continue;
    doneSeen.add(k);
    doneTitles.push(clip(String(d.title || "（未命名）"), 30));
  }

  let hDue = 0, hDone = 0;
  for (let d = since; d <= end; d = Tasks.shiftDateDays(d, 1)) {
    for (const h of asArray(Engine.dueHabitsOn(store, d))) {
      hDue += 1;
      if (Engine.isDoneVal((asObject(habitLogs[h.id]))[d])) hDone += 1;
    }
  }
  const hRate = hDue ? Math.round((hDone / hDue) * 100) : null;

  const txs = asArray(store.transactions).filter((x) => x && x.date >= since && x.date <= until);
  const outSum = txs.filter((x) => x.type === "out").reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const inSum = txs.filter((x) => x.type === "in").reduce((s, x) => s + (Number(x.amount) || 0), 0);
  const catMap = {};
  for (const x of txs) {
    if (x.type !== "out") continue;
    const c = String(x.category || "其他");
    catMap[c] = (catMap[c] || 0) + (Number(x.amount) || 0);
  }
  let topCat = "", topCatAmt = 0;
  for (const [c, v] of Object.entries(catMap)) if (v > topCatAmt) { topCat = c; topCatAmt = v; }

  const workouts = asArray(store.workouts).filter((w) => w && w.date >= since && w.date <= until);
  const workoutMin = workouts.reduce((s, w) => s + (Number(w.minutes) || 0), 0);

  const openDue = tasks.filter((t) => t && !Tasks.isRecurring(t) && Tasks.isOpenStatus(t.status) &&
    t.dueDate && t.dueDate >= since && t.dueDate <= until);

  const weekNum = wk.week;
  const head = wk.year + "年第" + weekNum + "周（" + mdLabel(since).replace("月", ".").replace("日", "") +
    "–" + mdLabel(until).replace("月", ".").replace("日", "") + "）";

  const sections = [
    { label: "完成：", items: doneTitles, empty: "这周没有勾选完成的任务" },
    {
      label: "习惯：",
      items: hDue ? [hDone + "/" + hDue + (hRate == null ? "" : "（" + hRate + "%）")] : [],
      empty: "这周没有要打卡的习惯"
    },
    {
      label: "花销：",
      items: outSum > 0 || inSum > 0
        ? ["支出 " + fmtMoney(outSum) + (topCat ? "（" + topCat + " " + fmtMoney(topCatAmt) + "）" : "") +
            (inSum > 0 ? " · 收入 " + fmtMoney(inSum) : "")]
        : [],
      empty: "这周没有记账"
    }
  ];
  if (workouts.length) sections.push({ label: "训练：", items: [workouts.length + " 次" + (workoutMin ? " · " + workoutMin + " 分钟" : "")] });
  sections.push({
    label: "周期任务：",
    items: ["错过 " + (sum.counts.missed || 0) + " 次" + ((sum.counts.skipped || 0) ? " · 跳过 " + sum.counts.skipped + " 次" : "")]
  });
  sections.push({ label: "没做完的任务：", items: openDue.length ? [openDue.length + " 件"] : [], empty: "0 件" });

  const text = compose(head, sections, "", WEEK_LIMIT);
  const facts = {
    week: weekKey,
    since: since,
    until: until,
    through: end,
    done: asArray(sum.done).map((d) => ({ taskId: d.taskId, title: d.title, date: d.date, recurring: !!d.recurring })),
    counts: sum.counts,
    habits: { due: hDue, done: hDone, rate: hRate },
    finance: { out: outSum, in: inSum, topCategory: topCat || null, topAmount: topCatAmt },
    workouts: { count: workouts.length, minutes: workoutMin },
    openDue: openDue.map((t) => ({ id: t.id, title: safeTitle(t), dueDate: t.dueDate }))
  };
  return { text: text, facts: facts, since: since, until: until };
}

/* ---------- 存档读写 ---------- */

function readJsonFile(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return null; }
}

function writeArchive(dir, name, patch) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  const cur = readJsonFile(file) || {};
  const next = Object.assign({ schema: SCHEMA }, cur, patch);
  fs.writeFileSync(file, JSON.stringify(next, null, 2) + "\n", "utf8");
  return file;
}

function listArchives(briefsDir) {
  if (!fs.existsSync(briefsDir)) return { days: [], weeks: [] };
  const files = fs.readdirSync(briefsDir);
  const days = files
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort()
    .reverse()
    .map((f) => {
      const j = readJsonFile(path.join(briefsDir, f)) || {};
      return {
        date: f.slice(0, 10),
        morning: !!(j.morning && j.morning.text),
        evening: !!(j.evening && j.evening.text)
      };
    });
  const weeks = files
    .filter((f) => /^week-\d{4}-W\d{2}\.json$/.test(f))
    .sort()
    .reverse()
    .map((f) => f.slice(5, f.length - 5));
  return { days: days, weeks: weeks };
}

function showArchive(briefsDir, day) {
  const j = readJsonFile(path.join(briefsDir, day + ".json"));
  if (!j) return null;
  return {
    date: day,
    morning: (j.morning && j.morning.text) || "",
    evening: (j.evening && j.evening.text) || ""
  };
}

/* ---------- 运行入口 ---------- */

function runMorning(opts) {
  const day = opts.day;
  let rolled = [];
  if (opts.rollover && !opts.noSave) rolled = rolloverOverdue(opts.db, day);
  const built = buildMorning(opts.db.all(), day, { rolled: rolled });
  let archived = null;
  if (!opts.noSave) {
    archived = writeArchive(opts.briefsDir, day + ".json", {
      date: day,
      morning: { text: built.text, facts: built.facts, savedAt: new Date().toISOString() }
    });
  }
  return { text: built.text, facts: built.facts, rolled: rolled, archived: archived };
}

function runEvening(opts) {
  const day = opts.day;
  const built = buildEvening(opts.db.all(), day);
  let archived = null;
  if (!opts.noSave) {
    archived = writeArchive(opts.briefsDir, day + ".json", {
      date: day,
      evening: { text: built.text, facts: built.facts, savedAt: new Date().toISOString() }
    });
  }
  return { text: built.text, facts: built.facts, archived: archived };
}

function runWeek(opts) {
  const built = buildWeek(opts.db.all(), opts.week, opts.today);
  let archived = null;
  if (!opts.noSave) {
    archived = writeArchive(opts.briefsDir, "week-" + opts.week + ".json", {
      week: opts.week,
      since: built.since,
      until: built.until,
      text: built.text,
      facts: built.facts,
      savedAt: new Date().toISOString()
    });
  }
  return { text: built.text, facts: built.facts, since: built.since, until: built.until, archived: archived };
}

/* ---------- 命令行 ---------- */

function usage() {
  return [
    "daily-brief.js — 每日早报 / 晚报 / 周报（确定性文本 + 自动存档）",
    "",
    "用法：",
    "  node tools/daily-brief.js morning [--date YYYY-MM-DD] [--rollover] [--no-save] [--json]",
    "  node tools/daily-brief.js evening [--date YYYY-MM-DD] [--no-save] [--json]",
    "  node tools/daily-brief.js week [--week YYYY-Www | --last] [--no-save] [--json]",
    "  node tools/daily-brief.js list [--limit N]",
    "  node tools/daily-brief.js show --date YYYY-MM-DD",
    "",
    "开关：",
    "  --date <YYYY-MM-DD>  指定哪一天（默认今天）",
    "  --rollover           morning 专用：把逾期未做的单次任务顺延到今天（写回 tasks）",
    "  --no-save            只打印预演，不写存档、不顺延、不改库",
    "  --week <YYYY-Www>    week 专用：指定 ISO 周（默认本周）",
    "  --last               week 专用：看上周",
    "  --db <文件>          数据库文件（默认 db/life-system.db）",
    "  --briefs-dir <目录>  存档目录（默认 <db 同目录>/briefs）",
    "  --json               输出 { text, facts, ... } JSON 而不是纯文本",
    "",
    "存档：<briefs-dir>/YYYY-MM-DD.json（早/晚）与 week-YYYY-Www.json（周报）",
    "回查：list 看有哪些天；show --date YYYY-MM-DD 看当天早报+晚报；week --last 看上周"
  ].join("\n");
}

function parseArgs(argv) {
  const out = {
    cmd: "", date: "", week: "", last: false, db: DEFAULT_DB, briefsDir: "",
    limit: 10, rollover: false, noSave: false, json: false, help: false
  };
  const args = Array.isArray(argv) ? argv.slice() : [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith("-")) {
      if (!out.cmd) out.cmd = a;
      else throw new Error("多余的参数：" + a);
      continue;
    }
    function need() {
      const v = args[++i];
      if (v == null || v.startsWith("--")) throw new Error(a + " 缺值");
      return v;
    }
    if (a === "--date") out.date = need();
    else if (a === "--week") out.week = need();
    else if (a === "--last") out.last = true;
    else if (a === "--db") out.db = need();
    else if (a === "--briefs-dir") out.briefsDir = need();
    else if (a === "--limit") out.limit = Math.max(1, Number(need()) || 10);
    else if (a === "--rollover") out.rollover = true;
    else if (a === "--no-save") out.noSave = true;
    else if (a === "--json") out.json = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error("未知参数：" + a);
  }
  if (out.date && !Engine.isValidDate(out.date)) throw new Error("--date 不是合法日期（YYYY-MM-DD）：" + out.date);
  if (out.week && !/^\d{4}-W\d{2}$/.test(out.week)) throw new Error("--week 格式应为 YYYY-Www：" + out.week);
  return out;
}

function openDb(dbFile) {
  return new LifeDb(dbFile).open();
}

function main(argv) {
  let opt;
  try { opt = parseArgs(argv); } catch (e) { console.error("参数错误：" + e.message); process.exitCode = 2; return; }
  if (opt.help || !opt.cmd || opt.cmd === "help") { console.log(usage()); return; }

  const today = Engine.today();
  const briefsDir = opt.briefsDir || path.join(path.dirname(opt.db), "briefs");

  if (opt.cmd === "list") {
    const res = listArchives(briefsDir);
    const days = res.days.slice(0, opt.limit);
    if (!days.length && !res.weeks.length) { console.log("还没有存档：" + briefsDir); return; }
    if (opt.json) { console.log(JSON.stringify({ dir: briefsDir, days: days, weeks: res.weeks }, null, 2)); return; }
    for (const d of days) {
      console.log(d.date + "  早 " + (d.morning ? "✓" : "—") + "  晚 " + (d.evening ? "✓" : "—"));
    }
    for (const w of res.weeks.slice(0, opt.limit)) console.log("week-" + w + "  周报 ✓");
    return;
  }

  if (opt.cmd === "show") {
    if (!opt.date) { console.error("show 需要 --date YYYY-MM-DD"); process.exitCode = 2; return; }
    const a = showArchive(briefsDir, opt.date);
    if (!a) { console.error("没有 " + opt.date + " 的存档（" + briefsDir + "）"); process.exitCode = 1; return; }
    if (opt.json) { console.log(JSON.stringify(a, null, 2)); return; }
    const parts = [];
    if (a.morning) parts.push(a.morning);
    if (a.evening) parts.push(a.evening);
    console.log(parts.join("\n\n"));
    return;
  }

  if (!["morning", "evening", "week"].includes(opt.cmd)) {
    console.error("未知子命令：" + opt.cmd + "（用 help 看用法）");
    process.exitCode = 2;
    return;
  }
  if (opt.db !== ":memory:" && !fs.existsSync(opt.db)) {
    console.error("找不到数据库：" + opt.db);
    process.exitCode = 1;
    return;
  }

  const db = openDb(opt.db);
  try {
    if (opt.cmd === "morning") {
      const day = opt.date || today;
      const res = runMorning({ db: db, briefsDir: briefsDir, day: day, rollover: opt.rollover, noSave: opt.noSave });
      if (opt.json) console.log(JSON.stringify(res, null, 2));
      else console.log(res.text);
      return;
    }
    if (opt.cmd === "evening") {
      const day = opt.date || today;
      const res = runEvening({ db: db, briefsDir: briefsDir, day: day, noSave: opt.noSave });
      if (opt.json) console.log(JSON.stringify(res, null, 2));
      else console.log(res.text);
      return;
    }
    if (opt.cmd === "week") {
      const week = opt.week || (opt.last ? Engine.shiftWeek(Engine.currentWeekKey(), -1) : Engine.currentWeekKey());
      const res = runWeek({ db: db, briefsDir: briefsDir, week: week, today: today, noSave: opt.noSave });
      if (opt.json) console.log(JSON.stringify(res, null, 2));
      else console.log(res.text);
    }
  } finally {
    try { db.close(); } catch (e) { /* ignore */ }
  }
}

module.exports = {
  SCHEMA,
  MORNING_LIMIT,
  EVENING_LIMIT,
  WEEK_LIMIT,
  parseArgs,
  compose,
  overdueSingleTasks,
  rolloverOverdue,
  buildMorning,
  buildEvening,
  buildWeek,
  runMorning,
  runEvening,
  runWeek,
  listArchives,
  showArchive,
  usage
};

if (require.main === module) {
  main(process.argv.slice(2));
}