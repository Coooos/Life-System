/* weekly-brief.js — 每周事实数据包 + 提示词 + 模型评语 + 回写（一条命令闭环）
 *
 * 流程：读库 → buildPacket（结构化数据包）→ renderFacts（固定结构的事实段）
 *      → renderPrompt（套 tools/prompts/weekly-brief.md）→ provider 调模型
 *      → 回写两处：数据库 aiReviews 集合 + Obsidian 访谈记录 md 的「AI 评语」小节
 *
 * 用法：
 *   node tools/weekly-brief.js                      # 当前 ISO 周，provider 取配置（默认 dry-run）
 *   node tools/weekly-brief.js --week 2026-W50
 *   node tools/weekly-brief.js --since 2026-11-30 --until 2026-12-08
 *   node tools/weekly-brief.js --no-llm             # 只出数据包 + 提示词，不调模型、不回写
 *   node tools/weekly-brief.js --provider ollama --model qwen2.5:7b
 *
 * 依赖：db/index.js（node:sqlite）、js/domain/engine.js、js/core/rules-config.js、tools/ai-providers.js
 * 零第三方包。脚本独占 aiReviews 集合，前端不读写它。
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const RULES = require("../js/core/rules-config.js");   // 必须先于 engine（engine 读 global.RULES）
const Engine = require("../js/domain/engine.js");
const Tasks = require("../js/domain/tasks.js");
const { LifeDb, DEFAULT_FILE } = require("../db");
const { createProvider, loadConfig, ProviderError } = require("./ai-providers.js");

const TEMPLATE_FILE = path.join(__dirname, "prompts", "weekly-brief.md");
const DEFAULT_OUT = path.join(__dirname, "out");
const PACKET_SCHEMA = "weekly-brief/1";
const PROMPT_BASE_VERSION = "weekly-brief@1";
const MISSING = "缺";

/* ---------------- 参数 ---------------- */

const USAGE = [
  "用法：node tools/weekly-brief.js [选项]",
  "",
  "  --week <YYYY-Www>     指定 ISO 周（默认当前周）",
  "  --since <YYYY-MM-DD>  区间起点；与 --until 必须成对出现，给了就按区间而不是周",
  "  --until <YYYY-MM-DD>  区间终点",
  "  --db <文件>           数据库文件（默认 db/life-system.db）",
  "  --provider <名称>     dry-run / ollama / openai（默认取配置，兜底 dry-run）",
  "  --model <名称>        覆盖配置里的模型名",
  "  --no-llm              只产出数据包与提示词，不调模型、不回写",
  "  --out <目录>          产物目录（默认 tools/out）",
  "  --md-dir <目录>       Obsidian 访谈记录目录（覆盖配置里的 obsidian.interviewDir）",
  "  --no-md               不写 md，只回写数据库",
  "  --help                显示本说明"
].join("\n");

function parseArgs(args) {
  const out = { dbPath: DEFAULT_FILE, out: DEFAULT_OUT };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const next = () => {
      if (i + 1 >= args.length || String(args[i + 1]).startsWith("--")) throw new Error("参数 " + a + " 缺值");
      return args[++i];
    };
    if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--week") out.week = next();
    else if (a === "--since") out.since = next();
    else if (a === "--until") out.until = next();
    else if (a === "--db") out.dbPath = next();
    else if (a === "--provider") out.provider = next();
    else if (a === "--model") out.model = next();
    else if (a === "--out") out.out = next();
    else if (a === "--md-dir") out.mdDir = next();
    else if (a === "--no-llm") out.noLlm = true;
    else if (a === "--no-md") out.noMd = true;
    else throw new Error("未知参数：" + a);
  }
  return out;
}

/* ---------------- 区间 ---------------- */

