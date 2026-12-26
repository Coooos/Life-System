# infra · 当前状态

> 跨功能的地基：仓库归属、知识库与文档结构、测试框架、提交流程。
> 上次更新：2026-12-26

## 正在做

| 任务 | 优先级 | 状态 | 依赖 | 怎么算做完 |
|---|---|---|---|---|
| L-026 借鉴 mattpocock/skills：新增 grill / tdd / diagnosing-bugs 三个动作 Skill | P2 | **已完成（已 `--no-ff` 合回 `dev`；未推送）** | — | 分支 `docs/agent-skills-borrow`（从 `dev` `a11a74f` 出，worktree `_private/worktrees/agent-skills-borrow/life-system`，已删）：① 新增三个动作册：`.Agent/skills/grill/SKILL.md`（需求说不清时先追问：一轮 2–3 问、每条带推荐答案，结论写 `docs/REQUIREMENTS.md`，不另建词表 / ADR）、`.Agent/skills/tdd/SKILL.md`（纯函数测试先行：先定接缝 → 写一条失败断言看红 → 最小实现变绿，一次一个垂直切片，重构不混进循环）、`.Agent/skills/diagnosing-bugs/SKILL.md`（硬 bug：先造稳定变红的回路 → 最小化 → 3–5 条可证伪假设 → 埋点带 `[DEBUG-xxxx]` 前缀 → 修 + 回归断言 → 清埋点）；三份都写明来源「mattpocock/skills v1.3.2（2026-12-26）按本项目改写」。② 挂指针：`skills.md` SOP-1 第 1 步（grill）、第 6 步（tdd）、SOP-2 第 2 步（diagnosing-bugs）+ 速查表 3 行；`AGENTS.md` §1 第 4 条名单补 3 项；`.Agent/README.md` 目录树 + 变更记录。③ 查漏补缺：SOP-2 第 6 步 / 验收、SOP-4 第 6 步、SOP-8 第 9 步、速查表 experience 行、附「踩坑后要同步的四个地方」第 2 条原来都要求「每次踩坑都写 `experience.md`」，与 `AGENTS.md` §4「只在用户明确要求时写」打架 → 统一改为「先记 `STATUS.md` 的『坑』，用户明确要求时再写 `experience.md`」。④ 不装整套插件、不引 issue tracker、不建 GLOSSARY / ADR；未改任何代码与 schema。⑤ 验证：`pwsh -File tools/agent-lint.ps1` error=0 warn=0；`node tests/run-all.js` 48/48 全绿（2026-12-26）。 |
| L-025 每日早报 / 晚报 / 周报闭环（「可规划、可存档、简便自动化」两周最小验证第一步） | P1 | **已完成（已 `--no-ff` 合回 `dev` `b050ad0`；未推送）** | — | 分支 `feat/daily-brief-loop`（从 `dev` `1a44915` 出，4 笔 `64da8df / 3949eff / a8729e7 / fbd6fb5`，worktree 已删）：① 新增 `tools/daily-brief.js`（零依赖、直连 SQLite 不走 8848、不调模型）：`morning [--rollover]` ≤200 字（日期星期 / 逾期未做 / 今日任务带提醒时间与高·中优先级 / 今日习惯 ✅ / 3 天内倒数日 / 本月支出与预算）、`evening` ≤250 字（今日完成（单次 + 周期）/ 习惯打卡 x/y 点名 / 当天记账·体重·训练 / 没做完 / 明天任务与习惯 / 倒数日 / 收尾）、`week [--week|--last]` ≤400 字（完成 / 习惯打卡率 / 收支 + 最大分类 / 训练 / 周期错过 / 没做完单次）、`list`、`show --date`；默认 stdout 只有正文（定时任务原样转发），`--json` / `--no-save`；`compose()` 超长先裁最长清单并补「等N项」。② `--rollover` 只把「单次 + todo/doing + dueDate < 当天」的任务 `dueDate` 改成当天（`LifeDb.replace("tasks")`），周期任务锚点 / 归档 / 已完成 / 未到期不动，幂等；`--no-save` 时不生效。③ 存档 `db/briefs/YYYY-MM-DD.json`（morning + evening 合并写）与 `week-YYYY-Www.json`，`db/briefs/` 已 gitignore。④ 实库冒烟抓到农历倒数日 `L` undefined 崩溃 → 脚本自挂 `require("../js/domain/lunar.js")`，测试补农历生日用例。⑤ 新增 `tests/daily-brief.test.js` 80 条接入 `run-all`（47→48 套件）；README / docs/AI-BRIDGE.md（§2.3 §3.3 §7）/ knowledge 07 数据与存储 §4.7 / 00 索引 / 07 测试与发布 / 08 变更日志已同步。⑥ 豆包定时任务：早报（8:45）query 改跑 `morning --rollover`、晚报（22:30）改跑 `evening`，新建周日 21:00「每周复盘·自动周报」跑 `week`（本地电脑 KJM，均 Active）；今晚 22:30 晚报首次真跑存档，明早 08:45 早报首次真跑 + 首次顺延。 |
| L-024 定时从页面搬到服务端（后台调度器 + 系统通知 + 行情/快照后台化） | P1 | **已完成（已 `--no-ff` 合回 `dev`，实机验收通过；未推送）** | — | `feat/service-timers` 4 笔提交 `5a2f1b4 / 7892ed2 / a8c4569 / 48433e0`：① 后台调度器 `tools/service-jobs.js`（默认 30 秒心跳、首轮立即跑、`ticking` 锁防重入、`timer.unref()`、`shutdown` 的 `beforeExit` 停调度器；`LIFE_TICK_MS` 非正数 / 非有限数回退 30000；`LIFE_JOBS=off` 可整体关，测试用）；② 每日快照由调度器首轮 tick 负责（当天已有 `.bak-` 快照跳过、保留 7 份、失败隔 1 小时重试、跨天 ≤30 秒补新一天快照；原 `listen` 回调里那次同步 `ensureDailyBackup` 已删）；③ 行情抓取后台化（`defaultFetchWealth` spawn `python tools/fetch_wealth_market.py`，60 秒超时 kill；启动后当天没跑先跑一次，之后每天 `09:05` 后跑一次，当天成败都不重复，`fetchRunning` 防并发；失败写日志不崩服务）；④ 提醒链路：`tools/reminder-engine.js`（`planReminders` 纯函数零 IO，复用 `dueReminders` / anniversary `upcoming`；去重键任务 `task:<id>@<today>@<remindTime>`、纪念日 `anni:<id>@<occDate>`；睡眠错过时段当天补弹一次，昨天及更早不补；脏数据不抛；`notified` 里只有 `"ok"` / `"skipped"`（或旧值 `true`）算已处理，`"fail"` 下一轮仍进待弹清单）+ `tools/toast.js`（系统自带 PowerShell 调 WinRT 通知，`LIFE_NO_TOAST=1` / 非 Windows dry，永不抛异常）；通知失败记 `"fail"` 后隔 `notifyFailRetryMs`（默认 60000ms）重试，连续失败达 `notifyMaxFails`（默认 3 次）当天不再重试（日志写「连续失败 N 次，今天不再重试」），成功 / skipped 才清失败计数；每条通知独立超时 `notifyTimeoutMs`（默认 12000ms），notify 永不返回按失败处理、不锁死心跳；`tick()` 快照 / 提醒 / 行情三步各自 try/catch，一步抛错不拖累同轮另外两步；⑤ 去重持久化 `db/service-state.json`（`backup` / `wealthFetch` / `notified`，先写 `.tmp` 再 rename 原子覆盖，文件损坏按默认起手；`state.notified[today]` 形状非法（非对象）先重置为 `{}` 再写；`wealthFetch.at` 与 `backup.at` 同用 tick 传入的 `now.toISOString()`；**不动 schema、不写 settings 集合**；`db/service-state.json` 与 `.tmp` 已 gitignore）；⑥ `server.js` 接入：`STATE_FILE` 常量、`hasTodaySnapshot`、`shutdown` 加 `beforeExit`、新增导出 `STATE_FILE / ensureDailyBackup / listDatabaseBackups / localDate / hasTodaySnapshot`；新增环境变量 `LIFE_JOBS / LIFE_STATE_FILE / LIFE_WEALTH_FETCH_AT / LIFE_TICK_MS / LIFE_PYTHON / LIFE_WEALTH_SCRIPT / LIFE_WEALTH_TIMEOUT_MS / LIFE_NO_TOAST`；⑦ 前端去重（通知统一由服务端弹）：`app.js` 不再请求通知权限、删 `new window.Notification(...)`，保留 `dueReminders` 派生 + 会话内去重 + 页面内 flash；`app-anniversary.mixin.js` 删全部浏览器 Notification 代码（`ls_anniNotified` 等），只留「近期提醒」卡片；`countdown.js` 按钮换静态标签「到期前 {{ anniLead }} 天与当天由本机服务提醒」；`action-center.js` / `today.js` 提示文案改「由本机服务弹 Windows 通知」；⑧ `启动生活系统.bat` 去掉启动前同步抓行情（最多等 60 秒）那段，改为「8848 未监听 → 后台静默 `node server.js --no-open` → 轮询 `/api/health` 就绪（最多约 8 秒）→ 开浏览器」；⑨ 新增 `tests/service-jobs.test.js`（79 条），run-all **47 套件**（原 46 + 1）；`service-runtime.test.js` spawn 环境加 `LIFE_JOBS=off`；`template.test.js` 原 `Notification` / `requestPermission` 断言改否定检查 + 新文案断言。做完标准：合回 `dev`、重启 8848、实机验证通知弹出 / 重启不重弹 / 跨天快照与行情补跑 / 状态文件落盘。**合入与实机验收（2026-12-25，全部通过；未推送）**：`feat/service-timers` 4 笔 `--no-ff` 合并 `0e1f33c` 入 `dev`，分支与 worktree 已删；另修 bat 启动卡住坑，`fix/bat-startup-stall-check` `0522564` → `--no-ff` 合并 `ef82cdd` 入 `dev`，分支已删。主库 22:11:40 重启 8848（计划任务 `LifeSystem-Server` 拉起 `"D:\nodejs\node.exe" server.js --no-open`）：日志「后台定时任务已启动…」；当天 21:19 已有快照 `life-system.db.bak-20261225131900`，调度器跳过并记 `backup.date=2026-12-25`；22:11:41 真弹 Windows 通知「已弹系统通知：爸爸的生日还有 4 天」（`notified["2026-12-25"]["anni:mup8ownzpsxya@2026-12-29"]="ok"`）；22:11:42「理财行情后台抓取完成」，`wealthFetch.status=ok`。22:12:28 再次重启：无新通知 / 新备份 / 重复抓行情，`db/service-state.json` 保持原样（重启不重弹）。隔离实机（临时目录 DB 副本 + 端口 8899 + 假行情脚本 + `LIFE_TICK_MS=1500`，预置 `backup`/`wealthFetch` 日期 2026-12-24、`notified` 旧日期条目）：跨天补出当天快照 `.bak-20261225142406`、弹纪念日通知、抓行情；POST 新建今天 00:01 到点任务后弹「⏰ 验收测试任务」；`backup.date` / `wealthFetch.date` 均 2026-12-25，`notified["2026-12-25"]` 两条 `"ok"`；重启同一状态观察 6 秒，通知仍 2 条、无新备份 / 行情重抓；临时目录与进程已清理。当前 8848 PID 64780（`LifeSystem-Server`）。**bat 修复**：Windows PowerShell 5.1 在 `-Command` 里写 `Start-Process node -ArgumentList 'server.js','--no-open' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden`，即使不进分支也会卡 30 秒（实测 30.0 秒）；改成 `Start-Process -FilePath node -ArgumentList @('server.js','--no-open') -WorkingDirectory (Get-Location).Path -WindowStyle Hidden` 后正常。bat 计时（去掉开浏览器那行的副本）：8848 已运行 **1.7 秒**（修前同一副本 30.5 秒）；停掉 8848 后冷启动 **2.0 秒**跑完（后台拉起 node + `/api/health` 通）；测试用 bat 副本在临时目录，已清理 |
| L-023 服务自启与看门狗（「让服务自己活着」第一块） | P1 | **已完成（已 `--no-ff` 合回 `dev`，未推送；2026-12-25 实机安装并验收通过）** | — | 分支 `feat/service-autostart`，worktree `_private/worktrees/service-autostart/life-system`：① `server.js` 内核——`--no-open` 参数解析、`probeHealth` 单实例探测（800ms 超时，200 且 `{ok:true,app:"life-system-server"}` 才判已有实例，退出码 0）、取消 8848→8853 端口顺延（`EADDRINUSE` 中文报错退出码 1）、`shutdown` 优雅退出（只处理一次 → 关空闲连接 → `server.close()` → `db.close()` → exit 0，3 秒兜底强关；`uncaughtException`/`unhandledRejection` 记日志 exit 1）；② 新文件 `tools/service-log.js` 零依赖日志落盘（按天 `logs/server-YYYY-MM-DD.log`、先落盘再 stdout/stderr、跨天切文件、保留 14 天可配 1–365、写盘失败不崩、require 路径不挂 hook）；③ 静态拦截 `logs/` 目录（`/logs/*.log` 404）；④ 环境变量 `PORT / LIFE_LOG_DIR / LIFE_LOG_KEEP_DAYS / LIFE_DB_PATH`；⑤ 新增 `tests/service-runtime.test.js`（32 条），run-all **46 套件**（原 45 + 1）；`.gitignore` 加 `logs/`；⑥ Windows 自启看门狗 `tools/service-install/run/watchdog/uninstall.ps1`（计划任务 + PowerShell，零第三方，UTF-8 BOM 兼容 5.1/7，可重复执行）。做完标准：文档/状态同步完、`node tests/run-all.js` 46 套件全绿、`pwsh -File tools/agent-lint.ps1` error=0；**改造不在本轮**；⑦ 合入与实机落地：`feat/service-autostart`（3 笔）`--no-ff` 合回 `dev` `520c00f`，补丁 `fix/service-node-resolve`（安装脚本自动解析 node 时跳过 agent 沙箱 `sandbox_runtime` 候选）合回 `5d41f97`；停旧 PID 9028 → `service-install.ps1` 装 `LifeSystem-Server` / `LifeSystem-Watchdog` → 新服务 PID 170844（`D:\nodejs\node.exe server.js --no-open`，由 Server 任务的 powershell 拉起）；`/api/health` ok、`logs/server-2026-12-25.log` 落盘、`/logs/*.log` 404、第二实例 171ms 退出 0；杀 node 后 39s 看门狗拉起新 PID（`logs/watchdog.log` 记「不通→已恢复」），健康时每分钟巡检 no-op；卸载/重装各两次幂等（卸载后服务继续跑，重装后任务回来）；全量 46 套件全绿、agent-lint error=0 warn=0（2026-12-25） |
| L-022 文档清理与重写（根 README + docs 四份现行文档） | P1 | **已完成（已合回 `dev`）** | — | 分支 `docs/docs-overhaul`（从 `dev` 出，2 笔提交 `881475f` / `8be36a8`，`--no-ff` 合回 `dev` `3f31288`，已删分支，未 push）：① `git rm` 过时文档 38 个（`docs/archive` 4、`design` 7、`research` 2、`study` 10、`diagrams` 10、`images` 4、`项目逻辑链表.md`），`docs/` 只留 4 份现行文档；② 按源码重写根 `README.md`（7 个一级页 + 3 个二级页、44 套件、26 集合、SCHEMA_VERSION 18、VERSION 2.4.0、真实 API：`/api/sync/obsidian` 不存在，实际是 `GET/POST /api/finance/{YYYY-MM}` 与 `POST /api/report/{YYYY-MM}`、MCP 11 工具、mcp 测试 68 条）；③ 重写 `docs/ARCHITECTURE.md`（13 章）、`docs/REQUIREMENTS.md`（15 章，清掉「三个分页 / 习惯上限 3 / 🚧」等旧内容）、`docs/README.md`（文档索引）；核对 `docs/AI-BRIDGE.md`（weekly-brief / agent-brief 直连 SQLite、不需要 8848；MCP 工具清单、命令与配置优先级）；④ 清理活跃引用：`CONTRIBUTING.md`（`docs/study/00-项目地图.md` → `docs/README.md`、31 → 44 套件）、knowledge 04 / 05 / 06 / 07 共 6 处 `docs/design` 原型路径、`mcp/README.md` 测试数 65 → 68；08 / 09 变更日志与 `experience/` 历史记录不动；⑤ 验证：`pwsh -File tools/agent-lint.ps1` error=0 warn=2（01 / 07 册超 30KB）；`node tests/run-all.js` 43 通过 / 1 失败——`report.test.js` 37 通过 / 1 失败（「skip/moved 不计完成」跨天日期依赖的既有失败，修复在另一条未合并分支 `fix/p3-report-test-date` `ab9b459`，不是本轮引入）（2026-12-23） |
| L-021 AI 桥接（豆包 Agent 周评闭环 + MCP 并发保护） | P1 | **已完成（已合回 `dev`）** | — | 分支 `feat/ai-bridge`（从 `dev` 出，已 `--no-ff` 合回 `dev`、未推送）：① `tools/agent-brief.js`（`packet` / `submit` / `list` / `show`，把交互式 Agent 写的评语 + 对话纪要按 weekly-brief 同格式回写 `aiReviews` + Obsidian，记录 id `区间\|doubao-agent\|agent`，`source=agent-brief`），`tests/agent-brief.test.js` 38 条进 run-all（22 套件）；② 修 `upsertReviewBlock` 新建 `{起}-AI周评.md` 缺「覆盖周：」导致第二次找不到、会重写覆盖的缺口；③ MCP `client.js`：GET 记住 `rev`、`saveCollection` 自动带 `baseRev`、409 → `conflict` 错误并清缓存（mcp 测试 63→65）；④ 新增 `docs/AI-BRIDGE.md` + 豆包本地 Skill `life-system-bridge`；⑤ `docs/research/2026-12-21-产品成熟度对标与AI桥接方案.md`（商业对标 / 开源 LifeOS / MCP 成熟度评估 / 路线图）。22 套件全绿（2026-12-21） |
| L-001 冻结未提交改动 | P0 | **已完成** | — | 2026-11-13 拆 4 笔提交（`fbba573` / `2a90965` / `e2b6541` / `45476c6`），`git status` 干净，16/16 绿 |
| L-007 定唯一真相仓库 | P0 | **已完成** | — | 2026-12-03 定为 `Tools/.git`（远端 `Coooos/Life-System`）；`life-system/.git` 移到 `_private/life-system.git.bak` 后 `git -C life-system` 正确落到外层仓库 |
| L-011 开源化改造 | P0 | **已发版** | — | 4 笔提交落 dev（脱敏 / 功能 / 开源物料 / 文档）；80 提交作者统一为 `Coooos@users.noreply.github.com`；2026-12-14 dev → `main` 合并并打 `v1.0.0` tag，已回灌 dev（2026-12-14） |
| L-012 dev/main 分支模型 | P1 | **已完成** | — | `dev` 为开发主干、`main` 只放稳定版；本地 `main` 已指回 `origin/main`；CONTRIBUTING 与 AGENTS 写死规则（2026-12-03） |
| L-013 Agent 架构 + 简版 Git Flow | P1 | **已完成** | — | 新增 `.Agent/README.md`（四层总览）与 `skills/git-flow/SKILL.md`（`main` / `dev` / `feature` / `fix` / `hotfix`，无 `release/*`）；`AGENTS.md` §7、SOP-6/7/11、`07-地基.md` §1.3 同步；仓库级提交身份改为 `Coooos`（2026-12-07） |
| L-014 吸收实习期 Git 规约 | P1 | **已完成** | — | 把子虔实习《Git 开发规约与场景手册》+《git 开发流程学习》里对单人仓库有效的部分落进 `AGENTS.md` §2/§6/§7、SOP-6、`skills/git-flow/SKILL.md` §九（场景处置）/§十（自检 gate）；新增 `tools/git-guard.ps1`；`qa` 分支、多远端、cherry-pick 回灌等不适用项写明「不搬」的理由（2026-12-14） |
| L-015 分支前缀改 `feat/` + PR 模板 | P2 | **已完成** | — | 按实习团队 `<type>/<name>` 统一：`feature/` 废弃，`feat/ fix/ refactor/ docs/ chore/ test/ perf/` 从 `dev` 出、`hotfix/` 从 `main` 出；`AGENTS.md` §6/§7、SOP-6/11、`git-flow` §一、`07-地基.md` §1.3、`CONTRIBUTING.md`、`git-guard.ps1` 七处同步；`CONTRIBUTING.md` 新增「PR 描述模板」（改了什么/测试/影响范围/风险与回滚）。`commit-msg` hook 按用户决定**不装**（2026-12-14） |
| L-016 装 git hook 闸门 | P1 | **已完成** | — | 新增仓库根 `.githooks/`：`commit-msg` 转交 `git-guard.ps1`（分支/暂存黑名单/消息格式）、`pre-push` 跑 `node tests/run-all.js`；`git config core.hooksPath .githooks` 生效。为此改 `git-guard.ps1`：合并/回滚消息跳过格式校验、git 路径取第一个命中、输出改 UTF-8、文件存为 UTF-8 BOM（5.1 兼容）。同步 `AGENTS.md` §7、`git-flow` §十、`CONTRIBUTING.md`；新增仓库根 `.gitattributes` 把 `.githooks/*` 固定为 LF（否则 `core.autocrlf=true` 检出成 CRLF，sh 读 shebang 报 `$'\r'`）（2026-12-15） |
| L-016 AI 周评闭环（可插拔） | P1 | **已完成** | — | `tools/weekly-brief.js`（默认上完整 ISO 周 / `--since --until` 任意区间）+ `tools/ai-providers.js`（dry-run / ollama / openai 兼容，命令行 > 环境变量 > `ai.config.json` > 兜底）+ `tools/prompts/weekly-brief.md` + `ai.config.example.json`；`ai_reviews` 表与 `aiReviews` 集合（脚本独占、不进 `RULES.KEYS`，SCHEMA_VERSION 14→15）；回写 Obsidian 访谈记录 `ai-review` 块（改前备份）；`weekly-brief.test.js` 79 条进 run-all（2026-12-15，合回 `dev`） |
| L-017 图集补 Git 开发流程 | P2 | **已完成** | — | `docs/diagrams/09-Git开发流程.html`（1000×940）：01 日常环（dev ↔ 任务分支 + commit-msg / pre-push 两道闸门）+ 02 发版与 hotfix（tag、回灌）+ 红线脚注；`diagrams/README.md` 登记 09、设计系统改「九张图共用」（2026-12-16） |
| L-018 MCP Server（`mcp/`） | P1 | **已完成** | — | 新增本地 stdio MCP Server（`@modelcontextprotocol/sdk` + `zod`，仅 `mcp/` 自己的依赖，主应用仍零依赖）：`src/index.js`（stdio 入口 / `--version` / `--help`）、`client.js`（只允许本机回环 + 超时 + 错误映射，接口白名单 `/api/health` 与 `/api/db/*`）、`tools.js`（1 个只读 `life_query` 12 种 type + 10 个写工具；写走整表保存语义）、`domain.js`（复用主应用 `rules-config / engine / tasks / points / health-engine`，规则与积分不另抄）；`mcp/test/` 28 条 `node --test`（含真 SDK stdio + 真 `createServer` + 临时 SQLite 端到端）；`tests/mcp.test.js` 桥接进 run-all（未装 mcp 依赖则跳过，19→20 套件）；README / REQUIREMENTS / `07-地基.md` §5.3 / `00-索引.md` 同步；`feat/mcp-server` 合回 `dev`（2026-12-16） |
| L-019 商业化对齐加固（数据安全 + UI 完成度） | P0 | **已完成（已合回 `dev`）** | — | 分支 `feat/commercial-hardening`（从 `dev` 出，3 笔提交 + 1 笔文档，已 `--no-ff` 合回 `dev` 并删分支，**未推送远端**）：① UI——全局 ESC + 弹层焦点陷阱 + 焦点归还、4 处 `prompt()` 换统一输入弹层、侧栏 `aria-current`；② 数据并发——每集合 `rev`（`schema_meta` 的 `rev:<集合>`，内容真变才 +1）+ 写入带 `baseRev` + 不一致 409 回填服务端值、跨标签页 `BroadcastChannel`、切回前台 `GET /api/db/revs` 只重拉变化集合；③ 传输——静态 gzip + ETag/304（`app.js` 68.7KB → 20.0KB）；④ 备份恢复——`GET /api/db/backups` + `POST /api/db/restore-file`（恢复前留保护备份）+ 每天首次启动自动快照 + 设置页一键恢复；⑤ 校验/诊断——导出带 `schemaVersion`、导入校验覆盖健康四集合并提示缺失集合、诊断改本地日期 + 周期任务/健康/兑换关联检查。计划与结果见 `docs/archive/商业化对齐迭代计划.md`；21 套件全绿（合回 `dev` 后复跑仍全绿），8848 已重启验证（2026-12-19） |
| L-002 拆 `knowledge.md` 为按页面分册 + 索引 | P1 | **已完成** | — | 首版按技术层拆 7 册 → 用户要求改口径 → **重排为「一页一册」**：6 页面册 + `07-地基.md` + `08–09` 日志，旧 5 册已删（2026-11-13） |
| L-003 同步改 `sync-knowledge.mjs` 路径与 §7 锚点 | P1 | 等 L-002 | 与 L-002 同批 | `--apply` 能把日志写进 07-changelog，不报缺锚点 |
| L-004 `experience.md` 建症状索引 | P1 | 待开始 | 无 | 按"现象"能查到条目；旧文件留作归档 |
| L-006 `docs/` 分层：权威 / design / research / archive | P2 | **已完成** | — | 用户拍板「只认 `ARCHITECTURE.md` + `REQUIREMENTS.md`」后执行：根目录留现行权威三份（`ARCHITECTURE.md` / `REQUIREMENTS.md` / `项目逻辑链表.md`），`docs/design/`（理财内联方案、UX-UI 审查建议）、`docs/research/`（前端性能优化调研，未跟踪文件只移动未入库）、`docs/archive/`（产品路线图、迭代执行计划、UI 重设计提示词、商业化对齐迭代计划）、`docs/study/`（学习计划、软件工程实战课并入）；新增 `docs/README.md` 分层索引；被移动文档里的相对引用与 `README.md:153` 一并改好（2026-12-20） |
| L-020 结构拆分：模板 / 主壳样式 / 复盘 mixin | P1 | **已完成** | — | 分支 `refactor/structure-split`（从 `dev` 出，4 笔提交）：① `js/ui/app-templates.js`（2512 行）按 `T.<key>` 段落逐字拆成 `js/ui/templates/` 下 13 个文件（`_base` 建 `window.TPL` → 各页 → `_full` 组 `TPL.full`），逐键与原文件字符串一致；② `css/style.css`（215,879 字节）按分节**保序**切成 `01-base` … `07-skin`，7 份正文拼回逐字节一致；③ `app-life.mixin.js`（754 行）拆成 life（打卡 / 目标 / 热力图 / 月度概览）+ 新 `app-review.mixin.js`（周月复盘 / 趋势图 / 趣事）；④ `tests/template.test.js` 改为按 `index.html` 真实顺序加载模板与 CSS 并加覆盖 / 顺序断言，`tests/verify-split.mjs` 加 review 文件 + 控制流关键字黑名单。21 套件全绿 + 浏览器 7 页冒烟无报错（2026-12-20） |
| L-008 清理 `archive/` | P2 | **已完成** | — | 基线 `git mv` 到 `tests/fixtures/app.js.bak`，`verify-split.mjs:13` 改路径，空目录删除；`verify-split` 与 16 套件全绿（2026-11-13） |
| L-009 生成项目逻辑链表 | P2 | **已完成** | — | 新增 `docs/项目逻辑链表.md`：50 节点 / 32 边 / 12 链 / 20 集合；静态核对登记 2 处字段断点、3 处文档与测试入口不一致；16/16 复跑通过（2026-11-13） |
| L-010 docs 文件名中文化 | P2 | **已完成** | — | 顶层 7 + study 4 个英文 md 改中文名；正文引用与 study 坏链接（`./docs/` → `./study/`）同步修好；`ARCHITECTURE.md` / `REQUIREMENTS.md` 保留英文（README/AGENTS/skills 硬引用）；16/16 复跑通过。4 份历史文档（`产品路线图.md` / `迭代执行计划.md` / `理财内联方案.md` / `UI重设计提示词.md`）已于 L-006 分层归位（2026-12-20） |

