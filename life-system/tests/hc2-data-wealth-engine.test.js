/* hc2-data-wealth-engine.test.js — 体检第二轮线索7：WDEngine.positionCheck 脏入参不产 NaN
 * 修前：positions 非数组（null/undefined）直接 .filter 抛错；env 非法时 envCap=undefined，
 *       cap=NaN，envCapAmount=NaN，违规提示串出现 ¥NaN。
 * 修后：positions 非数组按空数组；env 非法/缺失回退 green；navMap 非对象按空。
 * 运行：node tests/hc2-data-wealth-engine.test.js
 */
"use strict";
global.window = global;
require("../js/core/wealth-rules-config.js");
require("../js/domain/wealth-engine.js");
const W = global.WDEngine;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}
function noNaN(obj) {
  let bad = [];
  (function walk(v, p) {
    if (v === null || v === undefined) return;
    if (typeof v === "number") { if (!Number.isFinite(v)) bad.push(p + "=" + v); return; }
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, p + "[" + i + "]"));
    if (typeof v === "object") Object.keys(v).forEach((k) => walk(v[k], p + "." + k));
  })(obj, "$");
  return bad;
}

/* 非法 env：不抛、envCapAmount 有限、违规文案无 NaN */
let r = W.positionCheck([], "bogus", {}, undefined);
ok(r && Number.isFinite(r.envCapAmount), "非法 env 返回有限 envCapAmount", r.envCapAmount);
ok(noNaN(r).length === 0, "非法 env 结果无 NaN/Infinity", noNaN(r));
ok(r.violations.every((s) => typeof s === "string" && !s.includes("NaN")), "违规文案不含 NaN", r.violations);

/* positions / navMap 为 null：不抛、按空仓 */
r = W.positionCheck(null, "green", null, null);
ok(r && r.total === 0 && r.tradeTotal === 0 && Number.isFinite(r.envCapAmount), "null positions/navMap 按空仓处理", r);
r = W.positionCheck(undefined, undefined, undefined, undefined);
ok(r && r.total === 0, "全 undefined 不抛", r);

/* 合法 green 环境：交易仓 1000、可用资金 1000、cap=800，超限违规且金额精确 */
r = W.positionCheck([{ book: "trade", code: "x", shares: 100, sector: "半导体" }], "green", { x: 10 }, 1000);
ok(r.tradeTotal === 1000 && r.envCapAmount === 800, "green cap=1000*0.8=800", { t: r.tradeTotal, cap: r.envCapAmount });
ok(r.violations.some((s) => s.includes("仓位上限")), "交易仓超 cap 出违规", r.violations);
ok(noNaN(r).length === 0, "合法输入结果无 NaN", noNaN(r));

/* red 环境：交易仓非空 → 强制空仓违规，cap=0 */
r = W.positionCheck([{ book: "trade", code: "x", shares: 10, sector: "半导体" }], "red", { x: 10 }, 1000);
ok(r.envCapAmount === 0 && r.violations.some((s) => s.includes("强制空仓")), "red 强制空仓", r.violations);

/* 空仓 + green 不产生仓位违规（仅有「未填可用资金」估算提示，因 tradeFunds 未给） */
r = W.positionCheck([], "green", {}, 1000);
ok(!r.violations.some((s) => s.includes("仓位上限") || s.includes("强制空仓")), "空仓无仓位上限违规", r.violations);

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