/* 周模式：ISO 周一 ~ 周日；区间模式：--since/--until。返回 { key, since, until, days, weekKeys } */
function resolveRange(opts, today) {
  const t = today || Engine.today();
  const hasSince = !!opts.since, hasUntil = !!opts.until;
  if (hasSince !== hasUntil) throw new Error("--since 与 --until 必须成对出现");
  let since, until, key;
  if (hasSince) {
    if (!Engine.isValidDate(opts.since)) throw new Error("--since 不是合法日期：" + opts.since);
    if (!Engine.isValidDate(opts.until)) throw new Error("--until 不是合法日期：" + opts.until);
    if (opts.since > opts.until) throw new Error("--since 晚于 --until");
    since = opts.since; until = opts.until; key = since + "~" + until;
  } else {
    const wk = opts.week || Engine.currentWeekKey();
    const m = /^(\d{4})-W(\d{2})$/.exec(wk);
    if (!m) throw new Error("--week 格式应为 2026-W50：" + wk);
    since = Engine.mondayOfWeek(+m[1], +m[2]);
    until = Engine.shiftDateDays(since, 6);
    key = wk;
  }
  const days = [];
  for (let d = since; d <= until; d = Engine.shiftDateDays(d, 1)) days.push(d);
  const weekKeys = [];
  for (const d of days) {
    const wk = Engine.weekKeyOf(d);
    if (wk && !weekKeys.includes(wk)) weekKeys.push(wk);
  }
  return { key, since, until, days, weekKeys };
}

/* ---------------- 数据包 ---------------- */

function round2(n) { return Math.round(n * 100) / 100; }

/* 区间内打卡统计：只算「已经过去的日子」，未来的空白不算未打卡 */
function habitStats(store, days, today) {
  const ctx = Engine.habitCtx(store);
  const counted = days.filter((d) => d <= today);
  const per = {};
  let done = 0, miss = 0, blank = 0;
  for (const day of counted) {
    /* 只统计当天「应做」的习惯：habitsOn 只过滤在场（启用/未归档/存在期），
     * 休息日（如每周一三五的习惯在周末）不能算成未打卡，否则分母虚高、完成率被拉低。
     * 与页面/Engine.dueHabitsOn 同一口径。 */
    for (const h of Engine.dueHabitsOn(store, day, ctx)) {
      const p = per[h.id] || (per[h.id] = { id: h.id, name: h.name, done: 0, miss: 0, blank: 0 });
      const v = ((store.habitLogs || {})[h.id] || {})[day];
      if (Engine.isDoneVal(v)) { p.done++; done++; }
      else if (Engine.isMissVal(v)) { p.miss++; miss++; }
      else { p.blank++; blank++; }
    }
  }
  const total = done + miss + blank;
  return {
    countedDays: counted.length,
    perHabit: Object.values(per),
    done, miss, blank,
    rate: total ? Math.round((done / total) * 100) : null
  };
}

function financeInRange(store, since, until) {
  const txs = (store.transactions || []).filter((t) => t.date && t.date >= since && t.date <= until);
  let income = 0, expense = 0;
  const cats = {};
  let reviewed = 0;
  for (const t of txs) {
    const amt = Number(t.amount) || 0;
    if (t.type === "in") income += amt;
    else {
      expense += amt;
      const c = t.category || "其他";
      cats[c] = (cats[c] || 0) + amt;
    }
    if (t.review_verdict) reviewed++;
  }
  const outTxs = txs.filter((t) => t.type === "out");
  return {
    txCount: txs.length,
    income: round2(income), expense: round2(expense), balance: round2(income - expense),
    byCategory: Object.keys(cats).map((c) => ({ category: c, amount: round2(cats[c]) }))
      .sort((a, b) => b.amount - a.amount),
    outCount: outTxs.length,
    reviewed
  };
}

/* 区间内任务事实（P1② 统一口径，事实源 Tasks.taskCompletionSummary）：
 * completed = 单次 status done + 周期 taskLogs done（含旧布尔 true / "done" 字符串 / moved-in 目标日完成）；
 * skipped/moved/missed 只来自周期任务日志与固定日排程；openDue 保持 P1① 原逻辑不动。
 * today 由 buildPacket 注入，不用 Engine.today() 兜底，保证测试可固定。 */
