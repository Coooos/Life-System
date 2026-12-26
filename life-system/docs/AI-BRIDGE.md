# AI 桥接：周评闭环与 MCP 桥接

> 适用对象：想用豆包 Agent（或任意没有模型 API key 的交互式 AI）做周度复盘对话、并把结果写回生活系统的人；也适用于想让 Claude Desktop / Cursor 等 MCP 客户端直接读写生活系统的人。
> 相关文件：`tools/daily-brief.js`、`tools/weekly-brief.js`、`tools/agent-brief.js`、`tools/ai-providers.js`、`tools/prompts/weekly-brief.md`、`mcp/`。

## 1. 这层桥是什么

项目里有三条 AI 相关通道：

| 通道 | 谁在用 | 做什么 | 特点 |
|---|---|---|---|
| `tools/weekly-brief.js` | 命令行 / 定时脚本 | 读库 → 拼事实包 → 套提示词 → 调模型 API → 回写 `aiReviews` + Obsidian | 自动/半自动；需要模型（dry-run / Ollama / OpenAI 兼容），`--no-llm` 时只出包 |
| `tools/agent-brief.js` | 豆包 Agent 等交互式 AI | 出数据包 → Agent 写评语并和用户对话 → `submit` 回写 | 不调模型；默认 `provider=doubao-agent`、`model=agent` |
| `mcp/`（stdio MCP Server） | Claude Desktop / Cursor / Codex 等能拉起本地进程的客户端 | 1 个只读 `life_query` + 10 个写工具，走本机 HTTP API | 不直接碰数据库文件；没有「周评回写」工具 |

> 另有 `tools/daily-brief.js`：每日早报 / 晚报 / 周报的确定性文本（不调模型），见 §2.3 与 §3.3。

豆包 Agent 的桥接路线是 **Skill（怎么做）+ CLI 脚本（代跑）+ 文件/数据库（落盘）**：

```
豆包 Agent（对话 / 定时提醒）
   │ 读取 Skill 说明，用 PowerShell 在本机跑命令
   ▼
node tools/weekly-brief.js --no-llm --week 2026-W51
   │ 产出 tools/out/2026-W51.packet.json + 2026-W51.prompt.md（事实包 + 5 段模板）
   ▼
豆包 Agent 按模板写评语 → 给用户看 → 追问 2–3 个问题 → 收束成「对话纪要 + 下周承诺」
   ▼
node tools/agent-brief.js submit --week 2026-W51 --file <评语> --dialogue <纪要>
   ├─ aiReviews（SQLite 表 ai_reviews，id = 区间|doubao-agent|agent）
   └─ Obsidian 访谈记录里的 <!-- ai-review:start … --> 块（改已有文件前自动备份）
```

**服务依赖要分清**：

- `weekly-brief.js` / `agent-brief.js` 直接用 Node 内置 `node:sqlite` 打开 `db/life-system.db`，**出数据包和 submit 回写都不需要先起 8848 服务**。
- `mcp/` 与网页操作走本机 HTTP API（默认 `http://127.0.0.1:8848`），需要先 `node server.js`；端口由 `PORT` 环境变量决定（默认 8848），服务不会自动换端口，用 `LIFE_SYSTEM_BASE_URL` 对齐实际地址。
- 两个 CLI 脚本读全库拼事实，但**只写 `aiReviews` 这一个集合**；MCP 与网页的写操作走 HTTP API，规则与积分复用 `js/domain/` 同一套纯函数。

## 2. 两条链路

### 2.1 weekly-brief：自动 / 半自动

一条命令闭环：读库 → `buildPacket` 拼结构化数据包（`schema: "weekly-brief/1"`）→ 套 `tools/prompts/weekly-brief.md` → 调 provider 生成评语 → 回写数据库与 Obsidian。

- 不带参数默认当前 ISO 周；`--week 2026-W51` 指定周；`--since/--until` 给任意区间（必须成对）。
- `--no-llm`：只产出 `<区间>.packet.json` 与 `<区间>.prompt.md`，不调模型、不回写。
- 数据包字段固定：`range`（区间与周键）、`facts`（周复盘、习惯打卡、任务、目标、财务、趣事、积分、上一等长区间对比）、`missing`（缺数据清单）。缺数据写 `null` 并列进 `missing`，不用 0 或空字符串冒充。
- 模板固定 5 段：本周表现评价 / 与上周对比 / 最该改的一件事 / 下周 3 条动作 / 一个反问；全文 ≤600 字；占位符 `RANGE` / `FACTS` / `MISSING`，模板顶部说明块渲染时剥掉。

