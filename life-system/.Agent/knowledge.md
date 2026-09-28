# Knowledge · 项目知识库

> 本文件是 AI agent 维护的项目知识库，回答「路由怎么走、每个模块是什么、数据长什么样、改哪里」。
> 与 [ARCHITECTURE.md](../ARCHITECTURE.md)（怎么分层）互补：本文记录可检索的**事实清单**。
> 维护约定：每次代码变更后，用 `skills/git-diff-knowledge-update` skill 根据 git diff 更新本文。

---

## 1. 路由总览

### 1.1 主壳页面（Vue 状态路由，非 URL 路由）
`js/app.js` 的 `data().page` 控制当前分区（单值字符串），`navGroups` 定义左侧固定侧边栏的分组导航：

| 分组 | page 值（图标·名称） | 渲染方式 |
|---|---|---|
| 今天 | `today` ◔ 今日 | 月评分条 + 习惯打卡行 + 热力图 + 趣事（默认页） |
| 成长 | `goals` ◇ 目标、`review` ↻ 复盘 | 本月/年度目标；周复盘、月总结、年度总览 |
| 财务 | `finance` ¥ 财务、`wealth` 📈 理财 | 记账 + Obsidian 同步；理财 `<iframe>` 懒加载 |
| 系统 | `shop` ◎ 积分商城、`mine` 🙂 我的 | 积分统计/商品/兑换（独立卡片页）；mine 打开设置弹层不切页 |

切换入口：`goPage(p)`；`mine` 走 `openSettings()`。理财页离开时 `_stopWdFit()` 断开 ResizeObserver 并清理轮询。窄屏（≤920px）侧边栏变抽屉：☰ 打开、点遮罩关闭。

### 1.2 wealth 子应用内部 tab（`wealth/js/app.js` 的 `tab` 状态）
| tab 值 | 名称 | 主要功能 |
|---|---|---|
| `dash` | 仪表盘 | 红利年线档位 / 纳指估值定投 / 六维绿灯 |
| `positions` | 仓位 | 长/交易仓配比、风控违规、板块分布、产业链暴露、持仓明细 |
| `score` | 评分 | 买入/卖出七维评分（下单前闸门） |
| `trades` | 台账 | 交易流水 + 按系统比例/错误分类统计 |
| `settings` | 设置 | 参数、手动行情（降级）、数据管理、当前生效规则 |

### 1.3 server.js API 路由
| 方法与路径 | 功能 | 关键校验 |
|---|---|---|
| `GET /api/health` | 健康检查 | — |
| `POST /api/finance/{YYYY-MM}` | 把当月流水同步到 Obsidian 月度收支.md | 月份格式 `/^\d{4}-\d{2}$/`；目录必须存在；文件必须存在；**路径穿越防护** |
| `GET /api/finance/{YYYY-MM}?dir=` | 查询目标文件是否存在与大小 | 同上 |
| `POST /api/report/{YYYY-MM}` | 把前端生成的月度复盘报告 md 写入 `月度记录/{YYYY-MM}月度复盘报告.md` | 月份格式；目录存在；content 非空且 ≤20000 字符；**路径穿越防护** |
| 静态 `/*` | 托管静态文件 | `/wealth/` 前缀映射到 `wealth/` 子目录（白名单）；路径穿越返回 403 |

---

## 2. 主壳模块职责与依赖链

加载顺序（index.html）：`logger.js → lib/vue.global.prod.js → rules-config.js → engine.js → store.js → points.js → report.js → app-templates.js → app-life.mixin.js → app-finance.mixin.js → app-shop.mixin.js → app.js`

