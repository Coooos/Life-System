# 01 · 项目地图与启动链路

## 这是什么项目

Life System 是一个运行在本机上的个人生活与财富管理工具。它把生活打卡、目标、复盘、财务、积分奖励和理财风控放在同一个入口中，但内部仍然拆成两个前端应用：

```text
主页面 index.html
├─ 生活 / 目标 / 复盘 / 财务 / 商城 / 设置
└─ 理财页：内联组件 <wealth-panel />（js/ui/wealth-panel.js）

本地 Node 服务 server.js
├─ 托管静态文件
├─ 提供 SQLite 数据 API
└─ 把财务与月度报告写入本机 Obsidian 文件
```

项目刻意不使用打包工具和 npm 运行时依赖。浏览器直接加载本地 Vue 文件和项目脚本；Node 只使用内置模块与 Node 22 的 `node:sqlite`。

## 从 `启动生活系统.bat` 启动

双击 `启动生活系统.bat` 时，流程如下：

1. 切换当前目录到项目根目录。
2. 尝试运行 `tools/fetch_wealth_market.py`，刷新理财行情；Python 不存在或抓取超时不会阻止主应用启动。
3. 运行 `node server.js`。
4. `server.js` 创建 `LifeDb`，打开 `db/life-system.db`，建立表并执行缺列迁移。
5. Node HTTP 服务监听 `127.0.0.1:8848`；端口冲突时向后尝试少量端口。
6. Windows 下自动打开浏览器。

行情抓取是可选的输入更新，不是应用启动的前置条件。理财页也支持设置中手填数据。

## 浏览器加载主壳

访问 `/` 后，`server.js` 把请求映射到根目录的 `index.html`。HTML 先加载 CSS，再按依赖顺序加载脚本：

```text
logger
  ↓
Vue 运行时
  ↓
规则常量 → 纯函数引擎 → 农历工具 → 存储层
  ↓
积分 → 纪念日 → 报告 → 仪表盘
  ↓
模板 → life / finance / shop / anniversary / dashboard mixin
  ↓
app.js
```

最后一个脚本 `app.js` 不会立即挂载 Vue。它先执行 `Store.boot()`，确保数据库数据已经进入内存镜像，然后才执行 `Vue.createApp(App).mount("#app")`。因此页面第一次渲染读到的是正确的数据，而不是先显示 localStorage 再突然被数据库覆盖。

## `Store.boot()` 如何选择存储模式

```text
开始
 │
 ├─ 不是 http:，或浏览器没有 fetch？
 │      └─ local 模式：读写 localStorage
 │
 └─ http: + fetch 可用
        │
        ├─ GET /api/db/all 成功
        │      ├─ 数据灌入内存 cache
        │      ├─ 把旧 localStorage 数据以 onlyIfEmpty 导入数据库
        │      ├─ 必要时修复早期打卡值类型
        │      └─ db 模式
        │
        └─ 请求失败 → local 模式降级
```

主壳业务代码只调用 `Store.load()` 和 `Store.save()`，不需要知道当前是 SQLite 还是 localStorage。`save()` 先更新内存和 localStorage 镜像；在 db 模式下把集合标记为 dirty，400ms 后合并写入 `/api/db/{集合名}`。切后台、关闭页面和 10 秒兜底定时器会触发 flush。

## 服务端三类请求

| 请求 | 作用 | 示例 |
|---|---|---|
| 静态文件 | 托管唯一的前端（主壳 + 理财面板 + 测试页） | `GET /`、`GET /tests/test.html` |
| 数据库 API | 读取、整表替换、导入、统计和清理 | `GET /api/db/all`、`POST /api/db/habits` |
| 本地文件 API | 更新 Obsidian 月度文件 | `POST /api/finance/2026-10`、`POST /api/report/2026-10` |

静态文件服务只允许项目根目录（没有子应用白名单了）；数据库 API 只允许 `schema.js` 声明的集合；文件写入会检查月份格式、目录存在性和路径是否仍在目标目录内。

## 理财页的启动

理财**没有独立页面、没有 iframe**：主壳 `index.html` 自己加载理财的数据层，顺序接在 `js/domain/dashboard.js` 之后：

```text
js/core/wealth-rules-config.js → js/domain/wealth-engine.js
    → js/data/wealth-store.js → js/data/wealth-market.js → js/data/wealth-loader.js
    → js/data/wealth-seed.js
```

UI 层是 `js/ui/wealth-panel.js`（`window.WealthPanel`，模板 `TPL.wealthPanel`），排在 `js/ui/app.js` 之前加载，由主壳 `App.components` 注册。切到 `page==='wealth'` 时渲染 `<wealth-panel />`，离开即卸载。

理财面板只使用 localStorage 的 `wd_*` 键，例如 `wd_settings`、`wd_positions` 和 `wd_trades`；主壳使用 `ls_*` 键，两者不会互相覆盖。样式在 `css/wealth.css`，全部规则作用域在 `.wd-page` 下，因此与主壳同名的 `card / btn / tbl / topbar` 等类不会互相污染。

## 学习检查题

1. 为什么 `app.js` 要等待 `Store.boot()` 后再挂载？
2. 服务不可用时，为什么页面仍然可以使用？哪些功能会变成下载或不可用？
3. 理财面板为什么做成子组件，而不是把它那套 data 直接并进主壳？
4. 一次打卡保存最终会经过哪些对象和接口？

阅读下一篇《目录与模块导览》时，带着这四个问题去定位对应源码。
