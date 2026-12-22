# 状态索引

> 每次会话从这里进：先看"在办"表 → 找到本次任务所属的 track → 读 `status/<track>/STATUS.md` → 复述一句再动手。
> **只有真的在办的 track 才有文件夹。没活就不建，别预先铺空目录。**

## 在办

| track | 在做什么 | 状态 | 最近更新 |
|---|---|---|---|
| `infra` | 开源改造 + Agent 架构：简版 Git Flow 已落地；2026-12-14 两条任务分支合回 `dev`、发 `v1.0.0` 到 `main` 并推送远端；同日吸收实习期 Git 规约（§九 场景处置 + `tools/git-guard.ps1` 提交自检），分支前缀统一为 `feat/`、`CONTRIBUTING.md` 补 PR 模板；同日修 `store.writeKey` 的 keepalive 64KB 静默失败；2026-12-15 AI 周评闭环（`tools/weekly-brief.js` + `ai_reviews`，SCHEMA_VERSION 15）已合回 `dev`；同日装 `.githooks/`（`commit-msg` 走闸门、`pre-push` 跑全量测试）；2026-12-16 图集新增 `09-Git开发流程.html`；同日新增 `mcp/` 本地 MCP Server（L-018：1 只读 + 10 写工具，28 条 mcp 测试，run-all 20 套件）已合回 `dev`；`stash@{0}` 只剩习惯强度的旧改动待清；GitHub 已恢复连通，本地 `dev` 已推送到 `origin/dev`（`60e9b8b`）；**2026-12-19 L-019 商业化对齐加固**（分支 `feat/commercial-hardening`，从 `dev` 出、3 笔提交，尚未合回）：弹层 ESC/焦点陷阱/焦点归还 + 统一输入弹层 + `aria-current`、集合版本号 `rev` + `baseRev`/409 防覆盖 + 跨标签页同步、静态 gzip + ETag、备份列表与一键恢复 + 每日自动快照、导出 `schemaVersion` + 导入校验扩展 + 诊断改本地日期；21 套件全绿，8848 已重启验证；**已 `--no-ff` 合回 `dev`（`1de823a`）并删掉任务分支，本地 `dev` 领先 `origin/dev` 一批提交（含本轮结构拆分）、尚未推送**；**2026-12-20 L-020 结构拆分 + L-006 docs 分层**（分支 `refactor/structure-split`，5 笔提交）：模板 `app-templates.js` 拆成 `js/ui/templates/` 13 个文件、主壳 `style.css` 保序拆成 `01-base`…`07-skin`、复盘与趣事拆到 `app-review.mixin.js`、`docs/` 分成 根（权威）/ design / research / archive / study 并补 `docs/README.md` 与 `tools/oneoff/README.md`；21 套件全绿 + 浏览器 7 页冒烟无报错，ARCHITECTURE / README / 项目逻辑链表 / knowledge 8 册 / sync-knowledge 路径已同步；剩仓库转 public、历史邮箱、目录层级 3 个决定；**2026-12-21 L-021 AI 桥接**（`feat/ai-bridge` → 合回 `dev`）：`tools/agent-brief.js`（`packet/submit/list/show`，交互式 Agent 周评 → `aiReviews` + Obsidian，`agent-brief.test.js` 38 条进 run-all，22 套件）、修自动新建 AI 周评 md 缺「覆盖周：」导致重写覆盖的缺口、MCP `rev`→`baseRev` + 409 `conflict`（65 条）、`docs/AI-BRIDGE.md` + 豆包 Skill `life-system-bridge` + `docs/research/2026-12-21-产品成熟度对标与AI桥接方案.md` | 进行中 · 待推送 · 等 3 个决定 | 2026-12-21 |
| `health` | 健康页四件套 + 三围 + 月提醒；2026-12-16 健康积分改版（训练 2 / 周达标 10 / 体检 20 / 按时复检 10）已合入 `dev`；同日顶部四张概览卡宽屏改四列铺满（≤1280px 2×2） | 已完成 · 无在办 | 2026-12-16 |
| `shell` | 前端商业化改造（线性图标 / 圆角阴影 token / 列表改分隔线）已完成；2026-12-16 侧栏重排 + 设置改嵌入页已合入 `dev`；2026-12-17 LifeOS 暖纸换肤（`feat/ui-lifeos-skin`）已交付待验收；2026-12-18 设计 token 收敛到 `css/tokens.css` 单一来源（`refactor/ui-tokens`，零视觉变化）已交付待验收；**2026-12-21 午夜终端 UI 重构 v7 双主题（`feat/ui-night-terminal`，基础层 + 行动 / 洞察 / 理财三域并行重写 + 全站亮暗审计对比度 AA 修复）已合回 `dev` 待验收**；**2026-12-22 五页排版 AABBB（`feat/ui-layout-aabbb`：行动中心 A 今日主舱 / 复盘 A 评分台 / 健康 B 体检报告单 / 理财 B 交易三栏 / 数据分析 B Bento 总览，新增 `css/08–12` 五个排版层 + `deck*/review*/hr*/wd*/bento*` computed，template 断言重写 334 通过，run-all 22/22，副本 8861 亮暗全站审计 0 错 0 溢出 0 低对比，knowledge 01/02/03/04/07/10 + 08 已同步）已合回 `dev` 待验收**；**2026-12-22 奖励 B 货架橱窗 + 设置 C 运维终端（`feat/ui-layout-bc`：`T.shop` 重写 `.shop-page`（页头/余额条/分类 chips/4 列货架 `rw-grid4`/7:5 流水与规则两栏，流水 `rwFeed` 10 条折叠）、`T.tail` 重写 `.settings-page.ops-page`（`ops-top` 页头 + 12 栏 `ops-c4` 外观/复盘评分/收支分类 + `ops-cmd` 两条命令行 + `ops-db` 数据库 7:5 集合表/备份时间线 + `ops-degrade` 降级态），新增 `css/13-rewards-showcase.css` 与 `css/14-settings-ops.css`，`app.js` 新增 `dbVersion/dbLoadedAt/dbDiagnosisAt/dbFileName/dbOverview/opsWeightSum/opsMonthScore/fmtStamp` 并修 `backupDbNow` 把 `d.backup` 对象赋给 `lastDbBackup` 的 TypeError，`icons.js` +4 图标，template 断言 422 通过，run-all 22/22，副本 8861 亮暗全站审计 0 错 0 溢出 0 低对比 + BC 全交互通过，knowledge 05/06/07 + 08 已同步）已合回 `dev` 待验收**；**2026-12-22 项目体检两轮（6 域 + 4 域并行 `fix/hc-*` / `fix/hc2-*` 分支全部 `--no-ff` 合入 `dev`，63 个提交，未 push；dev `afff05d`，`node tests/run-all.js` 44 套件全绿（template 425 / engine 221 / points 128 / report 38 / dashboard 66 / health 88 / hc-ui-edge 55 / hc2-data-month-guard 192 / mcp 67）；8848 已重启 PID 31064，合并副本 8861 审计 consoleErrors 0 / overflow 0 / 对比度 0 低 / appFailures 0 / test.html 29/0 / wealth-browser 55/0；knowledge 01/02/04/05/06/07/08 + README / ARCHITECTURE / CONTRIBUTING / skills.md 已同步；S-012 见 `status/shell/STATUS.md`）已合回 `dev` 待验收**；**2026-12-23 第三阶段收尾（五路并行 `fix/p3-semantics` / `fix/p3-backend` / `refactor/p3-clean` / `fix/p3-ui` / `docs/p3-knowledge` → 串行 `--no-ff` 合入 `dev`，`RULES.VERSION` 2.5.0、发 `v1.5.0`：口径三条（全勤整月 / score@ym 只升不降 / streak 全局连续 `streakPlan`）、主库 streak 流水对账（54→26 条、余额 837→737）、`db.purge` 事务化、ai-review marker id 摘要化、第二批死代码与旧样式清理 + 快速捕捉弹层删除 + 未引用资源删除、界面 9 项小修 + 理财面板 emoji→`<ui-icon>`、knowledge 01/07 拆分 ≤30KB；run-all 45 套件全绿、agent-lint 0/0、8861 副本审计全 0；S-013 见 `status/shell/STATUS.md`）已合入 `dev` 待验收** | 已交付 · 待验收 | 2026-12-23 |
| `life` | 2026-12-19 习惯生命周期对齐滴答清单：「进行中 / 已归档」两态（旧「停用」并入已归档），归档保留打卡记录与历史统计（按存在期，热力图 / 月评分照常）、不再占名额、一键恢复进行中，删除才清空记录；此前习惯强度分（Loop 指数衰减）+ 弹性排程、复盘页调整（生活趣事卡迁入复盘页 + 周评分 10 分制）已合入 `dev` | 已交付 · 待验收 | 2026-12-19 |
| `report` | 数据分析页加深理解：五维周评分 + 星期节律两张图已落地，等用户看真实数据验收 | 已交付 · 待验收 | 2026-12-02 |
| `tasks` | 2026-12-19 今日任务周期排程与生命周期（`feat/task-recurrence`，8e250c3 + `feat/task-fixed-weekday`，a88fd45）：与习惯同款的每天 / 每 N 天 / 每周 N 次 + 每月排程（`tasks.schedType/schedN/active` + 新集合 `taskLogs`，`SCHEMA_VERSION 15→16`），启用 / 暂停 / 归档三态 + 已暂停 / 已归档池，今日页 / 行动中心 / 看板 / 日历 / 抽屉 / MCP 全部接入；随后同日按用户要求对齐滴答清单：新增 `weeklyOn`（每周几，默认周三），`everyN / weeklyOn / monthly` 改为固定日只在当天出现（非排程日 rest、错过不补、永不逾期），非排程日不进今日任务 / 无需区 / DOM，看板仍展示「下次 MM-DD」、日历只在排程日显示，抽屉 / 看板 rest 显示禁用「今日无需」；真实主库已配置剪头发 monthly/1（每月 19 日）与给家里人打电话 weeklyOn/3（每周三）；同日行动中心「今日行动」行改版：按用户要求习惯行名称前加 30px sprout 图标块 `.ac-habit-ico`，任务 / 习惯行统一 `--ac-raise` 浮起白卡皮肤（不再用蓝 / 青绿底色与左边条区分，卡头去掉彩色圆点图例，改为「今日任务 N · 今日习惯 M」加粗计数），悬停描边加深 + 浮影；同日稍早顶部 v5 去掉「目标完成率」卡 → 三卡（本周训练 / 月评分 / 习惯打卡率）+ 小月历，1516 三卡各 243×187、≤1180 折 2 列 + 打卡率通栏；更早顶部 v3/v4、列表「今日行动」合并卡、目标折叠区只留列表、看板不显示目标、三视图统一工作台、日历节假日/倒数日、看板习惯彩色卡片均完成；2026-12-20 修 P0①「周期任务状态黑洞」（`fix/recurring-status-guard`，a9f9a55）：周期任务 `status` 只允许 `todo` / `archived`，`done` / `inbox` / `doing` 一律视为脏数据——`isRecurringActive` 不再把 `done` 判成不启用（任务不再从今日任务 / 今日无需 / 今日已完成 / 已暂停池 / 已归档池 / 看板 / 日历同时消失且无法恢复），新增 `RECURRING_STATUSES / isRecurringStatusValid / normalizeRecurringStatus`，app 启动与 `reloadAll()` 自愈并落库，`setTaskSchedule` 单次转周期时纠正状态，MCP `life_update_task` 写前校验（不合法 `validation_error` 且不写库）；MCP 套件 29→30，21 套件全绿 + 副本库 8849 浏览器验收 14 项；2026-12-20 修 P0②「已暂停 / 已归档的周期任务仍可被标记完成」（`fix/recurring-complete-guard`，35c5da8 + docs 966784d，基于含结构拆分的 dev d9b9e5e，已 `--no-ff` 合入 `dev` ee7d4fa，合并后 21 套件复跑全绿；抽屉模板为 `js/ui/templates/action-center.js`）：新增领域闸门 `recurringCompleteBlock`（archived / paused / rest 都拦），UI `completeAction`（`toggleTask` / `moveTaskToStatus` 同路径）与 MCP `life_complete_task` 同闸且不写库，抽屉对暂停 / 归档显示禁态「已暂停」/「已归档」，MCP `life_update_task` 新增 `active`（周期任务启用 / 暂停；对已归档传 `active=true` = 恢复并启用）；MCP 套件 30→31，21 套件全绿 + 副本库 8849 浏览器验收 38 项；2026-12-20 三条 P0 并行修复合入 `dev`（③ `fix/oneoff-archive-delete` 03ec78d：单次任务「已归档任务」池 + 恢复/删除入口，抽屉补「已归档」选项与共享「删除任务」，`confirmRemoveAction` → `askConfirm` → `removeAction`；④ `fix/recurrence-anchor` d1f4d67：`Tasks.anchorChangeBlock` 守卫周期起始日清空/固定日改到过去，UI `setTaskAnchor` 与 MCP 同规则，改锚点不动 taskLogs；⑤ `fix/schedule-log-reset` 3b15a59：有效排程变化清空旧 taskLogs 整桶，UI `setTaskSchedule` 与 MCP 同语义、同值不清），21 套件全绿（template 164 / mcp 21 项）+ 合并后副本库集成浏览器验收 29+28+27 项全过；**2026-12-21 P1① 结束重复 / 单次例外 / 错过留痕**（三条 `fix/*` 从 `dev` 63c440a 出、独立 worktree 并行，已串行 `--no-ff` 合入 `dev` 并删分支：`fix/p1-foundation` 109e4c4 → d7f0719（schema v17 `tasks.end_date`、domain 16 个新纯函数 + `past_end` / `ended` / `skipped` / `state:"skip"`、`taskLogs` 值域 `true/"done"/"skip"/"moved:YYYY-MM-DD"`、`validateDump` 排程字段与 `taskLogs` 校验）、`fix/p1-end-mcp` 292a029 → fe61cfd（`life_create_task`/`life_update_task` 加 `end_date` 与 `exception{date,action:skip|move|clear,to_date?}`、`life_query` 过滤 ended 并附 `recurrence` 摘要、`life_complete_task` 拦 ended/skipped、weekly-brief `openDue` 排除 ended；不新增工具）、`fix/p1-end-ui` e593c48 → 9dac660（表单「结束重复（可选）」、抽屉结束重复编辑 + 单次例外与错过区、底部「已结束重复」折叠池、日历 `.skip/.moved/.missed` chip、看板卡 endLabel 与 `boardCols` ended 守卫；ended 为派生态不自动归档）；dev 21 套件全绿（template 199 / db 89 / store 63 / weekly-brief 86 / mcp 49）；集成 worktree 副本库 8851–8853 浏览器验收 `p1-end` 79 项 + P0 回归 oneoff 29 / anchor 28 / schedlog 27 全过、console 无报错、真实主库 hash 未变；**2026-12-21 P1② 周期任务 × 积分 / 周报 / 统计脱钩打通**（`fix/p1-core` c98ea30/e7b780f → 142452d；`fix/p1-weekly` 65cc9e2/2abf45a → a19ce94；`fix/p1-mcp` faf49b2 → d34be3b；`fix/p1-ui` 4eadcb0 → e4060b6，均 `--no-ff` 合入 `dev` 并删分支/worktree/junction；不改 schema/server，SCHEMA_VERSION 保持 17）：新增 `Tasks.taskCompletionSummary / weeklyGoalProgress`（单次 `status=done+completedAt`，周期只认 `taskLogs` 的 `true/"done"`，skip/moved 源日不算完成，改期移入完成计 done，missed 仅固定日排程过去日）；`RULES.POINTS` 加 `taskDone:1 / taskWeek:5 / taskSince:"2026-12-21"`（不回刷旧账），`Points.earnTaskDone / earnTaskWeek` + `rebuild` 第 10 步（已过生效日不回刷、幂等、只奖不罚、同日取消再完成不重复），UI 完成任务（`completeAction / toggleTask / addBoardTask / moveTaskToStatus / onTaskStatusChange`）与 MCP `life_complete_task / life_update_task` 发分、积分规则卡加两条规则；仪表盘新增「本月任务」卡、`Dash.month.tasks`；月报「二、本月事实」加本月任务行；复盘页 `weekTaskStats` 摘要行；`weekly-brief.js` `facts.tasks` 增 `skipped / moved / missed / counts` 且 skip/moved 不入 completed、`openDue` 保持 P1①；dev 21 套件全绿（tasks 通过 / points 116 / dashboard 58 / report 33 / weekly-brief 114 / template 242（含并行 P1⑥③④⑦ 断言并解冲突）/ db 123 / store 87 / mcp 桥接 58（tools 46））；集成 worktree 副本库 8851–8853 浏览器验收 `p1-pts` 36 项 + P1① 回归 `p1-end` 79 项 + P0 回归 oneoff / anchor / schedlog 全过、console 无报错、真实主库 SHA256 前后一致、8848 PID 26708 未重启；**同日续合入 P1③④⑥⑦**（`fix/p1-validation-unify` e65ea36 → 0f7be12：UI/store/MCP 三层校验收敛到 domain `scheduleLimit / scheduleDefaultN / scheduleParamBlock / taskFieldErrors`，写入口越界直接拒、动态 min/max、拒后复原；`fix/p1-ui-history-calendar` 5cbb724 → 8a0aebf：`Tasks.completionHistory` + 抽屉完成历史、`occurrenceMark` 对 daily/weekly 降噪、今日页 `todayActions` 返回全量并删 `moreActionCount`）与 **P1⑤ 级联 rev**（`fix/p1-cascade-rev` 438daad + ef82482 → 96def8b：`_cascade / _bumpCascadeRevs`，只对实际变化的子集合 bump rev 并返回 `cascadeRevs`）；**P2① 四种排程 + schema v18**（`fix/p2-schedule-types` 5b30a34 → 68a1528：`SCHEMA_VERSION 17→18`，`tasks` 加 `sched_extra / remind_time`（DDL+cols+colMap+COLUMN_UPGRADES+`rules-config.js` 镜像），`TASK_SCHEDULES` 扩 `weeklyDays / monthlyWeekday / yearly / lunarYearly`，`lunar.js` 增 `solar2lunar`，`tasks.js` 增 `scheduleExtraBlock / scheduleDefaultExtra` 归一与固定日语义，store/MCP/UI 全链路接入，anniversary/db/tasks/store/template/mcp-tools 测试补断言）；合并后 `node tests/run-all.js` 21 套件全绿（tasks 通过 / engine 163 / store 105 / points 116 / report 33 / dashboard 58 / db 129 / weekly-brief 114 / template 260 / mcp 桥接 62（tools 50））；**schema v18 收尾**：备份主库 `db/backups/life-system-before-schema18-20261221-042149.db`，停旧 8848 PID 26708 起新 PID 20768，`/api/health` ok、主库 `schema_meta.version=18`、`tasks` 含 `sched_extra` / `remind_time`、20 条有效任务完好；`remind_time` 仅落 schema+校验；**同日 P2 全线收尾（dev `5650a00`，均 `--no-ff`、未 push、分支/worktree 已清理）**：**P2-D 引擎统一**（`fix/p2-engine-unify` → `7738734`，新增 `js/domain/schedule-engine.js` 共享日期原语 + `normalizeBaseSchedule/baseScheduleLabel/isBaseDue/defaultIsDone`，`engine.js` 与 `tasks.js` 委托共享 core 并保留各自 limits/默认值/非法日期差异，engine 163→215）；**P2-B 任务提醒**（`fix/p2-reminder` → `552e623`，`remindTimeOf / dueReminders(tasks, taskLogs, today, nowHHMM)`，`app.checkReminders` 30s 轮询 + 会话内去重 + flash/Notification（仅已授权），两处添加表单提醒输入 + 行/看板 `⏰` + 抽屉设置/清除，浏览器 21/21）；**P2-C 周期任务总览页**（`fix/p2-overview` → `9be6d1d`，`page==='recurring'` → `T.recurring`，5 汇总卡 + active/paused/ended/archived 四分组 + 行操作复用既有生命周期方法，行动中心新增「周期总览」入口，`app.recurringOverview()` computed，浏览器 44/44）；**P2-E 缺测试补全 + 回归审计**（`fix/p2-test-gap` `c54331a` → `5650a00`，4 个测试文件纯新增 +144 行：tasks 第 15 节 28 assert、db 16b、store 第 16 节、mcp tools 1 用例；审计未发现真实 bug、未改源码；dev 21 套件全绿：template 330 / db 133 / store 133 / engine 215 / weekly-brief 114 / points 116 / dashboard 58 / report 33 / health 88 / server-http 36 / store-save 17 / server-sync 24 / consistency 10 / mcp 桥接 63（tools 51），anniversary 单独 61/0；dev 副本库整轮集成冒烟 8868/9468 22/22 全过、0 console error，覆盖 P2-C 四分组 + 5 次生命周期迁移、P2-A 四类型标签、P2-B 到点提醒、P1③ 完成历史、P1⑦ 今日页 5 条全量、P1④ 日历降噪；8848 `/api/health` ok（PID 20768）、主库 `schema_meta.version=18`、`tasks` 含 `sched_extra/remind_time`、20 条有效任务）；文档已补 `knowledge/00`、`01`、`07`、`08` + `status/tasks/STATUS.md` + 本行 | 已交付 · 待验收 | 2026-12-21 |

