# 生活系统（LifeOS）架构说明

> 本文按当前源码整体重写（2026-12-23），描述「代码现在长什么样」。
> 源码是最终事实标准；本文与源码冲突时以源码为准，并回改本文。
> 页面级细节见 `.agent/knowledge/`，需求边界见 `docs/REQUIREMENTS.md`，AI 接入见 `docs/AI-BRIDGE.md`。

---

## 1. 系统定位与设计原则

生活系统是一个**单机运行的个人生活管理 Web 应用**：把行动任务、习惯打卡、周/月复盘、健康记录、理财台账、数据分析、积分奖励和设置收在同一个本地页面里。默认通过 `node server.js` 启动，浏览器访问 `http://127.0.0.1:8848/`；也可以直接双击 `index.html` 以文件模式打开（数据降级到浏览器 localStorage）。

设计原则：

1. **零构建、零前端打包**。没有 webpack/vite，`index.html` 用 `<script>` 按固定顺序直接加载 `js/` 下的文件；前端唯一第三方运行时是本地的 Vue 3 生产版（`lib/vue.global.prod.js`）。
2. **后端零第三方 npm 依赖**。`server.js`、`db/index.js` 等只用 Node 内置模块（`node:http`、`node:sqlite`、`node:crypto`、`node:fs` 等）和项目内文件，不需要 `npm install`。
3. **纯函数领域层 + 薄 UI**。`js/domain/` 下的引擎不碰 DOM、Vue 和网络，浏览器、Node 测试、MCP Server、命令行脚本共用同一套规则与算法。
4. **规则数字单一来源**。生活规则只写在 `js/core/rules-config.js`（`RULES`），理财阈值只写在 `js/core/wealth-rules-config.js`（`WDRULES`），领域代码不出现魔法数字。
5. **视觉变量单一来源**。颜色、圆角、阴影、间距等只定义在 `css/tokens.css`，其余样式表只引用变量。
6. **本机优先、无账号体系**。服务默认只绑 `127.0.0.1`，安全模型是「本机用户即所有者」，不做多用户和鉴权。
7. **数据双模式**。服务模式用 SQLite 持久化，内存镜像 + localStorage 镜像做缓存与离线兜底；文件模式降级为纯 localStorage。理财子系统是独立的 `wd_*` localStorage 命名空间，不进主库。
8. **可测试**。`tests/run-all.js` 统一执行 47 个测试项，覆盖模块契约、领域纯函数、存储、服务端、UI 交互、MCP 与 AI 桥接；另有两个浏览器自检页。

---

## 2. 总体分层

```
浏览器（index.html，零构建，按固定顺序加载）
├─ 视图层  js/ui/templates/*.js   14 个模板文件，拼出 window.TPL 字符串
│          js/ui/app.js            Vue 根实例（data/computed/methods、7 个 mixin、路由）
│          js/ui/app-*.mixin.js    7 个 mixin（life/review/finance/shop/anniversary/dashboard/health）
│          js/ui/wealth-panel.js  理财子组件 <wealth-panel />（主壳内联，非 iframe）
│          js/ui/icons.js          <ui-icon> 线性图标组件
├─ 领域层  js/domain/*.js         纯函数引擎（11 个模块，见 §4）
├─ 规则层  js/core/rules-config.js          RULES（生活规则 + SCHEMA_VERSION）
│          js/core/wealth-rules-config.js  WDRULES（理财阈值，与 RULES 隔离）
├─ 数据层  js/data/store.js       主 Store：内存镜像 + localStorage 镜像 + HTTP 同步
│          js/data/wealth-*.js    理财子系统：WDStore / WDData / 行情快照 / 示例种子
└─ 基础层  js/core/modules.js     LS 模块注册表（依赖声明与依赖图）
           js/core/logger.js      日志
           lib/vue.global.prod.js Vue 3
           css/tokens.css + 01–14 编号样式 + wealth.css（共 16 个 CSS）

        │  服务模式：fetch /api/*（JSON）
        ▼
本机服务  server.js               HTTP 服务：静态资源 + API 路由 + 安全约束；单实例探测、优雅退出、后台定时调度
├─ db/index.js                    LifeDb：node:sqlite 封装、迁移、软删、备份、审计
├─ db/schema.js                   SCHEMA_VERSION=22、COLLECTIONS、建表 DDL、迁移与列升级
├─ server-sync.js                 Obsidian 月度收支 Markdown 渲染纯函数
├─ tools/service-log.js           运行日志落盘层（按天轮转、保留天数清理、零依赖）
├─ tools/service-jobs.js          后台调度器：每日快照 / 行情抓取 / 提醒判定与去重落盘
├─ tools/reminder-engine.js       提醒计划纯函数（到点 / 提前窗口 / 去重键，零 IO）
├─ tools/toast.js                 Windows 系统通知发送与脚本构建（可 dry）
└─ db/service-state.json          后台任务状态（快照 / 行情 / 已弹通知记录，gitignore）

旁路（可选）
├─ mcp/                           stdio MCP Server：经 HTTP 调本机服务，1 读 + 10 写工具
└─ tools/                         weekly-brief / agent-brief / ai-providers / fetch_wealth_market 等脚本；
                                   service-install/run/watchdog/uninstall.ps1（Windows 计划任务自启与看门狗）
```

两种运行形态：

- **服务模式（推荐）**：`node server.js`（或双击 `启动生活系统.bat`）。`server.js` 同时托管静态文件和 `/api/*`，数据落在 `db/life-system.db`（启动时自动建库建表）。
- **文件模式（降级）**：直接用浏览器打开 `index.html`（`file://`）。`Store.boot()` 探测不到 `/api/health`，进入 `local` 模式，所有数据存浏览器 localStorage，无多标签同步、无服务端备份。

---

## 3. 前端主壳与页面渲染

### 3.1 加载顺序（以 `index.html` 实际引用为准）

**CSS（17 个，顺序固定）**：

```
tokens → 01-base → 02-layout → 03-dashboard → 04-icons → 05-health
→ 06-action-center → 07-skin → 08-ac-deck → 09-review-rubric
→ 10-health-report → 11-wealth-desk → 12-data-bento → 13-rewards-showcase
→ 14-settings-ops → 15-plan-b → wealth
```

**JS（顺序固定，顺序即依赖顺序）**：

```
core/modules → core/logger → lib/vue → core/rules-config
→ domain/schedule-engine → domain/engine → domain/lunar → data/store
→ domain/tasks → domain/points → domain/anniversary → domain/holiday
→ domain/report → domain/dashboard → domain/health-engine
→ core/wealth-rules-config → domain/wealth-engine → data/wealth-store
→ data/wealth-market → data/wealth-loader → data/wealth-seed
→ ui/icons
→ ui/templates/_base → head → action-center → today → countdown → recurring
   → dashboard → review → wealth → wealth-panel → health → shop → tail → _full
→ ui/app-life.mixin → app-review.mixin → app-finance.mixin → app-shop.mixin
   → app-anniversary.mixin → app-dashboard.mixin → app-health.mixin
→ ui/wealth-panel → ui/app
```

`js/core/modules.js` 提供 `LS.register(name, deps, factory)` 模块注册表；每个 `js/` 模块都登记自己的依赖。`tests/deps.test.js` 校验模块身份、悬空依赖、依赖成环和重名；`tests/template.test.js` 校验 `index.html` 引用的模板文件与磁盘文件一一对应、`_base.js` 最先、`_full.js` 最后、所有本地 `src/href` 真实存在、7 个 mixin 全部被加载。

