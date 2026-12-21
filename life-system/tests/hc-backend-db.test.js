/* hc-backend-db.test.js — 后端/数据域体检：db 层回归
 * 运行：node tests/hc-backend-db.test.js
 * 覆盖：
 *  1. importDump(onlyIfEmpty) 不能把软删墓碑当成「非空」而跳过迁移；
 *  2. replace 软删/级联失败时整体回滚，不留「新行已写、旧行未删」半成品；
 *  3. softDelete 级联失败时父行回滚；
 *  4. softDelete/restore 对不存在/未命中的 id 不写审计、返回 0。
 */
"use strict";
const { LifeDb } = require("../db/index.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
const fresh = () => new LifeDb(":memory:").open();

/* 1. onlyIfEmpty：只剩软删墓碑时视为空集合，允许导入 */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "旧习惯", group: "健康", active: true }]);
  db.softDelete("habits", ["h1"]);
  ok(db.read("habits").length === 0, "前置：h1 已软删，存活集合为空");

  const rep = db.importDump({ habits: [{ id: "new1", name: "迁移习惯", group: "学习", active: true }] }, true);
  ok(rep.habits !== "skipped", "只剩软删行时 onlyIfEmpty 不跳过导入", rep.habits);
  const alive = db.read("habits");
  ok(alive.length === 1 && alive[0].id === "new1", "墓碑集合被新数据填充", alive.map((h) => h.id));

  /* 存活行非空时仍然跳过（不覆盖） */
  const rep2 = db.importDump({ habits: [{ id: "x", name: "不应覆盖" }] }, true);
  ok(rep2.habits === "skipped" && db.read("habits")[0].id === "new1", "有存活行时 onlyIfEmpty 仍跳过", rep2.habits);
  db.close();
}

/* 2. replace：软删/级联阶段抛错 → upsert 与软删全部回滚 */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2026-12-20": true } });
  /* 注入级联失败：replace 去掉 h1 时会走到 _cascade */
  db._cascade = () => { throw new Error("boom-cascade"); };
  let threw = false;
  try { db.replace("habits", []); } catch (e) { threw = /boom-cascade/.test(e.message); }
  ok(threw, "级联失败原样抛出（不被 ROLLBACK 二次错误掩盖）");
  const habits = db.read("habits");
  ok(habits.length === 1 && habits[0].id === "h1", "replace 失败后 upsert/软删整体回滚，h1 仍存活", habits.map((h) => h.id));
  const logs = db.read("habitLogs");
  ok(logs.h1 && Object.keys(logs.h1).length === 1, "级联软删也随事务回滚，打卡仍在", logs);
  db.close();
}

/* 3. softDelete：级联失败 → 父行软删回滚 */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("habitLogs", { h1: { "2026-12-20": true } });
  db._cascade = () => { throw new Error("boom-cascade-2"); };
  let threw = false;
  try { db.softDelete("habits", ["h1"]); } catch (e) { threw = /boom-cascade-2/.test(e.message); }
  ok(threw, "softDelete 级联失败抛出");
  ok(db.read("habits").length === 1, "softDelete 失败后父行回滚仍存活", db.read("habits").length);
  ok(!!db.read("habitLogs").h1, "softDelete 失败后子表回滚", db.read("habitLogs"));
  db.close();
}

/* 4. 无效 id：softDelete/restore 返回 0 且不写审计 */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  const sd = db.softDelete("habits", ["ghost-id"]);
  ok(sd.softDeleted === 0 && sd.cascaded === 0, "软删不存在的 id 返回 0", sd);
  const rs = db.restore("habits", ["ghost-id"]);
  ok(rs.restored === 0 && rs.cascaded === 0, "复活不存在的 id 返回 0", rs);
  const audit = db.db.prepare("SELECT COUNT(*) n FROM audit_log").get().n;
  ok(audit === 0, "未命中的 softDelete/restore 不写审计日志", audit);
  /* 正常 id 仍写审计（回归保护） */
  db.softDelete("habits", ["h1"], "测试删除");
  const audit2 = db.db.prepare("SELECT action, reason FROM audit_log ORDER BY id").all();
  ok(audit2.length === 1 && audit2[0].action === "soft-delete" && audit2[0].reason === "测试删除", "命中 id 正常写审计", audit2);
  db.close();
}

/* 5. replace 形状守卫：null/undefined/错误容器不得被当成空集合静默整表软删 / 删键 */
{
  const db = fresh();
  db.replace("habits", [{ id: "h1", name: "跑步", group: "健康", active: true }]);
  db.replace("settings", { theme: "dark" });
  const expectThrow = (fn, re, name) => {
    let threw = false, msg = "";
    try { fn(); } catch (e) { threw = true; msg = e.message; }
    ok(threw && re.test(msg), name, msg);
  };
  expectThrow(() => db.replace("habits", null), /不能为空/, "rows 集合传 null 抛错");
  expectThrow(() => db.replace("habits", undefined), /不能为空/, "rows 集合传 undefined 抛错");
  expectThrow(() => db.replace("habits", "x"), /必须是数组/, "rows 集合传字符串抛错");
  expectThrow(() => db.replace("habitLogs", []), /必须是对象/, "nested 集合传数组抛错");
  expectThrow(() => db.replace("settings", []), /必须是对象/, "kv settings 传数组抛错");
  ok(db.read("habits").length === 1 && db.read("habits")[0].id === "h1", "非法 replace 后 habits 未被清空");
  ok(db.read("settings").theme === "dark", "非法 replace 后 settings 键未被删除");
  const r = db.replace("habits", []);
  ok(r.written === 0 && db.read("habits").length === 0, "显式 [] 仍是合法清空语义");
  db.close();
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