## 全部 track（分域地图）

| track | 覆盖什么 | 代码 | 数据 / 测试 |
|---|---|---|---|
| `life` | 习惯打卡、习惯日志、周评月评、目标、年度目标、趣事、生活面板 | `js/domain/engine.js`、`js/ui/app-life.mixin.js`（打卡 / 目标 / 热力图）、`js/ui/app-review.mixin.js`（周月复盘 / 趣事） | `habits` `habitLogs` `weekScores` `weekSummaries` `monthSummaries` `goals` `yearGoals` `funEvents` · `engine` `store` 套件 |
| `tasks` | 待办、任务清单、行动项（含依赖链） | `js/domain/tasks.js` | `tasks` `taskLists` `actions` · `tasks` `deps` 套件 |
| `points` | 积分规则、商城兑换 | `js/domain/points.js`、`js/ui/app-shop.mixin.js` | `points` 套件 · 增删奖励见 SOP-9 |
| `report` | 报表、看板 | `js/domain/report.js`、`js/domain/dashboard.js` | `report` 套件 |
| `anniversary` | 纪念日、农历换算 | `js/domain/anniversary.js`、`js/domain/lunar.js` | `anniversary` 套件 |
| `wealth` | 理财面板、行情、评分规则 | `js/domain/wealth-engine.js`、`js/data/wealth-*.js`、`js/ui/wealth-panel.js`、`js/core/wealth-rules-config.js` | `transactions` `budgets` `financeSummaries` · 规则块改动见 SOP-3 |
| `health` | 健康页：体重与 BMI、训练周目标、体检复检、伤病复发、健康积分 | `js/domain/health-engine.js`、`js/ui/app-health.mixin.js`、`js/domain/points.js`（健康三类） | `bodyMetrics` `workouts` `bodyChecks` `injuries` · `health` 套件 |
| `shell` | 主壳、页面路由、渲染模板、样式 | `js/ui/app.js`、`js/ui/templates/`（按页模板）、`js/ui/*.mixin.js`、`index.html`、`css/` | 2026-12-23 |
| `sync` | Obsidian 同步 | `server-sync.js` | `server-sync` 套件 |
| `infra` | 跨功能的地基：`server.js`、`db/schema.js`、`js/data/store.js`、测试框架、`docs/`、`.Agent/`、仓库与提交 | 上述 + `tests/run-all.js` | `db` `consistency` `data-quality` 套件 |

