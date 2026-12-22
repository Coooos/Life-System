"use strict";
/* clean-streak-points.js — 「连续打卡里程碑」流水一次性对账（幂等，默认只读 --dry-run，--apply 才写库）
 *
 * 背景：旧版「连续里程碑」的两条实现口径不一致——
 *   · 实时（打卡时 Points.streakAwards + Engine.calcStreak）：任一在场习惯当天完成即算「连续一天」，
 *     连到第 7/30/100 天当天发一次 streak{k}@达标日；
 *   · 补算（Points.rebuild 第 2 步）：按每个习惯各自扫连续段，重叠的双习惯会重复发奖；
 *   加上更早的旧实现「streak>=k 每天发一次」，主库里留下大量重复的 streak7/streak30 流水。
 *
 * 现行统一口径（2026-12-23 拍板）：全局连续，见 js/domain/points.js 的 Points.streakPlan。
 * 本脚本按 Points.streakPlan(store, today) 算出的规范集对账 pointLogs 里的 streak 流水：
 *   · 不在规范集里的 streak 流水 → 软删（余额同步扣回）；
 *   · 规范集里缺的 → 补发（ref = streak{k}@达标日，date = 达标日）。
 * 幂等：重复执行第二次 removed=0 / added=0；执行后 Points.rebuild 的 streak 段补发为 0。
 *
 * 用法：
 *   node tools/clean-streak-points.js [--db 数据库文件] [--dry-run] [--apply] [--today YYYY-MM-DD] [--out 报告.json]
 *   · 缺省 --db = db/life-system.db；缺省模式 = --dry-run（只打印不改库）
 *   · --apply 才写库：走 LifeDb.replace("pointLogs", …)（单事务：upsert 新增 + 缺行软删 + rev 自增）
 *   · 写库前请先停 8848 服务并备份主库（node tools/backup-db.js）
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const { LifeDb, DEFAULT_FILE } = require(path.join(ROOT, "db"));

function loadDomain() {
  if (typeof global.window === "undefined") global.window = global;
  require(path.join(ROOT, "js/core/rules-config.js"));
  require(path.join(ROOT, "js/domain/schedule-engine.js"));
  require(path.join(ROOT, "js/domain/engine.js"));
  require(path.join(ROOT, "js/domain/tasks.js"));
  require(path.join(ROOT, "js/domain/points.js"));
  return { E: global.Engine, P: global.Points, R: global.RULES };
}

function parseArgs(args) {
  const out = { dbPath: DEFAULT_FILE, apply: false, today: null, out: null, help: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--db") {
      const v = args[i + 1];
      if (v === undefined || String(v).startsWith("--")) throw new Error("--db 缺少值（需跟一个数据库文件路径）");
      out.dbPath = args[++i];
    } else if (a === "--today") {
      const v = args[i + 1];
      if (v === undefined || String(v).startsWith("--")) throw new Error("--today 缺少值（YYYY-MM-DD）");
      out.today = args[++i];
    } else if (a === "--out") {
      const v = args[i + 1];
      if (v === undefined || String(v).startsWith("--")) throw new Error("--out 缺少值（报告文件路径）");
      out.out = args[++i];
    } else if (a === "--apply") out.apply = true;
    else if (a === "--dry-run") out.apply = false;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error("未知参数：" + a);
  }
  return out;
}

/* 纯函数：按规范集把 streak 流水对账成新数组。返回 { logs, removed, added }
 * · removed —— 不在规范集里的现有 streak 流水（保留原对象引用，便于报告）
 * · added   —— 规范集里缺的条目（点形：{id,date,kind,source,points,ref,note,at}） */
function reconcile(pointLogs, plan, nowIso) {
  const logs = pointLogs || [];
  const planRefs = new Set(plan.map((p) => p.ref));
  const existingRefs = new Set();
  const kept = [];
  const removed = [];
  for (const l of logs) {
    if (l && l.source === "streak") {
      const ref = String(l.ref || "");
      if (!planRefs.has(ref)) { removed.push(l); continue; }
      existingRefs.add(ref);
    }
    kept.push(l);
  }
  const added = [];
  plan.forEach((p, i) => {
    if (existingRefs.has(p.ref)) return;
    const id = "st" + crypto.randomBytes(5).toString("hex") + i.toString(36);
    added.push({
      id,
      date: p.date,
      kind: "earn",
      source: "streak",
      points: p.points,
      ref: p.ref,
      note: p.note || ("连续打卡 " + p.k + " 天（补算）"),
      at: nowIso || new Date().toISOString()
    });
  });
  return { logs: kept.concat(added), removed, added };
}

function planOf(P, store, today) {
  if (!P || typeof P.streakPlan !== "function") {
    throw new Error("Points.streakPlan 不存在：需要先合并「streak 全局连续」改动（fix/p3-semantics）");
  }
  return P.streakPlan(store, today);
}

