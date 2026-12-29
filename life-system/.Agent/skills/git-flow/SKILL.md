# git-flow · 简版 Git Flow

> 给这个仓库用的最小 Git Flow：两条长期分支 + 任务分支，不设 `release/*`。
> 硬规则在 `../../../AGENTS.md` §5；本文件是操作手册与出事场景清单。

## 一、分支模型

| 分支 | 从哪出 | 合回哪 | 活多久 | 用途 |
|---|---|---|---|---|
| `main` | — | — | 永久 | 稳定版；只收 `dev` / `hotfix/*` 的合并并打 `vX.Y.Z` tag |
| `dev` | `main`（首次） | — | 永久 | 日常集成分支 |
| `feat/<name>` `fix/<name>` `refactor/<name>` `docs/<name>` `chore/<name>` `test/<name>` `perf/<name>` | `dev` | `dev` | 一个任务 | 功能 / 修复 / 重构 / 文档 / 杂务，前缀与 commit type 同名 |
| `hotfix/<name>` | `main` | `main` + `dev` | 一个紧急修复 | 稳定版线上问题 |

- **不设 `release/*`**：发版就是 `dev` → `main` 的一次 PR。
- **`dev` 允许小改直提**：文档、状态、单文件 chore；功能 / 修复 / 结构改动必须走任务分支。
- **`main` 零直提**：不在 `main` 上 commit，只做合并与打 tag。
- 命名全小写、短横线、英文；一个任务一条分支，合并后立刻删（`git branch -d` 要在 `dev` 上执行，它比的是当前 HEAD）。

## 二、日常：开功能 / 修 bug

```bash
# 0) 仓库根是 LifeOS（应用在 life-system/），不是 life-system/
cd "D:/桌面/个人体系笔记/LifeOS"

# 1) 从最新 dev 出分支
git switch dev
git pull --ff-only origin dev
git switch -c feat/wealth-score

# 2) 在分支上小步提交：暂存只点名文件，不写 git add -A / .
git add life-system/js/wealth-engine.js life-system/tests/wealth.test.js
git commit -m "feat(wealth): 评分台账增加档位列"

# 3) 合并前跑全量测试与 lint
cd life-system && node tests/run-all.js && pwsh -NoProfile -File tools/agent-lint.ps1 && cd ..

# 4) 合并前知识库体检（SOP-7）：有结构变化才做
cd life-system && node .Agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=dev...HEAD --apply && cd ..
#    按输出手动改对应知识册 → 更新该册「最后核对」→ docs 提交到任务分支 → 复查 agent-lint

# 5) 回 dev 合并（保留分支边界），删分支，推送
git switch dev
git merge --no-ff feat/wealth-score
git branch -d feat/wealth-score
git push origin dev
```

> 想留 PR 记录时：`git push -u origin feat/wealth-score` → GitHub 开 PR 到 `dev` → **Create a merge commit** → 删远端分支 → 本地 `git switch dev && git pull --ff-only`。
>
> 分支落后 `dev`：在任务分支上 `git merge dev`，冲突在任务分支解决并复跑测试；不要在 `dev` / `main` 上解冲突。

## 三、发版：dev → main

```bash
git switch dev && git pull --ff-only origin dev
cd life-system && node tests/run-all.js && cd ..
# 版本号 bump + 文档同步；在 dev 上跑知识库体检（SOP-7，范围 main...dev）
git add life-system/js/core/rules-config.js life-system/docs/REQUIREMENTS.md
git commit -m "chore(release): v1.2.0"
git push origin dev

# 合并到 main（GitHub 开 dev → main PR 推荐；本地等价操作如下）
git switch main && git pull --ff-only origin main
git merge --no-ff dev
git tag -a v1.2.0 -m "v1.2.0"
git push origin main --follow-tags

# 回灌 dev，保证 dev 含 release 提交
git switch dev && git merge --no-ff main && git push origin dev
```

**发版判定**：全量测试全绿 + `agent-lint` 通过 + 版本号已 bump + 知识册与代码一致 + `main` 的 tag 指向合并提交。

## 四、hotfix：稳定版紧急修复

只有 `main` 上的稳定版出问题才走；`dev` 上已修好的别重复开。

```bash
git switch main && git pull --ff-only origin main
git switch -c hotfix/login-500
# 最小修复 + 补断言
git add <改动的文件>
git commit -m "fix(server): 登录接口空指针"
cd life-system && node tests/run-all.js && cd ..
git switch main && git merge --no-ff hotfix/login-500
git tag -a v1.2.1 -m "v1.2.1" && git push origin main --follow-tags
git switch dev && git merge --no-ff main && git push origin dev
git branch -d hotfix/login-500
```

## 五、提交与推送约定