### 2.2 agent-brief：交互式（豆包主流程）

`packet` 出包（等价 `weekly-brief.js --no-llm`）→ Agent 按模板写评语、和用户对话 → `submit` 回写。它与 weekly-brief 共用同一套数据包、记录 id、提示词版本与 Obsidian 标记块，不新增表、不改 schema。

周度复盘对话 SOP（触发说法：「做本周复盘」「周报」「这周怎么样」「和我聊聊这周」）：

1. **出数据包**（默认本周；周日/周一复盘上一周带 `--week`）：

   ```powershell
   node tools/weekly-brief.js --no-llm --week 2026-W51
   # 或等价：node tools/agent-brief.js packet --week 2026-W51
   ```

   读 `tools/out/2026-W51.packet.json`（事实）与 `2026-W51.prompt.md`（模板 + 约束）。
2. **写评语**：严格按 `prompt.md` 的 5 段，≤600 字，只引事实、缺数据写「缺」。
3. **对话**：把评语给用户 → 追问不超过 3 个问题（模板里的反问、评分最低维度「发生了什么」、下周实际约束），回答后收束出「下周 3 条动作 + 1 条承诺」。
4. **存文件**：评语存 `tools/out/2026-W51.review.md`，对话纪要存 `tools/out/2026-W51.dialogue.md`。
5. **回写**：

   ```powershell
   node tools/agent-brief.js submit --week 2026-W51 `
     --file tools/out/2026-W51.review.md `
     --dialogue tools/out/2026-W51.dialogue.md
   ```

   看到「aiReviews 已写入」与「回写 md」两行才算完成；回写后库内 `review` = 评语 + `### 与 AI 的对话纪要` 合并文本，Obsidian 块同步更新。
6. **落地（可选）**：下周动作由用户在网页里挑着建任务；有 MCP 客户端时可让 AI 直接 `life_create_task`。

### 2.3 daily-brief：每日早报 / 晚报 / 周报（确定性，不调模型）

`tools/daily-brief.js` 把「早上排今天 → 白天打卡 → 晚上收尾 → 周末回顾」压成几段确定性文本，**不调模型**：同样的库、同样的日期永远出同一段话，方便定时任务原样转发，也方便存档回查。

| 子命令 | 何时用 | 内容 | 字数 |
|---|---|---|---|
| `morning [--rollover]` | 每天早上（豆包定时任务 8:45） | 日期 + 星期 / 逾期没做完（`--rollover` 时先顺延）/ 今日任务（带提醒时间与高·中优先级）/ 今日习惯（已打卡标 ✅）/ 3 天内倒数日 / 本月已花与预算 | ≤200 |
| `evening` | 每天晚上（22:30） | 今日完成（单次 + 周期）/ 习惯打卡 x/y（没打卡点名）/ 今天记的账·体重·训练 / 今天没做完 / 明天任务 / 明天习惯 / 倒数日 / 收尾一句 | ≤250 |
| `week [--week YYYY-Www \| --last]` | 每周日晚（自动周复盘） | 本周完成 / 习惯打卡率 / 收支与最大分类 / 训练 / 周期任务错过 / 没做完的任务 | ≤400 |
| `list` / `show --date` | 随时回查 | 看有哪些存档；看某天早报 + 晚报 | — |