## 下一步

**2026-12-26 L-026 借鉴 mattpocock/skills 的 3 个动作 Skill 已合入 `dev`**（分支 `docs/agent-skills-borrow`，`--no-ff` 合并，未推送）：需求模糊先走 `grill`、纯函数测试按 `tdd`、SOP-2 遇到硬骨头转 `diagnosing-bugs`——先用起来，连着两次觉得好使再考虑要不要第 4 个（`code-review` 双轴审查，未定）。

**2026-12-26 L-025 每日早报 / 晚报 / 周报闭环已合入 `dev`（`b050ad0`）**（`feat/daily-brief-loop` 4 笔 `64da8df / 3949eff / a8729e7 / fbd6fb5`，分支 / worktree 已删，未推送）：`tools/daily-brief.js` 一条命令出早报 / 晚报 / 周报（确定性文本、直连 SQLite、不调模型），默认存档到 `db/briefs/`（已 gitignore），`morning --rollover` 把逾期单次任务顺延到今天。主工作区 `node tests/run-all.js` **48/48 通过**（`daily-brief` 80 条）、`agent-lint` error=0 warn=0；真实库 `--no-save` 冒烟三条正常。豆包定时任务已切到脚本：早报 8:45 跑 `morning --rollover`、晚报 22:30 跑 `evening`，新建周日 21:00「每周复盘·自动周报」跑 `week`（今晚 22:30 晚报首次真跑存档，明早 08:45 早报首次真跑并首次顺延，明天 21:00 周报首次触发；早报 8:45 属任务高峰 7:30–10:00，可能稍晚触发）。下一步（两周验证）：观察 14 天真实使用，存档回查用 `node tools/daily-brief.js show --date <日期>` / `list`；漏做提醒目前只在早报顺延里做了基础版，等有反馈再定要不要加更多提醒。唯一未做：push（按用户要求不推）。

