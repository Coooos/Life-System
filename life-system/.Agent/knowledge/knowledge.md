# Knowledge · 项目知识库

> 本文件是 AI agent 维护的项目知识库，回答「路由怎么走、每个模块是什么、数据长什么样、改哪里」。
> 与 [ARCHITECTURE.md](../../docs/ARCHITECTURE.md)（怎么分层）互补：本文记录可检索的**事实清单**。
> 维护约定：每次代码变更后，用 `.Agent/skills/git-diff-knowledge-update` skill 根据 git diff 更新本文。

---

## 1. 路由总览

### 1.1 主壳页面（Vue 状态路由，非 URL 路由）
`js/app.js` 的 `data().page` 控制当前分区（单值字符串），`navGroups` 定义左侧固定侧边栏的分组导航：

| 分组 | page 值（图标·名称） | 渲染方式 |
|---|---|---|
| 行动中心 | `action-center` ⚡ 行动中心 | 行动优先（默认页）：今日待办 + 今日习惯打卡 + 目标/复盘/倒数日折叠摘要；「开始下一步」切任务+习惯执行框架 |
| 复盘 | `dashboard` 📊 复盘 | 数据显示的复盘：**月度仪表盘**（月评分 / 目标完成率 / 习惯打卡率 / 连续 / 积分聚合，可切月回看历史；**月评分优先取月总结手动评分 `monthSummaries[ym].score`，无则回退自动加权**）+ 周评分趋势 + 年度打卡总览 + 积分流水 + 财务摘要 + 生成月度复盘报告 |
| 财务 | `finance` 💰 收支、`wealth` 📈 理财 | 记账 + Obsidian 同步；理财为**内联组件** `<wealth-panel />`（首次进入才创建，离开即卸载） |
| 奖励 | `shop` 🎁 奖励、`mine` ⚙️ 设置 | 积分统计/商品/兑换（独立卡片页）；mine 打开设置弹层不切页 |

切换入口：`goPage(p)`；`mine` 走 `openSettings()`。理财面板是普通子组件，**没有 iframe、没有测高与轮询**。窄屏（≤920px）侧边栏变抽屉：☰ 打开、点遮罩关闭。

### 1.2 理财面板内部 tab（`js/ui/wealth-panel.js` 组件的 `tab` 状态）
| tab 值 | 名称 | 主要功能 |
|---|---|---|
| `dash` | 仪表盘 | 总仓位/长交配比/目标仓位、红利年线档位、纳指估值定投、创业板 PE 定投、六维绿灯 |
| `records` | 评分台账 | 三标的买入判断 + 交易台账（记一笔/删除）+ 统计 |
| `settings` | 设置 | 参数、可用资金/目标总仓位/定投计划、手动行情降级、数据导入导出、当前生效规则 |

> 2026-11-12 更正：旧文档写的 `positions` / `score` / `trades` 三个 tab 早已合并 —— 源码里只有上面三个。

### 1.3 server.js API 路由
| 方法与路径 | 功能 | 关键校验 |
|---|---|---|
| `GET /api/health` | 健康检查 | — |
| **`GET /api/db/all`** | 一次取回全部 14 个集合（前端 boot 用） | — |
| **`POST /api/db/{集合名}`** | 整表替换（upsert + 未出现旧行软删 + 级联） | 集合名必须在 `DB_KEYS` 内，否则 404 |
| **`GET /api/db/{集合名}`** | 读单个集合 | 同上 |
| **`POST /api/db/import`** | 把 localStorage 旧数据灌进库 | `onlyIfEmpty`（默认 true）只填空集合，绝不覆盖 |
| **`GET /api/db/stats`** | 各集合存活 / 软删条数 | — |
| **`POST /api/db/purge`** | 物理清除软删记录 | `body.days` 默认 30 |
| `POST /api/finance/{YYYY-MM}` | 把当月流水同步到 Obsidian 月度收支.md | 月份格式 `/^\d{4}-\d{2}$/`；目录必须存在；文件必须存在；**路径穿越防护** |
| `GET /api/finance/{YYYY-MM}?dir=` | 查询目标文件是否存在与大小 | 同上 |
| `POST /api/report/{YYYY-MM}` | 把前端生成的月度复盘报告 md 写入 `月度记录/{YYYY-MM}月度复盘报告.md` | 月份格式；目录存在；content 非空且 ≤20000 字符；**路径穿越防护** |
| 静态 `/*` | 托管静态文件（整个项目根，只有一套前端） | 路径穿越返回 403；**不再有 `/wealth/` 白名单前缀**（那个子应用已经并掉了） |

### 1.4 目录结构（2026-09-28 整理后）
```
life-system/
├── index.html              唯一入口（主壳）
├── css/style.css           v4 设计系统（Apple Watch 取向）
├── js/                     core（modules/logger/rules-config/wealth-rules-config）
│                           domain（engine/lunar/tasks/points/anniversary/report/dashboard/wealth-engine）
│                           data（store/wealth-store/wealth-loader/wealth-market/wealth-seed）
│                           ui（app-templates + 5 个 mixin + wealth-panel + app）
├── db/
│   ├── schema.js           表结构 + 集合映射 + 级联关系（唯一结构来源）
│   ├── index.js            LifeDb：upsert / 软删 / 级联 / 复活 / purge / importDump
│   └── life-system.db      运行时生成，已 gitignore
├── server.js               静态服务 + Obsidian 同步 API + 数据库 API
├── server-sync.js          Obsidian 同步纯函数（可单测）
├── 启动生活系统.bat                 一键启动
├── tools/                  备份/恢复/诊断 + fetch_wealth_market.py（抓理财行情）
├── archive/                仅 app.js.bak（拆分前单体基线；网页版 v1 已于 2026-11-12 删除）
└── tests/                  run-all.js（16 套件）+ 15 个 *.test.js + verify-split.mjs + 2 个浏览器入口
```
**注意**：`tests/verify-split.mjs` 第 13 行直接 `readFileSync` 读 `archive/app.js.bak` 当基线——**移走或删掉这个文件，该套件立刻 ENOENT 崩溃**（2026-11-13 实测确认）。要清理 archive，先把基线搬进 `tests/fixtures/` 再改那一行。

---

## 2. 主壳模块职责与依赖链

加载顺序（index.html）：`core/modules.js → core/logger.js → lib/vue.global.prod.js → core/rules-config.js → domain/engine.js → domain/lunar.js → data/store.js → domain/tasks.js → domain/points.js → domain/anniversary.js → domain/report.js → domain/dashboard.js → (理财数据层) js/core/wealth-rules-config.js → js/domain/wealth-engine.js → js/data/wealth-store.js → js/data/wealth-market.js → js/data/wealth-loader.js → js/data/wealth-seed.js → ui/app-templates.js → ui/app-life.mixin.js → ui/app-finance.mixin.js → ui/app-shop.mixin.js → ui/app-anniversary.mixin.js → ui/app-dashboard.mixin.js → ui/wealth-panel.js → ui/app.js`

```
logger.js（window.Logger）         分级日志，最先加载
   ↓
rules-config.js（window.RULES）    规则常量唯一来源（node 端 require 复用同一份）
   ↓
engine.js（window.Engine）         纯函数计算（不碰 DOM / localStorage）
   ↓
lunar.js（window.Lunar）           农历转公历（1900-2100，零依赖历表，含闰月）
   ↓
store.js（window.Store）           localStorage 读写 + 导入导出 schema 校验 + 迁移
   ↓
points.js（window.Points）         积分纯函数（余额/幂等加分/里程碑/月度结算/兑换/默认商品）
   ↓
anniversary.js（window.Anni）      生日/纪念日纯函数（下次发生/倒计时/近 N 天/满岁周年/校验，依赖 Lunar）
   ↓
report.js（window.Report）         月度复盘报告生成器（build(store, ym) → Markdown，可单测）
   ↓
dashboard.js（window.Dash）    月度仪表盘聚合纯函数（月评分/目标率/习惯率/连续/积分趋势，依赖 E/R，不碰 DOM）
   ↓
core/domain/data 里的 wealth-*  规则 WDRULES → 引擎 WDEngine → 存储 WDStore → 行情 → 数据装载 → 持仓快照，与主壳数据互不相干
   ↓
app-templates.js（window.TPL）     按段定义模板，TPL.full；理财面板模板在 TPL.wealthPanel
   ↓
app-life / app-finance / app-shop / app-anniversary / app-dashboard .mixin.js（Life/Finance/Shop/Anni/Dash Mixin）各分区 data/computed/methods；life 完成行为时调 shop 的 award* 发分
   ↓
wealth-panel.js（window.WealthPanel）理财子组件（自己的 data/computed/methods，模板 TPL.wealthPanel）
   ↓
app.js                             Vue 应用层（mixins 合并 + components:{WealthPanel} + 纯逻辑，template=TPL.full）
```

### 2.1 logger.js — window.Logger
- 级别：`debug(10) < info(20) < warn(30) < error(40)`，默认 `info`。
- `Logger.setLevel('debug')` 切换并持久化到 `ls_logLevel`。
- 约定：所有模块直接用 `window.Logger`，不重复造日志。

### 2.2 rules-config.js — window.RULES（唯一数字来源）
- 硬约束：`MAX_HABITS: 5`（每月最多**启用**习惯数，停用与归档都不占名额）、`MAX_GOALS: 3`、`MAX_YEAR_GOALS: 5`、`MAX_SHOP_ITEMS: 15`。
  **改上限时测试不要写死数字**：`tests/engine.test.js` 的名额断言一律从 `R.MAX_HABITS` 动态构造满额数组（3→5 时踩过一次）。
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
| 约束 | `activeHabitCount / canAddHabit / canAddGoal`（占名额 = `active && !archived`） |
| 习惯三态 | `habitBuckets / statHabits / setHabitArchived / habitDoneDays` |
| 评分 | `r1 / weekAvgScore / weekTotalScore / monthWeekAvg / goalScore / habitScore / monthScore`（月评分=周均60%+目标20%+习惯20%） |
| 统计 | `monthHabitRate / calcStreak / financeStats / budgetLeft / sortCatEntries` |
| 展示数据 | `monthHeatmap / recentWeekScores / yearHeatmap`（GitHub 贡献图风格） |

约定：所有函数第一个参数为 `store` 形状的对象（`{habits, habitLogs, ...}`），不依赖全局状态。
例外：`setHabitArchived(storeOrList, id, archived)` 第一个参数既接受 store 也接受习惯数组（传错形状会静默返回空数组，所以做了兼容）。

