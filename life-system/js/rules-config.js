/* rules-config.js — 生活系统规则常量（唯一数字来源，改规则只动这里）
 * 依赖：无
 */
(function (global) {
  "use strict";

  const RULES = {
    // 硬约束
    MAX_HABITS: 3,   // 每月最多启用习惯数
    MAX_GOALS: 3,    // 每月最多目标数
    MAX_YEAR_GOALS: 5,  // 年度目标最多条数

    // 评分
    MIN_SCORE: 1,
    MAX_SCORE: 10,
    WEEK_DIMS: ["健康", "学习工作", "情绪", "社交", "财务"],
    WEIGHTS: { week: 60, goal: 20, habit: 20 },  // 月评分 6:2:2
    GOAL_STATUS: ["", "done", "partial", "undone"],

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
      funEvents: "ls_funEvents",
      transactions: "ls_transactions",
      budgets: "ls_budgets",
      settings: "ls_settings"
    },

    // 旧网页版 localStorage key（迁移用）
    LEGACY_KEY: "lifeSystem_v1",

    VERSION: "2.0.0"
  };

  global.RULES = RULES;
  // node 端（server.js / 测试）直接 require 复用同一份常量，避免口径重复定义
  if (typeof module !== "undefined" && module.exports) module.exports = RULES;
})(typeof window !== "undefined" ? window : global);
