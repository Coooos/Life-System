# AGENTS · 本仓库的 agent 工作规则

> 给所有 AI agent（以及接手的人）的入口说明：**开始干活前先读这里**，再按下面顺序加载资料。
> 本文件只放规则；四块资料的分工与读写时机见 `.Agent/README.md`，项目事实在 `.Agent/knowledge/`，历史经验在 `.Agent/experience/`，标准流程在 `.Agent/skills/`。

---

## 1. 开工顺序

0. **每次会话第一件事**：读 `.Agent/status/README.md`（"在办"表里有哪些 track），再读本次任务所属 track 的 `status/<track>/STATUS.md`。然后**用一句话复述**「track / 任务 / 做到哪 / 下一步」再动手；复述不对就停，先修状态文件。**跨 track 的活一律归 `infra`**（改 schema、改 server、改文档、动提交）。
1. **接手仓库之前**：先读根目录 `README.md`（怎么跑、有哪些功能），再读 `docs/ARCHITECTURE.md`（分几层、数据怎么流）。
2. **编码、诊断、审查、架构讨论之前**：先加载 `.Agent/knowledge/` 下相关的内容：
   - `.Agent/knowledge/00-索引.md` —— 先读这张索引（按问题找册），再只打开需要的那一册：01 行动中心 / 02 数据分析 / 03 复盘 / 04 理财 / 05 奖励 / 06 设置与数据 / 07 地基（跨页面的规则·存储·server·样式）/ 10 健康 / 08–09 变更日志。
3. **历史经验相关时**（以前调试过同类问题、启动或构建失败过、有既定的设计决策或流程）：动手前**按主题**检索 `.Agent/experience/`：
   - `.Agent/experience/experience.md` —— 踩坑经验库，每条含「现象 / 根因 / 修复 / 防再犯 / 涉及文件」。
4. **找标准流程**：按任务类型挑 `.Agent/skills/` 下匹配的 skill，**读它的 `SKILL.md` 并完整照做**：
   - `.Agent/skills/skills.md` —— SOP 总纲（新增功能、修 bug、改规则数字、数据迁移、测试发布、提交规范、改数据库结构、商城奖励增删、分支发版）。
   - `.Agent/skills/git-flow/SKILL.md` —— 简版 Git Flow：开分支、合并、发版、hotfix。
   - `.Agent/skills/git-diff-knowledge-update/SKILL.md` —— 合并前按 git diff 更新知识库（SOP-7）。
   - `.Agent/skills/grill/SKILL.md` —— 需求说不清时先追问（一轮 2–3 问，结论落 `REQUIREMENTS.md`）。
   - `.Agent/skills/tdd/SKILL.md` —— 测试先行：先写一条会失败的断言，再写最少实现。
   - `.Agent/skills/diagnosing-bugs/SKILL.md` —— 硬 bug 排查：先造能变红的回路，再最小化、提假设、修。
5. **开新功能 / 修 bug / 改结构**：先按 `.Agent/skills/skills.md` 的 SOP 写清"做什么、怎么算做完"再动手——新增功能 SOP-1、修 bug SOP-2、改规则数字 SOP-3、改数据库结构 SOP-8。
6. **收工**（不许省）：改 `status/<track>/STATUS.md`，再同步 `status/README.md` "在办"表的状态与最近更新两列。**没干活的 track 不要新建文件**，空状态比没有更糟。收工前跑 `pwsh -File tools/agent-lint.ps1`，`error=0 warn=0` 才算收工：断链、在办表与 `STATUS.md` 日期不一致、索引漏登记或重复、知识册缺「最后核对」、status/日志超体量、遗留临时文件都会在这里暴露。

> 读完这几样之后，只加载**本次任务真正需要**的那一节，不要整册通读（单册可能上千行，整读等于自造一辆上下文卡车）。

---

## 2. 事实优先级（冲突时按这个裁决）

**源码是最终事实标准。**

