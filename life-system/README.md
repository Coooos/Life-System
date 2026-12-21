# Life System · 生活系统

一个**纯本地、零依赖、双击即用**的个人生活管理系统：习惯打卡、目标、周/月复盘、收支账本、积分奖励、理财仪表盘、体重与训练记录，数据全部留在你自己的电脑上，不上云、不注册、不联网。

不是又一个「效率 App」，而是把「我今天做了什么」变成「我这个月在往哪走」的一台私人记录仪。

![行动中心](docs/images/01-action-center.png)

## 为什么做它

市面上的打卡 / 记账 App 大多有两个问题：数据在别人的服务器上，以及功能太多、入口太散。这个项目反过来做：

- **数据是你的**：主数据落在本机 SQLite 文件，换机器就拷文件；不用注册，不发一封邮件。
- **零依赖**：不需要 `npm install`，Vue 3 用仓库里的单文件构建；`node server.js` 就能跑。
- **一张闭环**：打卡 → 评分 → 积分 → 兑换奖励，每个月自动结算、自动补算历史。
- **愿意让人看懂**：仓库里带着架构图、业务地图和一套可运行的测试，用来练手也合适。

## 快速开始

需要 Node.js 22+（用到内置的 `node:sqlite`，不装任何第三方包）。

```bash
# Windows 一键（会先刷新理财行情，再起服务并打开浏览器）
启动生活系统.bat

# 任意平台手动
node server.js
# 打开 http://127.0.0.1:8848/
```

也可以直接双击 `index.html` 用 `file://` 打开 —— 这时会自动降级到浏览器 `localStorage`，功能基本可用，但**数据和服务模式不是同一份**。想长期使用请走上面两种方式。

首次打开理财页会载入一份**虚构的示例持仓**（`js/data/wealth-seed.js`），目的是让你先看到界面长什么样。换成自己的数据：理财页 → 设置 → 手动填持仓，或先清空再逐笔添加。

## 功能一览

| 模块 | 能做什么 |
|---|---|
| ⚡ 行动中心 | 今日任务与习惯打卡、本月目标、年度目标、生活趣事、倒数日；完成项自动沉底，只留「下一步做什么」 |
| 📊 数据分析 | 月评分（周/目标/习惯加权）、每日打卡柱、星期节律、近 6 月积分趋势、五维能力雷达（本周 vs 近 4 周均值）、年度热力图 |
| 📋 复盘 | 本周 5 星复盘、本月总结、一键生成月度复盘 Markdown（给 AI 评判）、收支与理财复盘 |
| 💰 财务 | 月度总账 + 大笔收支明细、分类占比、预算、一键写回 Obsidian《月度收支.md》（不覆盖你手写的内容） |
| 📈 理财 | 内联仪表盘：定投档位、估值判断、仓位红线、六维绿灯、评分台账（数据独立，走 `wd_*` 命名空间） |
| ❤️ 健康 | 体重与 BMI、三围（胸 / 腰 / 臀）、训练周目标（一句话补记，不逐组录动作）、体检指标复检提醒、伤病复发历史、每月没更新就提醒；称重 / 训练 / 周达标 / 体检 / 按时复检各发独立积分 |
| 🎁 奖励 | 积分商城：完成即加分、全勤/里程碑/评分达标奖励，奖励可自由增删（上限 15），兑换写流水 |

### 数据分析

![数据分析](docs/images/02-dashboard.png)

### 复盘与财务

![复盘](docs/images/03-review.png)

### 积分商城

![积分商城](docs/images/04-shop.png)

## 几个设计取舍

- **只奖不罚**：积分不扣分，锚定「1 分 ≈ ¥1」，商品按真实价格上架。全勤 + 评分 ≥9 + 完成目标/复盘/总结的满分月，刚好够一次 500 分的心愿大奖。
- **习惯两态（对齐滴答清单）**：进行中（占名额、今日打卡、计评分）、已归档（不占名额；**打卡记录与历史统计完整保留**，按存在期参与，热力图与月评分不因归档变空，随时可恢复）。彻底删除才会清空记录。
- **幂等加分**：所有加分按「来源 + 唯一引用」去重，重复加载、取消重打都不会重复发；新版本首次进入会自动补算一次历史积分。
- **不做的事**：不做云同步、不做多用户、不做移动端适配、不内置任何第三方统计。个人系统就该是私人的。