```
logger.js（window.Logger）         分级日志，最先加载
   ↓
rules-config.js（window.RULES）    规则常量唯一来源（node 端 require 复用同一份）
   ↓
engine.js（window.Engine）         纯函数计算（不碰 DOM / localStorage）
   ↓
store.js（window.Store）           localStorage 读写 + 导入导出 schema 校验 + 迁移
   ↓
points.js（window.Points）         积分纯函数（余额/幂等加分/里程碑/月度结算/兑换/默认商品）
   ↓
report.js（window.Report）         月度复盘报告生成器（build(store, ym) → Markdown，可单测）
   ↓
app-templates.js（window.TPL）     按段定义模板，TPL.full
   ↓
app-life / app-finance / app-shop .mixin.js（Life/Finance/Shop Mixin）各分区 data/computed/methods；life 完成行为时调 shop 的 award* 发分
   ↓
app.js                             Vue 应用层（mixins 合并 + 纯逻辑，template=TPL.full）
```

### 2.1 logger.js — window.Logger
- 级别：`debug(10) < info(20) < warn(30) < error(40)`，默认 `info`。
- `Logger.setLevel('debug')` 切换并持久化到 `ls_logLevel`。
- 约定：所有模块直接用 `window.Logger`，不重复造日志。

### 2.2 rules-config.js — window.RULES（唯一数字来源）
- 硬约束：`MAX_HABITS: 3`、`MAX_GOALS: 3`、`MAX_YEAR_GOALS: 5`。
- 评分：`WEEK_DIMS`（健康/学习工作/情绪/社交/财务）、`WEIGHTS: {week:60, goal:20, habit:20}`。
- 积分：`POINTS`（checkin 1 / fullMonth 70 / streak{7:10,30:50,100:150} / goal 30 / weekReview 15 / monthScore{8:60,9:100} / monthSummary 30 / yearGoal 100）。
- 分类：`DEFAULT_GROUPS`、`OUT_CATS`（与 Obsidian 模板对齐）、`IN_CATS`、`OBS_CATS`。
- 存储键：`KEYS`（`ls_*` 前缀，含 pointLogs/shopItems/redemptions，见 §3）；`LEGACY_KEY: "lifeSystem_v1"`；`VERSION: "3.0.0"`。
- **铁律：改规则数字只改这里，不改 engine / app。**
- node 端（server.js / 测试）可 `require("./js/rules-config.js")` 复用同一份常量；server.js 的 `OBS_CATS` 取自 `RULES.OBS_CATS`，不再各自维护。

### 2.3 engine.js — window.Engine（纯函数，可单测）
| 分组 | 函数 |
|---|---|
| 日期/ISO周 | `today / ymd / monthKey / currentMonthKey / parseMonth / shiftMonth / daysInMonth / isValidDate / isoWeekKey / currentWeekKey / mondayOfWeek / shiftWeek` |
| 打卡状态 | `isDoneVal / isMissVal`（存储值：`true`/"done"=✓，`"miss"`=×，不存在=空） |
| 约束 | `activeHabitCount / canAddHabit / canAddGoal` |
| 评分 | `r1 / weekAvgScore / weekTotalScore / monthWeekAvg / goalScore / habitScore / monthScore`（月评分=周均60%+目标20%+习惯20%） |
| 统计 | `monthHabitRate / calcStreak / financeStats / budgetLeft` |
| 展示数据 | `monthHeatmap / recentWeekScores / yearHeatmap`（GitHub 贡献图风格） |

约定：所有函数第一个参数为 `store` 形状的对象（`{habits, habitLogs, ...}`），不依赖全局状态。

### 2.4 store.js — window.Store
- `load(key)`：解析失败回退默认值并 `Logger.warn`；`settings` 做结构合并（新字段给默认值）。
- `save(key, value)`：直接 `JSON.stringify` 写入。
- `uid()`：时间戳+随机串。
- `exportAll / importAll / downloadJSON`：`importAll` 先过 `validateDump` schema 校验（habits 数组元素需 id/name；对象型 key 拒绝数组；transactions 需 date/type/amount；yearGoals 元素需 id/text；pointLogs 元素需 source/points、shopItems 元素需 name/cost；新增键均**存在才校验**），不合格直接抛错不写入。
- `migrateFromV1()`：旧版 `lifeSystem_v1` 键名映射迁移。

