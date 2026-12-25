# Life System MCP Server

让 Claude Desktop / Cursor / Codex 等支持 MCP 的 AI 客户端，直接查询和操作你的生活系统：任务、习惯打卡、目标、收支、健康。

本目录是**可选组件**：主应用（仓库根目录）仍然零 npm 依赖；只有这里 `npm install` 装 MCP SDK 和 zod。

## 它怎么工作

- 本机 **stdio** MCP Server，由 AI 客户端作为子进程拉起。
- 读写走生活系统自己的本机 HTTP API（`server.js`，默认 `http://127.0.0.1:8848`），**不直接碰数据库文件**。
- 只接受本机回环地址（`127.0.0.1` / `localhost` / `[::1]`）——生活系统服务本来就没有鉴权、只绑本机，所以不要把它指向别的机器。
- 读写规则与积分复用主应用 `js/domain/` 的纯函数（`Engine` / `Tasks` / `Points` / `Health`），不在 MCP 里另抄一份数字。

## 前置

1. Node.js 22.9+（主应用同款）。
2. 先启动生活系统服务：在 `life-system/` 目录 `node server.js`（或双击 `启动生活系统.bat`）。
   默认端口 8848（`PORT` 环境变量可改）；`server.js` 不会自动换端口，端口被占用会报错退出，这时先释放端口或改 `PORT`，再用 `LIFE_SYSTEM_BASE_URL` 对上实际地址。

## 安装

```powershell
cd life-system/mcp
npm install
```

需要改端口的话，复制 `.env.example` 为 `.env` 再改（`npm start` 会读它；MCP 客户端拉起时一般直接用下面的 `env`）。

## 接入 AI 客户端

在客户端的 `mcpServers` 配置里加一段（以 Claude Desktop / Cursor 为例，路径按你的机器改）：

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

其他支持 stdio MCP 的客户端同理：`command = node`，`args = [<本目录>/src/index.js]`，`env` 同上。

手动调试可以用 MCP Inspector：

```powershell
npx @modelcontextprotocol/inspector node src/index.js
```

## 工具一览

### 读：`life_query`（只读，一个工具 + `type` 选读什么）

| type | 读什么 | 可用参数 |
|---|---|---|
| `overview` | 今日概览：今日待办、今日应打卡习惯及完成状态、本月目标、本月收支/预算、最新体重、本周训练、积分余额 | — |
| `tasks` | 任务列表（默认 `open` = todo + doing，不含已结束重复；按截止日/优先级/sortOrder 排）；周期任务条目附 `recurrence` 摘要（endDate/endLabel/ended/state/next/label/exceptions/missed/upcoming） | `status`（open/todo/doing/done/inbox/archived/all；`all` 含已结束重复，看 `recurrence.ended`）、`list_id`、`q`、`limit` |
| `task` | 单条任务；周期任务同样附 `recurrence` 摘要，单次任务原样返回 | `id`（必填） |
| `task_lists` | 未归档的任务清单（id/name） | — |
| `habits` | 习惯列表 + 今日是否应做/已打卡 + 排程标签 | `include_archived` |
| `habit_logs` | 某习惯某月已打卡 / 漏打卡日期 | `habit_id`（必填）、`month` |
| `goals` | 某月目标（默认本月） | `month` |
| `transactions` | 某月收支汇总 + 明细 | `month`、`flow`（in/out）、`limit` |
| `body_metrics` | 最近身体数据（体重/体脂/围度） | `limit` |
| `workouts` | 最近训练 + 本周达标进度 | `limit` |
| `points` | 积分汇总 + 最近流水 | `limit` |
| `anniversaries` | 倒数日列表 | — |

> 与 `type` 不匹配的参数会被拒绝（`validation_error`），别一次把参数全塞进去。
> 任务对象（`tasks` / `task` / `overview.today_tasks`）里的 `checklist` 一律是数组 `[{id, text, done}]`（无子任务 = `[]`；周期任务的 `done` 指今天，每次出现重新勾）。

### 写：每个动作一个工具

