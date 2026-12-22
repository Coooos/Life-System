/* clean-streak-points.test.js — 工具 tools/clean-streak-points.js 的回归
 * 运行：node tests/clean-streak-points.test.js
 * 覆盖：
 *  1. parseArgs：缺省 dry-run / --apply / --db / --today / --out；缺值与未知参数抛错；
 *  2. reconcile 纯函数：计划内的 streak 流水保留、计划外的软删、缺的补发、非 streak 流水不动、重复执行幂等；
 *  3. run 集成（临时 SQLite）：dry-run 不写库；--apply 后余额变化 = 预期、幂等、rebuild 的 streak 段不再补发、
 *     二次重建新增为 0、诊断无错；再跑一次 removed=0 / added=0。
 */
"use strict";
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { LifeDb } = require("../db/index.js");
const CSP = require("../tools/clean-streak-points.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* ---- 1. parseArgs ---- */
{
  const d = CSP.parseArgs([]);
  ok(d.apply === false && d.today === null && d.out === null && d.help === false, "缺省：dry-run、不改库", d);
  const a = CSP.parseArgs(["--apply", "--db", "x.db", "--today", "2026-12-23", "--out", "r.json"]);
  ok(a.apply === true && a.dbPath === "x.db" && a.today === "2026-12-23" && a.out === "r.json", "--apply/--db/--today/--out 解析正确", a);
  const b = CSP.parseArgs(["--apply", "--dry-run"]);
  ok(b.apply === false, "--dry-run 覆盖前面的 --apply", b);
  let threw = 0;
  for (const bad of [["--db"], ["--today"], ["--out"], ["--bogus"]]) {
    try { CSP.parseArgs(bad); } catch (e) { threw++; }
  }
  ok(threw === 4, "--db/--today/--out 缺值与未知参数都抛错", threw);
}

/* ---- 2. reconcile 纯函数 ---- */
{
  const plan = [
    { k: 7, date: "2026-01-07", ref: "streak7@2026-01-07", points: 10 },
    { k: 30, date: "2026-02-01", ref: "streak30@2026-02-01", points: 50 }
  ];
  const logs = [
    { id: "a", source: "streak", ref: "streak7@2026-01-07", points: 10, date: "2026-01-07", kind: "earn" },  // 规范集内 → 保留
    { id: "b", source: "streak", ref: "streak7@2026-01-08", points: 10, date: "2026-01-08", kind: "earn" },  // 重复 → 删
    { id: "c", source: "checkin", ref: "h1@2026-01-01", points: 1, date: "2026-01-01", kind: "earn" },       // 非 streak → 不动
    { id: "d", source: "streak", ref: "streak30@2026-02-02", points: 50, date: "2026-02-02", kind: "earn" }  // 重复 → 删
  ];
  const r = CSP.reconcile(logs, plan, "2026-12-23T00:00:00.000Z");
  ok(r.removed.length === 2 && r.removed.map((x) => x.id).sort().join(",") === "b,d", "计划外的 streak 流水被移除（b、d）", r.removed.map((x) => x.id));
  ok(r.added.length === 1 && r.added[0].ref === "streak30@2026-02-01" && r.added[0].date === "2026-02-01", "缺的 streak30 按达标日补发", r.added);
  ok(r.added[0].points === 50 && r.added[0].source === "streak" && r.added[0].kind === "earn", "补发行字段正确（points/source/kind）", r.added[0]);
  ok(r.logs.length === 3 && r.logs.some((x) => x.id === "a") && r.logs.some((x) => x.id === "c"), "保留的（a）+ 非 streak 的（c）+ 补发的（streak30）合计 3 条", r.logs.map((x) => x.id));
  ok(new Set(r.logs.map((x) => x.id)).size === r.logs.length, "新数组 id 不重复");
  const r2 = CSP.reconcile(r.logs, plan, "2026-12-23T01:00:00.000Z");
  ok(r2.removed.length === 0 && r2.added.length === 0 && r2.logs.length === 3, "同一份 plan 再跑一次：removed=0 / added=0（幂等）", { removed: r2.removed.length, added: r2.added.length, logs: r2.logs.length });
}

/* ---- 3. run 集成（临时 SQLite） ---- */
{
  const tmp = path.join(os.tmpdir(), "csp-test-" + process.pid + "-" + Date.now() + ".db");
  const ymd = (n) => {
    const out = [];
    const d = new Date(Date.UTC(2026, 0, 1));
    for (let i = 0; i < n; i++) {
      out.push(d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0"));
      d.setUTCDate(d.getUTCDate() + 1);
    }
    return out;
  };
  const db = new LifeDb(tmp).open();
  db.replace("habits", [{ id: "h1", name: "A", active: true, schedType: "daily", validFrom: "2026-01-01" }]);
  const hl = { h1: {} };
  ymd(31).forEach((d) => { hl.h1[d] = true; });
  db.replace("habitLogs", hl);
  /* 旧口径脏数据：连续 9 天的 streak7 重复 + streak30 重复，加一条正常商城消费 */
  db.replace("pointLogs", [
    { id: "old1", date: "2026-01-07", kind: "earn", source: "streak", points: 10, ref: "streak7@2026-01-07", note: "x" },
    { id: "old2", date: "2026-01-08", kind: "earn", source: "streak", points: 10, ref: "streak7@2026-01-08", note: "x" },
    { id: "old3", date: "2026-01-09", kind: "earn", source: "streak", points: 50, ref: "streak30@2026-01-09", note: "x" },
    { id: "old4", date: "2026-01-02", kind: "spend", source: "shop", points: 20, ref: "it1", note: "x" }
  ]);
  db.close();

  const dry = CSP.run({ dbPath: tmp, apply: false, today: "2026-02-05" });
  ok(dry.applied === false && dry.plan.count === 2, "dry-run：规范集 2 条（streak7 / streak30）", dry.plan);
  ok(dry.remove.count === 2 && dry.remove.points === 60, "dry-run：将移除 2 条 60 分", dry.remove);
  ok(dry.add.count === 1 && dry.add.points === 50, "dry-run：将补发 1 条 50 分（streak30 达标日）", dry.add);
  ok(dry.expectedDelta === -10, "dry-run：预期净变化 -10", dry.expectedDelta);
  const chk1 = new LifeDb(tmp).open();
  ok((chk1.all().pointLogs || []).length === 4, "dry-run 没有写库（仍是 4 条）", (chk1.all().pointLogs || []).length);
  chk1.close();

  const applied = CSP.run({ dbPath: tmp, apply: true, today: "2026-02-05" });
  ok(applied.applied === true && applied.verify && applied.verify.ok === true, "--apply 后复核全绿", applied.verify);
  ok(applied.verify.balanceDeltaOk && applied.verify.spentUnchanged, "余额变化 = 预期且已花费不变", applied.verify);
  ok(applied.verify.idempotent === true, "写后复核：同一 plan 再对账 removed=0 / added=0", applied.verify);
  ok(applied.verify.rebuildStreakAdded === 0 && applied.verify.rebuildSecondAdded === 0, "写后复核：rebuild 不再补 streak、二次 rebuild 无新增", applied.verify);
  ok(applied.verify.diagnoseErrors === 0, "写后复核：诊断 errors=0", applied.verify);

  const again = CSP.run({ dbPath: tmp, apply: true, today: "2026-02-05" });
  ok(again.remove.count === 0 && again.add.count === 0 && again.verify.ok === true, "再跑一次 --apply：removed=0 / added=0，复核仍全绿", { remove: again.remove.count, add: again.add.count });
  ok(again.before.balance === applied.after.balance, "再跑一次余额不变", { before: again.before.balance, prev: applied.after.balance });

  try { fs.rmSync(tmp, { force: true }); } catch (e) { /* ignore */ }
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exitCode = fail ? 1 : 0;