**2026-12-25 L-024 定时从页面搬到服务端（第二块）已合入 `dev` 并实机验收通过**（`feat/service-timers` `0e1f33c` + bat 修复 `ef82cdd`，分支 / worktree 已删，未推送）：后台调度器接管每日快照、行情抓取（每天 09:05）与任务 / 纪念日 Windows 通知；前端不再申请浏览器通知权限，页面只留 flash 提示；bat 修掉 PowerShell 5.1 `Start-Process` 写法卡 30 秒的坑。主工作区 `node tests/run-all.js` **47/47 通过**（`service-jobs` 79 条）、`agent-lint` error=0 warn=0。唯一未做：push（按用户要求不推）。

**2026-12-25 L-023 服务自启与看门狗（第一块）已合回 `dev` 并实机落地**（`feat/service-autostart` `520c00f` + `fix/service-node-resolve` `5d41f97`，未推送）：8848 上现为带新代码的进程（由计划任务 `LifeSystem-Server` 拉起，`D:\nodejs\node.exe server.js --no-open`），`LifeSystem-Watchdog` 每分钟巡检 `/api/health`，不通即拉起；日志 `logs/server-YYYY-MM-DD.log`（保留 14 天）、看门狗 `logs/watchdog.log`。杀进程 39 秒自愈已验证；卸载用 `pwsh -File tools/service-uninstall.ps1`（加 `-StopServer` 同时停进程）。下一步候选：更高层自愈 / 服务编排、提醒改造（都不在本轮）。

