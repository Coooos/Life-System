# Skills · 标准化作业流程（SOP）

> 可重复任务的标准流程：触发 → 步骤 → 验收。具体 skill 在 `.Agent/skills/<name>/SKILL.md`，本文件是总纲。
> 提交格式/邮箱/黑名单、受保护分支、套件清单、schema 一致、知识册日期这些已有机器检查（`.githooks/`、`agent-lint`、`tests/schema-consistency.test.js`、`tests/syntax.test.js`），这里不重复抄。

---

## SOP-1 新增功能

**触发**：任何新功能（新卡片、分页、规则、新 API）。

1. 需求写进 `docs/REQUIREMENTS.md`（要什么 / 不要什么 / 怎么算完）；说不清或方案分叉，先走 `grill/SKILL.md`，结论回写该文档，不另开文档。
2. 规则数字进唯一来源：`js/core/rules-config.js`（RULES）或 `js/core/wealth-rules-config.js`（WDRULES），并注明出处。
3. 计算写成纯函数进 `js/domain/engine.js`（或 `wealth-engine.js`），不碰 DOM / 存储。
4. 新数据模型：`js/data/store.js` 的 `defaults` + `RULES.KEYS`、`db/schema.js` 的 `TABLES` + `COLLECTIONS`（父子关系加 `CASCADES`）同步；迁移走 `migrateFromV1` / `importDump`。`tests/schema-consistency.test.js` 会校验四方一致。
5. 交互进 `js/ui/app.js`（data/computed/methods）与 `js/ui/templates/`。
6. 测试：纯函数按 `tdd/SKILL.md` 先写一条会红的断言，再写最少实现；浏览器行为按 SOP-5 手测。
7. 文档：README / ARCHITECTURE 同步；知识册按 SOP-7 在合并回 `dev` 前更新。

**验收**：`node tests/run-all.js` 全绿；相关页面手测；文档已同步；无未声明的行为变化。

---

## SOP-2 修复 Bug

**触发**：线上或本地出现异常行为。

1. **复现**：记清步骤与输入（谁、做了什么、什么现象）。
2. **定位**：先分层——数据错（store/engine）、展示错（app/模板）、写盘错（server）。复现不清、看一眼修不动、性能回退，转 `diagnosing-bugs/SKILL.md`（先造会变红的回路，再最小化、提假设、埋点、修、补回归）。
3. **最小修复**：只改问题所在层，不顺手重构。
4. **补断言**：把 bug 固化成测试（`tests/*.test.js` 或 `tests/test.html`）。
5. **全量回归**：`node tests/run-all.js` 全绿 + 相关页面手测。
6. **记根因**：先记进 `STATUS.md` 的「坑」；用户明确要求时才写 `experience.md`。

**验收**：场景不再复现；有回归断言；根因已记。

---

## SOP-3 修改规则数字

**触发**：月评分权重、习惯上限、分类、理财阈值等任何数字变化。

1. 只改 `js/core/rules-config.js` 或 `js/core/wealth-rules-config.js`，不散落到 engine/app。
2. 确认是「新默认」还是「强制」：前者不动已存数据，运行时仍可由用户覆盖。
3. 跑 `node tests/engine.test.js`（或全量），先按新规则更新断言再改数字。
4. 同步 `docs/REQUIREMENTS.md` 规则表；理财规则还须核对个人理财笔记里的对应文档。

**验收**：数字只在 rules-config 出现；测试与规则同步；文档一致。

---

## SOP-4 数据迁移 / 兼容旧数据

**触发**：数据结构、键名、版本升级、分类体系变化。

1. 只读源数据，不改旧 key；在 `store.js` 用显式映射表列旧→新，不做隐式假设。
2. settings 类用「默认 + 覆盖」合并；迁移后写 `migratedFromV1` / `migratedAt`。
3. 构造旧结构样例测迁移结果（源数据未破坏、可重复、幂等）。
4. 根因记 `STATUS.md`「坑」；用户要求时再进 `experience.md`。

---

## SOP-5 测试与发布

**触发**：任何影响计算/存储/同步的改动，或版本号变化。

