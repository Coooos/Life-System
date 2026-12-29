/* health.test.js — 健康页纯函数 + 健康积分断言
 * 运行：node tests/health.test.js
 *
 * 覆盖三块：
 *   1. health-engine：BMI / 体重序列与变化 / 周训练统计 / 体检到期 / 伤病复发
 *   2. points 健康来源：单次训练、周达标、称重各自的幂等与撤回
 *   3. rebuild：历史数据补算时健康积分不会漏也不会重
 */
"use strict";
global.window = global;
require("../js/core/rules-config.js");
require("../js/domain/engine.js");
require("../js/domain/health-engine.js");
require("../js/domain/points.js");

const E = global.Engine, R = global.RULES, H = global.Health, P = global.Points;

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log("✓ " + name); }
  else { fail++; console.log("✗ " + name + (extra !== undefined ? "  (实际: " + JSON.stringify(extra) + ")" : "")); }
}

/* ---------- BMI ---------- */
ok(H.bmi(78, 175) === 25.5, "BMI 78kg/175cm = 25.5", H.bmi(78, 175));
ok(H.bmi(78, 0) === null, "缺身高不算 BMI");
ok(H.bmi(0, 175) === null, "体重为 0 不算 BMI");
ok(H.bmi("abc", 175) === null, "非法体重不算 BMI");
ok(H.bmiLabel(18.4) === "偏瘦" && H.bmiLabel(23.9) === "正常", "BMI 分档 偏瘦/正常");
ok(H.bmiLabel(25.5) === "超重" && H.bmiLabel(28) === "肥胖", "BMI 分档 超重/肥胖");

/* ---------- 体重序列 ---------- */
const metrics = [
  { id: "a", date: "2026-12-02", weight: "77.8" },
  { id: "b", date: "2026-11-30", weight: 78.2 },
  { id: "c", date: "2026-12-01", weight: null },
  { id: "d", date: "2026-11-20", weight: 79 }
];
const series = H.weightSeries(metrics);
ok(series.length === 3, "体重序列丢掉空值", series.length);
ok(series[0].date === "2026-11-20" && series[2].date === "2026-12-02", "体重序列按日期升序", series.map((x) => x.date));
ok(series[0].weight === 79, "字符串体重转成数字", series[2].weight);

const latest = H.latestWeight(metrics);
ok(latest && latest.weight === 77.8, "最新体重取日期最大那条", latest);

/* 12-02 减 30 天 = 11-02，没有更早记录时退到第一条 11-20 */
ok(H.weightDelta(metrics, 30) === -1.2, "30 天体重变化 -1.2kg", H.weightDelta(metrics, 30));
ok(H.weightDelta([metrics[0]], 30) === null, "只有一条记录时无变化", H.weightDelta([metrics[0]], 30));

const band = H.weightBand(78, -1.5);
ok(band && band.fast === true && band.limit === 0.8, "单周掉 1.5kg 判定为掉太快", band);
ok(H.weightBand(78, -0.3).fast === false, "单周掉 0.3kg 属正常波动");

/* ---------- 三围（胸 / 腰 / 臀） ---------- */
const girthRows = [
  { id: "g1", date: "2026-11-01", weight: 79, chest: 100, waist: 88, hip: 98 },
  { id: "g2", date: "2026-11-20", weight: 78.6, waist: 87 },                 /* 只量了腰 */
  { id: "g3", date: "2026-12-10", weight: 78, chest: "", waist: 85.5, hip: null } /* 空串 / null 都不算数 */
];
const g = H.girthStats(girthRows);
ok(g.chest.now === 100 && g.chest.count === 1, "胸围只取有值的那条", g.chest);
ok(g.chest.delta === 0, "只有一条胸围时变化为 0（模板据此显示首次）", g.chest);
ok(g.waist.now === 85.5 && g.waist.first === 88, "腰围取最早与最晚", g.waist);
ok(g.waist.delta === -2.5 && g.waist.count === 3, "腰围变化 -2.5cm", g.waist);
ok(g.hip.now === 98 && g.hip.date === "2026-11-01", "臀围缺后续值时退回最早那条", g.hip);
ok(H.girthStats([]).waist === null, "没有记录时三围为 null");

