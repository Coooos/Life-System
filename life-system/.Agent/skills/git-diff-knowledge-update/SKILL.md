# git-diff-knowledge-update · 根据 git diff 更新 knowledge

## name / description

- **name**: git-diff-knowledge-update
- **description**: 每次代码提交后，根据 `git diff` 的修改内容，把变更同步进 `.Agent/knowledge/` 对应那一册（6 个页面册 + 1 本地基册，入口 `00-索引.md`；路由/模块/数据模型/规则块/API 事实清单）。适用于：提交结构变化后、用户说「根据这次 git diff 更新 knowledge / 更新知识库」、或知识库与代码不同步时。输出「变更摘要 + 受影响章节建议」，可 `--apply` 自动追加变更日志。

## 触发条件

- 提交涉及以下任一类变更：
  - 新增/改名/删除 **函数或模块**（engine / store / app / wealth engine 等）
  - 新增/修改 **路由或 API**（主壳 page 值、wealth tab、server.js 的 `/api/...`）
  - 新增/修改 **存储键或数据模型**（`ls_*` / `wd_*`，或数据结构字段）
  - 修改 **规则块数字**（RULES / WDRULES 的阈值、权重、分类）
  - 修改 **脚本加载顺序**（index.html / wealth/index.html 的 `<script>` 顺序）
  - 用户明确要求「根据 git diff 更新 knowledge」

## 依赖

- git（项目已初始化仓库）
- node（运行辅助脚本 `sync-knowledge.mjs`，无第三方依赖）
- 目标文档：`.Agent\knowledge\` 目录（6 个页面册 + `07-地基.md` + `00-索引.md`；`--apply` 只写当月的 `08-变更日志-YYYY-MM.md`）

## 执行步骤

### 方式 A：半自动（推荐，日常提交后）

1. 确认变更已提交或至少工作区 diff 范围明确（默认对比 `HEAD`，可用 `--range=<rev>` 指定范围，如 `--range=HEAD~3`）。
2. 运行：
   ```bash
   node .Agent/skills/git-diff-knowledge-update/sync-knowledge.mjs
   # 或指定范围 / 直接应用
   node .Agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=HEAD --apply
   ```
3. 读取输出：
   - **变更文件**：哪些文件动了、增删行数；
   - **变更要点**：提取到的新函数名、API 路径、存储键、规则块；
   - **受影响章节**：脚本已直接标注「该改哪一册」（如 §2.3 → `02-模块与函数.md`）。
4. **人工核对受影响章节**：对照 diff 确认要点无误、无遗漏（尤其 §2 函数清单、§3 数据模型、§4 wealth 规则块、§5 server API、§1 路由）。
5. 实质改动（函数清单、数据模型、规则数字）直接编辑对应那一册；`--apply` 只负责追加月度变更日志。
6. 提交知识库变更（可随代码提交，或紧随其后单独提交 `docs`）。

### 方式 B：纯手动（无 node 环境时）

1. 运行 `git diff --stat` 和 `git diff` 获取变更。
2. 按 `00-索引.md` 的册目人工判断受影响章节（§1 路由 / §2 模块 / §3 数据 / §4 wealth / §5 server / §6 约定，编号跨册通用）。
3. 更新对应章节，并在 §7 变更日志追加：
   ```
   - [YYYY-MM-DD] 范围/提交 → 变更摘要 → 受影响章节
   ```

## 变更日志格式（追加到 `08-变更日志-YYYY-MM.md` 的 `## 7. 变更日志 · YYYY-MM` 下）

```
- [YYYY-MM-DD] <范围或提交号> → <变更摘要> → <受影响章节>
```

示例：
```
- [2026-09-27] HEAD → engine 新增 calcXxx 函数；新增 ls_xxx 存储键 → §2.3 / §3
```

## 验收标准

- [ ] 知识册与最新代码一致：无已删除的函数/键/路由残留，无新变更遗漏
- [ ] 受影响章节已全部核对（对照脚本输出的清单）
- [ ] §7 变更日志有本次记录（含日期、范围、摘要、章节）
- [ ] 未改动与本次 diff 无关的章节内容

## 注意事项

- **只更新受影响章节**，不要顺手重写整个文档。
- **文档与代码同源**：结构变化必须先提交代码再更新知识库，避免文档领先代码。
- 纯数据/样式改动（颜色、文案、布局）不影响知识册，跳过本流程。
- 若 diff 很大（重构），拆成多次小范围更新，逐段核对，不要一次大改。