**2026-12-23 L-022 文档清理与重写已合回 `dev`**（`docs/docs-overhaul` → `3f31288`）：`docs/` 只剩 `README.md` / `ARCHITECTURE.md` / `REQUIREMENTS.md` / `AI-BRIDGE.md`，根 `README.md` 与这三份已按当前源码重写；旧 `study / design / research / archive / diagrams / images` 与 `项目逻辑链表.md` 已删（可在 git 历史里查）。留意：`node tests/run-all.js` 在 2026-12-23 有 1 条既有失败 `report.test.js`（跨天日期依赖），修复提交在未合并分支 `fix/p3-report-test-date`（`ab9b459`，该提交同时带上了本轮那 38 个 docs 删除，与 `dev` 已删内容一致）。`dev` 领先 `origin/dev` 更多了，仍未推送。

**L-019 与 L-020 都已合回 `dev`**（L-019 `1de823a`；L-020 的 `refactor/structure-split` 已 `--no-ff` 合并并删分支）：**尚未推送 `origin/dev`**——本地 `dev` 领先远端一批提交（含此前未推送的任务排程与本轮结构拆分），要推先确认这一批都一起上远端。两件要留意：① `status/health/STATUS.md` 记的 `stash@{0}` 冲突清单含 `app-templates.js` 与 `style.css`，这两个文件已拆分 / 删除，**别直接 `git stash pop`**；② `docs/research/前端性能优化调研.md` 仍是未跟踪文件（本轮只移动位置、未入库）。下一轮候选（都不在本轮）：理财文件收拢到 `js/wealth/`（用户明确暂不做，等理财整体并入系统再说）、增量写接口 + 关掉 db 模式 localStorage 镜像、写入时的业务级校验器、软删行的回收站界面、骨架屏 / 列表筛选 / README 过期截图 / CSV 导出。