### 2.5 points.js — window.Points（积分纯函数，可单测）
- `DEFAULT_ITEMS`（10 个默认商品，带 emoji/cat）、`totals(logs,today)` → {balance,earned,spent,todayEarned}。
- `hasRef / award`：按 source+ref 幂等加分；`earnCheckin`（每习惯每天）、`streakAwards`（连续 7/30/100，ref 带日期）。
- `settleMonth(store,ym)`：全勤奖 + 月评分 ≥8/9 档（幂等）；`redeem`：校验余额，写 spend 流水 + 兑换记录（记录含 `logId` 关联 spend）；`revokeByLogId`：撤销兑换、删 spend 与记录、退分（幂等）。
- `rebuild(store,today)`：**历史积分补算**（幂等），扫描 ①每习惯每个 done 日期的打卡 ②连续段恰达 7/30/100 的里程碑 ③各月 done 目标 ④有评分的周复盘 ⑤非空月总结（字段 highlights/shortcomings/nextPlan）⑥done 年度目标 ⑦所有早于本月的历史月份跑 settleMonth；本月不结算。返回 {logs,added,points}。

### 2.6 app.js / app-templates.js / app-shop.mixin.js — 应用层
- app.js：`mixins:[LifeMixin,FinanceMixin,ShopMixin]`，纯逻辑（分区/设置/备份/通用保存）；`template: window.TPL.full`。
- app-templates.js：head/today/goals/review/finance/wealth/shop/tail 八段，`TPL.full` 拼接。顶部 main-head 已**去除面包屑与鸡汤大标题**，仅保留右对齐全局搜索（`.main-head-slim`）；目标页进度横幅全完成时切 `.all-done` 绿色庆祝态（ring-on-dark 白环 + 🎉 + 对勾弹动）。
- app-shop.mixin.js：积分三键 data、pointTotals/shopGrid/feedList/searchResults computed、award* 加分包装、settleDue（结算上月）、**rebuildPoints(silent)（历史补算，商城页「↻ 补算历史积分」按钮）**、商品固定 10 个的 startEditItem/saveEditItem、doRedeem/revokeRedeem；mounted 顺序 ensureDefaultItems → settleDue → 若尚无任何 earn 流水则自动 `rebuildPoints(true)` 一次（首次升级补历史，之后只靠手动按钮，幂等不重发）。
- `data()` 用 `S.load(...)` 初始化；表单态在对应 mixin（`hf/gf/ygf/ff` life、`tf/budgetInput` finance、`sf` shop）。
- 关键方法：`toggleHabit/setHabitDay/toggleGoal/saveWeek/saveMonthSummary/toggleYearGoal`（life，完成时经 shop 发分）、`addTx/setBudget/syncToObsidian`（finance）、`goPage/_ensureWdFit/_stopWdFit`（基础壳）、`genMonthReport`（Report.build → POST /api/report，file:// 降级下载）。

---

## 3. 数据模型（localStorage，`ls_*` 前缀）

| key | 结构 |
|---|---|
| `ls_habits` | `[{id, name, group, active}]` |
| `ls_habitLogs` | `{ [habitId]: { "YYYY-MM-DD": true/"done"\|"miss" } }` |
| `ls_goals` | `{ [YYYY-MM]: [{id, text, status}] }`，status: `""/done/partial/undone` |
| `ls_yearGoals` | `[{id, text, done}]`（年度目标，最多 5 条，供月度 AI 复盘报告引用） |
| `ls_weekScores` | `{ [YYYY-Www]: { 维度: 0-10 } }`（星数×2 存储） |
| `ls_weekSummaries` | `{ [YYYY-Www]: {text, override, total} }` |
| `ls_monthSummaries` | `{ [YYYY-MM]: {highlights, shortcomings, nextPlan} }`（亮点/不足/计划；表单草稿 monthDraft 用 h/s/p） |
| `ls_funEvents` | `[{id, date, content, tags}]` |
| `ls_transactions` | `[{id, date, type: "in"\|"out", category, amount, note}]` |
| `ls_pointLogs` | `[{id,date,kind:"earn"\|"spend",source,points,ref,note}]`（积分流水，source+ref 幂等） |
| `ls_shopItems` | `[{id,emoji,name,cost,cat,desc}]`（商城商品，固定 10 个只改不增删，1 分≈¥1） |
| `ls_redemptions` | `[{id,logId,date,itemId,name,cost}]`（兑换记录，logId 关联 spend 流水，可撤销） |
| `ls_budgets` | `{ [YYYY-MM]: number }` |
| `ls_settings` | `{weekDims, outCats, inCats, weights, obsDir, ...}` |

