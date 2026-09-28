# Experience · 失败经验库

> 记录本项目中真实踩过的坑：现象、根因、修复、防再犯的规则。
> 每条经验来自实际代码、测试断言或提交历史（标注出处），新经验按模板追加。
> 规则：**宁可多记一条，不可丢一条**；修复方式比现象更重要。

---

## 记录模板（新增时复制）

```markdown
## [YYYY-MM-DD] 一句话标题
- 场景：
- 现象 / 失败：
- 根因：
- 修复：
- 防再犯（写进哪里 / 什么规则）：
- 涉及文件：
```

---

## 经验库

### [2026-09] ISO 周跨年归属错误（2025-12-31 属于 2026-W01）
- **场景**：周复盘按 ISO-8601 周聚合，跨年日期归属错误会导致周评分错乱。
- **现象 / 失败**：直觉上 12-31 属于 2025 年第 53 周，但 ISO 标准中它属于 2026 年第一周。
- **根因**：ISO-8601 以「周四所在周」定归属；直接按日期取周数会跨年错位。
- **修复**：`engine.isoWeekKey` 先把日期移到本周周四（`+4-dayNum`），再用 UTC 计算避免本地时区/夏令时干扰；`mondayOfWeek` 用「1月4日所在周」推算，周一 = 周四 - 3。
- **防再犯**：已在 `engine.test.js` 固化断言：`isoWeekKey(2025,12,31) === "2026-W01"`、`shiftWeek("2026-W01",-1) === "2025-W52"`。改日期逻辑必须跑这组测试。
- **涉及文件**：`js/engine.js`、`engine.test.js`

### [2026-09] Node 服务路径穿越风险（同步 Obsidian 时）
- **场景**：`POST /api/finance/{ym}` 接收用户传入的目录路径。
- **现象 / 失败**：若不做校验，`path.join` 可能拼出目标目录之外的文件（如 `../xxx`），导致误读/误写任意 Markdown。
- **根因**：用户输入路径 + `path.join` 未约束在 base 内。
- **修复**：`monthFile()` 强制 `path.normalize(f).startsWith(base)` 且要求月份严格匹配 `/^\d{4}-\d{2}$/`；静态服务同样校验 `full.startsWith(base + sep)`，越界返回 403。
- **防再犯**：新增任何「用户输入路径 + 文件读写」接口，第一件事做 base 前缀校验。
- **涉及文件**：`server.js`（`monthFile` / `serveStatic`）

### [2026-09] 老数据收入分类「收入」导致口径分裂
- **场景**：早期版本收入分类写死为「收入」，后期收入有了独立分类（工资/奖金/...）。
- **现象 / 失败**：老数据同步到 Obsidian 后分类显示为「收入」，与新数据的分类统计对不上，两处代码容易各写各的判断。
- **根因**：兼容逻辑散落，前端 `engine.financeStats` 与后端 `server.updateMd` 各自实现「老数据归入其他」。
- **修复**：两端统一口径：`category !== "收入" ? category : "其他"`；REQUIREMENTS.md 明确记录兼容行为。
- **防再犯**：改数据兼容逻辑时，前端 engine 与后端 server 必须同步改，并加注释互指（"与前端 engine 口径一致"）。
- **涉及文件**：`js/engine.js`、`server.js`

### [2026-09] Obsidian 同步小节的版本升级替换
- **场景**：旧版同步小节标题为「生活系统流水汇总」，新版改为「生活系统同步」。
- **现象 / 失败**：简单按标题查找替换会留下旧小节残留或把用户手写内容一并替换。
- **根因**：小节的边界（向上找 `##` 标题、向下找下一个 `##` 或文末）没想清楚。
- **修复**：`updateMd` 定位标题行后，向上回退到小节级标题，向下扫到下一个 `##` 或末尾，整段 `splice` 替换；兼容两种标题正则 `/生活系统(流水汇总|同步)/`。
- **防再犯**：同步类写盘逻辑必须做「整段替换 + 边界扫描」，并用 test.html / 手工样例验证旧格式升级。
- **涉及文件**：`server.js`（`updateMd`）

