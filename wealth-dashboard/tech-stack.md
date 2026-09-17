# 理财仪表盘 技术栈推荐（tech-stack.md）

> 版本：V1
> 日期：2026-08-23
> 上游文档：`design.md`、`PRD.md`
> 一句话原则：**零安装、零构建、零联网依赖，双击就能跑，十年后还能打开**

---

## 1. 推荐总览

| 层 | 选型 | 版本 | 引入方式 | 备选 |
| --- | --- | --- | --- | --- |
| 页面框架 | **Vue 3**（组合式 API） | ≥3.4 | 本地 `vue.global.prod.js` 单文件 | 原生 JS / petite-vue |
| 样式 | 原生 CSS + CSS 变量 | — | 手写 `style.css` | Tailwind（否决） |
| 行情抓取 | **Python + akshare** | akshare 最新 | venv 隔离在软件目录 | 腾讯/天天基金直连接口（降级用） |
| 美债数据 | FRED DGS10 CSV | — | urllib 直下，无需 API key | — |
| 数据快照 | `data.js`（`window.MARKET_DATA`） | — | Python 生成 | — |
| 用户数据 | localStorage + JSON 导出/导入 | — | — | IndexedDB（否决） |
| 运行入口 | `run.bat` / 双击 `index.html` | — | — | — |
| 规则引擎测试 | `test.html` 自检页 | — | 纯断言，无框架 | — |

## 2. 关键决策与理由

### 2.1 前端：Vue 3 本地引入，而不是原生 JS 或构建型框架

本应用的核心交互是**表单 + 实时计算展示**（评分表单七个维度联动、持仓编辑后仓位校验即时刷新、环境四象限切换全页联动）。这类场景：

- 原生 JS：手写 DOM 同步，代码量约多 40%，联动越多越容易漏更新
- React/Vite 等：需要 Node 工具链、node_modules、构建步骤，违背"双击即开"
- **Vue 3 CDN 全局构建**：把 `vue.global.prod.js`（约 130KB）下载到本地 `lib/` 目录，`<script src>` 引入。无构建、无包管理、断网可用，同时获得响应式数据绑定

否决 Tailwind：需要构建或有运行时开销，5 个页面手写 CSS 完全可控，且需要精确实现涨红跌绿的配色约定。

### 2.2 Python：akshare 主 + 直连接口降级

- akshare 一次覆盖：A 股 ETF 日 K（算 ma250）、美股指数、场外基金净值——接口统一，代码最短
- 已知风险：akshare 接口偶尔因数据源改版失效。`fetch_data.py` 内置降级链：
  ```
  akshare 失败 → 腾讯行情 HTTP 接口（ETF 价格，无需库）→ 该项置 null 标红
  ```
- FRED 美债：固定 CSV URL（`fred.stlouisfed.org/graph/freddata.csv?id=DGS10` 类接口），标准库可下，不引入第二个数据依赖
- venv 建在 `wealth-dashboard/.venv/`，不污染系统 Python；`run.bat` 检测 venv 不存在时自动创建并装 akshare

### 2.3 存储：localStorage，不上数据库

- 数据量：持仓 <50 条、流水 <1000 条、评分 <500 条，localStorage（5MB）绰绰有余
- 否决 IndexedDB：异步 API 复杂度高，收益为零
- 防丢三道保险：每次写操作自动触发导出提醒（可关）；设置页一键导出 JSON；`data.js` 与用户数据完全分离，行情重抓不伤用户数据

### 2.4 明确不引入的东西

| 技术 | 否决理由 |
| --- | --- |
| Node/npm/任何构建链 | 破坏"双击即开"，维护成本高 |
| 后端服务/数据库 | 单机单人使用，无并发需求 |
| Electron/Tauri 桌面壳 | 浏览器已满足，打包体积和更新负担纯增 |
| 图表库（ECharts 等） | V1 明确不做 K 线；条形占比用 CSS 就够 |
| TypeScript | 规模小，JSDoc 注释足够获得类型提示 |

## 3. 最终目录结构（含依赖文件）

```
wealth-dashboard/
├── index.html
├── run.bat
├── fetch_data.py
├── data.js                    # 生成物
├── lib/
│   └── vue.global.prod.js     # 唯一的第三方前端文件，本地存放
├── css/style.css
├── js/
│   ├── rules-config.js        # 规则常量（唯一数字来源）
│   ├── engine.js              # 纯函数，不依赖 Vue，可独立测试
│   ├── store.js               # localStorage 读写 + 备份
│   └── app.js                 # Vue 应用：createApp + 组合式 API
├── test.html                  # engine.js 断言自检页
├── PRD.md / design.md / tech-stack.md
└── .venv/                     # Python 虚拟环境（run.bat 自动创建）
```

## 4. 环境要求

| 项 | 要求 | 说明 |
| --- | --- | --- |
| 浏览器 | Edge / Chrome ≥ 2024 版 | localStorage + ES2020 |
| Python | ≥3.10 | 仅 fetch_data.py 需要；没有它网页仍可手填使用 |
| 网络 | 可选 | 抓行情需要；纯手填模式完全离线可用 |

## 5. 维护性设计（为什么这套栈"放得住"）

1. **规则与代码分离**：阈值全在 `rules-config.js`，改规则不动逻辑
2. **引擎零依赖**：`engine.js` 是纯函数，不 import Vue，未来换任何框架都能复用
3. **依赖面最小**：前端唯一第三方文件是 Vue 一个 JS；Python 唯一第三方库是 akshare——两端各自只剩一个会过期的东西，且都有降级路径
4. **文档即代码**：rules-config 每条常量带笔记出处，PRD/design/tech-stack 与代码同目录