### 3.2 渲染链

1. 14 个模板文件按顺序执行，把 HTML 片段挂到全局 `window.TPL`（`_base.js` 初始化对象，`_full.js` 拼接出完整模板 `TPL.full`）。
2. `js/ui/app.js` 创建 Vue 根实例：`template: TPL.full`，`data()` 声明页面状态，`computed`/`methods` 承载派生值与操作，`mixins` 引入 7 个 mixin；`WealthPanel` 通过根实例 `components` 注册，`ui-icon` 在挂载前用 `app.component("ui-icon", ...)` 全局注册。
3. `Store.boot()` 完成数据装载（服务模式拉 `/api/db/all`，文件模式读 localStorage）后，根实例 `mount('#app')`。
4. 模板里的 `{{ }}`、`v-if`、`@click` 全部绑定到根实例及其 mixin 的状态和方法；mixin 与 app.js 共享同一个 Vue 实例，不是独立组件。

**7 个 mixin 的职责**：

| Mixin | 全局名 | 主要负责 |
|---|---|---|
| `app-life.mixin.js` | `LifeMixin` | 习惯打卡、本月/年度目标、年度热力图、月度概览图表 |
| `app-review.mixin.js` | `ReviewMixin` | 周复盘、月总结、评分趋势、生活趣事 |
| `app-finance.mixin.js` | `FinanceMixin` | 复盘页收支卡：记账、预算、明细、Obsidian 同步 |
| `app-shop.mixin.js` | `ShopMixin` | 积分商城、兑换与撤销、默认商品 |
| `app-anniversary.mixin.js` | `AnniMixin` | 生日/纪念日/倒数日展示与增删 |
| `app-dashboard.mixin.js` | `DashMixin` | 数据分析页的月度仪表盘聚合；`bentoWorkoutHeat` 年度训练热力图（数据来自 `Health.heatmap`，依赖 `domain.health`） |
| `app-health.mixin.js` | `HealthMixin` | 健康页：体重、训练、体检、伤病；AI 体型提示词工坊（围度档案、四段提示词复制、AI 回复存档 bodyReports） |

**理财子组件**：`js/ui/wealth-panel.js` 是主壳内的 Vue 子组件 `<wealth-panel />`（不是 iframe、不是独立页面），自带 `data/computed/methods`，内部三个 tab：`dash` 仪表盘、`records` 评分台账、`settings` 设置。它读写独立的 `wd_*` localStorage（见 §5.1），不写主 SQLite。

**图标**：`js/ui/icons.js` 注册 `<ui-icon name="..." />` 组件，侧栏和按钮统一使用线性图标名（如 `zap`、`heart`、`trending-up`），不再用 emoji 当导航图标。

### 3.3 路由与侧栏结构

前端**没有使用 vue-router**，只有一个根实例和一个 `this.page` 字符串：`goPage(key)` 统一切换页面，模板内用 `v-if="page==='xxx'"` 渲染对应区块。旧入口 `tasks` 会被重定向到 `action-center`（任务工作台已并入行动中心）；设置页 `mine` 是嵌入主区的普通页面，不是弹层。

**侧栏固定 7 个一级页**（`app.js` 的 `navGroups`，顺序即展示顺序）：

| 顺序 | 页面 | `page` 值 | 图标 | 说明 |
|---|---|---|---|---|
| 1 | 行动中心 | `action-center` | `zap` | 默认页；列表/看板/日历三视图 |
| 2 | 复盘 | `review` | `clipboard-list` | 周复盘、月总结、收支卡、趣事 |
| 3 | 健康 | `health` | `heart` | 体重/训练/体检/伤病 |
| 4 | 理财 | `wealth` | `trending-up` | 内联 `<wealth-panel />` |
| 5 | 数据分析 | `dashboard` | `chart-column` | 月度仪表盘 |
| 6 | 奖励 | `shop` | `gift` | 积分商城 |
| 7 | 设置 | `mine` | `settings` | 嵌入页：备份、诊断、主题、日志、迁移 |

**3 个二级页**（从页面内跳转，不在侧栏）：

- `today` 今日：行动中心内部的今日主舱视图；
- `countdown` 倒数日：行动中心右列大卡进入，展示纪念日/生日倒计时；
- `recurring` 周期任务总览：行动中心列表视图「周期总览」按钮进入。

**行动中心内部三视图**（`taskMode`）：`list` 列表、`board` 看板（任务卡片 + 彩色习惯卡片，支持拖拽）、`calendar` 日历（月历网格、节假日/调休徽标、倒数日胶囊、快捷添加）。任务详情通过右侧抽屉（`ac-drawer`）展示周期排程、完成历史、提醒、结束重复和单次例外。

侧栏自上而下为：品牌区（`sb-brand`）→ 导航组（`sb-nav`，由 `navGroups` 渲染）→ 主题切换（`sb-theme`）→ 导出本地备份（`sb-backup`）→ 保存状态与数据来源提示（`sb-status`，含「保存中/已保存/仅保存在当前浏览器/保存失败重试」）。

---

## 4. 领域层（`js/domain/`，纯函数）

领域层全部以 UMD 方式挂到 `window`（浏览器），Node 下通过 `require` 兜底加载，可直接被测试、`tools/` 脚本和 MCP 复用。依赖方向是：`rules-config` → 底层日期/农历 → 业务引擎 → UI。

| 模块 | 职责 | 依赖 |
|---|---|---|
| `schedule-engine.js` | 无依赖的 UTC 日期原语：`ymdOfDate`、`parseYmd`、`daysInMonth`、`isValidYmd`、`weekStartOf`、`weekdayMon1`（周一=1）、`daysBetween`、`shiftDateDays` 等；同时是排程判定的共享底座 | 无 |
| `lunar.js` | 1900–2100 农历转公历（位编码历表 + 经典偏移算法），供农历生日/纪念日换算 | 无 |
| `engine.js` | 生活系统核心纯函数：日期与 ISO 周键、习惯打卡率与强度分（指数平滑）、月评分、连续天数、目标/统计约束；日期函数转发到 `ScheduleEngine` | `RULES`、`ScheduleEngine` |
| `tasks.js` | 任务排程与完成汇总：10 种周期类型（`none/daily/everyN/weekly/weeklyOn/monthly/weeklyDays/monthlyWeekday/yearly/lunarYearly`）、排程参数校验、单次/周期完成态、`skip/move/clear` 单次例外、`end_date` 结束重复、任务完成统计、子任务清单 `checklist`（`checklistAdd/Toggle/Rename/Remove/Replace`、`checklistItems/Summary`、`checklistFieldError`） | `RULES`、`ScheduleEngine`、`Lunar`（懒加载） |
| `points.js` | 积分系统：只奖不罚、`source+ref` 幂等加分、任务/习惯/健康积分、里程碑、月度结算、兑换扣减、默认商城商品 | `Engine`、`RULES`、`Tasks`（懒加载） |
| `anniversary.js` | 生日/纪念日/特别日子：下次发生日、倒计时、近 N 天提醒（默认提前 5 天）、年龄/周年、排序与增删校验 | `Lunar` |
| `holiday.js` | 中国法定节假日与调休上班表（当前收录 2026、2027，官方公布后才补）：`isHoliday`、`isMakeupWorkday`、`isRestDay` | 无（表内数据） |
| `report.js` | 月度复盘 Markdown 生成器：汇总当月周评分/周复盘/目标/习惯/任务/财务/趣事，输出五块事实 + 供 AI 评判的指令模板 | `Engine`、`RULES`、`Tasks` |
| `dashboard.js` | 月度仪表盘聚合：目标完成率、习惯应打卡率与强度分、任务完成汇总、积分收支、财务摘要；空结构与非法月份有兜底 | `Engine`、`RULES`、`Tasks` |
| `health-engine.js` | 健康页纯函数：体重/BMI 清洗与曲线、训练周目标（默认每周 3 次）、体检指标、伤病复发统计、训练年度热力图 `heatmap`（2026-12-29 起被数据分析页「年度训练」卡消费）；空值回 `null` 不回 0；AI 体型提示词（`DIM_FIELDS / DIM_MAX / normDims / dimFilledCount / latestMetricField / buildBodyPrompts`，本地拼四段提示词，不调模型） | `Engine`、`RULES.HEALTH` |
| `wealth-engine.js` | 理财规则引擎：红利低波年线档位、纳指 100 估值定投、创业板指、六维绿灯、仓位与评分等；阈值全部来自 `WDRULES`，与生活 `RULES` 隔离 | `WDRULES`（缺省回退 `RULES` 但不混用） |