**习惯三态口径（重要，改统计类函数前必读）**：

| 状态 | 字段 | 今日列表 | 占名额 | 参与统计 | 可见位置 |
|---|---|---|---|---|---|
| 启用 | `active:true` | ✅ | ✅ | ✅ | 主列表 |
| 停用 | `active:false, archived:false` | ❌ | ❌ | **✅** | 「已停用」区 |
| 归档 | `archived:true`（归档时顺手 `active=false`） | ❌ | ❌ | ❌ | 「已归档」折叠区 |

- `habitScore / calcStreak / monthHeatmap / yearHeatmap` **必须用 `statHabits(store)`（非归档）过滤，不要用 `.filter(h => h.active)`**——
  否则本月停用一个习惯，上个月的热力图与习惯分就会整片空白（数据还在，只是被过滤掉了）。
- `habitDoneDays(store, habitId)`：某习惯跨所有月份的累计完成天数，停用区 / 归档区显示「历史完成 N 天」用，让人敢归档。

### 2.4 store.js — window.Store（**SQLite 为主，localStorage 为镜像/降级**）
两种模式：`db`（经本地服务读写 `db/life-system.db`）/ `local`（`file://` 或服务不可用）。

- **`boot()`**（新增，必须先于 Vue 挂载）：把 localStorage 灌进内存镜像 → 若在 `http:` 下则 `GET /api/db/all` 覆盖镜像并置 `mode='db'` → 首次在线时把 localStorage 历史数据 `POST /api/db/import`（`onlyIfEmpty`，只填空集合）→ 安装 flush 钩子。`js/app.js` 的挂载包在 `Store.boot().then(...)` 里。
- **`load(key)`**：同步读内存镜像（**签名不变，业务层零改动**）；`settings` 走 `mergeSettings()` 补默认值。
- **`save(key, value)`**：写镜像 + 写 localStorage 镜像 + 标记脏；db 模式下 400ms debounce 后 `POST /api/db/{key}`。
- **flush 时机**：debounce 400ms、`beforeunload`、`visibilitychange→hidden`、10s 定时兜底；`Store.flushAll()` 可强制全量写回。
- `uid()`：时间戳+随机串。
- **降级**：`file://`、fetch 失败、服务未起 → `mode='local'`，行为与 v3 之前一致。
- `exportAll / importAll / downloadJSON`：`importAll` 先过 `validateDump` schema 校验（habits 数组元素需 id/name；对象型 key 拒绝数组；transactions 需 date/type/amount；yearGoals 元素需 id/text；pointLogs 元素需 source/points、shopItems 元素需 name/cost；新增键均**存在才校验**），不合格直接抛错不写入。
- `migrateFromV1()`：旧版 `lifeSystem_v1` 键名映射迁移。

### 2.5 points.js — window.Points（积分纯函数，可单测）
- `DEFAULT_ITEMS`（**10 个**默认商品，带 emoji/cat，按 cost 升序：10/20/40/40/50/100/120/300/300/500）、`totals(logs,today)` → {balance,earned,spent,todayEarned}。
- **`RETIRED_ITEMS`**：已下架的默认商品快照（含下架前的完整定义）。**下架不能只从 `DEFAULT_ITEMS` 删**——老用户商城里已补齐的那几件会变成「自定义商品」赖着不走，必须同时登记到这里。
- **`mergeDefaultItems(items, retired)`**（纯函数）：四件事——① 已下架且**用户没改过**（name/cost/emoji/cat/desc 与快照逐字段一致）的商品移除，改过的当自定义商品保留；② 已有默认商品补齐缺失字段（emoji/cat，不覆盖用户编辑）；③ 追加「默认清单里有、列表里没有、且**不在 retired 里**、且**未达上限**」的新商品；④ 超上限的默认项记进 `skipped`。返回 `{items, added, removed, skipped}`，不改动入参。
  `retired` 是「用户主动删掉的默认商品 id」账本（存 `settings.shopRetired`）。**第二参数可选**：不传时行为与旧版一致（老调用方不受影响）。
  **上架 / 下架只改 `DEFAULT_ITEMS` / `RETIRED_ITEMS` 两个常量即可**，老用户刷新自动同步（`ensureDefaultItems` 调它，且只在结果真变化时才落库）。
- **商品增删纯函数**（上限来自 `RULES.MAX_SHOP_ITEMS = 15`）：
  - `maxShopItems()` / `canAddShopItem(items)`
  - `addShopItem(items, draft)` → `{ok, items, item, msg}`：校验名称非空、积分 > 0、未超上限；自动生成 `my-` 前缀 id
  - `removeShopItem(items, id, retired)` → `{items, retired, item}`：**删默认商品时自动把 id 记进 retired**，否则下次 `mergeDefaultItems` 就把它补回来了
  - 删除商品不影响兑换历史：`redemptions` 存了 `name` / `cost` 快照，外键置空只影响 `itemId`
- `hasRef / award`：按 source+ref 幂等加分；`earnCheckin`（每习惯每天）、`streakAwards`（连续 7/30/100，ref 带日期）。
- `settleMonth(store,ym)`：全勤奖 + 月评分 ≥8/9 档（幂等）；`redeem`：校验余额，写 spend 流水 + 兑换记录（记录含 `logId` 关联 spend）；`revokeByLogId`：撤销兑换、删 spend 与记录、退分（幂等）。
- `rebuild(store,today)`：**历史积分补算**（幂等），扫描 ①每习惯每个 done 日期的打卡 ②连续段恰达 7/30/100 的里程碑 ③各月 done 目标 ④有评分的周复盘 ⑤非空月总结（字段 highlights/shortcomings/nextPlan）⑥done 年度目标 ⑦所有早于本月的历史月份跑 settleMonth；本月不结算。返回 {logs,added,points}。

### 2.6 app.js / app-templates.js / app-shop.mixin.js — 应用层
- app.js：`mixins:[LifeMixin,FinanceMixin,ShopMixin,AnniMixin,DashMixin]`，纯逻辑（分区/设置/备份/通用保存）；`template: window.TPL.full`。`reloadAll()` 含 `anniversaries`（导入备份后刷新）。`navGroups` 四组：行动中心(`action-center`) → 复盘(`dashboard`) → 财务(`finance`/`wealth`) → 奖励(`shop`/`mine`)。`genMonthReport(ym)` 支持可选月份参数（复盘页传 `dashYM`，复盘填写页缺省用 `mYM`）。**全局时间锚点 `anchorDate`（默认 `E.today()`，T.head 顶部时间条可编辑任意日期）**：computed `anchorYM/anchorWKey`，methods `setAnchorDate/shiftAnchorMonth/shiftAnchorWeek/shiftAnchorDays/goTodayAnchor/syncFromAnchor`（一次性对齐 `cYM/gYM/wKey/mYM/dashYM/fYM/selDate` 并重载周/月/财务草稿 `loadWeekDraft/loadMonthDraft/loadFinanceTotalInput`）；对应时间纯函数 `E.weekKeyOf/shiftMonthDate/shiftDateDays`。
- app-templates.js：head/actionCenter/tasks/today/countdown/goals/**dashboard**/review/finance/wealth/shop/tail 十一段，`TPL.full` 拼接。**action-center 为纯行动页**（2026-11-02 起：顶部两列 `.action-topbar`——左列快速捕捉+时间锚点、右列倒数日大卡片 `.countdown-panel`（与两行等高）→ hero → 「今日行动」混合卡（任务/习惯同列表、`.type-badge` 徽标区分、可添加任务/习惯）→ 本月目标卡 `.month-goal-card`（徽章+进度条+去目标页，空态占位）；「开始下一步」next 态与目标/复盘/倒数日折叠区已移除）；**dashboard 是独立「复盘」页**（月度仪表盘 + 本月目标明细 + 周/月复盘摘要卡 + 周评分趋势 + 年度打卡总览 + 积分流水 + 财务摘要 + 生成月度复盘报告）。**顶部 `main-head` 横条已整条移除**（含全局搜索框）、`pageMeta` 鸡汤文案已删、`search/searchResults/blurSearch` 已清；`tests/template.test.js` 有「不回归」断言守护（行动中心现守护：action-center/今日行动/type-habit/countdown）。目标页进度横幅全完成时切 `.all-done` **蓝色**庆祝态（目标页统一蓝色单色系，ring-on-dark 白环 + 🎉 + 对勾弹动）。
- app-templates.js 今日页习惯卡结构：主列表（activeHabits）→ 添加表单 → **「已停用 (n)」区**（启用 / 归档 / 删除）→ **「已归档 (n)」折叠区**（`archiveOpen`，恢复 / 恢复并启用 / 彻底删除）；热力图在最底部。习惯行的归档与删除按钮 `opacity:0`，hover 习惯行才显影。
- app-shop.mixin.js：积分三键 data、pointTotals/shopGrid/feedList computed、award* 加分包装、settleDue（结算上月）、**rebuildPoints(silent)（历史补算，商城页「↻ 补算历史积分」按钮）**、startEditItem/saveEditItem、doRedeem/revokeRedeem；`ensureDefaultItems` 走 `P.mergeDefaultItems(items, this.shopRetired)`；mounted 顺序 ensureDefaultItems → settleDue → 若尚无任何 earn 流水则自动 `rebuildPoints(true)` 一次（首次升级补历史，之后只靠手动按钮，幂等不重发）。
- 商城增删：`shopRetired` 是 **computed get/set**（直接读写 `settings.shopRetired` 并落库），不另存一份 data，避免两份状态不同步；`openAddItem/addShopItem/removeShopItem/restoreDefaultItems`，新增态用 `editingId === "__new__"` 复用编辑表单（`isAddingItem` 判定）。
- app.js：`data()` 用 `S.load(...)`；新增 `dbMode/dbStats` 与 `loadDbStats/purgeDb`（设置弹窗「数据库（对象生命周期）」区块）。
- `data()` 用 `S.load(...)` 初始化；表单态在对应 mixin（`hf/gf/ygf/ff` life、`tf/budgetInput` finance、`sf` shop）。
- 关键方法：`toggleHabit/setHabitDay/toggleGoal/saveWeek/saveMonthSummary/toggleYearGoal`（life，完成时经 shop 发分）、`addTx/setBudget/syncToObsidian`（finance）、`goPage/_ensureWdFit/_stopWdFit`（基础壳）、`genMonthReport`（Report.build → POST /api/report，file:// 降级下载）。

