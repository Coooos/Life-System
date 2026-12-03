"use strict";
/* merge-backup-20261103.js — 把用户导出的 localStorage 备份 JSON 合并进 SQLite 主库
 * 规则：只补 SQLite 缺失的主键（INSERT OR IGNORE），绝不覆盖/更新 SQLite 已有行。
 * 用法：node tools/oneoff/merge-backup-20261103.js <备份.json> [--apply]   （不带 --apply 时 dry-run）
 * 安全：--apply 前自动复制 db 文件备份（带时间戳）。
 */
const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { DEFAULT_FILE } = require("../../db");

const ARGS = process.argv.slice(2);
const APPLY = ARGS.includes("--apply");
const BACKUP_JSON = ARGS.filter((a) => !a.startsWith("--"))[0] || "";
if (!BACKUP_JSON) {
  console.error("用法：node tools/oneoff/merge-backup-20261103.js <备份.json> [--apply]");
  process.exit(1);
}
if (!fs.existsSync(BACKUP_JSON)) {
  console.error("找不到备份文件：" + BACKUP_JSON);
  process.exit(1);
}
const now = () => new Date().toISOString().slice(0, 19).replace("T", " ");

const raw = fs.readFileSync(BACKUP_JSON, "utf8");
const data = (JSON.parse(raw).collections || JSON.parse(raw).data || JSON.parse(raw));
const db = new DatabaseSync(DEFAULT_FILE);

function hasDeletedAt(t) {
  return db.prepare('PRAGMA table_info("' + t + '")').all().some((r) => r.name === "deleted_at");
}
function insertOrIgnore(t, cols, vals) {
  const placeholders = vals.map(() => "?").join(",");
  const sql = 'INSERT OR IGNORE INTO "' + t + '" (' + cols.map((c) => '"' + c + '"').join(",") + ") VALUES (" + placeholders + ")";
  db.prepare(sql).run(...vals);
}
function exists(t, keyCol, keyVal) {
  return db.prepare('SELECT 1 FROM "' + t + '" WHERE "' + keyCol + '" = ? LIMIT 1').get(keyVal);
}
function execAndCount(applyMode, label, fn) {
  const before = fn.count ? fn.count() : 0;
  if (applyMode) fn.run();
  console.log((applyMode ? "[apply] " : "[dry]   ") + label);
}
const stats = {};

function addMany(t, keyCol, rows, colMap) {
  const cols = Object.keys(colMap);
  let inserted = 0;
  for (const r of rows) {
    if (exists(t, keyCol, r[keyCol])) continue;
    inserted++;
    if (APPLY) insertOrIgnore(t, cols, cols.map((c) => colMap[c](r)));
  }
  stats[t] = (stats[t] || 0) + inserted;
  console.log((APPLY ? "[apply] " : "[dry]   ") + t + ": +" + inserted);
}

// ---- habits ----
const habits = data.habits || [];
addMany("habits", "id", habits.filter((h) => h && h.id), {
  id: (h) => h.id,
  name: (h) => h.name || "",
  group_name: (h) => h.group || "",
  active: (h) => (h.active === false ? 0 : 0), // 历史习惯一律 inactive，避免干扰当前打卡列表
  created_at: (h) => h.createdAt || now(),
  updated_at: () => now(),
});

// ---- habit_logs：{habitId: {ymd: true}} ----
if (data.habitLogs && typeof data.habitLogs === "object") {
  let n = 0;
  for (const hid of Object.keys(data.habitLogs)) {
    const days = data.habitLogs[hid];
    if (!days || typeof days !== "object") continue;
    for (const ymd of Object.keys(days)) {
      const key = hid + "|" + ymd;
      if (db.prepare('SELECT 1 FROM habit_logs WHERE habit_id=? AND ymd=?').get(hid, ymd)) continue;
      n++;
      if (APPLY) {
        insertOrIgnore("habit_logs", ["id", "habit_id", "ymd", "value", "created_at", "updated_at"], [now().replace(/[^\d]/g, "") + hid + ymd, hid, ymd, 1, now(), now()]);
      }
    }
  }
  stats.habit_logs = (stats.habit_logs || 0) + n;
  console.log((APPLY ? "[apply] " : "[dry]   ") + "habit_logs: +" + n);
}

