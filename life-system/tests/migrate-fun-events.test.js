/* migrate-fun-events.test.js — 工具 tools/migrate-fun-events.js 的回归
 * 运行：node tests/migrate-fun-events.test.js
 * 覆盖：
 *  1. parseArgs：缺省 dry-run / --apply / --db / --out；缺值与未知参数抛错；
 *  2. migrate 纯函数：按 ISO 周归组、行格式「MM-DD 内容」、多行压成一行、按日期升序、
 *     新建不存在的周复盘、合并已有 fun 不重复、跳过软删/坏日期/空内容、二次执行幂等；
 *  3. run 集成（临时 SQLite）：dry-run 不写库；--apply 写入 week_summaries.fun 且 fun_events 原样保留、
 *     复核幂等、诊断无错；再跑一次 linesAdded=0。
 */
"use strict";
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { LifeDb } = require("../db/index.js");
const RULES = require("../js/core/rules-config.js");
const Engine = require("../js/domain/engine.js");
const MFE = require("../tools/migrate-fun-events.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* ---- 1. parseArgs ---- */
{
  const d = MFE.parseArgs([]);
  ok(d.apply === false && d.out === null && d.help === false && !!d.dbPath, "缺省：dry-run、不改库、默认 db 路径", d);
  const a = MFE.parseArgs(["--apply", "--db", "x.db", "--out", "r.json"]);
  ok(a.apply === true && a.dbPath === "x.db" && a.out === "r.json", "--apply/--db/--out 解析正确", a);
  const b = MFE.parseArgs(["--apply", "--dry-run"]);
  ok(b.apply === false, "--dry-run 覆盖前面的 --apply", b);
  let threw = 0;
  for (const bad of [["--db"], ["--out"], ["--bogus"]]) {
    try { MFE.parseArgs(bad); } catch (e) { threw++; }
  }
  ok(threw === 3, "--db/--out 缺值与未知参数都抛错", threw);
}

/* ---- 2. migrate 纯函数 ---- */
{
  const wkOf = (d) => Engine.weekKeyOf(d);
  const wkA = wkOf("2026-12-08"); // 周二，与 12-07 同周
  const wkB = wkOf("2026-12-15"); // 下一周
  ok(!!wkA && !!wkB && wkA !== wkB, "测试周键齐备（12-08 与 12-15 不同周）", [wkA, wkB]);

  const events = [
    { id: "f2", date: "2026-12-08", content: "和 Lulu 吃火锅" },
    { id: "f1", date: "2026-12-09", content: " 看了一场\n电影  " },
    { id: "f3", date: "2026-12-15", content: "周末露营" },
    { id: "f4", date: "bad-date", content: "坏日期" },
    { id: "f5", date: "", content: "没日期" },
    { id: "f6", date: "2026-12-08", content: "   " },
    { id: "f7", date: "2026-12-09", content: "已软删的", deleted_at: "2026-12-10 00:00:00" }
  ];
  const ws = { [wkA]: { highlights: "旧亮点", shortcomings: "旧不足", nextPlan: "旧计划", fun: "", override: true, total: 8.5 } };

  const r = MFE.migrate(ws, events, wkOf);
  ok(r.events === 6, "参与迁移的是未软删的 6 条旧趣事（软删 1 条不进候选）", r.events);
  ok(r.skippedInvalid === 2 && r.skippedEmpty === 1, "跳过坏日期 2 条、空内容 1 条", { inv: r.skippedInvalid, emp: r.skippedEmpty });
  ok(!r.next[wkB].fun.includes("已软删"), "软删的旧趣事不迁移");
  ok(r.touched.length === 2 && r.linesAdded === 3, "写入 2 个周、共 3 行", r.touched);
  const tA = r.touched.find((t) => t.weekKey === wkA), tB = r.touched.find((t) => t.weekKey === wkB);
  ok(tA && tA.created === false && tB && tB.created === true, "已有周不新建、缺的周新建", r.touched.map((t) => [t.weekKey, t.created]));
  ok(r.next[wkA].fun === "12-08 和 Lulu 吃火锅\n12-09 看了一场 电影", "行格式「MM-DD 内容」、换行压空格、按日期升序", r.next[wkA].fun);
  ok(r.next[wkA].highlights === "旧亮点" && r.next[wkA].override === true && r.next[wkA].total === 8.5, "已有周的其他字段原样保留", r.next[wkA]);
  ok(r.next[wkB].fun === "12-15 周末露营" && r.next[wkB].highlights === "" && r.next[wkB].override === false && r.next[wkB].total === 0, "新建周补齐默认字段", r.next[wkB]);
  const r2 = MFE.migrate(r.next, events, wkOf);
  ok(r2.linesAdded === 0 && r2.touched.length === 0, "同一份旧数据再跑一次：linesAdded=0（幂等）", { linesAdded: r2.linesAdded });

  /* 目标周已有用户手写趣事：保留原内容，只追加没出现过的行 */
  const ws2 = { [wkA]: { highlights: "", shortcomings: "", nextPlan: "", fun: "12-08 和 Lulu 吃火锅\n12-05 自己写的", override: false, total: 0 } };
  const r3 = MFE.migrate(ws2, events, wkOf);
  ok(r3.next[wkA].fun === "12-08 和 Lulu 吃火锅\n12-05 自己写的\n12-09 看了一场 电影", "已有 fun 保留原文，只补没出现过的行", r3.next[wkA].fun);
  ok(r3.touched.find((t) => t.weekKey === wkA).added.length === 1, "已存在的行不重复追加", r3.touched);

  /* 空输入不炸 */
  const r4 = MFE.migrate(undefined, undefined, wkOf);
  ok(r4.linesAdded === 0 && r4.touched.length === 0, "空输入安全返回空结果", r4);
}

/* ---- 3. run 集成（临时 SQLite） ---- */
{
  const tmp = path.join(os.tmpdir(), "mfe-test-" + process.pid + "-" + Date.now() + ".db");
  const db = new LifeDb(tmp).open();
  const wkA = Engine.weekKeyOf("2026-12-08"), wkB = Engine.weekKeyOf("2026-12-15");
  db.replace("funEvents", [
    { id: "f1", date: "2026-12-08", content: "吃火锅" },
    { id: "f2", date: "2026-12-15", content: "周末露营" }
  ]);
  db.replace("weekSummaries", { [wkA]: { highlights: "旧亮点", shortcomings: "", nextPlan: "", override: false, total: 0 } });
  db.close();

  /* dry-run 不写库 */
  const dry = MFE.run({ dbPath: tmp, apply: false });
  ok(dry.applied === false && dry.linesAdded === 2 && dry.weeksTouched === 2, "dry-run 只报告不写库", { applied: dry.applied, linesAdded: dry.linesAdded, weeks: dry.weeksTouched });
  const dbCheck = new LifeDb(tmp).open();
  const before = dbCheck.read("weekSummaries");
  ok(!before[wkA].fun && !before[wkB], "dry-run 后库里的 weekSummaries 没变", before);
  dbCheck.close();

  /* --apply 写库 */
  const applied = MFE.run({ dbPath: tmp, apply: true });
  ok(applied.applied === true && applied.linesAdded === 2, "--apply 写入 2 行", applied);
  ok(applied.verify && applied.verify.ok === true && applied.verify.idempotent === true, "--apply 后复核全绿（幂等）", applied.verify);
  ok(applied.verify.funEventsPreserved === true, "fun_events 旧表原样保留（条数不变）", applied.verify);
  ok(applied.verify.diagnoseErrors === 0, "写后诊断 errors=0", applied.verify);

  const db2 = new LifeDb(tmp).open();
  const ws = db2.read("weekSummaries");
  const fe = db2.read("funEvents");
  ok(ws[wkA] && ws[wkA].fun === "12-08 吃火锅" && ws[wkA].highlights === "旧亮点", "旧周复盘写入 fun 且保留旧字段", ws[wkA]);
  ok(ws[wkB] && ws[wkB].fun === "12-15 周末露营", "缺失周新建并写入 fun", ws[wkB]);
  ok(fe.length === 2 && fe.some((e) => e.content === "吃火锅") && fe.some((e) => e.content === "周末露营"), "旧趣事行还在 fun_events 里（只读归档）", fe.map((e) => e.content));
  db2.close();

  /* 再跑一次 --apply：幂等 */
  const again = MFE.run({ dbPath: tmp, apply: true });
  ok(again.linesAdded === 0 && again.weeksTouched === 0 && again.verify.ok === true, "再跑一次 --apply：linesAdded=0，复核仍全绿", { linesAdded: again.linesAdded, verify: again.verify });

  try { fs.unlinkSync(tmp); } catch (e) { /* ignore */ }
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exitCode = fail ? 1 : 0;