- **逾期顺延（`--rollover`，只给 morning）**：只动「单次、status=todo/doing、dueDate < 当天」的任务，把 `dueDate` 改成当天（走 `LifeDb.replace("tasks", …)`）；不碰周期任务的排程锚点（它的 `dueDate` 是锚点），不碰归档 / 已完成。顺延幂等（第二次没有可顺延的）。
- **存档**：默认 `<db 同目录>/briefs/`（即 `db/briefs/`，已 gitignore）：`YYYY-MM-DD.json` 存当天 `morning` / `evening` 的 `text` + `facts`，`week-YYYY-Www.json` 存周报。同一文件重跑会合并覆盖对应时段，不丢另一段。
- **输出**：默认 stdout 只有消息正文（定时任务直接原样发）；`--json` 才输出 `{ text, facts, … }`；`--no-save` 只预演（不写存档、不顺延）。
- **数据来源**：直连 SQLite（`LifeDb.all()`），**不依赖 8848 服务**；口径复用 `Engine.financeStats / dueHabitsOn`、`Tasks.todayTasks / taskCompletionSummary / recurState`、`Anniversary.upcoming`。
- 文本拼装 `compose()` 卡字数：超长时从条数最多的清单里逐条裁并补「等N项」，兜底才截断。核心是纯函数 `buildMorning / buildEvening / buildWeek`；`tests/daily-brief.test.js` 覆盖 80 条断言（含空库、超长裁剪、顺延幂等、CLI 端到端）。

## 3. 命令速查

### 3.1 weekly-brief.js

```powershell
node tools/weekly-brief.js [选项]
#   --week <YYYY-Www>             指定 ISO 周（默认当前周）
#   --since/--until <YYYY-MM-DD>  任意区间，必须成对
#   --db <文件>                   数据库文件（默认 db/life-system.db）
#   --provider <名称>             dry-run / ollama / openai（默认取配置，兜底 dry-run）
#   --model <名称>                覆盖配置里的模型名
#   --no-llm                      只出数据包 + 提示词，不调模型、不回写
#   --out <目录>                  产物目录（默认 tools/out）
#   --md-dir <目录>               Obsidian 访谈目录（覆盖配置 obsidian.interviewDir）
#   --no-md                       不写 md，只回写数据库
#   --help
```

### 3.2 agent-brief.js（packet / submit / list / show）

```powershell
# 出数据包 + 提示词（不调模型、不回写；等价 weekly-brief.js --no-llm）
node tools/agent-brief.js packet --week 2026-W51

# 回写评语（+ 可选对话纪要）；默认 provider=doubao-agent、model=agent
node tools/agent-brief.js submit --week 2026-W51 --file tools/out/2026-W51.review.md `
  --dialogue tools/out/2026-W51.dialogue.md

# 任意区间（不是整周时）
node tools/agent-brief.js submit --since 2026-12-01 --until 2026-12-14 --file review.md

# 只写库、不碰 Obsidian；或指定 md 目录 / 换一个模型存档并存
node tools/agent-brief.js submit --week 2026-W51 --file review.md --no-md
node tools/agent-brief.js submit --week 2026-W51 --file review.md --md-dir "D:\...\访谈记录"
node tools/agent-brief.js submit --week 2026-W51 --file review.md --model agent-v2

# 查看回写记录（默认最近 5 条，--limit 改条数）/ 某区间最近一条全文
node tools/agent-brief.js list
node tools/agent-brief.js list --limit 10
node tools/agent-brief.js show --week 2026-W51
node tools/agent-brief.js show --since 2026-12-01 --until 2026-12-14 --provider doubao-agent
```

- 记录 id = `区间|provider|模型`：同一组合重跑是**覆盖**；换 `--model` 并存，便于对比。
- `submit` 先校验评语/纪要文件（非空）与 md 目录，再写库；校验失败不会留下半截记录。

### 3.3 daily-brief.js（morning / evening / week / list / show）

```powershell
node tools/daily-brief.js morning --rollover        # 早报：先顺延逾期单次任务，再出今日安排
node tools/daily-brief.js evening                     # 晚报
node tools/daily-brief.js week                        # 本周周报（默认当前 ISO 周）
node tools/daily-brief.js week --last                 # 上周周报
node tools/daily-brief.js show --date 2026-12-26      # 回查某天早报 + 晚报
node tools/daily-brief.js list --limit 7              # 最近 7 天有哪些存档
node tools/daily-brief.js morning --no-save           # 预演（不写存档、不顺延）
# 公共开关：--db <文件>  --briefs-dir <目录>  --date <YYYY-MM-DD>  --json
```

## 4. 配置与模型 provider

配置文件 `tools/ai.config.json`（已在 `.gitignore`，从 `tools/ai.config.example.json` 复制；apiKey 不入库）。

- **优先级**：命令行参数 > 环境变量 > `tools/ai.config.json` > 兜底 `dry-run`。
- **三个 provider**：
  - `dry-run`（默认）：不发网络请求，返回占位评语，只验证「出包 → 套模板 → 回写」通路。
  - `ollama`：POST `{baseUrl}/api/chat`，默认 `http://127.0.0.1:11434`，必须指定模型（`--model` 或 `ollama.model` / `OLLAMA_MODEL`）。
  - `openai`：OpenAI 兼容接口 POST `{baseUrl}/chat/completions`（DeepSeek / 通义 / vLLM 等通用），必须配 `baseUrl`、`model`、`apiKey`（可用 `OPENAI_API_KEY` 环境变量）。
