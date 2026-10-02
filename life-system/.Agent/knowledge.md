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
| 成长 | `dashboard` 📊 仪表盘、`goals` ◇ 目标、`review` ↻ 复盘 | **月度仪表盘**（月评分 / 目标完成率 / 习惯打卡率 / 连续 / 积分聚合，可切月回看历史）；本月/年度目标；周复盘、月总结、年度总览 |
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
| **`GET /api/db/all`** | 一次取回全部 14 个集合（前端 boot 用） | — |
| **`POST /api/db/{集合名}`** | 整表替换（upsert + 未出现旧行软删 + 级联） | 集合名必须在 `DB_KEYS` 内，否则 404 |
| **`GET /api/db/{集合名}`** | 读单个集合 | 同上 |
| **`POST /api/db/import`** | 把 localStorage 旧数据灌进库 | `onlyIfEmpty`（默认 true）只填空集合，绝不覆盖 |
| **`GET /api/db/stats`** | 各集合存活 / 软删条数 | — |
| **`POST /api/db/purge`** | 物理清除软删记录 | `body.days` 默认 30 |
| `POST /api/finance/{YYYY-MM}` | 把当月流水同步到 Obsidian 月度收支.md | 月份格式 `/^\d{4}-\d{2}$/`；目录必须存在；文件必须存在；**路径穿越防护** |
| `GET /api/finance/{YYYY-MM}?dir=` | 查询目标文件是否存在与大小 | 同上 |
| `POST /api/report/{YYYY-MM}` | 把前端生成的月度复盘报告 md 写入 `月度记录/{YYYY-MM}月度复盘报告.md` | 月份格式；目录存在；content 非空且 ≤20000 字符；**路径穿越防护** |
| 静态 `/*` | 托管静态文件 | `/wealth/` 前缀映射到 `wealth/` 子目录（白名单）；路径穿越返回 403 |

### 1.4 目录结构（2026-09-28 整理后）
```
life-system/
├── index.html              唯一入口（主壳）
├── css/style.css           v4 设计系统（Apple Watch 取向）
├── js/                     logger / rules-config / engine / lunar / store / points / anniversary / report / dashboard
│                           app-templates / app-life / app-finance / app-shop / app-anniversary / app-dashboard / app
├── db/
│   ├── schema.js           表结构 + 集合映射 + 级联关系（唯一结构来源）
│   ├── index.js            LifeDb：upsert / 软删 / 级联 / 复活 / purge / importDump
│   └── life-system.db      运行时生成，已 gitignore
├── server.js               静态服务 + Obsidian 同步 API + 数据库 API
├── server-sync.js          Obsidian 同步纯函数（可单测）
├── run.bat                 一键启动
├── wealth/                 理财子应用（index.html + js/ css/ lib/ data.js seed-data.js + scripts/）
├── archive/                网页版 v1、app.js.bak（拆分前单体备份）
└── tests/                  run-all.js + 10 个 *.test.js（含 dashboard）+ verify-split.mjs + 2 个浏览器入口
```
**注意**：`app.js.bak` 已移到 `archive/`，`tests/verify-split.mjs` 的 ROOT 指向上级目录。

---

## 2. 主壳模块职责与依赖链

加载顺序（index.html）：`logger.js → lib/vue.global.prod.js → rules-config.js → engine.js → lunar.js → store.js → points.js → anniversary.js → report.js → dashboard.js → app-templates.js → app-life.mixin.js → app-finance.mixin.js → app-shop.mixin.js → app-anniversary.mixin.js → app-dashboard.mixin.js → app.js`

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
dashboard.js（window.Dash）        月度仪表盘聚合纯函数（月评分/目标率/习惯率/连续/积分趋势，依赖 E/R，不碰 DOM）
   ↓
app-templates.js（window.TPL）     按段定义模板，TPL.full
   ↓
app-life / app-finance / app-shop / app-anniversary / app-dashboard .mixin.js（Life/Finance/Shop/Anni/Dash Mixin）各分区 data/computed/methods；life 完成行为时调 shop 的 award* 发分
   ↓
