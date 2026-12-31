# Life System · 生活系统

一个**本地优先、纯前端 + 本地 Node 服务**的个人生活管理系统：习惯打卡、任务与周期排程、目标、周/月复盘、收支账本、积分奖励、理财台账、体重与训练记录，数据全部留在自己的电脑上，不上云、不注册、不内置第三方统计。

它把「我今天做了什么」串成「我这个月在往哪走」：打卡 → 评分 → 积分 → 兑换奖励，每月自动结算，复盘和理财数据也在同一套本地存储里。

主应用**不需要 `npm install`**：Vue 3 以单文件形式放在 `lib/`，服务端只用 Node 内置模块（`node:http`、`node:sqlite`）。唯一需要安装依赖的是可选的 `mcp/` 目录。

当前版本：`VERSION = 2.10.0`，数据库结构版本 `SCHEMA_VERSION = 22`。

## 它是什么

- **数据是你的**：服务模式下主数据落在本机 SQLite 文件 `db/life-system.db`，换机器拷文件即可；`file://` 直接打开时降级到浏览器 `localStorage`。
- **一张闭环**：习惯与任务打卡、周/月评分、积分发放、商城兑换、健康与理财记录，都在同一个页面体系里。
- **规则集中管理**：所有数字（上限、权重、积分、排程范围）只在 `js/core/rules-config.js`（理财规则在 `js/core/wealth-rules-config.js`），改规则只动这两个文件。
- **可测试、可扩展**：`node tests/run-all.js` 一键跑 48 个测试套件；业务逻辑放在 `js/domain/` 纯函数层，UI 只负责取值和渲染。
- **可选 AI 通道**：命令行周评脚本（可换模型）、交互式 Agent 回写脚本、本地 stdio MCP Server，三条通道都不强制使用。

## 核心功能

侧栏固定 **7 个一级页**（`js/ui/app.js` 的 `navGroups`，顺序即侧栏顺序）：行动中心、复盘、健康、理财、数据分析、奖励、设置。另有 3 个从页面内进入的二级页：今日、倒数日、周期任务总览。

### 行动中心（`action-center`，默认页）

统一工作台，同一页切三种视图（`taskMode`）：

- **列表视图**：今日行动卡（任务 + 习惯同一张卡，完成项自动沉底）、本周节奏、本月目标、倒数日大卡；年度目标折叠在下方，支持年份切换（可提前编辑下一年目标）、行内修改内容、四档评分与归档。
- **看板视图**：任务与习惯卡片分列的三列看板，支持列内快捷添加与拖拽。
- **日历视图**：月历上同时显示任务、习惯打卡和目标截止日，可切换月份。

任务支持 10 种排程（见下文「规则速览」），周期任务支持结束重复、单次跳过/改期/清除例外、到点提醒；到点由本机服务弹 Windows 通知，页面打开时也会在页面内提示。点任务打开右侧详情抽屉，可看完成历史与下次发生时间。

二级页：

- **今日（`today`）**：今日任务、习惯、倒数日与复盘入口的汇总页。
- **倒数日（`countdown`）**：生日、纪念日、重要日期列表，支持农历日期；到期前 5 天与当天由本机服务提醒。
- **周期任务总览（`recurring`）**：按启用中 / 已暂停 / 已结束重复 / 已归档四组汇总周期任务，可暂停、启用、归档、恢复。

### 复盘（`review`）

- **周复盘**：健康 / 学习工作 / 情绪 / 社交 / 财务五维星级评分（每维 1–5 星，内部按 0–10 存储），写亮点、不足与下一步（各 3 格清单、最多 3 条）；周综合分默认取五维均值，可手动覆盖。
- **月总结**：按月写亮点、不足与下月计划，可生成月度复盘 Markdown。
- **收支卡**：记收入/支出、分类、预算、大额支出评价、明细列表；可一键同步到 Obsidian《YYYY-MM月度收支.md》（按区块更新，不覆盖手写内容，写前自动备份）。
- **生活趣事**：随手记一条当天的小事，供复盘和回顾使用。

### 健康（`health`）

- 体重与 BMI、三围（胸 / 腰 / 臀）折线记录，单周体重变化过大时提示。
- 训练只要求一句话摘要（日期、类型、时长、主观强度、备注），不做动作库和逐组录入；周训练目标 3 次、参考时长 150 分钟。
- 体检指标按次记录（一次体检多条指标），复检周期 365 天、提前 30 天提醒，按时复检发积分。
- 伤病复发历史：同一部位多次发作记录为复发，已恢复伤病保留最近若干条。
- AI 体型提示词（方案 A，本地提示词工坊）：录 15 项身体围度 + 性别，生成 4 段提示词（石膏模特图 / 体型评价 / 穿搭尺码 / 居家尺寸），一键复制或分段复制到任意 AI 聊；AI 回复可粘回存档（分类：体型评价 / 穿搭尺码 / 居家尺寸 / 其他）。不接模型、不联网，数据只存本地。
- 当月没有更新健康记录时给出提醒，可静音。

