/* report.test.js — 月度复盘报告生成器单元测试（node 直跑）
 * 运行：node report.test.js
 */
"use strict";
global.window = global;                       // 让纯函数模块挂到 global（node 环境）
global.RULES = require("../js/core/rules-config.js"); // 先挂 RULES（engine/report 依赖）
global.Engine = require("../js/domain/engine.js");
global.Tasks = require("../js/domain/tasks.js"); // P1② report 消费 Tasks.taskCompletionSummary
const Report = require("../js/domain/report.js");

let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log("  ✓ " + name); }
  else { fail++; console.log("  ✗ " + name); }
}
function has(haystack, needle) { return haystack.includes(needle); }

/* 构造测试 store（沿用 engine 期望的形状） */
function makeStore(over = {}) {
  const s = {
    habits: [],
    habitLogs: {},
    goals: {},
    yearGoals: [],
    weekScores: {},
    weekSummaries: {},
    monthSummaries: {},
    funEvents: [],
    transactions: [],
    budgets: {},
    settings: { weekDims: RULES.WEEK_DIMS.slice(), outCats: RULES.OUT_CATS.slice(), inCats: RULES.IN_CATS.slice(), weights: Object.assign({}, RULES.WEIGHTS) }
  };
  return Object.assign(s, over);
}

/* 1. 空数据：报告骨架齐全 */
{
  console.log("空数据报告骨架");
  const md = Report.build(makeStore(), "2026-09");
  ok("生成非空 Markdown", typeof md === "string" && md.length > 100);
  ok("标题含月份", has(md, "# 2026-09 月度复盘报告"));
  ok("含评分口径（权重 60:20:20）", has(md, "周评分平均×60% + 目标完成度×20% + 习惯强度×20%"));
  ok("含月评分 0.0", has(md, "0.0 / 10"));
  ok("本月目标未设定", has(md, "本月目标：未设定"));
  ok("年度目标未设定", has(md, "未设定年度目标"));
  ok("含上月对比", has(md, "## 五、与上月对比"));
  ok("含 AI 评判格式（4 条）", has(md, "1. 本月表现评价") && has(md, "4. 下月 3 条方向建议"));
}

/* 2. 有数据：事实齐全 */
{
  console.log("有数据事实");
  const store = makeStore({
    habits: [{ id: "h1", name: "阅读", active: true }],
    habitLogs: { h1: { "2026-09-01": true, "2026-09-02": true } },
    goals: { "2026-09": [{ id: "g1", text: "完成项目 A", status: "done" }, { id: "g2", text: "健身 8 次", status: "" }] },
    yearGoals: [{ id: "y1", text: "全年读完 24 本书", done: true }, { id: "y2", text: "存下 5 万", done: false }],
    weekScores: { "2026-W36": { 健康: 8, 学习工作: 6, 情绪: 7, 社交: 5, 财务: 6 } },
    weekSummaries: { "2026-W36": { highlights: "", shortcomings: "", nextPlan: "", fun: "爬山看到日出" } },
    transactions: [{ id: "t1", date: "2026-09-05", type: "in", category: "工资", amount: 10000, note: "" },
                   { id: "t2", date: "2026-09-08", type: "out", category: "旅行", amount: 2000, note: "" }],
    budgets: { "2026-09": 5000 }
  });
  const md = Report.build(store, "2026-09");
  ok("含打卡完成率行（数值随今天动态，只断言行存在）", has(md, "打卡完成率：**"));
  ok("含习惯名", has(md, "阅读"));
  ok("含目标与进度标记", has(md, "✓完成项目 A（进度 100%）") && has(md, "○健身 8 次（进度 0%）"));
  ok("含年度目标与进度", has(md, "✓ 全年读完 24 本书") && has(md, "○ 存下 5 万") && has(md, "进度：1/2"));
  ok("含周复盘小节与得分", has(md, "## 三、周复盘原文") && has(md, "2026-W36"));
  ok("含趣事（周复盘第 4 项：- 趣事：）", has(md, "- 趣事：爬山看到日出"));
  ok("不再有旧「生活趣事」行（已并入周复盘）", !has(md, "- 生活趣事："));
  ok("含财务：收入/支出/结余/预算剩余", has(md, "收入 ¥10000.00") && has(md, "支出 ¥2000.00") && has(md, "结余 ¥8000.00") && has(md, "预算剩余 ¥3000.00"));
  ok("含上月对比标题", has(md, "2026-08"));
}

