# Skills · 标准化作业流程（SOP）

> 本文件定义本项目所有**可重复任务的标准流程**，agent 与人都按此执行，保证一致性和可回溯。
> 每个 SOP 含：触发条件 → 步骤 → 验收标准 → 相关文档。
> 本文件与可执行 Skill 同在 `.agent/skills/` 目录：本文件是流程总纲，`git-flow/`（简版 Git Flow）、`git-diff-knowledge-update/`（按 diff 更新知识库，带脚本）、`grill/`、`tdd/`、`diagnosing-bugs/` 这类子目录是具体实现（含 `SKILL.md`）。

---

## SOP-1 新增功能

**触发**：任何新功能（新卡片、新分页、新规则、新 API）。

1. **需求落文档**：先在 `REQUIREMENTS.md` 对应小节写功能与规则（✅/🚧/📋 标记），锁定「要什么」。**需求说不清或方案有分叉 → 先走 `.agent/skills/grill/SKILL.md`**（一轮 2–3 问、每条带推荐答案；问完把结论写进 `REQUIREMENTS.md`，不另开文档）。
2. **规则进唯一来源**：涉及数字/阈值/分类 → 主壳改 `js/core/rules-config.js`（RULES），理财改 `js/core/wealth-rules-config.js`（WDRULES），并标注出处。
3. **计算进 engine**：业务计算写成纯函数加入 `js/domain/engine.js`（或 `js/domain/wealth-engine.js`），不碰 DOM/localStorage。
4. **存储进 store / db**：新数据模型要**同时**做三件事——① `js/data/store.js` 的 `defaults` + `RULES.KEYS` 注册；② `db/schema.js` 的 `TABLES` 建表 + `COLLECTIONS` 集合映射（有父子关系再写 `CASCADES`）；③ 需要迁移走 `migrateFromV1` / `importDump` 模式（保留源数据）。
5. **交互进 app**：`js/ui/app.js` 加 data/computed/methods，模板在 `js/ui/templates/`。
6. **写测试**：纯函数 → 按 `.agent/skills/tdd/SKILL.md` 先写一条会失败的断言（`node tests/<suite>.test.js` 看红），再写最少代码让它绿；浏览器行为 → `tests/test.html` / `tests/wealth-browser.html` 手工用例。
7. **更新文档**：README（功能表）/ ARCHITECTURE（模块与数据流）同步；`.agent/knowledge/` 那册先记着，**合并回 `dev` 前**按 SOP-7 统一更新（开发途中不边写边改）。
8. **提交**：见 SOP-6。

**验收**：`node tests/run-all.js` 全绿；三个分页各自打开手测；文档已同步；无未声明的行为变化。

---

## SOP-2 修复 Bug

**触发**：线上/本地发现异常行为。

1. **复现**：记录复现步骤与输入数据（谁、什么操作、什么现象）。
2. **定位**：先判断层级——数据错（store/engine）还是展示错（app/模板）还是写盘错（server）。
   - **硬骨头（复现不清 / 看一眼修不动 / 性能回退）→ 转 `.agent/skills/diagnosing-bugs/SKILL.md`**：先造稳定变红的回路，再最小化、提假设、埋点、修、补回归断言。
3. **最小修复**：只改问题所在层，不顺手重构。
4. **补断言**：把该 bug 固化为测试（`tests/*.test.js` 或 `tests/test.html` 用例），防止回归。
5. **全量回归**：`node tests/run-all.js` 全绿 + 相关分页手测。
6. **记经验**：根因先记进当前任务记录（`.agent/statues/`）的正文；用户明确要求时，才在 `.agent/experience/experience.md` 追加一条（含根因与防再犯，见 `AGENTS.md`）。
7. **提交**：见 SOP-6。

**验收**：bug 场景不再复现；有回归断言；根因已记（当前 `statues` 任务记录，或用户要求时的 `experience.md`）。

---

## SOP-3 修改规则数字（评分/限额/分类）

**触发**：月评分权重、习惯上限、分类、理财阈值等任何数字变化。

1. **只改 rules-config**：主壳 `js/core/rules-config.js` 或 `js/core/wealth-rules-config.js`，禁止散落到 engine/app。
2. **同步 settings 默认**：主壳 `settings.weights` 默认值在 rules-config，运行时用户可覆盖——确认改动是「新默认」还是「强制」，前者不动已存数据。
3. **评估影响**：跑 `node tests/engine.test.js`（或 `node tests/run-all.js`）断言（权重变化会改变 monthScore 结果，先更新断言再改规则）。
4. **同步文档**：REQUIREMENTS.md 规则表 + 相关出处笔记（理财规则必须核对个人理财笔记里的对应文档）。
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
6. **记经验**：先记进当前 `statues` 任务记录；用户明确要求时再写 `experience.md`（`AGENTS.md`）。