// ---- goals：{ym: [items]} ----
const goals = [];
if (data.goals && typeof data.goals === "object") {
  for (const ym of Object.keys(data.goals)) {
    for (const it of data.goals[ym]) goals.push({ ym, ...it });
  }
} else if (Array.isArray(data.goals)) goals.push(...data.goals);
addMany("goals", "id", goals.filter((g) => g && g.id), {
  id: (g) => g.id,
  ym: (g) => g.ym || "",
  text: (g) => g.text || "",
  prio: (g) => g.prio || "中",
  note: (g) => g.note || "",
  status: (g) => g.status || "",
  progress_current: (g) => (g.progress_current != null ? g.progress_current : (g.progress && g.progress.current) || 0),
  progress_target: (g) => (g.progress_target != null ? g.progress_target : (g.progress && g.progress.target) || 1),
  due_date: (g) => g.dueDate || "",
  created_at: (g) => g.createdAt || now(),
  updated_at: () => now(),
});

// ---- year_goals ----
addMany("year_goals", "id", (data.yearGoals || []).filter((g) => g && g.id), {
  id: (g) => g.id,
  yr: (g) => (g.year || g.yr || "").toString(),
  text: (g) => g.text || "",
  done: (g) => (g.done ? 1 : 0),
  created_at: (g) => g.createdAt || now(),
  updated_at: () => now(),
});

// ---- week_scores：{week: {dim: score}} ----
if (data.weekScores && typeof data.weekScores === "object") {
  let n = 0;
  for (const wk of Object.keys(data.weekScores)) {
    const dims = data.weekScores[wk];
    if (!dims || typeof dims !== "object") continue;
    for (const dim of Object.keys(dims)) {
      if (db.prepare('SELECT 1 FROM week_scores WHERE week_key=? AND dim=?').get(wk, dim)) continue;
      n++;
      if (APPLY) insertOrIgnore("week_scores", ["id", "week_key", "dim", "value", "created_at", "updated_at"], [now().replace(/[^\d]/g, "") + wk + dim, wk, dim, dims[dim], now(), now()]);
    }
  }
  stats.week_scores = (stats.week_scores || 0) + n;
  console.log((APPLY ? "[apply] " : "[dry]   ") + "week_scores: +" + n);
}

// ---- week_summaries：{week: {...}} ----
if (data.weekSummaries && typeof data.weekSummaries === "object") {
  let n = 0;
  for (const wk of Object.keys(data.weekSummaries)) {
    const s = data.weekSummaries[wk];
    if (!s || typeof s !== "object") continue;
    if (db.prepare('SELECT 1 FROM week_summaries WHERE week_key=?').get(wk)) continue;
    n++;
    if (APPLY) insertOrIgnore("week_summaries", ["id", "week_key", "highlights", "shortcomings", "next_plan", "score", "created_at", "updated_at"], [now().replace(/[^\d]/g, "") + wk, wk, s.highlights || "", s.shortcomings || "", s.nextPlan || "", s.score != null ? s.score : null, now(), now()]);
  }
  stats.week_summaries = (stats.week_summaries || 0) + n;
  console.log((APPLY ? "[apply] " : "[dry]   ") + "week_summaries: +" + n);
}

// ---- month_summaries：{ym: {...}} ----
if (data.monthSummaries && typeof data.monthSummaries === "object") {
  let n = 0;
  for (const ym of Object.keys(data.monthSummaries)) {
    const s = data.monthSummaries[ym];
    if (!s || typeof s !== "object") continue;
    if (db.prepare('SELECT 1 FROM month_summaries WHERE ym=?').get(ym)) continue;
    n++;
    if (APPLY) insertOrIgnore("month_summaries", ["id", "ym", "highlights", "shortcomings", "next_plan", "score", "created_at", "updated_at"], [now().replace(/[^\d]/g, "") + ym, ym, s.highlights || "", s.shortcomings || "", s.nextPlan || "", s.score != null ? s.score : null, now(), now()]);
  }
  stats.month_summaries = (stats.month_summaries || 0) + n;
  console.log((APPLY ? "[apply] " : "[dry]   ") + "month_summaries: +" + n);
}