app.js                             Vue 应用层（mixins 合并 + 纯逻辑，template=TPL.full）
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
- app.js：`mixins:[LifeMixin,FinanceMixin,ShopMixin,AnniMixin,DashMixin]`，纯逻辑（分区/设置/备份/通用保存）；`template: window.TPL.full`。`reloadAll()` 含 `anniversaries`（导入备份后刷新）。`navGroups` 成长组顺序为 `dashboard(📊仪表盘) → goals(🎯目标) → review(🔄复盘)`。
- app-templates.js：head/today/goals/**dashboard**/review/finance/wealth/shop/tail 九段，`TPL.full` 拼接。**顶部 `main-head` 横条已整条移除**（含全局搜索框）、`pageMeta` 鸡汤文案已删、`search/searchResults/blurSearch` 已清；`tests/template.test.js` 有「不回归」断言守护。目标页进度横幅全完成时切 `.all-done` **蓝色**庆祝态（目标页统一蓝色单色系，ring-on-dark 白环 + 🎉 + 对勾弹动）。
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
- **app-dashboard.mixin.js（window.DashMixin）**：data `dashYM:E.currentMonthKey()`（**独立月份状态**，与今日 cYM/目标 gYM/复盘 mYM 互不影响）；computed `dash`（组装 store 子集调 `D.month`）、`dashEmpty`、`ptMax`（近 6 月 earned 最大值，至少 1）；methods `shiftDash(d)`、`dashH(d)`（未来 0、有打卡保底 6%、全勤 100）、`ptH(v)`、`pctText(r)`（null→「—」否则四舍五入 %）、`scoreText(v)`（null→「—」否则一位小数）、`goalBadge(g)`（done→已完成绿、partial→进行中蓝、余→未开始灰）。
- **模板 `T.dashboard`（page==='dashboard'）**：`.card.dash-card` → card-title（📊 + `.month-switch`）→ 空态 `.empty-state` → `.dash-kpi` 四卡（`.dk-score` 深蓝渐变主卡=月评分+周/目标/习惯胶囊；后三白卡=🎯目标完成率蓝条 / ✅习惯打卡率绿条 / ⭐当月积分+余额）→ 坚持情况（当前连续 hero + 本月最长/打卡天数 x/elapsed/全勤）与月评分构成（3 条 `.bar-row` + 权重）→ 整宽本月每日打卡柱（`.dash-bars`，full 深蓝/part 蓝/未打灰/未来浅灰，今天玫瑰描边）→ 本月目标明细（进行中在前，跳目标页）+ 近 6 月积分柱（当月高亮）。CSS 类前缀 `.dash-* / .dk-* / .dbar-* / .dgoal-* / .dpt-*`（全页唯一重色是 `.dk-score` 深蓝渐变，其余白卡，符合「不要特别蓝」）。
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
| `goals` | `goals` | mapList | `{ym: [{id,text,prio,note,status}]}` |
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
- 行情抓取：`wealth/scripts/fetch_data.py`（python 脚本，落到 `data.js`，已 gitignore）；`wealth/scripts/run.bat` 单独跑理财。样式 `wealth/css/style.css` 已与主壳 v4 对齐（字号/圆角/变量）。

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
- 启动：`run.bat`（可选先抓行情 + 自动开浏览器）。

---

## 6. 关键约定与坑位

| 约定 | 说明 |
|---|---|
| 规则数字唯一来源 | 主壳 `RULES` / wealth `WDRULES`，改规则不动 engine/app |
| 计算只在 engine | app.js 不写计算逻辑，只编排；report.js 也只调 engine 汇总 |
| **存储只在 store / db** | 业务代码不写 SQL、不碰 localStorage 字面量；`load/save` 保持**同步**签名 |
| **结构只在 db/schema.js** | 加表 = `TABLES` + `COLLECTIONS` + `RULES.KEYS`；有父子关系再写 `CASCADES` |
| 老数据兼容 | 「收入」分类、旧同步小节、v1 迁移、yearGoals 缺省导入、localStorage→SQLite 迁移都有兼容路径，改动必须考虑 |
| iframe 边界 | 主壳不加载 wealth 引擎；`file://` 下跨域读不到 iframe 高度，保持默认 900px |
| 本地优先 | 数据在 `db/life-system.db` + localStorage 镜像；写盘仅 Obsidian 同步/月度报告（有备份或用户主动触发） |
| **不要恢复顶部标语栏 / 全局搜索** | 用户明确要求移除（原 `main-head` 整条 + `pageMeta`） |
| **测试造数严禁写运行库** | `db/life-system.db` 对 localhost / 127.0.0.1 **全局共享、不区分浏览器源**；`Store.save` 是整表 `replace`，会软删本次没带的旧行（覆盖即软删真实数据）。浏览器端到端造数必须用 `:memory:` / 临时 db 副本 / `file://` 独立源；若误写，软删行可用 `LifeDb.restore` 复活、测试行按 id 物理删（详见 experience.md） |