| 工具 | 作用 | 说明 |
|---|---|---|
| `life_create_task` | 新建任务 | `title` 必填；可 `due_date` / `priority` / `note` / `list_id` / `status`；周期任务可加 `schedule_type`（none/daily/everyN/weekly/weeklyOn/monthly）+ `schedule_n`（weeklyOn 为 1=周一…7=周日）+ `end_date`（结束重复 YYYY-MM-DD，含当天，次日起结束、不自动归档；单次任务传会被拒）；`checklist` 可传字符串数组（子任务清单，全部未勾选、不自动完成）；`source` 记为 `mcp` |
| `life_update_task` | 改任务字段 | `id` + `patch`（`title` / `due_date` / `priority` / `note` / `list_id` / `status` / `schedule_type` / `schedule_n` / `active` / `end_date` / `exception` / `checklist`）；`status=done` 自动补 `completedAt`，改回非 done 清空；**周期任务的 `status` 只能是 `todo` 或 `archived`**，设成 `done` / `inbox` / `doing` 会被拒绝（`validation_error`，不写库）——完成请用 `life_complete_task`；周期任务可用 `active=true/false` 启用 / 暂停（对已归档任务传 `active=true` 且不传 `status` = 恢复并启用；单次任务传 `active` 会被拒绝）；`end_date` 设结束重复（空串恢复永不结束，单次传非空被拒，改 `schedule_type=none` 自动清空）；`exception` 做单次例外 `{date, action: skip\|move\|clear, to_date?}`（写 `taskLogs` 单次标记，不改整体排程；与排程变更同传时先清旧桶再应用）；`checklist` 整组替换（元素 = 字符串或 `{id?, text, done?}`；带已有 id 沿用勾选，未出现即删除；全勾自动完成父任务：单次 status=done 并发分，周期写 taskLogs 今天并发分，周期今天不能完成时 `validation_error` 不写库）；所有校验通过后才写库；单次任务最终 `status=done` 写入成功后发任务完成积分（幂等，改回非 done 不撤分），周期任务完成走 `life_complete_task` |
| `life_complete_task` | 完成一条任务 | 幂等（已完成再调无副作用）；周期任务写 `taskLogs` 记今天完成，不改 status；只有**启用中且今天应做**才能记——已归档 / 已结束重复（`end_date` 已过）/ 已暂停 / 今天已跳过或已改期 / 固定日任务（everyN / weeklyOn / monthly）非排程日 / weekly N 次打满都返回 validation_error（归档先恢复启用；结束重复改 `end_date` 为空串或未来日期；跳过/改期用 `exception` clear 恢复）；完成后按同一套 `Points` 规则发任务积分（单次/周期每次 +1，每周 N 次自然周达标再 +5，幂等；跳过/改期不发） |
| `life_delete_task` | 删除任务（**危险**） | 从集合移除 → 数据库软删，和界面删除同语义 |
| `life_checkin_habit` | 习惯打卡 | `habit_id` + 可选 `date`（默认今天，不能未来）；幂等；同步补「每日打卡」积分 |
| `life_uncheckin_habit` | 取消打卡 | 只删打卡记录，不回收已发积分（与界面一致） |
| `life_log_transaction` | 记一笔收入/支出 | `type`（in/out）+ `amount`（>0）；可 `category` / `date` / `note` |
| `life_delete_transaction` | 删除一笔记错的收支（**危险**） | 软删 |
| `life_log_body_metric` | 记体重/围度 | `weight` 必填；同一天只留一条（覆盖且保留原 id）；补称重积分（同一天只发一次） |
| `life_log_workout` | 记一次训练 | `minutes` 必填；可 `type` / `rpe` / `date` / `note`；补训练积分，本周达标补周达标积分 |

## 行为与注意

- **整表保存语义 + 并发保护（2026-12-21）**：写操作先 GET 整个集合（记住服务端返回的 `rev`）→ 只改目标那一条 → 把整表 POST 回 `/api/db/{集合}`，并自动带上 `baseRev`（`db.replace` 会把「不在表里的行」软删）。若期间浏览器或另一个客户端已经改过这个集合，服务端返回 409，MCP 转成 `conflict` 错误且**本次写入不落库**；按错误提示重新读一遍再重试即可，不会静默覆盖别人刚保存的内容。没有先 GET 的集合不带 `baseRev`（服务端保持兼容）。
- **积分**：打卡 / 称重 / 训练 / 完成任务会和界面操作走同一套 `Points` 规则补积分并做幂等去重（任务完成：单次/周期每次 +1，每周 N 次达标 +5；跳过、改期不发，只奖不罚）；`life_uncheckin_habit` 不回收积分（界面也不回收）。
- **日期**：全部是本机时区的 `YYYY-MM-DD`；不传默认今天。
- **报错**：统一返回 `{ "error": { "code", "message" } }`。常见 code：`validation_error`、`not_found`、`habit_archived`、`habit_inactive`、`conflict`（并发冲突，重新查询后重试）、`connection_error`（生活系统服务没启动）、`timeout`、`configuration_error`。
- **安全边界**：只允许本机回环 `http://`；接口白名单只有 `/api/health` 和 `/api/db/*`；`redirect: 'error'` 不跟随重定向；不暴露任何文件 / 任意 SQL 能力。

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `LIFE_SYSTEM_BASE_URL` | `http://127.0.0.1:8848` | 生活系统服务地址；只接受本机回环 `http://` |
| `LIFE_SYSTEM_MCP_TIMEOUT_MS` | `10000` | 请求超时毫秒数，100–120000 的整数 |

## 测试

```powershell
cd life-system/mcp
npm test
```

`node --test` 跑 68 条：CLI 参数、HTTP 客户端（配置校验 / 超时 / 错误映射 / `rev`→`baseRev` 与 409 `conflict`）、工具逻辑（用假客户端跑读写与幂等）、以及真实 SDK stdio + 真实 `server.js` + 真实 SQLite 的端到端。

仓库根的 `node tests/run-all.js` 里有一个 `tests/mcp.test.js` 桥接：装了 `mcp/node_modules` 就自动带上这 68 条，没装就打印跳过。

## 目录

```
mcp/
  package.json      依赖与脚本（npm start / npm test）
  .env.example      环境变量样例
  src/index.js      入口：stdio 连接、注册工具、--version / --help
  src/client.js     本机 HTTP 客户端（配置校验、超时、错误映射）
  src/tools.js      11 个工具的定义与执行
  src/domain.js     复用主应用 js/domain 纯函数
  test/             node --test 测试（4 个文件 + 工具清单契约）
```