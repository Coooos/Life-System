# AGENTS · 本仓库的 agent 工作规则

> 给所有 AI agent（以及接手的人）的入口说明：**开始干活前先读这里**。本文件只留**机器检查拦不住**的判断规则；`.Agent/` 四块资料的分工见 [.Agent/README.md](.Agent/README.md)。

---

## 1. 开工顺序

0. **每次会话第一件事**：读 `.Agent/status/README.md` 的「在办」表，再读所属 track 的 `status/<track>/STATUS.md`；**用一句话复述**「track / 任务 / 做到哪 / 下一步」再动手，复述不对先修状态文件。跨 track 的活归 `infra`。
1. **接手仓库**：`README.md`（怎么跑）→ `docs/ARCHITECTURE.md`（分层与数据流）。
2. **动代码 / 诊断 / 审查**：先看 `.Agent/knowledge/00-索引.md`，只打开需要的那一册或那一节，别整册通读。
3. **查历史坑**：按主题搜 `.Agent/experience/experience.md`（记的是当时的前提，用前按当前代码核一遍，它不是现状的证据）。
4. **找流程**：按任务挑 `.Agent/skills/` 下的 `SKILL.md` 读并照做：`skills.md`（SOP 总纲）、`git-flow`、`git-diff-knowledge-update`、`grill`、`tdd`、`diagnosing-bugs`。
5. **收工**：改 `status/<track>/STATUS.md`，再同步 `status/README.md` 在办表的状态与最近更新两列；没干活的 track 不建文件。跑 `pwsh -File tools/agent-lint.ps1`，要 `error=0 warn=0`。

---

## 2. 事实优先级（冲突时按这个裁决）

**源码是最终事实标准。** Knowledge 与源码不一致 → 以源码为准，并把 Knowledge 那段过时描述直接改掉，不留「曾经正确、现在已错」的话。

- **规则打架**：本仓库 `AGENTS.md` + `.Agent/skills/` > 用户本次明确要求 > 通用 Git 规范 / 网上教程 > 个人习惯。别把实习团队那套 `dev→qa→main`、多远端 `upstream`、子模块搬进来——这里没有 `qa`，也没有第二远端。
- **Experience 只是历史指引**，不是当前代码状态的证据。
- 发现自己改错了 Knowledge 的判断，在回复里说清改了什么，别默默改。

---

## 3. Knowledge 与 Experience 怎么写

- **Knowledge**：在**任务分支合回 `dev` 前**统一更新（SOP-7，`git-diff-knowledge-update`），开发途中不边写边改。架构分层、API/路由、模块函数、数据模型、规则数字、启动方式变了就改对应册，首段 `> 最后核对：YYYY-MM-DD` 改今天；纯样式/文案/文档跳过，合并说明写「知识库：无影响」。脚本只列 diff 和写一行日志，**正文必须自己改**。
- **Experience**：只在用户明确要求时写，模板在 `experience.md` 顶部。**能写成断言或 lint 的坑不进这里**；一次性上下文、当次任务参数不写。

---

## 4. 本项目额外约定

- 改完代码跑 `node tests/run-all.js` 全绿才算完成；收工 `agent-lint` 0/0。
- 改了 `server.js` 或 `db/schema.js` **必须重启 8848 上的 node 进程**；跑 `pwsh -File tools/check-server-fresh.ps1` 确认跑的是新进程（旧进程报 ERROR）。前端改完要手测时用副本库或 `:memory:`，别往 8848 的运行库造数。
- **仓库根是上一级 `LifeOS/`**（原 `Tools/`），提交路径带 `life-system/` 前缀；不要在 `life-system/` 里再建 `.git`。
- **暂存只点名文件**：`git add <file>`，不写 `git add .` / `git add -A`（会把 `tools/oneoff/` 临时脚本、截图一起带上去）。
- 新增/改名文件后先看 `git status --short` 确认真名大小写，再 add（Windows 大小写不敏感，`git add` 写错大小写会静默不匹配）。
- **删或移任何被测试读取的文件之前先实测**：临时改名成 `.probe` 跑对应套件看是否 `ENOENT`（`try/finally` 还原）；文档里的「别删」可能只是历史描述。
- **危险操作先留退路**：`reset --hard` / `amend` / 强推前先 `git branch backup/<what>`；已误操作就停手，用 `git reflog` 找回。rebase 有 `pre-rebase` 钩子自动建 backup。
- 改数据库结构：建表 DDL + `COLLECTIONS.cols` + `COLUMN_UPGRADES` + `RULES.KEYS`/`defaults` 同步（`tests/schema-consistency.test.js` 会拦漏配）；旧库迁移写法和「加列必须带默认值或可空」见 `skills.md` SOP-8。

---

## 5. Git 硬规则

- `main` 零直提，只收 `dev` / `hotfix` 合并并打 tag；`dev` 只允许文档、状态、单文件 chore 直提；功能、修复、结构改动从 `dev` 出任务分支（前缀与 commit type 同名：`feat/ fix/ refactor/ docs/ chore/ test/ perf/`），`--no-ff` 合回后删分支；不设 `release/*`。
- 提交消息 `<type>(<scope>): <摘要>`：祈使句、一般现在时、不加主语、句尾无句号；大改动拆成几条自洽可回滚的小步提交。
- 不对 `main` / `dev` force push（要撤就 `git revert`）；`--force-with-lease` 只给任务分支。
- 分支、邮箱、暂存黑名单与消息格式由 `.githooks/` 的 `commit-msg` 拦；`pre-push` 拦受保护分支并先跑 lint + 全量测试；`pre-rebase` 自动备份当前 HEAD。用 `--no-verify` 绕过要在 STATUS 里写原因。
- 完整命令、冲突 / 发版 / hotfix 场景、换机器恢复钩子的命令：`.Agent/skills/git-flow/SKILL.md`。