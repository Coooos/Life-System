# 架构说明 ARCHITECTURE.md

> 面向维护者：看懂这个项目怎么分层、数据怎么流、新功能往哪加。

## 1. 一句话架构

纯本地、零构建的 **Vue3 单文件应用**，分三层：

```
浏览器（用户）
  │
  ├─ 生活系统主壳 index.html（生活 / 财务 两个分页）
  │     └─ 理财分页 = <iframe> 嵌入 wealth/index.html（独立 Vue 应用，自加载引擎）
  │
  └─ 本地 Node 服务 server.js（http://127.0.0.1:8848）
        ├─ 静态文件托管
        ├─ /api/health 健康检查
        ├─ POST /api/finance/YYYY-MM  把财务数据写回 Obsidian 月度收支.md
        └─ POST /api/report/YYYY-MM   把前端生成的月度复盘报告 md 写入月度记录目录
```

不用打包工具、不用 npm install、不用联网依赖。改完刷新即生效。

## 2. 目录结构

```
life-system/
├── index.html          # 唯一入口（主壳）
├── css/style.css       # 主壳设计系统（CSS 变量 + 卡片/表格/表单）
├── js/
│   ├── logger.js       # 分级日志 debug/info/warn/error（最先加载）
│   ├── rules-config.js # 主壳业务规则常量（KEYS/上限/权重/分类，node 端可 require 复用）
│   ├── engine.js       # 纯函数计算引擎（打卡率/月评分/热力图，可单测）
│   ├── store.js        # 存储层：内存镜像 + 写库/写 localStorage + 导入导出 + 旧版迁移
│   ├── points.js       # 积分纯函数（余额/加分幂等/里程碑/月度结算/兑换/默认商品）
│   ├── report.js       # 月度复盘报告生成器（纯函数，Markdown 输出，供 AI 评判）
│   ├── app-templates.js # v3 模板（按段定义，TPL.full；从 app.js 拆出）
│   ├── app-life.mixin.js    # 今日 mixin（打卡/目标/年度目标/周复盘/趣事/月总结/年度）
│   ├── app-finance.mixin.js # 财务 mixin（记账/预算/Obsidian 同步）
│   ├── app-shop.mixin.js    # 积分商城 mixin（统计/加分包装/结算/商品/兑换）
│   └── app.js          # Vue 应用层基础壳（mixins 合并 + 纯逻辑，模板引 TPL.full）
├── db/                 # 数据层（SQLite）
│   ├── schema.js       # 表结构 / 集合映射 / 级联关系（唯一结构来源）
│   ├── index.js        # LifeDb：upsert、软删、级联、复活、purge、导入
│   └── life-system.db  # 数据文件（运行时生成，不入库）
├── lib/vue.global.prod.js
├── server.js           # Node 静态服务 + Obsidian 同步 API + 数据库 API
├── server-sync.js      # Obsidian 同步纯函数（updateMd/detailTable，可单测）
├── run.bat             # 一键启动（可选抓行情 + 开浏览器）
├── wealth/             # 理财完整版（子应用，原 wealth-dashboard）
│   ├── index.html      # 自己挂载 #app，自加载引擎脚本
│   ├── js/（engine/store/rules-config/app/data-loader）  css/  lib/
│   ├── data.js（行情缓存）  seed-data.js
│   └── scripts/        # fetch_data.py（抓行情）  run.bat
├── archive/            # 历史归档：网页版 v1、app.js.bak（拆分前的单体备份）
└── tests/              # 全部测试
    ├── run-all.js      # 一键跑全部套件
    ├── engine.test.js  # 主壳引擎（29 断言）
    ├── store.test.js   # 数据导入校验（27 断言）
    ├── points.test.js  # 积分系统（42 断言）
    ├── report.test.js  # 月度报告生成器（28 断言）
    ├── server-sync.test.js # Obsidian 同步（21 断言）
    ├── consistency.test.js # 前后端口径一致性（9 断言）
    ├── db.test.js      # 数据库：建表/关系/级联/生命周期/迁移（33 断言）
    ├── verify-split.mjs    # app.js 拆分完整性校验
    ├── test.html       # 主壳浏览器端测试入口
    └── wealth-browser.html # 理财子应用浏览器端测试入口
```

## 3. 模块职责与调用关系

