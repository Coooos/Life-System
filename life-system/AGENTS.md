# AGENTS · LifeOS 仓库工作规则

> 入口规则。应用在 `life-system/` 子目录，唯一 Git 仓库是仓库根（远端 `Coooos/Life-System`）；提交路径带 `life-system/` 前缀。结构说明见 [.agent/README.md](.agent/README.md)。

## `.agent` 接口

`statues` 是项目约定拼写，存放任务状态；以下路径由本文件显式引导读取，按需加载，不整册通读。

| 接口 | 读取时机 | 写入约定 |
| --- | --- | --- |
| [knowledge](.agent/knowledge/00-索引.md) | 编码/诊断/架构讨论前，从 `00-索引.md` 路由到册 | 只存「在哪 + 当前事实」；合并前更新并改「最后核对」 |
| [skills](.agent/skills/skills.md) | 开工前选匹配 SOP 或 `SKILL.md` 照做 | 存可复用流程；流程/路径变化时更新 |
| [statues](.agent/statues/README.md) | 进场先读 [current.md](.agent/statues/current.md)，历史查 [index.md](.agent/statues/index.md) | 任务分支只写自己的日期记录；`current.md`/`index.md` 由合并方更新 |
| [experience](.agent/experience/experience.md) | 排障/设计决策前按主题查 | 只在用户明确要求时写；记根因与防再犯 |

## 写权限

未列出的路径按「只读 + 在任务记录中提出」处理。

| 路径 | 任务分支 / worktree | 集成工作树（合并方） |
| --- | --- | --- |
| `.agent/statues/<本任务>.md` | 可写，只写自己的文件 | 可写 |
| `.agent/statues/current.md`、`index.md` | 只读 | 可写 |
| `.agent/knowledge/**`、`.agent/experience/**` | 只读；发现过期写进本任务记录 | 可写（合并前同步） |
| `.agent/skills/**`、`AGENTS.md`、`CONTRIBUTING.md`、`docs/**` | 只读；用户明确指定的脚手架/文档任务可改 | 可写 |
| `tools/**` | 可写，须在任务记录说明并随任务提交 | 可写 |

## 会话进出

- **进场**：读 [current.md](.agent/statues/current.md) → 本任务记录 → 一句话复述「track / 任务 / 状态 / 做到哪 / 下一步」；再按需读 knowledge 索引、experience、skills。跨 track 的活归 `infra`（schema、server、文档、提交策略）。
- **执行**：一次只改一处可验证的东西；只修根因，不吞异常、不加延迟掩盖。暂存只点名文件，禁 `git add .`/`-A`；危险操作前先 `git branch backup/<what>`，不强制推送 `main`/`dev`。
- **收工**：更新自己的任务记录（状态/更新/目标与验收范围/阻塞与未验证项/下一步）→ 合并方更新 `current.md`/`index.md` → 结构变化按 SOP-7 更新 knowledge → 跑 `node tests/run-all.js` 与 `pwsh -File tools/agent-lint.ps1`（error=0 warn=0），安装自检跑 `pwsh -File tools/doctor.ps1`。
- **事实优先级**：源码是最终事实；knowledge 与源码冲突以源码为准并改正；experience 是历史指引，用前按现有代码复核；裁决顺序：本文件 + `.agent/skills/` > 用户本次明确要求 > 通用 Git 规范 > 个人习惯。

## Git 与发版

- 轻量 GitFlow：`main` 零直提，只收 `dev`/`hotfix/*`；`dev` 是日常集成分支；任务从最新 `dev` 切 `<type>/<topic>`，类型 `feat|fix|refactor|docs|chore|test|perf`；合并后用 `git merge --no-ff` 保留合并提交并删任务分支。完整步骤/冲突/发版见 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [git-flow](.agent/skills/git-flow/SKILL.md)。
- 新 clone 先装 hooks：`pwsh -File life-system/tools/install-hooks.ps1`（复制模板到公共 hooks、设仓库本地 `merge.ff=false`）；旧的 `core.hooksPath .githooks` 请 `git config --unset core.hooksPath`。`pre-commit` 跑 lint+guard，`pre-push` 跑全量测试。
- 提交信息 `<type>(<scope>): <摘要>`（祈使句、一般现在时、句尾无句号、≤72 字）；提交身份 `Coooos <Coooos@users.noreply.github.com>`；`--no-verify` 只在任务记录/PR 写明原因。
- 发版不设 `release/*`：`dev`→`main` 一次 PR，`main` 打 `vX.Y.Z` tag 后回灌 `dev`；已推送的 `main`/`dev` 只 `revert`，不 force push。

## 项目硬规则

- 收工必须跑 `node tests/run-all.js`（以 `tests/run-all.js` 的 `SUITES` 为准）全绿；改 `db/schema.js` 或 `server.js` 要重启 8848 的 node 进程再用实机验证。
- 给已有表加字段：建表 DDL + `COLLECTIONS.cols` + `COLUMN_UPGRADES` 三处齐改并升 `SCHEMA_VERSION`（SOP-8）；规则数字只改 `js/core/rules-config.js` 或 `wealth-rules-config.js`。
- 不引入构建工具与运行时 npm 依赖；业务逻辑放 `js/domain/` 纯函数，UI 只取值渲染；通用中文文案不抽 i18n。
- 涉及代码结构变化时合并前跑 `git-diff-knowledge-update`（SOP-7），更新 `.agent/knowledge/` 对应册与 `> 最后核对：YYYY-MM-DD`；纯样式/文案/文档在合并说明写「知识库：无影响」。
- 不提交个人数据：`db/`、`_private/`、`db/briefs/`、`js/data/wealth-market.js` 等在 `.gitignore`；`life-system/.git` 是历史备份，不要启用。
- Agent 经验只在用户明确要求时写入 [experience.md](.agent/experience/experience.md)；一次性上下文、当次任务参数不写入。
- 文件大小写以磁盘真实名为准（`Write` 的 `agents.md` 可能落成 `AGENTS.md`）；新增文件先看 `git status --short` 再点名 add。
