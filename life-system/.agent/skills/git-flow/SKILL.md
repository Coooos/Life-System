---
name: git-flow
description: "用简版 Git Flow 管理本仓库的分支、合并、发版与 hotfix。适用于开新功能、修 bug、准备发版、稳定版紧急修复，或用户问「现在该在哪个分支 / 怎么合回去 / 怎么打 tag」。"
---

# git-flow · 简版 Git Flow

> 给这个仓库用的**最小可用 Git Flow**：两条长期分支 + 任务分支 + hotfix，不设 `release/*`。
> 硬规则在 `../../../AGENTS.md` 与 `../../../CONTRIBUTING.md`；本文件是可执行的操作手册。

## name / description

- **name**: git-flow
- **description**: 用简版 Git Flow 管理本仓库的分支、合并、发版与 hotfix。适用于开新功能、修 bug、准备发版、稳定版紧急修复，或用户问「现在该在哪个分支 / 怎么合回去 / 怎么打 tag」。

## 触发条件

- 开新功能、修 bug、重构等**会产生代码改动**的任务；
- 准备把 `dev` 发到 `main`、打版本 tag；
- 稳定版出问题要紧急修复；
- 用户问分支策略、合并方式、发版步骤。

## 一、分支模型

| 分支 | 从哪出 | 合回哪 | 活多久 | 用途 |
|---|---|---|---|---|
| `main` | — | — | 永久 | 稳定版；只接受 `dev` / `hotfix/*` 的 PR，合并即打 `vX.Y.Z` tag |
| `dev` | `main`（首次） | — | 永久 | 日常集成分支；feat / fix / refactor 等都汇到这里 |
| `feat/fix/refactor/docs/chore/test/perf/<name>` | `dev` | `dev` | 一个任务 | 功能 / 修复 / 重构 / 文档 / 工程 / 测试 / 性能 |

| `hotfix/<name>` | `main` | `main` + `dev` | 一个紧急修复 | 稳定版线上问题 |

**分支类型与 commit type 同名**（`<type>/<name>`，2026-12-14 起统一，不再用 `feature/` 这个旧前缀）：`feat/` `fix/` `refactor/` `docs/` `chore/` `test/` `perf/` 都从 `dev` 出、回 `dev`；只有 `hotfix/` 从 `main` 出。类型表与 SOP-6 的 commit type 一一对应，不要另造前缀。

**三个简化点**

1. **不设 `release/*`**：发版就是 `dev` → `main` 的一次 PR，测试全绿即可。
2. **`dev` 允许小改直提**：文档、状态、单文件 chore 可以直接提交；功能 / 修复 / 结构改动必须走任务分支。
3. **`main` 零直提**：任何情况下不在 `main` 上 commit，只做合并与打 tag。

**命名**：全小写、短横线、英文，如 `feat/wealth-score`、`fix/week-score-empty`、`refactor/score-engine`、`docs/git-flow`、`hotfix/login-500`。一个任务一条分支，合并后立刻删。

## 二、日常：开功能 / 修 bug

```bash
# 0) 仓库根是 Tools/，不是 life-system/
cd "D:/桌面/个人体系笔记/1-Life&Wealth/Tools"

# 1) 从最新 dev 出分支
git switch dev
git pull --ff-only origin dev
git switch -c feat/wealth-score

# 2) 在分支上小步提交（消息按 SOP-6）
git add life-system/<被改文件1> life-system/<被改文件2>
git commit -m "feat(wealth): 评分台账增加档位列"

# 3) 合并前跑全量测试
cd life-system && node tests/run-all.js && pwsh -NoProfile -File tools/agent-lint.ps1 && pwsh -NoProfile -File tools/doctor.ps1 && cd ..

# 4) 合并前知识库体检（SOP-7）：最终 diff 有结构变化才做；纯样式/文案/文档跳过，写「知识库：无影响」
cd life-system && node .agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=dev...HEAD --apply && cd ..
#    按输出改对应知识册 → 更新该册「最后核对」→ docs 提交到任务分支 → 复查闸门
pwsh -NoProfile -File life-system/tools/agent-lint.ps1

# 5) 回 dev 合并（保留分支边界），删分支，推送
git switch dev
git merge --no-ff feat/wealth-score
git branch -d feat/wealth-score
git push origin dev
```

