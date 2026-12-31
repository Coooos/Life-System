# .agent · Agent 架构总览

> 项目内的 agent 工作层。`../AGENTS.md` 是入口规则，本文件回答「`.agent` 里有什么、什么时候读写哪一块」。
> 结构对齐 Version10 脚手架：`.agent/{knowledge,skills,experience,statues}`；维护：架构或目录变化时。

## 四层结构

```
.agent/
├── README.md                 本文件：架构总览与读写边界
├── knowledge/                代码是什么样（合并回 dev 前更新，SOP-7）
│   ├── 00-索引.md            按问题找册（含 01 / 07 分册清单与导读）
│   ├── 01–06、10 页面册       行动中心 / 数据分析 / 复盘 / 理财 / 奖励 / 设置 / 健康
│   ├── 01-行动中心-*.md       行动中心 4 个分册：任务排程 / 提醒校验 / 习惯目标 / 视图测试
│   ├── 07-地基.md            跨页面主册：目录、加载顺序、RULES、全局红线
│   ├── 07-地基-*.md          地基 5 个分册：数据存储 / 接口托管 / MCP / 设计系统 / 测试发布
│   └── 08–09 变更日志        按月追加·一行摘要，脚本维护
├── skills/                   怎么干（流程变化时更新）
│   ├── skills.md             SOP 总纲（SOP-1…SOP-11）
│   ├── git-flow/SKILL.md     简版 Git Flow：分支、--no-ff 合并、发版、hotfix
│   ├── git-diff-knowledge-update/  合并前按 diff 更新知识库（含脚本）
│   ├── grill/SKILL.md        需求说不清时先追问（结论落 REQUIREMENTS.md）
│   ├── tdd/SKILL.md          测试先行：先写失败断言，再写最少实现
│   └── diagnosing-bugs/SKILL.md  硬 bug：造变红的回路 → 最小化 → 假设 → 埋点 → 回归
├── experience/               哪里翻过车（按需查，用户要求时写）
│   └── experience.md         现象 / 根因 / 修复 / 防再犯 / 涉及文件
└── statues/                  现在在哪（每次任务读写；项目约定拼写）
    ├── README.md             记录规范 + track 分域地图 + 模板
    ├── current.md            在途任务入口（≤ 25 行）
    ├── index.md              append-only 索引（一行一条）
    └── YYYY-MM-DD-topic.md   日期任务记录（必填字段见 README）
```

## 四个问题，四块资料

| 你想知道 | 读 | 什么时候写 |
|---|---|---|
| 现在做到哪、下一步是什么 | `.agent/statues/`（先 `current.md`，历史查 `index.md`） | 每次任务开始/阶段完成/收工 |
| 代码现在长什么样（模块、数据、API、规则） | `.agent/knowledge/00-索引.md` → 对应册 | 任务分支**合并回 `dev` 前**（SOP-7） |
| 这类活标准怎么做（含 Git 分支与发版） | `.agent/skills/` | 流程、路径、命令变化时 |
| 以前哪里翻过车、怎么防 | `.agent/experience/experience.md` | 仅用户明确要求时 |

## 会话读写顺序

**进场**

1. 读 `statues/current.md` 定位在途任务与记录链接；需要背景时查 `statues/index.md` 与对应日期记录。
2. 一句话复述「track / 任务 / 做到哪 / 下一步」。
3. 按任务读 `knowledge/00-索引.md` 定位到册，只读需要的节，不整册通读。
4. 有历史坑 → 按主题检索 `experience/`；要动手 → 读 `skills/` 下对应 `SKILL.md`。
5. 涉及分支、提交、发版 → `skills/git-flow/SKILL.md`。

**收工**

1. 更新自己的 `statues/YYYY-MM-DD-topic.md`：状态、目标与验收范围、阻塞与未验证项、下一步、验证结果。
2. 合并方在集成工作树更新 `statues/current.md` 与 `statues/index.md`（任务分支只写自己的日期文件）。
3. 结构变了 → 任务记录里记一句；**合并回 `dev` 前**按 `git-diff-knowledge-update`（SOP-7）更新 `knowledge/` 并更新「最后核对」。
4. 按 `git-flow` 提交；合并一律 `--no-ff`，并跑 `agent-lint` 与 `doctor`。

## 边界（别混用）

| 类别 | 是什么 | 不是什么 |
|---|---|---|
| Knowledge | 当前代码事实 | 教程、愿望清单、历史过程 |
| Experience | 可复用的翻车经验 | 当前代码状态的证明 |
| Statues | 任务进度、验收与恢复入口 | 日记、常驻 track 目录 |
| Skill | 可重复执行的流程 | 项目事实 |
| Memory | agent 自己的工作上下文 | 仓库文档的替代品 |

> 事实冲突时以源码为准；Git 分支硬规则在 `../AGENTS.md`，操作细节在本目录 `skills/git-flow/SKILL.md`。

## 变更记录

- 2026-12-07：建立本总览；新增 `skills/git-flow/`（简版 Git Flow）；`AGENTS.md` 增加 §7；SOP-6/7 对齐仓库现状，新增 SOP-11；`07-地基.md` 补 §1.3 仓库与分支。
- 2026-12-26：借鉴 mattpocock/skills 新增 `skills/grill/`、`skills/tdd/`、`skills/diagnosing-bugs/` 三个动作册；`skills.md` 的 SOP-1 第 1/6 步、SOP-2 第 2 步挂上指针；顺手把 `experience` 写法对齐 `AGENTS.md` §4（只在用户明确要求时写）。
- 2026-12-26（L-028 知识库卫生）：status 四个文件瘦身（只留快照）+ 六条规则；`00-索引.md` 去重、去掉过期体量列；知识册统一加 `> 最后核对：YYYY-MM-DD`；`08-变更日志-2026-12` 压成一行摘要；`agent-lint` 新增 status/日志体量、日志行宽、最后核对、册清单重复检查；知识库更新从「每次提交后」挪到「合并回 `dev` / 发版前」（SOP-7）。
- 2026-12-30：目录重排为 Version10 风格 `.agent/` + `statues/`；原 `status/<track>/STATUS.md` 迁为日期记录（`statues/YYYY-MM-DD-<track>.md`），新增 `current.md` 与 append-only `index.md`；新增 `tools/doctor.ps1`、`tools/install-hooks.ps1`、`hooks/` 模板，`merge.ff=false` 与 `--no-ff` 写入规则并自检。
