# Skills · 标准化作业流程（SOP）

> 本文件定义本项目所有**可重复任务的标准流程**，agent 与人都按此执行，保证一致性和可回溯。
> 每个 SOP 含：触发条件 → 步骤 → 验收标准 → 相关文档。
> 可执行 Skill 存放于 `skills/` 子目录（如 `git-diff-knowledge-update`），本文件是它们的流程总纲。

---

## SOP-1 新增功能

**触发**：任何新功能（新卡片、新分页、新规则、新 API）。

1. **需求落文档**：先在 `REQUIREMENTS.md` 对应小节写功能与规则（✅/🚧/📋 标记），锁定「要什么」。
2. **规则进唯一来源**：涉及数字/阈值/分类 → 主壳改 `js/rules-config.js`（RULES），理财改 `wealth/js/rules-config.js`（WDRULES），并标注出处。
3. **计算进 engine**：业务计算写成纯函数加入 `js/engine.js`（或 `wealth/js/engine.js`），不碰 DOM/localStorage。
4. **存储进 store**：新数据模型在 `js/store.js` defaults + `RULES.KEYS` 注册；需要迁移走 `migrateFromV1` 模式（保留源数据）。
5. **交互进 app**：`js/app.js` 加 data/computed/methods/模板。
6. **写测试**：纯函数 → `engine.test.js` 加断言（node 直跑）；浏览器行为 → `test.html` / `wealth/test.html` 手工用例。
7. **更新文档**：README（功能表）/ ARCHITECTURE（模块与数据流）同步；用 `git-diff-knowledge-update` 更新 `.Agent/knowledge.md`。
8. **提交**：见 SOP-6。

**验收**：`node engine.test.js` 全绿；三个分页各自打开手测；文档已同步；无未声明的行为变化。

---

## SOP-2 修复 Bug

**触发**：线上/本地发现异常行为。

1. **复现**：记录复现步骤与输入数据（谁、什么操作、什么现象）。
2. **定位**：先判断层级——数据错（store/engine）还是展示错（app/模板）还是写盘错（server）。
3. **最小修复**：只改问题所在层，不顺手重构。
4. **补断言**：把该 bug 固化为测试（engine.test.js 或 test.html 用例），防止回归。
5. **全量回归**：`node engine.test.js` + 相关分页手测。
6. **记经验**：在 `.Agent/experience.md` 追加一条（含根因与防再犯）。
7. **提交**：见 SOP-6。

**验收**：bug 场景不再复现；有回归断言；experience.md 有记录。

---

## SOP-3 修改规则数字（评分/限额/分类）

**触发**：月评分权重、习惯上限、分类、理财阈值等任何数字变化。

1. **只改 rules-config**：主壳 `js/rules-config.js` 或 `wealth/js/rules-config.js`，禁止散落到 engine/app。
2. **同步 settings 默认**：主壳 `settings.weights` 默认值在 rules-config，运行时用户可覆盖——确认改动是「新默认」还是「强制」，前者不动已存数据。
3. **评估影响**：跑 `engine.test.js` 断言（权重变化会改变 monthScore 结果，先更新断言再改规则）。
4. **同步文档**：REQUIREMENTS.md 规则表 + 相关出处笔记（理财规则必须核对 `D:\桌面\个人体系笔记\4-Wealth` 对应文档）。
5. **提交**：见 SOP-6。

**验收**：数字只在 rules-config 出现；测试与规则同步更新；文档一致。

---

## SOP-4 数据迁移 / 兼容旧数据

**触发**：数据结构变化、键名变化、旧版本升级、新分类体系。

1. **只读源数据**：迁移绝不修改旧 localStorage key 内容，只读取并写入新位置。
2. **显式映射**：在 `store.js` 用映射表列出旧→新键名，不做隐式假设。
3. **结构合并**：settings 类用「默认 + 覆盖」合并，缺失字段自动补默认。
4. **打标记**：迁移后写 `migratedFromV1/migratedAt` 等元信息，便于追溯。
5. **测试**：构造旧结构样例验证迁移结果。
6. **记经验**：迁移中的坑写入 experience.md。

**验收**：旧数据可完整迁移；源数据未被破坏；迁移可重复执行且幂等。

---

## SOP-5 测试与发布

**触发**：任何影响计算/存储/同步的改动，或版本号变更。

1. **单元**：`cd life-system && node engine.test.js`（主壳引擎断言全绿）。
2. **浏览器**：开 `http://127.0.0.1:8848/test.html` 与 `/wealth/test.html` 手测。
3. **回归清单**：打卡三态、月评分、年度热力图、记账+预算、Obsidian 同步（备份生成）、理财档位/评分。
4. **版本**：`rules-config.js` 的 `VERSION` 按语义化 bump（修复=patch，功能=minor）。
5. **文档**：README/REQUIREMENTS 功能表勾选状态同步；knowledge.md 变更日志追加。
6. **提交**：见 SOP-6。

**验收**：所有测试通过；版本号已 bump；文档与代码一致。

---

## SOP-6 提交规范（git commit）

**触发**：每次提交。

- 消息格式：`<type>(<scope>): <摘要>`，如 `feat(habit): 打卡三态`、`refactor(finance): 明细上提`、`docs: 更新需求文档`。
- type：`feat / fix / refactor / style / docs / chore / test / perf`。
- scope：`life / finance / wealth / habit / sync(Obsidian同步) / engine / docs`。
- **小步提交**：一次提交只做一件事；可独立回滚。
- 提交前 `git diff` 自审：无调试代码、无意外删除、无未说明改动。
- 结构变化后跑一次 `git-diff-knowledge-update`（见 SOP-7）。

---

## SOP-7 用 git-diff-knowledge-update 更新知识库

**触发**：每次提交涉及代码结构变化（新增/改名/删除函数、模块、API、路由、存储键、规则块）后；或用户说「根据 git diff 更新 knowledge」。

1. **确保已提交**：先 `git add` + `git commit`（或至少工作区有明确 diff 范围）。
2. **生成变更摘要**：
   - 手动：`node .Agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=HEAD`
   - 或直接调用该 skill，按 SKILL.md 指引执行。
3. **审查建议**：核对输出的「受影响章节」，确认无遗漏（尤其 §2 模块函数清单、§3 数据模型、§4 wealth 规则块、§5 server API）。
4. **应用更新**：`--apply` 自动追加变更日志；主体章节的实质改动由 agent 手动更新。
5. **提交文档**：knowledge.md 与代码同一提交或紧随其后提交。

**验收**：knowledge.md 与最新代码一致；变更日志有时间、范围、摘要、受影响章节。

---

## 附：文档体系速查

| 文档 | 内容 | 谁维护 |
|---|---|---|
| `README.md` | 使用说明、功能表、快速开始 | 每次功能/文档变化 |
| `REQUIREMENTS.md` | 需求与规则（要什么） | 功能变化时 |
| `ARCHITECTURE.md` | 分层与数据流（怎么做） | 结构变化时 |
| `.Agent/knowledge.md` | 路由/模块/数据模型事实清单 | 每次代码变化（skill 自动） |
| `.Agent/experience.md` | 失败经验与防再犯 | 每次踩坑 |
| `.Agent/skills.md` | 本文件（SOP 流程） | 流程变化时 |
