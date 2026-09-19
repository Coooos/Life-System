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
        └─ POST /api/finance/YYYY-MM  把财务数据写回 Obsidian 月度收支.md
```

不用打包工具、不用 npm install、不用联网依赖。改完刷新即生效。

## 2. 目录结构

```
life-system/
├── index.html          # 唯一入口（主壳）
├── css/style.css       # 主壳设计系统（CSS 变量 + 卡片/表格/表单）
├── js/
│   ├── logger.js       # 分级日志 debug/info/warn/error（最先加载）
│   ├── rules-config.js # 主壳业务规则常量（KEYS/上限/权重/分类）
│   ├── engine.js       # 纯函数计算引擎（打卡率/月评分/热力图，可单测）
│   ├── store.js        # localStorage 读写 + 导入导出 + 旧版迁移
│   └── app.js          # Vue 应用层（data/computed/methods/模板）
├── lib/vue.global.prod.js
├── wealth/             # 理财完整版（子应用，原 wealth-dashboard）
│   ├── index.html      # 自己挂载 #app，自加载引擎脚本
│   ├── js/  css/  data.js（.gitignore，行情缓存）  fetch_data.py
├── archive/            # 历史版本归档（网页版 v1）
├── server.js           # Node 静态服务 + Obsidian 同步 API
├── run.bat             # 一键启动（可选抓行情 + 开浏览器）
├── engine.test.js      # 主壳引擎单元测试（node 直跑）
└── test.html           # 浏览器端测试入口
```

## 3. 模块职责与调用关系

```
logger.js   ← 最先加载，任何模块可直接 window.Logger
   │
rules-config.js  → 暴露 window.RULES（唯一规则来源）
   │
engine.js      → 暴露 window.Engine（纯函数，不碰 DOM/localStorage，好测）
   │
store.js       → 暴露 window.Store（依赖 RULES.KEYS，读 localStorage）
   │
app.js         → Vue.createApp({...}).mount("#app")
                  data: 用 Store.load 初始化
                  computed: 调 Engine 计算
                  methods: 改 data → Store.save 持久化
```

**原则**：规则数字只在 rules-config.js；计算只在 engine.js；存储只在 store.js；模板/交互只在 app.js。改规则不要散落到各文件。

## 4. 数据流

- 主壳全部数据在浏览器 **localStorage**，key 统一 `ls_` 前缀（见 `rules-config.js` 的 `RULES.KEYS`）。
- 理财子应用数据在同一个 localStorage，但用 **`wd_` 前缀**（`wd_settings/wd_positions/wd_trades/...`），两套命名空间互不干扰。
- 财务页"同步到 Obsidian"是唯一写本机文件的路径：主壳 POST 到 server.js → server.js 读 `B20复盘/收支记录&复盘/月度记录/YYYY-MM月度收支.md` → 改写数值并备份原文件到 `.备份/`。

## 5. 理财 iframe 边界

- 主壳 `index.html` **不加载** wealth 的引擎脚本；wealth/index.html 在 iframe 里自己加载自己的。
- `goPage('wealth')` 首次进入才 `wealthLoaded=true` 挂载 iframe（懒加载），同时启动 `fitWd()` 每 500ms 读 `iframe.contentDocument.body.scrollHeight` 撑高；离开理财页 `clearInterval`。
- 同源（都经 127.0.0.1:8848）才能读 iframe 高度；`file://` 直接打开时跨域受限，高度保持默认 900px，功能不受影响。

## 6. 日志

- `Logger.debug/info/warn/error(...)`。默认 info 级，生产不刷屏。
- 浏览器控制台执行 `Logger.setLevel('debug')` 可开全量（存 localStorage，刷新保留）。
- 已埋点：store 读档失败回退、导入导出、分页切换、Obsidian 同步成败。

## 7. 如何扩展

- **加一个生活卡片**：app.js 模板加 `<div class="card">…</div>`，数据进 `data()`，持久化走 `Store.save(...)`。
- **加一条计算规则**：写在 `engine.js` 导出为纯函数，app.js computed 里调。
- **改月评分权重**：设置弹窗里改，存 `settings.weights`；默认值在 rules-config.js。
- **加一个分页**：pages 数组加一项，模板加 `<section v-if="page==='xxx'">`，理财那种独立应用走 iframe 即可。
- **改理财规则数字**：只改 `wealth/js/rules-config.js`（WDRULES），主壳不碰。

## 8. 测试

- 主壳引擎：`cd life-system && node engine.test.js`（29 断言）。
- 浏览器端：开 `/test.html`。
- 理财子应用：开 `/wealth/test.html`。
