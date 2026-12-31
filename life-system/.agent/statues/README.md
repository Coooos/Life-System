# Statues 接口

`statues` 是本仓库沿用的目录拼写（与 Version10 脚手架一致），职责是任务状态与恢复入口。先读 [current.md](current.md)（≤ 25 行，只放在途任务与上一任务一句话），需要历史时查 [index.md](index.md)（append-only，一行一条），再读对应日期文件。任务分支只写自己的日期文件；`current.md` 与 `index.md` 由合并方在集成工作树更新，写权限见根目录 [AGENTS.md](../../AGENTS.md#写权限)。

- 文件名：`YYYY-MM-DD-topic.md`；同一主题沿用原文件，不按天另起新档。
- 归档：任务标 `done` 时把正文留在日期文件内，在 `index.md` 追加一行结论，并从 `current.md` 移除；`current.md` 只保留在途任务与一行「上一完成任务」。
- 状态：`planned`（待做）、`running`（进行中）、`blocked`（有明确阻塞）、`done`（约定交付已完成）。已合入 `dev` 待实机验收的任务可标 `done`，但必须在「阻塞与未验证项」写清待验收点。
- 更新时机：任务开始、范围/假设改变、完成一个验证阶段、阻塞、任务结束。证据写仓库内相对链接，机器环境与命令写实际值，不编造。
- 已完成任务保留原记录；状态与结论冲突时在 `index.md` 追加「更正」行，不改写历史行。可复用结论另写进 [experience](../experience/experience.md)。

## 新建任务记录

模板：

```markdown
# 任务标题

- 状态：planned / running / blocked / done（选一个）
- 更新：YYYY-MM-DD HH:mm（Asia/Shanghai）
- Track：infra / health / shell / life / report / tasks
- 目标与验收范围：做什么、怎么算验收通过
- 改动与验证：提交/分支、跑了什么命令、输出摘要
- 阻塞与未验证项：具体缺失条件（没有写「无」）
- 下一步：可直接执行的动作（结束写「无」或明确后续事项）
```

必填字段：`状态`、`更新`、`目标与验收范围`、`阻塞与未验证项`、`下一步`。单条记录 ≤ 120 行；历史细节留在记录正文或 git 历史，不往 `current.md` 堆。

## Track 分域地图（LifeOS 保留的任务分类）

原 `status/<track>/STATUS.md` 已迁移为带日期的 `statues` 记录（每个 track 一条快照，见 `index.md`）。后续新任务不再按 track 建常驻目录，而是新建日期记录并在 `Track` 字段标注归属；**跨 track 的活一律归 `infra`**（改 `db/schema.js`、`server.js`、`store.js`、文档、提交策略）。

| track | 覆盖什么 | 代码 | 数据 / 测试 |
|---|---|---|---|
| `life` | 习惯打卡、习惯日志、周评月评、目标、年度目标、趣事、生活面板 | `js/domain/engine.js`、`js/ui/app-life.mixin.js`（打卡 / 目标 / 热力图）、`js/ui/app-review.mixin.js`（周月复盘 / 趣事） | `habits` `habitLogs` `weekScores` `weekSummaries` `monthSummaries` `goals` `yearGoals` `funEvents` · `engine` `store` 套件 |
| `tasks` | 待办、任务清单、行动项（含依赖链） | `js/domain/tasks.js` | `tasks` `taskLists` `actions` · `tasks` `deps` 套件 |
| `points` | 积分规则、商城兑换 | `js/domain/points.js`、`js/ui/app-shop.mixin.js` | `points` 套件 · 增删奖励见 SOP-9 |
| `report` | 报表、看板 | `js/domain/report.js`、`js/domain/dashboard.js` | `report` 套件 |
| `anniversary` | 纪念日、农历换算 | `js/domain/anniversary.js`、`js/domain/lunar.js` | `anniversary` 套件 |
| `wealth` | 理财面板、行情、评分规则 | `js/domain/wealth-engine.js`、`js/data/wealth-*.js`、`js/ui/wealth-panel.js`、`js/core/wealth-rules-config.js` | `transactions` `budgets` `financeSummaries` · 规则块改动见 SOP-3 |
| `health` | 健康页：体重与 BMI、训练周目标、体检复检、伤病复发、健康积分、AI 体型提示词工坊、每日营养 | `js/domain/health-engine.js`、`js/ui/app-health.mixin.js`、`js/domain/points.js`（健康积分） | `bodyMetrics` `workouts` `bodyChecks` `injuries` `bodyReports` `nutritionLogs` · `health` 套件 |
| `shell` | 主壳、页面路由、渲染模板、样式 | `js/ui/app.js`、`js/ui/templates/`（按页模板）、`js/ui/*.mixin.js`、`index.html`、`css/` | `template` 套件 |
| `sync` | Obsidian 同步 | `server-sync.js` | `server-sync` 套件 |
| `infra` | 跨功能的地基：`server.js`、`db/schema.js`、`js/data/store.js`、测试框架、`docs/`、`.agent/`、仓库与提交 | 上述 + `tests/run-all.js` | `db` `consistency` `data-quality` 套件 |

## 和其他文件的分工

| 文件 | 回答 | 变化频率 |
|---|---|---|
| `AGENTS.md` | 这项目怎么干（规则、路由、硬约束） | 很少 |
| `.agent/statues/` | 现在干到哪（本目录） | 每次任务进出 |
| `.agent/knowledge/` | 代码现在长什么样（页面册 + 地基册 + 索引） | 结构变了才动 |
| `.agent/experience/` | 哪里翻过车 | 只在用户要求时 |
| `.agent/skills/` | 可复用流程与动作方法 | 流程变化时 |