> 有远端协作 / 想留 PR 记录时，第 4 步改成：`git push -u origin feat/wealth-score` → 在 GitHub 开 PR 到 `dev` → 用 **Create a merge commit** 合并 → 删远端分支 → 本地 `git switch dev && git pull --ff-only`。

**分支落后 `dev` 时**：在任务分支上 `git merge dev`，冲突在任务分支解决并复跑测试；**不要**在 `dev` 或 `main` 上解冲突。合并一律 `git merge --no-ff`；`tools/install-hooks.ps1` 已把仓库本地 `merge.ff=false` 设好，`tools/doctor.ps1` 可自检。

## 三、发版：dev → main

```bash
# 1) dev 必须全绿
git switch dev && git pull --ff-only origin dev
cd life-system && node tests/run-all.js && pwsh -NoProfile -File tools/agent-lint.ps1 && pwsh -NoProfile -File tools/doctor.ps1 && cd ..

# 2) 版本号 bump + 文档同步；在 dev 上跑知识库体检（SOP-7，范围 main...dev），提交进 dev
git add life-system/<被改文件1> life-system/<被改文件2>
git commit -m "chore(release): v1.2.0"
git push origin dev

# 3) 合并到 main：GitHub 开 dev → main 的 PR（推荐，留记录）
#    或本地等价操作：
git switch main
git pull --ff-only origin main
git merge --no-ff dev
git tag -a v1.2.0 -m "v1.2.0"

# 4) 推送 main 与 tag
git push origin main --follow-tags

# 5) 回灌：把 main 合回 dev，保证 dev 含 release 提交
git switch dev
git merge --no-ff main
git push origin dev
```

**发版判定**：`node tests/run-all.js` 全绿 + `pwsh -NoProfile -File tools/agent-lint.ps1` 通过 + 版本号已 bump + 知识册与代码一致（`main...dev` 已体检）+ `main` 的 tag 指向合并提交。

## 四、hotfix：稳定版紧急修复

只有 `main` 上的稳定版出问题才走这条；`dev` 上已修好的问题不要重复开 hotfix。

```bash
git switch main && git pull --ff-only origin main
git switch -c hotfix/login-500

# 最小修复 + 补断言
git add life-system/<被改文件1> life-system/<被改文件2>
git commit -m "fix(server): 登录接口空指针"
cd life-system && node tests/run-all.js && pwsh -NoProfile -File tools/agent-lint.ps1 && pwsh -NoProfile -File tools/doctor.ps1 && cd ..

# 合回 main，打 patch tag
git switch main
git merge --no-ff hotfix/login-500
git tag -a v1.2.1 -m "v1.2.1"
git push origin main --follow-tags

# 必须回灌 dev，否则下轮发版会把 hotfix 再算一遍
git switch dev
git merge --no-ff main
git push origin dev
git branch -d hotfix/login-500
```

## 五、提交与推送约定

- **消息格式**：`<type>(<scope>): <摘要>`，type 用 `feat / fix / refactor / style / docs / chore / test / perf`；一次提交只做一件事（SOP-6）。
- **身份**：仓库级 `Coooos <Coooos@users.noreply.github.com>`，不要用工作邮箱。
  ```bash
  git config user.name "Coooos"
  git config user.email "Coooos@users.noreply.github.com"
  ```
- **路径前缀**：仓库根是 `Tools/`，应用在 `life-system/`，提交时路径要带前缀。
- **推送代理**：本机直连 GitHub 会被 reset，需要时加
  `git -c http.proxy=http://127.0.0.1:7897 push origin dev`（端口以本机 Clash 为准）。