/* ---------- 本月是否更新过（月提醒） ---------- */
const thisMonth = [
  { bodyMetrics: [{ date: "2026-12-10" }], workouts: [], bodyChecks: [], injuries: [] },
  { bodyMetrics: [], workouts: [{ date: "2026-12-02" }], bodyChecks: [], injuries: [] },
  { bodyMetrics: [], workouts: [], bodyChecks: [{ date: "2026-12-05" }], injuries: [] },
  { bodyMetrics: [], workouts: [], bodyChecks: [], injuries: [{ startedDate: "2026-12-01" }] }
];
ok(thisMonth.every((c) => H.monthLogged(c, "2026-12") === true), "四类里任意一类有本月记录就算更新过");
ok(H.monthLogged({ bodyMetrics: [{ date: "2026-11-30" }], workouts: [], bodyChecks: [], injuries: [] }, "2026-12") === false, "上个月的记录不算本月");
ok(H.monthLogged({}, "2026-12") === false, "空集合不算更新过");

/* ---------- 训练 ---------- */
/* 2026-12-14 是周一，属于 ISO 2026-W51；12-08 / 12-10 落在 W50，用来验证「同周才合并」 */
const wk = "2026-W51";
const workouts = [
  { id: "w1", date: "2026-12-14", type: "推", minutes: 70, rpe: 8 },
  { id: "w2", date: "2026-12-15", type: "拉", minutes: 60, rpe: 9 },
  { id: "w3", date: "2026-12-16", type: "蹲", minutes: 50, rpe: 7 },
  { id: "w4", date: "2026-12-01", type: "有氧", minutes: 30, rpe: 5 }
];
const st = H.weekStats(workouts, wk);
ok(st.count === 3, "本周训练 3 次", st.count);
ok(st.minutes === 180, "本周训练 180 分钟", st.minutes);
ok(st.rpeAvg === 8, "本周平均 RPE 8", st.rpeAvg);
ok(st.met === true, "本周达到周目标", st.met);
ok(H.weekStats(workouts, "2026-W50").met === false, "上周不足目标", H.weekStats(workouts, "2026-W50"));

const bars = H.weekSeries(workouts, wk, 8);
ok(bars.length === 8, "周柱状 8 条", bars.length);
ok(bars[7].key === wk && bars[7].count === 3, "最后一根是本周", bars[7]);
ok(bars[6].key === "2026-W50", "往前一周连续", bars[6].key);
ok(bars[7].label === "W51", "周标签取 W 号", bars[7].label);

/* heatmap：53 列 × 7 行，最后一列是本周（周一 2026-12-14），格子按当天次数分档 */
const heat = H.heatmap(workouts, "2026-12-17", 53);
ok(heat.cols.length === 53 && heat.cols.every((c) => c.length === 7), "热力图 53 列 × 7 行", heat.cols.length);
const lastCol = heat.cols[52];
ok(lastCol[0].date === "2026-12-14" && lastCol[6].date === "2026-12-20", "最后一列是本周一到周日", lastCol[0].date);
ok(lastCol[0].count === 1 && lastCol[0].level === 1, "12-14 一格 1 次");

