/* hc2-data-health-weight.test.js — 体检第二轮线索3：同日多条体重口径
 * 背景：副本库 2026-12-14 有 3 条 body_metrics（78 / 77.6 / 77，前两条软删）。
 * UI 健康页保存本就按 date upsert（app-health.mixin 过滤同 date 后 prepend），
 * 正常存活数据每日一条；但 weightSeries 纯函数对导入/MCP/旧数据的同日多条全保留，
 * 折线按索引布点会在同一 x 出现相邻两点，latestWeight 只靠数组顺序。
 * 修后：weightSeries 同日去重保留当日最后一条（时间戳优先，缺失按输入序）。
 * 运行：node tests/hc2-data-health-weight.test.js
 */
"use strict";
global.window = global;
require("../js/core/rules-config.js");
require("../js/domain/engine.js");
require("../js/domain/health-engine.js");
const H = global.Health;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* 1. 同日多条无时间戳：保留输入序最后一条，且该日只出一个点 */
let series = H.weightSeries([
  { id: "a", date: "2026-12-14", weight: 78 },
  { id: "b", date: "2026-12-14", weight: 77.6 },
  { id: "c", date: "2026-12-14", weight: 77 }
]);
ok(series.length === 1, "同日 3 条去重为 1 个点", series);
ok(series[0].weight === 77 && series[0].id === "c", "无时间戳时保留输入序最后一条（77/c）", series[0]);
ok(H.latestWeight([
  { id: "a", date: "2026-12-14", weight: 78 },
  { id: "c", date: "2026-12-14", weight: 77 }
]).weight === 77, "latestWeight 取同日最后一条");

/* 2. 时间戳优先：与数组顺序无关，取 created_at 最晚者 */
series = H.weightSeries([
  { id: "early", date: "2026-12-14", weight: 70, created_at: "2026-12-14 09:00:00" },
  { id: "late", date: "2026-12-14", weight: 77, created_at: "2026-12-14 12:30:00" }
]);
ok(series[0].id === "late" && series[0].weight === 77, "时间戳晚者胜（输入序早也不影响）", series[0]);

/* 反序输入：晚时间戳排在前面，仍应选晚的 */
series = H.weightSeries([
  { id: "late", date: "2026-12-14", weight: 77, created_at: "2026-12-14 12:30:00" },
  { id: "early", date: "2026-12-14", weight: 70, created_at: "2026-12-14 09:00:00" }
]);
ok(series[0].id === "late", "反序输入下时间戳晚者仍胜", series[0]);

/* updated_at 也参与取舍 */
series = H.weightSeries([
  { id: "u1", date: "2026-12-14", weight: 71, updated_at: "2026-12-14 10:00:00" },
  { id: "u2", date: "2026-12-14", weight: 72, updated_at: "2026-12-14 11:00:00" }
]);
ok(series[0].id === "u2", "updated_at 晚者胜", series[0]);

/* 3. 不同日期全部保留且升序（去重不影响正常序列） */
series = H.weightSeries([
  { id: "d3", date: "2026-12-16", weight: 76 },
  { id: "d1", date: "2026-12-10", weight: 80 },
  { id: "d2", date: "2026-12-12", weight: 78 }
]);
ok(series.length === 3 && series.map((x) => x.date).join(",") === "2026-12-10,2026-12-12,2026-12-16",
  "不同日期保留并按日期升序", series.map((x) => x.date));

/* 4. 同日去重后 weightDelta 口径稳定（30 天前基准取当日最后一条） */
const metrics = [
  { id: "old", date: "2026-11-14", weight: 80 },
  { id: "d1", date: "2026-12-14", weight: 78 },
  { id: "d2", date: "2026-12-14", weight: 77 }
];
const delta30 = H.weightDelta(metrics, 30);
ok(delta30 === -3, "30 天变化：基准 80 → 当日最后 77 = -3（返回数值）", delta30);

/* 5. 脏数据过滤：空 / 非有限体重 / 缺日期 */
series = H.weightSeries([
  null, undefined, {},
  { id: "x", date: "2026-12-14", weight: "abc" },
  { id: "y", date: "2026-12-14", weight: NaN },
  { id: "z", date: "", weight: 70 },
  { id: "ok", date: "2026-12-14", weight: 77 }
]);
ok(series.length === 1 && series[0].id === "ok", "脏记录被过滤，仅保留有效体重", series);
ok(H.latestWeight([]) === null, "空数组 latestWeight=null");
ok(H.latestWeight([{ date: "2026-12-14", weight: 0 }]) === null, "体重 0 视为无效（正数校验）");
ok(H.latestWeight([{ date: "2026-12-14", weight: -5 }]) === null, "负体重视为无效");

/* 6. 模拟副本库真实形态：12-14 三条（78/77.6/77），时间戳递增，存活口径取最后 77 */
const copyLike = [
  { id: "mxn2b1vlgxf5y", date: "2026-12-14", weight: 78, created_at: "2026-12-14 09:20:11" },
  { id: "demo-6", date: "2026-12-14", weight: 77.6, created_at: "2026-12-14 09:23:20" },
  { id: "mxn8i1tlaiysf", date: "2026-12-14", weight: 77, created_at: "2026-12-14 12:13:48" }
];
const sCopy = H.weightSeries(copyLike);
ok(sCopy.length === 1 && sCopy[0].weight === 77 && sCopy[0].id === "mxn8i1tlaiysf",
  "副本库 12-14 三条同日 → 取 12:13 最后录入 77", sCopy);

/* 7. 跨年 + 同日多条：分组去重与日期排序正确（无时间戳时输入序靠后者胜） */
series = H.weightSeries([
  { id: "a", date: "2026-12-31", weight: 77 },
  { id: "b", date: "2027-01-01", weight: 76.5 },
  { id: "c", date: "2026-12-31", weight: 76.8 }
]);
ok(series.length === 2 && series[0].date === "2026-12-31" && series[0].weight === 76.8 &&
  series[0].id === "c" && series[1].date === "2027-01-01" && series[1].weight === 76.5,
  "跨年同日分组去重并按日期升序", series);

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