### 理财（`wealth`，内联组件 `<wealth-panel />`）

独立的理财子系统，数据走 `wd_*` 命名空间，与主账套分开。三个页签：

- **仪表盘**：红利低波年线滚动、纳指 100 估值定投、创业板指 PE 定投的档位与定投系数；仓位四象限环境提示（绿 ≤80% / 黄 ≤50% / 橙 ≤30% / 红 强制空仓）、单板块与产业链集中度警告、数据时效提醒。
- **评分台账**：买入七维评分（方法、主逻辑、盘面锚点、买卖点、盈亏比、仓位暴露、退出计划）与卖出六维评分（卖因、卖出锚点、目标仓位、再买回条件、冷却期、是否按系统执行）；交易流水与卖因 S1–S6、冷却期记录。
- **设置**：持仓与交易手动录入、行情与估值参数、数据导入导出、清空示例数据。

首次打开会载入一份**虚构示例**（5 条持仓 + 2 条示例交易，`js/data/wealth-seed.js`），只用于展示界面；换成自己的数据请在理财页 → 设置里清空后逐笔添加。

### 数据分析（`dashboard`）

月度仪表盘：月评分环、本月每日打卡折线、近 8 周与近 12 个月评分趋势、五维能力雷达（本周对比近 4 周均值）、年度打卡热力图、年度训练热力图（近一年，按天分档）、积分流水、财务摘要与预算剩余，并可生成月度复盘报告。

### 奖励（`shop`）

积分商城：积分余额与流水、默认商品与自定义商品（总数上限 15）、兑换与撤销（撤销会回退对应积分流水）。积分只奖不罚，锚定「1 分 ≈ ¥1」，商品按真实价格上架。

### 设置（`mine`，嵌入主区的普通页面）

- 本地备份导出 / 导入（JSON，带结构版本号）。
- 数据库备份列表、从备份恢复（恢复前自动给当前库留保护备份）。
- 数据诊断（各集合存活 / 软删条数、来源元数据）与软删记录物理清理。
- Obsidian 财务目录、主题、日志级别、旧版 localStorage 数据迁移等。

## 快速开始

### 环境要求

- Node.js 22 或更新版本（服务端使用内置 `node:sqlite`，无需安装数据库驱动）。
- 主应用运行不需要 `npm install`；只有可选的 `mcp/` 目录需要安装依赖。

### Windows 一键启动

双击 `启动生活系统.bat`：

1. 若 8848 端口未监听，后台静默启动 `node server.js --no-open`（浏览器由 bat 自己打开，避免弹两次）；已在运行则不动。
2. 轮询 `/api/health` 等服务就绪（最多约 8 秒，通常不到 1 秒，就绪立刻继续），再用默认浏览器打开 `http://127.0.0.1:8848/`。

行情抓取、每日快照、到点提醒都交给常驻服务在后台跑，启动脚本不再先同步跑行情、也不等行情返回。

### 桌面应用窗口与快捷方式（推荐日常入口）

不想每次开浏览器标签页，可以把它当桌面应用用：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\install-app-shortcut.ps1
```

- 桌面生成「生活系统.lnk」（默认 `D:\桌面\生活系统.lnk`，可用 `-ShortcutPath` 改位置）：双击经 `tools/service-hidden.vbs` 隐藏黑窗调 `tools/open-app.ps1`，自动探活 `/api/health`——服务没起就优先 `Start-ScheduledTask LifeSystem-Server`（没有计划任务才隐藏直启 node，同样避开 PowerShell 5.1 的 `Start-Process` 卡 30 秒坑），最多等 15 秒，然后用 Edge / Chrome 的 `--app=http://127.0.0.1:8848/` 打开**独立应用窗口**（无地址栏，图标用 `assets/life-system.ico`）；都没有才回退默认浏览器。`-Remove` 幂等删除快捷方式（`-Root` 可指定项目根）。
- 服务本身是 PWA：`manifest.webmanifest` + `sw.js`（**零缓存 pass-through**，不接管响应、不写 Cache Storage，不改变现有 no-cache / ETag 策略）+ 192/512 图标，浏览器地址栏可「安装应用」，安装后同样是独立窗口；`index.html` 会按亮 / 暗主题切换 `theme-color`。
- 仓库不存 `.lnk`，换机器或换目录后重跑一次安装脚本即可。

### 任意平台手动启动

```bash
node server.js [--no-open]
```

