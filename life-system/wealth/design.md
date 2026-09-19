# 理财仪表盘 设计文档（design.md）

> 版本：V1
> 日期：2026-08-23
> 上游文档：`PRD.md`（同目录）
> 原则：规则与代码分离——所有阈值数字集中在规则常量表，标注笔记出处，改规则不改代码

---

## 1. 总体架构

三层结构，数据单向流动：

```
数据层          规则层              展示层
fetch_data.py   rules-config.js    app.js + UI
     │               │                 ▲
     ▼               ▼                 │
  data.js  ──►  engine.js  ──►  渲染结果 ──► index.html
                                  ▲
  localStorage（持仓/评分/流水/设置）┘
```

- **数据层**：Python 抓行情 → 生成 `data.js`（JSON 快照，全局变量 `window.MARKET_DATA`）
- **规则层**：纯函数，输入数据 → 输出档位/违规/评分，不碰 DOM，可单独测试
- **展示层**：单页 5 个 Tab，读 `MARKET_DATA` + `localStorage`，调规则层渲染

## 2. 目录结构

```
wealth-dashboard/
├── index.html          # 单页应用，双击打开
├── lib/
│   └── vue.global.prod.js  # Vue 3 本地引入，唯一第三方前端文件
├── css/style.css
├── js/
│   ├── rules-config.js # 规则常量表（唯一允许出现阈值数字的地方）
│   ├── engine.js       # 规则引擎纯函数
│   ├── store.js        # localStorage 读写 + 导出/导入 JSON
│   ├── data-loader.js  # 读 data.js + 手动数据合并 + 时效检查
│   └── app.js          # 页面渲染与交互
├── data.js             # fetch_data.py 生成，被 index.html <script> 引入
├── fetch_data.py       # akshare 抓行情（可独立运行）
├── run.bat             # 一键刷新数据并打开网页
├── PRD.md
└── design.md
```

技术选型：Vue 3 本地单文件引入（`lib/vue.global.prod.js`），零构建零包管理，双击即开；Python 仅用 akshare + 标准库。详见 `tech-stack.md`。

## 3. 数据契约

### 3.1 data.js（行情快照，脚本生成）

```js
window.MARKET_DATA = {
  fetchedAt: "2026-08-23T18:00:00+08:00",
  dividend: {            // 红利低波（默认标的在 rules-config 配置）
    price: 1.023,        // ETF 场内价格
    ma250: 0.998,        // 250日均线（脚本由K线计算）
    date: "2026-08-22"
  },
  nasdaq: {
    index: 29298,        // NDX 点位
    high1y: 30500,       // 近一年高点（脚本算回撤用）
    drawdownPct: -3.94,  // 距一年高点回撤 %
    peNtm: null,         // NTM P/E：无免费接口，null=待手填
    peNtm10yAvg: null,
    peUpdated: null,     // 手填时写日期
    treasury10y: 0.0445  // 10年美债（FRED）
  },
  navs: [                // 持仓基金净值（按 localStorage 里的代码抓）
    { code: "007984", name: "…", nav: 1.234, navDate: "2026-08-22" }
  ]
};
```

### 3.2 localStorage（用户数据，store.js 统一管理）

```
key: wd_settings    { baseB: 500, dividendETF: "512890", env: "yellow",
                      filter: {lt500:true, dingtou:true, qdii:true}, totalAssets }
key: wd_positions   [{ id, code, name, shares?, manualAmount?, sector, chain, book }]  // book: trade|long
key: wd_trades      [{ id, date, code, name, op, amount, sector, green6, scoreId,
                       sellReason(S1-S6), errorType(cog|disc|info), note }]
key: wd_scores      [{ id, date, form:{...七维}, total, grade, advice, executed }]
key: wd_meta        { positionsUpdatedAt, backupExportedAt }
```

- 持仓双模式：`shares`（份额模式，净值自动算市值）或 `manualAmount`（手填金额模式），优先份额模式
- 每次写操作带时间戳，供时效提醒

