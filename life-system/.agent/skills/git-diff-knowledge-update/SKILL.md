---
name: git-diff-knowledge-update
description: "任务分支**合回 `dev` 之前**（或 `dev` → `main` 发版前），根据 `git diff` 的最终改动，把变更同步进 `.agent/knowledge/` 对应那一册（页面册 + 地基分册，入口 `00-索引.md`；路由/模块/数据模型/规则块/API 事实清单），并给该册更新「最后核对」日期。适用于：合并前、发版前、用户说「根据 git diff 更新 knowledge / 更新知识库」。**开发途中不跑**。输出「变更摘要 + 受影响章节建议」，`--apply` 自动追加一行摘要式变更日志。"
---

# git-diff-knowledge-update · 合并前按 git diff 更新 knowledge

## name / description

- **name**: git-diff-knowledge-update
- **description**: 任务分支**合回 `dev` 之前**（或 `dev` → `main` 发版前），根据 `git diff` 的最终改动，把变更同步进 `.agent/knowledge/` 对应那一册（页面册 + 地基分册，入口 `00-索引.md`；路由/模块/数据模型/规则块/API 事实清单），并给该册更新「最后核对」日期。适用于：合并前、发版前、用户说「根据 git diff 更新 knowledge / 更新知识库」。**开发途中不跑**。输出「变更摘要 + 受影响章节建议」，`--apply` 自动追加一行摘要式变更日志。

## 触发条件

- **任务分支合回 `dev` 之前**，最终 diff 里有以下任一类变更：
  - 新增/改名/删除 **函数或模块**（engine / store / app / wealth engine 等）
  - 新增/修改 **路由或 API**（主壳 page 值、wealth tab、server.js 的 `/api/...`）
  - 新增/修改 **存储键或数据模型**（`ls_*` / `wd_*`，或数据结构字段）
  - 修改 **规则块数字**（RULES / WDRULES 的阈值、权重、分类）
  - 修改 **脚本加载顺序**（index.html / wealth/index.html 的 `<script>` 顺序）
- `dev` → `main` **发版前**（范围 `main...dev`）。
- 用户明确要求「根据 git diff 更新 knowledge」。
- **不触发**：纯样式 / 文案 / 文档 / 状态改动——在合并说明写「知识库：无影响」即可。纯 docs/status 直落 `dev` 的小改免做。

## 依赖

- git（项目已初始化仓库）
- node（运行辅助脚本 `sync-knowledge.mjs`，无第三方依赖）
- 目标文档：`.agent/knowledge/` 目录（页面册 + 地基分册 + `00-索引.md`；`--apply` 只写当月的 `08-变更日志-YYYY-MM.md`）

## 执行步骤

### 方式 A：半自动（推荐，合并前在任务分支上跑）

1. **确保代码已提交在任务分支上**：范围用 `dev...HEAD`（`...` 三点比较，只算本分支引入的改动；发版用 `main...dev`）。开发途中不要跑，也不要边写边改知识册。
2. 运行：
   ```bash
   node .agent/skills/git-diff-knowledge-update/sync-knowledge.mjs
   # 默认就是 dev...HEAD；也可显式指定
   node .agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=dev...HEAD
   # 确认无误后追加变更日志
   node .agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=dev...HEAD --apply
   ```
3. 读取输出：
   - **变更文件**：哪些文件动了、增删行数；
   - **变更要点**：提取到的新函数名、API 路径、存储键、规则块；
   - **受影响章节**：脚本已直接标注「该改哪一册」（如 §2.3 → 对应页面册）。
   - 若脚本报「没有检测到变更」且你确定有结构变化，先检查是否漏提交或范围写错。
4. **人工核对受影响章节**：对照 diff 确认要点无误、无遗漏（尤其函数清单、数据模型、wealth 规则块、server API、路由）。
5. **改册**：实质改动（函数清单、数据模型、规则数字）直接编辑对应那一册；把该册第一段的 `> 最后核对：YYYY-MM-DD` 改成今天。`--apply` 只负责追加一行摘要式变更日志。
6. **提交文档到任务分支**：知识册改动作为 `docs(...)` 提交到**任务分支**；再跑 `pwsh -NoProfile -File tools/agent-lint.ps1`，要 `error=0 warn=0`。
7. **合并**：按 SOP-11 用 `--no-ff` 合回 `dev`，合并消息写明「知识库已同步」或「知识库：无影响」。

### 方式 B：纯手动（无 node 环境时）

1. 运行 `git diff --stat dev...HEAD` 和 `git diff dev...HEAD`（发版 `main...dev`）获取变更。
2. 按 `00-索引.md` 的册目人工判断受影响章节。
3. 更新对应章节、改该册「最后核对」日期，并在当月日志册追加**一行**：
   ```
   - [YYYY-MM-DD] <范围/分支> → <≤160 字摘要>
   ```

## 变更日志格式（追加到 `08-变更日志-YYYY-MM.md` 的 `## 7. 变更日志 · YYYY-MM` 下）

```
- [YYYY-MM-DD] <范围或分支> → <一行摘要，≤160 字；整行 ≤600 字符>
```

示例：
```
- [2026-12-26] feat/habit-streak → 新增 streak 计算函数与 ls_habit_streak 存储键；规则表加连续天数上限
```

## 验收标准

- [ ] 知识册与最新代码一致：无已删除的函数/键/路由残留，无新变更遗漏
- [ ] 受影响章节已全部核对（对照脚本输出的清单）
- [ ] 每本改过的册「最后核对」日期已更新为今天
- [ ] 变更日志有本次一行摘要（日期、范围、摘要；整行 ≤600 字符）
- [ ] 未改动与本次 diff 无关的章节内容
- [ ] `pwsh -NoProfile -File tools/agent-lint.ps1` 通过（error=0，无 warn）

## 注意事项

- **只更新受影响章节**，不要顺手重写整个文档。
- **文档与代码同源**：代码先提交在任务分支，知识册随后提交在同一任务分支；合并进 `dev` 之后不再补。
- **纯样式 / 文案 / 文档 / 状态改动**不影响知识册，跳过本流程，在合并说明写「知识库：无影响」。
- 若 diff 很大（重构），拆成多次小范围更新，逐段核对，不要一次大改。