- `--no-open`：启动后不自动打开浏览器（Windows 默认仍会 `start` 打开浏览器）；其他平台请手动访问 `http://127.0.0.1:8848/`。
- 服务只监听 `127.0.0.1`。**单实例**：启动前先探测 `/api/health`，若已有生活系统在跑，打印提示后以退出码 0 直接退出；连接拒绝、超时或端口被别的程序占用时才继续启动。
- **端口被占用不再顺延**：只监听指定端口；`EADDRINUSE` 时打印中文报错（含端口号、提示先关闭占用程序）并以退出码 1 退出。需要换端口时用环境变量 `PORT`（默认 8848），不要指望自动换号。
- 停止服务：手动跑的方式下，关掉运行 `node server.js` 的窗口或按 Ctrl+C 即可；优雅退出（关空闲连接 → 关库 → 退出），3 秒兜底强关。
- **后台定时任务**：服务启动后自动开一个心跳调度器（默认每 30 秒 tick 一次），负责每日快照、理财行情后台抓取、任务与纪念日到点通知；状态记在 `db/service-state.json`（已弹过的当天不再弹）。用 `LIFE_JOBS=off` 可整体关掉后台任务（测试用）。
- 可用环境变量：`PORT`（监听端口，默认 8848）、`LIFE_LOG_DIR`（日志目录，默认 `<项目根>/logs`）、`LIFE_LOG_KEEP_DAYS`（日志保留天数，默认 14，合法 1–365）、`LIFE_DB_PATH`（数据库文件路径，默认 `<项目根>/db/life-system.db`）、`LIFE_STATE_FILE`（后台任务状态文件，默认 `<DB 目录>/service-state.json`）、`LIFE_JOBS`（`off` 关后台定时任务）、`LIFE_TICK_MS`（心跳间隔毫秒，默认 30000）、`LIFE_WEALTH_FETCH_AT`（行情抓取时间，默认 `09:05`）、`LIFE_WEALTH_TIMEOUT_MS`（行情抓取超时毫秒，默认 60000）、`LIFE_PYTHON`（行情脚本解释器，默认 `python` / 非 Windows `python3`）、`LIFE_WEALTH_SCRIPT`（行情脚本路径，默认 `tools/fetch_wealth_market.py`）、`LIFE_NO_TOAST=1`（不发系统通知，dry 用）。

### 开机自启、看门狗与托盘（Windows，可选）

只用系统自带的计划任务 + PowerShell + WinForms，不装第三方工具。所有计划任务动作都经 `tools/service-hidden.vbs`（`wscript.exe //B //Nologo`）隐藏创建进程，登录时不闪黑窗：

- **安装**（当前用户登录时自动起服务、另有每分钟巡检的看门狗和常驻托盘；挂了自动拉起）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\service-install.ps1
```

  可选参数：`-TaskPrefix`（任务名前缀，默认 `LifeSystem`）、`-NodePath`（node 可执行文件路径）、`-Root`（项目根目录）、`-Port`（默认 8848）、`-SkipTray`（只装 Server / Watchdog，不装托盘）。安装可重复执行，先反注册旧任务再登记；**不会自动启动服务、也不杀现有进程**。登记三条任务：
  - `<prefix>-Server`：AtLogOn 隐藏跑 `service-run.ps1`（`node server.js --no-open`），失败重启 3 次 / 间隔 1 分钟，IgnoreNew；
  - `<prefix>-Watchdog`：AtLogOn + 每 1 分钟跑 `service-watchdog.ps1`，限时 1 分钟；
  - `<prefix>-Tray`：登录触发的常驻托盘 `service-tray.ps1`（Interactive、Hidden、不限时、IgnoreNew）。

- **托盘菜单**（`tools/service-tray.ps1`，右下角「生活系统」图标，双击打开应用窗口）：打开应用 / 立即备份（`POST /api/db/backup {"keep":5}`）/ 重启服务（先 `POST /api/shutdown` 优雅停止，轮询 5 秒，失败回退强杀，再经 Server 任务拉起）/ 查看日志 / 退出托盘；操作写 `logs/tray.log`，另有 `-Action backup|restart|open` 无界面单次模式。托盘与看门狗都按端口加互斥锁，不会起多个实例。

- **卸载**：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\service-uninstall.ps1
```

  默认反注册三条计划任务、不停当前服务；`-StopServer` 先调 `POST /api/shutdown` 优雅停服务（仅对本机本服务：health 含 `life-system-server` 且命令行含 `server.js` 的 node，轮询约 5 秒；旧版 404/405 或非本服务才回退 `Stop-Process -Force`），`-KeepTray` 保留托盘任务；`-Root` 用于区分别的工作区 / 前缀。卸载可重复执行。

- 看门狗探测 `http://127.0.0.1:<port>/api/health`（超时 3 秒）：通了就安静退出；不通时**优先 `Start-ScheduledTask <prefix>-Server`**（和托盘重启同一条拉起路径，靠任务 IgnoreNew 去重，避免两边抢起双 node），任务不存在或失败才回退隐藏直启 node；恢复日志带 PID 与拉起方式（scheduled-task / direct-node）。其余日志规则不变（`logs\watchdog.log` 超 1MB 滚动、`logs\watchdog.lock` 防并发）。

### 两种运行模式

- **服务模式（推荐长期使用）**：通过 `node server.js` 或 bat 启动，数据写入 `db/life-system.db`（SQLite），支持备份、恢复、诊断、Obsidian 同步和 MCP；常驻服务后台负责每日快照、行情抓取和到点 Windows 通知。
- **`file://` 模式**：直接双击 `index.html` 打开，自动降级到浏览器 `localStorage`（主数据 `ls_*`、理财 `wd_*`），功能基本可用，但数据与服务模式**不是同一份**，也没有服务端备份与同步能力。长期使用请走服务模式。

