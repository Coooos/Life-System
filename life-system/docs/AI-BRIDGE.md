# AI 桥接：让豆包 Agent 与生活系统形成闭环

> 适用对象：想用豆包 Agent（或任意没有模型 API key 的交互式 AI）做周度复盘对话，并把结果写回生活系统的人。
> 相关文件：`tools/weekly-brief.js`、`tools/agent-brief.js`、`tools/prompts/weekly-brief.md`、`mcp/`。

## 1. 为什么需要这层桥

项目里已经有两条 AI 通道：

| 通道 | 谁在用 | 能做什么 | 缺什么 |
|---|---|---|---|
| `tools/weekly-brief.js` | 命令行 / 定时脚本 | 读库 → 拼事实 → 调模型 API → 回写 `aiReviews` + Obsidian | 需要模型 API key（Ollama / OpenAI 兼容） |
| `mcp/`（stdio MCP Server） | Claude Desktop / Cursor / Codex 等**能拉起本地进程**的 MCP 客户端 | 1 个只读 `life_query` + 10 个写工具，走本机 HTTP API | 豆包 Agent 在云端，够不到本机 stdio 进程；也没有“周评回写”工具 |

所以豆包 Agent 的桥接路线是 **Skill（怎么做）+ CLI 脚本（代跑）+ 文件/数据库（落盘）**：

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
   ├─ aiReviews（SQLite，id = 区间|doubao-agent|agent）
   └─ Obsidian 访谈记录里的 <!-- ai-review:start … --> 块（改前自动备份）
```

日常的「建任务 / 打卡 / 记一笔 / 记体重」这类写操作，豆包侧当前仍走网页或聊天里确认后手动录入；
桌面 MCP 客户端则直接走 `mcp/`。两条通道共用同一个本机 HTTP API 与同一套 `js/domain/` 规则。

## 2. 周度复盘对话 SOP（豆包 Agent 主流程）

**触发说法**：「做本周复盘」「周报」「这周怎么样」「和我聊聊这周」。

1. **确认服务**：`GET http://127.0.0.1:8848/api/health`。没起服务也能出数据包（脚本直读 SQLite），但写操作要先把服务起着。
2. **出数据包**（默认本周；周日/周一复盘上一周就带 `--week`）：
   ```powershell
   node tools/weekly-brief.js --no-llm --week 2026-W51
   ```
   读 `tools/out/2026-W51.packet.json`（事实）与 `.prompt.md`（模板 + 约束）。
3. **写评语**：严格按 `prompt.md` 的 5 段（表现评价 / 与上周对比 / 最该改的一件事 / 下周 3 条动作 / 一个反问），≤600 字，只引事实、缺数据写「缺」。
4. **对话**（这步才是「和 AI 交流」的价值）：把评语给用户 → 追问不超过 3 个问题：
   - 模板里的反问（针对判断习惯）；
   - 评分最低那一维「发生了什么」；
   - 下周的实际约束（考试/出差/身体），据此把动作改到可执行。
   用户回答后，收束出「下周 3 条动作 + 1 条承诺」。
5. **回写**：评语存 `tools/out/2026-W51.review.md`，对话纪要存 `tools/out/2026-W51.dialogue.md`，然后：
   ```powershell
   node tools/agent-brief.js submit --week 2026-W51 --file tools/out/2026-W51.review.md --dialogue tools/out/2026-W51.dialogue.md
   ```
   回写后 `aiReviews` 里是 `评语 + ### 与 AI 的对话纪要` 的合并文本，Obsidian 访谈记录同步更新。
6. **落地（可选）**：「下周 3 条动作」由用户在网页里挑着建任务；有 MCP 客户端时可让 AI 直接 `life_create_task`。

## 3. 命令速查

```powershell
# 出数据包 + 提示词（不调模型、不回写）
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

# 查看回写记录 / 某区间最近一条
node tools/agent-brief.js list
node tools/agent-brief.js show --week 2026-W51
```

- 记录 id = `区间|provider|模型`：同一组合重跑是**覆盖**；换 `--model` 并存，便于对比。
- Obsidian 目录：`--md-dir` > `tools/ai.config.json` 的 `obsidian.interviewDir`；都没配时自动跳过 md 并在输出里提示。
- `submit` 先校验评语/纪要文件与 md 目录，再写库——校验失败不会留下半截记录。

## 4. 接入位置

- **豆包 Agent（本机）**：本地 Skill `C:\Users\kuangjingmu\.agents\skills\life-system-bridge\SKILL.md` 已写好触发词、路径与 SOP；下次直接说「做本周复盘」即可。
- **Claude Desktop / Cursor / Codex（MCP）**：把 `mcp/README.md` 里的 `mcpServers` 配置贴进客户端配置。MCP 写操作自 2026-12-21 起带 `baseRev` 并发保护，遇到 `conflict` 重新查询后重试。
- **定时**：可让豆包定时任务在周日 20:00 提醒「做本周复盘」；也可以只定时跑 `node tools/weekly-brief.js --no-llm` 把数据包先备好。

## 5. 边界与下一步

- 桥接脚本只读写 `aiReviews`、`tools/out/` 与配置好的 Obsidian 目录；**不直接改数据库文件里的其他集合**（日常写操作走 HTTP API / MCP）。
- 事实只来自 `packet.json`；`missing` 里的项要照实说「缺」，不许编数字。
- 下一步候选：`life_query` 增加 `ai_reviews` 读类型；MCP `resources`/`prompts` 暴露周评模板；Streamable HTTP + 令牌，让云端 Agent 也能直接连。