- 环境变量：`AI_PROVIDER`、`OLLAMA_BASE_URL`、`OLLAMA_MODEL`、`OPENAI_BASE_URL`、`OPENAI_MODEL`、`OPENAI_API_KEY`；请求超时默认 180000ms（配置里 `timeoutMs` 可改）。
- 配置不全当场报错；模型调用失败或返回空评语时**不回写**。
- `agent-brief.js submit` 不调用模型，`--provider` / `--model` 只决定记录 id 与存档标识。

## 5. MCP 工具清单（桌面 AI 客户端）

`mcp/` 是可选的本地 stdio MCP Server（主应用零 npm 依赖，只有 `mcp/` 要 `npm install`）。它只走本机 HTTP API（默认 `http://127.0.0.1:8848`，`LIFE_SYSTEM_BASE_URL` 可改；只接受回环 `http://` 地址），不直接碰数据库文件。完整接入与参数见 [`mcp/README.md`](../mcp/README.md)。

**读：`life_query`（1 个工具 + `type` 选读什么，共 12 个 type）**

| type | 读什么 |
|---|---|
| `overview` | 今日概览：待办、应打卡习惯、本月目标、收支/预算、最新体重、本周训练、积分余额 |
| `tasks` | 任务列表（默认 open = todo+doing，不含已结束重复；可 `status` / `list_id` / `q` / `limit`） |
| `task` | 单条任务（必填 `id`；周期任务附 recurrence 摘要） |
| `task_lists` | 未归档任务清单 |
| `habits` | 习惯列表 + 今日是否应做/已打卡（`include_archived`） |
| `habit_logs` | 某习惯某月打卡/漏打卡日期（必填 `habit_id`，可选 `month`） |
| `goals` | 某月目标（默认本月，可选 `month`） |
| `transactions` | 某月收支汇总 + 明细（`month` / `flow` / `limit`） |
| `body_metrics` | 最近身体数据（`limit`） |
| `workouts` | 最近训练 + 本周达标进度（`limit`） |
| `points` | 积分汇总 + 最近流水（`limit`） |
| `anniversaries` | 倒数日列表 |

与 `type` 不匹配的参数会被拒绝（`validation_error`）。

**写：每个动作一个工具（共 10 个）**

| 工具 | 作用 |
|---|---|
| `life_create_task` | 新建任务（`title` 必填；可带截止日/优先级/备注/清单/状态/周期排程/结束重复） |
| `life_update_task` | 改任务字段（`id` + `patch`；周期任务状态只允许 todo/archived，完成走 `life_complete_task`） |
| `life_complete_task` | 完成任务（幂等；周期任务写 taskLogs 记今天完成，不改 status） |
| `life_delete_task` | 删除任务（整表移除 → 数据库软删，危险操作） |
| `life_checkin_habit` | 习惯打卡（`habit_id` + 可选 `date`，不能未来；幂等，补打卡积分） |
| `life_uncheckin_habit` | 取消打卡（只删打卡记录，不回收已发积分） |
| `life_log_transaction` | 记一笔收入/支出（`type` + `amount`，可 `category` / `date` / `note`） |
| `life_delete_transaction` | 删除一笔记错的收支（软删，危险操作） |
| `life_log_body_metric` | 记体重/围度（`weight` 必填；同一天覆盖，补称重积分） |
| `life_log_workout` | 记一次训练（`minutes` 必填；补训练与周达标积分） |