补充说明：

- `tasks.js` 内部保留历史函数名（如 `weekdayOf`、`shiftDateDays`），实现全部转发到 `schedule-engine.js`，保证浏览器与 Node、任务侧与习惯侧的日期口径一致。
- `wealth-engine.js` 不依赖 Vue，可在 Node 下单测（`tests/hc2-data-wealth-engine.test.js`）。
- 领域层不直接读写存储；入参是 Store 里的数组/对象，出参直接喂模板。

---

## 5. 数据层：双模式、保存、并发与同步

### 5.1 两种运行模式

- **服务模式（`mode='db'`）**：`Store.boot()` 先探测 `GET /api/health`，成功后 `GET /api/db/all` 把全部集合灌入内存镜像；之后写操作走 `POST /api/db/{collection}`，由服务端写 SQLite。
- **降级模式（`mode='local'`）**：`file://` 打开或服务不可用时，全部数据读写浏览器 localStorage（`ls_` 前缀），无服务端并发保护。
- **一次性迁移**：服务模式首次启动且 SQLite 库为空、localStorage 有旧数据时，`Store` 把 localStorage 数据一次性导入库（`migrateLocalOnce`），成功后写迁移标记；库中已有数据时不覆盖。
- **理财子系统例外**：`WDStore`（`js/data/wealth-store.js`）始终使用 6 个 `wd_*` localStorage 键（`wd_settings/wd_positions/wd_trades/wd_scores/wd_meta/wd_manual`），不进主 SQLite；`wealth-loader.js` 把自动行情（`wealth-market.js` 的 `MARKET_DATA`）与手填数据合并，`wealth-seed.js` 提供首次打开的虚构演示持仓。

### 5.2 内存镜像与落库机制

- `Store.cache` 保存各集合的内存数组；`save(col, rows)` 先更新内存镜像并写一份 localStorage 镜像（服务模式也写，作为离线缓存），再把集合名放入 `dirty` 集合。
- **400ms 防抖合并**：同一集合的连续保存合并为一次请求；每个集合有串行写队列（`writeKey`），避免请求乱序。
- **乐观锁**：服务端每个集合在 `schema_meta` 表存 `rev:<collection>` 版本号；前端写请求带 `baseRev`，服务端事务内比对，不一致返回 `409 {ok:false, code:'stale', key, rev, value}`（`rev` 是服务端最新版本，`value` 是最新集合内容）。
- **409 处理**：前端用响应里的 `value` 覆盖本地缓存（`applyStale`），后续保存按新 `baseRev` 重试；仍失败则进入指数退避重试（1.5s × 2^(n-1)，上限 30s），期间 UI 可继续操作。
- **卸载兜底**：请求体超过约 60KB（UTF-8）时用 `navigator.sendBeacon(..., {keepalive:true})` 发送，避免页面关闭时 `fetch` 被中断；`beforeunload`、`pagehide`、`visibilitychange` 都会触发 flush，另有 10 秒定时 flush。
- **保存状态**：`saveState` 回调向外暴露 `saving / saved / failed / local`，侧栏状态条据此显示「保存中…/已保存/仅保存在当前浏览器/保存失败（可重试）」。

### 5.3 多标签同步

- 服务端只在数据实际变化时递增集合 `rev`，级联集合（如任务变化带动 `taskLogs`）一起 bump。
- 同机多个浏览器标签通过 `BroadcastChannel('life-system-sync')` 广播变更集合；收到通知后若本地 `rev` 落后则拉取该集合。
- 页面重新可见（`visibilitychange`）时调用 `syncRevs` 全量比对版本，防止广播丢失造成的漏同步。
- 服务端写操作在 `db/index.js` 的事务中完成，软删、恢复、级联删除与审计写入同事务提交。

### 5.4 SQLite 运行参数、备份与恢复加固（2026-12-26，L-026）

`db/index.js` 的 `LifeDb.open()` 顺序固定：

1. `PRAGMA busy_timeout = 5000`（必须最前：普通读写撞锁等 5 秒，而不是立刻 `SQLITE_BUSY`）；
2. `PRAGMA journal_mode = WAL`：delete→WAL 的模式切换要拿独占锁，撞写锁时 **busy_timeout 不生效**，因此做 25 次 ×200ms 显式重试；最终仍失败则 `warn` 并沿用旧 journal 模式，不阻塞启动（下次 open 再试）；
3. WAL 生效时 `PRAGMA synchronous = NORMAL`（delete 模式不动，保留默认 FULL）；
4. `PRAGMA foreign_keys = ON`，再建表 / 迁移；迁移失败关闭坏连接并抛出。

`close()` 幂等：先 `PRAGMA wal_checkpoint(TRUNCATE)` 再关库，正常退出不残留 `-wal/-shm` sidecar。`backupTo()` 仍走 node:sqlite 在线 backup API（WAL 下是一致快照），并补目标目录创建。

`tools/db-backup.js`：

- `integrity(dbPath)` 用**可写连接** + `busy_timeout` 跑 `integrity_check` 并顺带 checkpoint（只读打开 WAL 会遗留 sidecar）；可写连接打不开（只读介质 / 权限）才退回 `file:<uri>?immutable=1` 只读 URI；`backupDatabase()` 连接同样带 busy_timeout。
- `restoreDatabase(backupPath, targetPath)`：覆盖前先用「开连接 → `wal_checkpoint(TRUNCATE)` → 关 → 拷主文件」生成一致的 `.before-restore-<时间戳>` guard（checkpoint 撞 busy 时中止，不动目标库）；覆盖前 `removeSidecars` 删旧 `-wal/-shm`（删不掉中止）→ 拷源备份 → `integrity` 校验 → 再清 sidecar；任何失败用 guard 回滚并清 sidecar（回滚本身失败会把两个错误一起抛出）。
- 导出新增 `removeSidecars(dbPath)`、`checkpointWal(db)`。

---

## 6. 集合与 Schema 演进

