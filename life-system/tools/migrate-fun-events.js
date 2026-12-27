/* migrate-fun-events.js — 旧「生活趣事」迁入周复盘第 4 项「趣事」（week_summaries.fun）
 *
 * 背景（2026-12-26）：复盘页底部独立「生活趣事」卡删除，趣事改为「本周复盘」JOURNAL 的第 4 项，
 *  存在 week_summaries.fun（schema v21 新增列）。历史 fun_events 表数据不能丢：
 *  · fun_events 表原样保留、只读归档（脚本不删不改它）；
 *  · 本脚本把旧趣事按日期归到对应的 ISO 周，渲染成一行「MM-DD 内容」，写进 week_summaries[wk].fun。
 *
 * 规则：
 *  · 只取未软删（deleted_at 为空）且 date 合法、content 非空的旧趣事；其余跳过（原表仍在，不丢）；
 *  · 按 date 升序（同日按 id）拼行；同一周多条形如：
 *      09-28 第一次在长沙吃了臭豆腐
 *      09-30 和 Lulu 去看了烟花
 *  · 目标周已有 fun（迁移后用户自己写的）时：保留已有内容，只追加还不存在的行；
 *  · 目标周没有周复盘记录时：新建 { highlights:"", shortcomings:"", nextPlan:"", fun, override:false, total:0 }；
 *  · 幂等：同一份旧数据再跑一次，linesAdded=0、不产生变更。
 *
 * 用法：
 *   node tools/migrate-fun-events.js [--db 数据库文件] [--dry-run] [--apply] [--out 报告.json]
 *   · 缺省 --db = db/life-system.db；缺省模式 = --dry-run（只打印不改库）
 *   · --apply 才写库：走 LifeDb.replace("weekSummaries", …)（走正常生命周期与 rev）
 *   · 写库前请先停 8848 服务并备份主库（node tools/backup-db.js 或 POST /api/db/backup）
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const { LifeDb, DEFAULT_FILE } = require(path.join(ROOT, "db"));
/* engine 读 global.RULES，rules-config 必须先加载 */
const RULES = require(path.join(ROOT, "js/core/rules-config.js"));
const Engine = require(path.join(ROOT, "js/domain/engine.js"));

function parseArgs(args) {
  const out = { dbPath: DEFAULT_FILE, apply: false, out: null, help: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--db") {
      const v = args[i + 1];
      if (v === undefined || String(v).startsWith("--")) throw new Error("--db 缺少值（需跟一个数据库文件路径）");
      out.dbPath = args[++i];
    } else if (a === "--out") {
      const v = args[i + 1];
      if (v === undefined || String(v).startsWith("--")) throw new Error("--out 缺少值（需跟一个输出文件路径）");
      out.out = args[++i];
    } else if (a === "--apply") out.apply = true;
    else if (a === "--dry-run") out.apply = false;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error("未知参数：" + a);
  }
  return out;
}

function oneLine(s) {
  return String(s === null || s === undefined ? "" : s).replace(/\s*[\r\n]+\s*/g, " ").trim();
}

/* 纯函数：把旧趣事合并进周复盘。
 * 输入：weekSummaries（{ wk: {…} }）、funEvents（[{id,date,content,deleted_at?}]）、weekKeyOf（date → wk）
 * 返回：{ next, touched: [{weekKey, added:[行], created:bool, total}], linesAdded, events, skippedInvalid, skippedEmpty } */