1. 全量 `node tests/run-all.js`：套件清单以 `SUITES` 为准，新增测试文件必须登记（`agent-lint` 会拦未登记/列了不存在的）；断言数看各套件末行，不写死在文档里。
2. 浏览器手测 `http://127.0.0.1:8848/tests/test.html` 与 `/tests/wealth-browser.html`；回归清单：打卡三态、月评分、年度热力图、记账+预算、Obsidian 同步、理财档位/评分、设置页数据库条数与刷新后数据仍在。
3. 版本：`rules-config.js` 的 `VERSION` 按语义化 bump（修复=patch，功能=minor）。
4. 文档：README / `docs/REQUIREMENTS.md` 同步；知识册按 SOP-7 合并前更新。
5. 调试前确认 8848 跑的是新代码：`pwsh -File tools/check-server-fresh.ps1`（对比 `/api/health.startedAt` 与 `server.js`/`db/schema.js` 修改时间；旧进程直接报 ERROR）。

**验收**：所有测试通过；版本号已 bump；文档与代码一致。

---

## SOP-6 提交规范

**触发**：每次提交。

- 分支：`main` 禁止直提；`dev` 只收文档/状态类小改与合并；功能与修复在任务分支上（见 SOP-11）。
- 消息：`<type>(<scope>): <摘要>`，type 用 `feat / fix / refactor / style / docs / chore / test / perf`；scope 按改动页面或层。格式、句号、长度由 `git-guard` 在 commit 时检查。
- 小步提交，一次只做一件事、可独立回滚；大改动分层拆提交。
- 提交前 `git diff` 自审：无调试代码、无意外删除、无未说明改动。
- **暂存只点名文件**，不写 `git add .` / `git add -A`。
- 知识库不在这时改：攒到任务分支合回 `dev` 前按 SOP-7 统一处理。

---

## SOP-7 合并前更新知识库（git-diff-knowledge-update）

**触发**：任务分支合回 `dev` 前，或 `dev` → `main` 发版前（范围 `main...dev`），或用户明确要求。纯样式/文案/文档/状态改动跳过，合并说明写「知识库：无影响」。

1. 代码先提交在任务分支上，跑 `node .Agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=dev...HEAD`（输出开头可能被 LF/CRLF 警告刷屏，往下看正文）。
2. 对照「受影响章节」核对 diff 有无遗漏（API、函数清单、数据模型、规则块、server）。
3. 确认后 `--apply` 只追加一行摘要日志；**正文必须手动改**对应册，删掉已过时或已删除内容的描述，并把该册 `> 最后核对：YYYY-MM-DD` 改成今天。
4. 知识册改动作为 `docs(...)` 提交到任务分支，跑 `pwsh -NoProfile -File tools/agent-lint.ps1` 要 0/0。
5. 按 SOP-11 `--no-ff` 合回 `dev`，合并消息写「知识库已同步」或「知识库：无影响」。

**验收**：知识册与最新代码一致，无过时残留；每册有最新「最后核对」；变更日志一行摘要（单条 ≤600 字符）；`agent-lint` 0/0。

---

## SOP-8 改动数据库结构 / 生命周期

**触发**：加表、加字段、改集合形状、加父子关系、改软删/级联/purge 行为。

1. **加表**：只改 `db/schema.js`——`TABLES` 加建表语句（实体表带 `created_at/updated_at/deleted_at`）、`COLLECTIONS` 选对 kind（rows/nested/mapList/mapObj/mapScalar/kv）、父子关系加 `CASCADES`。
2. **给已有表加字段（最容易翻车）**：`CREATE TABLE IF NOT EXISTS` 对旧库完全无效，必须同步 `TABLES` 的 DDL、`COLLECTIONS.cols`（+ `bools`/`nums`），并在 `COLUMN_UPGRADES` 登记 `{col, ddl}`，`ensureColumns()` 会在 open 时幂等 `ALTER TABLE ADD COLUMN`；新列必须带默认值或允许 NULL。
3. 前端集合 key 在 `RULES.KEYS` 与 `store.js` 的 `defaults` 必须有对应项（`schema-consistency.test.js` 会查）。
4. 行为改在 `db/index.js`（upsert/软删/级联/复活/purge），业务代码不写 SQL；`settings` 是 kv 表没有生命周期列，读写统计要跳过 `deleted_at`。
5. 值域里可能出现布尔/字符串/枚举的字段一律存 TEXT 或登记 `bools`，**绝不做 `Number()` 强转**（判定用的是严格相等）；断言用严格相等 + `typeof` 往返检查。
6. **补断言**：`tests/db.test.js` 覆盖建表、外键、级联软删、复活、整表替换、purge、round-trip；加字段时额外写「旧结构造库 → 新代码 open → 断言 `migrated` → 写入并往返保真 → 再 open 不重复 ALTER」（内存库测不出迁移问题）。
7. 任何 `UPDATE ... SET a=?, b=?` 数一遍占位符个数，并用返回的 `changes` 断言。