### 6.1 版本、迁移与软删

- **`SCHEMA_VERSION = 20`**（`db/schema.js`；19→20 为 `habits.checklist` 习惯子任务列）；`RULES.SCHEMA_VERSION` 必须与之相等，由 `tests/consistency.test.js` 守门。
- 启动时 `ensureSchema()`：先 `CREATE TABLE IF NOT EXISTS` 建表，再按版本顺序执行 `MIGRATIONS`（v1→v22），随后用 `COLUMN_UPGRADES` 给老表幂等补列（`ALTER TABLE ADD COLUMN`），最后写 `schema_meta`。
- **加字段三处齐改**：建表 DDL、`COLLECTIONS.cols`、`COLUMN_UPGRADES`，并升 `SCHEMA_VERSION`（仓库 SOP-8）。
- **软删生命周期**：业务表都有 `deleted_at`（`NULL` 表示存活）。删除走 `softDelete`（写 `deleted_at` + 审计），可 `restore` 恢复；`purge` 物理清除并处理级联，需显式调用。
- **审计与元数据**：`audit_log` 记录写、删、恢复、导入、备份等操作；`record_metadata` 记录集合级元数据（如导入来源）。

### 6.2 集合一览（27 个业务集合 = 27 张业务表；另 3 张基础设施表，共 30 张物理表）

`COLLECTIONS` 定义 27 个集合键；`RULES.KEYS` 是「集合键 → `ls_` localStorage 键」的映射，含其中 26 个集合（`aiReviews` 由脚本独占，不在该映射内）。

| 领域 | 集合键 → 表名 | 用途 |
|---|---|---|
| 习惯与打卡 | `habits` → `habits`；`habitLogs` → `habit_logs` | 习惯定义与每日打卡记录 |
| 目标 | `goals` → `goals`；`yearGoals` → `year_goals` | 本月目标与年度目标 |
| 行动与任务 | `actions` → `actions`；`taskLists` → `task_lists`；`tasks` → `tasks`；`taskLogs` → `task_logs` | 快速行动、任务清单、任务（含周期排程）、任务完成日志 |
| 复盘 | `weekScores` → `week_scores`；`weekSummaries` → `week_summaries`；`monthSummaries` → `month_summaries` | 周评分、周复盘原文、月总结 |
| 生活趣事 | `funEvents` → `fun_events` | 生活趣事记录 |
| 财务 | `transactions` → `transactions`；`budgets` → `budgets`；`financeSummaries` → `finance_summaries`；`financeReviews` → `finance_reviews` | 大额收支、月预算、月度总账、大额支出价值评价 |
| 积分与奖励 | `pointLogs` → `point_logs`；`shopItems` → `shop_items`；`redemptions` → `redemptions` | 积分流水、商城商品、兑换记录 |
| 纪念日 | `anniversaries` → `anniversaries` | 生日/纪念日/特别日子（含农历标记） |
| 健康 | `bodyMetrics` → `body_metrics`；`workouts` → `workouts`；`bodyChecks` → `body_checks`；`injuries` → `injuries`；`bodyReports` → `body_reports` | 体重体脂等身体数据、训练记录、体检指标、伤病复发、AI 体型报告存档（2026-12-29 v22） |
| AI | `aiReviews` → `ai_reviews` | 周评记录，仅 `tools/weekly-brief.js`、`tools/agent-brief.js` 读写，前端不碰 |
| 设置 | `settings` → `settings` | 键值表，存主题、规则开关、备份与同步配置等 |

基础设施表：`record_metadata`（集合元数据）、`audit_log`（操作审计）、`schema_meta`（schema 版本与各集合 `rev`）。

---

## 7. 服务端 API 清单（`server.js`，默认 `127.0.0.1:8848`，端口可用 `PORT` 环境变量覆盖）

统一返回 JSON：成功 `{ok:true, ...}`，失败通常为 `{ok:false, msg:'...'}`，并发冲突等场景另带 `code`/`rev` 等字段（如 409 的 `code:'stale'`）。所有非 GET 的 `/api/*` 请求都校验本机 Host 与同源 Origin（见 §9）。

| 类别 | 方法与路径 | 说明 |
|---|---|---|
| 健康检查 | `GET /api/health` | 服务存活、schema 版本、数据库状态 |
| 优雅关闭 | `POST /api/shutdown` | 仅本机：Host 必须本机、有跨域 Origin 一律 403；返回 `{ok:true,msg:"正在关闭服务"}` 后异步走与 SIGINT/SIGTERM 同一条 `shutdown()` 链（停调度器 → 关 HTTP → `db.close()` checkpoint → exit 0）；供托盘「重启服务」与卸载脚本 `-StopServer` 调用。单独 `createServer` 测试时 `requestShutdown` 为空操作 |
| 库读写 | `GET /api/db/all` | 一次性拉取全部集合（前端启动用） |
|  | `GET /api/db/revs` | 批量获取各集合当前 `rev` |
|  | `GET /api/db/{collection}` | 读单个集合（含软删过滤参数） |
|  | `POST /api/db/{collection}` | 批量 upsert 单集合；body 带 `baseRev` 做乐观锁，冲突返回 409 |
|  | `GET /api/db/stats` | 各集合存活/软删条数、库文件与版本 |
|  | `GET /api/db/diagnose` | 数据库诊断信息 |
|  | `GET /api/db/metadata?collection=` | 集合级元数据 |
| 备份恢复 | `GET /api/db/backups` | 备份文件列表（快照与恢复前保护备份） |
|  | `POST /api/db/backup` | 手动备份；保留份数 1–20，默认 5 |
|  | `POST /api/db/restore-file` | 从 `db/backups/` 内文件恢复；文件名白名单 + SQLite 完整性校验 |
| 导入与软删 | `POST /api/db/import` | 整库 JSON 导入，先校验再事务写入 |
|  | `POST /api/db/soft-delete` | 按 `{collection, ids}` 软删 |
|  | `POST /api/db/restore` | 恢复软删记录 |
|  | `POST /api/db/purge` | 物理清除（含级联），需显式调用 |
| 报表 | `POST /api/report/{YYYY-MM}` | 接收前端生成的月度复盘 Markdown，写入设置中配置的 Obsidian 月度记录目录（`{ym}月度复盘报告.md`，内容上限 20000 字符，目录必须存在） |
| 收支同步 | `GET /api/finance/{YYYY-MM}` | 检查配置目录下 `{ym}月度收支.md` 是否存在及文件大小（同步前摘要） |
|  | `POST /api/finance/{YYYY-MM}` | 由 `server-sync.js` 渲染「生活系统同步」小节，整段替换进 Obsidian 月度 md；写前备份到 `.备份/` |

补充：

- **导出没有服务端端点**：前端 `Store.exportAll()` 直接在浏览器生成 JSON 下载；服务端备份由 `POST /api/db/backup` 写 `db/backups/`。
- **每日快照由后台调度器负责**：当天还没有 `.bak-` 快照时存一份，默认保留 7 份；跨天后下一次心跳（≤30 秒）补出新一天的快照，失败只记日志、隔 1 小时再试。原来 `listen` 回调里那次同步 `ensureDailyBackup` 已移到调度器首轮 tick。
- `server-sync.js` 是从 `server.js` 抽出的纯函数层（`updateMd` 等），只负责 Markdown 文本渲染与小节替换，不碰 IO 和 HTTP，可独立单测。

