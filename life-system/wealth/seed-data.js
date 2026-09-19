/* 2026-08-21 持仓快照 seed — 来源：养基宝 App 长持/波段&趋势两页截图
 * 长持账户 ¥20,550.72 + 波段&趋势账户 ¥14,523.75 = 总 ¥35,074.47
 * 板块映射采用 App 关联板块；chain 字段按 AI 硬件链合并校验
 * 所有 code 留空，用户按需补填（避免错误代码抓错净值）
 */
window.SEED_DATA = {
  snapshotDate: "2026-08-21",
  positions: [
    /* 长持账户（养基宝 长持 tab） */
    { name: "建信新兴市场混合", code: "", sector: "新兴市场优选", chain: "", book: "long", manualAmount: 5018.26, pnlPct: 0.37 },
    { name: "招商纳斯达克100E", code: "", sector: "纳斯达克100", chain: "", book: "long", manualAmount: 210.71, pnlPct: 0.33 },
    { name: "大成纳斯达克100E", code: "", sector: "纳斯达克100", chain: "", book: "long", manualAmount: 4305.08, pnlPct: 8.06 },
    { name: "华泰柏瑞中证红利", code: "512890", sector: "中证红利低波", chain: "", book: "long", manualAmount: 9029.56, pnlPct: 0.84 },
    { name: "南方标普红利低波", code: "", sector: "标普红利低波50", chain: "", book: "long", manualAmount: 1987.11, pnlPct: -0.64 },
    /* 波段&趋势账户（养基宝 波段&趋势 tab） */
    { name: "财通成长优选混合C", code: "", sector: "PCB", chain: "AI硬件链", book: "trade", manualAmount: 2940.77, pnlPct: -1.97 },
    { name: "嘉实全球产业升级", code: "", sector: "全球产业升级", chain: "", book: "trade", manualAmount: 5834.66, pnlPct: -1.11 },
    { name: "国泰半导体制造精", code: "", sector: "半导体设备", chain: "AI硬件链", book: "trade", manualAmount: 4007.93, pnlPct: 0.20 },
    { name: "华夏上证科创板半", code: "", sector: "科创半导体材料", chain: "AI硬件链", book: "trade", manualAmount: 1740.39, pnlPct: -7.97 }
  ],
  trades: [
    /* 历史：仅保留 7-3 两次 PCB/存储 卖出（来自 7-14 笔记复盘，bySystem=partial） */
    { date: "2026-07-03", op: "卖出", name: "财通集成电路产业C", amount: 857.95, sector: "PCB", sellReason: "S4", bySystem: "partial", errorType: "" },
    { date: "2026-07-03", op: "卖出", name: "方正富邦核心优势混合C", amount: 2001.50, sector: "存储", sellReason: "S4", bySystem: "partial", errorType: "" }
  ]
};