## 规则速览

以下数字均来自当前源码，唯一来源是 `js/core/rules-config.js` 与 `js/core/wealth-rules-config.js`。

### 容量上限与评分

| 项目 | 数值 | 说明 |
|---|---|---|
| 进行中习惯 | 5 | 只有「进行中」占名额；已归档不占 |
| 本月目标 | 3 | 每月最多 3 条 |
| 年度目标 | 10 | 每年最多 10 条（按年份分别计数，归档不占名额；可切换年份提前编辑下一年） |
| 商城奖励 | 15 | 默认 10 个 + 自定义最多 5 个 |
| 周评分维度 | 健康 / 学习工作 / 情绪 / 社交 / 财务 | 每维 1–5 星，内部存 0–10 |
| 月评分权重 | 周评分 60% + 目标 20% + 习惯 20% | `WEIGHTS = { week: 60, goal: 20, habit: 20 }` |
| 目标四档评分 | 优秀 100 / 良好 80 / 合格 60 / 未完成 0 | 各目标档位平均后归一到 0–10 |

习惯有「进行中 / 已归档」两态：归档后不占名额、不出现在今日打卡，但打卡记录与历史统计完整保留（热力图、月评分不因归档变空），可随时恢复；只有彻底删除才会清空记录。

### 排程类型

- **习惯排程**：`daily`（每天）、`everyN`（每 N 天，N 取 2–30）、`weekly`（每周 N 次，N 取 1–7）。旧习惯缺字段时按每天处理。
- **任务排程（10 种）**：`none`（普通单次）、`daily`、`everyN`、`weekly`、`weeklyOn`（每周几）、`monthly`（每月固定日）、`weeklyDays`（每周多选）、`monthlyWeekday`（每月第 N 个周几）、`yearly`（每年固定月日）、`lunarYearly`（每年农历）。周期任务可设结束日期，支持单次跳过 / 改期 / 清除例外与到点提醒。

### 积分规则（只奖不罚，`source + ref` 幂等去重）

| 行为 | 积分 |
|---|---|
| 每完成 1 个习惯·天 | +1 |
| 月度全勤（整月无缺席） | +70 |
| 连续打卡 7 / 30 / 100 天里程碑 | +10 / +50 / +150（一次性） |
| 完成每个本月目标 | +30 |
| 完成每周复盘 | +15 |
| 月评分达标 8 分 / 9 分 | +60 / +100（取高档，月结一次） |
| 写月总结 | +30 |
| 评价 1 笔大额支出 | +2 |
| 完成财务月度复盘 | +20 |
| 勾选每个年度目标 | +100 |
| 每完成 1 次任务 | +1；「每周 N 次」周期任务自然周达标再 +5（2026-12-21 起生效，不回刷旧账） |
| 记一次训练 / 周训练达标 | +2 / +10 |
| 记一次体重 | +2（同一天只发一次） |
| 录一次体检 | +20（每个自然年只发最早一次） |
| 按时复检 | +10 |

取消打卡不回收已发积分；重复加载、重复提交不会重复发分。

### 理财规则

理财阈值集中在 `js/core/wealth-rules-config.js`，主要包括：

- 红利低波：年线滚动仓位（底仓 50% + 滚动仓 50%，满仓不超过总仓位 25%）。
- 纳指 100：估值比 ≤0.90 低估、1.05 正常、1.20 极高估，按档位给定投系数。
- 创业板指：PE-TTM 30 / 42 / 55 为低估、中性、偏高分界，配合回撤上调档位。
- 仓位风控：单板块硬上限 1 万、最多 3 个板块、每板块最多 2 只基金；交易仓与长期仓各占总资产 50%；单一产业链合并暴露超 60% 警告。
- 买入评分七维、卖出评分六维；卖因 S1–S6 对应不同冷却期（S3 为 0，S1/S2/S5/S6 为 3 个交易日，S4 为 5 个交易日）。

### 健康规则

周训练目标 3 次（参考时长 150 分钟，仅提示不发分）；体检复检周期 365 天、提前 30 天提醒；体重单周变化超过 1% 时提示「掉太快」；已恢复伤病最多展示 6 条。

## 数据与存储

### 两种存储模式

- **服务模式**：SQLite 数据库 `db/life-system.db`（WAL 模式），`SCHEMA_VERSION = 22`，`db/schema.js` 的 `COLLECTIONS` 登记了 27 个集合（习惯、打卡、目标、任务、复盘、收支、积分、商城、健康、纪念日、AI 评语、设置等）。每张实体表都有 `created_at / updated_at / deleted_at`：写入即 upsert，删除是软删并按外键级联（习惯 → 打卡、任务 → 任务记录、商品 → 兑换记录），`purge` 才做物理删除。
- **`file://` 模式**：浏览器 `localStorage`，主数据键前缀 `ls_`，理财数据键前缀 `wd_`。