开源收尾三件事（都在等拍板，见"未决"1–3）：仓库转 public、历史邮箱重写、目录层级合并。2026-12-14 已把 `dev` 合到 `main` 并发 `v1.0.0` tag，同日推送 `origin dev` / `main` / tag 成功：`feature/ui-commercial-polish` 与 `fix/p0-hardening` 均已合回 `dev` 并删除，`backup/pre-rewrite` 已删。

AI 周评（L-016）代码已合回 `dev`，还剩两件要你定：① 真跑一次评语——本机没装 Ollama，也没给 API key，现在只能 `--no-llm` 出数据包；② `dev` 领先 `origin/dev` 一批提交待推，推之前先确认 Clash 7897 在跑。

MCP Server（L-018）已合回 `dev`，同样在等待推送的那批里。用户侧还要做两步才会真正用上：`cd mcp && npm install`，再把 `mcp/README.md` 里的 `mcpServers` 配置贴进 Claude Desktop / Cursor；使用时 `node server.js`（8848）要先起着。

**2026-12-21 AI 桥接（L-021）**：豆包 Agent 侧已配好本地 Skill `C:\Users\kuangjingmu\.agents\skills\life-system-bridge\SKILL.md`，下次说「做本周复盘」就会走 packet → 评语 → 对话 → `agent-brief.js submit` 回写；`aiReviews` 目前仍是 0 条，第一次真回写等用户聊完由 Agent 触发。MCP 并发保护补上（`rev`→`baseRev`、409→`conflict`）。本地 Claude / Codex 配置里**还没有**注册 `life-system` MCP（见 `docs/research/2026-12-21-产品成熟度对标与AI桥接方案.md`）。