## 4. 规则引擎（engine.js 纯函数）

### 4.1 红利档位 `dividendTier(price, ma250, planAmount)`

```
偏离 = (price - ma250) / ma250 × 100%
档位映射（rules-config，出处：长期投资计划.md）：
  偏离 ≤ -15%      → 补满滚动仓
  -15% < 偏离 ≤ -8% → 再买 1/3
  -8%  < 偏离 ≤ -3% → 买 1/3
  -3%  < 偏离 ≤ 0   → 观察不急
  0    < 偏离 ≤ 5%  → 观察不急卖
  5%   < 偏离 ≤ 10% → 卖 1/3
  10%  < 偏离 ≤ 15% → 再卖 1/3
  偏离 > 15%        → 滚动仓卖完只留底仓
输出：{ deviation, tier, action, amount }  // amount = planAmount × 档位比例
```

### 4.2 纳指定投 `nasdaqTier(pe, pe10y, treasury, drawdown, baseB)`

```
估值比 = pe / pe10y
基础档：≤0.90 低估(1.8B) / 0.90~1.05 正常(1.0B) / 1.05~1.20 高估(0.6B) / >1.20 极高估(0.25B)
利率修正：盈利收益率=1/pe；< 美债 → 档位往贵一档；盈利收益率-美债 ≥ 1% → 往便宜一档
回撤修正：回撤>15% 定投升一档；>25% 升两档；封顶 2.0B
输出：{ ratio, baseTier, adjByRate, adjByDrawdown, coefficient, amount, log[] }
// log 记录每次修正的依据，界面可展开看"为什么是这个数"
```

### 4.3 仓位校验 `positionCheck(positions, env, navs)`

```
规则（出处：基金交易手册.md）：
  单板块（含产业链合并）≤ 10,000，超限 → violation
  交易仓板块数 ≤ 3；单板块基金数 ≤ 2
  环境仓位上限：🟢80% / 🟡50% / 🟠30% / 🔴0（🔴时任何持仓即violation）
  长期仓:交易仓 = 50:50 配比偏离提示
  产业链合并暴露占比 > 60% → 警告（AI硬件链这类单一风险因子）
输出：{ totalAssets, tradeTotal, longTotal, bySector[], byChain[], violations[], warnings[] }
```

### 4.4 盈亏比校验 `rrCheck(entry, target, stop, tradeType)`

```
盈亏比 = (target-entry)/(entry-stop)
门槛：趋势 2:1 / 波段 1.5:1 / 观察 1.5:1
输出：{ ratio, threshold, pass }   // pass=false 时评分器直接压维度分并警示
```

### 4.5 交易评分 `scoreTrade(form)`

```
输入 form：{ tradeType, logicScore, anchor:{etf,ma20,platform,volume,date}, 
            entryScore, entry, target, stop, amount, sector,
            exitPlan:{ma20,low500,front}, hardFlags:{averaging,fomo,profitAdd,qdiiEmotion} }
自动计算：盈亏比维度(15)、仓位与暴露维度(10)、方法分类部分、硬扣分项
手动输入：主逻辑(15)、盘面锚点(20)、买卖点质量(20)、退出计划勾选(10)
硬扣分项触发：对应维度直接 ≤ 半分 + 总分 -10
输出：{ total, grade, dimBreakdown, advice, deductions[] }
```

### 4.6 六维绿灯 `greenLight(checks)`

六项布尔 → 全 true：`✅ 可以操作`；否则 `🌙 今日无事，不操作`。评分维度结果自动回填"评分"灯。

## 5. 规则常量表（rules-config.js）

所有数字集中于此，每条带出处注释，例：