ok(lastCol[2].level === 1, "12-16 一格 1 次");
ok(lastCol[4].date === "2026-12-18" && lastCol[4].future === true && lastCol[4].level === 0, "今天之后的格子标 future");
ok(heat.total === 4 && heat.activeDays === 4, "近一年共 4 次 / 4 天", heat.total + "/" + heat.activeDays);
ok(heat.months.length === 12 && heat.months.every((m, i, a) => i === 0 || m.col - a[i - 1].col >= 4), "12 个月份标签，两两至少隔 4 列不重叠", heat.months.map((m) => m.col).join(","));
ok(heat.months[0].label === "1月" && heat.months[0].col === 2, "首列 12 月离 1 月太近被跳过");
/* 首列月份离下一个 1 号 ≥4 列时补标首列：12-05 往前 5 周从 11-02 开始，12-01 在第 5 列（col 4） */
const wideStart = H.heatmap([], "2026-12-05", 5);
ok(wideStart.months.length === 2 && wideStart.months[0].col === 0 && wideStart.months[0].label === "11月" && wideStart.months[1].col === 4 && wideStart.months[1].label === "12月", "窗口从 11 月初开始且间距 ≥4 列：补标 11 月", JSON.stringify(wideStart.months));
/* 离下一个 1 号不足 4 列时不补标，避免标签重叠：12-17 往前 5 周从 11-16 开始，12-01 在 col 2 */
const tightStart = H.heatmap([], "2026-12-17", 5);
ok(tightStart.months.length === 1 && tightStart.months[0].col === 2 && tightStart.months[0].label === "12月", "窗口从 11 月中开始、离 12 月只差 2 列：不补标首列", JSON.stringify(tightStart.months));
ok(heat.cols[50].some((d) => d.date === "2026-12-01" && d.count === 1), "12-01 落在第 51 列");
/* 同一天多次训练：2 次 → level 2，4 次封顶 level 3 */
const multi = [
  { date: "2026-12-17", minutes: 30 }, { date: "2026-12-17", minutes: 20 },
  { date: "2026-12-16", minutes: 10 }, { date: "2026-12-16", minutes: 10 }, { date: "2026-12-16", minutes: 10 }, { date: "2026-12-16", minutes: 10 }
];
const heat2 = H.heatmap(multi, "2026-12-17", 1);
ok(heat2.cols[0][3].count === 2 && heat2.cols[0][3].level === 2 && heat2.cols[0][3].minutes === 50, "同日 2 次 → level 2");
ok(heat2.cols[0][2].count === 4 && heat2.cols[0][2].level === 3, "同日 4 次 → level 封顶 3");

ok(H.monthStats(workouts, "2026-12").count === 4, "12 月共 4 练", H.monthStats(workouts, "2026-12").count);
ok(H.monthStats(workouts, "2026-11").count === 0, "11 月没有训练");

/* weekStreak：本周有、上周有、上上周没有 → 2 */
const streakWorkouts = [
  { id: "s1", date: "2026-12-14" },
  { id: "s2", date: "2026-12-07" }
];
ok(H.weekStreak(streakWorkouts, "2026-12-14") === 2, "连续训练 2 周", H.weekStreak(streakWorkouts, "2026-12-14"));
/* 本周还没练，但上周练了 → 仍算 1（不因为周一没练就清零） */
ok(H.weekStreak([{ id: "s3", date: "2026-12-07" }], "2026-12-14") === 1, "本周未练不清零上周");

/* ---------- 体检 ---------- */
const checks = [
  { id: "c1", date: "2026-01-10", label: "尿酸", value: 430, unit: "μmol/L", ref: "<420" },
  { id: "c2", date: "2026-01-10", label: "甘油三酯", value: 1.2, unit: "mmol/L", ref: "<1.7" },
  { id: "c3", date: "2025-12-01", label: "尿酸", value: 460 }
];
const ck = H.checkup(checks, "2026-12-14", 365, 30);
ok(ck.last === "2026-01-10", "上次体检取最近日期", ck.last);
ok(ck.next === "2027-01-10", "下次复检 = 上次 + 365 天", ck.next);
ok(ck.daysLeft === 27, "距复检 27 天", ck.daysLeft);
ok(ck.status === "due", "27 天内 → 该安排复检了", ck.status);
ok(ck.items.length === 2, "同一天的两条指标归为一次体检", ck.items.length);
ok(H.checkup([], "2026-12-14", 365, 30).status === "none", "没有记录时状态 none");
ok(H.checkup(checks, "2026-12-14", 300, 30).status === "overdue", "逾期判定", H.checkup(checks, "2026-12-14", 300, 30).status);