function tasksInRange(store, since, until, today) {
  const tasks = store.tasks || [];
  const summary = Tasks.taskCompletionSummary(tasks, store.taskLogs || {}, since, until, today);
  /* completed 只来自统一事实源 summary.done：单次 status done + 周期 taskLogs done；
   * 周期任务 status==="done" 是 P1① 明确的脏数据（周期完成只看 taskLogs），不在周报适配层补算。 */
  const completed = summary.done.map((d) => ({
    title: d.title,
    completedAt: d.date,
    taskId: d.taskId,
    kind: d.recurring ? "recurring" : "once"
  }));
  completed.sort((a, b) => (a.completedAt < b.completedAt ? -1 : a.completedAt > b.completedAt ? 1 : 0)
    || String(a.title || "").localeCompare(String(b.title || ""))
    || String(a.taskId || "").localeCompare(String(b.taskId || "")));

  /* 已结束重复（endDate < 区间终点 until；endDate === until 当天仍有效，保留）不进 openDue；
   * 单次任务 isRecurringEnded 恒 false，不受影响。completed 统计不看 endDate。 */
  const openDue = tasks
    .filter((t) => (t.status === "todo" || t.status === "doing" || t.status === "inbox")
      && t.dueDate && t.dueDate <= until && !Tasks.isRecurringEnded(t, until))
    .map((t) => ({ title: t.title, dueDate: t.dueDate, priority: t.priority || "none" }))
    .sort((a, b) => (a.dueDate > b.dueDate ? 1 : -1))
    .slice(0, 10);

  const skipped = summary.skipped.map((s) => ({ title: s.title, date: s.date, taskId: s.taskId }));
  const moved = summary.moved.map((m) => ({ title: m.title, date: m.date, to: m.to, taskId: m.taskId }));
  const missed = summary.missed.map((m) => ({ title: m.title, date: m.date, taskId: m.taskId }));

  return {
    completed,
    openDue,
    skipped,
    moved,
    missed,
    counts: {
      done: summary.counts.done,
      skipped: summary.counts.skipped,
      moved: summary.counts.moved,
      missed: summary.counts.missed
    }
  };
}

function goalsSnapshot(store, days) {
  const months = [];
  for (const d of days) { const ym = d.slice(0, 7); if (!months.includes(ym)) months.push(ym); }
  const items = [];
  for (const ym of months) {
    for (const g of (store.goals || {})[ym] || []) {
      items.push({ ym, text: g.text, status: g.status || "", progress: Math.round(Engine.goalProgress(g) * 100) });
    }
  }
  const yearGoals = (store.yearGoals || []).filter((y) => !y.archived)
    .map((y) => ({ text: y.text, done: !!y.done }));
  return { months, items, yearGoals };
}

function pointsInRange(store, since, until) {
  let earned = 0, spent = 0;
  for (const p of store.pointLogs || []) {
    if (!p.date || p.date < since || p.date > until) continue;
    const v = Number(p.points) || 0;
    if (p.kind === "spend") spent += v; else earned += v;
  }
  return { earned, spent };
}

