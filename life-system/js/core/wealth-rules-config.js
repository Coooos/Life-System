/* wealth-rules-config.js — 理财规则常量表（唯一允许出现交易阈值数字的文件）
 * 每条注释标明笔记出处（D:\桌面\个人体系笔记\4-Wealth）。
 * 改规则只改这里，不动 js/domain/wealth-engine.js。
 * 只导出 window.WDRULES，绝不写 window.RULES —— 主壳的规则表必须保持干净。
 */
(function (global) {
  "use strict";
  const RULES = {
  /* 红利低波 年线滚动 — 出处：10投资原则与计划/长期投资计划.md 执行规则 */
  dividend: {
    buy1: -3,      // 低于年线3%以内：观察
    buy2: -8,      // 低于3%~8%：买滚动仓1/3
    full: -15,     // 低于8%~15%：再买1/3；低于15%以上：补满
    sell1: 5,      // 高于年线0~5%：观察；5%~10%：卖1/3
    sell2: 10,     // 高于10%~15%：再卖1/3
    sellOut: 15,   // 高于15%以上：滚动仓卖完只留底仓
    baseRatio: 0.5,   // 底仓固定50%
    rollRatio: 0.5,   // 滚动仓固定50%
    maxTotalPct: 25   // 红利满仓 ≤ 总仓位25%
  },

  /* 纳指100 估值定投 — 出处：长期投资计划.md 二、纳指100定投计划 */
  nasdaq: {
    underval: 0.90,   // 估值比 ≤0.90 低估
    overval: 1.05,    // 0.90~1.05 正常；1.05~1.20 高估
    extreme: 1.20,    // >1.20 极高估
    coef: { low: 1.8, normal: 1.0, high: 0.6, extreme: 0.25, cap: 2.0 }, // 定投系数×B；低估+大回撤封顶2.0B
    rateAdj: 1.0      // 利率修正：盈利收益率-美债 ≥1% 降一档（往便宜）；盈利收益率<美债 升一档（往贵）
  },

  /* 创业板指 PE 定投 — 出处：长期投资计划.md（PE 锚定）+ 天弘/深交所创业板策略定投（分位越低投越多）。
   * PE 档位近似历史分位：≤30≈近十年低估区、42/55 为中/高估分界；回撤作综合修正。 */
  chinext: {
    low: 30,      // PE-TTM ≤30 低估：多投
    normal: 42,   // 30~42 中性：正常定投
    high: 55,     // 42~55 偏高：少投
    coef: { low: 1.5, normal: 1.0, high: 0.5, extreme: 0, cap: 2.0 }, // 定投系数×C；极端低估+大回撤封顶 2.0C
    dd1: 20,      // 近1年高点回撤 ≥20%：上调一档
    dd2: 35       // 回撤 ≥35%：上调两档（封顶）
  },

  /* 仓位风控 — 出处：10投资原则与计划/基金交易手册.md 交易仓总纲/市场环境纪律 */
  position: {
    sectorCap: 10000,        // 单板块仓位硬上限 1w（2:4:4基数）
    maxSectors: 3,           // 最多持有3个板块
    fundsPerSector: 2,       // 单板块最多2只基金
    envCap: { green: 0.8, yellow: 0.5, orange: 0.3, red: 0 }, // 四象限仓位上限（交易仓内部）
    longTradeRatio: 0.5,     // 长期仓=交易仓=总资产50%（硬规则：交易仓不得超过长期仓）
    chainWarnPct: 0.6        // 单一产业链合并暴露>60%警告（AI硬件链这类单一风险因子）
  },

  /* 盈亏比门槛 — 出处：基金交易手册.md 盈亏比门槛；细分见 最小盈亏比规则.md */
  rr: { trend: 2.0, swing: 1.5, observe: 1.5 },

  /* 止损 — 出处：基金交易手册.md 止损/观察仓定义 */
  stop: {
    money: 500,             // 单笔金额止损硬线
    obsMoney: [200, 300],   // 观察仓单笔亏损区间
    obsPct: [3, 5],         // 观察仓亏损百分比线，先到先走
    hard: 15                // 持仓-15%兜底无条件离场
  },

  /* 止盈 — 出处：基金交易手册.md 趋势仓止盈/波段仓止盈 */
  takeProfit: {
    trendReduce: 20,   // 趋势仓收益≥20%且高位防守区：减1/3
    swingFirst: 10,    // 波段仓收益≥10%动能变弱：减1/3
    swingHalf: 20,     // 波段仓≥20%：减到剩1/3
    swingOut: 30       // 波段仓≥30%：默认清仓
  },

  /* 交易评分七维 — 出处：执行与风控/A-入场与建仓/交易操作评分细则.md */
  score: {
    dims: {
      method: 10,     // 方法分类：趋势/波段/长期分清，无混用
      logic: 15,      // 主逻辑：赚什么钱，是否主线，非跌了/怕踏空
      anchor: 20,     // 盘面锚点：ETF/指数/龙头，日期+均线+平台+量价
      entry: 20,      // 买卖点质量：右侧确认、缩量回踩、平台突破
      rr: 15,         // 盈亏比：达标趋势≥2:1 波段≥1.5:1
      exposure: 10,   // 仓位与重复暴露：单板块≤1w，不重复堆同一逻辑
      exit: 10        // 退出计划：20日线/前低/500写清
    },
    grades: [
      [90, "合格且成熟", "pass", "可以重点考虑执行"],
      [75, "基本合格", "okay", "方向合理，修正瑕疵后可小仓执行"],
      [60, "勉强合格", "bare", "只适合观察，不建议真金执行"],
      [0,  "不合格", "fail", "不建议执行，容易变成情绪交易"]
    ],
    hardPenalty: 10,  // 每个硬扣分项额外总分-10
    halfDim: true,    // 硬扣分触发时对应维度压到半分以下
    /* 卖出评分六维 — 出处：交易操作评分细则.md + 卖出后标准再买回规则.md（合并口径） */
    sellDims: {
      reason: 10,     // 卖因明确：可归入 S1~S6，不靠临盘感觉
      anchor: 20,     // 卖出锚点：20/60日线、量价、情绪、位置依据
      targetPos: 20,  // 卖后目标仓位写清：降到多少
      rebuyCond: 15,  // 再买回条件写清：什么情况买回来
      cooldown: 15,   // 冷却期遵守：S1/S2/S5/S6≥3交易日，S4≥5交易日
      bySystem: 20    // 按系统执行：✅完全 / ⚠️部分 / ❌未按
    },
    /* 卖出硬扣分项 — 出处：卖出后标准再买回规则.md / 复盘错误分类规则.md */
    sellHard: {
      panicClear: "情绪化一键清仓（暴跌恐慌卖出）",
      fastRebuy: "卖出后冷却期内原样买回（刚卖就拉回是冲动时刻）",
      lossToLong: "亏损后改口成长线持有（被套改口）",
      qdiiEmotion: "把QDII/长期仓按交易仓情绪处理"
    }
  },

  /* 卖因 S1~S6 与冷却期 — 出处：执行与风控/C-离场与重进/卖出后标准再买回规则.md
   * tradeDays = 交易日冷却；自然日换算 ≈ tradeDays × 1.4（周末折算） */
  sellReasons: [
    { key: "S1", label: "止损—结构破坏", short: "跌破20日线收不回", cooldownDays: 3 },
    { key: "S2", label: "止损—金额触发", short: "单笔亏损超500", cooldownDays: 3 },
    { key: "S3", label: "止盈—趋势仓减仓", short: "收益≥20%+高位防守", cooldownDays: 0 },
    { key: "S4", label: "止盈—趋势仓清仓", short: "跌破60日线/趋势破坏", cooldownDays: 5 },
    { key: "S5", label: "止盈—波段仓结束", short: "到目标或破20日线", cooldownDays: 3 },
    { key: "S6", label: "观察仓止损/撤退", short: "结构破坏或迟迟不确认", cooldownDays: 3 }
  ],
  /* 冷却期自然日换算：交易日 × 1.4（周末/节假日折算，保守取整） */
  tradeDayToNatural: 1.4,

  /* 数据时效阈值（天） — 出处：tech-stack.md / PRD.md 数据时效提醒 */
  staleDays: { market: 3, peNtm: 35, positions: 14 },

  /* 环境四象限 — 出处：基金交易手册.md 市场环境纪律速记版 */
  envs: [
    { key: "green",  icon: "🟢", label: "上涨趋势：≤80%，正常操作" },
    { key: "yellow", icon: "🟡", label: "震荡偏强：≤50%，仅波段+观察仓" },
    { key: "orange", icon: "🟠", label: "震荡偏弱：≤30%，只减不加，仅观察仓" },
    { key: "red",    icon: "🔴", label: "下跌趋势：强制空仓" }
  ],

  /* 建仓 2:4:4 — 出处：基金交易手册.md 建仓规则（基数=单板块上限1w） */
  build: { shots: [0.2, 0.4, 0.4] }
};
  global.WDRULES = RULES;
  if (typeof module !== "undefined" && module.exports) module.exports = RULES;
  if (typeof LS !== "undefined" && LS.register) LS.register("core.wealth.rules", [], RULES);
})(typeof window !== "undefined" ? window : globalThis);