### 6.1 UI 设计系统 v5（Apple Watch 取向，2026-09-29 定稿）
**改样式先改 `:root` 变量，别再写魔法数字**：

| 类别 | 取值 |
|---|---|
| 圆角四级 | `--radius-lg` 22 / `--radius-md` 14 / `--radius-sm` 10 / `--radius-pill` |
| 间距八度 | `--sp-1..8` = 4/8/12/16/20/24/32/48 |
| 字号阶梯 | `--fs-hero` clamp(48,6vw,72) / `--fs-num` 40 / `--fs-num3` 28 / `--fs-title` 17 / `--fs-body` 15.5 / `--fs-note` 13.5 |

- **信息层级**：每屏一个最大数字，主数字与辅助数字拉开 2 倍以上（今日页月评分 72px 居左，辅助 2×2 网格 28px）。
- **图标一套**：彩色 emoji + 圆底。侧边栏 🌅🎯🔄💰📈🎁🙂（28px）、卡片标题 44px、商品封面 44px、统计卡 30px。
- **选中态**：侧边栏用轻胶囊 + 左侧 3px 高亮条；理财 tab 用实色（不用渐变）。
- **颜色语义分区隔离**：主壳 红=未完成/警告；理财 iframe 内 红=上涨（股市惯例，**不改**），靠 `.wd-shell` 容器划边界。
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

- [2026-10-01] **feat(dashboard) 月度仪表盘**（成长组新增独立页，月评分 / 目标完成率 / 习惯打卡率 / 连续天数 / 积分聚合成一页，顶部切月可回看历史月）→ §1.1 / §1.4 / §2 加载顺序与依赖链 / §2.6 / §2.8
  1. 新增 `js/dashboard.js`（window.Dash 纯函数，依赖 E/R 不碰 DOM：`monthPoints/balance/pointsByMonth/habitDaily/month/isEmpty`）。**目标完成率与习惯打卡率分开两个率**，无目标/无习惯时为 `null`（显「—」）；当前月按截至今天、历史月按整月、未来月留空；当前连续用全局 `calcStreak` 不随查看月变。新增 `tests/dashboard.test.js`（37 断言）。
  2. 新增 `js/app-dashboard.mixin.js`（window.DashMixin：独立月份状态 `dashYM`、`dash/dashEmpty/ptMax`、`shiftDash/dashH/ptH/pctText/scoreText/goalBadge`）。
  3. `app-templates.js` 新增 `T.dashboard`（TPL 由八段变九段，`T.full` 在 goals 与 review 之间插入）；`app.js` navGroups 成长组首位加 `dashboard(📊仪表盘)`、mixins 末尾加 DashMixin；`index.html` 在 report.js 后插 dashboard.js、app-anniversary.mixin 后插 app-dashboard.mixin；`style.css` 追加 `.dash-*/.dk-*/.dbar-*/.dgoal-*/.dpt-*`（唯一重色 `.dk-score` 深蓝渐变主卡，其余白卡，响应式 980/720px）。
  4. **专注时长本期不做**（项目尚无番茄/专注模块，页面不留占位灰卡，未来做番茄钟时再加）。全量 10 套件 + verify-split 全绿；浏览器端到端（丰富态数值 + 真实数据 null 边界）实测通过。
  5. 测试期间曾误将造数整表 `save` 进共享运行库导致真实数据被软删，已用 `LifeDb.restore` + 按 id 物理删测试行完整恢复（教训见 §6 红线与 experience.md）。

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