**验收**：旧数据可完整迁移；源数据未被破坏；迁移可重复执行且幂等。

---

## SOP-5 测试与发布

**触发**：任何影响计算/存储/同步的改动，或版本号变更。

1. **一键全量**：`node tests/run-all.js`（逐个 spawn 独立进程，末行汇总）。
   套件清单以 `tests/run-all.js` 的 `SUITES` 为准（数量实读 `SUITES`，文档里不写死，别从旧文档抄数字）。
   **断言数不写死在这里**——用例会涨，写死必然过时；看每个套件末行摘要即可。新增测试文件必须同步加进 `SUITES`，否则「全绿」是假的（dashboard 套件曾漏在外面很久）。
2. **浏览器**：开 `http://127.0.0.1:8848/tests/test.html` 与 `/tests/wealth-browser.html` 手测。
3. **回归清单**：打卡三态、月评分、年度热力图、记账+预算、Obsidian 同步（备份生成）、理财档位/评分、**数据库模式（设置页「运维终端 · 数据与数据库」显示数据库条数）、刷新后数据仍在**。
4. **版本**：`rules-config.js` 的 `VERSION` 按语义化 bump（修复=patch，功能=minor）。
5. **文档**：README/REQUIREMENTS 功能表勾选状态同步；`.agent/knowledge/` 按 SOP-7 在合并前/发版前更新（发版时范围 `main...dev`）。
6. **提交**：见 SOP-6。

**验收**：所有测试通过；版本号已 bump；文档与代码一致。

> 调试前必查：改了 `server.js` 要先确认 8848 上的进程是新的（PowerShell：`Get-NetTCPConnection -LocalPort 8848 -State Listen | Select-Object OwningProcess`；Git Bash 才用 `netstat -ano | grep 8848`），否则会打到旧进程（端口冲突会自动递进到 8849）。

---

## SOP-8 改动数据库结构 / 生命周期

**触发**：加表、加字段、改集合形状、加父子关系、改软删/级联/purge 行为。

1. **加表**：只改 `db/schema.js`——`TABLES` 加建表语句（实体表必须带 `created_at/updated_at/deleted_at`）、`COLLECTIONS` 加集合映射（选对 kind：rows/nested/mapList/mapObj/mapScalar/kv）、有父子关系再往 `CASCADES` 加一条。
2. **给已有表加字段**（**最容易翻车，别漏**）：建表语句是 `CREATE TABLE IF NOT EXISTS`，**对已存在的旧库完全无效**——光改 `TABLES` 只会让新建库有这一列，用户本机的旧库没有，之后所有 INSERT 都会报 `no such column`。必须三处齐改：
   - `TABLES` 的 DDL 补上该列（给新建库用）；
   - `COLLECTIONS.cols`（+ `bools` / `nums`）补上该字段（给读写用）；
   - **在 `COLUMN_UPGRADES` 里登记一条**（表名 → `{col, ddl}`），open() 的 `ensureColumns()` 会 `PRAGMA table_info` 检查并用 `ALTER TABLE ADD COLUMN` 补齐（幂等）；
   - 新列必须带默认值或允许 NULL（`archived INTEGER NOT NULL DEFAULT 0`），否则旧行违反 NOT NULL。
3. **同步 `RULES.KEYS`**：前端集合 key 必须也在 `js/core/rules-config.js` 的 `KEYS` 里注册，否则 store 不会管它。
4. **行为改在 `db/index.js`**：upsert / 软删 / 级联 / 复活 / purge 的规则都在这里，业务代码不写 SQL。
5. **注意特殊分支**：`settings` 是 kv 表**没有生命周期列**，`read`/`stats`/`purge` 都要跳过 `deleted_at`。
6. **布尔 / 枚举字段**：值域里可能出现 `true`、字符串或枚举的一律存 TEXT 或布尔列（登记到 `bools`），**绝不做 `Number()` 强转**——强转会让读回值变成 1/0，而判定用的是严格相等（见 experience 的「打卡值语义丢失」）。改到这类字段时，断言必须用严格相等 + `typeof` 往返检查。
7. **补断言**：`tests/db.test.js` 至少覆盖——建表、外键拦截、级联软删、复活、整表替换触发级联、purge 与「近期不被误清」、集合 round-trip；**加字段时额外加一段「用旧结构造库 → 新代码 open → 断言 `migrated` → 断言能写入且往返保真 → 再 open 一次断言不重复 ALTER」**。内存库测不出迁移问题，这段是唯一防线。
8. **验写入**：任何 `UPDATE ... SET a=?, b=?` 都要数一遍占位符个数，并用返回的 `changes` 断言，不要只看「没报错」。
9. **记经验**：新坑先记进当前 `statues` 任务记录；用户明确要求时再进 `.agent/experience/experience.md`（`AGENTS.md`）。