### 2.7 lunar.js / anniversary.js / app-anniversary.mixin.js — 生日与纪念日提醒
- **lunar.js（window.Lunar，零依赖，1900-2100）**：内置 201 项 `lunarInfo` 位编码历表（与 npm solarlunar / jjonline 同源）。`leapMonth(y)`（0=无闰）、`leapDays(y)`、`monthDays(y,m)`、`lYearDays(y)`、`lunar2solar(y,m,d,isLeap)→{y,m,d}|null`、`chinaMonth(m,isLeap)`（如「闰六月」「腊月」）、`chinaDay(d)`（如「十五」「廿九」）。**闰月排在正常月之后，求闰月日期偏移要补「正常月天数」而非闰月天数**；该年无此闰月 / 小月无三十时返回 `null`。
- **anniversary.js（window.Anni，纯函数）**：记录类型 `TYPE_META`：birthday🎂 / anniversary💞（每年循环）/ once📌（一次性）。核心：
  - `occurrenceInYear(a,year)`：事件在某公历年的发生日。公历 2/29 平年回落 2/28；农历用 `Lunar.lunar2solar`，**有闰月年且记录标 leap 才过闰月，无闰月年民间惯例回退正常月，腊月三十遇小月回退廿九**；返回带 `ly`（年序：公历=公历年，农历=农历年）。
  - `nextOccurrence(a,today)`：今年已过滚明年；once 已过返回 `{passed:true}`。生日附 `age=ly-出生年`（满岁），纪念日附 `ordinal=ly-起始年`（满 N 周年）。
  - `upcoming(list,today,lead=5)`（落在 0..lead 天，按天升序）、`sortedAll`（passed 的 once 沉底）、`nextOne`、`decorate`（附 occDate/days/isToday/dateLabel）、`dateLabel`（农历「八月十五」/公历「10月4日」）。
  - 录入：`validate(input,today)` / `makeItem`（空名、4/31、once 缺年、闰月缺年或该年无此闰月等拒绝；公历 2/29 放行）、`withoutItem`。
- **app-anniversary.mixin.js（window.AnniMixin）**：data `anniversaries(S.load)`、`notifMap`、`notifPerm`、表单态 `af/editingAnniId/anniFormOpen/anniManageOpen`；computed `anniUpcoming/anniAll/anniNext`、农历/公历月日下拉 `afMonthOptions/afDayOptions/afDayMax`、`afLeapPossible`（仅「农历+填年+该年确有此闰月」可勾闰月）。方法：增删改 `openAddAnni/startEditAnni/submitAnni/removeAnni/clampAfDay`、展示 `anniWhenText/anniExtraText`、通知 `enableNotif/checkAnniNotify/notifTitle`。
  - **提醒窗口 `RULES.REMIND.leadDays = 5`（提前 5 天 + 当天）**。纯本地无服务器，只有打开页面时检查；`mounted` 在已授权时检查一次。
  - **浏览器桌面通知**：`enableNotif` 必须在按钮点击手势内调 `Notification.requestPermission()`（兼容回调/Promise）；去重记录存**独立 localStorage 键 `ls_anniNotified`（不进 KEYS、不进 SQLite、不进备份）**，key=`id@发生日期`，每事件每次发生只弹一次。
- 今日页 `T.today` **最顶部**（月评分 hero 之前）插入 `.anni-card`：近期区（当天 `.today` 玫瑰高亮 + 「就是今天」，否则蓝色「还有 N 天」胶囊）、无近期时提示最近一个、添加表单（名称/类型/公历农历分段/年可选/月日下拉/闰月勾选/备注）、「全部日子」折叠列表（编辑✎/删除✕）。CSS 类前缀 `.anni-*` + 公历农历分段 `.seg`。

### 2.8 dashboard.js / app-dashboard.mixin.js — 月度仪表盘
- **dashboard.js（window.Dash，纯函数，依赖 window.Engine / window.RULES，不碰 DOM）**：
  - `monthPoints(logs, ym)` → `{earned, spent, net, earnN, spendN}`（按 `date.slice(0,7)===ym` 聚合，spend=兑换）；`balance(logs)`（全时 earned−spent）。
  - `pointsByMonth(logs, endYM, n)` → 升序 `[{ym, earned, spent, net, earnN, spendN}]`，末月=endYM（用 `E.shiftMonth`，空月补 0）。
  - `habitDaily(store, ym, today)` → 每日 `[{day, date, done, total, pct, isToday, isFuture}]`（包 `E.monthHeatmap`，isFuture=date>today）。
  - `month(store, ym, today)` → `{ym, days, elapsed, isCurrent, isFuture, goals, habits, streak, points, pointsTrend, score}`：
    - `elapsed`：历史月=整月天数、当前月=今天号、未来月=0（**槽位只累计非未来天**）。
    - `goals:{total,done,partial,pending,rate(done/total 或 null),score(0-10),rows}`，rows **未完成在前、完成沉底**。
    - `habits:{count(statHabits 非归档，含停用),activeCount(active 且非归档),rate(doneSlots/totalSlots 或 null),score(rate*10),doneSlots,totalSlots,checkinDays,fullDays,bestStreak,daily}`；`checkinDays`=当天 done>0、`fullDays`=当天 done===非归档习惯总数、`bestStreak`=本月最长「有打卡」连续。
    - `streak:{current}` 用 `E.calcStreak`（**全局，不随查看月变**）；`points={balance,...monthPoints}`；`pointsTrend`=近 6 月。
    - `score:{total(权威 E.monthScore), week(E.monthWeekAvg 或 null), goal(E.goalScore), habit(自算 rate*10，与打卡率卡自洽), weights(settings.weights||RULES.WEIGHTS)}`。
  - `isEmpty(m)`：`activeCount===0 && goals.total===0 && score.total===0`。
  - **目标完成率与习惯打卡率刻意分开两个率，不合成单一综合率**；无目标/无习惯时率为 `null`（UI 显「—」），不是 0。
- **app-dashboard.mixin.js（window.DashMixin）**：data `dashYM:E.currentMonthKey()`（**2026-11-01 起改走全局时间锚点**：`shiftDash(d)` 调 `shiftAnchorMonth(d)`，`syncFromAnchor()` 同步 `dashYM=anchorYM`，与今日 cYM/目标 gYM/复盘 mYM 完全联动）；computed `dash`（组装 store 子集调 `D.month`）、`dashEmpty`、`ptMax`（近 6 月 earned 最大值，至少 1）；methods `shiftDash(d)`、`dashH(d)`（未来 0、有打卡保底 6%、全勤 100）、`ptH(v)`、`pctText(r)`（null→「—」否则四舍五入 %）、`scoreText(v)`（null→「—」否则一位小数）、`goalBadge(g)`（done→已完成绿、partial→进行中蓝、余→未开始灰）。
- **模板 `T.dashboard`（page==='dashboard'，2026-11-01 起为「复盘」页）**：`.card.dash-card` → card-title（📊 + `.month-switch`）→ 空态 `.empty-state` → `.dash-kpi` 四卡（`.dk-score` 深蓝渐变主卡=月评分+周/目标/习惯胶囊；后三白卡=🎯目标完成率蓝条 / ✅习惯打卡率绿条 / ⭐当月积分+余额）→ 坚持情况（当前连续 hero + 本月最长/打卡天数 x/elapsed/全勤）与月评分构成（3 条 `.bar-row` + 权重）→ 整宽本月每日打卡柱（`.dash-bars`，full 深蓝/part 蓝/未打灰/未来浅灰，今天玫瑰描边）→ 本月目标明细（进行中在前，跳目标页）+ 近 6 月积分柱（当月高亮）。**下方扩展 `.dash-extra` 复盘区块**：📈 近 8 周评分趋势（`.trend`，复用 review 迁入）→ 📅 年度打卡总览（`.yheat` 年热力图 + 年份 pills，自 review 迁入，可展开/收起）→ 🪙 积分流水（`feedList.slice(0,8)` + 查看全部）→ 💰 财务摘要（`.fs-grid` 收入/支出/结余/预算剩余，`finStats`/`budgetLeft`）→ 生成月度复盘报告（`genMonthReport(dashYM)`）。CSS 类前缀 `.dash-* / .dk-* / .dbar-* / .dgoal-* / .dpt-* / .fs-*`（全页唯一重色是 `.dk-score` 深蓝渐变，其余白卡，符合「不要特别蓝」）。
- **专注时长本期不做**：项目尚无番茄/专注模块，页面不留占位灰卡；未来做番茄钟时再加卡片。

---

## 3. 数据模型（**SQLite 为准**，localStorage 为镜像 / 降级）

**权威存储**：`db/life-system.db`（Node 22 内置 `node:sqlite`，无 npm 依赖）。结构定义在 `db/schema.js`（`TABLES` / `COLLECTIONS` / `CASCADES`），操作在 `db/index.js`（`LifeDb`）。
**镜像**：`ls_*` 前缀的 localStorage 仍双写，用于 `file://` 降级、导出备份与首次入库迁移。

### 3.1 表与集合映射（`db/schema.js` 的 `COLLECTIONS`）
| 集合 key | 表 | kind | 说明 |
|---|---|---|---|
| `habits` | `habits` | rows | `group` → 列名 `group_name` |
| `habitLogs` | `habit_logs` | nested | `{habit_id: {ymd: value}}`，唯一 `(habit_id, ymd)` |
| `goals` | `goals` | mapList | `{ym: [{id,text,prio,note,status,rating,progress_current,progress_target,dueDate,sort_order}]}`；**`progress_current/target` 建表默认 0/1 是假进度**，判定见 §6 |
| `yearGoals` | `year_goals` | rows | `yr` 可空 |
| `weekScores` | `week_scores` | nested | `{week_key: {dim: value}}`，唯一 `(week_key, dim)` |
| `weekSummaries` | `week_summaries` | mapObj | 唯一 `week_key` |
| `monthSummaries` | `month_summaries` | mapObj | 唯一 `ym` |
| `funEvents` | `fun_events` | rows | — |
| `transactions` | `transactions` | rows | `type` CHECK in/out |
| `budgets` | `budgets` | mapScalar | 唯一 `ym` |
| `pointLogs` | `point_logs` | rows | **冲突目标 `(source, ref)`**（幂等键） |
| `shopItems` | `shop_items` | rows | — |
| `redemptions` | `redemptions` | rows | `itemId→item_id`、`logId→point_log_id` |
| `anniversaries` | `anniversaries` | rows | nums `year/month/day`、bools `lunar/leap`；**`year` 可空（NULL 保留，不转 0）** |
| `settings` | `settings` | kv | 键值表，**无生命周期列**，读写/purge 需单独分支 |