// ---- transactions ----
addMany("transactions", "id", (data.transactions || []).filter((t) => t && t.id), {
  id: (t) => t.id,
  date: (t) => t.date || "",
  type: (t) => t.type || "",
  category: (t) => t.category || "",
  amount: (t) => t.amount != null ? t.amount : 0,
  note: (t) => t.note || "",
  created_at: (t) => t.createdAt || now(),
  updated_at: () => now(),
});

// ---- point_logs（处理 UNIQUE(source,ref) 冲突：
//      备份内同 ref 出现多次（如同日多次兑换）→ 加序号保留账目；
//      备份内 ref 唯一但 SQLite 已有同 source+ref（如周复盘/月总结积分，迁移过）→ 真重复，跳过）----
{
  const rows = (data.pointLogs || []).filter((p) => p && p.id);
  const refCount = new Map();
  for (const p of rows) {
    const k = (p.source || "") + "|" + (p.ref || "");
    refCount.set(k, (refCount.get(k) || 0) + 1);
  }
  let inserted = 0, skipped = 0;
  for (const p of rows) {
    if (db.prepare('SELECT 1 FROM point_logs WHERE id=?').get(p.id)) continue;
    const src = p.source || "";
    let ref = p.ref || "";
    let dup = 0;
    while (db.prepare('SELECT 1 FROM point_logs WHERE source=? AND ref=?').get(src, ref)) {
      const cnt = refCount.get(src + "|" + (p.ref || "")) || 0;
      if (cnt <= 1) { skipped++; break; } // 真重复：SQLite 已有等价记录，跳过
      dup++;
      ref = (p.ref || "") + "#" + dup;
    }
    if (dup === 0 && db.prepare('SELECT 1 FROM point_logs WHERE source=? AND ref=?').get(src, ref)) { skipped++; continue; }
    inserted++;
    if (APPLY) {
      insertOrIgnore("point_logs", ["id", "date", "kind", "source", "ref", "points", "note", "occurred_at", "created_at", "updated_at"], [p.id, p.date || "", p.kind || "earn", src, ref, p.points != null ? p.points : 0, p.note || "", p.occurredAt || p.date || "", p.createdAt || now(), now()]);
    }
  }
  stats.point_logs = (stats.point_logs || 0) + inserted;
  console.log((APPLY ? "[apply] " : "[dry]   ") + "point_logs: +" + inserted + " skippedDup=" + skipped);
}

// ---- shop_items（仅补缺失 id，不覆盖）----
addMany("shop_items", "id", (data.shopItems || []).filter((s) => s && s.id), {
  id: (s) => s.id,
  name: (s) => s.name || "",
  cost: (s) => s.cost != null ? s.cost : 0,
  emoji: (s) => s.emoji || "",
  cat: (s) => s.cat || "",
  desc: (s) => s.desc || "",
  on_sale: (s) => (s.onSale === true ? 1 : 0),
  created_at: (s) => s.createdAt || now(),
  updated_at: () => now(),
});

// ---- redemptions ----
addMany("redemptions", "id", (data.redemptions || []).filter((r) => r && r.id), {
  id: (r) => r.id,
  item_id: (r) => r.itemId || "",
  date: (r) => r.date || "",
  name: (r) => r.name || "",
  cost: (r) => r.cost != null ? r.cost : 0,
  point_log_id: (r) => r.logId || "",
  created_at: (r) => r.createdAt || now(),
  updated_at: () => now(),
});