- 消息 `<type>(<scope>): <摘要>`，一次提交只做一件事（SOP-6）；`commit-msg` 钩子会检查格式、分支、提交邮箱、暂存黑名单。
- 提交身份仓库级固定 `Coooos <Coooos@users.noreply.github.com>`（换机器先 `git config user.email` 核一遍，`git-guard` 会拦错的）。
- 路径前缀带 `life-system/`，仓库根是 `LifeOS/`。
- 推 GitHub 直连会被 reset，需要时加代理：`git -c http.proxy=http://127.0.0.1:7897 push origin dev`。
- 禁止：`main` / `dev` force push；在 `main` 上直接 commit；合并后留任务分支。

## 六、验收清单

- [ ] `git branch -a` 无遗留任务分支（远端也要删）
- [ ] `git log --graph --oneline -20` 看得出 `--no-ff` 合并边界；`main` 没有直接提交
- [ ] `main` 每个 tag 都能在 `dev` 找到对应提交（已回灌）
- [ ] 全量测试全绿，版本号与 tag 一致；`agent-lint` 0/0；知识册已同步或合并说明写了「知识库：无影响」

---

## 七、场景处置（出事时照这张表）

| # | 现象 | 处置 |
|---|---|---|
| 1 | 手滑 `reset --hard` / `checkout -- .` 弄丢改动 | **立刻停手**。`git reflog` 找 `HEAD@{n}` → `git branch recovery/lost-<sha>` → `git diff HEAD..recovery/lost-<sha> --stat` 核对。没 commit 也没 stash 的基本回不来，所以动手前先 `git branch backup/...` |
| 2 | 任务分支落后 `dev` | 在任务分支 `git merge dev`，不用 rebase（推送过的分支 rebase 会重写历史）；冲突在分支解决，解完重跑全量 |
| 3 | 合并冲突 | `git status` 看文件 → 手改 → `git grep -n -E "^(<<<<<<<|=======|>>>>>>>)"` 确认清干净 → `git add <file>` → `git merge --continue`；乱套了就 `git merge --abort` 重来。只在任务分支解 |
| 4 | 消息写错 / 漏文件（未推） | `git commit --amend`；只补文件先 `git add <file>` 再 `--amend --no-edit`。只对本地未推送提交用 |
| 5 | `amend` 后要更新已有远程分支 | `git push --force-with-lease origin <branch>`，**只限任务分支**；`main` / `dev` 要撤就 `git revert` |
| 6 | 发现在 `main` 上改了代码 | 未提交：`git switch -c fix/xxx` 带走改动，回 `main` 后 `git reset --hard origin/main`；已提交未推：开分支带走提交再重置 `main`；已推：`git revert`，不重写历史 |
| 7 | 日志 / 截图 / 私有数据提交了 | 未推：`git reset --soft HEAD~1` 重暂存；已推：`git rm --cached <file>` + 补 `.gitignore` 再提交；不用 filter-branch 洗历史 |
| 8 | 一堆改动不知道哪来的 | `git status --short` → `git diff --stat` → `git log --oneline -- <file>` → `git blame <file>`，先看清再动手 |
| 9 | 发版后忘了回灌 `dev` | 立即 `git switch dev && git merge --no-ff main && git push origin dev` |
| 10 | tag 打错提交 | 未推：删本地 tag 重打；已推：`git tag -d` + 重推并通知克隆方 |

## 八、提交与推送闸门（已装成 hook）

通过 `git config core.hooksPath .githooks` 生效，钩子在上一级 `LifeOS/.githooks/`：

| 钩子 | 干什么 | 失败时 |
|---|---|---|
| `commit-msg` | 转交 `tools/git-guard.ps1`：分支不在 `main`、提交邮箱正确、暂存区无日志/截图/私有区/数据库、消息格式合规 | 拦住本次 commit |
| `pre-push` | 拦 `main` / `dev` 的删除与非快进推送 → 跑 `agent-lint.ps1` → 在 `life-system/` 跑 `node tests/run-all.js` | 拦住本次 push |
| `pre-rebase` | rebase 前自动把当前 HEAD 记成 `backup/<分支>-<时间戳>` 分支 | 不拦，只留退路 |

**换机器 / 新 clone 后**（`.githooks` 随仓库走，`core.hooksPath` 是本地配置）：

```powershell
cd "D:/桌面/个人体系笔记/LifeOS"
git config core.hooksPath .githooks
```

**手动单跑**：`pwsh -File life-system/tools/git-guard.ps1 -Message "feat(wealth): 评分台账增加档位列"`

**注意**：钩子优先用 `pwsh`，没有就退 `powershell.exe`（5.1）；`git-guard.ps1` / `agent-lint.ps1` 必须保持 UTF-8 带 BOM，否则 5.1 按 GBK 解析会语法报错。用 `--no-verify` 绕过要在 `status/<track>/STATUS.md` 或 PR 里写原因。