function migrate(weekSummaries, funEvents, weekKeyOf) {
  const src = weekSummaries || {};
  const next = Object.assign({}, src);
  const byWeek = new Map();
  const skipped = { invalid: 0, empty: 0 };
  const list = (funEvents || [])
    .filter((e) => e && !e.deleted_at)
    .map((e, i) => ({ e, i, date: String(e.date || "").trim() }))
    .sort((a, b) => (a.date === b.date ? a.i - b.i : (a.date < b.date ? -1 : 1)));
  for (const it of list) {
    const content = oneLine(it.e.content);
    if (!content) { skipped.empty++; continue; }
    const wk = /^\d{4}-\d{2}-\d{2}$/.test(it.date) ? weekKeyOf(it.date) : null;
    if (!wk) { skipped.invalid++; continue; }
    if (!byWeek.has(wk)) byWeek.set(wk, []);
    byWeek.get(wk).push({ line: it.date.slice(5) + " " + content });
  }
  const touched = [];
  let linesAdded = 0;
  const weeks = Array.from(byWeek.keys()).sort();
  for (const wk of weeks) {
    const cur = src[wk];
    const existingText = cur && cur.fun ? String(cur.fun) : "";
    const existingLines = existingText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const seen = new Set(existingLines);
    const added = [];
    for (const it of byWeek.get(wk)) {
      if (seen.has(it.line)) continue;
      seen.add(it.line);
      added.push(it.line);
    }
    if (!added.length) continue;
    const merged = existingLines.concat(added).join("\n");
    const base = { highlights: "", shortcomings: "", nextPlan: "", override: false, total: 0 };
    next[wk] = Object.assign(base, cur || {}, { fun: merged });
    touched.push({ weekKey: wk, added, created: !cur, totalLines: existingLines.length + added.length });
    linesAdded += added.length;
  }
  return { next, touched, linesAdded, events: list.length, skippedInvalid: skipped.invalid, skippedEmpty: skipped.empty };
}

function run(options) {
  const opts = options || {};
  const dbPath = opts.dbPath || DEFAULT_FILE;
  const apply = !!opts.apply;
  const weekKeyOf = opts.weekKeyOf || ((d) => Engine.weekKeyOf(d));
  const db = new LifeDb(dbPath).open();
  try {
    const store = db.all();
    const weekSummaries = store.weekSummaries || {};
    const funEvents = store.funEvents || [];
    const r = migrate(weekSummaries, funEvents, weekKeyOf);
    const report = {
      dbPath, mode: apply ? "apply" : "dry-run",
      events: r.events, skippedInvalid: r.skippedInvalid, skippedEmpty: r.skippedEmpty,
      linesAdded: r.linesAdded, weeksTouched: r.touched.length,
      touched: r.touched, applied: false
    };
    if (!apply) return report;

    const w = db.replace("weekSummaries", r.next, { reason: "migrate-fun-events" });
    report.applied = true;
    report.written = w;

    /* 写后复核：重新读库，再跑一遍 migrate 应无新增（幂等），诊断无错 */
    const store2 = db.all();
    const again = migrate(store2.weekSummaries || {}, store2.funEvents || [], weekKeyOf);
    const kept = (store2.funEvents || []).length;
    const verify = {
      idempotent: again.linesAdded === 0,
      funEventsPreserved: kept === funEvents.length,
      weeksAfter: Object.keys(store2.weekSummaries || {}).length,
      diagnoseErrors: 0, diagnoseWarnings: 0
    };
    try {
      const dg = db.diagnose ? db.diagnose() : null;
      if (dg && Array.isArray(dg.errors)) verify.diagnoseErrors = dg.errors.length;
      if (dg && Array.isArray(dg.warnings)) verify.diagnoseWarnings = dg.warnings.length;
    } catch (e) { verify.diagnoseErrorMsg = e.message; }
    verify.ok = verify.idempotent && verify.funEventsPreserved && verify.diagnoseErrors === 0;
    report.verify = verify;
    return report;
  } finally {
    db.close();
  }
}

if (require.main === module) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      console.log("用法：node tools/migrate-fun-events.js [--db 数据库文件] [--dry-run|--apply] [--out 报告.json]");
    } else {
      const r = run(options);
      if (options.out) fs.writeFileSync(path.resolve(options.out), JSON.stringify(r, null, 2), "utf8");
      console.log("== migrate-fun-events " + r.mode + " ==");
      console.log("db: " + r.dbPath);
      console.log("旧趣事 " + r.events + " 条：跳过（日期无效 " + r.skippedInvalid + " / 空内容 " + r.skippedEmpty + "）");
      console.log("将写入 " + r.weeksTouched + " 个周复盘，共 " + r.linesAdded + " 行：");
      r.touched.forEach((t) => console.log("  " + t.weekKey + (t.created ? "（新建周复盘）" : "") + " +" + t.added.length + " → 共 " + t.totalLines + " 行"));
      if (r.applied) {
        console.log("written: " + JSON.stringify(r.written));
        console.log("verify: " + JSON.stringify(r.verify));
        if (!r.verify.ok) process.exitCode = 1;
      } else {
        console.log("（dry-run：未写库；加 --apply 才执行）");
      }
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

module.exports = { parseArgs, migrate, run };