### 3.2 对象关系（外键真实生效）
```
habits      1 ──→ N  habit_logs      ON DELETE CASCADE
shop_items  1 ──→ N  redemptions     ON DELETE SET NULL
point_logs  1 ──→ N  redemptions     ON DELETE SET NULL
```
给不存在的习惯写打卡会被外键直接拒绝 → 导入必须父表优先（`ALL_KEYS` 顺序已保证），且单集合失败不中断整体导入。

### 3.3 生命周期（每实体表都有 created_at / updated_at / deleted_at）
| 动作 | 行为 |
|---|---|
| `replace(key, value)` | upsert 全部；已存在则更新并**复活**（`deleted_at=NULL`）；本次没带上的旧行软删 |
| 级联 | 父行软删 → 子表行跟着软删（`CASCADES`：`habits→habit_logs`、`shopItems→redemptions`） |
| `softDelete(key, ids)` | 显式软删 + 级联 |
| `restore(key, ids)` | 复活 + 子行一起复活 |
| `purge(days)` | **唯一**的物理删除入口，只清 `deleted_at <= now-days` 的行；先子后父，外键兜底 |
| 加列迁移 | `ensureColumns()`：open() 时按 `COLUMN_UPGRADES` 用 `PRAGMA table_info` 检查缺列并 `ALTER TABLE ADD COLUMN`，幂等；本次补上的列名落在 `this.migrated`。**给已有表加字段必须在此登记**，光改 `TABLES` 对旧库无效 |

### 3.4 前端形状（业务层看到的仍是这些结构）
| key | 结构 |
|---|---|
| `ls_habits` | `[{id, name, group, active, archived}]`（三态见 §2.3；`archived` 是 2026-09-29 加的列） |
| `ls_habitLogs` | `{ [habitId]: { "YYYY-MM-DD": true/"done"\|"miss" } }` |
| `ls_goals` | `{ [YYYY-MM]: [{id, text, prio, status, note}] }`，status: `""/done/partial/undone` |
| `ls_yearGoals` | `[{id, text, done}]`（年度目标，最多 5 条，供月度 AI 复盘报告引用） |
| `ls_weekScores` | `{ [YYYY-Www]: { 维度: 0-10 } }`（星数×2 存储） |
| `ls_weekSummaries` | `{ [YYYY-Www]: {text, override, total} }` |
| `ls_monthSummaries` | `{ [YYYY-MM]: {highlights, shortcomings, nextPlan} }`（亮点/不足/计划；表单草稿 monthDraft 用 h/s/p） |
| `ls_funEvents` | `[{id, date, content, tags}]` |
| `ls_transactions` | `[{id, date, type: "in"\|"out", category, amount, note}]` |
| `ls_pointLogs` | `[{id,date,kind:"earn"\|"spend",source,points,ref,note}]`（积分流水，source+ref 幂等） |
| `ls_shopItems` | `[{id,emoji,name,cost,cat,desc}]`（商城商品，默认 10 个 + 自定义，**总数上限 15**，1 分≈¥1） |
| `ls_redemptions` | `[{id,logId,date,itemId,name,cost}]`（兑换记录，logId 关联 spend 流水，可撤销；**name/cost 是快照，删商品后历史仍完整**） |
| `ls_anniversaries` | `[{id,name,type:"birthday"\|"anniversary"\|"once",lunar:Bool,year:Number\|null,month:1-12,day:1-31,leap:Bool,note}]`（生日/纪念日；农历时 month/day/leap 为农历，year 为农历年；year 可空=只过月日不算岁数；once 需年且只提醒一次） |
| `ls_anniNotified` | `{ "id@YYYY-MM-DD": true }`（**桌面通知去重缓存，纯 localStorage，不在 KEYS、不入 SQLite、不进备份**；key 带发生日期，跨年自动重新提醒） |
| `ls_budgets` | `{ [YYYY-MM]: number }` |
| `ls_settings` | `{weekDims, outCats, inCats, weights, obsDir, shopRetired, ...}`（`shopRetired` = 用户删掉的默认商品 id 数组） |

**口径约定**：
- 打卡三态：`true`/"done"=✓ 完成，`"miss"`=× 主动未完成，键不存在=空（未打卡）；过期未打卡只展示为自动×，不写数据。
- 老数据收入分类写死为「收入」→ 统一归入「其他」（engine.financeStats 与 server.updateMd 口径一致）。
- 月评分权重从 `settings.weights` 读，默认 60/20/20。
- 积分只奖不罚、不扣分；所有加分 source+ref 幂等；月度结算只针对上一完整月、本月不结算；兑换 spend 的 ref 为 `itemId@today`。

---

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

## 6. 关键约定与坑位

| 约定 | 说明 |
|---|---|
| 规则数字唯一来源 | 主壳 `RULES` / wealth `WDRULES`，改规则不动 engine/app |
| 计算只在 engine | app.js 不写计算逻辑，只编排；report.js 也只调 engine 汇总 |
| **存储只在 store / db** | 业务代码不写 SQL、不碰 localStorage 字面量；`load/save` 保持**同步**签名 |
| **结构只在 db/schema.js** | 加表 = `TABLES` + `COLLECTIONS` + `RULES.KEYS`；有父子关系再写 `CASCADES` |
| 老数据兼容 | 「收入」分类、旧同步小节、v1 迁移、yearGoals 缺省导入、localStorage→SQLite 迁移都有兼容路径，改动必须考虑 |
| 理财边界 | 同一个 Vue 实例里的子组件；样式靠 `.wd-page` 作用域，数据靠 `wd_*` 命名空间，规则靠 `WDRULES`（**绝不写 `window.RULES`**，否则会覆盖主壳规则表） |
| 本地优先 | 数据在 `db/life-system.db` + localStorage 镜像；写盘仅 Obsidian 同步/月度报告（有备份或用户主动触发） |
| **不要恢复顶部标语栏 / 全局搜索** | 用户明确要求移除（原 `main-head` 整条 + `pageMeta`） |
| **测试造数严禁写运行库** | `db/life-system.db` 对 localhost / 127.0.0.1 **全局共享、不区分浏览器源**；`Store.save` 是整表 `replace`，会软删本次没带的旧行（覆盖即软删真实数据）。浏览器端到端造数必须用 `:memory:` / 临时 db 副本 / `file://` 独立源；若误写，软删行可用 `LifeDb.restore` 复活、测试行按 id 物理删（详见 experience.md） |
| **建表默认值会伪造业务状态** | `goals` 的 `progress_current NOT NULL DEFAULT 0` / `progress_target ... DEFAULT 1`，使每个从库读出的目标天生带 0/1 假进度 → 先算比值的判定恒为 0，把 `status==="done"` 的分支挡死。判定函数必须**先看状态再看数值**，且只认 `current>0 && target>0` 为真进度（`Engine.goalProgress`，2026-11-13） |
| **schema 里没有的字段是静默黑洞** | 前端给对象赋一个未声明的列（如旧的 `goals.rating`），写入被丢弃、刷新即回默认，**全程零报错**。新字段必须走 SOP-8 三处齐改（建表 + `COLLECTIONS.cols` + `COLUMN_UPGRADES` + 升版本），改前先备份、改后重启服务 |

### 6.1 UI 设计系统 v5（Apple Watch 取向，2026-09-29 定稿）
**改样式先改 `:root` 变量，别再写魔法数字**：

| 类别 | 取值 |
|---|---|
| 圆角四级 | `--radius-lg` 22 / `--radius-md` 14 / `--radius-sm` 10 / `--radius-pill` |
| 间距八度 | `--sp-1..8` = 4/8/12/16/20/24/32/48 |
| 字号阶梯 | `--fs-hero` clamp(48,6vw,72) / `--fs-num` 40 / `--fs-num3` 28 / `--fs-title` 17 / `--fs-body` 15.5 / `--fs-note` 13.5 |

- **信息层级**：每屏一个最大数字，主数字与辅助数字拉开 2 倍以上（今日页月评分 72px 居左，辅助 2×2 网格 28px）。
- **图标一套**：彩色 emoji + 圆底。侧边栏 🌅🎯🔄💰📈🎁🙂（28px）、卡片标题 44px、商品封面 44px、统计卡 30px。
- **选中态**：侧边栏用轻胶囊 + 左侧 3px 高亮条；理财 tab 与主壳分段控件同款（浅底白胶囊）。
- **颜色语义分区隔离**：主壳 红=未完成/警告；理财面板内 红=上涨（股市惯例，**不改**），靠 `.wd-page` 容器划边界。
- **目标页：蓝色单色系**（`--blue-1..5` = `#1e3f6b` / `#2c548c` / `#3b6fb5` / `#eaf1f9` / `#f2f7fd`）。
  优先级徽章、状态标签（部分完成 / 未达成）、完成态、勾选圆、年度进度条、`.all-done` 庆祝态、
  卡片图标、空态底一律走蓝。**用明度分层级，不靠色相**：区分度由明度差 + 文字标签 + 图标三重保证。
  其他页面的语义色不动（财务红=支出、习惯绿=打卡、商城徽章原样）。唯一保留的红色是删除按钮 hover（危险操作）。
- **空态统一**：一律 `.empty-state`（emoji 圆底 + 标题 + 引导文案）；目标页空态底走 `.es-blue`。
- **降噪**：上限提示用 `.hint-inline`（淡底灰字），归档 / 删除按钮 hover 才显影。
- **卡片网格自适应**：`minmax(208px,1fr)` + 卡片 `height:100%` 同排等高；名称换行、描述 2 行截断、
  emoji 封面 `clamp(34px,4.5vw,44px)`；表单类内容加 `.goods-wide` 独占整行。
- 新增纯函数 `Engine.sortCatEntries(map)`：分类占比按金额降序（金额相同按名称稳定排序）。
- 周评分趋势为**纯 CSS 迷你柱状图**（`.trend-*`），零依赖，不引图表库。
- 批量改 `font-size` 后必须复查「小盒子里的大字」（如热力图格子，需同步放大格子）。

---

## 7. 变更日志

