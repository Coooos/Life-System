# 理财模块内联方案（wealth 融入主壳，不再独立存在）

> 目标一句话：**wealth 从「iframe 里另一个 Vue 应用」变成「主壳里的一个子组件」。**
> 一个 Vue 实例、一套样式、一套主题，数据口径不变（仍走 `wd_*` localStorage）。

---

## 一、现状（动手前的事实）

| 层 | 现在怎么跑 |
|---|---|
| 入口 | `wealth/index.html` 是完整 HTML 页，自己 `Vue.createApp().mount("#app")` |
| 挂载 | 主壳 `js/ui/app-templates.js` 的 `T.wealth` 用 `<iframe src="wealth/index.html">` 嵌入 |
| 高度 | `js/ui/app.js` 的 `wdH` + `_ensureWdFit()` 用 ResizeObserver 读 iframe 内 `body.scrollHeight` 猜高度 |
| 主题 | 主壳 `applyTheme()` 通过 `postMessage({type:'life-system-theme'})` 推给 iframe；wealth 页面自己监听 message |
| Vue | 两份 `vue.global.prod.js`（主壳 `lib/` 一份，`wealth/lib/` 一份） |
| 样式 | `wealth/css/style.css` 独立一套，135 个类名，其中 **26 个与主应用完全重名**：`card / card-head(近) / btn / btn-sm / btn-danger / btn-ghost / badge / tbl / muted / topbar / stat / pos / neg / on / dim / active / env-green / env-yellow / env-orange / env-red / confirm-* / score-* / sf-row` |
| 数据 | `wealth/js/wealth-store.js` 读写 `wd_*`，与主壳 `ls_*` / SQLite 互不相干 |
| 引擎 | `wealth/js/wealth-rules-config.js`、`wealth-engine.js`、`data-loader.js`、`data.js`、`seed-data.js`、`scripts/fetch_data.py` |

**结论**：直接搬进来会出两类事故 —— ①同名类互相污染（改财富页会把主应用的任务/财务/商城卡片一起改坏）；②两份 Vue 实例、两套字段（`settings` 在主壳是主题设置、在 wealth 是仓位参数），合并成一个实例必然打架。

所以走「**子组件 + 样式作用域**」，不走「把 wealth 的 data 塞进主壳 data」。

---

## 二、目标架构

```
index.html
 ├─ css/style.css            （主壳样式，不动）
 ├─ css/wealth.css           （新增：原 wealth 样式，全部作用域到 .wd-page）
 ├─ js/ui/app-templates.js   （T.wealth 改为挂载点；新增 T.wealthPanel）
 ├─ js/ui/wealth-panel.js    （新增：window.WealthPanel 组件）
 └─ js/ui/app.js             （components 注册 WealthPanel；删 iframe/测高/消息桥接）
```

- `page === 'wealth'` 时渲染 `<section class="wd-page-host"><wealth-panel/></section>`
- 组件自己持有 `tab / settings / positions / trades / scores / meta / manual / msg / err`，**与主壳同名字段零冲突**（组件内独立作用域）
- 主题靠 CSS 变量天然继承：主壳 `html[data-theme]` 一变，`.wd-page` 内的 `--card/--text/--accent` 跟着变，**不再需要 postMessage**
- 高度自适应不需要了：组件是普通 DOM，撑开父容器

---

## 三、执行步骤（8 步，每步可单独验证）

### 第 1 步 · 抽组件
- 新建 `js/ui/wealth-panel.js`，`window.WealthPanel = { name:'WealthPanel', data, computed, methods, watch, template: window.TPL.wealthPanel }`
- 内容从 `wealth/js/app.js` 原样迁移（data/computed/methods/watch 四块不动，字段名不改）
- 拆掉：`app.mount("#app")`、`location.hash` 取 tab、`storage` / `message` 主题监听、`applyTheme()`
- 把模块尾部的两段副作用收进 `mounted()`：①seed 首次载入兜底 ②每日定投自动记一笔；`app._instance.ctx.reloadAll()` 改成 `this.reloadAll()`

### 第 2 步 · 抽模板
- `app-templates.js` 新增 `T.wealthPanel` = `wealth/index.html` 中 `<div id="app">` 的**内部内容**（topbar / wd-msg / tabs / main.content 三段 / 确认弹层）
- 根节点包成 `<div class="wd-page">`（组件单根约束）
- 模板内所有 `{{ }}`、`v-if`、`v-for`、`:class` 引用保持原样（字段没改名）

### 第 3 步 · 换壳 + 拆 iframe 机制
- `T.wealth` 改成：
  ```html
  <section v-if="page==='wealth'" class="wd-page-host"><wealth-panel/></section>
  ```
- `js/ui/app.js`：加 `components: { WealthPanel: window.WealthPanel }`
- 删：`wealthLoaded`、`wdH`、`_ensureWdFit()`、`fitWd`、`_wdFitOn/_wdRO/_wdTimer`、`syncWealthTheme()`、`applyTheme()` 里的 `postMessage` 分支、`goPage` 的 wealth 分支

### 第 4 步 · 样式作用域化（风险最高的一步）
- 新建 `css/wealth.css`，由 `wealth/css/style.css` 机械改写：
  - `:root {...}` → `.wd-page {...}`（变量收进财页局部作用域）
  - `body {...}` → `.wd-page {...}`（**去掉**背景渐变与 `min-height` 相关注释块，背景交给主壳卡片）
  - `#app {...}` → `.wd-page {...}`（去掉 `max-width:1080px; margin:auto`，宽度跟主壳内容区）
  - `* { box-sizing... }` 删除（主壳已有全局）
  - 其余每条选择器前缀 `.wd-page `（后代选择器，特异性 0,2,0 稳压主壳的 0,1,0 同名类）