**验收**：`node tests/db.test.js`（含迁移段落）与全量全绿；设置页「运维终端 · 数据与数据库」能正确显示各集合存活/软删条数。

---

## SOP-9 商城奖励的增删

**触发**：加/删默认奖励，或改用户自定义奖励的能力。

- 上架：`js/domain/points.js` 的 `DEFAULT_ITEMS` 加一条（`d-` 前缀），老用户刷新由 `mergeDefaultItems` 自动补齐；总数受 `RULES.MAX_SHOP_ITEMS` 约束。
- 下架：不能只删 `DEFAULT_ITEMS`，必须同时往 `RETIRED_ITEMS` 加下架前完整定义快照（逐字段一致才清理，用户改过的保留）。
- 用户自定义增删走纯函数 `Points.addShopItem / removeShopItem`；删默认商品会把 id 记进 `settings.shopRetired`，否则刷新又被补回；「恢复默认」清空账本；兑换历史不受影响。
- 两个方向都要断言（`tests/points.test.js`）：能加、能删、删掉不被补回、清账本能恢复、改过的不被清理、超限被跳过。

**验收**：`node tests/points.test.js` 全绿；用带数据的副本截图确认商城卡片布局。

---

## SOP-10 会话进出（每次必走）

**进场**：读 `status/README.md` 在办表 → 读 `status/<track>/STATUS.md` → 一句话复述「track / 任务 / 上次做到哪 / 下一步」，用户没反驳才动手 → 按需查 knowledge / experience / skill。

**执行**：一次只改一处可验证的东西；只修根因（不吞异常、不加延迟、不靠提前返回让现象消失）；验证给命令 + 输出摘要，全量测试全绿才算完成；碰了 `schema.js` / `server.js` 要重启 8848 并用 `check-server-fresh.ps1` 确认。

**收工**：改 `status/<track>/STATUS.md`（新的坑、已排除的方向）→ 同步 `status/README.md` 在办表状态与日期 → 结构变化在 STATUS 记「合并前按 SOP-7 更新」→ `agent-lint` 0/0 → 按 SOP-6 提交。

**变体**：只问不改走到复述就停；只改文档不重启 8848 但仍跑全量测试；排障先把「已排除的方向」写下来再动手。

---

## SOP-11 分支与发版（简版 Git Flow）

**触发**：开新功能、修 bug、准备发版、稳定版紧急修复。完整命令与场景处置见 `git-flow/SKILL.md`。

1. 功能 `feat/*`、普通修复 `fix/*` 等从 `dev` 出；稳定版紧急问题才开 `hotfix/*`，从 `main` 出。
2. 出分支前 `git switch dev && git pull --ff-only`；分支名全小写、短横线、英文，一个任务一条。
3. 分支上按 SOP-6 小步提交；合并前全量测试全绿 + 按 SOP-7 做完知识库体检。
4. 任务分支 `--no-ff` 合回 `dev` 后删分支；`hotfix` 合回 `main` 打 patch tag 后必须回灌 `dev`。
5. 发版：不设 `release/*`，`dev` → `main` 一次 PR（全绿 + 版本号 bump），打 `vX.Y.Z` annotated tag，再把 `main` 回灌 `dev`。
6. 禁区：`main` 直提；对 `main` / `dev` force push；合并后留任务分支。

**验收**：无遗留任务分支；`git log --graph` 看得出合并边界；`main` 每个 tag 都能在 `dev` 找到对应提交。