- **禁止**：`main` / `dev` 的 force push；在 `main` 上直接 commit；合并后保留任务分支。

## 六、验收清单

- [ ] `git branch -a` 没有遗留的 `feat/*` / `fix/*` / `refactor/*` / `docs/*` / `chore/*` / `hotfix/*`（远端也要删）
- [ ] `git log --graph --oneline -20` 能看出 `--no-ff` 的合并边界
- [ ] `main` 的每个 `vX.Y.Z` tag 都能在 `dev` 找到对应提交（已回灌）
- [ ] `main` 上没有直接提交（`git log --first-parent main` 只有合并与 release 提交）
- [ ] 全量测试全绿，`agent-lint` 与 `doctor` 通过，版本号与 tag 一致
- [ ] 任务分支合并前已做知识库体检（SOP-7）：结构变化已改册并更新「最后核对」，或在合并说明写明「知识库：无影响」；`agent-lint` 通过

## 七、常见问题

| 现象 | 处理 |
|---|---|
| 在 `dev` 上改到一半发现该开分支 | `git switch -c feat/xxx` 带走未提交改动，再继续 |
| 分支合错了（合到 main） | 未推送：`git reset --hard` 回合并前；已推送：`git revert -m 1 <merge>`，不要 force push |
| 发版后忘了回灌 dev | 立即 `git switch dev && git merge --no-ff main && git push origin dev` |
| tag 打错提交 | 未推送：删本地 tag 重打；已推送：`git tag -d` + 重新 push，并通知所有克隆方 |
| 冲突太多 | 在任务分支 `git merge dev` 分批解决，每解一段跑一次相关测试 |

## 八、和其他 SOP 的关系

- **SOP-6**：提交信息与小步提交规则。
- **SOP-7**：合并前用 `git-diff-knowledge-update` 同步知识库。
- **SOP-10**：会话收工更新 `.agent/statues/` 任务记录。
- **SOP-11**：分支与发版的判定摘要（本文件是展开版）。

---

## 九、场景处置（出事时照这张表）

> 吸收自实习期团队的《Git 开发规约与场景手册》，只保留本仓库真会碰到的部分。
> 分支模型仍以第一节为准（本仓库没有 `qa`，也不设 `release/*`）。

| # | 现象 | 处置 |
|---|---|---|
| 1 | 手滑 `reset --hard` / `checkout -- .` 把改动弄丢了 | **立刻停手**。`git reflog` 找到丢失的那条（`HEAD@{n}`）→ `git branch recovery/lost-<sha>` → `git diff HEAD..recovery/lost-<sha> --stat` 核对。从没 commit 也没 stash 的改动基本回不来，所以动作前先 `git branch backup/...`。 |
| 2 | 任务分支落后 `dev` | 在任务分支上 `git merge dev`，**不用 rebase**（分支推送过、rebase 会重写历史）；冲突在本分支解决，解完重跑 `node tests/run-all.js`。 |
| 3 | 合并冲突怎么解 | `git status` 看冲突文件 → 手改 → `git grep -n -E "^(<<<<<<<|=======|>>>>>>>)"` 确认无残留 → `git add <file>` → `git merge --continue`；彻底乱了就 `git merge --abort` 重来。**只在任务分支解，不在 `dev` / `main` 上解。** |
| 4 | 提交消息写错 / 漏了文件（还没推） | `git commit --amend`；只补文件就先 `git add <file>` 再 `--amend --no-edit`。只对**本地未推送**的提交用。 |
| 5 | `amend` 之后要更新已存在的远程分支 | `git push --force-with-lease origin <branch>`；**只限任务分支**。`main` / `dev` 不推 force，要撤销就 `git revert` 反向提交。 |
| 6 | 发现自己在 `main` 上改了代码 | 未提交：`git switch -c fix/xxx` 把改动带走，回 `main` 后 `git reset --hard origin/main`。已提交未推送：同样先开分支把提交带走，再重置 `main`。已推送：只能 `git revert`，**不重写历史**。 |
| 7 | 把日志 / 截图 / 私有数据提交上去了 | 未推：`git reset --soft HEAD~1` 重暂存；已推：`git rm --cached <file>` + 补进 `.gitignore` 再提交一次。**不要用 filter-branch 洗历史**，本仓库不需要。 |
| 8 | 一堆改动不知道哪来的 | `git status --short` → `git diff --stat` → `git log --oneline -- <file>` → `git blame <file>`。先看清再动手，别边猜边改。 |