/* ---------- 伤病 ---------- */
const injuries = [
  { id: "i1", part: "右踝", startedDate: "2026-11-01", endedDate: "", cause: "打球落地", severity: 3 },
  { id: "i2", part: "右踝", startedDate: "2026-05-01", endedDate: "2026-05-20", cause: "跑步", severity: 2 },
  { id: "i3", part: "腰", startedDate: "2026-03-01", endedDate: "2026-03-05", severity: 1 }
];
const inj = H.injuryStats(injuries, "2026-12-14");
ok(inj.active.length === 1 && inj.active[0].part === "右踝", "进行中的伤病 1 条", inj.active.length);
ok(inj.active[0].days === 43, "恢复中已 43 天", inj.active[0].days);
ok(inj.active[0].recurrences === 2, "右踝第 2 次复发", inj.active[0].recurrences);
ok(inj.recovered.length === 2, "已恢复 2 条", inj.recovered.length);
const ankleHistory = inj.recovered.find((x) => x.part === "右踝");
ok(ankleHistory && ankleHistory.days === 19, "上次右踝 19 天恢复", ankleHistory && ankleHistory.days);

/* ---------- 健康积分 ---------- */
ok(R.POINTS.healthWorkout === 2 && R.POINTS.healthWeek === 10 && R.POINTS.healthWeigh === 2, "健康分值：训练 2 / 周达标 10 / 称重 2");
ok(R.POINTS.healthCheckup === 20 && R.POINTS.healthCheckupOnTime === 10, "健康分值：体检 20 / 按时复检 10");

const wo = { id: "w1", date: "2026-12-08", type: "推" };
let r = P.earnHealthWorkout([], wo);
ok(r.added && r.added.points === 2 && r.added.points === R.POINTS.healthWorkout, "训练 +2 分", r.added && r.added.points);
ok(r.logs.length === 1 && r.logs[0].source === "healthWorkout" && r.logs[0].ref === "wo@w1", "流水来源与幂等键正确", r.logs[0]);
const again = P.earnHealthWorkout(r.logs, wo);
ok(again.added === null && again.logs.length === 1, "同一次训练不重复加分", again.logs.length);

let hw = P.earnHealthWeek([], "2026-W50", 2, "2026-12-10");
ok(hw.added === null, "本周 2 次未达标不发分");
hw = P.earnHealthWeek([], "2026-W50", 3, "2026-12-14");
ok(hw.added && hw.added.points === 10 && hw.added.points === R.POINTS.healthWeek, "第 3 次达标 +10", hw.added && hw.added.points);
ok(P.earnHealthWeek(hw.logs, "2026-W50", 4, "2026-12-15").added === null, "同周达标奖只发一次");

let wg = P.earnHealthWeigh([], "2026-12-14");
ok(wg.added && wg.added.points === 2 && wg.added.points === R.POINTS.healthWeigh, "称重 +2", wg.added && wg.added.points);
ok(P.earnHealthWeigh(wg.logs, "2026-12-14").added === null, "同一天称重只发一次");
ok(P.earnHealthWeigh(wg.logs, "2026-12-15").added !== null, "换一天可以再得");

const rv = P.revokeHealth(wg.logs, "healthWeigh", "weigh@2026-12-14");
ok(rv.logs.length === 0 && rv.reversed === R.POINTS.healthWeigh, "撤回称重分", rv.reversed);

/* ---------- 体检积分（自然年一次 + 按时复检） ---------- */
const ck1 = [
  { id: "b1", date: "2026-03-01", label: "尿酸" },
  { id: "b2", date: "2026-03-01", label: "血脂" }
];
let cka = P.reconcileHealthCheckup([], ck1);
ok(cka.added.length === 1 && cka.added[0].source === "healthCheckup" && cka.added[0].points === 20 && cka.added[0].ref === "checkup@2026-03-01", "首次体检 +20（同日多指标算一次）", cka.added.map((x) => x.source + ":" + x.points));
ok(!cka.logs.some((l) => l.source === "healthCheckupOnTime"), "首次体检没有参照，不算按时复检");
const cka2 = P.reconcileHealthCheckup(cka.logs, ck1.concat([{ id: "b3", date: "2026-03-01", label: "肝功" }]));
ok(cka2.added.length === 0 && cka2.removed.length === 0 && cka2.logs.length === 1, "同一天再加指标不重复给分");
const cka3 = P.reconcileHealthCheckup(cka.logs, ck1.concat([{ id: "b4", date: "2026-09-01", label: "尿酸" }]));
ok(cka3.added.length === 0 && cka3.removed.length === 0 && cka3.logs.length === 1, "同一自然年第二次体检不再发体检分");

