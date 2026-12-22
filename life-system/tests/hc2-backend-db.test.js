/* hc2-backend-db.test.js — 体检第二轮【数据层】回归
 * 运行：node tests/hc2-backend-db.test.js
 * 覆盖：
 *  1. db.purge(days) 直接函数调用（不经 HTTP）的参数守卫：null/布尔/负数/NaN/字符串/undefined 必须抛错，
 *     旧实现 Number(days || 0) 会把这些值全变成 0 = 立即物理清空全部软删行。
 *  2. 事务组合路径（第一轮把 replace/softDelete/restore 改成显式事务后，锁定调用图不嵌套）：
 *     - importDump 内部逐集合调 replace（replace 自管 BEGIN/COMMIT，importDump 外层不开事务）；
 *     - softDelete 级联子表后 restore 连带恢复（restore 事务内调 _cascade，不重复 BEGIN）；
 *     - 部分集合失败时其余集合照常落库，report 带 error，不抛「cannot start a transaction」。
 */
"use strict";
const { LifeDb } = require("../db/index.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
function fresh() { return new LifeDb(":memory:").open(); }

/* ---- 1. purge 参数守卫 ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habits", []); // 软删 1 条
  const bad = [null, true, false, -1, -0.5, NaN, "30", undefined, {}];
  let threw = 0;
  for (const v of bad) {
    try { db.purge(v); } catch (e) { if (e instanceof TypeError) threw++; }
  }
  ok(threw === bad.length, "purge 对 null/布尔/负数/NaN/字符串/undefined/对象全部抛 TypeError", { threw, total: bad.length });
  /* 守卫失败不能有副作用：软删行还在 */
  ok(db.stats().collections.habits.deleted === 1, "非法 purge 调用没有清空软删数据", db.stats().collections.habits);
  /* 合法值仍可用：0 = 立即物理清除 */
  const p0 = db.purge(0);
  ok((p0.habits || 0) === 1, "purge(0) 仍可物理清除软删行", p0);
  /* 30 天内不删 */
  const db2 = fresh();
  db2.replace("habits", [{ id: "h2", name: "早睡", group: "健康", active: true }]);
  db2.replace("habits", []);
  ok(Object.keys(db2.purge(30)).length === 0, "purge(30) 不动近期软删（回归）");
  db.close(); db2.close();
}

/* ---- 2. importDump → replace 组合：部分失败不影响其它集合，且无事务嵌套错误 ---- */
{
  const db = fresh();
  const rep = db.importDump({
    habits: { notAnArray: true },          // rows 集合形状错误 → replace 抛错，被 importDump 捕获
    settings: { weekDims: ["健康", "学习"] }, // kv 集合走 _replaceKv 自管事务
    yearGoals: [{ id: "y1", text: "读 24 本书", done: false }]
  }, false);
  ok(rep.habits && typeof rep.habits.error === "string", "坏集合在 report 里带 error（不向上抛）", rep.habits);
  ok(rep.settings && rep.settings.written === 1, "同批合法 kv 集合照常写入", rep.settings);
  ok(rep.yearGoals && rep.yearGoals.written === 1, "同批合法 rows 集合照常写入", rep.yearGoals);
  ok(db.all().settings.weekDims.length === 2, "settings 落库内容正确", db.all().settings);
  ok(db.all().yearGoals.length === 1 && db.all().yearGoals[0].id === "y1", "yearGoals 落库内容正确");
  db.close();
}

/* ---- 3. importDump onlyIfEmpty=true 走 replace 填充空集合（迁移主路径） ---- */
{
  const db = fresh();
  const rep = db.importDump({ habits: [{ id: "old1", name: "旧习惯", group: "健康", active: true }] }, true);
  ok(rep.habits && rep.habits.written === 1, "空库 onlyIfEmpty 导入成功", rep.habits);
  ok(db.all().habits.length === 1, "导入行可读回");
  /* 第二次：非空 → skipped，不调 replace 覆盖 */
  const rep2 = db.importDump({ habits: [{ id: "old2", name: "不应覆盖" }] }, true);
  ok(rep2.habits === "skipped", "非空集合 onlyIfEmpty 跳过", rep2.habits);
  ok(db.all().habits[0].id === "old1", "跳过未覆盖已有数据");
  db.close();
}