/* 上一个等长区间：用来对比。区间不是整周时也能用 */
function prevWindow(store, range, today) {
  const prevUntil = Engine.shiftDateDays(range.since, -1);
  const prevSince = Engine.shiftDateDays(prevUntil, -(range.days.length - 1));
  const days = [];
  for (let d = prevSince; d <= prevUntil; d = Engine.shiftDateDays(d, 1)) days.push(d);
  const weekKeys = [];
  for (const d of days) { const wk = Engine.weekKeyOf(d); if (wk && !weekKeys.includes(wk)) weekKeys.push(wk); }
  const scores = weekKeys.map((k) => Engine.weekAvgScore(store, k)).filter((v) => v !== null);
  const habits = habitStats(store, days, today);
  return {
    since: prevSince, until: prevUntil, weekKeys,
    avg: scores.length ? Engine.r1(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    habitRate: habits.rate
  };
}

/* 结构化数据包：字段固定，缺数据写 null，不猜、不补 */
function buildPacket(store, range, options = {}) {
  const today = options.today || Engine.today();
  const weekReviews = range.weekKeys.map((wk) => {
    const dims = (store.weekScores || {})[wk] || null;
    const sm = (store.weekSummaries || {})[wk] || null;
    return {
      weekKey: wk,
      dims,
      avg: Engine.weekAvgScore(store, wk),
      summary: sm ? {
        highlights: sm.highlights || "", shortcomings: sm.shortcomings || "",
        nextPlan: sm.nextPlan || "", score: sm.score === undefined ? null : sm.score
      } : null
    };
  });
  const habits = habitStats(store, range.days, today);
  const activeHabits = ((store.habits || []).filter((h) => h.active && !h.archived)).map((h) => ({ id: h.id, name: h.name }));
  const tasks = tasksInRange(store, range.since, range.until, today);
  const goals = goalsSnapshot(store, range.days);
  const finance = financeInRange(store, range.since, range.until);
  const ym = range.until.slice(0, 7);
  const monthStats = Engine.financeStats(store, ym);
  finance.month = ym;
  finance.monthBudget = (store.budgets || {})[ym] === undefined ? null : Number((store.budgets || {})[ym]);
  finance.monthBudgetLeft = Engine.budgetLeft(store, ym);
  finance.monthExpense = round2(monthStats.out);
  const funEvents = (store.funEvents || [])
    .filter((e) => e.date && e.date >= range.since && e.date <= range.until)
    .map((e) => ({ date: e.date, content: e.content }));
  const points = pointsInRange(store, range.since, range.until);
  const prev = prevWindow(store, range, today);

  const missing = [];
  if (!weekReviews.some((w) => w.avg !== null)) missing.push("区间内没有周评分（五维打分）");
  if (!weekReviews.some((w) => w.summary)) missing.push("区间内没有写周复盘（亮点 / 不足 / 下周计划）");
  if (!activeHabits.length) missing.push("没有启用中的习惯");
  if (!habits.countedDays) missing.push("区间内没有已过去的日期，打卡无法统计");
  if (!tasks.completed.length) missing.push("区间内没有已完成的任务");
  if (!finance.txCount) missing.push("区间内没有收支记录");
  if (!goals.items.length) missing.push("本月没有设定目标");
  if (prev.avg === null) missing.push("上一个区间没有周评分，无法对比");

  return {
    schema: PACKET_SCHEMA,
    generatedAt: new Date().toISOString(),
    today,
    range: { key: range.key, since: range.since, until: range.until, days: range.days, weekKeys: range.weekKeys },
    facts: { weekReviews, habits: Object.assign({ active: activeHabits }, habits), tasks, goals, finance, funEvents, points, prev },
    missing
  };
}

/* ---------------- 渲染 ---------------- */

function money(n) { return n === null || n === undefined ? MISSING : "¥" + Number(n).toFixed(2); }
function text(v) { return v === null || v === undefined || String(v).trim() === "" ? MISSING : String(v); }

/* 固定结构的事实段：顺序与小节名写死，脚本不临时拼句子 */
function renderFacts(packet) {
  const f = packet.facts;
  const L = [];

  L.push("### 周复盘");
  for (const w of f.weekReviews) {
    if (w.dims) {
      const dims = Object.keys(w.dims).map((k) => k + " " + w.dims[k]).join(" / ");
      L.push("- " + w.weekKey + "：五维 " + dims + "（均值 " + (w.avg === null ? MISSING : w.avg.toFixed(1) + "/10") + "）");
    } else L.push("- " + w.weekKey + "：五维 " + MISSING);
    const s = w.summary;
    L.push("  - 亮点：" + (s ? text(s.highlights) : MISSING));
    L.push("  - 不足：" + (s ? text(s.shortcomings) : MISSING));
    L.push("  - 下周计划：" + (s ? text(s.nextPlan) : MISSING));
  }

  L.push("");
  L.push("### 习惯打卡（统计到 " + packet.today + "）");
  if (!f.habits.active.length) L.push("- " + MISSING + "：没有启用中的习惯");
  else {
    for (const h of f.habits.perHabit) {
      L.push("- " + h.name + "：完成 " + h.done + " / 主动未完成 " + h.miss + " / 未打卡 " + h.blank);
    }
    L.push("- 合计：完成 " + f.habits.done + "，主动未完成 " + f.habits.miss + "，未打卡 " + f.habits.blank +
      "，完成率 " + (f.habits.rate === null ? MISSING : f.habits.rate + "%"));
  }

  L.push("");
  L.push("### 任务");
  L.push("- 已完成（" + f.tasks.completed.length + "）：" +
    (f.tasks.completed.length
      ? f.tasks.completed.map((t) => t.completedAt + " " + t.title + (t.kind === "recurring" ? "（周期）" : "")).join("；")
      : MISSING));
  L.push("- 未完成且到期 ≤ " + packet.range.until + "（" + f.tasks.openDue.length + "）：" +
    (f.tasks.openDue.length ? f.tasks.openDue.map((t) => t.dueDate + " " + t.title).join("；") : "无"));
  L.push("- 跳过（" + f.tasks.skipped.length + "）：" +
    (f.tasks.skipped.length ? f.tasks.skipped.map((t) => t.date + " " + t.title).join("；") : "无"));
  L.push("- 改期（" + f.tasks.moved.length + "）：" +
    (f.tasks.moved.length ? f.tasks.moved.map((t) => t.date + " → " + t.to + " " + t.title).join("；") : "无"));
  L.push("- 错过（" + f.tasks.missed.length + "）：" +
    (f.tasks.missed.length ? f.tasks.missed.map((t) => t.date + " " + t.title).join("；") : "无"));

  L.push("");
  L.push("### 目标");
  L.push("- 本月（" + f.goals.months.join("、") + "）：" +
    (f.goals.items.length ? f.goals.items.map((g) => (g.progress >= 100 ? "✓" : "○") + g.text + "（" + g.progress + "%）").join("；") : MISSING));
  const yg = f.goals.yearGoals;
  if (!yg.length) L.push("- 年度：" + MISSING);
  else {
    /* 年度目标常有二十来条，全列出来只会淹没重点：给完成数 + 未完成清单（最多 10 条） */
    const undone = yg.filter((y) => !y.done).map((y) => y.text);
    L.push("- 年度：完成 " + yg.filter((y) => y.done).length + "/" + yg.length +
      (undone.length ? "；未完成：" + undone.slice(0, 10).join("；") + (undone.length > 10 ? "（等 " + undone.length + " 条）" : "") : "；没有未完成的"));
  }

  L.push("");
  L.push("### 财务");
  L.push("- 区间：收入 " + money(f.finance.income) + "，支出 " + money(f.finance.expense) + "，结余 " + money(f.finance.balance));
  L.push("- 支出分类：" + (f.finance.byCategory.length ? f.finance.byCategory.map((c) => c.category + " " + money(c.amount)).join("；") : MISSING));
  L.push("- 大额支出评价：已评价 " + f.finance.reviewed + "/" + f.finance.outCount + " 笔");
  L.push("- " + f.finance.month + " 预算：" + money(f.finance.monthBudget) + "，已用 " + money(f.finance.monthExpense) +
    "，剩余 " + money(f.finance.monthBudgetLeft));

  L.push("");
  L.push("### 生活趣事");
  L.push(f.funEvents.length ? f.funEvents.map((e) => "- " + e.date + " " + e.content).join("\n") : "- " + MISSING);

  L.push("");
  L.push("### 积分");
  L.push("- 获得 " + f.points.earned + " 分，消耗 " + f.points.spent + " 分");

  L.push("");
  L.push("### 上一区间对比（" + f.prev.since + " ~ " + f.prev.until + "）");
  L.push("- 周评分：" + (f.prev.avg === null ? MISSING : f.prev.avg.toFixed(1) + "/10"));
  L.push("- 打卡完成率：" + (f.prev.habitRate === null ? MISSING : f.prev.habitRate + "%"));

  return L.join("\n");
}

function loadTemplate() {
  if (!fs.existsSync(TEMPLATE_FILE)) throw new Error("提示词模板不存在：" + TEMPLATE_FILE);
  return fs.readFileSync(TEMPLATE_FILE, "utf8");
}

/* 模板内容变了版本号就变（哈希后缀），方便回看「这条评语是哪版提示词产的」 */
function promptVersion(templateText) {
  return PROMPT_BASE_VERSION + "-" + crypto.createHash("sha256").update(templateText).digest("hex").slice(0, 8);
}

function renderPrompt(templateText, packet) {
  /* 先剥掉模板顶部的 <!-- --> 说明块：里面的占位符示例不能被当成真占位符替换 */
  const body = templateText.replace(/<!--[\s\S]*?-->/g, "").trim();
  const rangeText = packet.range.since + " ~ " + packet.range.until + "（" + packet.range.weekKeys.join("、") + "）";
  const missingText = packet.missing.length ? packet.missing.map((m) => "- " + m).join("\n") : "- 无";
  return body
    .split("{{RANGE}}").join(rangeText)
    .split("{{FACTS}}").join(renderFacts(packet))
    .split("{{MISSING}}").join(missingText);
}

/* ---------------- 回写 ---------------- */

function nowLocal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " +
    p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
}