const ckNext = ck1.concat([{ id: "b5", date: "2027-02-01", label: "尿酸" }]);   /* 337 天 ≤ 365 */
const cka4 = P.reconcileHealthCheckup(cka.logs, ckNext);
ok(cka4.added.length === 2 && cka4.added.some((x) => x.source === "healthCheckupOnTime" && x.points === 10 && x.ref === "checkupOnTime@2027-02-01"), "次年 337 天内复检：体检 +20 与按时 +10", cka4.added.map((x) => x.source + ":" + x.points));
const ckLate = ck1.concat([{ id: "b6", date: "2027-04-01", label: "尿酸" }]);  /* 396 天 > 365 */
const cka5 = P.reconcileHealthCheckup(cka.logs, ckLate);
ok(cka5.added.length === 1 && cka5.added[0].source === "healthCheckup", "超过 365 天才复检：只发体检分，无按时奖", cka5.added.map((x) => x.source));

/* 删掉某天体检 / 删掉上一年记录：多出来的分撤回，同年下一次体检接棒 */
const sameYear = [{ id: "s1", date: "2026-03-01", label: "尿酸" }, { id: "s2", date: "2026-09-01", label: "尿酸" }];
const sy1 = P.reconcileHealthCheckup([], sameYear);
const sy2 = P.reconcileHealthCheckup(sy1.logs, [sameYear[1]]);
ok(sy2.removed.length === 1 && sy2.added.length === 1 && sy2.added[0].ref === "checkup@2026-09-01", "删掉年中最早那次，同年下一次体检接棒发分", sy2.added.map((x) => x.ref));
const pair = [{ id: "p1", date: "2025-12-01", label: "尿酸" }, { id: "p2", date: "2026-01-10", label: "尿酸" }];
const cp = P.reconcileHealthCheckup([], pair);
ok(cp.logs.length === 3, "两年各一次体检：体检 ×2 + 按时 ×1", cp.logs.length);
const cp2 = P.reconcileHealthCheckup(cp.logs, [{ id: "p2", date: "2026-01-10", label: "尿酸" }]);
ok(cp2.removed.length === 2 && cp2.logs.length === 1 && cp2.logs[0].ref === "checkup@2026-01-10", "删掉上一年体检：其体检分与次年的按时奖一起撤回", cp2.logs.map((x) => x.source + "@" + x.ref));