> 分域依据是 **数据集合 + domain 模块 + 测试套件**，不是我听来的业务故事。发现某块划错，改这张表就行，别另开一套分类。

## 五条规则

1. **一个 track 一个 `STATUS.md`**，不再有全局大状态文件（原来那个已并入本表和 `infra`）。
2. **跨 track 的活进 `infra`**：改 `db/schema.js`、`server.js`、`store.js`、文档、提交策略——这些一改就影响所有功能，摊到每个 feature 只会重复四遍。
3. **没活不建目录**。空 STATUS 比没有更糟，它会让下个会话以为这里有人在干。
4. **收工两处都要写**：本 track 的 `STATUS.md`，以及本文件"在办"表的 `状态` / `最近更新` 两列。表不更新，索引就失效。
5. **只写现在**。历史在 git log 和 `experience/`，不要往状态文件里堆日记。

## 新建一个 track 的 STATUS 就照这个抄

```markdown
# <track> · 当前状态

> 上次更新：YYYY-MM-DD

## 正在做
- 任务：…… ｜ 状态：待开始/进行中/待验证 ｜ 依赖：……

## 下一步
第一个动作是什么（具体到文件和命令）。

## 已排除
| 方向 | 为什么 |

## 坑
- 这个 track 专属的、踩一次就够的坑。

## 验证
| 验什么 | 命令 | 结果 |
```

## 和另外三个文件的分工

| 文件 | 回答 | 变化频率 |
|---|---|---|
| `AGENTS.md` | 这项目怎么干（规则、路由、硬约束） | 很少 |
| `status/` | 现在干到哪（本目录） | 每次会话 |
| `knowledge/` | 代码现在长什么样（6 个页面册 + `07-地基.md` + `00-索引.md`） | 结构变了才动 |
| `experience/` | 哪里翻过车 | 只在用户要求时 |