/* 3. 周复盘原文（含亮点/不足/下周/趣事） */
{
  console.log("周复盘原文");
  const store = makeStore({
    weekScores: { "2026-W36": { 健康: 8, 学习工作: 6, 情绪: 7, 社交: 5, 财务: 6 } },
    weekSummaries: { "2026-W36": { highlights: "坚持跑步 3 次", shortcomings: "熬夜偏多", nextPlan: "早睡", fun: "和同事吃了顿好的" } }
  });
  const md = Report.build(store, "2026-09");
  ok("亮点原文", has(md, "- 亮点：坚持跑步 3 次"));
  ok("不足原文", has(md, "- 不足：熬夜偏多"));
  ok("下周计划原文", has(md, "- 下周计划：早睡"));
  ok("趣事原文（第 4 项）", has(md, "- 趣事：和同事吃了顿好的"));
  ok("趣事排在周复盘小节内（下周计划之后）", md.indexOf("- 下周计划：早睡") < md.indexOf("- 趣事：和同事吃了顿好的"));

  /* 只写了趣事（其余三段为空）的周也算有周复盘内容 */
  const onlyFun = makeStore({ weekSummaries: { "2026-W36": { fun: "周末去露营" } } });
  const mdOnly = Report.build(onlyFun, "2026-09");
  ok("只填趣事的周仍进「周复盘原文」", has(mdOnly, "## 三、周复盘原文") && has(mdOnly, "- 趣事：周末去露营"));
  ok("未填的三段不输出空行", !has(mdOnly, "- 亮点：") && !has(mdOnly, "- 下周计划："));

  /* 旧 funEvents 不再进入月报（已迁移到 weekSummaries.fun；旧字段被忽略） */
  const oldFun = makeStore({ funEvents: [{ id: "f1", date: "2026-09-10", content: "旧表趣事", tags: "" }] });
  ok("旧 funEvents 不再写入月报", !has(Report.build(oldFun, "2026-09"), "旧表趣事"));
}

/* 4. 上月对比数值（用 engine 计算值自洽断言，避免与“今天”日期耦合） */
{
  console.log("上月对比");
  const dims4 = { 健康: 4, 学习工作: 4, 情绪: 4, 社交: 4, 财务: 4 };
  const dims9 = { 健康: 9, 学习工作: 9, 情绪: 9, 社交: 9, 财务: 9 };
  const both = makeStore({ weekScores: { "2026-W36": dims4, "2026-W32": dims9 } });
  const md = Report.build(both, "2026-09");
  const curScore = Engine.monthScore(both, "2026-09");
  const prevScore = Engine.monthScore(both, "2026-08");
  const diff = prevScore - curScore;
  ok("当月评分与 engine 一致", has(md, "**" + curScore.toFixed(1) + " / 10**"));
  ok("上月对比数值与 engine 一致", has(md, "上月（2026-08）月评分：**" + prevScore.toFixed(1) + "**"));
  ok("差值表述正确", has(md, diff > 0 ? "较本月高 " + diff.toFixed(1) : "较本月低 " + Math.abs(diff).toFixed(1)));
}

/* 5. 非法月份 → null */
{
  console.log("边界");
  ok("非法月份返回 null（abc）", Report.build(makeStore(), "abc") === null);
  ok("非法月份返回 null（2026-13）", Report.build(makeStore(), "2026-13") === null);
  ok("空 ym 返回 null", Report.build(makeStore(), "") === null);
}

/* 6. 手写月总结（六、） */
{
  console.log("手写月总结");
  const store = makeStore({ monthSummaries: { "2026-09": { highlights: "完成搬家", shortcomings: "开支超预算", nextPlan: "开始健身" } } });
  const md = Report.build(store, "2026-09");
  ok("含月度总结小节", has(md, "## 六、我自己的月度总结"));
  ok("含亮点/不足/计划", has(md, "- 亮点：完成搬家") && has(md, "- 不足：开支超预算") && has(md, "- 下月计划：开始健身"));
}

/* 7. 长度控制：有数据报告应 < 6000 字符（控制 token，保证豆包读取质量） */
{
  console.log("长度控制");
  const store = makeStore({
    habits: [{ id: "h1", name: "阅读", active: true }],
    habitLogs: { h1: { "2026-09-01": true } },
    goals: { "2026-09": [{ id: "g1", text: "目标", status: "done" }] },
    yearGoals: [{ id: "y1", text: "年度目标", done: true }],
    weekScores: { "2026-W36": { 健康: 8, 学习工作: 6, 情绪: 7, 社交: 5, 财务: 6 } },
    weekSummaries: { "2026-W36": { highlights: "亮点", shortcomings: "不足", nextPlan: "计划", fun: "趣事" } },
    transactions: [{ id: "t1", date: "2026-09-05", type: "in", category: "工资", amount: 10000, note: "" }]
  });
  const md = Report.build(store, "2026-09");
  ok("报告长度 < 6000 字符（实际 " + md.length + "）", md.length < 6000);
}