### 写入、并发与跨标签同步

- `js/data/store.js` 的 `save()` 先写内存镜像，再以 400ms 合并排队 POST 整表；切后台或关页面前强制 flush，失败按退避策略重试，另有定时兜底扫描防止丢写。
- 每个集合有服务端版本号 `rev`，写入时带 `baseRev`；若期间被其他标签页或客户端改过，服务端返回 409 并带回最新值，前端刷新为最新内容后重试，不会静默覆盖。
- 同一浏览器的多个标签页通过 `BroadcastChannel("life-system-sync")` 互相同步版本变化。

### 备份、恢复与导入导出

- **设置页导出 / 导入**：把全部集合导出为 JSON 文件（含结构版本号），导入时按版本判断是否需要迁移。
- **服务端自动快照**：常驻服务的后台调度器每天补一份快照——当天还没有 `.bak-` 快照就存一份到 `db/backups/`，默认保留 7 份；跨天后下一次心跳（≤30 秒）就补出新一天的快照，失败只记日志、不崩服务。
- **手动备份**：`POST /api/db/backup`（`keep` 取 1–20，默认 5）；CLI 可用 `node tools/backup-db.js [dbPath] [keep]`。
- **数据库运行模式（WAL）**：`db/index.js` 打开库时先设 `busy_timeout=5000`，再切 `journal_mode=WAL`（delete→WAL 撞写锁时 busy_timeout 不生效，做了 25×200ms 显式重试；失败沿用旧模式并 warn，不阻塞启动），WAL 生效时 `synchronous=NORMAL`，外键开启；`close()` 幂等，先 `wal_checkpoint(TRUNCATE)` 再关库，不残留 `-wal/-shm` sidecar。备份用 node:sqlite 在线 backup API，WAL 下也是一致快照。
- **恢复**：设置页从备份列表恢复，或 `POST /api/db/restore-file`；恢复前先用「开连接 → checkpoint → 关 → 拷主文件」生成一份一致的 `.before-restore-` 保护备份（checkpoint 撞锁中止则不动目标库），覆盖前删掉旧 `-wal/-shm`（删不掉中止），拷入后跑完整性检查并再清 sidecar；任何失败都用保护备份回滚并清理 sidecar。CLI 为 `node tools/restore-db.js 备份文件 目标数据库`。
- **优雅关闭接口**：`POST /api/shutdown` 只接受本机 POST（Host 必须本机、跨域 Origin 403），返回 `{ok:true,msg:"正在关闭服务"}` 后异步走与 Ctrl+C 同一条关闭链：停后台调度器 → 关 HTTP 服务 → `db.close()` checkpoint → 退出；托盘「重启服务」和卸载脚本 `-StopServer` 都走它，失败才回退强杀。
- **诊断**：`GET /api/db/diagnose`、`GET /api/db/stats` 查看集合健康与软删条数；`node tools/diagnose-data.js` 可在命令行排查。
- **旧数据迁移**：`POST /api/db/import` 可把 localStorage 导出的旧 dump 灌入 SQLite（默认只填空集合，`onlyIfEmpty=false` 可覆盖）；前端也有从旧版 `lifeSystem_v1` 键迁移的逻辑。

### Obsidian 同步

- 复盘页收支卡通过 `GET/POST /api/finance/{YYYY-MM}` 读写 Obsidian 月度收支文件：同步前把原文件备份到该目录的 `.备份/`，按区块更新，不覆盖手写内容。
- 月度复盘报告通过 `POST /api/report/{YYYY-MM}` 写入 Obsidian 月度记录目录的 `YYYY-MM月度复盘报告.md`。
- 两个接口都做了月份格式校验与目录穿越防护；财务目录在设置页配置。

### 服务端 API 一览

服务端为零依赖 `node:http`，静态资源只接受 GET/HEAD，带 ETag/304、gzip 压缩、`/lib/` 长缓存；`db/`、`.agent/`、`.git/`、`.shots/`、`logs/` 目录及 `.db`、`.bak` 等文件不通过 HTTP 提供，路径穿越与符号链接均被拦截；非 GET 的 `/api` 请求校验本机 Host/Origin，请求体上限约 4MB。

主要接口：

- `GET /api/health`
- `POST /api/shutdown`（仅本机：优雅停止服务，供托盘 / 卸载脚本调用）
- `GET /api/db/all`、`GET /api/db/revs`、`GET /api/db/stats`、`GET /api/db/diagnose`、`GET /api/db/metadata`、`GET /api/db/backups`
- `POST /api/db/backup`、`POST /api/db/import`、`POST /api/db/purge`、`POST /api/db/soft-delete`、`POST /api/db/restore`、`POST /api/db/restore-file`
- `GET/POST /api/db/{集合名}`：GET 读单集合，POST 整表替换（带 `baseRev` 时做并发校验，冲突返回 409）
- `GET/POST /api/finance/{YYYY-MM}`：Obsidian 月度收支摘要与同步
- `POST /api/report/{YYYY-MM}`：月度复盘报告写回 Obsidian