/* marker / 记录 id 里不再拼 provider/model 原文（模型名可能含特殊字符，也避免原文进 md 标记）：
 * 对 provider + "\0" + model 做 sha1 取前 12 位，区间键保留在前缀用于按周定位。
 * 旧版 id 形如「区间|provider|model」，老 md 文件里的历史标记由 upsertReviewBlock 兼容识别。 */
function reviewMarkerId(rangeKey, providerName, model) {
  const digest = crypto.createHash("sha1")
    .update(String(providerName) + "\u0000" + String(model))
    .digest("hex").slice(0, 12);
  return String(rangeKey) + "|" + digest;
}

/* 旧版明文 marker id：仅用于识别老文件里的历史标记；新写入一律用 reviewMarkerId。 */
function legacyReviewMarkerId(record) {
  return record.rangeKey + "|" + record.provider + "|" + record.model;
}

/* 同一「区间 + provider + model」身份判定。id 改摘要后，老库行 id 是明文格式，
 * 不能再按 r.id !== record.id 去重，否则旧行残留、整表 replace 后变成两条重复记录。 */
function sameReviewIdentity(a, b) {
  return !!a && !!b && a.rangeKey === b.rangeKey && a.provider === b.provider && a.model === b.model;
}

function makeRecord(packet, providerName, model, version, review) {
  return {
    id: reviewMarkerId(packet.range.key, providerName, model),
    rangeKey: packet.range.key,
    weekKey: packet.range.weekKeys[0] || "",
    since: packet.range.since,
    until: packet.range.until,
    provider: providerName,
    model,
    promptVersion: version,
    review,
    createdAt: nowLocal()
  };
}