- [2026-11-13] **refactor(structure) js 分层 + docs 归档 + .Agent 三目录**（99 文件大提交 `e2b6541`，另 `fbba573` / `2a90965`）→ §1.4 / §2
  1. `js/` 拆四层：`core`（rules-config / logger / **modules** 窗口依赖声明）/ `data`（store）/ `domain`（engine / tasks / points / report / dashboard / anniversary / lunar）/ `ui`（app + 5 个 mixin + templates）；`tests/deps.test.js` 校验加载顺序。
  2. `wealth/js/` 三模块改名 `wealth-engine.js` / `wealth-rules-config.js` / `wealth-store.js`。
  3. 根目录 10 个 md 移入 `docs/`，`docs/superpowers/` 并入 `docs/agent-logs/`；`run.bat` 合并进「启动生活系统.bat」；`archive/网页版v1/` 删除（archive 现只剩 app.js.bak）。
  4. `.Agent/` 拆 knowledge / experience / skills 三目录，新增 `AGENTS.md` 与 `status/`（9 个 track）；`sync-knowledge.mjs` 目标路径同步。
  5. 测试从 9 套件扩到 16（新增 data-quality / deps / handwritten-history / migrate-handwritten / server-http / store-save / tasks）。
  6. `.gitignore` 排除 `db/archive/`（DB 二进制备份）与 `CodeSlice/`（无关参考项目）。

- [2026-11-13] **fix(goal) 本月目标打不上卡 + rating 不落库**（现象：点击后界面不动，但 `status` 已变 done）→ §3.1 / §6
  1. 根因一：goals 建表默认 `progress_current=0` / `progress_target=1` → `goalProgress` 先算比值恒 0，完成态分支永不执行（不打勾、评分 0、再点也取消不了）。
  2. 修 `Engine.goalProgress`：`status==="done"→1`、`"partial"→0.5` → 再读 `g.progress` → 最后 `current>0 && target>0` 才算比值，否则 0。
  3. 根因二：goals 表无 `rating` 列，四档写入被丢弃。按 SOP-8 三处齐改 + `SCHEMA_VERSION` 9→10；改前 `POST /api/db/backup` 生成 `db/life-system.db.bak-20261106145300`（integrity ok），改后重启 node 进程。
  4. `tests/engine.test.js` +7 条断言（默认 0/1 不覆盖 status、真实 3/5 按比例、partial=0.5、空值安全、带默认进度时档位仍计分）；`tests/db.test.js` 期望 JSON 补 `rating`。16/16 绿；浏览器实测打卡 → 改档 → 刷新 → 取消四态通过。

- [2026-10-01] **feat(dashboard) 月度仪表盘**（成长组新增独立页，月评分 / 目标完成率 / 习惯打卡率 / 连续天数 / 积分聚合成一页，顶部切月可回看历史月）→ §1.1 / §1.4 / §2 加载顺序与依赖链 / §2.6 / §2.8
  1. 新增 `js/dashboard.js`（window.Dash 纯函数，依赖 E/R 不碰 DOM：`monthPoints/balance/pointsByMonth/habitDaily/month/isEmpty`）。**目标完成率与习惯打卡率分开两个率**，无目标/无习惯时为 `null`（显「—」）；当前月按截至今天、历史月按整月、未来月留空；当前连续用全局 `calcStreak` 不随查看月变。新增 `tests/dashboard.test.js`（37 断言）。
  2. 新增 `js/app-dashboard.mixin.js`（window.DashMixin：独立月份状态 `dashYM`、`dash/dashEmpty/ptMax`、`shiftDash/dashH/ptH/pctText/scoreText/goalBadge`）。
  3. `app-templates.js` 新增 `T.dashboard`（TPL 由八段变九段，`T.full` 在 goals 与 review 之间插入）；`app.js` navGroups 成长组首位加 `dashboard(📊仪表盘)`、mixins 末尾加 DashMixin；`index.html` 在 report.js 后插 dashboard.js、app-anniversary.mixin 后插 app-dashboard.mixin；`style.css` 追加 `.dash-*/.dk-*/.dbar-*/.dgoal-*/.dpt-*`（唯一重色 `.dk-score` 深蓝渐变主卡，其余白卡，响应式 980/720px）。
  4. **专注时长本期不做**（项目尚无番茄/专注模块，页面不留占位灰卡，未来做番茄钟时再加）。全量 10 套件 + verify-split 全绿；浏览器端到端（丰富态数值 + 真实数据 null 边界）实测通过。
  5. 测试期间曾误将造数整表 `save` 进共享运行库导致真实数据被软删，已用 `LifeDb.restore` + 按 id 物理删测试行完整恢复（教训见 §6 红线与 `.Agent/experience/experience.md`）。

- [2026-11-01] **feat(action/review split) 行动中心与复盘拆分**（行动中心只放行动，月度仪表盘等数据展示独立为一级导航「复盘」；理财/奖励/财务/设置一律不动）→ §1.1 / §2.6 / §2.8
  1. `js/app.js`：navGroups 改为四组——行动中心(`action-center`) / 复盘(`dashboard`) / 财务(`finance`+`wealth`) / 奖励(`shop`+`mine`)；`genMonthReport(ym)` 支持可选月份参数（复盘页传 `dashYM`，填写页缺省 `mYM`）。
  2. `js/app-templates.js`：`T.actionCenter` 重写为「行动优先」——今日待办（`todayActions` 前 3 + 更多）＋ 今日习惯打卡（✓/× 打卡）＋ 目标/复盘/倒数日折叠摘要；「开始下一步」执行框架保留。**删除文件末尾把 `T.dashboard` 运行时拼进行动中心的拼接块**，`dashboard` 恢复独立复盘页。
  3. `T.dashboard` 扩展为完整复盘页：月度仪表盘 + 近 8 周评分趋势 + 年度打卡总览（年热力图，自 review 迁入）+ 积分流水（feedList 前 8）+ 财务摘要（`finStats`/`budgetLeft`）+ 生成月度复盘报告。
  4. `T.review` 移除周评分趋势与年度打卡总览（迁至复盘页），只留周复盘/月总结填写表单。
  5. `css/style.css` 追加 `.dash-extra` / `.fs-grid` / `.fs-item` / `.fs-foot`（fs-grid 720px 断点 2 列）。全量 15 套件 + verify-split 全绿；浏览器端到端实测：行动中心（任务/习惯/折叠）、复盘页全部扩展区块、review 表单、开始下一步框架均正常；移动端视口模拟受环境限制未截图，布局复用既有响应式体系。

- [2026-11-03] **feat(paper summary) 2026 纸质月度总结核对补全 + 数据分析页月评分改「手写优先」**（用户提供 2 张手写照片，切分放大识别后核对补全已迁移的 2026-01~07 月总结；历史数据不补发积分）→ §1.1 / §2.8 / §3.1
  1. `tools/migrate-handwritten-2026.js`：`HANDWRITTEN_MONTHS` 按照片原文修订 2026-01/02/03/04/07 五条（highlights/shortcomings/nextPlan 用清晰照片转录，评分不变），**2026-06 以照片原文替换旧文本**（用户拍板：8.5 分那张归 2026-06、以新照片原文为准）；字迹不清处保留「字迹不清」标注；2026-05/08/09 不在修订范围（preserved）。`--apply` 写入（自带时间戳备份 + record_metadata 登记 + integrity 校验 + 逐条核验），重复执行幂等（预览=无变更不写）。
  2. `js/dashboard.js`：月评分 `score.total` 改为**手写评分优先**——`monthSummaries[ym].score` 存在则作为月评分主体，否则回退 `E.monthScore` 自动加权分；`score` 对象新增 `manual` 字段（手写评分或 null）。历史月（无周/目标数据）不再显示 ≈0 的自动残值，而是显示当时手写自评（如 2026-06 显示 8.5）。
  3. `js/app-templates.js`：月度仪表盘 KPI 月评分卡右侧新增「手写评分 X」行（`v-if="dash.score.manual !== null"`）；「月评分构成」卡新增「手动评分（月总结）」行（`.bar-amber`），说明改为「有月总结手动评分时，月评分以手动为准；周评分未填时计 0」。`css/style.css` 新增 `.bar-amber` / `.dk-manual`。
  4. 全量 15 套件全绿（migrate-handwritten 契约通过）；`tests/dashboard.test.js` 保持原 5 项历史失败（习惯格数口径，无关，未动）。浏览器端到端实测：复盘页切 2026-06 显示新原文（亮点/不足/下月计划/手动评分 8.5）、数据分析页切 2026-06 月评分 8.5 + 手写评分标注、当前月 2026-11 仍走自动评分（0.0）、控制台无报错。备份：`db/life-system.db.bak-handwritten-reviewed-*`。

- [2026-11-01] **feat(time anchor) 全局时间锚点**（各模块各自为政的时间——习惯打卡日期/目标月份/周复盘/月总结/仪表盘/财务/趣事——统一为一个全局时间点，默认今天、可编辑任意日期、全页面联动）→ §1.1 / §2.6 / §2.8
  1. `js/engine.js` 新增纯函数：`weekKeyOf(date)`（日期→ISO 周键，非法日期 null）、`shiftMonthDate(date,delta)`（保持日号、超限取月末）、`shiftDateDays(date,n)`（含合法性校验）；`tests/engine.test.js` 补 8 断言（跨年归属/月末收拢/非法拒绝等）。
  2. `js/app.js`：data 加 `anchorDate:E.today()`；computed `anchorYM/anchorWKey`；methods `setAnchorDate/shiftAnchorMonth/shiftAnchorWeek/goTodayAnchor/syncFromAnchor`（批量对齐 `cYM/gYM/wKey/mYM/dashYM/fYM/selDate` 并重载周/月/财务草稿）；`actionCenterSummary.habits` 改用锚点日 `isDone`。
  3. `js/app-templates.js`：`T.head` 在快速捕捉下方插入**全局时间条 `.global-timebar`**（2026-11-03 起：无「时间锚点」标签，最左 `<input type="date">` 可编辑 + 左右箭头 **‹ › 逐日切换** + 周月信息 + 非今天时「回到今天」；月/周切换按钮已移除，改到日历内）；行动中心 hero 显示 `anchorDate · anchorWKey`（锚点非今天时文案「查看 N 的安排」），习惯卡改「习惯打卡 · {{anchorDate}}」并改用锚点日打卡（`isDone/toggleHabit`）。
  4. mixin 切换全部改走锚点：`selectDate/shiftC/shiftG/shiftW/shiftM`（life）、`shiftF`（finance）、`shiftDash`（dash）→ 调 `setAnchorDate/shiftAnchorMonth/shiftAnchorWeek`；`funList` 默认按 `funFilter || anchorYM` 过滤（趣事跟锚点月）。
  5. `css/style.css` 追加 `.global-timebar/.gt-*`（含 640px 窄屏适配）。**保持独立不并入锚点**：年度热力图 `yYM`（年份 pills）、任务日历 `taskAnchor`、理财 iframe。全量 15 套件全绿；浏览器端到端实测：切月/切周/日期编辑（2026-10-15）→ 行动中心 hero、习惯卡、复盘页（10 月真实评分/打卡/积分）、财务页、打卡热力图全部联动，页面内 ‹/› 与全局时间条行为一致，「回到今天」复位，控制台无报错。