/* 8. P1② 本月任务汇总行（统一口径：skip/moved 不计完成）
 * 注意：月报的「错过」以当天为界（moved-in 目标日 / 固定日排程日 < 今天才算错过），
 * 所以本组断言把「今天」临时固定为 2026-12-22，避免测试数据写死 2026-12 的日期后
 * 跨天失效（2026-12-23 起 moved-in 的 12-22 会被算成错过、每周三 12-23 也会变成错过）。 */
{
  console.log("本月任务汇总");
  const realToday = Engine.today;
  Engine.today = () => "2026-12-22";
  try {
  const store = makeStore({
    tasks: [
      { id: "r-s1", title: "写完周报", status: "done", completedAt: "2026-12-15T09:00:00" },
      { id: "r-s2", title: "剪头发", status: "done", completedAt: "2026-12-16" },
      { id: "r-w", title: "每周三电话", status: "todo", schedType: "weeklyOn", schedN: 3, dueDate: "2026-12-09", active: true }
    ],
    taskLogs: { "r-w": { "2026-12-16": true, "2026-12-09": "skip" } }
  });
  const md = Report.build(store, "2026-12");
  ok("含本月任务主行（单次 2 · 周期 1，跳过 1）",
    has(md, "- 本月任务：已完成 3 次（单次 2 · 周期 1）；跳过 1；改期 0；错过 0"));
  ok("skip 不计入完成（已完成 3 而非 4）", has(md, "已完成 3 次"));
  ok("含已完成任务标题行", has(md, "写完周报") && has(md, "剪头发"));

  const md2 = Report.build(makeStore({
    tasks: [{ id: "r-skip", title: "只跳过", status: "todo", schedType: "daily", dueDate: "2026-12-19", active: true }],
    taskLogs: { "r-skip": { "2026-12-20": "skip", "2026-12-19": "moved:2026-12-22" } }
  }), "2026-12");
  ok("skip/moved 不计完成：已完成 0、跳过 1、改期 1",
    has(md2, "- 本月任务：已完成 0 次（单次 0 · 周期 0）；跳过 1；改期 1；错过 0"));

  const md3 = Report.build(makeStore(), "2026-09");
  ok("无任务时输出零值任务行",
    has(md3, "- 本月任务：已完成 0 次（单次 0 · 周期 0）；跳过 0；改期 0；错过 0"));
  } finally { Engine.today = realToday; }
}

/* 9. 打卡率整数百分比单次舍入（BUG-3：r1 后再 toFixed(0) 会二次进位，与数据分析页不一致） */
{
  console.log("打卡率取整口径");
  /* 2026-02 共 28 天 × 3 个每日习惯 = 84 个应做格，完成 13 → 15.476%。
   * 先 r1 得 15.5 再 toFixed(0) 会错误进位成 16%；单次四舍五入应为 15%。 */
  const logs = { h1: {}, h2: {}, h3: {} };
  const fill = (hid, n) => { for (let d = 1; d <= n; d++) logs[hid]["2026-02-" + String(d).padStart(2, "0")] = true; };
  fill("h1", 5); fill("h2", 4); fill("h3", 4);
  const trap = makeStore({
    habits: [{ id: "h1", name: "A", active: true }, { id: "h2", name: "B", active: true }, { id: "h3", name: "C", active: true }],
    habitLogs: logs
  });
  const raw = Engine.monthHabitRateRaw(trap, "2026-02");
  const r1 = Engine.monthHabitRate(trap, "2026-02");
  ok("raw 保留未舍入比例（≈15.476）", Math.abs(raw - 15.476190476) < 1e-6, raw);
  ok("monthHabitRate 仍返回 r1=15.5（界面一位小数口径不变）", r1 === 15.5, r1);
  const md = Report.build(trap, "2026-02");
  const m = /打卡完成率：\*\*(\d+)%\*\*/.exec(md);
  ok("月报打卡率单次舍入为 15%（不是二次进位的 16%）", !!m && m[1] === "15", m ? m[1] : "未匹配");
  ok("月报整数与 Math.round(raw) 一致", !!m && Number(m[1]) === Math.round(raw), m ? m[1] : "");

  /* 无习惯月：raw=0，月报显示 0%，不出现 NaN/undefined */
  const emptyMd = Report.build(makeStore(), "2026-02");
  const em = /打卡完成率：\*\*(\d+)%\*\*/.exec(emptyMd);
  ok("无习惯月打卡率显示 0%", !!em && em[1] === "0", em ? em[1] : "未匹配");
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败");
process.exit(fail ? 1 : 0);