### 7.1 启动、单实例与退出

- **命令行参数**：`node server.js [--no-open]`；`parseArgs(argv) -> {noOpen}`。`--no-open` 不自动打开浏览器（Windows 默认仍 `start` 打开）。
- **单实例探测**：启动前 `probeHealth(port, timeoutMs=800)` 请求 `GET http://127.0.0.1:<port>/api/health`；仅当 HTTP 200 且 JSON `{ok:true, app:"life-system-server"}` 判为已有实例 → 打印「生活系统已在运行（…），本次启动直接退出。」，退出码 0。连接拒绝 / 超时 / 端口上是别的应用都继续启动。
- **端口不再顺延**：只监听指定端口；`EADDRINUSE` 打印中文报错（含端口号、提示服务未启动）并退出码 1；其他 listen 错误同样记日志、退出码 1。旧的「8848 被占用自动顺延 8849–8853」已取消。
- **优雅退出**：SIGINT/SIGTERM 只处理一次 → 跑可选 `beforeExit`（停调度器）→ 关空闲连接 → `server.close()` → `db.close()`（先 `wal_checkpoint(TRUNCATE)`）→ exit 0；3 秒兜底 `closeAllConnections` 强关。`uncaughtException` / `unhandledRejection` 写日志后 exit 1（让看门狗能拉起）。可测导出 `shutdown({server, db, exit, log, beforeExit})`，返回只执行一次的处理器；`server.requestShutdown` 由 `listen()` 挂到 onExit，`POST /api/shutdown` 复用同一条链。
- **运行日志**：`tools/service-log.js`（零依赖）按本地日期写 `<项目根>/logs/server-YYYY-MM-DD.log`，行格式 `[YYYY-MM-DD HH:mm:ss] [info|warn|error] 文本`；`console.log/info/warn/error` 先落盘再照常输出到 stdout/stderr；跨天自动切文件；启动与跨天时按保留天数（默认 14，合法 1–365）清掉更早的 `server-*.log`，不删其它文件；写盘失败不崩服务。只在 `require.main === module` 的启动路径里 `initServiceLog`，被 require 时不挂 console hook。导出 `initServiceLog / createLogger / pruneOldLogs / logFileName / normalizeKeepDays`。
- **环境变量（测试 / 运维）**：`PORT`（默认 8848）、`LIFE_LOG_DIR`（默认 `<项目根>/logs`）、`LIFE_LOG_KEEP_DAYS`（默认 14，非法回落 14）、`LIFE_DB_PATH`（默认 `<项目根>/db/life-system.db`）；后台任务相关：`LIFE_JOBS`（`off` 关闭后台定时任务，测试用）、`LIFE_STATE_FILE`（状态文件路径，默认 `<DB 目录>/service-state.json`）、`LIFE_TICK_MS`（心跳间隔毫秒，默认 30000）、`LIFE_WEALTH_FETCH_AT`（行情抓取时间 `HH:MM`，默认 `09:05`）、`LIFE_WEALTH_TIMEOUT_MS`（行情抓取超时毫秒，默认 60000）、`LIFE_PYTHON`（解释器，默认 win `python` / 其他 `python3`）、`LIFE_WEALTH_SCRIPT`（行情脚本路径，默认 `tools/fetch_wealth_market.py`）、`LIFE_NO_TOAST=1`（不发系统通知，dry 用）。
- **server.js 导出**：`createServer / listen / readBody / monthFile / reportFile`，本轮新增 `parseArgs / probeHealth / shutdown`，并转导出 `initServiceLog / pruneOldLogs / logFileName`；后台任务相关新增导出 `STATE_FILE / ensureDailyBackup / listDatabaseBackups / localDate / hasTodaySnapshot`。`shutdown({server, db, exit, log, beforeExit})` 的 `beforeExit` 是可选回调，关服务前先跑一次（用于停调度器），重复调用不重复执行。

### 7.2 Windows 自启、看门狗、托盘与桌面入口（`tools/service-*.ps1` / `*.vbs`，零第三方）

只用系统自带计划任务 + PowerShell + WinForms，脚本 UTF-8 带 BOM，兼容 PowerShell 5.1 与 7。所有计划任务动作统一经 `tools/service-hidden.vbs` 隐藏包装：`wscript.exe //B //Nologo service-hidden.vbs "<exe>" [args...]` → `WScript.Shell.Run(cmd, 0, True)` 隐藏创建并等待、退出码透传；按空格 / `&` / 括号 / `^%!` 自动加引号。

- `service-install.ps1`：参数 `-TaskPrefix`（默认 `LifeSystem`）、`-NodePath`（默认取 PATH 里的 `node`，跳过 agent 沙箱 `sandbox_runtime` 候选；再回落 `%ProgramFiles%\nodejs\node.exe`、`D:\nodejs\node.exe`，找不到退出 1）、`-Root`（默认脚本上一级 = 项目根）、`-Port`（默认 8848）、`-SkipTray`（默认装托盘，加此开关跳过）。登记三条当前用户任务：
  - `<prefix>-Server`：AtLogOn 经 VBS 隐藏跑 `service-run.ps1`（前台 `& $NodePath server.js --no-open`，退出码原样传出），不限时、MultipleInstances IgnoreNew，失败重启 3 次 / 间隔 1 分钟，StartWhenAvailable，电池允许；
  - `<prefix>-Watchdog`：AtLogOn + 每 1 分钟重复，经 VBS 隐藏跑 `service-watchdog.ps1`，限时 1 分钟；
  - `<prefix>-Tray`：登录触发的常驻托盘 `service-tray.ps1`（Interactive、Hidden、ExecutionTimeLimit 0、IgnoreNew、电池不中断）。
  先反注册旧任务再 `Register-ScheduledTask -Force`，可重复执行；安装不自动启动服务、不杀现有进程。