**验收**：`node tests/db.test.js` 全绿（含迁移段落）且 `node tests/run-all.js` 全绿；设置页「运维终端 · 数据与数据库」区能正确显示各集合存活/软删条数。

---

## SOP-9 商城奖励的增删

**触发**：加 / 删一个**默认**奖励，或改用户自定义奖励的能力（上限、排序、字段）。

**默认奖励（写进代码）**
1. **上架**：`js/domain/points.js` 的 `DEFAULT_ITEMS` 加一条（`{id,emoji,name,cost,cat,desc}`，id 用 `d-` 前缀）。老用户刷新时 `mergeDefaultItems` 会自动补齐。
2. **下架**：**不能只从 `DEFAULT_ITEMS` 删**——已被补齐进老用户商城的那条会失去「默认商品」身份，被当作自定义商品永远留着。必须同时往 `RETIRED_ITEMS` 加一份**下架前的完整定义快照**（逐字段一致才清理，用户改过的一律保留）。
3. **上限**：总数受 `RULES.MAX_SHOP_ITEMS`（15）约束，`mergeDefaultItems` 超限的默认项会进 `skipped`。

**用户自定义奖励（走界面）**
- 增 / 删走纯函数 `Points.addShopItem / removeShopItem`，校验与上限都在纯函数里，UI 只负责落库与提示。
- 删**默认**商品时 `removeShopItem` 会把 id 记进 `settings.shopRetired`，否则刷新就被 `mergeDefaultItems` 补回来；「↺ 恢复默认」清空账本。
- 删除不影响兑换历史：`redemptions` 存了 `name`/`cost` 快照。

**两个方向都要有断言**（`tests/points.test.js`）：能加上、能删掉、删掉**不被补回**、清空账本**能恢复**、改过的不被清理、超限被跳过。
**验收**：`node tests/points.test.js` 全绿；用带数据的副本截图确认卡片布局（长名称、同排等高、上限提示）。

---

## SOP-6 提交规范（git commit）

**触发**：每次提交。

- **分支**：提交落在 `feat/*` / `fix/*` / `hotfix/*` 上；`main` 禁止直提，`dev` 只收文档 / 状态类小改与分支合并。开分支与合并见 SOP-11。
- 消息格式：`<type>(<scope>): <摘要>`，如 `feat(habit): 打卡三态`、`refactor(finance): 明细上提`、`docs: 更新需求文档`。
- type：`feat / fix / refactor / style / docs / chore / test / perf`。
- scope：`action / dashboard / review / wealth / shop / settings / shell / sync / engine / docs`（以实际改动页面或层为准）。
- **小步提交**：一次提交只做一件事；可独立回滚。
- 提交前 `git diff` 自审：无调试代码、无意外删除、无未说明改动。
- **消息语法**：祈使句、一般现在时、不加 `我 / 我们` 主语、句尾无句号；`update` / `wip` / `修改代码` 这类等于没写。
- **分层提交**：接口、模块、构建、测试可以分成几条提交，每条自洽可回滚；别为了「一任务一提交」把 review 不了的巨型改动硬塞成一条。
- **暂存只点名文件**：`git add <file>`，不写 `git add .` / `git add -A`。
- **提交前跑闸门**：`pwsh -File tools/git-guard.ps1 -Message "<消息>"`，`error=0` 才 commit（分支、暂存黑名单、消息格式一次过）。
- 知识库不在这里改：结构变化攒到**任务分支合回 `dev` 前**统一跑 `git-diff-knowledge-update`（见 SOP-7）。

---

## SOP-7 合并前更新知识库（git-diff-knowledge-update）

**触发**（2026-12-26 起固定在「合并时」，不在开发途中零散改）：
- 任务分支**合回 `dev` 之前**，最终 diff 里含结构变化（新增/改名/删除函数、模块、API、路由、存储键、规则块）；
- `dev` → `main` **发版前**（范围按 `main...dev` 算）；
- 或用户说「根据 git diff 更新 knowledge」。
- **跳过**：纯样式 / 文案 / 文档 / 状态改动，或只影响分支内部过程不改任何事实——在合并说明里写一句「知识库：无影响」即可。纯 docs/status 直落 `dev` 的小改免做。

