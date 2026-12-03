# 04 · 运行模式、数据路径与本地文件

## 三种“保存”概念

项目里容易混淆三件事：浏览器镜像、SQLite 主存储、Obsidian 文件。它们解决的问题不同。

| 对象 | 位置 | 保存内容 | 谁负责写 |
|---|---|---|---|
| 主壳 localStorage | 浏览器 `ls_*` | 主壳全部集合的镜像和降级数据 | `js/store.js` |
| 主壳 SQLite | `db/life-system.db` | 主壳关系数据，服务在线时的持久化主存储 | `server.js` → `LifeDb` |
| 来源 / 审计表 | SQLite 内 `record_metadata` / `audit_log` | 记录来源、导入批次、删除与恢复行为 | `LifeDb` |
| 理财 localStorage | 浏览器 `wd_*` | 理财设置、持仓、交易、评分 | `js/data/wealth-store.js` |
| Obsidian Markdown | 用户指定目录 | 月度收支与月度复盘报告 | `server.js` 或浏览器下载 |

## 模式一：本地服务 + SQLite

用 `启动生活系统.bat` 或 `node server.js` 启动，然后访问 `http://127.0.0.1:8848/`。

```text
Vue data
  ↓ S.save(key, value)
内存 cache + ls_* 镜像
  ↓ 400ms debounce / 页面隐藏 / 10s 兜底
POST /api/db/key
  ↓
SQLite 表
```

读取时，`Store.boot()` 先把 `/api/db/all` 的结果写入 cache，Vue 再从 cache 初始化。SQLite 中被软删除的行不会出现在 `read()` 结果里，但仍然保留在文件中，直到设置里的物理清理。设置页还可运行只读诊断和创建轮换备份。

## 模式二：直接打开 `index.html`

浏览器地址是 `file://.../index.html` 时，浏览器通常不能正常调用相对 HTTP API。`Store.boot()` 识别到不是 `http:` 后直接选择 local 模式：

```text
S.load → localStorage
S.save → cache + localStorage
```

生活、目标、复盘、积分等主要功能仍可用。需要 Node 服务的功能包括：

- 读取或写入 SQLite；
- 财务同步到指定 Obsidian 文件；
- 服务端生成并写入月度复盘报告。

报告在没有服务时会通过 Blob 下载；财务同步没有服务时不能直接写用户目录。

## 从 localStorage 切换到 SQLite

第一次在 HTTP 服务模式启动时，Store 先读取旧 localStorage，再请求数据库。数据库返回后，Store 调用 `/api/db/import`，并传 `onlyIfEmpty: true`：

- 空集合才导入旧数据；
- 已有数据的集合跳过；
- 导入失败的集合单独记录错误，不让所有集合一起失败；
- 导入完成后，cache 以数据库返回值为准。

这保证了“第一次启动服务不会覆盖已经存在的数据库”，也保证了以前用 `file://` 积累的数据有机会迁入 SQLite。

## 数据库的软删除与恢复

前端执行整表保存时，`LifeDb.replace()` 会把本次没有出现的旧行标记为 `deleted_at`，而不是立即 `DELETE`。父对象的软删除还会级联到子对象：

```text
习惯 → habit_logs
商品 → redemptions
```

再次写入同一个 id 会 upsert 并清空 `deleted_at`；设置中的 purge 才会物理删除超过指定天数的记录。这样“删除”可以被恢复，误操作也不会马上丢失历史数据。

## Obsidian 财务同步

财务同步不是数据库同步。它的目标是把页面上的月度总账和大笔明细合并到已有 Markdown 文件：

```text
Finance mixin
  → payload {dir, totals, transactions, review}
  → POST /api/finance/YYYY-MM
  → 检查目录、月份和目标文件
  → server-sync.updateMd()
  → 备份原文件到 .备份/
  → 写回目标 Markdown
```

同步逻辑会保留用户手写内容、frontmatter 和文字分析；服务端只更新约定的生活系统同步区块。

## 理财行情文件

`tools/fetch_wealth_market.py` 是标准库 Python 脚本，抓取成功后写出被 `.gitignore` 忽略的 `js/data/wealth-market.js`：

```js
window.MARKET_DATA = { ... };
```

理财 `data-loader.js` 合并自动行情和设置页手填值，手填值优先。抓取失败、文件不存在或行情过期时，理财页仍可打开，并提示用户补充数据。

## 备份与恢复

主壳的“导出本地备份”会从 `Store.load()` 读取全部集合，生成带 `exportedAt`、`app` 和 `version` 的 JSON。导入前会做轻量 schema 校验，至少检查关键集合的数据形状；导入时会留下 `backup` 来源元数据。SQLite 模式还可通过 `/api/db/backup` 创建一致性数据库备份，默认保留最近 5 份。离线恢复可使用 `node tools/restore-db.js 备份文件 目标数据库`，工具会先校验备份并保护当前文件。理财应用有自己独立的导出格式，不能把两种备份文件混用。

## 练习

1. 关闭 Node 服务，直接打开 `index.html`，记录哪些功能仍然可用。
2. 在 localStorage 中新增一条行动，再启动服务，观察它何时进入 SQLite。
3. 删除一个习惯，打开设置查看 alive/deleted 数量，再恢复或重新写入它。
4. 创建一份临时 Markdown 月度文件，运行财务同步测试，确认原文件备份和同步区块的变化。