/* ---------- 每日营养：目标计算（2026-12-29） ---------- */
const nutBody = { weightKg: 77, heightCm: 175, age: 23, sex: "male", activity: 1.55 };
const nutAuto = H.nutritionAuto(nutBody);
ok(nutAuto && nutAuto.bmr === 1754 && nutAuto.tdee === 2718, "BMR 1754 / TDEE 2718（77kg 175cm 23岁男 ×1.55）", nutAuto && { bmr: nutAuto.bmr, tdee: nutAuto.tdee });
ok(nutAuto.phases.cut.kcal === 2175 && nutAuto.phases.cut.p === 139 && nutAuto.phases.cut.f === 62 && nutAuto.phases.cut.c === 265, "减脂目标 2175 / 蛋白 139（1.8g/kg）/ 脂肪 62（25% 低于 0.8g/kg 保底）/ 碳水 265", nutAuto.phases.cut);
ok(nutAuto.phases.maintain.kcal === 2718 && nutAuto.phases.maintain.p === 123 && nutAuto.phases.maintain.f === 76 && nutAuto.phases.maintain.c === 386, "维持目标 2718 / 蛋白 123（1.6g/kg）/ 脂肪 76 / 碳水 386", nutAuto.phases.maintain);
ok(nutAuto.phases.bulk.kcal === 2990 && nutAuto.phases.bulk.p === 123 && nutAuto.phases.bulk.f === 83 && nutAuto.phases.bulk.c === 438, "增肌目标 2990 / 蛋白 123（1.6g/kg）/ 脂肪 83 / 碳水 438", nutAuto.phases.bulk);
const nut72 = H.nutritionAuto({ weightKg: 72, heightCm: 175, age: 23, sex: "male", activity: 1.55 });
ok(nut72.phases.cut.p === 130 && nut72.phases.maintain.p === 115, "蛋白随体重自动变（72kg：减脂 130g、维持 115g）", { cut: nut72.phases.cut.p, maintain: nut72.phases.maintain.p });
const nutLow = H.nutritionAuto({ weightKg: 120, heightCm: 175, age: 23, sex: "male", activity: 1.2 });
ok(nutLow.phases.cut.kcal === 2096 && nutLow.phases.cut.f === 96, "低热量时脂肪按 0.8g/kg 保底（120kg → 96g，而不是 25% 的 58g）", nutLow.phases.cut);
ok(H.nutritionAuto({ weightKg: 0, heightCm: 175, age: 23 }) === null, "缺体重不算目标（不拿默认体重瞎算）");
ok(H.nutritionAuto({ weightKg: 77, heightCm: 0, age: 23 }) === null, "缺身高不算目标");
ok(H.nutritionPhases().length === 3 && H.nutritionPhases().map((x) => x.key).join(",") === "cut,maintain,bulk", "三套阶段：减脂 / 维持 / 增肌");

const nres = H.nutritionResolve("cut", {}, nutBody, false);
ok(nres && nres.kcal === 2175 && nres.p === 139 && nres.c === 265 && nres.f === 62 && nres.water === 2500, "无手改 → 全部走自动目标", nres && { k: nres.kcal, p: nres.p, c: nres.c, f: nres.f, w: nres.water });
ok(Object.keys(nres.manual).length === 0, "无手改时没有锁定项", nres.manual);
const nTrain = H.nutritionResolve("cut", {}, nutBody, true);
ok(nTrain.water === 3000 && nTrain.manual.water !== true, "训练日饮水自动升到 3000ml（不算手改）", nTrain.water);

const nP = H.nutritionResolve("cut", { p: 160 }, nutBody, false);
ok(nP.p === 160 && nP.kcal === 2175 && nP.c === 244 && nP.manual.p === true && nP.manual.c !== true, "手改蛋白：热量不变，碳水自动补余（244g）", { p: nP.p, c: nP.c, kcal: nP.kcal });
const nF = H.nutritionResolve("cut", { f: 70 }, nutBody, false);
ok(nF.f === 70 && nF.kcal === 2175 && nF.c === 247, "手改脂肪：热量不变，碳水自动补余（247g）", { f: nF.f, c: nF.c, kcal: nF.kcal });
const nC = H.nutritionResolve("cut", { c: 300 }, nutBody, false);
ok(nC.c === 300 && nC.kcal === 2314 && nC.manual.c === true && nC.manual.kcal === true, "手改碳水：碳水锁定，热量重算（2314 kcal）", { c: nC.c, kcal: nC.kcal, manual: nC.manual });
const nK = H.nutritionResolve("cut", { kcal: 2000 }, nutBody, false);
ok(nK.kcal === 2000 && nK.c === 222 && nK.manual.kcal === true, "手改热量：碳水按剩余热量重算（222g）", { k: nK.kcal, c: nK.c });
const nW = H.nutritionResolve("cut", { water: 3200 }, nutBody, true);
ok(nW.water === 3200 && nW.manual.water === true, "手改饮水优先于训练日自动值", nW.water);
const nLock = H.nutritionResolve("cut", { p: 160 }, { weightKg: 72, heightCm: 175, age: 23, sex: "male", activity: 1.55 }, false);
ok(nLock.p === 160 && nLock.f === 59 && nLock.kcal === 2113, "体重变了：手改的蛋白锁住，没改的脂肪 / 热量跟着更新", { p: nLock.p, f: nLock.f, k: nLock.kcal });