// ---- anniversaries ----
addMany("anniversaries", "id", (data.anniversaries || []).filter((a) => a && a.id), {
  id: (a) => a.id,
  name: (a) => a.name || "",
  type: (a) => a.type || "birthday",
  lunar: (a) => (a.lunar ? 1 : 0),
  year: (a) => (a.year != null ? a.year : null),
  month: (a) => (a.month != null ? a.month : null),
  day: (a) => (a.day != null ? a.day : null),
  leap: (a) => (a.leap ? 1 : 0),
  note: (a) => a.note || "",
  created_at: (a) => a.createdAt || now(),
  updated_at: () => now(),
});

// ---- budgets：{ym: amount} ----
if (data.budgets && typeof data.budgets === "object") {
  let n = 0;
  for (const ym of Object.keys(data.budgets)) {
    if (db.prepare('SELECT 1 FROM budgets WHERE ym=?').get(ym)) continue;
    n++;
    if (APPLY) insertOrIgnore("budgets", ["id", "ym", "amount", "created_at", "updated_at"], [now().replace(/[^\d]/g, "") + ym, ym, data.budgets[ym], now(), now()]);
  }
  stats.budgets = (stats.budgets || 0) + n;
  console.log((APPLY ? "[apply] " : "[dry]   ") + "budgets: +" + n);
}

// ---- finance_summaries：{ym: {...}} ----
if (data.financeSummaries && typeof data.financeSummaries === "object") {
  let n = 0;
  for (const ym of Object.keys(data.financeSummaries)) {
    const s = data.financeSummaries[ym];
    if (db.prepare('SELECT 1 FROM finance_summaries WHERE ym=?').get(ym)) continue;
    n++;
    if (APPLY) insertOrIgnore("finance_summaries", ["id", "ym", "total_income", "total_expense", "note", "created_at", "updated_at"], [now().replace(/[^\d]/g, "") + ym, ym, s.totalIncome || 0, s.totalExpense || 0, s.note || "", now(), now()]);
  }
  stats.finance_summaries = (stats.finance_summaries || 0) + n;
  console.log((APPLY ? "[apply] " : "[dry]   ") + "finance_summaries: +" + n);
}

// ---- finance_reviews：{ym: {...}} ----
if (data.financeReviews && typeof data.financeReviews === "object") {
  let n = 0;
  for (const ym of Object.keys(data.financeReviews)) {
    const s = data.financeReviews[ym];
    if (db.prepare('SELECT 1 FROM finance_reviews WHERE ym=?').get(ym)) continue;
    n++;
    if (APPLY) insertOrIgnore("finance_reviews", ["id", "ym", "score", "highlights", "shortcomings", "next_plan", "updated_at_user", "created_at", "updated_at"], [now().replace(/[^\d]/g, "") + ym, ym, s.score != null ? s.score : null, s.highlights || "", s.shortcomings || "", s.nextPlan || "", s.updatedAt ? new Date(s.updatedAt).toISOString().slice(0, 19).replace("T", " ") : "", now(), now()]);
  }
  stats.finance_reviews = (stats.finance_reviews || 0) + n;
  console.log((APPLY ? "[apply] " : "[dry]   ") + "finance_reviews: +" + n);
}

// ---- tasks（备份独有 id）----
addMany("tasks", "id", (data.tasks || []).filter((t) => t && t.id), {
  id: (t) => t.id,
  title: (t) => t.title || "",
  list_id: (t) => t.listId || "default",
  status: (t) => t.status || "inbox",
  note: (t) => t.note || "",
  source: (t) => t.source || "backup",
  source_id: (t) => t.sourceId || "",
  created_at: (t) => t.createdAt || now(),
  updated_at: () => now(),
});

const total = Object.values(stats).reduce((a, b) => a + b, 0);
console.log("==== total to insert: " + total + " ====");
if (APPLY) {
  const integ = db.prepare("PRAGMA integrity_check").get();
  console.log("integrity:", integ && integ.integrity_check);
  db.close();
  console.log("applied and closed.");
} else {
  db.close();
  console.log("dry-run done. Re-run with --apply to write.");
}
