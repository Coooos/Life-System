# 架构说明

> 想知道「为什么这么分」，读 `docs/study/01-项目地图与启动链路.md` 到 `04-运行模式与数据路径.md`；
> 想看图形版，打开 `docs/diagrams/`（7 张交互式图：分层、时序、状态机、ER、数据流、双写降级、飞轮）。

## 一句话

一个**单页 Vue 应用 + 可选本地 Node 服务**：浏览器负责全部业务逻辑与渲染，服务只做三件事——发静态文件、读写 SQLite、把账目写进 Obsidian。没有构建步骤，没有数据库驱动依赖（用 Node 22 内置 `node:sqlite`）。

## 四层

```
js/ui/        渲染与交互：app.js + 按页拆分的 mixin + templates/（模板按页一个文件）
   ↓ 只调用
js/domain/    纯函数业务层：engine（评分/打卡）、dashboard（聚合）、points（积分）、
              report（月报）、tasks、anniversary、health-engine、wealth-engine
   ↓ 只调用
js/data/      存储层：store.js（镜像 + localStorage + SQLite 双写/降级）、
              wealth-store / wealth-loader / wealth-seed
   ↓
db/ + server.js   SQLite 表结构与生命周期（schema.js / index.js）、HTTP API
```

理财是主壳里的**内联子组件**（`wealth-panel.js`），不是 iframe：它有自己的一套 `WDRULES / WDEngine / WDStore`，数据走独立的 `wd_*` 命名空间，与主壳互不干扰。

## 页面脚本加载顺序（`index.html`）

1. `core/modules.js` → `core/logger.js` → `lib/vue.global.prod.js`
2. `core/rules-config.js`（主壳规则常量）
3. `domain/engine.js` → `domain/lunar.js` → `data/store.js`
4. `domain/tasks.js` → `points.js` → `anniversary.js` → `holiday.js` → `report.js` → `dashboard.js` → `health-engine.js`
5. 理财数据层：`core/wealth-rules-config.js` → `domain/wealth-engine.js` → `data/wealth-store.js` → `data/wealth-market.js` → `data/wealth-loader.js` → `data/wealth-seed.js`
6. UI：`js/ui/templates/*.js`（`_base` → 各页 → `_full`）→ 各 mixin（life / review / finance / shop / anniversary / dashboard / health）→ `wealth-panel.js` → `app.js`（最后挂载）

样式按 `css/tokens.css` → `css/01-base.css` … `css/07-skin.css` → 排版层 `css/08-ac-deck.css` … `css/14-settings-ops.css` → `css/wealth.css` 的顺序 `<link>`，主壳分块必须保持这个先后（后加载的覆盖先加载的）。

顺序不能随意改：`store.js` 依赖 `RULES`，各 domain 模块注册时依赖 `LS.register`（模块表用来做一致性校验），mixin 依赖 `TPL`。

## 四条硬约束

1. **规则数字只有一个来源**：`js/core/rules-config.js`（主壳）与 `js/core/wealth-rules-config.js`（理财）。权重、上限、分类、阈值全部在这里，engine / app 里不允许出现裸数字。
2. **domain 不碰环境**：`js/domain/` 里的函数接收数据、返回数据，不读 DOM、不写 localStorage，因此可以直接被 Node 单测调用。
3. **存储只有一个入口**：`store.js` 的 `load / save`。内存镜像是读的真相来源，`save` 先写镜像再排队落库（400ms 合并），页面隐藏时强制 flush；服务不可用时整层降级到 localStorage，行为不变。
4. **模板按页拆**：页面模板在 `js/ui/templates/` 下按页一个文件（`_base.js` 先建 `window.TPL`，`_full.js` 最后组装 `TPL.full`），各 mixin 只提供数据与方法。新增页面就加一个模板文件，并在 `index.html` 里排在 `_base.js` 之后、`_full.js` 之前。

## 一次打卡的完整路径

```
点击打卡 → mixin 改 this.habitLogs → S.save("habitLogs")
        → 镜像更新 → 400ms 后 POST /api/db/save（upsert）
        → engine.monthHeatmap 重算 → dashboard.month 聚合 → 模板重渲染
```

历史数据的"补算"（积分、热力图）都走同一条路径，靠「来源 + 唯一引用」做幂等。

## 服务端

| 路由 | 作用 |
|---|---|
| `GET /`、静态文件 | 发页面，带路径白名单（禁止 `..` 逃逸） |
| `GET/POST /api/db/*` | 读全量、按集合写、备份、诊断、清理软删 |
| `POST /api/sync/obsidian` | 把当月账目写进 `{目录}/{YYYY-MM}月度收支.md`，只写「生活系统同步」小节，其余原样保留 |

`server-sync.js` 是纯函数（`updateMd`），可以脱离 HTTP 单测；`db/index.js` 负责外键级联、软删与审计日志。

## 加东西时看这里

- **加一个页面**：新建 `js/ui/app-xxx.mixin.js`，在 `app.js` 的 `navGroups` 加一项，模板新建 `js/ui/templates/<页面>.js` 并在 `index.html` 里排在 `_base.js` 之后、`_full.js` 之前，`deps.test.js` 会检查加载顺序。
- **加一个集合**：`db/schema.js` 三处齐改（DDL + `COLLECTIONS.cols` + `COLUMN_UPGRADES`）并升 `SCHEMA_VERSION`，`rules-config.js` 的 `KEYS` 同步加 `ls_*` 键。
- **改规则数字**：只改 rules-config，然后更新测试断言（权重变化会改变月评分）。
- **加一张图**：数据在 `js/domain/dashboard.js` 出，几何在 `js/ui/app-*.mixin.js` 的 computed 里算，样式在 `css/01-base.css` … `css/07-skin.css` 及排版层 `css/08-ac-deck.css` … `css/14-settings-ops.css` 里找对应分节（主壳样式按分节保序拆分，`tokens.css` 必须最先加载）。