**口径约定**：
- 打卡三态：`true`/"done"=✓ 完成，`"miss"`=× 主动未完成，键不存在=空（未打卡）；过期未打卡只展示为自动×，不写数据。
- 老数据收入分类写死为「收入」→ 统一归入「其他」（engine.financeStats 与 server.updateMd 口径一致）。
- 月评分权重从 `settings.weights` 读，默认 60/20/20。
- 积分只奖不罚、不扣分；所有加分 source+ref 幂等；月度结算只针对上一完整月、本月不结算；兑换 spend 的 ref 为 `itemId@today`。

---

## 4. wealth 子应用（理财仪表盘）

独立 Vue 应用，iframe 内自加载脚本，数据用 `wd_*` 前缀与主壳隔离。

加载顺序（wealth/index.html）：`lib/vue → js/rules-config.js → js/engine.js → js/store.js → data.js（行情，gitignore）→ js/data-loader.js → seed-data.js（持仓快照）→ js/app.js`

### 4.1 wealth/js/rules-config.js（WDRULES，唯一数字来源）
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

### 4.2 wealth/js/engine.js — window.WEngine
- 档位计算：`dividendTier`（年线偏离）、`nasdaqTier`（估值比+利率修正）。
- 仓位：`positionStats / violations / bySector / byChain`。
- 评分：`scoreTrade / scoreSell`（维度打分 → 等级 → 建议）。
- 行情：数据源 `data.js`（自动抓取）+ 手填降级，手填值优先。

### 4.3 其他
- `store.js`：`wd_*` 读写，`load/save/exportJSON/importJSON`。
- `data-loader.js`：解析 `data.js` 行情与 `wd-export.json` 持仓净值。
- `seed-data.js`：2026-08-21 持仓快照，可导入/重置。
- 行情抓取：`wealth/fetch_data.py`（python 脚本，落到 `data.js`，已 gitignore）。

---

## 5. server.js（本地服务）

- 静态托管 + finance/report API（见 §1.3）。
- **Obsidian 同步逻辑在 `server-sync.js`（纯函数模块，node 可单测）**：`updateMd / detailTable / escCell / fmtNum`；server.js 只做 API 胶水（路由、读文件、调 updateMd、写盘+备份）。改同步策略改 server-sync.js，跑 `node server-sync.test.js`（21 断言）。
- **同步策略（updateMd）**：
  1. 不改正文任何合计数字（日常零散支出不记录，自动填会误导）；
  2. 只在文末维护「生活系统同步」小节（收入明细 + 大额消费明细 + 小计）；
  3. 每次整段替换该小节；兼容旧标题「生活系统流水汇总」→ 自动升级为新标题；
  4. 写文件前自动备份原文件到 `.备份/{ym}月度收支.md.{时间戳}.bak`。
- **月度复盘报告**：`POST /api/report/{ym}` 只负责把前端已生成的 md 文本写盘（`{ym}月度复盘报告.md`），内容生成在 `report.js`（前端/单测共用）。
- `OBS_CATS` 来自 `require("./js/rules-config.js").RULES.OBS_CATS`，与前端同一来源。
- 端口占用自动递进：`PORT_BASE=8848` 起，被占用则 +1 重试（最多 +5）。
- 启动：`run.bat`（可选先抓行情 + 自动开浏览器）。

---

## 6. 关键约定与坑位

