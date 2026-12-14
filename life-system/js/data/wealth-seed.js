/* 示例快照 —— 首次打开理财页会自动载入，让你先看清界面长什么样。
 * 这份数据是虚构的演示数据，不代表任何真实账户，也不含任何真实持仓。
 * 换成自己的：理财页 → 设置 tab → 手动填持仓；或先「清空」再逐笔添加。
 * code 故意留空：填错代码会抓错净值，宁可让用户按需补填。
 */
window.SEED_DATA = {
  snapshotDate: "2026-01-01",
  positions: [
    /* 长持账户示例 */
    { name: "示例·大盘宽基", code: "", sector: "宽基指数", chain: "", book: "long", manualAmount: 5000, pnlPct: 1.2 },
    { name: "示例·红利低波", code: "", sector: "红利低波", chain: "", book: "long", manualAmount: 3000, pnlPct: 0.5 },
    { name: "示例·海外科技", code: "", sector: "海外科技", chain: "", book: "long", manualAmount: 2000, pnlPct: 3.1 },
    /* 波段&趋势账户示例 */
    { name: "示例·半导体", code: "", sector: "半导体", chain: "AI硬件链", book: "trade", manualAmount: 1500, pnlPct: -1.8 },
    { name: "示例·全球产业", code: "", sector: "全球产业", chain: "", book: "trade", manualAmount: 2500, pnlPct: 0.9 }
  ],
  trades: [
    /* 示例交易记录：演示「卖出原因 / 是否按系统 / 错误类型」三个字段怎么填 */
    { date: "2025-12-15", op: "卖出", name: "示例·存储", amount: 800, sector: "存储", sellReason: "S4", bySystem: "partial", errorType: "" },
    { date: "2025-12-20", op: "买入", name: "示例·半导体", amount: 1500, sector: "半导体", sellReason: "", bySystem: "yes", errorType: "" }
  ]
};
