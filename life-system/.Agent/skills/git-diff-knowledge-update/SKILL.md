# git-diff-knowledge-update · 合并前按 diff 更新 knowledge

任务分支**合回 `dev` 之前**（或 `dev` → `main` 发版前），按最终 diff 把变更同步进 `.Agent/knowledge/` 对应册，并更新该册「最后核对」。**开发途中不跑。**

## 什么时候跑

- 任务分支合回 `dev` 前；发版前（范围 `main...dev`）；用户明确说「根据 git diff 更新 knowledge」。
- 最终 diff 里有任一变化：函数/模块增删改名、路由/API、存储键或数据模型、规则块数字、脚本加载顺序。
- 纯样式 / 文案 / 文档 / 状态改动：跳过，合并说明写「知识库：无影响」。

## 步骤

1. 代码先提交在任务分支上，跑（默认 `dev...HEAD`，可显式传 `--range`）：
   ```bash
   node .Agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=dev...HEAD
   # 确认无误后追加一行变更日志：
   node .Agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=dev...HEAD --apply
   ```
   输出开头可能被一串 `LF will be replaced by CRLF` 警告刷屏，往下看正文；若报「没有检测到变更」但确定有结构变化，先查是否漏提交或范围写错。
2. 看输出的「变更文件 / 变更要点 / 受影响章节」，对照 diff 人工核对有无遗漏（函数清单、数据模型、wealth 规则块、server API、路由）。
3. **手动改对应册正文**（脚本不会替你改）：只改受影响章节，删掉已过时/已删除内容的描述；该册首段 `> 最后核对：YYYY-MM-DD` 改成今天。`--apply` 只负责往当月 `08-变更日志-YYYY-MM.md` 追一行摘要（≤160 字，整行 ≤600 字符）。
4. 知识册改动作为 `docs(...)` 提交到**任务分支** → `pwsh -NoProfile -File tools/agent-lint.ps1` 要 0/0 → 按 `git-flow` `--no-ff` 合回 `dev`，合并消息写「知识库已同步」或「知识库：无影响」。

没有 node 时手动：`git diff --stat dev...HEAD` + `git diff dev...HEAD`，按 `00-索引.md` 找册，改正文并按 `- [YYYY-MM-DD] <范围/分支> → <摘要>` 追一行日志。

## 验收

- 受影响章节全部核过：没有已删除的函数/键/路由残留，新变更没遗漏；未改动无关章节。
- 改过的册「最后核对」是今天；当月日志有一行摘要；`agent-lint` error=0 warn=0。