| 约定 | 说明 |
|---|---|
| 规则数字唯一来源 | 主壳 `RULES` / wealth `WDRULES`，改规则不动 engine/app |
| 计算只在 engine | app.js 不写计算逻辑，只编排；report.js 也只调 engine 汇总 |
| 存储只在 store | 键统一走 `R.KEYS`，不散落字面量 |
| 老数据兼容 | 「收入」分类、旧同步小节、v1 迁移、yearGoals 缺省导入都有兼容路径，改动必须考虑 |
| iframe 边界 | 主壳不加载 wealth 引擎；`file://` 下跨域读不到 iframe 高度，保持默认 900px |
| 本地优先 | 全部数据 localStorage；写盘仅 Obsidian 同步/月度报告（有备份或用户主动触发） |

---

## 7. 变更日志
- [2026-09-27] HEAD~3 → 函数 uid(life-system/js/points.js)；函数 ok(life-system/points.test.js)；函数 fullStore(life-system/points.test.js)；函数 scoreStore(life-system/points.test.js)；方法 pageMeta(life-system/js/app.js)；方法 goPage(life-system/js/app.js)；方法 if(life-system/js/app.js)；方法 habitStreak(life-system/js/app.js)；常量 toDone(life-system/js/app-life.mixin.js)；常量 toDone(life-system/js/app-life.mixin.js)；常量 E(life-system/js/app-shop.mixin.js)；常量 q(life-system/js/app-shop.mixin.js)；… → 文档体系 / 文档体系 / 文档体系 / §2 加载顺序 / §1.1 主壳页面 + §2.5 app 层 / §2.2 RULES / §2.4 Store + §3 数据模型

- [2026-09-27] HEAD~3 → 函数 ok(life-system/report.test.js)；函数 has(life-system/report.test.js)；函数 makeStore(life-system/report.test.js)；函数 reportFile(life-system/server.js)；方法 genMonthReport(life-system/js/app.js)；方法 if(life-system/js/app.js)；方法 downloadMd(life-system/js/app.js)；常量 done(life-system/js/app-life.mixin.js)；常量 text(life-system/js/app-life.mixin.js)；常量 store(life-system/js/app.js)；常量 md(life-system/js/app.js)；常量 filename(life-system/js/app.js)；… → 文档体系 / 文档体系 / 文档体系 / §2 加载顺序 / §1.1 主壳页面 + §2.5 app 层 / §2.2 RULES / §2.4 Store + §3 数据模型 / §1.3 API + §5 server

- [2026-09-27] HEAD~4 → 函数 ok(life-system/consistency.test.js)；函数 validateDump(life-system/js/store.js)；函数 escCell(life-system/server-sync.js)；函数 fmtNum(life-system/server-sync.js)；函数 detailTable(life-system/server-sync.js)；函数 updateMd(life-system/server-sync.js)；函数 ok(life-system/server-sync.test.js)；函数 ok(life-system/store.test.js)；函数 throws(life-system/store.test.js)；函数 extractKeys(life-system/verify-split.mjs)；方法 _ensureWdFit(life-system/js/app.js)；方法 _stopWdFit(life-system/js/app.js)；… → 文档体系 / 文档体系 / §2 加载顺序 / §1.1 主壳页面 + §2.5 app 层 / §2.3 Engine 函数清单 / §2.2 RULES / §2.4 Store + §3 数据模型 / §1.3 API + §5 server

- [2026-09-28] 48f66d8 + f0707c7 → points.js 新增 `rebuild` 历史积分补算（首次进入自动跑一次 + 商城「↻ 补算历史积分」按钮，全幂等）；ShopMixin 新增 rebuildPoints、商品编辑/兑换撤销；目标页进度横幅全完成切 `.all-done` 绿色庆祝态、对勾弹动、完成项淡绿；全局去除面包屑与鸡汤大标题（`.main-head-slim` 仅留搜索）；卡片图标放大改彩色渐变；points 单测 26→42 → §2.5 / §2.6 / §3