> **注意**：仓库归属**已定**（2026-12-03）——唯一工作仓库是上一级 `Tools/.git`（远端 `Coooos/Life-System`），应用在 `life-system/` 子目录，提交路径要带 `life-system/` 前缀。`life-system/.git` 已移到仓库外 `Tools/_private/life-system.git.bak`，不要再启用。分支与发版见 SOP-11。

1. **时机与范围**：在任务分支上先跑全量测试，然后在**同一分支**上跑知识库体检；范围 `dev...HEAD`（发版在 `dev` 上跑 `main...dev`）。不要在合并进 `dev` 之后再补，也不要在开发途中边写边改。
2. **生成变更摘要**：
   - 手动：`node .agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --range=dev...HEAD`
   - 或直接调用该 skill，按 SKILL.md 指引执行。
   - 输出开头会被一串 `LF will be replaced by CRLF` 警告刷屏，**往下拉看正文**。
3. **审查建议**：核对输出的「受影响章节」，确认无遗漏（尤其 §1.3 API、§1.4 目录、§2 模块函数清单、§3 数据模型与生命周期、§4 wealth 规则块、§5 server、§6.1 UI）；脚本报「无结构变化」则跳到第 6 步。
4. **应用更新**：`--apply` 自动追加一行摘要式变更日志；**主体章节的实质改动必须由 agent 手动更新**——脚本只会列变更文件，不会替你改写内容。改到哪一册，顺手把该册第一段的 `> 最后核对：YYYY-MM-DD` 改成今天；并回头检查有没有把「曾经正确、现在已错」的描述留着（例如数据模型从 localStorage 迁到 SQLite 后，旧的口径描述就是错误信息，必须改掉而不只是追加）。
5. **提交文档**：知识册改动作为 `docs(...)` 提交到**任务分支**（合并前），并跑 `pwsh -NoProfile -File tools/agent-lint.ps1`，要 `error=0 warn=0`。
6. **再合并**：按 SOP-11 用 `--no-ff` 合回 `dev`；合并消息写明「知识库已同步」或「知识库：无影响」。

**验收**：知识册与最新代码一致；每册有最新「最后核对」；无过时/错误描述残留；变更日志只留一行摘要（单条 ≤600 字符）；`agent-lint` 无告警。

---

## SOP-10 会话进出（每次必走）

**为什么单独立这一节**：`AGENTS.md` 只说"先读什么"，没说"怎么收尾"。会话之间丢线索，几乎都是收尾没写、或者开场没复述。

### 进场（4 步，2 分钟内）

1. 读 `.agent/statues/current.md` 的在途任务与记录链接；历史查 `.agent/statues/index.md`，再打开对应日期记录 → 按记录里的 `Track` 确定归属 track。
2. 读对应 `statues` 日期记录：状态 / 目标与验收范围 / 阻塞与未验证项 / 下一步 / 详情与坑。
3. 一句话复述给用户：「track=X，任务=Y，上次做到 Z，下一步 W」。**用户没反驳才动手。**
4. 按需加载事实：先看 `00-索引.md` 找册，再读对应章节（不整读）→ `.agent/experience/experience.md` 按主题 → 本文件对应 SOP。

### 执行（三条硬规矩）

1. **一次只改一处可验证的东西**，改完立刻验；同时改五处等于抽卡。
2. **只修根因**。禁止吞异常、加延迟、强制类型转换、加提前返回让现象消失。
3. 验证必须给命令 + 输出摘要。改完跑 `node tests/run-all.js`，全绿才算完成；碰了 `db/schema.js` 或 `server.js` 还要重启 8848 再手点一遍。

### 收工（4 步，不许省）

1. 更新自己的 `statues/YYYY-MM-DD-topic.md`：状态、更新、目标与验收范围、阻塞与未验证项、下一步；试过不行的写进正文，验证命令与结果一并记下。
2. 合并方更新 `.agent/statues/current.md` 与 `.agent/statues/index.md`：done 的从 current 移除，在 index 追加一行结论（append-only）；任务分支只写自己的日期记录。
3. 结构变了 → **先不写知识册**，只在任务记录记一句「合并前按 SOP-7 更新」；流程变了 → 直接改本文件。收工前跑 `pwsh -File tools/agent-lint.ps1` 与 `pwsh -File tools/doctor.ps1`。
4. 提交前 `git diff` 自审，按 SOP-6 写消息。

### 四种变体