- 改写后用脚本校验：财富样式里每条规则都带 `.wd-page`，且不再出现裸 `body` / `#app` / `:root`

### 第 5 步 · 脚本接线
- `index.html` 在 `js/ui/app-templates.js` **之前**按序引入：
  ```
  wealth/js/wealth-rules-config.js
  wealth/js/wealth-engine.js
  wealth/js/wealth-store.js
  wealth/data.js
  wealth/js/data-loader.js
  wealth/seed-data.js
  ```
- 之后引入 `js/ui/wealth-panel.js`，再 `js/ui/app.js`
- 删 `wealth/lib/` 引用（主壳已有 vue）
- 保留 `wealth/` 目录整体：`scripts/fetch_data.py` 仍写 `wealth/data.js`，`server.js` 的 `/wealth/` 白名单继续有效，不受影响

### 第 6 步 · 视觉收口
- `.tabs`（仪表盘 / 评分台账 / 设置）→ 复用主壳 `seg-tabs` 视觉（同一个圆角分段控件），保留财富页自己的 `.wd-tabs`
- `.topbar` 压成一行页内工具条：行情时间 + 数据待更新徽标 + 总资产 + 环境切换；不再有 body 级外边距
- 卡片圆角 / 阴影 / 字号对齐主壳 v5（`.card` 已在 `.wd-page` 内重定义，视觉可直接调）

### 第 7 步 · 测试改口
- `tests/template.test.js`：
  - 「理财 iframe `wealth/index.html`」→「理财组件 `wealth-panel`」
  - 删「`@load="syncWealthTheme"`」「`THEME_MESSAGE` 桥接」两条断言
  - 新增：`T.full` 中不再出现 `iframe`；`T.wealthPanel` 存在且长度 > 0；`css/wealth.css` 每条规则都带 `.wd-page`
- `tests/wealth-browser.html` 保持引擎自检（只依赖 rules-config + wealth-engine，不依赖 index.html），路径不变
- `tests/verify-split.mjs` 若校验 app.js 拆分完整性，需把 `wealth-panel.js` 纳入白名单

### 第 8 步 · 文档与知识库
- `README.md`：存储位置段（删除「理财子页 iframe」相关表述）、目录段、自检段
- `docs/ARCHITECTURE.md`：模块边界与加载顺序
- `.Agent/knowledge/knowledge.md`：§1.2（wealth 内部 tab 迁到组件）、§1.4（目录结构）、§4（wealth 子应用 → wealth 组件）
- 按 `.Agent/skills/skills.md` 的提交规范提交（git 根在上一级 `Tools/`，路径前缀 `life-system/`）

---

## 四、验收清单（逐条点，不靠"看起来正常"）

1. 侧边栏点「理财」→ 页面内**没有 iframe**，浏览器只有一个 Vue 实例
2. 切深/浅色 → 理财页**立即**跟着变（不经过 postMessage）
3. 三个 tab（仪表盘 / 评分台账 / 设置）切换正常，内容与改造前一致
4. 环境切换（绿/黄/橙/红）生效；总仓位上限数字与持仓占比随之变化
5. 持仓新增/删除、成本修改、交易流水新增/删除、自定义确认弹窗（overlay + modal）正常
6. 设置项（目标总仓位 / 可用资金 / 每日定投）改完刷新页面仍保留（`wd_*` 持久化）
7. 每日定投在当天首次打开时自动记一笔，同日不重复
8. **主应用其它页未被污染**：任务卡、财务卡、商城卡的 `.card / .btn / .badge / .tbl` 外观与改造前逐像素一致
9. `file://` 双击打开（无本地服务）时，理财页仍可用（localStorage 降级）
10. `node tests/run-all.js` 全绿；重启 8848 上的 node 进程后再验（避免打到旧进程）

---

## 五、风险与规避

| 风险 | 规避 |
|---|---|
| 26 个同名类污染主应用 | 财富样式 100% `.wd-page` 前缀；改写后脚本校验 + 验收第 8 条人工比对 |
| 主壳 `settings` 与财富 `settings` 撞名 | 用子组件（独立 data 作用域），不改名、不合并 |
| `data.js` / `seed-data.js` 的全局 `MARKET_DATA` / `SEED_DATA` 与主壳撞名 | 已查：主壳无同名全局；接线时保持引入顺序 |
| 确认弹窗 z-index 被主壳弹层压住 | 弹层规则放进 `.wd-page` 内，并把 overlay 提到主壳 modal 之上 |
| 模板字符串嵌套出错（`T.full` 里拼组件标签） | 组件模板单独放 `T.wealthPanel`，**不**拼进 `T.full` |
| 高度自适应消失后底部留白/滚动条 | 组件为普通 DOM，父容器 `wd-page-host` 不设固定高度 |

---

## 六、明确不做（scope 边界）

- ❌ 不把财富数据迁进 SQLite（继续 `wd_*` localStorage）
- ❌ 不改 wealth 的规则数字、引擎算法、抓数脚本
- ❌ 不删 `wealth/` 目录、不删 `wealth/scripts/fetch_data.py`
- ⏸ `wealth/index.html` 暂时保留不删。内联验收通过后，是否归档到 `archive/` 需要你点头（涉及删/移你的文件）

---

## 七、工作量

| 步骤 | 预估 |
|---|---|
| 1–3 抽组件 + 换壳 | 主要工作量，模板 ~360 行搬迁 + 组件装配 |
| 4 样式作用域化 | 机械改写 + 校验脚本，最容易出视觉回归 |
| 5–7 接线 + 视觉 + 测试 | 半天内的收尾 |
| 8 文档 | 半小时 |

合计约半天到一天。第 4 步做完就先看一眼页面，再往下走。
