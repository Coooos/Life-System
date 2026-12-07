# git-flow · 简版 Git Flow

> 给这个仓库用的**最小可用 Git Flow**：两条长期分支 + 三类任务分支，不设 `release/*`。
> 硬规则在 `../../../AGENTS.md` §7；本文件是可执行的操作手册。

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
| `dev` | `main`（首次） | — | 永久 | 日常集成分支；feature / fix 都汇到这里 |
| `feature/<name>` | `dev` | `dev` | 一个任务 | 新功能 |
| `fix/<name>` | `dev` | `dev` | 一个 bug | 普通修复 |
| `hotfix/<name>` | `main` | `main` + `dev` | 一个紧急修复 | 稳定版线上问题 |

**三个简化点**

1. **不设 `release/*`**：发版就是 `dev` → `main` 的一次 PR，测试全绿即可。
2. **`dev` 允许小改直提**：文档、状态、单文件 chore 可以直接提交；功能 / 修复 / 结构改动必须走任务分支。
3. **`main` 零直提**：任何情况下不在 `main` 上 commit，只做合并与打 tag。

**命名**：全小写、短横线、英文，如 `feature/wealth-score`、`fix/week-score-empty`、`hotfix/login-500`。一个任务一条分支，合并后立刻删。

## 二、日常：开功能 / 修 bug

```bash
# 0) 仓库根是 Tools/，不是 life-system/
cd "D:/桌面/个人体系笔记/1-Life&Wealth/Tools"

# 1) 从最新 dev 出分支
git switch dev
git pull --ff-only origin dev
git switch -c feature/wealth-score

# 2) 在分支上小步提交（消息按 SOP-6）
git add -A -- life-system/
git commit -m "feat(wealth): 评分台账增加档位列"

# 3) 合并前跑全量测试
cd life-system && node tests/run-all.js && cd ..

# 4) 回 dev 合并（保留分支边界），删分支，推送
git switch dev
git merge --no-ff feature/wealth-score
git branch -d feature/wealth-score
git push origin dev
```

> 有远端协作 / 想留 PR 记录时，第 4 步改成：`git push -u origin feature/wealth-score` → 在 GitHub 开 PR 到 `dev` → 用 **Create a merge commit** 合并 → 删远端分支 → 本地 `git switch dev && git pull --ff-only`。

**分支落后 `dev` 时**：在任务分支上 `git merge dev`，冲突在任务分支解决并复跑测试；**不要**在 `dev` 或 `main` 上解冲突。

## 三、发版：dev → main

```bash
# 1) dev 必须全绿
git switch dev && git pull --ff-only origin dev
cd life-system && node tests/run-all.js && cd ..

# 2) 版本号 bump + 文档/知识库同步（SOP-5 / SOP-7），提交进 dev
git add -A -- life-system/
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

**发版判定**：`node tests/run-all.js` 全绿 + 版本号已 bump + 知识册与代码一致 + `main` 的 tag 指向合并提交。

## 四、hotfix：稳定版紧急修复

只有 `main` 上的稳定版出问题才走这条；`dev` 上已修好的问题不要重复开 hotfix。

```bash
git switch main && git pull --ff-only origin main
git switch -c hotfix/login-500

# 最小修复 + 补断言
git add -A -- life-system/
git commit -m "fix(server): 登录接口空指针"
cd life-system && node tests/run-all.js && cd ..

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

- [ ] `git branch -a` 没有遗留的 `feature/*` / `fix/*` / `hotfix/*`（远端也要删）
- [ ] `git log --graph --oneline -20` 能看出 `--no-ff` 的合并边界
- [ ] `main` 的每个 `vX.Y.Z` tag 都能在 `dev` 找到对应提交（已回灌）
- [ ] `main` 上没有直接提交（`git log --first-parent main` 只有合并与 release 提交）
- [ ] 全量测试全绿，版本号与 tag 一致

## 七、常见问题

| 现象 | 处理 |
|---|---|
| 在 `dev` 上改到一半发现该开分支 | `git switch -c feature/xxx` 带走未提交改动，再继续 |
| 分支合错了（合到 main） | 未推送：`git reset --hard` 回合并前；已推送：`git revert -m 1 <merge>`，不要 force push |
| 发版后忘了回灌 dev | 立即 `git switch dev && git merge --no-ff main && git push origin dev` |
| tag 打错提交 | 未推送：删本地 tag 重打；已推送：`git tag -d` + 重新 push，并通知所有克隆方 |
| 冲突太多 | 在任务分支 `git merge dev` 分批解决，每解一段跑一次相关测试 |

## 八、和其他 SOP 的关系

- **SOP-6**：提交信息与小步提交规则。
- **SOP-7**：合并前用 `git-diff-knowledge-update` 同步知识库。
- **SOP-10**：会话收工写 `status/`。
- **SOP-11**：分支与发版的判定摘要（本文件是展开版）。