## 已排除

| 方向 | 为什么 |
|---|---|
| 直接拆 `knowledge.md` | 已解决（2026-11-13）：先改脚本再拆——`sync-knowledge.mjs` 现按月份定位 `08-变更日志-YYYY-MM.md`，不存在则自动建册；旧「硬编码单文件 + §7 锚点」的隐患已消除 |
| 现在合并两个 git 仓库 | 涉及改写/作废提交历史，不可逆（改为把旧 `life-system/.git` 移出仓库，不动历史） |
| 通读 76KB 的 knowledge | 按章节查就够，整读等于自造上下文卡车 |
| 单独维护一份 RULES.md / TODO.md | 规则本来就在 `AGENTS.md` §2–§6，同一规则两处正文必然打架（已删） |
| 给每个 feature 预先建 STATUS | 空状态比没有更糟，会让下个会话以为这里有人在干 |
| 开源时保留真实数据做 demo | 截图与 seed 全部改虚构示例，真实快照只留在 `_private/` |
| 整套安装 mattpocock/skills（27 个）或用它的 issue tracker 流水线 | 会和现有 `status/` 状态机、SOP-1~11、`.githooks/` 抢方向盘，且它不知道本项目的 8848 重启、schema 三处齐改、`run-all` 48 套件等硬约束。只借 3 个动作册（grill / tdd / diagnosing-bugs），2026-12-26（L-026） |

## 坑

- **仓库根是 `Tools/`，不是 `life-system/`。** 提交时路径前缀要带 `life-system/`；`life-system/.git` 已移走，别在项目目录里单独 init 仓库。
- 改 `db/schema.js` 或 `server.js` 后必须重启 8848 上的 node 进程，否则验的是旧进程。
- **推 GitHub 要走代理**：直连 `github.com:443` 会被 reset，需 `-c http.proxy=http://127.0.0.1:7897`（本机 Clash 端口）。
- **`main` 现在只放稳定版**：日常提交进 `dev`，往 `main` 提交会被分支模型打脸。
- 新提交别用 `kjm@zixel.cn`（工作邮箱，仓库要开源），统一 `Coooos@users.noreply.github.com`。
- **发版 / hotfix 合并 `main` 后必须回灌 `dev`**（`git switch dev && git merge --no-ff main`），否则 `dev` 缺 tag 提交，下轮发版会重复或冲突。
- **本机原仓库身份是 `KJM <kjm@zixel.cn>`**，2026-12-07 已改为仓库级 `Coooos`；换机器后先 `git config user.email` 核一遍再提交。
- **`git add -A -- life-system/` 会顺带 `tools/oneoff/` 的临时脚本**：暂存只点名文件；提交前跑 `tools/git-guard.ps1` 把黑名单和消息格式一次过。
- **本机 `git.exe` 在 `E:\Git\cmd`，profile 里还可能有同名别名**：脚本里一律用 `(Get-Command git -CommandType Application).Source` 取绝对路径再调，别直接 `& git`（会绕成递归、报 call depth overflow）。Windows 上 `where git` 会命中三个路径，必须取第一个。
- **本机没有 PowerShell 7**：`sh` 里找不到 `pwsh`，hook 退到 `powershell.exe`（5.1）。5.1 按 ANSI/GBK 读脚本，所以 `git-guard.ps1` 必须存成 **UTF-8 带 BOM**，否则中文直接语法报错；用 `Edit`/`Write` 改完要重新补 BOM。`tools/service-*.ps1`（安装 / 运行 / 看门狗 / 卸载）同理，必须 UTF-8 带 BOM 兼容 5.1 与 7。
- **看门狗靠计划任务每分钟触发**：`service-watchdog.ps1` 本身只跑一轮就退出，不是常驻进程；防并发靠 `logs\watchdog.lock`（60 秒内视为在跑），别在脚本外另起循环重复拉起。安装 / 卸载脚本都可重复执行，先反注册旧任务再登记，不会自动启动或杀现有进程。
- **`aiReviews` 是脚本独占集合，写它必须先读全量**：它不在 `RULES.KEYS` 里，前端不会替你合并；脚本只 `replace` 一条就会把别的区间评语全软删。正确做法：`all().aiReviews` 读回 → 换同 id → 整表 `replace`。
- **提示词模板里别写裸占位符**：`tools/prompts/weekly-brief.md` 顶部说明块若出现 `RANGE`/`FACTS` 字面量，渲染时会被真数据替换两次（事实段重复出现）。说明块用 `<!-- -->` 包住，渲染时剥掉。
- **主工作区长期有别人未提交的改动**：改 `db/schema.js` 这类共用文件前先看 `git status`，用独立 worktree 干活（`git worktree add -b <branch> <dir> dev`），干完再 `-C 主仓库 merge` 回来，别在脏工作区里切分支。
- **`git branch -d` 在错误的分支上会被拒**：判断「是否已合入」比的是当前 HEAD；要删已合入 `dev` 的分支，必须先 `switch dev` 再删。

## 验证