## 技术栈与结构

Node 22（原生 `http` + `node:sqlite`）+ Vue 3（单文件构建）+ 无构建步骤。改代码刷新页面即生效。

```
life-system/
├── index.html          主壳（单页，侧边栏切换模块）
├── js/
│   ├── core/           规则常量、模块注册、日志（rules-config.js 是唯一的数字来源）
│   ├── domain/         纯函数业务层：engine / dashboard / points / report / tasks / health-engine / wealth-engine
│   ├── data/           存储层：store（SQLite ↔ localStorage 双写与降级）、行情与种子数据
│   └── ui/             app.js + 按页拆分的 mixin + templates/（模板按页一个文件）
├── css/                tokens.css + 01-base…07-skin（主壳按分节保序拆分）+ 08-ac-deck…14-settings-ops（行动中心/复盘/健康/数据/奖励/设置排版层）+ wealth.css（理财面板）
├── db/                 schema.js（表结构与列升级）+ index.js（生命周期、软删、审计）
├── server.js           静态服务 + 数据库 API + Obsidian 同步
├── server-sync.js      Obsidian 写入纯函数（可单测）
├── mcp/                可选：本地 MCP Server（让 Claude / Cursor 等 AI 客户端读写生活系统）
├── tools/              备份 / 恢复 / 诊断 / 行情抓取
├── tests/              31 个套件，node tests/run-all.js 一键跑
└── docs/               根目录是现行权威（ARCHITECTURE / REQUIREMENTS / 项目逻辑链表），其余按 design / research / archive / study 分层
```

更多：`docs/README.md`（文档分层索引）、`docs/study/00-项目地图.md`（从这里进入文档）、`docs/diagrams/`（7 张交互式架构/时序/ER 图）、`docs/REQUIREMENTS.md`（功能规则表）。

### 数据存在哪

- 服务模式：`db/life-system.db`（SQLite）。一个对象一张表，外键表达关系；写入即 upsert，删除是软删并级联，可恢复。
- `file://` 模式：浏览器 `localStorage`（`ls_*` / `wd_*`）。
- 备份：设置 → 导出本地备份（JSON）；数据库备份可轮换保留最近 5 份。

## 开发与测试

```bash
node tests/run-all.js        # 全部套件（引擎、存储、SQLite 生命周期、HTTP、模板、拆分完整性）
node tests/dashboard.test.js # 单个套件
```

浏览器端另有 `tests/test.html`（主壳）与 `tests/wealth-browser.html`（理财规则/引擎）。

改代码前的约定见 [AGENTS.md](AGENTS.md)：先读 `.Agent/status/README.md` 确认当前进度，改规则只改 `rules-config.js`，改表结构三处齐改并升 `SCHEMA_VERSION`。

### AI 周评（命令行，可换模型）

`tools/weekly-brief.js` 把「读库 → 拼事实 → 套模板 → 调模型 → 回写」串成一条命令，模型可换，不绑定任何一家。

```bash
node tools/weekly-brief.js --help                          # 看全部参数
node tools/weekly-brief.js --no-llm                        # 只出数据包与提示词，不调模型
node tools/weekly-brief.js --week 2026-W51                 # 指定 ISO 周
node tools/weekly-brief.js --since 2026-12-01 --until 2026-12-14  # 指定任意区间
node tools/weekly-brief.js --provider ollama --model qwen2.5:7b   # 换本地模型
```

