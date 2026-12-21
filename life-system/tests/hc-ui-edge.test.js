/* hc-ui-edge.test.js — 前端逻辑域「缺字段旧数据 / 空态」健壮性回归
 * 运行：node tests/hc-ui-edge.test.js
 * 背景：2026-12-22 体检发现 review 趣事、health 训练记录在缺 date 字段时
 *       模板/computed 直接 .slice 抛错，导致整页渲染空白。
 * 本套件：
 *   1) vm 沙箱加载 app-review.mixin.js，真实执行 centerFunList / centerFunTotal；
 *   2) 文本级断言 health 模板对缺日期记录做了防护（模板层无法在 Node 直接渲染）。
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* ---------- 1. review mixin computed 对缺 date 趣事的健壮性 ---------- */
const deepProxy = new Proxy(function () {}, {
  get: () => deepProxy,
  apply: () => deepProxy,
});
const sandbox = {
  console,
  window: null,
  E: deepProxy, R: deepProxy, S: deepProxy, T: deepProxy,
  setTimeout, clearTimeout, Promise, Date, Math, JSON, Object, Array, String, Number, Boolean,
};
sandbox.window = sandbox;
vm.createContext(sandbox);
const reviewCode = fs.readFileSync(path.join(ROOT, "js", "ui", "app-review.mixin.js"), "utf8");
vm.runInContext(reviewCode, sandbox, { filename: "app-review.mixin.js" });
const ReviewMixin = sandbox.ReviewMixin;
ok(!!ReviewMixin && !!ReviewMixin.computed, "app-review.mixin.js 暴露 ReviewMixin.computed");

function callComputed(name, ctx) {
  return ReviewMixin.computed[name].call(ctx);
}
const monthCtx = (funEvents) => ({ funScope: "month", anchorYM: "2026-12", funEvents });
const allCtx = (funEvents) => ({ funScope: "all", anchorYM: "2026-12", funEvents });

/* 缺 date 的脏数据：不得抛错，且本月范围计数为 0、列表为空 */
let threw = null;
let totalMalformed, listMalformed;
try {
  totalMalformed = callComputed("centerFunTotal", monthCtx([{}]));
  listMalformed = callComputed("centerFunList", monthCtx([{}]));
} catch (e) { threw = e.message; }
ok(threw === null, "centerFunTotal/centerFunList 遇到缺 date 趣事不抛错", threw);
ok(totalMalformed === 0, "缺 date 趣事不计入本月 centerFunTotal", totalMalformed);
ok(Array.isArray(listMalformed) && listMalformed.length === 0, "缺 date 趣事不进入本月 centerFunList", listMalformed);

/* 合法本月趣事正常计数 / 入列 */
const valid = { id: "f1", date: "2026-12-15", content: "测试" };
ok(callComputed("centerFunTotal", monthCtx([valid])) === 1, "合法本月趣事计入 centerFunTotal");
ok(callComputed("centerFunList", monthCtx([valid])).length === 1, "合法本月趣事进入 centerFunList");

/* 全部范围：缺 date 与合法记录都保留（all 不过滤月份），不抛错 */
let allThrew = null, allList;
try {
  allList = callComputed("centerFunList", allCtx([valid, {}]));
} catch (e) { allThrew = e.message; }
ok(allThrew === null, "全部范围 centerFunList 遇到缺 date 记录不抛错", allThrew);
ok(allList && allList.length === 2, "全部范围保留全部趣事（含缺字段）", allList && allList.length);
ok(callComputed("centerFunTotal", allCtx([valid, {}])) === 2, "全部范围 centerFunTotal 取 funEvents.length");

/* 源码层防回归：review mixin 不再裸调 e.date.slice */
ok(!/e\.date\.slice/.test(reviewCode), "app-review.mixin.js 不再存在裸 e.date.slice（统一 String(e.date||'') 防护）");

/* ---------- 2. health 模板对缺 date 训练记录的防护 ---------- */
const healthTpl = fs.readFileSync(path.join(ROOT, "js", "ui", "templates", "health.js"), "utf8");
ok(healthTpl.includes("(w.date || '').slice(5)"), "health 训练行日期用 (w.date || '').slice(5) 防护");
ok(healthTpl.includes('v-if="hrLatestWorkout && hrLatestWorkout.date"'), "hrLatestWorkout 无 date 时整个 chip 不渲染");
ok(healthTpl.includes("(hrLatestWorkout.date || '').slice(5)"), "hrLatestWorkout 日期 slice 带空值兜底");

/* ---------- 3. 趣事标签 e.tags 缺字段防护（review / today 两处） ---------- */
const reviewTpl = fs.readFileSync(path.join(ROOT, "js", "ui", "templates", "review.js"), "utf8");
const todayTpl = fs.readFileSync(path.join(ROOT, "js", "ui", "templates", "today.js"), "utf8");
ok(reviewTpl.includes("(e.tags || '').split(',')"), "review 趣事标签用 (e.tags || '').split(',') 防护");
ok(todayTpl.includes("(e.tags || '').split(',')"), "today 趣事标签用 (e.tags || '').split(',') 防护");
ok(!/e\.tags\.split\(/.test(reviewTpl) && !/e\.tags\.split\(/.test(todayTpl), "review/today 模板不再裸调 e.tags.split");

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