| 验什么 | 命令 | 结果 |
|---|---|---|
| L-026 文档体检 | `pwsh -File tools/agent-lint.ps1` | `error=0 warn=0`（2026-12-26，worktree 内） |
| L-026 回归 | `node tests/run-all.js` | **48/48 通过，退出码 0**（2026-12-26，worktree 内；仅文档 / `.Agent` 改动） |
| L-025 每日简报回归 | `node tests/run-all.js` | **48/48 通过，退出码 0**（`daily-brief.test.js` 80 通过：参数 / compose 裁剪 / 早报·晚报·周报内容与字数 / 顺延幂等且不动周期锚点 / 农历倒数日 / 空库 / 存档合并 / CLI 端到端；2026-12-26，worktree 内 + 合入 `dev` 后主工作区各跑一遍） |
| L-025 文档体检 | `pwsh -File tools/agent-lint.ps1` | `error=0 warn=0`（2026-12-26，合入后主工作区） |
| L-025 真实库冒烟（只读） | `node tools/daily-brief.js morning --no-save` / `evening --no-save` / `week --no-save`（`--db` 指向主库） | 三条正文正常（早报：今日任务 3 条 / 习惯 3/3✅ / 「爸爸 3天后」/ 本月已花 ¥449 预算 ¥2000；晚报：习惯 3/3 全勤 / 明天习惯 2 条 / 倒数日爸爸 3天后；周报：2026 第 52 周完成 5 项 / 习惯 14/18（78%）/ 本周没记账 / 错过 0 / 没做完 0）；`--no-save` 未写库、未建 `db/briefs/`（2026-12-26） |
| L-024 后台任务回归 | `node tests/run-all.js` | **47/47 通过，退出码 0**（`service-jobs.test.js` 79 通过：reminder-engine 到点 / 提前窗口 / 去重 / 睡眠补弹 / 脏数据、fail 不算已处理 / skipped 算已处理、toast 脚本与 dry 分支、状态读写与 7 天清理、`defaultFetchWealth` 成功 / 非零退出 / 超时、失败间隔内不重试 / 过间隔补试 / 连续失败 3 次封顶、notify 永不返回超时后 tick 按时结束且同轮行情照常抓、调度器快照·提醒去重·重启不重弹·跨天·行情当天不重复 / 固定时间 / 并发、start/stop、shutdown beforeExit、子进程集成；`service-runtime.test.js` 32 通过，spawn 带 `LIFE_JOBS=off`；mcp 套件通过）（2026-12-25，worktree 内 + 合入 `dev` 后主工作区复跑均 47/47） |
| L-024 文档体检 | `pwsh -File tools/agent-lint.ps1` | `error=0 warn=0`（2026-12-25，worktree 内 + 合入后主工作区均 error=0 warn=0；实机验收通过） |
| L-024 实机验收（主库 8848） | 22:11:40 重启 8848（计划任务 `LifeSystem-Server`）；22:12:28 再次重启 | 22:11:40 日志「后台定时任务已启动…」；跳过当天已有快照 `life-system.db.bak-20261225131900`，`backup.date=2026-12-25`；22:11:41 弹「已弹系统通知：爸爸的生日还有 4 天」（`anni:mup8ownzpsxya@2026-12-29` = `"ok"`）；22:11:42「理财行情后台抓取完成」，`wealthFetch.status=ok`；22:12:28 重启后无新通知 / 新备份 / 重复行情，`db/service-state.json` 原样（重启不重弹）；当前 8848 PID 64780（2026-12-25） |
| L-024 隔离实机（8899 副本） | 临时目录 DB 副本 + 端口 8899 + 假行情脚本 + `LIFE_TICK_MS=1500`，预置 `backup`/`wealthFetch` 日期 2026-12-24、`notified` 旧日期条目；POST 新建今天 00:01 到点任务；重启同一状态观察 6 秒 | 跨天补出快照 `.bak-20261225142406`、弹纪念日通知、抓行情；新建到点任务后弹「⏰ 验收测试任务」；`backup.date` / `wealthFetch.date` = 2026-12-25，`notified["2026-12-25"]` 两条 `"ok"`；重启后通知仍 2 条、无新备份 / 行情重抓；临时目录与进程已清理（2026-12-25） |
| L-024 bat 启动计时 | 去掉开浏览器那行的 bat 副本：8848 已运行时跑一次；停掉 8848 后冷启动跑一次 | 已运行 **1.7 秒**（修前同一副本实测 30.5 秒）；冷启动 **2.0 秒**跑完（后台拉起 node + `/api/health` 通）；测试用 bat 副本在临时目录，已清理（2026-12-25） |
| L-023 服务运行时回归 | `node tests/run-all.js` | **46/46 通过，退出码 0**（`service-runtime.test.js` 32 通过：参数解析 / probeHealth / 日志落盘·跨天·轮转·边界 / `/logs/*.log` 404 / 子进程集成——占端口退出码 1 不顺延、空闲端口启动、第二个实例退出码 0 / shutdown 单元；`mcp.test.js` 未装依赖跳过）（2026-12-25，worktree 与合入后主工作区各跑一遍） |
| L-023 文档体检 | `pwsh -File tools/agent-lint.ps1` | `error=0 warn=0`（2026-12-25，worktree 与合入后各跑一遍） |
| L-023 实机落地与自愈 | 停 9028 → 装计划任务 → `Start-ScheduledTask LifeSystem-Server` → 杀 node → 等看门狗 | `/api/health` ok（PID 170844，`D:\nodejs\node.exe server.js --no-open`）；`logs/server-2026-12-25.log` 落盘；`/logs/*.log` 404；手跑第二实例 171ms 退出 0；杀 node 后 39s 看门狗拉起新 PID 167104（`logs/watchdog.log` 两行：不通→已恢复）；健康时每分钟巡检 no-op（LastTaskResult 0）；`service-install.ps1` / `service-uninstall.ps1` 各连跑两次幂等（2026-12-25） |
| 全量回归 | `node tests/run-all.js` | 16 个套件全通过（2026-11-13，重构前基线） |
| 本次改动（只动 md） | `node tests/run-all.js` | **16/16 通过，退出码 0**（2026-11-13） |
| 提交后全量回归 | `node tests/run-all.js` | **16/16 通过**（2026-11-13，提交 `45476c6` 之后） |
| `archive/app.js.bak` 是否硬依赖 | 改成 `.probe` 后跑 `node tests/verify-split.mjs`，`finally` 还原 | **exit 1 / ENOENT**，确认 `verify-split.mjs:13` 硬依赖该文件 |
| 知识库拆分完整性 | 各册体积 + 全项目 grep 旧路径 | 8 个文件（索引 2.9KB、最大 06 日志册 25.8KB）；`knowledge.md` 仅剩叙述性提及，**零路径残留**（2026-11-13） |
| docs 改名后全量回归 | `node tests/run-all.js` | **16/16 通过，退出码 0**（2026-11-26，只动 md 与文件名） |
| `sync-knowledge.mjs` 按月写入 | `node .../sync-knowledge.mjs --apply` | 正确追加到 `08-变更日志-2026-11.md` 的 `## 7. 变更日志 · 2026-11` 下（2026-11-13） |
| 拆分后全量回归 | `node tests/run-all.js` | **16/16 通过**（2026-11-13） |
| 按页面重排 | 目录清单 + 索引内链 + 旧册名 grep | 6 个页面册（行动中心 6.2KB / 数据分析 4.6 / 复盘 4.1 / 理财 4.1 / 奖励 4.5 / 设置 3.5）+ 地基 14.9KB + 日志 2 册；索引 9 条内链全部存在；旧册名仅剩历史叙述（2026-11-13） |
| `tools/git-guard.ps1` 自检 | `pwsh -File life-system/tools/git-guard.ps1 -Message "docs(git-flow): …"` 与 `-Message "update"`（反例） | 正例 `error=0 warn=1`（暂存为空）、反例 `error=2` 并拦下 `update`（2026-12-14） |
| 文档体检 | `pwsh -File tools/agent-lint.ps1` | `error=0`（2026-12-14，本次改 AGENTS/skills/git-flow/status 之后） |
| 分支前缀改 `feat/` 后 | 建临时 `feat/guard-test` → `git-guard.ps1` → 删分支；`node tests/run-all.js` | 闸门认 `feat/*`（无分支名 WARN），17/17 通过（2026-12-14） |
| hook 拦截（反例） | `git commit --allow-empty -m "update"` | 被 `commit-msg` 拦下，报 2 条 ERROR，HEAD 未动（2026-12-15） |
| hook 放行（正例） | `git commit -m "chore(hooks): …"`（本次提交本身） | 钩子打出 `error=0 warn=0`，提交落 `dev`（2026-12-15） |
| pre-push 测试链路 | `sh .githooks/pre-push` | 全量 19 套件通过、退出码 0（2026-12-15） |
| 5.1 兼容 | `powershell.exe -File tools/git-guard.ps1 -Message "docs(hooks): 测试"` | 加 BOM 后正常输出、`error=0`（2026-12-15） |
| 桌面启动入口 | 读回桌面快捷方式属性 | Target=`启动生活系统.bat`、WorkDir=项目根、Icon=`assets\life-system.ico,0`、目标存在；ICO 7 帧（16/24/32/48/64/128/256）；`GET /assets/favicon.png` 200；17 套件全绿（2026-12-03） |
| Agent 架构 + Git Flow 文档 | 文件清单 + 链接 + 分支表核对 | `.Agent/README.md`、`skills/git-flow/SKILL.md` 已建；AGENTS §7 / SOP-6/7/11 / 07 §1.3 已互链（2026-12-07） |
| 只动文档后的全量回归 | `node tests/run-all.js` | **17/17 通过，退出码 0**（2026-12-07） |
| 发版前全量回归（含 shell / review 合并） | `node tests/run-all.js` | **17/17 通过，退出码 0**（2026-12-14，`v1.0.0` 合并前） |
| AI 周评套件 | `node tests/weekly-brief.test.js` | **79 通过 / 0 失败**（内存库 + 临时目录，不碰真实库；2026-12-15） |
| `aiReviews` 往返与覆盖 | `node tests/db.test.js` | **78 通过 / 0 失败**（新增 1d 段：往返、同 id 覆盖不新增不软删、换模型并存） |
| 合回 dev 前全量回归 | `node tests/run-all.js` | **19/19 通过，退出码 0**（2026-12-15，含 `weekly-brief` 与 `health`） |
| 真实库副本 `--no-llm` 冒烟 | `node tools/weekly-brief.js --db <副本> --no-llm --out <临时>` | 产出 `2026-W50.packet.json` 5.9KB + `2026-W50.prompt.md` 5.4KB，事实与缺失项结构正确（2026-12-15） |
| 文档体检 | `pwsh -File tools/agent-lint.ps1` | `error=0 warn=1`（warn 是历史遗留 `.Agent/tmp-server.log`；2026-12-15） |
| MCP 套件 | `cd mcp && npm test` | **28 通过 / 0 失败**（cli 3 / client 7 / tools 15 / protocol 1 + 真 SDK stdio 端到端；2026-12-16） |
| 合回 dev 前全量回归（含 mcp 桥接） | `node tests/run-all.js` | **20/20 通过，退出码 0**（2026-12-16） |
| 文档体检 | `pwsh -File tools/agent-lint.ps1` | `error=0 warn=0`（2026-12-16，MCP 改动之后；worktree 内） |
| L-019 三批改完全量回归 | `node tests/run-all.js` | **21/21 通过，退出码 0**（2026-12-19；store 50 / store-save 17 / server-http 36 / db 82 / consistency 10） |
| L-019 真实服务验证 | 重启 8848 后 `Invoke-RestMethod` | `/api/db/backups` 5 份完整性 ok；`/api/db/revs` 正常；`/api/db/diagnose` today=2026-12-19；`app.js` gzip 后 19,966 字节（原文 68,724） |
| L-020 三笔拆分后全量回归 | `node tests/run-all.js` | **21/21 通过，退出码 0**（2026-12-20；template 147） |
| L-020 浏览器冒烟 | 8899 起 `createServer()` 只读服务 + 内置浏览器逐页切换 | 7 页全部渲染、9 个样式表与 13 个模板脚本全部加载、控制台无 warn/error（2026-12-20，服务已停） |
| L-006 分层 + knowledge 同步后文档体检 | `pwsh -File tools/agent-lint.ps1` | `error=0`（2026-12-20；warn 只剩 01 / 07 两册体量超 30KB 预算，属既有状态） |

