# 状态索引

> 每次会话从这里进：先看"在办"表 → 找到本次任务所属的 track → 读 `status/<track>/STATUS.md` → 复述一句再动手。
> **只有真的在办的 track 才有文件夹。没活就不建，别预先铺空目录。**

## 在办

| track | 在做什么 | 状态 | 最近更新 |
|---|---|---|---|
| `infra` | 开源改造 + Agent 架构：L-023~L-028 均已合入 `dev`（服务自启 / 调度 / 早晚报 / 静默任务·PWA·WAL / 3 个动作 Skill / 知识库卫生）；`feat/ui-review-fun`（复盘趣事并入周复盘 + schema v21 + 12-26 审查项）已合入 `dev`，8848 已重启生效，旧趣事迁移待确认；2026-12-29 补齐 12 条机器化检查（schema/syntax 测试、lint 新检查、pre-push/pre-rebase），并精简 9 份 agent 指令文件（1318→639 行）；未推送；等 3 个决定 | 已交付 · 待验收 · 等 3 个决定 | 2026-12-29 |
| `health` | 健康页四件套 + 三围 + 月提醒 + 健康积分改版；2026-12-29 AI 体型提示词工坊（15 项围度 → 4 段提示词复制 → AI 回复存档）与每日营养（今日营养卡 + 记一笔 / 改目标，schema v23 / VERSION 2.13.0；蛋白按阶段减脂 1.8、维持/增肌 1.6 g/kg + 脂肪 25% 保底 0.8g/kg）均已合入 `dev`；同日训练热力图迁到数据分析页，健康页训练卡只留表单与列表 | 已交付 · 待验收 | 2026-12-29 |
| `shell` | S-017 石墨终端灰色主题（第三套主题 Graphite Terminal，设置页三卡 + 侧栏循环 + 持久化）已合入 `dev` 待验收；侧栏 80px（S-016）、方案 A 习惯胶囊（S-015）、方案 B 图标轨道（S-014）也均已合入 `dev` 待验收；S-008~S-013 已合入 `dev` | 已交付 · 待验收 | 2026-12-31 |
| `life` | 2026-12-29 周复盘三格清单（方案 A：亮点 / 不足 / 下周 3 件事各 3 个单行格、最多 3 条，VERSION 2.9.0）已合入 `dev` 待验收；2026-12-19 习惯生命周期两态（进行中 / 已归档）；2026-12-27 年度目标卡改造（VERSION 2.8.0）已合入 `dev` | 已交付 · 待验收 | 2026-12-29 |
| `report` | 数据分析页加深理解：五维周评分 + 星期节律两张图已落地；2026-12-29 年度训练热力图从健康页迁入（年度训练卡），均待验收 | 已交付 · 待验收 | 2026-12-29 |
| `tasks` | P3 子任务清单 checklist 已合入 `dev`（schema v19，VERSION 2.6.0），等实机验收 | 已交付 · 待验收 | 2026-12-26 |

## 全部 track（分域地图）

| track | 覆盖什么 | 代码 | 数据 / 测试 |
|---|---|---|---|
| `life` | 习惯打卡、习惯日志、周评月评、目标、年度目标、趣事、生活面板 | `js/domain/engine.js`、`js/ui/app-life.mixin.js`（打卡 / 目标 / 热力图）、`js/ui/app-review.mixin.js`（周月复盘 / 趣事） | `habits` `habitLogs` `weekScores` `weekSummaries` `monthSummaries` `goals` `yearGoals` `funEvents` · `engine` `store` 套件 |
| `tasks` | 待办、任务清单、行动项（含依赖链） | `js/domain/tasks.js` | `tasks` `taskLists` `actions` · `tasks` `deps` 套件 |
| `points` | 积分规则、商城兑换 | `js/domain/points.js`、`js/ui/app-shop.mixin.js` | `points` 套件 · 增删奖励见 SOP-9 |
| `report` | 报表、看板 | `js/domain/report.js`、`js/domain/dashboard.js` | `report` 套件 |
| `anniversary` | 纪念日、农历换算 | `js/domain/anniversary.js`、`js/domain/lunar.js` | `anniversary` 套件 |
| `wealth` | 理财面板、行情、评分规则 | `js/domain/wealth-engine.js`、`js/data/wealth-*.js`、`js/ui/wealth-panel.js`、`js/core/wealth-rules-config.js` | `transactions` `budgets` `financeSummaries` · 规则块改动见 SOP-3 |
| `health` | 健康页：体重与 BMI、训练周目标、体检复检、伤病复发、健康积分、AI 体型提示词工坊 | `js/domain/health-engine.js`、`js/ui/app-health.mixin.js`、`js/domain/points.js`（健康积分） | `bodyMetrics` `workouts` `bodyChecks` `injuries` `bodyReports` · `health` 套件 |
| `shell` | 主壳、页面路由、渲染模板、样式 | `js/ui/app.js`、`js/ui/templates/`（按页模板）、`js/ui/*.mixin.js`、`index.html`、`css/` | 2026-12-23 |
| `sync` | Obsidian 同步 | `server-sync.js` | `server-sync` 套件 |
| `infra` | 跨功能的地基：`server.js`、`db/schema.js`、`js/data/store.js`、测试框架、`docs/`、`.Agent/`、仓库与提交 | 上述 + `tests/run-all.js` | `db` `consistency` `data-quality` 套件 |

> 分域依据是 **数据集合 + domain 模块 + 测试套件**，不是我听来的业务故事。发现某块划错，改这张表就行，别另开一套分类。

## 六条规则

1. **一个 track 一个 `STATUS.md`**，不再有全局大状态文件（原来那个已并入本表和 `infra`）。
2. **跨 track 的活进 `infra`**：改 `db/schema.js`、`server.js`、`store.js`、文档、提交策略——这些一改就影响所有功能，摊到每个 feature 只会重复四遍。
3. **没活不建目录**。空 STATUS 比没有更糟，它会让下个会话以为这里有人在干。
4. **收工两处都要写**：本 track 的 `STATUS.md`，以及本文件"在办"表的 `状态` / `最近更新` 两列。表不更新，索引就失效。
5. **只写现在**。历史在 git log 和 `experience/`，不要往状态文件里堆日记。
6. **只留快照，别写日记**：本表和每个 `STATUS.md` 都要瘦，`STATUS.md` ≤ 28KB（`agent-lint` 卡）；超了先删过时历史（历史去 git log / knowledge / experience 查）。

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