- 写操作沿用整表保存语义：先 GET 整集合（记住服务端 `rev`）→ 只改目标一条 → POST 整表并带 `baseRev`。若期间别人改过，服务端返回 409，MCP 转成 `conflict` 且**本次写入不落库**；重新查询后重试即可（2026-12-21 起）。
- 积分与排程规则复用 `js/domain/`（`Engine` / `Tasks` / `Points` / `Health`），不在 MCP 另抄数字。
- MCP **没有** `ai_reviews` 周评回写工具：周评回写统一走 `weekly-brief.js` / `agent-brief.js`。

## 6. 回写规则与 Obsidian 约定

### 6.1 数据库 `aiReviews`（表 `ai_reviews`，SCHEMA_VERSION 18）

- 一条记录 = 一次「区间 × provider × 模型」，字段：`id`、`rangeKey`、`weekKey`、`since`、`until`、`provider`、`model`、`promptVersion`、`review`、`createdAt`。
- `id = 区间|provider|模型`：同 id 重跑**覆盖**（先读全量 → 换掉同 id → 整表 replace）；换 `--model` 并存。
- 审计来源：`weekly-brief.js` 写 `source=weekly-brief`，`agent-brief.js` 写 `source=agent-brief`。
- `promptVersion` = `weekly-brief@1-<模板 sha256 前 8 位>`，模板一改版本号就变，方便回看评语是哪版提示词产的。
- 评语副本同时落到 `tools/out/<区间>.<provider>.review.md`（agent-brief 的 provider 名会做文件名安全消毒）。

### 6.2 Obsidian 访谈记录

- **目录优先级**：`--md-dir` > `tools/ai.config.json` 的 `obsidian.interviewDir`；都没配且没加 `--no-md` 时跳过 md 并在输出里提示；`--no-md` 强制只写库。
- **找哪份文件**：在目录下找文件名形如 `YYYY-MM-DD-*.md`、正文含 `覆盖周：起 ~ 止`（`~` / `～` / `-` 分隔均可）的访谈记录，选与本次区间有交集、且覆盖周起点最新的一份。
- **找到已有文件**：只替换 `<!-- ai-review:start <记录 id> -->` 与 `<!-- ai-review:end -->` 之间的块（没有标记就追加到文末），手写正文原样保留；改前把原文件备份到同目录 `.备份/`（文件名加时间戳）。
- **没找到**：新建 `<区间起点>-AI周评.md`（含标题与「覆盖周」行），新文件不备份。
- **块内容**：`## AI 评语（起 ~ 止）` + 生成时间 / 模型 / 提示词版本 / 记录 id + 评语正文；agent-brief 回写时评语末尾附 `### 与 AI 的对话纪要`。

## 7. 注意事项与边界

- 脚本会读整个库拼数据包，但**只写 `aiReviews` 集合**与 `tools/out/`、配置好的 Obsidian 目录；不直接改其他集合（日常写操作走网页或 MCP）。
- `daily-brief.js` 是个例外：它**只写** `tasks` 集合（仅 `morning --rollover` 把逾期单次任务的 `dueDate` 改成当天）与 `db/briefs/` 存档，不碰 `aiReviews`、不调模型；存档文件含个人数据，已 gitignore，不入库。
- 事实只来自 `packet.json`；`missing` 里的项照实说「缺」，不许编数字。
- 不手工编辑 `db/life-system.db`，也不手写 `aiReviews` 记录或 `ai-review` 标记块；回写只走脚本。
- 涉及收入、体重、健康等敏感数字时，只讲与本周结论相关的最小必要信息。
- 豆包本机 Skill：`C:\Users\kuangjingmu\.agents\skills\life-system-bridge\SKILL.md`（触发词、路径与 SOP 已写好）；MCP 客户端配置见 `mcp/README.md`。
- 定时用法：可让豆包定时任务提醒「做本周复盘」，也可只定时跑 `node tools/weekly-brief.js --no-llm` 预先备好数据包。
- 可选演进方向（**目前均未实现**）：`life_query` 增加 `ai_reviews` 读类型；MCP `resources` / `prompts` 暴露周评模板；Streamable HTTP + 令牌让云端 Agent 直接连接。