## 测试

```bash
node tests/run-all.js          # 全部 48 个套件，各自独立进程运行，全过退出码 0
node tests/engine.test.js      # 只跑单个套件（文件名见 tests/ 目录）
```

`tests/run-all.js` 的 `SUITES` 数组是套件清单的唯一来源（当前 48 个，含 `verify-split.mjs` 拆分完整性检查）。

浏览器端另有两个纯断言自检页，直接用浏览器打开即可：

- `tests/test.html`：主壳业务引擎自检。
- `tests/wealth-browser.html`：理财规则引擎自检。

MCP Server 自带测试：

```bash
cd mcp
npm install
npm test          # node --test，共 68 条；根目录 run-all 的 tests/mcp.test.js 会桥接运行
```

`mcp/node_modules` 不存在时，根目录的 `tests/mcp.test.js` 会打印跳过而不是失败。

## 目录结构

```text
life-system/
├── index.html               主壳单页：按顺序加载 CSS 16 个文件与全部 JS；挂 PWA manifest / theme-color / sw.js 注册
├── manifest.webmanifest     PWA 清单（standalone、名称、192/512 图标、亮暗主题色）
├── sw.js                    零缓存 service worker（pass-through，不接管响应、不写 Cache Storage）
├── server.js                本地 HTTP 服务：静态资源 + 数据库 API + Obsidian 同步 + /api/shutdown；单实例探测、优雅退出、错误退出
├── server-sync.js           Obsidian 月度收支文件写入纯函数（可单测）
├── 启动生活系统.bat          Windows 一键：等 8848 就绪 → 开浏览器（行情 / 快照 / 提醒由常驻服务后台跑）
├── AGENTS.md                AI agent 工作规则（开工顺序、Git 约定、边界）
├── CONTRIBUTING.md          分支模型、PR 与提交约定
├── README.md                本文件
├── LICENSE                  MIT
├── assets/                  favicon、PWA 图标 icon-192/512.png 与多尺寸 life-system.ico（快捷方式 / 托盘共用）
├── css/                     tokens.css + 01-base … 14-settings-ops + wealth.css（共 16 个）
├── lib/                     vue.global.prod.js（仓库内单文件构建，非 npm 包）
├── js/
│   ├── core/                rules-config.js（主规则）、wealth-rules-config.js（理财规则）、modules.js、logger.js
│   ├── domain/              纯函数业务层：engine / dashboard / points / report / tasks /
│   │                        schedule-engine / health-engine / wealth-engine / anniversary / holiday / lunar
│   ├── data/                store.js（镜像 + SQLite/localStorage 双写）、wealth-store / wealth-loader /
│   │                        wealth-market（行情快照）/ wealth-seed（虚构示例）
│   └── ui/                  app.js（壳与路由）、icons.js、wealth-panel.js、7 个 app-*.mixin.js、
│                            templates/（_base 建模板、各页挂字符串、_full 组装）
├── db/
│   ├── schema.js            SCHEMA_VERSION、建表 DDL、COLLECTIONS、级联与列升级
│   ├── index.js             SQLite 生命周期：open / all / replace / stats / purge / 备份恢复
│   ├── life-system.db      运行时数据库（gitignore，不入库）
│   ├── service-state.json  后台任务状态（快照 / 行情抓取 / 已弹通知记录，gitignore，不入库）
│   ├── backups/             自动与手动备份（gitignore）
│   └── archive/             备份归档（gitignore）
├── docs/                    现行文档：README / ARCHITECTURE / REQUIREMENTS / AI-BRIDGE
├── tests/                   48 个套件 + test.html / wealth-browser.html + fixtures/
├── tools/                   周评脚本、AI 适配层、备份恢复诊断、行情抓取、提醒引擎与通知、后台定时任务、自启/看门狗/托盘/应用入口 ps1 与 vbs、agent-lint / git-guard
│   ├── service-jobs.js      后台定时调度器：每日快照 / 行情抓取 / 提醒判定与落盘
│   ├── reminder-engine.js   提醒计划纯函数（到点 / 提前窗口 / 去重键，零 IO）
│   ├── toast.js             Windows 系统通知发送与脚本构建（可 dry）
│   ├── service-log.js       运行日志落盘（按天轮转、保留天数清理、零依赖）
│   ├── service-hidden.vbs  通用隐形包装：wscript 调任意 exe，隐藏窗口并透传退出码
│   ├── service-install.ps1  登记计划任务（Server + Watchdog + Tray，-SkipTray 可跳过托盘），可重复执行
│   ├── service-run.ps1       前台跑 `node server.js --no-open`，退出码原样传出
│   ├── service-watchdog.ps1  每分钟巡检，不通优先经 Server 计划任务拉起，回退隐藏直启
│   ├── service-tray.ps1     托盘程序：打开应用 / 立即备份 / 重启服务 / 查看日志 / 退出（-Action 单次模式）
│   ├── open-app.ps1         探活 + 拉起服务，Edge/Chrome --app 独立窗口打开（-DryRun）
│   ├── install-app-shortcut.ps1 幂等重建桌面「生活系统.lnk」（-Remove 删除）
│   ├── service-uninstall.ps1 反注册三条任务（-StopServer 优雅停服、-KeepTray 留托盘、-Root 区分工作区）
│   └── prompts/             周评提示词模板
├── logs/                    运行日志（gitignore，不入库）：server-YYYY-MM-DD.log、watchdog.log
├── mcp/                     可选本地 stdio MCP Server（src/ + test/ + package.json + README）
└── .agent/                  agent 工作文档：knowledge / skills / experience / statues
```