/* 读出全部记录 → 换掉同一身份那条（新旧 id 都认）→ 整表替换（不带上别人的记录会被软删，所以必须先读全） */
function writeBackDb(db, record) {
  const rows = db.read("aiReviews") || [];
  const next = rows.filter((r) => !sameReviewIdentity(r, record)).concat([record]);
  return db.replace("aiReviews", next, { source: "weekly-brief", sourceRef: record.rangeKey, note: "tools/weekly-brief.js" });
}

/* 访谈记录里「覆盖周：起 ~ 止」与区间有交集的最新一份；没有就返回 null */
function findInterviewFile(dir, since, until) {
  let names;
  try { names = fs.readdirSync(dir); } catch (e) { return null; }
  let best = null;
  for (const name of names) {
    if (!/^\d{4}-\d{2}-\d{2}-.*\.md$/.test(name)) continue;
    let body;
    try { body = fs.readFileSync(path.join(dir, name), "utf8"); } catch (e) { continue; }
    const m = /覆盖周[：:]\s*(\d{4}-\d{2}-\d{2})\s*[~～\-]\s*(\d{4}-\d{2}-\d{2})/.exec(body);
    if (!m) continue;
    if (m[1] <= until && m[2] >= since && (!best || m[1] > best.start)) {
      best = { file: path.join(dir, name), start: m[1] };
    }
  }
  return best ? best.file : null;
}