### [2026-09] 端口被占用导致启动失败
- **场景**：`node server.js` 启动时 8848 端口被其他进程占用。
- **现象 / 失败**：直接报 EADDRINUSE 退出，用户以为程序坏了。
- **根因**：未处理端口冲突。
- **修复**：`server.on("error")` 捕获 `EADDRINUSE` 后自动 `listen(port+1)`，最多递进 5 次；全部占用才报错提示。
- **防再犯**：本地服务都要考虑端口冲突自动递进。
- **涉及文件**：`server.js`（`listen`）

### [2026-09] localStorage 解析失败导致整页崩溃风险
- **场景**：隐私模式 / 数据损坏 / 手动改过 localStorage。
- **现象 / 失败**：`JSON.parse` 抛异常，应用层未捕获时整个页面白屏。
- **根因**：store 读档缺少 try/catch 兜底。
- **修复**：`Store.load` 捕获异常 → `Logger.warn` → 回退默认值；`settings` 做结构合并，新字段自动补默认。
- **防再犯**：所有 localStorage 读操作必须可回退；Logger 记录原因便于排查。
- **涉及文件**：`js/store.js`

### [2026-09] file:// 直开时 iframe 跨域高度自适应失效
- **场景**：不启动 node 服务，直接双击 index.html 使用。
- **现象 / 失败**：理财 iframe 高度固定 900px，内容可能被截断/留白；`fitWd()` 读不到 `iframe.contentDocument`。
- **根因**：`file://` 非同源，跨域读 iframe DOM 被浏览器禁止。
- **修复**：`fitWd` 内 try/catch，失败保持默认高度 900px；功能不受影响（README 说明主功能可直开，Obsidian 同步需本地服务）。
- **防再犯**：涉及 iframe 跨域读取时，先判断协议；`hasServer = location.protocol === "http:"`。
- **涉及文件**：`js/app.js`（`goPage` / `fitWd`）

### [2026-09] 理财 iframe 高度轮询未清理导致资源泄漏
- **场景**：进入理财页后切换回生活页。
- **现象 / 失败**：`setInterval(fitWd, 500)` 不清理，持续空转读 DOM。
- **根因**：懒加载挂载后忘记在离开页时停止轮询。
- **修复**：`goPage` 离开 wealth 时 `clearInterval`；进入时若未加载才挂载（`wealthLoaded` 标记）。
- **防再犯**：凡 setInterval/setTimeout 驱动 UI 的，必须配对 clear；Vue 组件卸载钩子中清理。
- **涉及文件**：`js/app.js`

### [2026-09] 周评分星数×2 存储导致口径混乱
- **场景**：UI 显示 1-5 星，存储按 0-10 分。
- **现象 / 失败**：多处代码直接读星数，评分计算与展示不一致。
- **根因**：展示值与存储值未统一换算。
- **修复**：明确「内部按星数×2 存 0-10」，`weekScores` 值域 0-10，展示层再换算；engine 评分全走 0-10 口径。
- **防再犯**：评分类数据定死存储值域，UI 换算只允许发生在展示层。
- **涉及文件**：`js/engine.js`、`js/app.js`

### [2026-09] 旧网页版 v1 数据迁移键名不对齐
- **场景**：用户从网页版 v1 迁移到 v2。
- **现象 / 失败**：键名假设不一致时迁移后数据丢失或错位。
- **根因**：旧版结构未核实就写映射。
- **修复**：`migrateFromV1` 显式维护键名映射表（`habits→habits` 等），settings 只迁移存在的字段，并打 `migratedFromV1/migratedAt` 标记。
- **防再犯**：任何迁移必须保留源数据不删（迁移不改旧 key），可追溯。
- **涉及文件**：`js/store.js`

