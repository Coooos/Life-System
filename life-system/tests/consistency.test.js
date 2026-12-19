/* consistency.test.js — 前端 engine 与后端 server 的口径一致性测试
 * 运行：node consistency.test.js
 * 目的：把「分类口径两端一致」从注释约束固化为可执行断言，防止改不同步
 */
"use strict";

const RULES = require("../js/core/rules-config.js");
const Engine = require("../js/domain/engine.js");
const { updateMd } = require("../server-sync.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* ---- 1. 老数据「收入」分类：前端统计与后端同步必须一致归入「其他」 ---- */
const txs1 = [{ date: "2026-09-01", type: "in", category: "收入", amount: 500, note: "" }];
const fs1 = Engine.financeStats({ transactions: txs1 }, "2026-09");
const md1 = updateMd("## 一\n", "2026-09", { transactions: txs1 }).text;
ok(fs1.incCats["其他"] === 500, "前端：老数据「收入」计入 incCats.其他", fs1.incCats);
ok(!("收入" in fs1.incCats), "前端：incCats 不出现「收入」键", fs1.incCats);
ok(md1.includes("| 2026-09-01 | 其他 | 500 |"), "后端：同步表格中分类为「其他」");

/* ---- 2. 正常收入分类：两端保持一致 ---- */
const txs2 = [{ date: "2026-09-02", type: "in", category: "工资", amount: 8000, note: "" }];
const fs2 = Engine.financeStats({ transactions: txs2 }, "2026-09");
const md2 = updateMd("## 一\n", "2026-09", { transactions: txs2 }).text;
ok(fs2.incCats["工资"] === 8000, "前端：工资计入 incCats.工资");
ok(md2.includes("| 2026-09-02 | 工资 | 8000 |"), "后端：同步表格分类为「工资」");

/* ---- 3. 缺失/空分类支出：两端都归「其他」 ---- */
const txs3 = [{ date: "2026-09-03", type: "out", category: "", amount: 100, note: "" }];
const fs3 = Engine.financeStats({ transactions: txs3 }, "2026-09");
const md3 = updateMd("## 一\n", "2026-09", { transactions: txs3 }).text;
ok(fs3.cats["其他"] === 100, "前端：空分类支出计入 cats.其他", fs3.cats);
ok(md3.includes("| 2026-09-03 | 其他 | 100 |"), "后端：空分类支出同步为「其他」");

/* ---- 4. 分类常量来源一致：server 不再各自维护一份 ---- */
ok(Array.isArray(RULES.OBS_CATS) && RULES.OBS_CATS.length > 0, "RULES.OBS_CATS 存在且非空");
ok(JSON.stringify(RULES.OBS_CATS) === JSON.stringify(RULES.OUT_CATS), "OBS_CATS 与 OUT_CATS 口径一致（都对齐 Obsidian 模板）");

/* ---- 5. 备份里的结构版本号必须跟数据库层一致（改了 db/schema.js 忘了同步就红） ---- */
const { SCHEMA_VERSION } = require("../db/schema.js");
ok(RULES.SCHEMA_VERSION === SCHEMA_VERSION, "前端导出的 schemaVersion 与 db/schema.js 一致", { front: RULES.SCHEMA_VERSION, db: SCHEMA_VERSION });

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