function reviewBlock(record) {
  return [
    "## AI 评语（" + record.since + " ~ " + record.until + "）",
    "",
    "- 生成时间：" + record.createdAt,
    "- 模型：" + record.provider + " / " + record.model,
    "- 提示词版本：" + record.promptVersion,
    "- 记录 id：" + record.id,
    "",
    record.review.trim()
  ].join("\n");
}

/* 只增改带标记的那一块，绝不碰手写正文；改已有文件前先备份到同目录 .备份/ */
function upsertReviewBlock(dir, record, since) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error("md 目录不存在：" + dir);
  let file = findInterviewFile(dir, record.since, record.until);
  const start = "<!-- ai-review:start " + record.id + " -->";
  const end = "<!-- ai-review:end -->";
  const block = start + "\n" + reviewBlock(record) + "\n" + end;
  let created = false;

  if (!file) {
    file = path.join(dir, since + "-AI周评.md");
    fs.writeFileSync(file, "# " + since + " AI 周评\n\n- 覆盖周：" + record.since + " ~ " + record.until +
      "\n\n> 由 AI 周评脚本（tools/weekly-brief.js 或 tools/agent-brief.js）生成。\n", "utf8");
    created = true;
  }

  let body = fs.readFileSync(file, "utf8");
  /* 先找新 id marker；找不到再找旧版明文 id marker（老文件兼容）。
   * 命中旧 marker 时也用新块（新 id）原位替换，避免旧标记匹配不到而被当成新条目追加、产生重复块。 */
  let i = body.indexOf(start);
  if (i < 0) {
    const legacyStart = "<!-- ai-review:start " + legacyReviewMarkerId(record) + " -->";
    i = body.indexOf(legacyStart);
  }
  if (i >= 0) {
    const j = body.indexOf(end, i);
    if (j < 0) throw new Error("文件里的 ai-review 标记不完整：" + file);
    body = body.slice(0, i) + block + body.slice(j + end.length);
  } else {
    body = body.replace(/\s*$/, "") + "\n\n" + block + "\n";
  }

  if (!created) {
    const backupDir = path.join(dir, ".备份");
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
    fs.copyFileSync(file, path.join(backupDir, path.basename(file) + "." + record.createdAt.replace(/[: ]/g, "") + ".bak"));
  }
  fs.writeFileSync(file, body, "utf8");
  return { file, created };
}

/* ---------------- 主流程 ---------------- */

function writeFile(dir, name, content) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  /* containment：文件名片段（如 provider）若含 ../ 或绝对路径，禁止写到产物目录之外 */
  const base = path.resolve(dir);
  const file = path.resolve(base, name);
  if (file !== base && !file.startsWith(base + path.sep)) {
    throw new Error("拒绝写出产物目录之外的文件：" + name);
  }
  fs.writeFileSync(file, content, "utf8");
  return file;
}