### [2026-09] 一处括号不匹配导致整页白屏（SyntaxError）
- **场景**：v3 重写 app.js 后浏览器打开，只剩背景色、Vue 完全不渲染。
- **现象 / 失败**：控制台 `Uncaught SyntaxError: missing ) after argument list`；该语法错误使后续所有脚本中断，#app 为空。
- **根因**：`flashErr` 中 `setTimeout(() => (this.err = null), 4000;` 少了 setTimeout 的右括号（应为 `4000);`）；重写后没先做语法检查就刷新。
- **修复**：补全括号；用 `node --check js/*.js` 一次性定位（浏览器只报笼统信息、不带文件，node --check 直接给行号）。
- **防再犯**：改 / 写任何 js，刷新前先 `node --check`；大文件重写后把 `node --check` 列为必做第一步。
- **涉及文件**：`js/app.js`

### [2026-09] 新建习惯会把本月历史日期全标红 ×（待优化）
- **场景**：月中新建一个习惯，回头看本月热力图。
- **现象 / 失败**：本月 1 号到建习惯前一天的格子全部显示红色 ×（"过期没打自动显示 ×"），一整片红，体验差、也不公平。
- **根因**：习惯没有「生效起始日期」，统计与缺失标记默认追溯到本月 1 号。
- **建议修复（未做）**：习惯加 `createdAt`，habitScore / 热力图缺失标记只对 `createdAt` 之后的日期生效；之前日期显示「无」而非 ×。
- **影响**：不扣分（积分只奖不罚），但会拉低本月习惯培养度与全勤判定；月度只结算上月，故不影响已结算月份。
- **涉及文件**：`js/engine.js`（habitScore/热力图）、`js/app-life.mixin.js`（addHabit 补 createdAt）

### [2026-09] 浏览器自动化两点：生产 Vue 实例不可直调、find 结果勿直接打印
- **场景**：用 browser-use（computer_use_tool plane=bu）做端到端实测，想跳过 UI 直接切页 / 读状态。
- **现象 / 失败**：①`document.querySelector('#app').__vue_app__._instance` 在 `lib/vue.global.prod.js` 生产构建下为 `null`，读 `.proxy` 报 TypeError，无法用 JS 直接调 `goPage` 等方法。②`bu.find("积分商城")` 的返回里含 emoji（◎）代理对，直接 `print` 触发 `PY_UNICODE_ENCODE_ERROR: surrogates not allowed`，整个 cell 失败。
- **根因**：生产构建不暴露内部实例；观测结果文本可能含未配对代理对，envelope 做 utf-8 编码时崩溃。
- **修复 / 规避**：①切页/点按钮一律走真实 UI（窄屏先 `click_xy` 点 ☰ 开抽屉，再点侧边栏项），或用 `bu.js` 执行 `[...document.querySelectorAll('.sb-item')].find(x=>x.textContent.includes('积分商城')).click()` 这种 DOM 点击，不依赖 Vue 实例。②读数据用 `bu.js` 返回纯 ASCII 的 `JSON.stringify` 数字结果，不要 `print(find()/snapshot())` 原始对象。
- **防再犯**：浏览器实测脚本默认不打印可能含 emoji 的观测原文；需要断言就用 JS 读 localStorage / 文本并只回传数字、ASCII 字段。
- **涉及文件**：测试流程（非项目代码）；被测页 `index.html`、`js/app-shop.mixin.js`

---

## 复盘规则

1. **写代码时发现坑 → 当场记一条**（不必等出事故）。
2. **测试断言就是经验固化**：能写成断言的坑（如 ISO 周）必须写进 `engine.test.js`。
3. **跨端口径（前端/后端/文档）**：涉及分类、值域、兼容的改动，检查三处是否同步。
4. **每季度回顾一次**：过时经验标注「已过时」，保留但不误导。