/* 对账 + 校验。options: { dbPath, apply, today, out }。返回报告对象（不抛业务错误，校验失败由调用方看 verify.ok） */
function run(options = {}) {
  const { E, P } = loadDomain();
  const dbPath = path.resolve(options.dbPath || DEFAULT_FILE);
  if (!fs.existsSync(dbPath)) throw new Error("数据库不存在：" + dbPath);
  const today = options.today || E.today();
  const apply = !!options.apply;

  const db = new LifeDb(dbPath).open();
  try {
    const store = db.all();
    const plan = planOf(P, store, today);
    const before = P.totals(store.pointLogs, today);
    const existing = (store.pointLogs || []).filter((l) => l.source === "streak");
    const existingRefs = new Set(existing.map((l) => String(l.ref || "")));
    const planRefs = new Set(plan.map((p) => p.ref));
    const toRemove = existing.filter((l) => !planRefs.has(String(l.ref || "")));
    const toAdd = plan.filter((p) => !existingRefs.has(p.ref));
    const removedPts = toRemove.reduce((a, l) => a + (+l.points || 0), 0);
    const addedPts = toAdd.reduce((a, p) => a + (+p.points || 0), 0);

    const report = {
      dbPath, today, mode: apply ? "apply" : "dry-run",
      before: {
        balance: before.balance, earned: before.earned, spent: before.spent,
        totalLogs: (store.pointLogs || []).length,
        streakLogs: existing.length, streakPoints: existing.reduce((a, l) => a + (+l.points || 0), 0)
      },
      plan: {
        count: plan.length, points: plan.reduce((a, p) => a + (+p.points || 0), 0),
        refs: plan.map((p) => p.ref)
      },
      remove: { count: toRemove.length, points: removedPts, items: toRemove.map((l) => ({ id: l.id, ref: l.ref, date: l.date, points: l.points })) },
      add: { count: toAdd.length, points: addedPts, items: toAdd.map((p) => ({ ref: p.ref, date: p.date, points: p.points })) },
      expectedDelta: addedPts - removedPts
    };
    if (!apply) {
      report.applied = false;
      return report;
    }

    const rec = reconcile(store.pointLogs, plan);
    const w = db.replace("pointLogs", rec.logs, { reason: "streak-reconcile" });
    report.applied = true;
    report.written = w;

    /* 写后复核：直接重新读库 */
    const store2 = db.all();
    const after = P.totals(store2.pointLogs, today);
    const plan2 = planOf(P, store2, today);
    const chk = reconcile(store2.pointLogs, plan2);
    const rb = P.rebuild(store2, today);
    const rbStreak = rb.added.filter((a) => a.source === "streak");
    const rb2 = P.rebuild(Object.assign({}, store2, { pointLogs: rb.logs }), today);
    const verify = {
      balanceDeltaOk: after.balance - before.balance === report.expectedDelta,
      earnedDeltaOk: after.earned - before.earned === report.expectedDelta,
      spentUnchanged: after.spent === before.spent,
      streakLogsAfter: (store2.pointLogs || []).filter((l) => l.source === "streak").length,
      streakPointsAfter: (store2.pointLogs || []).filter((l) => l.source === "streak").reduce((a, l) => a + (+l.points || 0), 0),
      idempotent: chk.removed.length === 0 && chk.added.length === 0,
      rebuildStreakAdded: rbStreak.length,
      rebuildSecondAdded: rb2.added.length,
      diagnoseErrors: 0, diagnoseWarnings: 0
    };
    try {
      const dg = db.diagnose ? db.diagnose() : null;
      if (dg && Array.isArray(dg.errors)) verify.diagnoseErrors = dg.errors.length;
      if (dg && Array.isArray(dg.warnings)) verify.diagnoseWarnings = dg.warnings.length;
    } catch (e) { verify.diagnoseErrorMsg = e.message; }
    verify.ok = verify.balanceDeltaOk && verify.earnedDeltaOk && verify.spentUnchanged
      && verify.idempotent && verify.rebuildStreakAdded === 0 && verify.rebuildSecondAdded === 0
      && verify.diagnoseErrors === 0;
    report.after = { balance: after.balance, earned: after.earned, spent: after.spent, totalLogs: (store2.pointLogs || []).length };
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
      console.log("用法：node tools/clean-streak-points.js [--db 数据库文件] [--dry-run|--apply] [--today YYYY-MM-DD] [--out 报告.json]");
    } else {
      const r = run(options);
      if (options.out) fs.writeFileSync(path.resolve(options.out), JSON.stringify(r, null, 2), "utf8");
      console.log("== clean-streak-points " + r.mode + " ==");
      console.log("db: " + r.dbPath + "  today: " + r.today);
      console.log("before: balance=" + r.before.balance + " earned=" + r.before.earned + " spent=" + r.before.spent + " | streak " + r.before.streakLogs + " 条 " + r.before.streakPoints + " 分");
      console.log("plan(全局连续规范集): " + r.plan.count + " 条 " + r.plan.points + " 分");
      console.log("将移除 streak 流水: " + r.remove.count + " 条 " + r.remove.points + " 分");
      r.remove.items.forEach((x) => console.log("  - " + x.ref + "  " + x.points + "分  " + x.date));
      console.log("将补发 streak 流水: " + r.add.count + " 条 " + r.add.points + " 分");
      r.add.items.forEach((x) => console.log("  + " + x.ref + "  " + x.points + "分  " + x.date));
      console.log("预期净变化: " + (r.expectedDelta >= 0 ? "+" : "") + r.expectedDelta + " 分");
      if (r.applied) {
        console.log("written: " + JSON.stringify(r.written));
        console.log("after: " + JSON.stringify(r.after));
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

module.exports = { parseArgs, reconcile, run };