- [2026-11-02] **refactor(action-center) 行动中心收紧为纯行动**（今日待办与习惯打卡合并为一张混合清单；去掉「开始下一步」；目标/复盘/倒数日搬出行动中心）→ §2.6
  1. `js/app-templates.js`：`T.head` 快速捕捉外包 `.action-topbar`，右侧新增 `.countdown-mini` 倒数日按钮（显示最近一个倒计时，点击进 `countdown` 页，全页面可见）；`T.actionCenter` 重写为纯行动页——hero 去掉「开始下一步」按钮；**今日待办卡 + 习惯卡合并为「今日行动」混合卡**（任务/习惯同一列表，行内 `.type-badge` 徽标区分「待办」灰 /「习惯」绿；习惯行 ✓ 打卡 / × 放弃，任务行保留 明天/下周/清除/收起；标题旁「＋ 添加任务」「＋ 添加习惯」，添加习惯复用 `hf` 表单）；删除目标/复盘/倒数日折叠区与 next 分支。
  2. `T.dashboard` 新增「周 / 月复盘」摘要卡（`.review-summary-grid/.rs-item`：本周评分 + 待填维度，本月总结状态 + 打开填写），位于目标明细之后。
  3. `js/app.js`：删 `actionCenterMode/actionCenterSections/nextTaskRows/todayHabitRows/openNextStep/backToActionDashboard/toggleActionCenterSection`（goPage 同步清理）；新增 `habitFormOpen` 与 `monthSummaryDone/monthSummaryScoreText`。
  4. `css/style.css` 追加 `.action-topbar/.countdown-mini/.cm-*/.type-badge/.type-task/.type-habit/.action-check.on/.habit-form/.review-summary-grid/.rs-item`（含 640px 断点：topbar 竖排、倒数日全宽、rs 单列）。
  5. `tests/template.test.js` 守护断言更新：「开始下一步 / action-center-next」改为「今日行动 / type-habit」（需求变化，原断言随需求移除）。全量 15 套件全绿；浏览器端到端实测：行动中心新布局（快速捕捉+倒数日同排、混合清单徽标、添加习惯表单、无开始下一步）、复盘页周/月复盘卡、控制台无报错。

- [2026-11-02] **refactor(action-center) 顶部改两列 + 本月目标卡 + 字体层次**（倒数日扩大为右列大卡片；今日行动下方展示本月目标；粗细分级）→ §2.6
  1. `js/app-templates.js`：`T.head` 顶部重构为 `.action-topbar` 两列 grid——左列 `.at-main`（快速捕捉 + 全局时间锚点两行），右列 `.countdown-panel` 倒数日大卡片（`⏳` + 名称/天数/日期，空态提示「添加一个值得记住的日子」，点击进 `countdown` 页，`align-self` 拉伸与左列两行等高）；`T.actionCenter` 在「今日行动」卡下方新增**「本月目标」卡** `.month-goal-card`（`goalSummary` 列表：`goalBadge` 徽章 + 文本 + 进度条 `.mg-bar` + 百分比，右上「去目标页」；空态显示「本月还没有目标，去立一个？」占位，卡始终渲染）。
  2. `css/style.css`：`.action-topbar` 改 grid（`minmax(0,1fr) 280px`，gap 12px）；新增 `.at-main/.countdown-panel/.cp-ico/.cp-body/.cp-name/.cp-days/.cp-hint`、`.t-blue/.month-goal-*/.mg-*`；字体层次——`.action-center-hero` 改 column 布局 + `.hero-title-row`（h1 20px/700 与 `.hero-date` 13.5px/600 同行基线对齐，p 13.5px）、`.action-main b` 14.5px/700 而辅助 span 改 `var(--muted)` 400、`.gt-label` 13px/700、`.gt-date` 14px/600、`.gt-info` 13px/600、`.type-badge` 600、`.cp-name` 16px/700、`.cp-days` 26px/800、`.cp-hint` 12.5px/600、`.mg-text` 14.5px/700（与今日行动数据项一致）、`.mg-pct` 13px/700、`.mg-badge` 12px/600；640px 断点 `grid-template-columns:1fr` 单列 + 卡片居中。
  3. 全量 15 套件全绿；浏览器端到端实测：两列等高（JS 量 `.countdown-panel` h=134 = `.at-main` h=134）、本月目标卡空态占位、控制台无报错。

- [2026-11-03] **refactor(global-timebar) 时间锚点条收紧为「日期 + 左右箭头」**（去掉标签与文字跳转；月/周切换移出顶部条）→ §2.6
  1. `js/app-templates.js`：`T.head` 全局时间条去「时间锚点」标签，最左 `<input type="date">` 可编辑，跳转仅留 **‹ › 左右箭头**（前一天/后一天，`shiftAnchorDays(±1)`），删「‹ 前 / 昨天 / 明天」文字按钮与 `‹ 月 / 月 › / ‹ 周 / 周 ›` 按钮；条内仍显示 `anchorWKey · anchorYM`，非今天时右侧「回到今天」。
  2. `js/app.js`：新增 `shiftAnchorDays(n)`（相对锚点 ±n 天，走 `setAnchorDate` + `syncFromAnchor`），删除仅模板用过的 `shiftTodayDays`。
  3. 月/周切换改为在具体日历内操作（顶部条不再提供）；mixin 内部 `shiftAnchorMonth/shiftAnchorWeek` 等联动逻辑不变。
  4. 全量 15 套件全绿；浏览器端到端实测：‹ 11-02 / › 11-03 / ›› 11-04 / 回到今天 11-03，全联动、控制台无报错。

- [2026-11-03] **feat(goal check-in) 目标体系改打卡制**（月/年度目标由进度条改为勾选完成/未完成 + 四档评分；目标页合并进行动中心，删 T.goals）→ §1.1 / §2.6 / §2.8
  1. **四档评分（用户锁定口径）**：不合格=0 / 合格=60 / 良好=80 / 优秀=100，各目标档位平均分进月评分（÷10 归一 0-10）。`js/rules-config.js` 新增 `RULES.GOAL_RATINGS`；`js/engine.js` 新增 `Engine.goalRatingScore(g)`（未完成→0、完成无档→默认 80 良好）、`goalScore` 改为各目标 `goalRatingScore` 均值÷10；旧数据 `progress` 字段保留不迁移，`goalProgress` 兼容（旧 done→1 / partial→0.5 仍参与完成判定，partial 会判未完成得 0 分）。
  2. `js/app-life.mixin.js`：`goalStats/yearGoalStats` 加 `avg`（四档平均分）；`toggleGoal` 打卡化（勾选=完成 `status:"done"` + 自动默认 `rating:"good"`，再点=未完成）；新增 `setGoalRating/setYearGoalRating`；`toggleYearGoal` 完成自动默认良好；`addGoal` 去除 current/target 进度字段、`gf` 简化；年度目标 `addYearGoal` 写 `rating:""`。`js/app.js`：`goalRatingOptions` 四档常量 data、`goalSummary` 加 `avg`、`nextTodayAction` 移除 goal 分支、删 `addGoalAction`/`goalActionDrafts`/`updateGoalProgress`、`canAddGoal` 保留。`js/app-dashboard.mixin.js`：`goalBadge` 改档位徽章（未完成/优秀/良好/合格/不合格）。
  3. `js/app-templates.js`：**删除整段 `T.goals` 目标页**（template.test 段落清单同步移除 goals，守护「addGoalAction」改为「gc-rat」）；`T.actionCenter` 本月目标卡改打卡行（`.action-check` 勾选 + `.gc-rat` 四档按钮 + ✕ 删除 + 添加表单），下方新增**年度目标卡**（同形式，`toggleYearGoal/setYearGoalRating`）；行动中心 hero 的 `nextTodayAction` 第三分支（goals 跳转）删除；`T.dashboard` 去「去目标页 ›」按钮；goPage('goals') 全库清零。
  4. **积分不变**：完成即奖——月目标 30 / 年度目标 100，档次不影响积分；未完成不奖；`awardGoal/revokeGoalAward/awardYearGoal` 未动（年度取消完成不撤销积分，仍只撤月目标）。`css/style.css`：`.goal-check-list/.goal-check-row/.gc-text/.gc-rating/.gc-rat`（on/off 态），删除 `.month-goal-list/.mg-*` 旧进度条样式，`.goal-add-form/.goal-add-date` 复用。
  5. `tests/engine.test.js`：goalScore 断言改四档口径（done×2 默认良好 + undone → 5.3；月评分 7.3），新增 8 条四档评分断言；`tests/dashboard.test.js`（独立、不入 run-all）目标断言同步（rate 5/6、score 5.3、total 1.2），其余 5 项历史失败为习惯格数口径遗留、本次不动。全量 15 套件全绿；浏览器端到端实测：添加月目标 → 勾选自动「良好」平均 80 → 点「优秀」平均 100 → +30 积分入账 → 取消勾选撤回 → 删除测试目标后库还原（目标空态 0/0、积分 221 不变），年度目标卡 10/20 · 平均 40 分正常渲染，无「去目标页」入口、控制台无报错。

- [2026-11-03] **feat(nav split) 复盘拆分为「数据分析 + 复盘」两个板块**（数据展示与复盘填写分离为两个一级导航）→ §1.1 / §2.6
  1. `js/app.js` navGroups：「复盘」组改为两组——**数据分析**（`dashboard` 📊，组/项同名）＋ **复盘**（`review` 📋，原二级页升级为一级板块）。
  2. `js/app-templates.js`：`T.dashboard`（数据分析页）移除复盘元素——「周/月复盘」摘要卡（611-625）、趋势卡「去复盘填写 ›」按钮、「月度复盘报告」生成块（财务摘要卡只留收支/预算数据，报告入口复盘页已有）；`T.review`（复盘页）顶部新增状态摘要卡（本周评分 + 本月总结 · 复用 `.review-summary-grid/.rs-item`），摘要卡待填判断改用 `reviewMissingDims` 数字（旧 `reviewSummary.missing.length` 对数字恒 falsy、误显「已填写」，已修）。
  3. 复盘页原样保留：本周复盘表单（五维打分 + 亮点/不足/下周 + 下周计划转任务）、本月总结表单（含手动评分）、生成月度复盘报告（`genMonthReport(mYM)`，此入口本就在 review 页，dashboard 重复入口删除）。
  4. 全量 15 套件全绿；浏览器端到端实测：侧栏两板块独立显示，数据分析页无复盘残留（周/月复盘、去复盘填写、月度报告均无），复盘页状态摘要「还有 5 个维度待填」与下方 review-brief 一致，控制台无报错。