- **先 dry-run**：默认 provider 是 `dry-run`，只校验配置、不真调；确认无误再切 `ollama` / `openai`（任何 OpenAI 兼容接口）。
- **配置**：`tools/ai.config.example.json` 复制为 `tools/ai.config.json`（已在 `.gitignore`，可放 apiKey）；也可用 `AI_PROVIDER`、`OLLAMA_BASE_URL`、`OPENAI_BASE_URL`、`OPENAI_API_KEY` 等环境变量覆盖。
- **回写两处**：数据库 `ai_reviews` 集合（一次区间 × provider × 模型一条，重跑覆盖、换模型并存）+ Obsidian 访谈记录里追加 `ai-review` 块（没有对应访谈就新建 `-AI周评.md`，改前自动备份）。

### AI 周评（豆包 Agent 交互式回写）

没有模型 API key、或想先和 AI 聊几轮再落盘时，用 `tools/agent-brief.js` 把「数据包 → Agent 写评语 → 对话 → 回写」接起来。它与 `weekly-brief.js` 共用同一套数据包、记录 id 与 Obsidian 标记块，不新增表、不改 schema：

```bash
node tools/agent-brief.js packet --week 2026-W51        # 1. 出数据包 + 提示词（不调模型、不回写）
# 2. 让 AI 按 tools/out/<区间>.prompt.md 写评语；聊完把纪要另存一个 md
node tools/agent-brief.js submit --week 2026-W51 --file tools/out/2026-W51.review.md --dialogue tools/out/2026-W51.dialogue.md
node tools/agent-brief.js list                          # 看已回写的评语
node tools/agent-brief.js show --week 2026-W51          # 看某区间最近一条评语
```

默认记录 id 为 `区间|doubao-agent|agent`（`--provider` / `--model` 可改），`--no-md` 可只写库不碰 Obsidian。完整流程（含对话节奏与回写后的任务落地）见 [`docs/AI-BRIDGE.md`](docs/AI-BRIDGE.md)。

### MCP Server（让 AI 客户端直接读写生活系统）

`mcp/` 是一个本地 stdio MCP Server（可选组件，主应用仍然零 npm 依赖）：Claude Desktop / Cursor 等客户端拉起它之后，可以查今日概览、任务、习惯、目标、收支、健康数据，也能建任务、打卡、记账、记体重/训练。它只通过本机 HTTP API（`http://127.0.0.1:8848`）读写，不直接碰数据库文件；规则与积分复用 `js/domain/` 的同一套纯函数。

```powershell
cd mcp
npm install          # 只有这里要装依赖（@modelcontextprotocol/sdk + zod）
```

客户端 `mcpServers` 配置加一段（路径按你的机器改）：

```json
{
  "mcpServers": {
    "life-system": {
      "command": "node",
      "args": ["D:/桌面/个人体系笔记/1-Life&Wealth/Tools/life-system/mcp/src/index.js"],
      "env": { "LIFE_SYSTEM_BASE_URL": "http://127.0.0.1:8848" }
    }
  }
}
```

前置：先启动生活系统服务（`node server.js`）。工具清单、参数、行为注意与测试见 [`mcp/README.md`](mcp/README.md)。

## 隐私

- **不联网**：除理财行情抓取（`tools/fetch_wealth_market.py`，可关闭并手填）外，没有任何出站请求。
- **不上传**：写本机文件的只有「财务 → 同步到 Obsidian」和数据库本身。
- **仓库内无真实数据**：示例持仓、示例打卡、示例账目全部是虚构的；`db/`、`_private/`、行情缓存都在 `.gitignore` 里。
- 如果部署到公网，请先读 `docs/study/软件工程实战课.md` 第 8 章的安全清单 —— 这个项目默认按「只在本机跑」设计。

## 路线图

- [ ] 数据导入导出格式稳定化（v1 → v2 迁移器）
- [x] 周报/月报的 AI 评判闭环做成可插拔（不绑定具体模型）
- [ ] 移动端只读视图
- [ ] 更多规则模板（不同作息/预算体系）

## 参与

Issue 和 PR 都欢迎，尤其是「另一个人的用法」。**开发分支是 `dev`，请把 PR 提到 `dev`；`main` 只放稳定版本**（分支模型见 CONTRIBUTING）。提交前请跑一遍 `node tests/run-all.js`。

## License

[MIT](LICENSE)