根目录**没有 `package.json`**：主应用零 npm 依赖；`node_modules/` 仅为本地测试工具存在且已 gitignore。`mcp/` 有自己的 `package.json`，是唯一需要 `npm install` 的目录。

## 工具脚本

`tools/` 下的脚本均为零第三方包（行情脚本用 Python 标准库）：

- `daily-brief.js`：每日早报 / 晚报 / 周报（确定性文本，不调模型）。`morning` 出今日安排（`--rollover` 把逾期未做的单次任务顺延到今天并写回 tasks）；`evening` 出今日总结 + 明日安排；`week` 出本周回顾（完成 / 习惯打卡率 / 收支 / 训练 / 错过）；`list` 与 `show --date` 回查存档。默认把正文存档到 `db/briefs/YYYY-MM-DD.json` 与 `week-YYYY-Www.json`（已 gitignore）；默认 stdout 只有正文（给定时任务原样转发），`--no-save` 预演，`--json` 出结构化结果。直连 SQLite，不需要 8848 服务。
- `weekly-brief.js`：命令行 AI 周评闭环（读库 → 拼事实包 → 套提示词 → 调模型 → 回写数据库与 Obsidian）。默认 provider 为 `dry-run`，只校验配置不发请求；常用参数：`--week 2026-W51`、`--since/--until`、`--no-llm`、`--provider ollama --model ...`。
- `agent-brief.js`：交互式 Agent 回写桥接，子命令 `packet`（出数据包与提示词）、`submit`（把写好的评语与对话纪要回写）、`list`、`show`。
- `ai-providers.js`：模型适配层，支持 `dry-run` / `ollama` / `openai`（任意 OpenAI 兼容接口）；配置优先级为命令行参数 > 环境变量 > `tools/ai.config.json`，都没有时兜底 `dry-run`。
- `ai.config.example.json`：复制为 `tools/ai.config.json` 后填写（该文件已 gitignore，apiKey 不入库）。
- `fetch_wealth_market.py`：理财行情抓取（纯标准库、多源降级），输出 `js/data/wealth-market.js`；由常驻服务在后台调用（启动后当天没跑会先跑一次，之后每天 09:05 后跑一次，超时 60 秒），失败只记日志、当天不再重试；也可跳过抓取，改为理财页手动填数。
- `service-jobs.js`：后台定时调度器（零依赖）：心跳调度、每日快照、行情抓取子进程、提醒判定与去重落盘；`reminder-engine.js` 是提醒计划纯函数（到点条目、提前窗口、去重键），`toast.js` 负责用系统自带 PowerShell 调 WinRT 弹 Windows 通知（`LIFE_NO_TOAST=1` 可 dry）。
- `backup-db.js` / `db-backup.js` / `restore-db.js` / `diagnose-data.js`：数据库备份、完整性检查、恢复与诊断；`db-backup.js` 提供 WAL checkpoint、sidecar 清理与恢复前一致性 guard（`removeSidecars / checkpointWal` 可复用）。
- `service-log.js`：运行日志落盘层（零依赖）：按本地日期写 `logs/server-YYYY-MM-DD.log`，行格式 `[YYYY-MM-DD HH:mm:ss] [info|warn|error] 文本`；`console.log/info/warn/error` 先落盘再照常输出到 stdout/stderr；跨天自动切文件；启动与跨天时按保留天数（默认 14，合法 1–365）清掉更早的 `server-*.log`，不删其它文件；写盘失败不崩服务。只在 `require.main === module` 的启动路径里初始化，被 require 时不挂 console hook。
- `service-install.ps1` / `service-run.ps1` / `service-watchdog.ps1` / `service-uninstall.ps1` / `service-tray.ps1` / `service-hidden.vbs` / `open-app.ps1` / `install-app-shortcut.ps1`：Windows 开机自启、看门狗、托盘、应用窗口入口与桌面快捷方式（见上文「开机自启、看门狗与托盘」「桌面应用窗口与快捷方式」）。ps1 存为 UTF-8 带 BOM，兼容 Windows PowerShell 5.1 与 PowerShell 7。
- `agent-lint.ps1`：只读文档体检（断链、状态表一致性、索引登记、遗留占位符等），`error=0` 才算收工。
- `git-guard.ps1`：提交前自检（分支、暂存黑名单、提交信息格式等），只读不改文件。

## MCP Server（可选）