- [2026-11-03] **feat(nav+review) 收支并入复盘页、导航扁平化**（用户澄清：不是导航挪入口，而是收支统计放到复盘页里面归为一类；导航去掉分组小标题）→ §1.1
  1. `js/app.js`：navGroups 改为**单组扁平 6 项**（无分组小标题）——行动中心 ⚡ / 数据分析 📊 / 复盘 📋 / 理财 📈 / 奖励 🎁 / 设置 ⚙️；导航不再单列「收支」「财务」组标签；新增 computed `reviewFin`（E.financeStats by mYM）、`reviewBudget`（E.budgetLeft by mYM）、`reviewTx`（当月大额收支明细 by mYM，跟随复盘页月份而非财务页 fYM）。
  2. `js/app-templates.js`：侧栏模板删除 `.sb-group-label`（扁平竖排）；`T.review` 本月总结卡下新增**「每月收支」卡**——收入/支出/结余/预算剩余四格（复用 `.fs-grid/.fs-item`）+ 当月收支明细（`.tx-row`，最多 8 条，超出「查看全部」）+ 空态提示 + 「去收支页 ›」（goPage('finance') 仍可达收支录入页，快速捕捉「💰 大笔收支」入口不变）。
  3. 全量 15 套件全绿；浏览器端到端实测：侧栏扁平 6 项无小标题、复盘页「每月收支 · 2026-11」渲染正常、本月总结切月（2026-11→2026-10）收支卡同步联动、控制台无报错。

- [2026-11-03] **feat(topbar) 快速捕捉/全局时间/倒数日仅行动中心页显示**（其他页面顶部整行去掉）→ §2.6
  1. `js/app-templates.js`：`action-topbar` 容器加 `v-if="page==='action-center'"`——快速捕捉、全局时间锚点条、倒数日大按钮只在行动中心页渲染；数据分析/复盘/理财/奖励/设置页顶部不再显示。
  2. 全量 15 套件全绿；浏览器端到端实测：行动中心页三模块齐全，数据分析/复盘/理财/奖励/设置五页均无该行，控制台无报错。

- [2026-10-01] **feat(anniversary) 生日 / 纪念日提醒**（今日页顶部卡片，公历 + 农历，提前 5 天 + 当天，应用内 + 浏览器桌面通知）→ §1.1 / §2.7 / §3.1 / §3.4
  1. 新增 `js/lunar.js`（window.Lunar，零依赖，1900-2100，201 项 lunarInfo 历表，`lunar2solar` 含闰月，`chinaMonth/chinaDay`）；闰月偏移补「正常月天数」、无此闰月 / 小月三十返回 null。
  2. 新增 `js/anniversary.js`（window.Anni 纯函数：`occurrenceInYear/nextOccurrence/upcoming/sortedAll/decorate/makeItem/validate`；生日满岁、纪念日周年、2/29 与农历闰月 / 腊月三十回落）。
  3. 新增 `js/app-anniversary.mixin.js`（window.AnniMixin，增删改 + 农历公历表单 + Notification 授权 / 去重）；今日页 `T.today` 顶部插 `.anni-card`，CSS `.anni-*` / `.seg`。
  4. `RULES.KEYS.anniversaries`、`RULES.REMIND.leadDays=5`；store defaults + validateDump；**db/schema.js 新增 `anniversaries` 表与 rows 映射**（year 可空，nums/bools 还原）。
  5. 通知去重走**独立 localStorage 键 `ls_anniNotified`（不入 KEYS / SQLite / 备份）**；index.html 插 3 个 script，app.js mixins 加 AnniMixin、reloadAll 刷 anniversaries。
  6. 新增 `tests/anniversary.test.js`（45 断言，权威农历节日锁死）；全量 9 套件 + verify-split 全绿，浏览器端到端实测通过。

- [2026-09-29 下午] **三项功能**（plan 见 `.workbuddy/plan-features-v6.md`，4 个提交）→ §2.3 / §2.5 / §2.6 / §3.3 / §3.4 / §6.1
  1. `style(goals)` **目标页配色统一蓝色单色系**：新增 `--blue-1..5`，优先级 / 状态标签 / 完成态 /
     勾选圆 / 年度进度条 / `.all-done` 庆祝态 / 图标 / 空态底全改蓝；用明度分层级不靠色相。
     原为 5 个色系打架（玫红优先级、琥珀与玫红状态、绿完成态、金绿图标底）。
  2. `feat(shop)` **商城自由增删 + 卡片自适应 + 上限 15**：
     `RULES.MAX_SHOP_ITEMS = 15`；新增 `settings.shopRetired` 账本解决「删掉的默认商品被 `mergeDefaultItems` 自动补回」；
     新增纯函数 `maxShopItems / canAddShopItem / addShopItem / removeShopItem`，`mergeDefaultItems` 加可选 `retired` 参数与上限护栏；
     卡片同排等高 + 描述 2 行截断 + emoji `clamp()`；新增/编辑态 `.goods-wide` 独占整行；删除按钮移到右上角 hover 显影。points 单测 60→88。
  3. `feat(habits)` **习惯三态（启用 / 停用 / 归档）**：原来 `active:false` 之后界面上毫无入口（停用=黑洞）。
     habits 表加 `archived` 列 → **新增 `COLUMN_UPGRADES` + `ensureColumns()` 加列迁移**（建表是 `IF NOT EXISTS`，对旧库无效）；
     engine 四处过滤从 `.filter(h => h.active)` 改为 `statHabits()`（非归档）——**停用仍算历史，归档才封存**；
     新增 `habitBuckets / statHabits / setHabitArchived / habitDoneDays`；今日页加「已停用」区与「已归档」折叠区。engine 单测 34→56，db 39→52。
  4. `docs` 本文档与 README / ARCHITECTURE 同步。

- [2026-09-29] **UI v5 深度重排**（9 个提交，plan 见 `.workbuddy/plan-ui-v5.md`）→ §5.1 / §6.1
  1. `style(tokens,sidebar)` 落地圆角四级 / 间距八度 / 字号阶梯变量；侧边栏图标统一彩色 emoji + 圆底，选中态改轻胶囊 + 左侧高亮条
  2. `feat(today)` 月评分主数字 72px 居左 + 辅助 2×2 网格；月份切换 5 处内联写法统一为 `.month-switch`；热力图格子 60px、今天描边 3px；趣事改时间线（竖线 + 圆点 + 日期胶囊）
  3. `feat(goals)` 年度目标完成态：删除线 → 绿色勾选 + 「已达成」徽章（删除线语义像「作废」）
  4. `feat(review)` 周评分趋势改纯 CSS 迷你柱状图；星级 24px
  5. `feat(finance)` 统计卡 40px；分类占比按金额降序 + 最大项高亮（新增 `Engine.sortCatEntries`）
  6. `style(shop)` 三统计卡改 emoji 圆底
  7. `style(wealth)` logo emoji 化 + tab 实色选中 + **删除底部标语**（风控数字零改动的红线已用 git diff 验证：`wealth/js/` 无改动）
  8. `style(sweep)` 空态统一 `.empty-state`、去冗余口号、上限提示降噪为 `.hint-inline`
  - 测试：engine 29→34（分类排序）；`node tests/run-all.js` 全程保持 9 套件全绿

- [2026-09-29] **修复 4 个 bug**（界面评审时用真实数据实测发现）→ §3.3 / §2.4 / §6.1
  1. **打卡值语义丢失（严重）**：`habit_logs.value` 原为 INTEGER 且写入做了 `Number(v)`，把 `true` 存成 `1`、`"miss"` 存成 `0`；而 `engine.isDoneVal` 是严格相等 `v === true`，`1 === true` 为 false → 全部打卡判定失效（热力图全红、连续天数 0、习惯培养度 0、月评分偏低）。修：值列改 TEXT + JSON 编解码保真，读回时旧数据 `1 → true` 兼容；另加一次性修复（用 localStorage 镜像整表覆盖写回，打 `ls_repairedValueTypes` 标记）。
  2. **财务分类占比条宽度塌缩**：模板用 `.progress` 但 CSS 伸展只给了 `.bar-row .bar` → 补 `.bar-row .progress { flex: 1 }`。
  3. **理财 iframe 高度无法收缩**：`wealth/css` 的 `body{min-height:100vh}` 在 iframe 里等于自身高度，自适应自锁 → 去掉。
  4. **localStorage 历史数据进不了库**：`migrateLocalToDb` 用 `load()`（已被 `/api/db/all` 覆盖的镜像）而非 `readLocal()` → 修正数据来源。
  - db 单测 33→39（新增 `true/"miss"/"done"` 往返保真 + 旧数据 1→true 兼容）

- [2026-09-27] HEAD~3 → 函数 uid(life-system/js/points.js)；函数 ok(life-system/points.test.js)；函数 fullStore(life-system/points.test.js)；函数 scoreStore(life-system/points.test.js)；方法 pageMeta(life-system/js/app.js)；方法 goPage(life-system/js/app.js)；方法 if(life-system/js/app.js)；方法 habitStreak(life-system/js/app.js)；常量 toDone(life-system/js/app-life.mixin.js)；常量 toDone(life-system/js/app-life.mixin.js)；常量 E(life-system/js/app-shop.mixin.js)；常量 q(life-system/js/app-shop.mixin.js)；… → 文档体系 / 文档体系 / 文档体系 / §2 加载顺序 / §1.1 主壳页面 + §2.5 app 层 / §2.2 RULES / §2.4 Store + §3 数据模型

- [2026-09-27] HEAD~3 → 函数 ok(life-system/report.test.js)；函数 has(life-system/report.test.js)；函数 makeStore(life-system/report.test.js)；函数 reportFile(life-system/server.js)；方法 genMonthReport(life-system/js/app.js)；方法 if(life-system/js/app.js)；方法 downloadMd(life-system/js/app.js)；常量 done(life-system/js/app-life.mixin.js)；常量 text(life-system/js/app-life.mixin.js)；常量 store(life-system/js/app.js)；常量 md(life-system/js/app.js)；常量 filename(life-system/js/app.js)；… → 文档体系 / 文档体系 / 文档体系 / §2 加载顺序 / §1.1 主壳页面 + §2.5 app 层 / §2.2 RULES / §2.4 Store + §3 数据模型 / §1.3 API + §5 server