```
logger.js   ← 最先加载，任何模块可直接 window.Logger
   │
rules-config.js  → 暴露 window.RULES（唯一规则来源；node 端 require 复用同一份）
   │
engine.js      → 暴露 window.Engine（纯函数，不碰 DOM/localStorage，好测）
   │
store.js       → 暴露 window.Store（依赖 RULES.KEYS，读 localStorage）
   │
points.js      → 暴露 window.Points（依赖 Engine/RULES；余额/幂等加分/里程碑/结算/兑换）
   │
report.js      → 暴露 window.Report（依赖 Engine/RULES；build(store, ym) → Markdown）
   │
app-life / app-finance / app-shop .mixin.js → 按分区拆出的 data/computed/methods
   │（life 在行为完成时调 shop 的 award* 发分，全部幂等）
app.js         → Store.boot() → Vue.createApp({mixins:[Life,Finance,Shop]}).mount("#app")
                  data: 用 Store.load 初始化（同步，读内存镜像）
                  computed: 调 Engine / Points 计算
                  methods: 改 data → Store.save（写镜像 + 排隊写库）
                  template: window.TPL.full（侧边栏 + 各分区 + 设置弹层）
```

**原则**：规则数字只在 rules-config.js；计算只在 engine.js；存储只在 store.js；模板/交互只在 app.js 与其 mixin。改规则不要散落到各文件。

## 4. 数据层：SQLite + 内存镜像

数据以 **SQLite（`db/life-system.db`）** 为准，用 Node 22 内置的 `node:sqlite`（实验特性，无需 npm 依赖）。

- **对象即表**：14 个集合各自一张表（`db/schema.js` 是唯一结构来源）。
- **关系**：`habit_logs.habit_id → habits.id`（ON DELETE CASCADE）、`redemptions.item_id → shop_items.id`、`redemptions.point_log_id → point_logs.id`（ON DELETE SET NULL）。外键真实生效——给不存在的习惯打卡会被拦截。
- **生命周期**：每张实体表都有 `created_at / updated_at / deleted_at`。
  - 写入 = upsert，已存在则更新并复活（`deleted_at` 清空）；
  - 整表替换时「本次没带上的旧行」自动软删，并**级联软删它的子表行**（删习惯 → 它的打卡一起下线；下架商品 → 它的兑换记录一起下线）；
  - `restore()` 复活父行时子行一起回来；
  - `purge(days)` 才物理删除，默认清理 30 天前软删的记录（设置弹窗里可一键执行）。
- **前端访问方式**：`store.js` 维护一份内存镜像，`load()` 同步读镜像，`save()` 写镜像后 400ms 合并、切后台/关页面前强制 flush 到 `/api/db/{集合}`。**load/save 签名没变**，业务代码零改动。
- **降级**：`file://` 打开或服务不可用时自动退回 localStorage，功能不受影响；一旦服务在线，首次启动会把 localStorage 里的历史数据灌进库（`onlyIfEmpty`：只填空集合，绝不覆盖）。

设置弹窗「数据库（对象生命周期）」可查看当前模式、每个集合的存活/软删条数，并一键清理。

## 5. 数据流

- 主壳数据在 **SQLite**，同时保留一份 localStorage 镜像（key 统一 `ls_` 前缀，见 `RULES.KEYS`），用于 `file://` 降级与导出备份。
- 理财子应用数据在同一个 localStorage，但用 **`wd_` 前缀**（`wd_settings/wd_positions/wd_trades/...`），两套命名空间互不干扰。
- 写本机文件有两条路径（都在本地 Node 服务，均有目录校验与路径穿越防护）：
  - 「财务 → 同步到 Obsidian」：POST `/api/finance/YYYY-MM` → 更新 `月度记录/YYYY-MM月度收支.md` 并备份到 `.备份/`；
  - 「生活 → 生成月度复盘报告」：前端 `Report.build` 生成 Markdown → POST `/api/report/YYYY-MM` → 写入 `月度记录/YYYY-MM月度复盘报告.md`（文件方式打开时降级为浏览器下载）。

## 5.1 UI 设计系统 v5（Apple Watch 取向）

**改样式先改变量，别再写魔法数字。** 全部 token 在 `css/style.css` 的 `:root`：

| 类别 | 取值 |
|---|---|
| 圆角四级 | `--radius-lg` 22（卡片）/ `--radius-md` 14（按钮·输入）/ `--radius-sm` 10（小元素）/ `--radius-pill` |
| 间距八度 | `--sp-1..8` = 4 / 8 / 12 / 16 / 20 / 24 / 32 / 48 |
| 字号阶梯 | `--fs-hero` clamp(48,6vw,72) 主数字 / `--fs-num` 40 / `--fs-num3` 28 / `--fs-title` 17 / `--fs-body` 15.5 / `--fs-note` 13.5 |