```js
const RULES = {
  dividend: { buy1: -3, buy2: -8, full: -15, sell1: 5, sell2: 10, sellOut: 15,
              baseRatio: 0.5, rollRatio: 0.5, maxTotalPct: 25 },        // 长期投资计划.md
  nasdaq:   { underval: 0.90, overval: 1.05, extreme: 1.20,
              coef: { low: 1.8, normal: 1.0, high: 0.6, extreme: 0.25, cap: 2.0 } },  // 同上
  position: { sectorCap: 10000, maxSectors: 3, fundsPerSector: 2,
              envCap: { green: 0.8, yellow: 0.5, orange: 0.3, red: 0 },
              longTradeRatio: 0.5, chainWarnPct: 0.6 },                 // 基金交易手册.md
  rr:       { trend: 2.0, swing: 1.5, observe: 1.5 },                   // 最小盈亏比规则
  stop:     { money: 500, obsMoney: [200,300], obsPct: [3,5], hard: 15 },
  score:    { grades: [[90,"合格且成熟"],[75,"基本合格"],[60,"勉强合格"],[0,"不合格"]] }
};
```

> 修改任何阈值只改这个文件；界面上"规则"入口可查看当前生效规则及出处。

## 6. 页面结构（index.html，5 Tab）

```
┌────────────────────────────────────────────────┐
│ 顶部栏：总资产 | 环境🟢🟡🟠🔴切换 | 数据时效⚠️  │
├────────────────────────────────────────────────┤
│ [仪表盘] [仓位] [评分] [台账] [设置]            │
├────────────────────────────────────────────────┤
│ 仪表盘：红利档位卡 + 纳指档位卡（档位/建议/金额  │
│         +修正log），下方六维绿灯条              │
│ 仓位：  配比条 + 板块分布表 + 产业链合并暴露表   │
│         + 违规红标列表                          │
│ 评分：  表单（自动项实时计算）→ 总分/等级/建议   │
│ 台账：  流水表 + 过滤开关 + 胜率/纪律统计        │
│ 设置：  B值/标的代码/数据手填入口/备份导出导入   │
└────────────────────────────────────────────────┘
```

- 中国市场配色约定：涨红跌绿
- 无数据/数据过期：卡片显示"待更新"红标，不显示错误档位
- 移动端可用的响应式宽度（手机浏览器打开同目录文件也能看）

## 7. 数据时效与降级

| 情况 | 行为 |
| --- | --- |
| data.js 缺失或 fetchedAt 超期 3 天 | 行情卡标红"数据过期"，允许设置页手填 |
| 纳指 peUpdated 超 35 天 | 纳指卡标红，不给档位结论 |
| 净值抓取失败某只 | 该持仓回退显示上次成功值 + 灰标 |
| Python 环境不可用 | 全部走设置页手动录入，功能完整可用 |
| localStorage 被清空 | 引导从导出的 JSON 恢复 |

备份：设置页一键导出全部 localStorage 为 JSON 文件（文件名带日期）；导入做字段校验。

## 8. fetch_data.py 设计

```
输入：--config 读 localStorage 导出的设置 JSON（或命令行参数指定 ETF 代码）
步骤：
  1. akshare 抓红利 ETF 日K → 现价 + ma250
  2. 抓 NDX 日K → 现价 + 一年高点回撤
  3. FRED DGS10 CSV → 10年美债
  4. 抓持仓基金净值列表
  5. 汇总写 data.js（UTF-8，window.MARKET_DATA = {...}）
失败策略：单项失败该项置 null 并记录 fetchedAt，不中断其他项
```

## 9. 开发里程碑

| 阶段 | 内容 | 验收 |
| --- | --- | --- |
| M1 | rules-config + engine + 仪表盘 Tab + 手填数据 | 双击可见红利/纳指档位与金额 |
| M2 | 仓位 Tab + 评分 Tab + data.js 自动行情 | 超限红标；评分表单 3 分钟出结论 |
| M3 | 台账 Tab + 六维绿灯 + 时效提醒 + 备份 | PRD 第 7 节验收标准全过 |

## 10. 明确不做

自动交易、账户登录同步、消息推送、K线图表、收益预测。评分是执行质量验收，不是收益预测。
