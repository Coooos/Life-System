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
│   ├── store.js        # localStorage 读写 + 导入导出 schema 校验 + 旧版迁移
│   ├── points.js       # 积分纯函数（余额/加分幂等/里程碑/月度结算/兑换/默认商品）
│   ├── report.js       # 月度复盘报告生成器（纯函数，Markdown 输出，供 AI 评判）
│   ├── app-templates.js # v3 模板（按段定义，TPL.full；从 app.js 拆出）
│   ├── app-life.mixin.js    # 今日 mixin（打卡/目标/年度目标/周复盘/趣事/月总结/年度）
│   ├── app-finance.mixin.js # 财务 mixin（记账/预算/Obsidian 同步）
│   ├── app-shop.mixin.js    # 积分商城 mixin（统计/加分包装/结算/商品/兑换/搜索）
│   └── app.js          # Vue 应用层基础壳（mixins 合并 + 纯逻辑，模板引 TPL.full）
├── lib/vue.global.prod.js
├── wealth/             # 理财完整版（子应用，原 wealth-dashboard）
│   ├── index.html      # 自己挂载 #app，自加载引擎脚本
│   ├── js/（engine/store/rules-config/app/data-loader）  css/
│   ├── data.js（.gitignore，行情缓存）  seed-data.js  fetch_data.py  run.bat  test.html
├── archive/            # 历史版本归档（网页版 v1）
├── server.js           # Node 静态服务 + Obsidian 同步 API（复用 server-sync.js）
├── server-sync.js      # Obsidian 同步纯函数（updateMd/detailTable，可单测）
├── run.bat             # 一键启动（可选抓行情 + 开浏览器）
├── engine.test.js      # 主壳引擎单元测试（node 直跑，29 断言）
├── server-sync.test.js # Obsidian 同步单元测试（21 断言）
├── consistency.test.js # 前后端口径一致性测试（9 断言）
├── store.test.js       # 数据导入校验测试（27 断言）
├── report.test.js      # 月度报告生成器测试（28 断言）
├── points.test.js      # 积分系统测试（26 断言）
├── verify-split.mjs    # app.js 拆分完整性校验（含 shop mixin、已知移除白名单）
└── test.html           # 浏览器端测试入口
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
app.js         → Vue.createApp({mixins:[Life,Finance,Shop]}).mount("#app")
                  data: 用 Store.load 初始化
                  computed: 调 Engine / Points 计算
                  methods: 改 data → Store.save 持久化
                  template: window.TPL.full（侧边栏 + 各分区 + 设置弹层）
```

**原则**：规则数字只在 rules-config.js；计算只在 engine.js；存储只在 store.js；模板/交互只在 app.js 与其 mixin。改规则不要散落到各文件。

## 4. 数据流

- 主壳全部数据在浏览器 **localStorage**，key 统一 `ls_` 前缀（见 `rules-config.js` 的 `RULES.KEYS`）。
- 理财子应用数据在同一个 localStorage，但用 **`wd_` 前缀**（`wd_settings/wd_positions/wd_trades/...`），两套命名空间互不干扰。
- 写本机文件有两条路径（都在本地 Node 服务，均有目录校验与路径穿越防护）：
  - 「财务 → 同步到 Obsidian」：POST `/api/finance/YYYY-MM` → 更新 `月度记录/YYYY-MM月度收支.md` 并备份到 `.备份/`；
  - 「生活 → 生成月度复盘报告」：前端 `Report.build` 生成 Markdown → POST `/api/report/YYYY-MM` → 写入 `月度记录/YYYY-MM月度复盘报告.md`（文件方式打开时降级为浏览器下载）。

## 5. 理财 iframe 边界

- 主壳 `index.html` **不加载** wealth 的引擎脚本；wealth/index.html 在 iframe 里自己加载自己的。
- `goPage('wealth')` 首次进入才 `wealthLoaded=true` 挂载 iframe（懒加载），随后 `_ensureWdFit()` 启动高度自适应：**优先 ResizeObserver** 观察 iframe 内 body（同源可观察，内容变化即时撑高）；iframe 尚未就绪或跨域受限时**降级为每 500ms 轮询** `fitWd()`，并在 iframe 就绪后自动升级回 ResizeObserver（停轮询）。离开理财页 `_stopWdFit()` 断开观察并清理。
- 同源（都经 127.0.0.1:8848）才能读 iframe 高度；`file://` 直接打开时跨域受限，高度保持默认 900px，功能不受影响。

## 6. 日志

- `Logger.debug/info/warn/error(...)`。默认 info 级，生产不刷屏。
- 浏览器控制台执行 `Logger.setLevel('debug')` 可开全量（存 localStorage，刷新保留）。
- 已埋点：store 读档失败回退、导入导出、分页切换、Obsidian 同步成败。

## 7. 如何扩展

- **加一个生活卡片**：app.js 模板加 `<div class="card">…</div>`，数据进 `data()`，持久化走 `Store.save(...)`。
- **加一条计算规则**：写在 `engine.js` 导出为纯函数，app.js computed 里调。
- **改月评分权重**：设置弹窗里改，存 `settings.weights`；默认值在 rules-config.js。
- **加一个侧边栏分区**：app.js 的 navGroups 加一项（key/icon/name），模板加 `<section v-if="page==='xxx'">`，理财那种独立应用走 iframe 即可。
- **改理财规则数字**：只改 `wealth/js/rules-config.js`（WDRULES），主壳不碰。

## 8. 测试

- 主壳引擎：`cd life-system && node engine.test.js`（29 断言）。
- Obsidian 同步：`node server-sync.test.js`（21 断言）。
- 前后端口径一致性：`node consistency.test.js`（9 断言）。
- 数据导入校验：`node store.test.js`（27 断言）。
- 月度报告生成器：`node report.test.js`（28 断言）。
- 积分系统：`node points.test.js`（26 断言）。
- app.js 拆分完整性：`node verify-split.mjs`（对比 app.js.bak 与全部 mixins，无缺失/无重名）。
- 浏览器端：开 `/test.html`；理财子应用：开 `/wealth/test.html`。