- `service-watchdog.ps1`：参数 `-TaskPrefix`（默认 `LifeSystem`，安装脚本透传）、`-Root -NodePath -Port`；探测 `http://127.0.0.1:<port>/api/health`（超时 3 秒，响应含 `life-system-server` 才算本服务），不通时**优先 `Start-ScheduledTask <prefix>-Server`**（与托盘重启同路径，靠任务 IgnoreNew 去重，避免两边抢起双 node），任务不存在 / 失败才回退 `Start-Process node -WindowStyle Hidden`（`-FilePath` + 数组 `-ArgumentList`，避开 PS5.1 卡 30 秒的坑，跳过 sandbox_runtime node）；恢复日志带 PID 与拉起方式（scheduled-task / direct-node）。`logs\watchdog.log` 超 1MB 滚动 `watchdog.log.old`，`logs\watchdog.lock`（60 秒内视为在跑）防并发，脚本始终 exit 0；端口被别的程序占着时只试一次不循环。
- `service-tray.ps1`：WinForms `NotifyIcon`（`assets\life-system.ico`，提示「生活系统」，双击=打开应用）。菜单：打开应用 / 立即备份（`POST /api/db/backup {"keep":5}`，15s 超时）/ 重启服务（先 `POST /api/shutdown` 优雅停止，仅确认本服务；轮询 5s，失败回退强杀 → 等端口释放 → `Start-ScheduledTask <prefix>-Server`，无任务则隐藏直启 → 10s 等 health）/ 查看日志 / 退出托盘；气泡提示 + `logs/tray.log`；互斥锁 `Local\LifeSystemTrayMutex-$Port`；`-Action backup|restart|open` 无界面单次模式；异常只写日志不弹窗。
- `service-uninstall.ps1`：参数 `-TaskPrefix`、`-Root`（默认脚本上级）、`-Port`、`[switch]$StopServer`、`[switch]$KeepTray`。反注册 Server / Watchdog / Tray 三条（`-KeepTray` 保留托盘）；停托盘只杀命令行同时匹配 `service-tray.ps1` + 本 Root + 本 TaskPrefix 的进程（不误杀别的前缀 / 别的工作区）；`-StopServer` 先 `POST /api/shutdown` 优雅停止（仅对 health 含 `life-system-server` 且命令行含 `server.js` 的 node，轮询最多约 5s；失败 / 旧版 404/405 / 非本服务才回退 `Stop-Process -Force`）。幂等、未安装退出 0。
- `open-app.ps1`：应用窗口入口。探活 `/api/health`（响应含 `life-system-server`）→ 不通优先 `Start-ScheduledTask <prefix>-Server`，否则隐藏直启 node（同上避开 PS5.1 坑）→ 最多轮询 15s / 0.4s；优先 Edge 再 Chrome，以 `--app=http://127.0.0.1:<port>/` 开独立窗口，都没有回退默认浏览器；`-DryRun` 只打印；互斥锁 `Local\LifeSystemOpenAppMutex-$Port`；日志 `logs/app-launcher.log`；错误只写日志。
- `install-app-shortcut.ps1`：幂等重建桌面快捷方式（默认 `[Environment]::GetFolderPath('Desktop')\生活系统.lnk`，本机解析为 `D:\桌面\生活系统.lnk`；参数 `-Root -ShortcutPath -Port -TaskPrefix -NodePath -Remove`）。目标 `C:\Windows\System32\wscript.exe`，参数走 `service-hidden.vbs` → `open-app.ps1`（双击不闪黑窗），图标 `<root>\assets\life-system.ico,0`，工作目录 = Root；`-Remove` 幂等删除（默认桌面路径解析在 Remove 分支之前，修复「不传路径删不掉」）。仓库不存 `.lnk`。
- `启动生活系统.bat` 保留作手动入口（等 8848 就绪后开默认浏览器）；新桌面快捷方式不再经过它。

### 7.3 后台定时任务与通知（`tools/service-jobs.js` 等）

服务启动后由 `createServiceScheduler` 开一个心跳调度器：默认每 **30 秒** tick 一次（`LIFE_TICK_MS` 可改；非正数 / 非有限数回退 30000，不透传负数；首轮立即执行；`ticking` 锁防重入；`timer.unref()`；优雅退出时经 `shutdown` 的 `beforeExit` 回调调 `scheduler.stop()`）。`LIFE_JOBS=off` 时不启动，打印「后台定时任务未启用」（测试用）。`tick()` 里快照 / 提醒 / 行情三步各自 try/catch，任意一步抛错只记日志，不拖累同轮另外两步。

三类后台任务：

- **每日快照**：每次 tick 看状态里 `backup.date === 今天` 就跳过；否则调 `ensureDailyBackup(DB, 7)`（按本地日期判断当天是否已有 `.bak-` 快照，已有不重复存，保留 7 份），有今天快照就记 `backup.date = 今天`。失败只记日志、不崩服务，隔 1 小时（`backupRetryMs`）再试；跨天后下一次 tick（≤30 秒）补出新一天快照。
- **行情抓取后台化**：`defaultFetchWealth` spawn `python tools/fetch_wealth_market.py`（cwd = tools，`windowsHide`，stdout/stderr 各留末尾 ≤2KB），默认超时 **60 秒**（`LIFE_WEALTH_TIMEOUT_MS`），超时 kill；找不到 python / 非零退出 / 超时都算失败，写日志、不崩服务。时机：启动后异步跑一次（当天没跑过才跑，不阻塞 tick 和提醒）；之后每天到 `wealthFetchAt`（默认 `09:05`，`LIFE_WEALTH_FETCH_AT` 可改）之后跑一次；**同一天成功或失败都不重复跑**（`wealthFetch.date === 今天` 就 skip），第二天再来；`fetchRunning` 防并发。成功日志「理财行情后台抓取完成」，失败日志「理财行情后台抓取失败（不影响服务，今天不再重试）：原因」。
- **提醒到点判定 + Windows 系统通知**：
  - `tools/reminder-engine.js`（纯函数、零 IO）：`planReminders({tasks, taskLogs, anniversaries, today, nowHHMM, leadDays, notified}) → [{key, kind:"task"|"anni", title, body}]`。复用 `js/domain/tasks.js` 的 `dueReminders`（`remindTime <= 当前 HH:MM` 且今天该做的任务；电脑睡眠错过时段的，当天之后任意一次 tick 补弹一次，但昨天及更早不补）和 `js/domain/anniversary.js` 的 `upcoming`（`RULES.REMIND.leadDays` 默认 5 天 + 当天）。去重键：任务 `task:<id>@<today>@<remindTime>`，纪念日 `anni:<id>@<occDate>`（每个事件每次发生只弹一次）。`notified` 里只有值为 `"ok"` / `"skipped"`（或旧值 `true`）才算「已处理」；`"fail"` 不算，下一轮还会进待弹清单。domain 模块按 `mcp/src/domain.js` 的 `createRequire` 思路加载（`globalThis.window = globalThis` 后 require UMD 模块）；脏数据不抛。
  - `tools/toast.js`（发送与判定拆开）：`sendToast({title, body})` 用 Windows 自带 PowerShell（`powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand <UTF-16LE base64>`）调 WinRT ToastNotification，AUMID 用 PowerShell 自带的 `{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe`，不装第三方包；title/body 以 base64(UTF-8) 进脚本并用 `SecurityElement.Escape` 转义进 `ToastText02` XML；超时 10 秒；`LIFE_NO_TOAST=1` 或非 Windows → `{ok:false, skipped:true}`（测试用）；永不抛异常。`buildToastScript` 可单测。
  - 调度器每个 tick 读 DB 的 `tasks` / `taskLogs` / `anniversaries` → `planReminders` → 逐条 `await notify`（默认 sendToast）→ 成功记「已弹系统通知：标题」，失败 / skipped 记「系统通知未弹出（原因）：标题」→ 不管成败都记入状态并**立即落盘**（弹完一条写一次，崩溃重启不重弹）→ 最后清理 7 天前的通知记录（`notifyKeepDays: 7`）。通知失败不再当天直接放弃：记 `"fail"` 后隔 `notifyFailRetryMs`（默认 60000ms，1 分钟）重试；连续失败达 `notifyMaxFails`（默认 3 次）后当天不再重试（日志写「连续失败 N 次，今天不再重试」）；成功或 skipped 才清掉失败计数。每条通知有独立超时 `notifyTimeoutMs`（默认 12000ms），notify 永不返回也按失败处理，不会锁死心跳。