/* ---------- 每日营养：一天一条总账 ---------- */
const nRows0 = H.upsertIntake([], "2026-12-29", { protein: 60, carbs: 120, fat: 30, water: 800 }, "n1");
ok(nRows0.length === 1 && nRows0[0].id === "n1" && nRows0[0].protein === 60 && nRows0[0].water === 800, "新建当天总账", nRows0[0]);
ok(H.intakeOfDay(nRows0, "2026-12-29").kcal === 60 * 4 + 120 * 4 + 30 * 9, "热量自动算：60×4 + 120×4 + 30×9 = 990", H.intakeOfDay(nRows0, "2026-12-29").kcal);
const nRows1 = H.upsertIntake(nRows0, "2026-12-29", { protein: 80, carbs: "-5", fat: "", water: 1200 }, "n2");
ok(nRows1.length === 1 && nRows1[0].id === "n1", "同日再存 = 覆盖，保留原 id，不新增第二条", nRows1);
ok(nRows1[0].protein === 80 && nRows1[0].carbs === 0 && nRows1[0].fat === 0 && nRows1[0].water === 1200, "空值按 0 存、负数按 0 收", nRows1[0]);
const nRows2 = H.addIntake(nRows1, "2026-12-29", { protein: 20, water: 250 }, "n3");
ok(nRows2.length === 1 && nRows2[0].protein === 100 && nRows2[0].water === 1450, "加一笔：蛋白 +20、饮水 +250 累加到当天", nRows2[0]);
const nRows3 = H.addIntake(nRows2, "2026-12-28", { water: 500 }, "n4");
ok(nRows3.length === 2 && H.intakeOfDay(nRows3, "2026-12-28").water === 500 && H.intakeOfDay(nRows3, "2026-12-29").water === 1450, "补记前一天互不影响", nRows3.map((r) => r.date + ":" + r.water));
ok(H.removeIntake(nRows3, "2026-12-28").length === 1, "删掉某天总账");
ok(H.intakeOfDay([{ date: "2026-12-29", protein: 10 }, { date: "2026-12-29", protein: 5, water: 300 }], "2026-12-29").p === 15, "同一天意外多行时合并统计");

/* ---------- rebuild 补算 ---------- */
const store = {
  habits: [], habitLogs: {}, goals: {}, yearGoals: [], weekScores: {}, monthSummaries: {},
  financeReviews: {}, transactions: [], pointLogs: [],
  workouts: [
    { id: "w1", date: "2026-12-14", type: "推", minutes: 70 },
    { id: "w2", date: "2026-12-15", type: "拉", minutes: 60 },
    { id: "w3", date: "2026-12-16", type: "蹲", minutes: 50 }
  ],
  bodyMetrics: [{ id: "m1", date: "2026-12-14", weight: 78 }],
  bodyChecks: [{ id: "c1", date: "2026-12-01", label: "尿酸" }]
};
const rb = P.rebuild(store, "2026-12-14");
const bySource = (s) => rb.logs.filter((l) => l.source === s).length;
ok(bySource("healthWorkout") === 3, "补算 3 条训练分", bySource("healthWorkout"));
ok(bySource("healthWeek") === 1, "补算 1 条周达标（3 次在同一周）", bySource("healthWeek"));
ok(bySource("healthWeigh") === 1, "补算 1 条称重分", bySource("healthWeigh"));
ok(bySource("healthCheckup") === 1, "补算 1 条体检分", bySource("healthCheckup"));
ok(rb.points === 3 * R.POINTS.healthWorkout + R.POINTS.healthWeek + R.POINTS.healthWeigh + R.POINTS.healthCheckup, "补算总分对得上", rb.points);
const rb2 = P.rebuild(Object.assign({}, store, { pointLogs: rb.logs }), "2026-12-14");
ok(rb2.logs.length === rb.logs.length, "重复补算是幂等的", rb2.logs.length);

