/* hc-backend-weekly.test.js — 后端/数据域体检：weekly-brief 口径回归
 * 运行：node tests/hc-backend-weekly.test.js
 * 覆盖：
 *  1. habitStats 必须按 Engine.dueHabitsOn 过滤休息日：everyN 习惯在非应做日
 *     不能被计成 blank（旧实现用 habitsOn 只过滤在场，休息日也计入未打卡，分母虚高、完成率被拉低）。
 *  2. 每日习惯在整周仍逐日统计（修复不能过度过滤）。
 *  3. 应做日打卡计入 done，休息日不进分母，完成率按应做日算。
 */
"use strict";
/* engine.js 是 IIFE，启动时从 global.RULES 取规则；node 直跑必须先加载 rules-config，
 * 否则 R 为 undefined（与 weekly-brief.test.js 一致的加载顺序）。 */
require("../js/core/rules-config.js");
const { LifeDb } = require("../db/index.js");
const Engine = require("../js/domain/engine.js");
const WB = require("../tools/weekly-brief.js");

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* 固定周日 today=2026-12-13，覆盖 2026-W50（12-07 周一 ~ 12-13 周日） */
const TODAY = "2026-12-13";
const WK = Engine.weekKeyOf("2026-12-07");

function packetFor(habits, habitLogs) {
  const db = new LifeDb(":memory:").open();
  db.replace("habits", habits);
  db.replace("habitLogs", habitLogs || {});
  const packet = WB.buildPacket(db.all(), WB.resolveRange({ week: WK }, TODAY), { today: TODAY });
  db.close();
  return packet;
}

/* everyN=3、起点 2026-12-01：周内 12-07(diff6)、12-10(diff9)、12-13(diff12) 应做，共 3 天 */
const every3 = { id: "h-e3", name: "每三天", group: "学习", active: true, schedType: "everyN", schedN: 3, validFrom: "2026-12-01" };

/* 1. 无打卡：旧实现把 7 天都算 blank；修复后只算 3 个应做日 → blank=3 */
{
  const packet = packetFor([every3], {});
  const h = packet.facts.habits;
  ok(h.done === 0 && h.miss === 0 && h.blank === 3, "休息日不计入未打卡，everyN 周内只统计 3 个应做日", h);
  ok(h.perHabit.length === 1 && h.perHabit[0].id === "h-e3" && h.perHabit[0].blank === 3,
    "perHabit 只含该习惯且 blank=3", h.perHabit);
  ok(h.rate === 0, "有应做记录但全未完成时完成率为 0（不是 null）", h.rate);
}

/* 2. 每日习惯（无 schedType，默认 daily）整周 7 天都应做，无打卡 → 7 个 blank */
{
  const packet = packetFor([
    { id: "h-daily", name: "每日习惯", group: "健康", active: true, validFrom: "2026-12-01" }
  ], {});
  const h = packet.facts.habits;
  ok(h.blank === 7 && h.done === 0 && h.miss === 0, "每日习惯整周 7 天均计入 blank", h);
}

/* 3. everyN 习惯在首个应做日 12-07 打卡：done=1、其余 2 个应做日 blank=2，完成率 1/3≈33% */
{
  const packet = packetFor([every3], { "h-e3": { "2026-12-07": true } });
  const h = packet.facts.habits;
  ok(h.done === 1 && h.blank === 2 && h.miss === 0, "应做日打卡计 done，其余应做日计 blank，休息日不进分母", h);
  ok(h.rate === 33, "完成率按 3 个应做日算 = 33%（休息日不稀释）", h.rate);
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
