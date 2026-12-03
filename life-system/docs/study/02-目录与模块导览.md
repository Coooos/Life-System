# 02 · 目录与模块导览

## 先按职责看目录

```text
life-system/
├─ index.html             主壳入口
├─ css/                   主壳样式系统
├─ js/                    主壳规则、计算、存储和 Vue 应用
├─ db/                    SQLite schema 与生命周期实现
├─ server.js              本地 HTTP 服务与 API
├─ server-sync.js         Obsidian Markdown 纯函数
├─ tools/                 运维脚本 + 理财行情抓取
├─ tests/                 Node 测试和浏览器测试入口
├─ tests/fixtures/         拆分前单体基线（verify-split 读它）
└─ .Agent / .workbuddy/   开发经验、计划和历史记录
```

## 主壳核心模块

| 文件 | 层次 | 主要职责 | 你修改什么时优先看它 |
|---|---|---|---|
| `js/logger.js` | 基础设施 | 分级日志，默认 info | 需要诊断启动、存储或同步问题 |
| `js/rules-config.js` | 规则 | 上限、权重、积分、分类、存储键 | 改业务数字或分类 |
| `js/engine.js` | 领域计算 | 日期、评分、习惯统计、热力图、财务统计 | 改计算口径 |
| `js/lunar.js` | 领域工具 | 农历与公历转换 | 改农历事件 |
| `js/store.js` | 存储适配 | 内存镜像、localStorage、SQLite API、导入导出 | 改数据读写或兼容性 |
| `js/points.js` | 积分领域 | 幂等奖励、结算、兑换、默认商品 | 改积分规则或商品逻辑 |
| `js/anniversary.js` | 事件领域 | 生日/纪念日下次日期、提醒、年龄/周年 | 改提醒计算 |
| `js/report.js` | 输出计算 | 从 store 生成 Markdown 月报 | 改 AI 复盘报告结构 |
| `js/dashboard.js` | 聚合计算 | 月度仪表盘指标和趋势 | 改仪表盘统计 |
| `js/app-templates.js` | 表现层 | 完整 Vue 模板字符串 | 改页面结构和文案 |
| `js/app-*.mixin.js` | 应用层 | 按分区组织 data/computed/methods | 改某个功能的交互 |
| `js/app.js` | 应用外壳 | 页面状态、通用保存、设置、注册 `WealthPanel` 组件、挂载 | 改导航、启动或跨区逻辑 |

项目的核心约束是：规则数字放 `rules-config.js`，纯计算放 `engine/points/report/dashboard`，持久化放 `store.js`，模板和交互放 app 层。这样做的目的不是文件越多越好，而是让“改一个口径”不会同时散落到模板、按钮和服务端。

## `db/` 数据层

### `db/schema.js`

这是数据库结构的唯一来源，集中声明：

- SQLite 建表 SQL；
- 前端集合到数据库表的映射；
- `rows`、`nested`、`mapList`、`mapObj`、`mapScalar`、`kv` 数据形状；
- 字段改名、布尔/数字类型还原和冲突键；
- 父子级联关系；
- 旧库缺列时的 `COLUMN_UPGRADES`。

前端看到的是 `habitLogs[habitId][date]`，数据库看到的是 `habit_logs(habit_id, ymd, value)`。这种映射让业务代码保留熟悉的对象形状，同时让数据库保持关系化结构。

### `db/index.js`

`LifeDb` 对外提供有限的数据库动作：

- `open()`：创建数据库、打开外键、建表、补列迁移；
- `all()` / `read()`：只读出未软删除的数据并还原类型；
- `replace()`：upsert 本次数据，未出现的旧行软删除；
- `softDelete()` / `restore()`：显式删除和恢复；
- `stats()` / `purge()`：查看生命周期统计和物理清理；
- `importDump()`：导入旧备份。

业务层不直接写 SQL。这样软删除、复活和级联行为只有一份实现。

## `server.js` 与 `server-sync.js`

`server.js` 是本地服务的编排层。它负责 HTTP 方法、参数校验、路径安全、调用 `LifeDb` 和写文件；复杂的 Markdown 更新规则被抽到 `server-sync.js`，因此可以在没有真实 Obsidian 文件的情况下单测。

学习服务端功能时，按这条路径读：

```text
请求路由 → body/路径校验 → 纯函数或 LifeDb → JSON 响应
```

例如财务同步是：

```text
Finance mixin
  → POST /api/finance/YYYY-MM
  → server.js 检查目录和原文件
  → server-sync.updateMd()
  → 备份原文件
  → 写回 Markdown
```

## 理财面板

理财**不是独立子应用**：UI 是 `js/ui/wealth-panel.js`（主壳里的一个子组件，同一个 Vue 实例），规则/引擎/存储/行情按项目分层放在 `js/core`、`js/domain`、`js/data` 下，样式是 `css/wealth.css`（全部作用域在 `.wd-page`）。

- `js/core/wealth-rules-config.js`：理财档位、仓位上限、交易评分规则；
- `js/domain/wealth-engine.js`：纯函数风控计算；
- `js/data/wealth-store.js`：`wd_*` localStorage；
- `js/data/wealth-loader.js`：合并自动行情与手填行情，并检查数据时效；
- `js/ui/wealth-panel.js`：理财面板（仪表盘 / 评分台账 / 设置 三个 tab）；
- `tools/fetch_wealth_market.py`：抓取行情并输出 `js/data/wealth-market.js`；
- `js/data/wealth-seed.js`：可选的示例数据导入。

理财引擎的输入输出应该先通过测试验证，再由 UI 展示。UI 调整不应改变风控数字和规则文案。

## 测试目录

| 测试 | 主要边界 |
|---|---|
| `engine.test.js` | 日期、评分、习惯、财务统计、热力图 |
| `store.test.js` | 导入校验、默认值、迁移兼容 |
| `points.test.js` | 幂等积分、里程碑、结算、商品、兑换 |
| `report.test.js` | Markdown 月报内容和边界 |
| `server-sync.test.js` | Markdown 同步纯函数 |
| `consistency.test.js` | 前端、后端、规则配置的口径一致 |
| `db.test.js` | 建表、外键、软删除、级联、恢复、迁移 |
| `template.test.js` | 模板关键结构和标签完整性 |
| `verify-split.mjs` | app 拆分后模块是否完整、是否重复 |
| `test.html` | 主壳浏览器行为 |
| `wealth-browser.html` | 理财引擎浏览器端自检 |

`tests/run-all.js` 逐个启动 Node 子进程执行前九个套件。每个测试文件拥有独立 global，避免一个套件修改环境后污染另一个套件。

## 修改位置决策表

```text
是业务数字、权重、上限？       → rules-config.js
是可单独验证的计算？             → engine.js / points.js / report.js / dashboard.js
是对象如何保存、迁移、兼容？     → store.js / db/schema.js / db/index.js
是页面显示或按钮行为？           → app-templates.js + 对应 mixin
是 HTTP、文件路径或 SQLite API？  → server.js / server-sync.js / db/
是理财风控？                     → js/core/wealth-rules-config.js + js/domain/wealth-engine.js
```

如果一个改动同时跨越多层，先写出数据流和验收条件，再按“规则 → 计算 → 存储 → UI → 测试 → 文档”的顺序实施。