**去重持久化**：状态文件 `<DB 目录>/service-state.json`（默认 `db/service-state.json`，`LIFE_STATE_FILE` 可覆盖），结构 `{version:1, backup:{date,at}|null, wealthFetch:{date,status:"ok"|"fail",at,error}|null, notified:{"YYYY-MM-DD": {key: "ok"|"skipped"|"fail"}}}`；`state.notified[today]` 形状非法（非对象）会先重置为 `{}` 再写；`wealthFetch.at` 与 `backup.at` 一样用 tick 传入的 `now.toISOString()`；写入先写 `.tmp` 再 rename 原子覆盖；文件不存在 / 损坏按默认状态起手。**不动数据库 schema**（不写 settings 集合，避免和前端保存冲突）；`db/service-state.json` 与 `.tmp` 已加入 `.gitignore`。服务重启后当天已弹过的不再弹，当天还没到点 / 还没弹过的照常弹。

**分工口径**：Windows 系统通知统一由本机服务（后台定时任务）弹；页面只做页面内 flash 提示 + 展示，不再使用浏览器 Notification 权限，同一条提醒不会弹两次。服务没在跑（例如直接 `file://` 打开）就没有系统通知，页面内提示仍在（仅页面开着时）。

---

## 8. 静态资源与缓存策略

- `server.js` 直接托管项目根目录的静态文件；路径先规范化再校验，拒绝 `..` 穿越，并用 `lstat` 拒绝符号链接跟随。
- **敏感内容不对外**：`db/`、`.agent/`、`.git/`、`.shots/`、`logs/` 目录，以及 `.db/.sqlite/.sqlite3/.bak` 扩展名和 dotfile 一律返回 404（数据库文件、备份、运行日志、agent 文档、git 元数据都不能通过 HTTP 下载；`/logs/*.log` 一律 404）。
- **压缩**：文本类资源（html/css/js/json/svg/md/webmanifest 等）超过 1KB 且客户端支持 gzip 时返回 gzip 内容。
- **PWA 资源**：`manifest.webmanifest` 以 `application/manifest+json; charset=utf-8` 返回（在 `COMPRESSIBLE` 内，走同一套 ETag / no-cache）；`sw.js` 是**零缓存 pass-through** service worker——`install` 时 `skipWaiting()`、`activate` 时 `clients.claim()`，`fetch` 监听空实现，不调用 `respondWith`、不写 Cache Storage，因此不改变现有 no-cache / ETag / gzip 策略；`index.html` 仅在 http/https 且支持时注册（失败静默）。图标 `assets/icon-192.png`、`assets/icon-512.png` 由 `assets/favicon.png` 派生，`assets/life-system.ico` 为 16/24/32/48/64/128/256 多尺寸（快捷方式与托盘共用）。`theme-color` 两条（亮色 `#4C7A39` / 暗色 `#A9CF8E`）由 `html[data-theme]` 的 MutationObserver 跟随切换。
- **缓存校验**：响应带 `ETag`（基于文件大小与 mtime），命中时返回 304；`Vary: Accept-Encoding`。
- **缓存时长**：`/lib/` 第三方库返回 `Cache-Control: public, max-age=31536000, immutable`；其余静态资源 `no-cache`（每次带 ETag 校验）。
- 静态路径只接受 GET/HEAD，其他方法返回 405；`index.html` 中所有本地 `src/href` 都由 `tests/template.test.js` 校验真实存在，避免 404 引用。
- 前端不依赖任何外部 CDN，Vue 与字体（`assets/fonts/`）均为本地文件。

---

## 9. 安全边界

- **默认仅本机**：服务绑定 `127.0.0.1`，默认端口 8848（可用 `PORT` 环境变量调整）；没有账号、密码和鉴权体系，**不要把端口映射到局域网或公网**。
- **写接口同源校验**：所有非 GET 的 `/api/*` 请求，Host 必须是本机回环地址，且 `Origin` 必须与 Host 同源，否则 403（防跨站表单与 DNS rebinding）。
- **请求体上限约 4MB**（`readBody` 默认 4,000,000 字节），超限返回 `PAYLOAD_TOO_LARGE`，JSON 解析失败返回 400。
- **备份恢复受控**：只允许恢复 `db/backups/` 目录内的文件名，恢复前做 SQLite 完整性检查；财务/报表写入目标限定在配置目录内并做路径穿越校验。
- **静态服务收敛**：路径穿越 403、敏感目录与数据库扩展名 404、符号链接不跟随。
- **MCP 客户端同样收敛**：`mcp/src/client.js` 只接受 `http://127.0.0.1`、`http://localhost`、`http://[::1]`，拒绝带用户名密码、非根路径、查询串和重定向；超时默认 10 秒（允许 100–120000ms 配置），只接受 JSON 响应；请求路径白名单为 `/api/health` 与 `/api/db/*`。
- 本机单机应用的安全前提是「本机用户即所有者」，不提供多用户权限模型。

---

## 10. MCP Server 与 AI 桥接

### 10.1 MCP Server（`mcp/`，可选旁路）

- 独立 Node 包（`mcp/package.json`，stdio 传输），入口 `mcp/src/index.js`；`domain.js` 通过 `createRequire` 复用 `js/domain/` 纯函数，`client.js` 经 HTTP 调用本机 `/api/db/*`，`tools.js` 定义工具。
- 共 **11 个工具**：1 个只读工具 `life_query`（按 `type` 查任务、习惯、集合等）+ 10 个写工具：
  `life_create_task`、`life_update_task`、`life_complete_task`、`life_delete_task`、
  `life_checkin_habit`、`life_uncheckin_habit`、`life_log_transaction`、`life_delete_transaction`、
  `life_log_body_metric`、`life_log_workout`。
- 写工具带参数校验（zod schema）和操作注解，复用应用同一套排程、积分幂等、软删与周期任务规则；`client.js` 自动携带最近一次 GET 得到的 `baseRev`，与前端共享 409 冲突保护。
- 测试：`mcp/test/` 下为 `node:test` 套件，`tests/mcp.test.js` 负责桥接（`mcp/node_modules` 缺失时跳过）。接入方式与工具清单见 `mcp/README.md`。

### 10.2 AI 周评桥接（`tools/` + `docs/AI-BRIDGE.md`）

AI 不直接改主库，有两条互补通道：

1. **脚本直连模型**：`node tools/weekly-brief.js` 读 SQLite → 生成结构化数据包 → 套 `tools/prompts/weekly-brief.md` 提示词 → 经 `tools/ai-providers.js` 调用 dry-run / ollama / openai → 回写 `aiReviews` 集合和 Obsidian 访谈记录的「AI 评语」小节。
2. **交互式 Agent 回写**：`node tools/agent-brief.js packet` 先出数据包，Agent 按模板写评语，再用 `submit --file ...` 回写；`list`/`show` 用于查看历史。记录格式与 weekly-brief 完全一致（id = 区间|provider|模型，同 id 覆盖、换模型并存），不新增表、不改 schema。

`aiReviews` 集合由上述脚本独占，前端不读写。另有 `tools/fetch_wealth_market.py` 抓取理财行情并生成 `js/data/wealth-market.js`（理财页自动行情来源）；由常驻服务在后台调用（启动后当天没跑先跑一次，之后每天 09:05 后跑一次，超时 60 秒，失败当天不再重试），启动脚本不再同步跑它、也不等行情返回。

---

## 11. 测试体系（`tests/`，`node tests/run-all.js` 统一入口）

`run-all.js` 的 `SUITES` 共 **48 个执行项**：47 个 `*.test.js` 套件 + `verify-split.mjs`（app.js 拆分完整性校验）。`tests/test.html`（engine 自检）和 `tests/wealth-browser.html`（理财引擎自检）是浏览器手工页，不在 run-all 内。