## 交付物

- `assets/life-system-icon.png`（512×512，四角透明）、`assets/life-system.ico`（7 帧）、`assets/favicon.png`（64×64，`index.html` 的 `<link rel="icon">` 指向它）。
- 桌面快捷方式 `生活系统.lnk` —— 双击先等 8848 就绪（行情 / 快照 / 提醒由常驻服务后台跑，bat 不再先同步抓行情、不等行情返回），再起 8848 隐藏 node，再开浏览器；与直接跑 bat 等价。快捷方式本身不入库（每台机器路径不同）。

## 未决（需要你拍板）

1. ~~**唯一真相仓库**~~ → **已定**（2026-12-03）：`Tools/.git`；旧 `life-system/.git` 移到 `_private/life-system.git.bak`。
2. ~~**118 项未提交改动**~~ → 已于 2026-11-13 拆 4 笔提交完成（见 L-001）。
3. ~~**`docs/` 权威范围**~~ → **已定**（2026-12-20）：根目录只留 `ARCHITECTURE.md` / `REQUIREMENTS.md` / `项目逻辑链表.md` 三份现行权威，其余按 design / research / archive / study 分层，索引见 `docs/README.md`（L-006）。
4. ~~`archive/` 去留~~：**已完成**（2026-11-13）——基线 `git mv` 进 `tests/fixtures/`，`verify-split.mjs:13` 改读新路径，`archive/` 空目录已删；同步改掉 8 份文档里的 `archive/` 路径与 `README.md:125` 的过时句。
5. **仓库转 public**：GitHub Settings → Danger Zone，或授权用 API 改。
6. **历史邮箱**：`main` 上 6 个提交仍是 `KJM <kjm@zixel.cn>`；要清得重写远端历史 + force push（不可逆）。
7. **目录层级**：仓库根是 `Tools/`，应用在 `life-system/`；合并成单层需重写全部路径，建议单独一轮。