/* ---- 4. softDelete 级联 → restore 连带恢复（restore 事务内调 _cascade，不得嵌套 BEGIN） ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2026-09-01": 1, "2026-09-02": 1 } });
  const del = db.softDelete("habits", ["h1"]);
  ok(del.cascaded >= 2, "软删习惯级联软删其打卡记录", del);
  ok(db.stats().collections.habitLogs.deleted === 2, "级联后 habitLogs 两条均为软删", db.stats().collections.habitLogs);
  const rest = db.restore("habits", ["h1"]);
  ok(rest.restored === 1 && rest.cascaded >= 2, "恢复习惯连带恢复打卡记录", rest);
  const logs = db.all().habitLogs.h1 || {};
  /* db 层读回时把旧数字打卡值规范化成 true，断言存活且值为真即可 */
  ok(logs["2026-09-01"] === true && logs["2026-09-02"] === true, "级联恢复后打卡值完整回来", logs);
  db.close();
}

/* ---- 5. 未知集合 softDelete/restore 在 db 层也应安全返回（server 层另有 400 守卫） ---- */
{
  const db = fresh();
  const r1 = db.softDelete("notACollection", ["x"]);
  const r2 = db.restore("notACollection", ["x"]);
  ok(r1.softDeleted === 0 && r2.restored === 0, "db 层对未知集合不抛错、不写库", { r1, r2 });
  db.close();
}

/* ---- 6. purge 多表删除必须同事务：中途失败整体回滚，不留半删状态；回滚后连接仍可用 ---- */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2026-09-01": 1, "2026-09-02": 1 } });
  db.softDelete("habits", ["h1"]); // 级联软删 2 条打卡
  ok(db.stats().collections.habits.deleted === 1 && db.stats().collections.habitLogs.deleted === 2,
    "前置：habits 1 条、habitLogs 2 条均已软删", db.stats().collections);

  /* stub 审计写入：habit_logs 的 DELETE 成功后、写第一条审计时抛错，模拟中途失败 */
  const origAudit = db._writeAudit;
  db._writeAudit = function () { throw new Error("simulated audit failure"); };
  let threw = false;
  try { db.purge(0, "test-fail"); }
  catch (e) { threw = /simulated audit failure/.test(e.message); }
  finally { db._writeAudit = origAudit; }
  ok(threw, "purge 中途抛错向上传播（不吞异常）");

  /* 回滚后：软删计数不变，物理行还在，失败事务里的审计也一并回滚 */
  ok(db.stats().collections.habits.deleted === 1 && db.stats().collections.habitLogs.deleted === 2,
    "purge 失败后软删计数不变（无半删）", db.stats().collections);
  const rawHabits = db.db.prepare("SELECT COUNT(*) AS n FROM habits WHERE deleted_at IS NOT NULL").get().n;
  const rawLogs = db.db.prepare("SELECT COUNT(*) AS n FROM habit_logs WHERE deleted_at IS NOT NULL").get().n;
  ok(rawHabits === 1 && rawLogs === 2, "物理行未被删除（DELETE 已回滚）", { rawHabits, rawLogs });
  const failedAudit = db.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE reason='test-fail'").get().n;
  ok(failedAudit === 0, "失败事务内的审计写入一并回滚", failedAudit);

  /* 回滚后连接仍可用：正常 purge(0) 一次清掉，结果与旧实现一致 */
  const p = db.purge(0, "after-recovery");
  ok((p.habit_logs || 0) === 2 && (p.habits || 0) === 1, "回滚后正常 purge 清除软删行", p);
  ok(db.stats().collections.habits.deleted === 0 && db.stats().collections.habitLogs.deleted === 0,
    "成功 purge 后无残留", db.stats().collections);
  const okAudit = db.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='purge' AND reason='after-recovery'").get().n;
  ok(okAudit === 3, "成功 purge 写入 3 条审计（2 打卡 + 1 习惯）", okAudit);
  db.close();
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