async function run(options = {}) {
  const opts = options;
  const today = opts.today || Engine.today();
  const range = resolveRange(opts, today);

  let db = opts.db || null;
  let opened = false;
  if (!db) {
    const dbPath = path.resolve(opts.dbPath || DEFAULT_FILE);
    if (!fs.existsSync(dbPath)) throw new Error("数据库不存在：" + dbPath);
    db = new LifeDb(dbPath).open();
    opened = true;
  }

  try {
    const store = db.all();
    const packet = buildPacket(store, range, { today });
    const templateText = loadTemplate();
    const version = promptVersion(templateText);
    const prompt = renderPrompt(templateText, packet);

    const outDir = path.resolve(opts.out || DEFAULT_OUT);
    const safeKey = range.key.replace(/[^0-9A-Za-z~.-]/g, "_");
    const packetPath = writeFile(outDir, safeKey + ".packet.json", JSON.stringify(packet, null, 2) + "\n");
    const promptPath = writeFile(outDir, safeKey + ".prompt.md", prompt);

    const result = { range, packet, packetPath, promptPath, promptVersion: version, wroteDb: false, wroteMd: null, record: null };
    if (opts.noLlm) return result;

    const config = opts.config || loadConfig(opts.configPath);
    /* 先验 md 目录：目录写错就在调模型之前停下，别等评语生成完才发现写不进去 */
    const mdDir = opts.mdDir || (config.obsidian && config.obsidian.interviewDir) || "";
    if (!opts.noMd && mdDir && (!fs.existsSync(mdDir) || !fs.statSync(mdDir).isDirectory())) {
      throw new Error("md 目录不存在：" + mdDir + "（改 --md-dir，或配 ai.config.json 的 obsidian.interviewDir，或加 --no-md）");
    }
    const provider = createProvider(opts.provider, { model: opts.model, config, env: opts.env || process.env });
    const generated = await provider.generate(prompt);
    const review = String(generated.text || "").trim();
    if (!review) throw new ProviderError("模型返回了空评语，不回写");

    const record = makeRecord(packet, provider.name, provider.model, version, review);
    result.record = record;
    result.reviewPath = writeFile(outDir, safeKey + "." + provider.name + ".review.md", review + "\n");

    writeBackDb(db, record);
    result.wroteDb = true;

    const mdDirWanted = opts.mdDir || (config.obsidian && config.obsidian.interviewDir) || "";
    if (!opts.noMd && mdDirWanted) result.wroteMd = upsertReviewBlock(mdDirWanted, record, range.since);
    else if (!opts.noMd) result.mdSkipped = "没配置 Obsidian 访谈目录（--md-dir 或 ai.config.json 的 obsidian.interviewDir），只回写了数据库";

    return result;
  } finally {
    if (opened) db.close();
  }
}

if (require.main === module) {
  (async () => {
    let opts;
    try { opts = parseArgs(process.argv.slice(2)); }
    catch (e) { console.error(e.message + "\n\n" + USAGE); process.exitCode = 1; return; }
    if (opts.help) { console.log(USAGE); return; }
    try {
      const r = await run(opts);
      console.log("区间：" + r.range.since + " ~ " + r.range.until + "（" + r.range.weekKeys.join("、") + "）");
      console.log("数据包：" + r.packetPath);
      console.log("提示词：" + r.promptPath + "（" + r.promptVersion + "）");
      if (opts.noLlm) { console.log("--no-llm：没有调模型，也没有回写。"); return; }
      console.log("评语：" + r.reviewPath);
      console.log("回写数据库：" + (r.wroteDb ? "aiReviews 已写入（" + r.record.id + "）" : "未写入"));
      if (r.wroteMd) console.log("回写 md：" + r.wroteMd.file + (r.wroteMd.created ? "（新建）" : "（追加 / 更新小节）"));
      else if (r.mdSkipped) console.log("回写 md：跳过 —— " + r.mdSkipped);
    } catch (e) {
      console.error(e.message);
      process.exitCode = 1;
    }
  })();
}

module.exports = {
  USAGE, parseArgs, resolveRange, buildPacket, renderFacts, renderPrompt, loadTemplate, promptVersion,
  reviewMarkerId, legacyReviewMarkerId, sameReviewIdentity,
  makeRecord, writeBackDb, findInterviewFile, upsertReviewBlock, run, TEMPLATE_FILE, DEFAULT_OUT
};