| 场景 | 区别 |
|---|---|
| 只问不改 | 只走到进场第 3 步，不动文件 |
| 改代码 | 全流程；收工必须更新 `statues` 任务记录 |
| 只改文档 | 跳过重启 8848，但仍要跑 `run-all`（文档也会断链接、断路径） |
| 排障 | 先把"已排除的方向"写下来再动手，禁止边猜边改 |

### 失败长什么样（自查）

- 这次的"下一步"和上次写的不一致 → 状态没写清。
- 同一个坑踩两次 → `experience` 没记，或记了没人读。
- 用户说"你又搞错了" → 进场第 3 步被跳过了。

---

## SOP-11 分支与发版（简版 Git Flow）

**触发**：开新功能、修 bug、准备发版、稳定版紧急修复。

完整命令、PR 流程与冲突处理见 `.agent/skills/git-flow/SKILL.md`，这里只列判定。

1. **选分支**：功能 `feat/*`、普通修复 `fix/*` 从 `dev` 出；只有稳定版紧急问题才开 `hotfix/*`，从 `main` 出。
2. **出分支前**先 `git switch dev && git pull --ff-only`；分支名全小写、短横线、英文，一个任务一条。
3. **分支上**按 SOP-6 小步提交；合并前 `node tests/run-all.js` 全绿 + 按 SOP-7 做完知识库体检（改册、提交 docs、`agent-lint` 全过）。
4. **回合并**：feat / fix / refactor 这类任务分支 → `dev`；hotfix → `main` 打 patch tag 后**必须回灌 `dev`**。合并用 `git merge --no-ff`（hooks 安装后默认 `merge.ff=false`），合完删分支。
5. **发版**：不设 `release/*`，`dev` → `main` 一次 PR（测试全绿 + 版本号 bump），在 `main` 打 `vX.Y.Z` annotated tag，再把 `main` 回灌 `dev`。
6. **禁区**：`main` 上直接提交；对 `main` / `dev` force push；合并后留任务分支。

**验收**：`git branch -a` 无遗留任务分支；`git log --graph` 看得出合并边界；`main` 的每个 tag 都能在 `dev` 找到对应提交（已回灌）。

---

## 附：文档体系速查

| 文档 | 内容 | 谁维护 |
|---|---|---|
| `AGENTS.md` | agent 入口规则（先读什么、以什么为准、Knowledge / Experience / Memory 边界、Git 分支硬规则） | 规则变化时 |
| `.agent/README.md` | `.agent` 架构总览：四块资料的分工、读写顺序与边界 | 架构变化时 |
| `README.md` | 使用说明、功能表、快速开始 | 每次功能/文档变化 |
| `REQUIREMENTS.md` | 需求与规则（要什么） | 功能变化时 |
| `docs/ARCHITECTURE.md` | 分层与数据流（怎么做） | 结构变化时 |
| `.agent/knowledge/00-索引.md` + 各册 | 按页面：一页一册（行动中心/数据分析/复盘/理财/奖励/设置/健康）+ 地基分册 | **合并前**（SOP-7；skill 列 diff + agent 手动改写） |
| `.agent/experience/experience.md` | 失败经验与防再犯 | 用户明确要求时写（见 `AGENTS.md` §4） |
| `.agent/skills/skills.md` | 本文件（SOP 流程） | 流程变化时 |
| `.agent/skills/git-flow/SKILL.md` | 简版 Git Flow：分支、合并、发版、hotfix | Git 流程变化时 |
| `.agent/skills/grill/SKILL.md` | 需求说不清时先追问（一轮 2–3 问、带推荐答案；结论落 `REQUIREMENTS.md`） | 流程变化时 |
| `.agent/skills/tdd/SKILL.md` | 测试先行：先定接缝，先写失败断言再写最少实现 | 流程变化时 |
| `.agent/skills/diagnosing-bugs/SKILL.md` | 硬 bug：造会变红的回路 → 最小化 → 假设 → 埋点 → 回归 | 流程变化时 |
| `.agent/skills/` | 可执行 skill（`git-flow`、`git-diff-knowledge-update`、`grill`、`tdd`、`diagnosing-bugs`） | 需要时 |
| `.agent/statues/` | 任务状态与恢复入口（`current.md` / `index.md` / 日期记录） | 每次任务进出 |

### 附：踩坑后要同步的四个地方
1. `tests/` 里补断言（能固化的坑必须固化）；
2. 当前 `.agent/statues/` 任务记录记一条（根因 + 防再犯）；用户明确要求时再写 `.agent/experience/experience.md`；
3. 若改变了架构事实 → `.agent/knowledge/` 对应那一册；
4. 若改变了流程/路径 → `.agent/skills/skills.md`；
5. 若状态归属或分域变了 → `.agent/statues/README.md` 的 track 表。