- **信息层级**：每屏一个最大数字，主数字与辅助数字拉开 2 倍以上（月评分 72px vs 辅助 28px）。
- **图标一套**：全部彩色 emoji + 圆底（侧边栏 28px、卡片标题 44px、商品封面 44px、统计卡 30px）。
- **颜色语义分区隔离**：主壳 红=未完成/警告；理财 iframe 内 红=上涨（股市惯例），靠 `.wd-shell` 容器在视觉上划清边界，**不改理财惯例**。
- **目标页：蓝色单色系**。新增 `--blue-1..5`（`#1e3f6b` / `#2c548c` / `#3b6fb5` / `#eaf1f9` / `#f2f7fd`），
  优先级、状态标签、完成态、进度条、勾选圆、庆祝态一律走蓝。**用明度分层级，不靠色相**——
  区分度由「明度差 + 文字标签（高/中/低、部分完成/未达成）+ 图标」三重保证，避免单色系糊成一片。
  其他页面的语义色不动（财务 红=支出、习惯 绿=打卡、商城徽章保持原样）。
- **卡片自适应**：网格 `minmax(208px,1fr)` + 卡片 `height:100%` 保证同排等高；名称换行不截断、
  描述两行截断、emoji 封面 `clamp(34px,4.5vw,44px)`；表单类内容用 `.goods-wide` 独占整行（窄列放不下）。
- **空态统一**：一律用 `.empty-state`（emoji 圆底 + 标题 + 引导文案），不再出现一行灰字或裸文案。
- **降噪**：上限类提示用 `.hint-inline`（淡底块、灰字），不用红色常驻；删除按钮 hover 才显影。
- 理财子应用 `wealth/css/style.css` 同步同一套变量与观感。

## 6. 理财 iframe 边界

- 主壳 `index.html` **不加载** wealth 的引擎脚本；wealth/index.html 在 iframe 里自己加载自己的。
- `goPage('wealth')` 首次进入才 `wealthLoaded=true` 挂载 iframe（懒加载），随后 `_ensureWdFit()` 启动高度自适应：**优先 ResizeObserver** 观察 iframe 内 body（同源可观察，内容变化即时撑高）；iframe 尚未就绪或跨域受限时**降级为每 500ms 轮询** `fitWd()`，并在 iframe 就绪后自动升级回 ResizeObserver（停轮询）。离开理财页 `_stopWdFit()` 断开观察并清理。
- 同源（都经 127.0.0.1:8848）才能读 iframe 高度；`file://` 直接打开时跨域受限，高度保持默认 900px，功能不受影响。

## 7. 日志

- `Logger.debug/info/warn/error(...)`。默认 info 级，生产不刷屏。
- 浏览器控制台执行 `Logger.setLevel('debug')` 可开全量（存 localStorage，刷新保留）。
- 已埋点：store 读档失败回退、导入导出、分页切换、Obsidian 同步成败。

## 8. 如何扩展

- **加一个生活卡片**：app.js 模板加 `<div class="card">…</div>`，数据进 `data()`，持久化走 `Store.save(...)`。
- **加一条计算规则**：写在 `engine.js` 导出为纯函数，app.js computed 里调。
- **改月评分权重**：设置弹窗里改，存 `settings.weights`；默认值在 rules-config.js。
- **加一个侧边栏分区**：app.js 的 navGroups 加一项（key/icon/name），模板加 `<section v-if="page==='xxx'">`，理财那种独立应用走 iframe 即可。
- **改理财规则数字**：只改 `wealth/js/rules-config.js`（WDRULES），主壳不碰。
- **加一张表**：在 `db/schema.js` 的 `TABLES` 加建表语句、`COLLECTIONS` 加集合映射，并把新 key 写进 `rules-config.js` 的 `RULES.KEYS`；有父子关系就往 `CASCADES` 加一条。结构与生命周期都由 schema 驱动，业务代码不用改。

## 9. 测试

一键跑全部：

```bash
node tests/run-all.js
```

| 套件 | 断言 |
|---|---|
| `tests/engine.test.js` | 29 |
| `tests/store.test.js` | 27 |
| `tests/points.test.js` | 42 |
| `tests/report.test.js` | 28 |
| `tests/server-sync.test.js` | 21 |
| `tests/consistency.test.js` | 9 |
| `tests/db.test.js` | 33 |
| `tests/verify-split.mjs` | 对比 `archive/app.js.bak` 与全部 mixins，无缺失 / 无重名 |

浏览器端：开 `/tests/test.html`；理财子应用：开 `/tests/wealth-browser.html`。