**两条不搬的**：① `qa` 预发分支——本仓库本地直跑，没有第二套环境可验；② `hotfix` 用 `cherry-pick` 回补 `dev`——本仓库 `main` 上只有合并提交，直接 `merge main` 回灌更干净，`cherry-pick` 只在「某个提交要单独搬」时才用。

---

## 十、提交与推送闸门（Version10 风格 hooks）

仓库模板在 `life-system/hooks/`：`pre-commit`（跑 `agent-lint` + `git-guard`）、`commit-msg`（转交 `git-guard.ps1` 查分支/暂存/消息）、`pre-push`（跑 `agent-lint` + 全量测试）。安装脚本把它们复制到 git 公共 hooks 目录（`.git/hooks`，所有 worktree 共享），并设置仓库本地 `merge.ff=false`（普通 `git merge` 默认产生合并提交，不快进）。

**换机器 / 新 clone 后**（在仓库根执行一次）：

```powershell
pwsh -File life-system/tools/install-hooks.ps1
pwsh -File life-system/tools/doctor.ps1
```

如果以前设过旧的 `core.hooksPath .githooks`，先执行 `git config --unset core.hooksPath`（install-hooks 只提示，不擅自改本地配置）。模板改了以后重跑 `install-hooks.ps1`，`doctor.ps1` 会用 SHA256 核对是否同步。

| 钩子 | 干什么 | 失败时 |
|---|---|---|
| `pre-commit` | `agent-lint`（`.agent` 文档/任务记录结构）+ `git-guard`（分支 / 暂存黑名单） | 拦住本次 commit |
| `commit-msg` | 转交 `tools/git-guard.ps1`：分支不在 `main`、暂存区无日志/截图/私有区/数据库、消息符合 `<type>(<scope>): <摘要>` | 拦住本次 commit |
| `pre-push` | `agent-lint` + 在 `life-system/` 跑 `node tests/run-all.js` | 拦住本次 push |

**手动单跑**（不提交时想先看一眼）：

```powershell
pwsh -File life-system/tools/git-guard.ps1 -Message "feat(wealth): 评分台账增加档位列"
pwsh -File life-system/tools/agent-lint.ps1
```

**设计取舍**：

- 规则正文只在 `git-guard.ps1` 一份，hook 只是转交，避免两处逻辑打架。
- `commit-msg` 排在暂存之后，所以能同时检查暂存内容；不做慢操作。
- 全量测试放 `pre-push` 而不是 `pre-commit`——放提交前容易被 `--no-verify` 绕过；`agent-lint` 与 `doctor` 是可快速跑的文档闸门。
- 合并 / 回滚消息（`Merge `、`merge:`、`Revert `、`fixup!`）由 git 自己生成，跳过格式校验。

**绕过**：`git commit --no-verify` / `git push --no-verify`。用了要在当前 `.agent/statues/YYYY-MM-DD-topic.md` 或 PR 里写一句为什么，否则下次没人知道这段代码没经过闸门。

**本机特殊点**：`sh` 里找不到 `pwsh` 时会退到 Windows PowerShell 5.1（`powershell.exe`），所以 `git-guard.ps1`、`agent-lint.ps1`、`doctor.ps1`、`install-hooks.ps1` 必须保持 **UTF-8 带 BOM** 保存，否则 5.1 会把中文按 GBK 解析、直接语法报错。