| 层次 | 套件 | 测什么 |
|---|---|---|
| 契约与模板守门（2） | `deps.test.js`、`template.test.js` | LS 模块注册契约（身份/悬空依赖/成环/重名）；模板加载顺序、本地引用、mixin 加载、标签配对、已删元素不回归、关键区块存在 |
| 领域纯函数（14） | `engine`、`tasks`、`points`、`report`、`dashboard`、`health`、`holiday`、`anniversary`、`hc2-data-anni-lunar-crossyear`、`hc2-data-holiday-guard`、`hc2-data-points-streak`、`hc2-data-month-guard`、`hc2-data-health-weight`、`hc2-data-wealth-engine` | 日期/周键、排程、积分幂等、月报、仪表盘、健康清洗、节假日、农历跨年、月份边界、理财档位等 |
| 存储与数据一致性（8） | `store`、`store-save`、`db`、`consistency`、`data-quality`、`migrate-handwritten`、`handwritten-history`、`hc2-data-wealth-store` | 内存镜像与降级、落库重试、建表/迁移/软删/备份、前后端 schema 版本一致、数据质量、手写历史迁移、wd_* 存储 |
| 服务端与同步（16） | `server-sync`、`server-http`、`service-runtime`、`service-jobs`、`hc-backend-store/db/server/tools/sync/wealth/weekly`（7 个）、`hc2-backend-db/server/store/sync/tools`（5 个） | Obsidian Markdown 渲染替换、HTTP 路由/安全/静态/API、服务单实例/日志落盘/退出与端口行为（子进程集成）、后台调度器（快照 / 行情抓取 / 提醒去重 / 重启不重弹 / 跨天 / 并发）、后端存储与同步、理财与周报后端 |
| 简报与 AI 桥接（3） | `weekly-brief`、`agent-brief`、`daily-brief` | 数据包、提示词、回写格式与幂等；每日早 / 晚 / 周报确定性文本、顺延与存档 |
| UI 交互（2） | `hc-ui-edge`、`hc2-ui-interaction` | 主壳边界交互与二轮 UI 交互（vm 沙箱加载脚本断言） |
| MCP（1） | `mcp.test.js` | 桥接 `mcp/test` 套件与工具契约 |
| 拆分完整性（1） | `verify-split.mjs` | 校验 app.js 拆成 mixin/模板后引用与加载完整 |

领域层与服务端测试都在 Node 下直接运行，不依赖浏览器；UI 套件用 vm 沙箱加载前端脚本做断言。仓库约定改完代码跑 `node tests/run-all.js`，全绿才算完成。

---

## 12. 关键设计决策与约束

1. **零构建 + 静态加载顺序**：没有打包器，`index.html` 的 `<script>` 顺序就是依赖顺序；`LS.register` 另维护一份模块依赖图，由 `deps.test.js` 守悬空/环/重名，`template.test.js` 守模板全覆盖、`_base` 最先 `_full` 最后、本地引用存在、mixin 全加载。
2. **规则唯一来源**：生活规则数字只在 `js/core/rules-config.js`（`RULES`，含 `SCHEMA_VERSION`），理财阈值只在 `js/core/wealth-rules-config.js`（`WDRULES`）；领域代码不写魔法数字，`consistency.test.js` 守前后端版本一致。
3. **视觉变量唯一来源**：`css/tokens.css` 定义颜色、圆角、阴影、间距等变量，其余 15 个 CSS 只引用变量；CSS 加载顺序固定为 tokens → 01–14 → wealth。
4. **双模式存储**：服务模式 = SQLite + 内存镜像 + localStorage 镜像；`file://` 降级为纯 localStorage；旧数据迁移只做一次且不覆盖已有库。
5. **乐观锁与多标签同步**：`rev/baseRev` + 409 重试 + BroadcastChannel + 页面可见时全量对账；写操作串行化、400ms 合并、指数退避、`keepalive` 兜底卸载。
6. **软删与审计**：业务数据 `deleted_at` 软删，恢复、级联、物理清除分离；`audit_log` 留痕；后台调度器每日自动快照保留 7 份，手动备份保留 1–20 份（默认 5）。
7. **本机安全模型**：仅绑回环、写接口同源校验、静态路径穿越防护、`db/` 与敏感目录不对外、请求体约 4MB、恢复文件完整性校验；无鉴权是刻意设计（本机单用户）。
8. **理财子系统隔离**：`wd_*` localStorage + `WDRULES/WDEngine/WDStore/WDData` 独立命名空间，不写主 SQLite、不污染 `window.RULES`；UI 是主壳内联子组件而非独立应用。
9. **日期口径统一**：界面日期用本地时区 `YYYY-MM-DD`（`Engine.today()`、理财面板 `wdToday()`），周键/农历/节假日用 UTC 计算避免时区漂移；共享日期原语收敛在 `schedule-engine.js`，`engine.js` 与 `tasks.js` 转发复用。
10. **纯函数领域层**：`js/domain/` 不碰 DOM/Vue/IO，浏览器、Node 测试、MCP、命令行脚本共用同一套规则与排程；UI 只负责状态与渲染。
11. **AI 旁路写入**：AI 不直接改库，统一经 MCP 工具（参数校验、幂等、积分规则）或 weekly/agent-brief 脚本（独占 `aiReviews`）；前端不读写 `aiReviews`。
12. **测试守门**：run-all 48 个执行项覆盖契约、领域、存储、服务端、UI、MCP、AI 桥接与每日简报；改 schema 必须三处齐改并升版本，改加载顺序或模板必须过 `template.test.js`。
13. **WAL 与恢复安全（2026-12-26）**：SQLite 开 WAL + busy_timeout 5s + `synchronous=NORMAL`，关闭前 `wal_checkpoint(TRUNCATE)` 清 sidecar；整库恢复前先做 checkpoint 一致 guard，覆盖前清 `-wal/-shm`，任何失败用 guard 回滚。`POST /api/shutdown` 只接受本机同源请求，与信号退出共用一条关闭链，托盘 / 卸载脚本不直接强杀。
14. **桌面化但不引框架（2026-12-26）**：PWA 只加 manifest + 零缓存 `sw.js`（不做离线缓存策略）；Windows 桌面入口走 `--app` 独立窗口 + `.lnk` + VBS 隐藏包装，托盘用 WinForms 原生 `NotifyIcon`，不引入 Electron / Tauri。

---

## 13. 阅读顺序与相关文档

1. 想先跑起来：根目录 `README.md` 与 `启动生活系统.bat`；本文 §2、§3。
2. 想了解功能边界与锁定规则：`docs/REQUIREMENTS.md`（产品定位、功能清单、明确不做）。
3. 想接入 AI / MCP：`docs/AI-BRIDGE.md` 与 `mcp/README.md`。
4. 想查页面级事实与跨页面地基：`.agent/knowledge/00-索引.md` → `07-地基.md`（路由、存储、server API、加载顺序、全局红线），再按页面读 `01`–`06`、`10` 各册（`08`/`09` 为变更日志）。
5. `docs/README.md` 说明 `docs/` 下文档的分工。

> 本文只描述架构与机制；具体字段、函数与页面交互以源码和 `.agent/knowledge/` 为准。
