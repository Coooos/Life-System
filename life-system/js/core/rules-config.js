/* rules-config.js — 生活系统规则常量（唯一数字来源，改规则只动这里）
 * 依赖：无
 */
(function (global) {
  "use strict";

  const RULES = {
    // 硬约束
    MAX_HABITS: 5,   // 最多同时进行中的习惯数（只有「进行中」占名额，已归档不占）
    MAX_GOALS: 3,    // 每月最多目标数
    MAX_YEAR_GOALS: 10, // 每个自然年最多年度目标条数（已归档不占名额）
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

    // 任务周期排程（今日任务也可像习惯一样按周期重复；none = 普通单次任务，旧数据缺字段按 none）
    // 语义上与习惯同构（每天 / 每 N 天 / 每周 N 次），另加「每月」覆盖理发、房租这类固定日子的事
    // 顺序即 UI 下拉展示顺序（P2-A 起新增 weeklyDays / monthlyWeekday / yearly / lunarYearly）
    TASK_SCHEDULES: ["none", "daily", "everyN", "weekly", "weeklyOn", "monthly", "weeklyDays", "monthlyWeekday", "yearly", "lunarYearly"],
    TASK_SCHEDULE_LIMITS: {
      everyN: { min: 2, max: 365, def: 2 },  // 「每 N 天」一次；2 = 隔天；只在排程日出现，过期不补
      weekly: { min: 1, max: 7, def: 1 },    // 「每周 N 次」：本周（周一起）任意几天打满 N 次
      weeklyOn: { min: 1, max: 7, def: 3 },  // 「每周几」：1=周一…7=周日（默认周三）；只在当天出现
      monthly: { min: 1, max: 12, def: 1 },   // 「每月」= 1；按锚点 dueDate 的日号每月重复（月末自动截断），只在当天出现
      weeklyDays: { min: 1, max: 7, def: 1 },  // 「每周多选」：n 不参与（恒 1），具体星期集合存 schedExtra（"1,3,5"）
      monthlyWeekday: { min: 1, max: 5, def: 1 }, // 「每月第 N 个周几」：n=1..4 第 1..4 个、5=最后一个；星期存 schedExtra（1..7）
      yearly: { min: 1, max: 1, def: 1 },     // 「每年」：n 不参与，按锚点 dueDate 的月-日每年重复（2/29 非闰年落 2/28）
      lunarYearly: { min: 1, max: 1, def: 1 } // 「每年农历」：n 不参与，农历月-日存 schedExtra（"M-D"，如 "8-15"）
    },

    /* 任务子项清单（轻量勾选项，不是独立任务）：挂在任务上拆步骤用。
     * 单次任务勾选状态跟任务走；周期任务的勾选按当天记（每次出现重新勾）。 */
    TASK_CHECKLIST: { MAX_ITEMS: 30, MAX_TEXT: 120 },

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
      taskLogs: "ls_taskLogs",
      funEvents: "ls_funEvents",
      transactions: "ls_transactions",
      financeSummaries: "ls_financeSummaries",
      financeReviews: "ls_financeReviews",
      budgets: "ls_budgets",
      pointLogs: "ls_pointLogs",
      shopItems: "ls_shopItems",
      redemptions: "ls_redemptions",
      anniversaries: "ls_anniversaries", // 生日 / 纪念日列表
      bodyMetrics: "ls_bodyMetrics",     // 健康：体重 / 腰围 / 体脂
      workouts: "ls_workouts",           // 健康：训练（一条 = 一句话摘要）
      bodyChecks: "ls_bodyChecks",       // 健康：体检指标（一条 = 一个指标）
      injuries: "ls_injuries",           // 健康：伤病与复发记录
bodyReports: "ls_bodyReports",     // 健康：AI 体型分析回复存档（方案 A 提示词工坊回存）
      nutritionLogs: "ls_nutritionLogs", // 健康：每日营养总账（一天一条：蛋白 / 碳水 / 脂肪 / 饮水）
      settings: "ls_settings"
    },

    // 生日 / 纪念日提醒（纯本地：打开页面时检查；提前 N 天 + 当天）
    REMIND: { leadDays: 5 },

    // 积分规则（只奖不罚；1 分 ≈ ¥1，商城按真实价格定）
    POINTS: {
      checkin: 1,                       // 每完成 1 个习惯·天
      fullMonth: 70,                    // 月度全勤奖（整月每个应做格全完成且 due>0；非每日排程只看排程日，存在期外不计）
      streak: { 7: 10, 30: 50, 100: 150 },  // 全局连续打卡里程碑（任一习惯当天完成即算连续；每段每档一次，断档后新段可再发）
      goal: 30,                         // 完成本月目标·个
      weekReview: 15,                   // 完成周复盘·周
      monthScore: { 8: 60, 9: 100 },    // 月度评分达标（8/9 档同一 ref score@ym，历史最高档只升不降，月结一次）
      monthSummary: 30,                 // 写月总结·月
      financeExpenseReview: 2,          // 评价 1 笔大额支出
      financeMonthReview: 20,            // 完成财务月度复盘
      yearGoal: 100,                    // 勾选年度目标·个
      /* 任务积分（P1②）：单次/周期每完成 1 次 +1；「每周 N 次」周期任务自然周达标 +5；
       * taskSince 为生效日，只对完成日期 >= 该日的完成发分，不回刷旧账（只奖不罚、source+ref 幂等） */
      taskDone: 1,                      // 每完成 1 次任务（单次/周期同价；同一任务同一完成日期只发一次）
      taskWeek: 5,                      // 「每周 N 次」周期任务自然周（周一~周日）完成次数达标，每周一次
      taskSince: "2026-12-21",          // 任务积分生效日：只对完成日期 >= 此日期的完成发分，不回刷旧账
      /* 健康页（独立来源，与习惯打卡互不替代）；伤病记录不发分，避免为分受伤 */
      healthWorkout: 2,                 // 记一次训练
      healthWeek: 10,                   // 一周训练次数达标（≥ HEALTH.WEEKLY_WORKOUTS）
      healthWeigh: 2,                   // 记一次体重（同一日期只发一次）
      healthCheckup: 20,                // 录一次体检（同一日期多条指标算一次；每个自然年只发最早一次）
      healthCheckupOnTime: 10           // 按时复检（距上一次体检 ≤ CHECKUP.cycleDays；首次体检无参照不算）
    },

    /* 健康页（体重 / 训练 / 体检 / 伤病）。记录成本优先：一次训练只要求一句话摘要，
     * 不做动作库与逐组录入——这条边界写在 REQUIREMENTS 健康小节，别在 UI 里偷偷加回来。 */
    HEALTH: {
      WEEKLY_WORKOUTS: 3,          // 周训练达标次数：达标发积分，也是「本周完成度」的分母
      WEEKLY_MINUTES: 150,         // 周训练时长参考值（只做提示，不发积分）
      RPE_MIN: 1,
      RPE_MAX: 10,
      WORKOUT_TYPES: ["推", "拉", "蹲", "有氧", "球类", "其他"],
      WEIGHT_BAND_PCT: 1,          // 单周体重变化超过体重的 1% 时提示「掉太快」
      WEIGHT_TREND_N: 10,          // 体重折线最多取最近几条
      CHECKUP: { cycleDays: 365, leadDays: 30 },  // 体检复检周期 / 提前多少天提醒
      INJURY_LIST_N: 6,            // 已恢复伤病最多列几条
BODY_AI_KINDS: ["体型评价", "穿搭尺码", "居家尺寸", "其他"],  // AI 体型回复存档的分类（回存时的下拉选项）
      /* 每日营养（2026-12-29）：一天一条总账，只记蛋白 / 碳水 / 脂肪 / 饮水四项，
       * 热量由宏量自动算（4/4/9）；目标按身体数据算减脂 / 维持 / 增肌三套，可手改锁定。
       * 公式来源：Mifflin-St Jeor（BMR）+ 活动系数（TDEE）+ 阶段系数；不是医疗建议。 */
      NUTRITION: {
        KCAL_P: 4, KCAL_C: 4, KCAL_F: 9,          // 蛋白 / 碳水 / 脂肪 每克热量
        DEFAULT_PROFILE: { age: 23, sex: "male", activity: 1.55 },
        ACTIVITY_LEVELS: [
          { value: 1.2, label: "久坐（几乎不运动）" },
          { value: 1.375, label: "轻度活动（每周 1–2 练）" },
          { value: 1.55, label: "中度活动（每周 3–5 练）" },
          { value: 1.725, label: "高度活动（每周 6 练以上）" }
        ],
        /* kcalFactor 相对 TDEE：减脂 ×0.8、维持 ×1.0、增肌 ×1.1
         * 蛋白按阶段：减脂 1.8 g/kg（热量缺口下提高蛋白，帮助保住肌肉）；维持 / 增肌 1.6 g/kg
         *   （力量训练肌肉收益平台，Morton 2018 荟萃分析；再往上吃收益很小）；
         * 脂肪 = 总热量 × fatPct，且不低于 FAT_MIN_PER_KG g/kg（激素与必需脂肪酸保底）；
         * 碳水 = 剩余热量 / 4（三套供能约 49%–59%）。
         * 2026-12-29 三次调整：从三套统一 1.6 改为减脂 1.8、其余 1.6，避免三阶段蛋白完全一样；
         * 所有克数都按最新体重实时算，体重变了目标跟着变。 */
        PHASES: [
          { key: "cut", label: "减脂期", short: "减脂", kcalFactor: 0.8, proteinPerKg: 1.8, fatPct: 0.25 },
          { key: "maintain", label: "维持期", short: "维持", kcalFactor: 1.0, proteinPerKg: 1.6, fatPct: 0.25 },
          { key: "bulk", label: "增肌期", short: "增肌", kcalFactor: 1.1, proteinPerKg: 1.6, fatPct: 0.25 }
        ],
        FAT_MIN_PER_KG: 0.8,        // 脂肪最低 g/kg（不管热量多低，都不低于这个量）
        WATER_ML: 2500,             // 每天饮水基础目标（毫升）
        WATER_TRAIN_ML: 3000        // 当天有训练时的饮水目标（毫升）
      }
    },

    // 旧网页版 localStorage key（迁移用）
    LEGACY_KEY: "lifeSystem_v1",

    // 数据库结构版本（导出备份时写进 JSON，导入时据此判断是否需要迁移）。
    // 唯一来源是 db/schema.js 的 SCHEMA_VERSION，这里只是给浏览器端用的镜像，
    // tests/consistency.test.js 会断言两者一致，改 schema 时别忘了同步。
    SCHEMA_VERSION: 23,

    VERSION: "2.13.0"
  };

  global.RULES = RULES;
  // node 端（server.js / 测试）直接 require 复用同一份常量，避免口径重复定义
  if (typeof module !== "undefined" && module.exports) module.exports = RULES;
  if (typeof LS !== "undefined" && LS.register) LS.register("core.rules", [], RULES);
})(typeof window !== "undefined" ? window : global);