- Knowledge 与源码不一致 → 以源码为准，不要照着过时文档写代码；同时把 Knowledge 里那段标为过时并改正，不要留「曾经正确、现在已错」的描述。
- **Experience 是历史指引，不是当前代码状态的证据。** 它记的坑可能带着当时的前提，用之前按现在的代码再核一遍。
- 发现自己改错了 Knowledge 的判断，就在回复里说清楚改了什么，别默默改。
- **规则打架时的裁决顺序**：本仓库 `AGENTS.md` + `.Agent/skills/` > 用户本次明确要求 > 通用 Git 规范 / 网上教程 > 个人习惯。别把「实习团队的 GitLab Flow（`dev`→`qa`→`main`）、多远端 `upstream`/`origin`、子模块」整套搬进来——本仓库没有 `qa` 环境、没有第二远端，多出来的分支和远端只会空转。

---

## 3. 什么时候必须更新 Knowledge

**时机：任务分支合回 `dev` 之前（发版前 `main...dev`）统一更新，开发途中不边写边改。** 源码改动**实质影响**以下任一项时，在任务分支上跑 `git-diff-knowledge-update`（SOP-7，范围 `dev...HEAD`），按它给出的范围 / 摘要 / 校对清单处理，再改写 `.Agent/knowledge/` 下对应的那一册（定位见 `00-索引.md`），并把该册首段 `> 最后核对：YYYY-MM-DD` 改成今天：

- 架构分区与分层、页面脚本加载顺序
- API 路由、页面或标签页取值（主壳 `page`、wealth `tab`）
- 模块与函数清单（新增 / 改名 / 删除）
- 数据模型、集合、表结构、软删与生命周期
- 规则块数字（权重 / 阈值 / 分类）
- 启动与构建方式、平台支持

脚本只负责列 diff 和追加**一行摘要**变更日志，**正文的实质改动必须自己动手改**。知识册改动提交到任务分支后再 `--no-ff` 合并；纯样式 / 文案 / 文档改动不触发，在合并说明写「知识库：无影响」。每册有体量上限，status 与变更日志也有上限（`agent-lint` 会卡）。

---

## 4. 什么时候写 Experience

**只在用户明确要求时**，才把可复用的流程或调试经验写进 `.Agent/experience/experience.md`，按文件开头给的模板写（场景 / 现象 / 根因 / 修复 / 防再犯 / 涉及文件）。一次性的临时上下文、当次任务的参数，不要写进去。

---

## 5. 三条边界，别混用

| 类别 | 是什么 | 不是什么 |
|---|---|---|
| **Knowledge** | 当前项目的事实：代码现在长什么样 | 不是教程，不是待办愿望清单 |
| **Experience** | 从项目工作里学到的可复用经验：哪里翻过车、怎么防 | 不是当前代码状态的证明 |
| **Memory** | agent 自己的工作上下文 | **永远不能替代仓库文档** |

---

## 6. 本项目额外约定（原文没有，按踩过的坑补的）