`mcp/` 是本地 stdio MCP Server，让 Claude Desktop / Cursor / Codex 等 AI 客户端通过本机 HTTP API 读写生活系统，**不直接碰数据库文件**；规则与积分复用 `js/domain/` 的同一套纯函数。

- 工具共 **11 个**：1 个只读工具 `life_query`（用 `type` 选择 overview / tasks / task / task_lists / habits / habit_logs / goals / transactions / body_metrics / workouts / points / anniversaries），加 10 个写工具：`life_create_task`、`life_update_task`、`life_complete_task`、`life_delete_task`、`life_checkin_habit`、`life_uncheckin_habit`、`life_log_transaction`、`life_delete_transaction`、`life_log_body_metric`、`life_log_workout`。
- 写操作沿用主应用的整表保存语义并带 `baseRev` 并发保护，冲突时返回 `conflict` 且本次不落库。
- 只接受本机回环地址，接口白名单仅 `/api/health` 与 `/api/db/*`。

```powershell
cd mcp
npm install
```

客户端 `mcpServers` 配置示例（路径按本机修改）：

```json
{
  "mcpServers": {
    "life-system": {
      "command": "node",
      "args": ["D:/桌面/个人体系笔记/1-Life&Wealth/Tools/life-system/mcp/src/index.js"],
      "env": { "LIFE_SYSTEM_BASE_URL": "http://127.0.0.1:8848" }
    }
  }
}
```

前置：先启动生活系统服务（`node server.js`）。完整工具清单、参数、环境变量与测试说明见 [`mcp/README.md`](mcp/README.md)。

## AI 周评桥接

项目提供两条 AI 通道：

1. **命令行模型通道**：`node tools/weekly-brief.js`，需要模型 API key 或本地 Ollama，一条命令完成读库、生成、回写。
2. **交互式 Agent 通道**：没有 API key 时，用 `node tools/agent-brief.js packet` 出数据包，由对话式 AI 写评语，再用 `submit` 回写；与 `weekly-brief.js` 共用同一套数据包、记录 id 与 Obsidian 标记块，不新增表、不改 schema。

完整流程（对话节奏、命令速查、回写位置与边界）见 [`docs/AI-BRIDGE.md`](docs/AI-BRIDGE.md)。

## 文档与进一步阅读

- [`docs/README.md`](docs/README.md)：文档索引（docs/ 下四份现行文档 + `.agent/knowledge/` 各分册导览）。
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)：四层架构、数据流向与脚本加载顺序。
- [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md)：功能需求与规则口径。
- [`docs/AI-BRIDGE.md`](docs/AI-BRIDGE.md)：AI 周评桥接完整说明。
- [`.agent/knowledge/00-索引.md`](.agent/knowledge/00-索引.md)：当前项目事实知识库，按页面分册（01 行动中心、02 数据分析、03 复盘、04 理财、05 奖励、06 设置与数据、07 地基、10 健康，以及变更日志）。
- [`AGENTS.md`](AGENTS.md)：AI agent 与接手者的开工顺序、事实优先级、Git 与提交约定。
- [`CONTRIBUTING.md`](CONTRIBUTING.md)：分支模型、PR 模板、代码风格与提交前检查。

## 安全与部署注意

- **默认只在本机跑**：服务仅绑定 `127.0.0.1`，没有登录鉴权。不要直接把端口暴露到公网；如需远程访问，请自行加反向代理与鉴权，项目本身不提供多用户能力。
- **静态资源防护**：`db/`、`.agent/`、`.git/`、`.shots/`、`logs/` 目录以及 `.db`、`.sqlite`、`.bak` 等文件不会通过 HTTP 下载；服务端拦截路径穿越、符号链接与敏感文件名，非 GET 的 `/api` 请求校验本机来源。
- **出站请求很少**：除理财行情抓取（`tools/fetch_wealth_market.py`，可关闭并手动填数）和可选的 AI 模型调用（`weekly-brief.js` 默认 `dry-run`，不发请求）外，没有其他联网行为。
- **仓库内无真实数据**：理财示例持仓、示例交易均为虚构；`db/*.db`、`db/backups/`、`logs/`、`_private/`、`tools/ai.config.json`、`tools/out/`、`mcp/.env` 等都在 `.gitignore` 中。
- **备份习惯**：长期使用建议定期在设置页导出 JSON 备份，并保留 `db/backups/` 自动快照；恢复前服务端会自动留保护备份。

## 参与

这是一个服务于「一个用户、一台电脑、一份数据」的个人项目，不上云、不做多用户、不做移动端适配是刻意的边界。Bug 修复、规则模板、测试补充和文档改进都欢迎。

开发主干是 `dev`，功能 / 修复走 `feat/*`、`fix/*` 分支并提 PR 到 `dev`，`main` 只收稳定版合并；提交前请跑 `node tests/run-all.js`。完整约定见 [`CONTRIBUTING.md`](CONTRIBUTING.md) 与 [`AGENTS.md`](AGENTS.md)。

## License

[MIT](LICENSE)