/* ---------- AI 体型提示词（方案 A：围度档案 + 四段提示词，不调模型） ---------- */
const dimsRaw = {
  gender: "male", head: "59", neck: 37.5, shoulder: 46.5, chest: "94", waist: 76, hip: 89,
  thigh: 47, calf: 35, ankle: 22, wrist: 16, arm: 31, armLength: 53, lowerLength: 79, upperLength: 70,
  forearm: "", updatedAt: "2026-12-29"
};
const nd = H.normDims(dimsRaw);
ok(nd.gender === "male" && nd.head === 59 && nd.neck === 37.5 && nd.forearm === null, "围度档案清洗：数字化、空串回 null", nd);
ok(nd.updatedAt === "2026-12-29", "围度档案保留 updatedAt", nd.updatedAt);
ok(H.normDims({ gender: "female" }).gender === "female" && H.normDims({ gender: "x" }).gender === "male", "性别只认 female，其余默认 male");
ok(H.normDims({ head: "abc" }).head === null && H.normDims({ neck: -3 }).neck === null && H.normDims({ shoulder: 9999 }).shoulder === null, "非法/超范围的围度回 null（不进提示词）");
ok(H.dimFilledCount(dimsRaw) === 14, "已填围度计数 14（不含空的前臂围）", H.dimFilledCount(dimsRaw));
ok(H.latestMetricField([{ date: "2026-12-01", bodyFat: null }, { date: "2026-12-10", bodyFat: 18.2 }, { date: "2026-11-20", bodyFat: 20 }], "bodyFat") === 18.2, "latestMetricField 取最近一条有值的体脂");
ok(H.latestMetricField([], "bodyFat") === null, "latestMetricField 空集合回 null");

const bpEmpty = H.buildBodyPrompts({ dims: { gender: "male" }, heightCm: 175, weightKg: 78 });
ok(bpEmpty.ready === false && bpEmpty.prompts.length === 0, "只有身高体重没有围度 → 不 ready", bpEmpty);
const bp = H.buildBodyPrompts({ dims: dimsRaw, heightCm: 175, weightKg: 78, bodyFat: 18.5 });
ok(bp.ready === true && bp.prompts.length === 4, "有围度 → 生成 4 段提示词", bp.prompts.length);
ok(bp.filledDims === 14 && bp.count === 17, "数据行项数 = 身高/体重/体脂 3 + 围度 14", bp.count);
ok(bp.dataLine.includes("身高 175 cm") && bp.dataLine.includes("体重 78 kg") && bp.dataLine.includes("体脂率 18.5%"), "数据行带身高/体重/体脂", bp.dataLine);
ok(bp.dataLine.includes("头围 59 cm") && bp.dataLine.includes("颈围 37.5 cm") && bp.dataLine.includes("肩宽 46.5 cm") && bp.dataLine.includes("下身长 79 cm"), "数据行带围度与单位", bp.dataLine);
ok(!bp.dataLine.includes("前臂围") && !bp.dataLine.includes("null") && !bp.dataLine.includes("undefined"), "没填的围度不进数据行");
ok(bp.prompts[0].text.includes("我的身体数据：" + bp.dataLine) && bp.prompts[0].text.includes("男性石膏立体模特图"), "第 1 段：石膏模特图带数据行和性别", bp.prompts[0].text);
ok(bp.prompts[1].text.includes("整体基础") && bp.prompts[1].text.includes("训练和饮食方向"), "第 2 段：体型评价六点齐全");
ok(bp.prompts[2].text.includes("短袖、长裤、秋季长袖上衣"), "第 3 段：穿搭尺码三类");
ok(bp.prompts[3].text.includes("桌椅高度") && bp.prompts[3].text.includes("常用台面高度"), "第 4 段：居家尺寸建议");
ok(bp.fullText.split("我的身体数据：").length === 5, "复制全部 = 4 段各自带数据行", bp.fullText.split("我的身体数据：").length);
const bpF = H.buildBodyPrompts({ dims: Object.assign({}, dimsRaw, { gender: "female" }), heightCm: 0, weightKg: 0 });
ok(bpF.ready && bpF.prompts[0].text.includes("女性石膏立体模特图") && !bpF.dataLine.includes("体重"), "女性用女性模特提示词；没有体重/身高就不带", bpF.dataLine);

console.log("");
console.log("结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);