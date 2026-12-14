/* rules-config.js — 生活系统规则常量（唯一数字来源，改规则只动这里）
 * 依赖：无
 */
(function (global) {
  "use strict";

  const RULES = {
    // 硬约束
    MAX_HABITS: 5,   // 每月最多启用习惯数（只有「启用」态占名额，停用与归档都不占）
    MAX_GOALS: 3,    // 每月最多目标数
    MAX_YEAR_GOALS: 5,  // 年度目标最多条数
    MAX_SHOP_ITEMS: 15, // 商城奖励总数上限（默认 10 个 + 自定义最多 5 个）

    // 评分
    MIN_SCORE: 1,
    MAX_SCORE: 10,
    WEEK_DIMS: ["健康", "学习工作", "情绪", "社交", "财务"],
    WEIGHTS: { week: 60, goal: 20, habit: 20 },  // 月评分 6:2:2
    GOAL_STATUS: ["", "done", "partial", "undone"],
    // 目标打卡四档评分（百分制）：未完成 0 分；完成按档位计分，平均后进月评分（÷10 归一到 0-10）
    GOAL_RATINGS: { excellent: 100, good: 80, qualified: 60, fail: 0 },

    // 习惯排程（三种常用：每天 / 每 N 天一次 / 每周 N 次）
    // 旧习惯没有这两个字段，一律按「每天」处理，历史打卡不需要迁移。
    HABIT_SCHEDULES: ["daily", "everyN", "weekly"],
    HABIT_SCHEDULE_DEFAULT: { type: "daily", n: 1 },
    HABIT_SCHEDULE_LIMITS: {
      everyN: { min: 2, max: 30, def: 2 },  // 「隔天」= everyN 2
      weekly: { min: 1, max: 7, def: 3 }    // 「每周 3 次」= weekly 3
    },

    // 习惯强度分（Loop Habit Tracker 口径的指数平滑）
    // 逐日推进：应做日完成 s += (1-s)*w；应做日漏做 s -= s*w；非应做日不变。
    // w = 1/19 时，全勤的每日习惯约 1 个月到 80%、2 个月 96%、3 个月 99%；
    // 隔天 / 每周习惯因为应做日更少，到达同样百分比要更久。
    // 漏一天只相对掉约 5%，不会像「连续天数」那样清零。
    STRENGTH: { weight: 1 / 19, init: 0 },

    // 默认分组 / 分类（支出分类与 Obsidian「月度收支模板」对齐，便于一键同步）
    DEFAULT_GROUPS: ["健康", "学习", "理财", "关系"],
    OUT_CATS: ["居住", "餐饮", "交通", "购物", "娱乐", "医疗", "教育学习", "人情社交", "旅行", "其他"],
    OBS_CATS: ["居住", "餐饮", "交通", "购物", "娱乐", "医疗", "教育学习", "人情社交", "旅行", "其他"],
    // 收入分类（记一笔选「收入」时使用，可在设置里增删）
    IN_CATS: ["工资", "奖金", "投资收益", "兼职外快", "红包人情", "退款报销", "其他"],

    // localStorage keys（前缀 ls_）
    KEYS: {
      habits: "ls_habits",
      habitLogs: "ls_habitLogs",
      goals: "ls_goals",
      yearGoals: "ls_yearGoals",
      weekScores: "ls_weekScores",
      weekSummaries: "ls_weekSummaries",
      monthSummaries: "ls_monthSummaries",
      actions: "ls_actions",
      tasks: "ls_tasks",
      taskLists: "ls_taskLists",
      funEvents: "ls_funEvents",
      transactions: "ls_transactions",
      financeSummaries: "ls_financeSummaries",
      financeReviews: "ls_financeReviews",
      budgets: "ls_budgets",
      pointLogs: "ls_pointLogs",
      shopItems: "ls_shopItems",
      redemptions: "ls_redemptions",
      anniversaries: "ls_anniversaries", // 生日 / 纪念日列表
      settings: "ls_settings"
    },

    // 生日 / 纪念日提醒（纯本地：打开页面时检查；提前 N 天 + 当天）
    REMIND: { leadDays: 5 },

    // 积分规则（只奖不罚；1 分 ≈ ¥1，商城按真实价格定）
    POINTS: {
      checkin: 1,                       // 每完成 1 个习惯·天
      fullMonth: 70,                    // 月度全勤奖（整月无缺席）
      streak: { 7: 10, 30: 50, 100: 150 },  // 连续打卡里程碑（一次性）
      goal: 30,                         // 完成本月目标·个
      weekReview: 15,                   // 完成周复盘·周
      monthScore: { 8: 60, 9: 100 },    // 月度评分达标（取高档，月结一次）
      monthSummary: 30,                 // 写月总结·月
      financeExpenseReview: 2,          // 评价 1 笔大额支出
      financeMonthReview: 20,            // 完成财务月度复盘
      yearGoal: 100                     // 勾选年度目标·个
    },

    // 旧网页版 localStorage key（迁移用）
    LEGACY_KEY: "lifeSystem_v1",

    VERSION: "2.2.0"
  };

  global.RULES = RULES;
  // node 端（server.js / 测试）直接 require 复用同一份常量，避免口径重复定义
  if (typeof module !== "undefined" && module.exports) module.exports = RULES;
  if (typeof LS !== "undefined" && LS.register) LS.register("core.rules", [], RULES);
})(typeof window !== "undefined" ? window : global);
