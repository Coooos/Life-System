# 04 · 理财面板与 server（§4 + §5）

> 项目事实：代码现在长什么样。**返回索引**：[00-索引.md](00-索引.md)

> 上一册：[03-数据模型.md](03-数据模型.md) ｜ 下一册：[05-约定与坑位.md](05-约定与坑位.md)

## 4. 理财面板（原 wealth 子应用，2026-11-12 起内联进主壳）

**不再是独立页面、不再有 iframe**：`js/ui/wealth-panel.js` 导出 `window.WealthPanel`，由主壳 `App.components` 注册；模板是 `TPL.wealthPanel`，`TPL.wealth` 只剩挂载点 `<section v-if="page==='wealth'"><wealth-panel /></section>`。同一个 Vue 实例、同一份主题；组件自己的 data 作用域让 `settings/positions/trades` 等与主壳同名的键天然互不干扰。

样式在 `css/wealth.css`，**全部规则作用域在 `.wd-page` 下** —— `card / btn / badge / tbl / topbar / stat` 等 26 个与主壳同名的类不再互相污染。暗色靠 `html[data-theme="dark"] .wd-page` 直接跟随，**不再需要 postMessage 主题桥接**。视觉收口：卡片 16px 圆角 + 22px 26px 内边距、tabs 换成主壳浅底白胶囊、主按钮蓝色渐变、确认弹层 `z-index:140`。

数据仍走 `wd_*` 前缀 localStorage，不写入主 SQLite。原独立页那一套（`wealth/index.html`、`wealth/js/app.js`、`wealth/css/style.css`、`wealth/lib/`）已删除，仓库里只有一个前端。

加载顺序（index.html 中紧跟 `domain/dashboard.js` 之后）：`js/core/wealth-rules-config.js → js/domain/wealth-engine.js → js/data/wealth-store.js → js/data/wealth-market.js（行情，gitignore）→ js/data/wealth-loader.js → js/data/wealth-seed.js`，UI 层则 `js/ui/wealth-panel.js` 排在 `js/ui/app.js` 之前。

### 4.1 js/core/wealth-rules-config.js（WDRULES，唯一数字来源）
| 规则块 | 内容 |
|---|---|
| `dividend` | 红利低波年线滚动：买1/3、补满、卖1/3、底仓/滚动仓 50/50、满仓≤25% |
| `nasdaq` | 纳指估值定投：低估≤0.90 / 正常 / 高估 / 极高估>1.20，系数 1.8/1.0/0.6/0.25 封顶 2.0B |
| `position` | 仓位风控：单板块≤1w、最多3板块、四象限环境上限、长:交=50:50、产业链暴露>60%警告 |
| `rr` | 盈亏比门槛：趋势 2.0 / 波段 1.5 / 观察 1.5 |
| `stop` | 止损：金额500、观察仓[200,300]/[3%,5%]、-15%兜底 |
| `takeProfit` | 止盈：趋势≥20%减1/3、波段 10/20/30 |
| `score` | 买卖评分七维/六维 + 等级 + 硬扣分项 |

每条规则注释标明笔记出处（`D:\桌面\个人体系笔记\4-Wealth`），**改规则只改这里**。

### 4.2 js/domain/wealth-engine.js — window.WDEngine
- 档位计算：`dividendTier`（年线偏离）、`nasdaqTier`（估值比+利率修正）。
- 仓位：`positionStats / violations / bySector / byChain`。
- 评分：`scoreTrade / scoreSell`（维度打分 → 等级 → 建议）。
- 行情：数据源 `data.js`（自动抓取）+ 手填降级，手填值优先。

### 4.3 数据层与脚本
- `js/data/wealth-store.js`：`wd_*` 读写，`load/save/exportJSON/importJSON`。
- `js/data/wealth-loader.js`：解析 `js/data/wealth-market.js` 行情与 `wd-export.json` 持仓净值。
- `js/data/wealth-seed.js`：2026-08-21 持仓快照，可导入/重置。
- `js/data/wealth-market.js`：行情快照（`window.MARKET_DATA`，抓取生成、已 gitignore）。
- 行情抓取：`tools/fetch_wealth_market.py`（纯标准库，落到 `js/data/wealth-market.js`）；`启动生活系统.bat` 启动时自动跑一次，也可 `python tools/fetch_wealth_market.py` 手动跑。
- 理财 UI 改样式只改 `css/wealth.css`（原独立页样式已删，没有第二份）。

---


## 5. server.js（本地服务）

- 静态托管 + finance/report API + **数据库 API**（见 §1.3）。
- **数据库在进程启动时打开**：`const DB = new LifeDb(path.join(__dirname,"db","life-system.db")); DB.open();`。两个模块：`db/schema.js`（结构）、`db/index.js`（`LifeDb`）。改结构只动 `db/schema.js`；改生命周期行为只动 `db/index.js`。
- 测试：`node tests/db.test.js`（33 断言，建表/外键/级联/复活/幂等/purge/迁移/14 集合往返）。
- **Obsidian 同步逻辑在 `server-sync.js`（纯函数模块，node 可单测）**：`updateMd / detailTable / escCell / fmtNum`；server.js 只做 API 胶水（路由、读文件、调 updateMd、写盘+备份）。改同步策略改 server-sync.js，跑 `node server-sync.test.js`（21 断言）。
- **同步策略（updateMd）**：
  1. 不改正文任何合计数字（日常零散支出不记录，自动填会误导）；
  2. 只在文末维护「生活系统同步」小节（收入明细 + 大额消费明细 + 小计）；
  3. 每次整段替换该小节；兼容旧标题「生活系统流水汇总」→ 自动升级为新标题；
  4. 写文件前自动备份原文件到 `.备份/{ym}月度收支.md.{时间戳}.bak`。
- **月度复盘报告**：`POST /api/report/{ym}` 只负责把前端已生成的 md 文本写盘（`{ym}月度复盘报告.md`），内容生成在 `report.js`（前端/单测共用）。
- `OBS_CATS` 来自 `require("./js/rules-config.js").RULES.OBS_CATS`，与前端同一来源。
- 端口占用自动递进：`PORT_BASE=8848` 起，被占用则 +1 重试（最多 +5）。
- 启动：`启动生活系统.bat`（可选先抓行情 + 自动开浏览器）。

---