- 改完代码跑 `node tests/run-all.js`，全绿才算完成。
- 改了 `db/schema.js` 或 `server.js`，**必须重启 8848 上的 node 进程**才生效，否则会打到旧进程、误判「改了没用」。
- 给已有表加字段：建表 DDL + `COLLECTIONS.cols` + `COLUMN_UPGRADES` 三处齐改，并升 `SCHEMA_VERSION`；流程见 `.Agent/skills/skills.md` 的 SOP-8。
- **git 仓库归属已定**：唯一工作仓库是上一级 `Tools/.git`（远端 `Coooos/Life-System`），项目在 `life-system/` 子目录；因此在本机提交时路径前缀是 `life-system/`。`life-system/.git` 是重构前的旧仓库，已移到仓库外 `Tools/_private/life-system.git.bak`，**不要再启用**。
- **分支模型**：简版 Git Flow——`main` 只收 `dev` / `hotfix` 的 PR 并打 tag，`dev` 是日常主干，功能 / 修复走 `feat/*` / `fix/*`。完整命令见 `.Agent/skills/git-flow/SKILL.md`，硬规则见 §7。
- **提交身份**：新提交用 `Coooos <Coooos@users.noreply.github.com>`，不要用工作邮箱 `kjm@zixel.cn`（仓库要开源）。
- **删或移任何被测试读取的文件之前，先实测**：`grep` 出引用只说明"有人提到"，不等于"真依赖"。把目标文件临时改成 `.probe`（`try/finally` 里还原），跑一次对应套件看会不会 `ENOENT`——文档里写"别删"只是历史描述，可能是过时的。
- **文件名的大小写以文件系统为准**：`Write` 写 `agents.md` 可能落盘成 `AGENTS.md`，此时 `git add agents.md` **静默不匹配**。新增文件后先看 `git status --short` 确认真名，再 add。
- **暂存只点名文件**：`git add <file1> <file2>`；不写 `git add .` 或 `git add -A`——全量暂存会把 `tools/oneoff/` 下的临时脚本、新文档、截图一起带上去。
- **危险操作先留退路**：`rebase` / `reset --hard` / `amend` / 强推之前先 `git branch backup/<what>`；已经误操作就停手，靠 `git reflog` 找回来，别接着乱动。

---

## 7. Git 分支模型（简版 Git Flow）

| 分支 | 从哪出 | 合回 | 用途 |
|---|---|---|---|
| `main` | — | — | 稳定版；只接受 `dev` / `hotfix/*` 的 PR，合并即打 `vX.Y.Z` tag |
| `dev` | `main` | — | 日常主干；feature / fix 都汇到这里 |
| `feat/<name>` | `dev` | `dev` | 新功能，一个任务一条，合并后删 |
| `fix/<name>` | `dev` | `dev` | 普通 bug 修复 |
| `hotfix/<name>` | `main` | `main` + `dev` | 稳定版紧急修复；合并后必须回灌 `dev` |

- **分支前缀与 commit type 同名**：`feat/` `fix/` `refactor/` `docs/` `chore/` `test/` `perf/` 从 `dev` 出、合回 `dev`；只有 `hotfix/` 从 `main` 出。旧前缀 `feature/` 已废弃，不要再开。

- **不设 `release/*`**：发版 = `dev` → `main` 的 PR（测试全绿 + 版本号 bump）。
- **`main` 零直提**：任何情况下不在 `main` 上 commit，只做合并与打 tag。
- **`dev` 只允许小改直提**：文档 / 状态 / 单文件 chore 可以直接提交；功能、修复、结构改动必须走任务分支。
- **合并用 `--no-ff`**，保留分支边界；已推送的 `main` / `dev` 不做 force push。
- **合并后删分支**；发版 / hotfix 后把 `main` 回灌 `dev`，否则下轮发版会把 `main` 的提交当成“新东西”。
- **提交信息**按 SOP-6：`<type>(<scope>): <摘要>`；路径带 `life-system/` 前缀；推送代理见 `.Agent/status/infra/STATUS.md` 的「坑」。
- **消息语法**：祈使句、一般现在时、不加 `我/我们` 主语、句尾无句号；不写 `update` / `wip` / `修改代码`。
- **大改动分层提交**：接口、模块、构建、测试可以分成几条提交，每条自洽可回滚；不要为了「一任务一提交」把无法 review 的巨型改动硬塞进一条。
- **`--force-with-lease` 只给任务分支**：`amend` / `rebase` 后推自己的 `feat/*` / `fix/*` 可以用；`main`、`dev` 永不强推，要撤就 `git revert`。
- **出事照场景清单**：误 `reset`、冲突、`amend` 后推送、分支落后、误在 `main` 上改代码 → `.Agent/skills/git-flow/SKILL.md` §九；提交与推送已有 hook 闸门（`.githooks/`，见 §七 末条与 `git-flow` §十），直接 commit 就会触发，`--no-verify` 绕过要在状态里写原因。

> 完整命令、PR 流程、冲突与打错 tag 的处理：`.Agent/skills/git-flow/SKILL.md`。