- [2026-09-27] HEAD~4 → 函数 ok(life-system/consistency.test.js)；函数 validateDump(life-system/js/store.js)；函数 escCell(life-system/server-sync.js)；函数 fmtNum(life-system/server-sync.js)；函数 detailTable(life-system/server-sync.js)；函数 updateMd(life-system/server-sync.js)；函数 ok(life-system/server-sync.test.js)；函数 ok(life-system/store.test.js)；函数 throws(life-system/store.test.js)；函数 extractKeys(life-system/verify-split.mjs)；方法 _ensureWdFit(life-system/js/app.js)；方法 _stopWdFit(life-system/js/app.js)；… → 文档体系 / 文档体系 / §2 加载顺序 / §1.1 主壳页面 + §2.5 app 层 / §2.3 Engine 函数清单 / §2.2 RULES / §2.4 Store + §3 数据模型 / §1.3 API + §5 server

- [2026-09-28] 48f66d8 + f0707c7 → points.js 新增 `rebuild` 历史积分补算（首次进入自动跑一次 + 商城「↻ 补算历史积分」按钮，全幂等）；ShopMixin 新增 rebuildPoints、商品编辑/兑换撤销；目标页进度横幅全完成切 `.all-done` 绿色庆祝态、对勾弹动、完成项淡绿；全局去除面包屑与鸡汤大标题（`.main-head-slim` 仅留搜索）；卡片图标放大改彩色渐变；points 单测 26→42 → §2.5 / §2.6 / §3

- [2026-09-28] **（未提交，工作区）**四项改动 →
  1. **引入 SQLite 数据库**：新增 `db/schema.js`（14 表 + 集合映射 + 级联）+ `db/index.js`（LifeDb：upsert/软删/级联/复活/purge/importDump）；`server.js` 新增 `/api/db/{all|stats|import|purge|:key}`；`js/store.js` 改为「内存镜像 + 写透」（`boot/flush/mode/flushAll`，`load/save` 签名不变）；`file://` 自动降级 localStorage，首次在线自动迁移（onlyIfEmpty）。新增 `tests/db.test.js`（33 断言）→ §1.3 / §1.4 / §2.4 / §3 / §5 / §6
  2. **目录整理**：全部测试移入 `tests/`（新增 `run-all.js` 一键跑）；`js/app.js.bak` → `archive/`；wealth 脚本 → `wealth/scripts/`；新增 `.gitignore`。`verify-split.mjs` 的 ROOT/bak 路径已改 → §1.4
  3. **移除顶部标语栏**：`main-head` 整条删除（含全局搜索）、`pageMeta` 及 `search*` 相关代码与 CSS 清理；`KNOWN_REMOVED` 白名单同步；新增 `tests/template.test.js`（36 断言，标签配对 + 标语栏不回归）→ §2.6 / §6
  4. **商城上架 2 个中高档奖励后又下架**：密室/桌游 160、鞋或好衣服 200 先上架（填 120→300 空档），随后按用户要求移除；新增纯函数 `Points.mergeDefaultItems()`（补字段 / 追加新商品 / 清理下架商品）与 `RETIRED_ITEMS` 常量。最终默认商品仍为 10 个，points 单测 42→60 → §2.5 / §2.6 / §3.4
  5. **UI v4 风格统一**：Apple Watch 取向——字号/圆角/间距全面加大，大数字改用 `tabular-nums` + 负字距，侧边栏图标与商品 emoji 加圆底，背景去冗余；wealth 同步对齐 → §6.1

- [2026-11-12] **refactor(wealth inline) 理财从 iframe 子应用改为主壳内联组件**（彻底并入主壳：同一个 Vue 实例、同一份主题、同一套视觉，不再有第二个页面）→ §1.1 / §1.2 / §1.4 / §2 / §4
  1. 新增 `js/ui/wealth-panel.js`（`window.WealthPanel`，options API，模板 `TPL.wealthPanel`）：原 `wealth/js/app.js` 的 data/computed/methods 原样迁入，去掉 `location.hash` 决定初始 tab 的逻辑（固定 `dash`），原 mount 之后的两段副作用（seed 快照兜底、每日定投自动记一笔）改挂 `mounted`。`LS.register("ui.wealth", ["ui.templates","data.store"])`。
  2. `js/ui/app-templates.js`：`T.wealth` 由 iframe 改为挂载点 `<section v-if="page==='wealth'" class="wd-page-host"><wealth-panel /></section>`，新增 `T.wealthPanel`（约 20.7k 字符，根节点 `div.wd-page`）；`T.full` 中不再出现任何 iframe。
  3. `js/ui/app.js` 删掉整套 iframe 机制：`wealthLoaded / wdH / _ensureWdFit / _stopWdFit / fitWd / THEME_MESSAGE / syncWealthTheme`、`applyTheme()` 里的 postMessage 分支、`goPage()` 的 wealth 分支；改为 `components: { WealthPanel: window.WealthPanel }`，`LS.register` 依赖补 `ui.wealth`。
  4. 新增 `css/wealth.css`（由原 `wealth/css/style.css` 作用域化而来）：242 条规则**全部带 `.wd-page`**，`file://` 与 `http://` 下同样生效；`index.html` 在 `css/style.css` 之后加载它。26 个与主壳同名的类（card / btn / badge / tbl / topbar / stat 等）由此彻底隔离。
  5. 主题不再经 postMessage：暗色走 `html[data-theme="dark"] .wd-page`，随主壳变量自动变色。
  6. 视觉收口：卡片 16px 圆角 + 22px 26px 内边距（与主壳 `.card` 同口径）、tabs 换成主壳分段胶囊（浅底 `#f4f7fb` + 白底蓝字 active）、主按钮蓝色渐变、确认弹层 `z-index:140`。
  7. 数据不变：仍走 `wd_*` localStorage（wd_settings / wd_positions / wd_trades / wd_meta），不写主 SQLite。
  8. `wealth/index.html` 按用户决定**暂时保留**，主壳已不再引用；`wealth/js/app.js`、`wealth/css/style.css` 同理留档。
  9. 测试：`tests/template.test.js` 断言改为内联口径（新增 10 条：挂载点、无 iframe、模板根节点 `.wd-page`、`window.WealthPanel`、`template: window.TPL.wealthPanel`、无 `app.mount`、无 `life-system-theme`、样式无裸 `body/#app/:root/*`）；`tests/verify-split.mjs` 把废弃的 5 个键加入 `KNOWN_REMOVED`。全量 16 套件全绿。浏览器实测：iframe=0、`.wd-page` 卡片 4 张、三个 tab 与确认弹窗正常、暗色自动跟随、奖励页/行动中心 `inWdPage=false` 未被污染、`ls_*` 13 键与 `wd_*` 4 键并存。
- [2026-11-13] **refactor(wealth flatten) 解散 wealth/ 目录，理财彻底并入 js/ 分层**（不再有"项目里套项目"：一个前端、一份 Vue、一套样式、一条加载链）→ §1.1 / §1.3 / §1.4 / §2 / §4 / §6
  1. 7 个文件按项目分层归位（git 会识别为 rename）：`wealth/js/wealth-rules-config.js`→`js/core/`、`wealth-engine.js`→`js/domain/`、`wealth-store.js`/`data-loader.js`(改名 `wealth-loader.js`)/`data.js`(改名 `wealth-market.js`)/`seed-data.js`(改名 `wealth-seed.js`)→`js/data/`、`wealth/scripts/fetch_data.py`→`tools/fetch_wealth_market.py`。
  2. 删除 4 个已离线文件：`wealth/index.html`(24KB)、`wealth/js/app.js`(21.8KB)、`wealth/css/style.css`(23.4KB)、`wealth/lib/vue.global.prod.js`(143.4KB)，外加 `wealth/scripts/run.bat`；`wealth/` 目录整体移除。仓库里只剩一份前端与一份 Vue。
  3. `server.js` 删掉 `WD_ROOT` 常量、`serveStatic` 的 `wdRoot` 参数与 `/wealth/` 白名单分支、`createServer` 的 `wdRoot` 选项；`/wealth/*` 现在直接 404。`tests/server-http.test.js` 同步去掉该参数。
  4. `启动生活系统.bat` 改为 `-WorkingDirectory '.\tools' -ArgumentList 'fetch_wealth_market.py'`；`.gitignore` 的行情缓存路径改为 `js/data/wealth-market.js`。
  5. **修掉一个真实隐患**：`wealth-rules-config.js` 原来同时写 `window.RULES` 与 `window.WDRULES`，同页加载时会把主壳规则表覆盖成理财规则。现在整文件包进 IIFE，**只导出 `window.WDRULES`**；`js/ui/wealth-panel.js` 与 `tests/wealth-browser.html` 的读取全部改 `WDRULES`。主壳的 `window.RULES` 保持纯净。
  6. 融入 js/ 后按契约补模块身份：`core.wealth.rules`、`domain.wealth.engine`、`data.wealth.store`、`data.wealth.loader` 各自 `LS.register`；`ui.wealth` 的依赖补全为 `["ui.templates","data.store","core.wealth.rules","domain.wealth.engine","data.wealth.store","data.wealth.loader"]`；两个纯数据文件（`wealth-market.js`/`wealth-seed.js`）在 `tests/deps.test.js` 里走显式 `DATA_ONLY` 白名单。
  7. 全量 16 套件全绿（deps 依赖图 21 个模块、无悬空无成环）。浏览器实测：`iframe=0`、7 个 wealth 脚本全部从新路径加载、规则数字正确（环境上限 50% → ¥8,769、三 tab 齐全）、奖励页 935/0/1915 与商品列表正常（证明主壳规则未被污染）、`/wealth/index.html` 已 404。
  8. 文档：`README`、`docs/ARCHITECTURE.md`（§1 架构图 / §1 目录树 / §6 理财面板边界）、本文件 §1.1/§1.3/§1.4/§2/§4/§6、`docs/REQUIREMENTS.md`、`docs/LEARNING-PLAN.md`、`docs/study/*`（00/01/02/学习笔记）同步为新结构；`docs/WEALTH-INLINE-PLAN.md`、`docs/UX-UI-AUDIT.md`、`docs/SOFTWARE-ENGINEERING-COURSE.md`、`docs/UI-REDESIGN-PROMPT.md`、`archive/app.js.bak` 作为历史快照保持原样。
