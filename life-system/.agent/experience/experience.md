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

### [2026-09-28] 写文件时混进 NUL 字节，字符串拼接「明明相等却匹配不上」
- **场景**：`db/index.js` 里用 `seen.add(o + " " + i)` 收集复合键，再与读库得到的 `r.habit_id + " " + r.ymd` 比对，判定哪些行该软删。
- **现象 / 失败**：3 条打卡写入后立刻被判定为「本次没带上」全部软删，只剩 1 条存活。打印出来看两个字符串一模一样。
- **根因**：写文件时那个空格位置实际写入的是 **NUL 字节 `\x00`**（`seen` 里是 `"h1\u00002026-09-01"`），肉眼和打印都看不出来，`Set.has()` 自然不命中。
- **修复**：`python -c "b=open(f,'rb').read(); print(b.count(b'\x00'))"` 定位，替换成普通空格。**顺手全项目扫了一遍**（js/css/html），确认无残留。
- **防再犯**：字符串拼接做「键」时，分隔符用不可能出现在 id 里的可见字符；遇到「看起来相等却匹配不上」优先怀疑不可见字符。批量写文件后扫 NUL 是低成本保险。
- **涉及文件**：`db/index.js`

### [2026-09-28] SQL 绑定参数个数与占位符不一致 → 静默影响 0 行
- **场景**：`UPDATE t SET deleted_at=?, updated_at=? WHERE id IN (?)`。
- **现象 / 失败**：`softDelete()` 返回 `softDeleted: 0`，级联看起来「没生效」，但**不报错**。调了一轮才发现。
- **根因**：SQL 里 `SET` 有两个 `?` 占位符，`run(ts, ...ids)` 只传了一个 ts——第二个 `?` 绑到了 id，第三个 `?` 没参数。SQLite 静默按「无匹配」处理。
- **修复**：改成 `run(ts, ts, ...ids)`。
- **防再犯**：**任何 `UPDATE ... SET a=?, b=?` 都要数一遍 `?` 个数**；写完立刻用返回的 `changes` 做断言验证，不要只看「没报错」。
- **涉及文件**：`db/index.js`（`softDelete` / `_softDeleteMissing`）

### [2026-09-28] purge 用 `<` 比较，同一秒内软删的行永远清不掉
- **场景**：`purge(0)` 清理刚软删的测试数据。
- **现象 / 失败**：`deleted` 计数是 2，但 `purge(0)` 返回空对象——数据清不掉。
- **根因**：`days=0` 时 cutoff 就是当下，而 `deleted_at` 也在同一秒；`deleted_at < cutoff` 为 false。
- **修复**：改成 `<=`。
- **防再犯**：时间窗口的边界一律想清楚开闭；「立刻清理」这类语义用 `<=` 而不是 `<`。
- **涉及文件**：`db/index.js`（`purge`）

### [2026-09-28] db 模式下 settings 读回空对象，默认维度/分类全丢
- **场景**：接上 SQLite 后首次打开设置弹窗。
- **现象 / 失败**：`settings` 表是空的，`Store.load('settings')` 返回 `{}`，`settings.weekDims` 为 undefined，周评分维度渲染不出来。
- **根因**：原来的默认值合并逻辑写在 `readLocal()` 里，只覆盖 localStorage 路径；db 路径读回来直接用了原始值。
- **修复**：抽出 `mergeSettings(v)`，**无论数据来自 localStorage 还是数据库一律补默认值**，`load()` 统一调用。
- **防再犯**：「补默认值」这类归一化必须放在**读取的唯一出口**上，不能分散在各个数据源的分支里。
- **涉及文件**：`js/store.js`

### [2026-09-28] 旧 node 服务占着端口，新服务静默起在下一个端口
- **场景**：改完 `server.js` 重启，curl 8848 一直返回旧行为（`{"ok":false,"msg":"unknown api"}`）。
- **现象 / 失败**：新加的 `/api/db/*` 全部 404，但服务明明「启动成功」。
- **根因**：上一个 `node server.js` 进程没杀掉占着 8848；`server.js` 的 EADDRINUSE 处理会**自动递进到 8849**，日志里那行「已启动 http://127.0.0.1:8849」被我一堆 warning 冲掉了没看见。于是 curl 打的一直是旧进程。
- **修复**：`netstat -ano | grep 8848` 找到 PID，`Stop-Process -Force` 杀掉后重启。
- **防再犯**：**改服务端代码后调试前，先确认端口上的进程是新的**；日志被 warning 淹没时用 `netstat` 交叉验证，别只看「启动成功」字样。
- **涉及文件**：`server.js`（与既有「端口被占用」条目互补：那条是用户视角的启动失败，这条是开发者视角的打到旧进程）

### [2026-09-28] 上架新默认商品，老用户永远看不到
- **场景**：给积分商城新增两个默认奖励。
- **现象 / 失败**：`DEFAULT_ITEMS` 加了，但已有商品的用户刷新后商城毫无变化。
- **根因**：`ensureDefaultItems()` 只在商城**为空**时才预置默认清单；已有商品时只补 emoji/cat 字段，从不追加新商品。
- **修复**：抽出纯函数 `Points.mergeDefaultItems(items)`——补字段 + 按 id 追加缺失的默认项，**不覆盖用户改过的 name/cost**，自定义商品保留；mixin 只在结果真变化时才落库（避免每次进商城都写一次库）。补了 8 条单测（补齐/幂等/不覆盖/自定义保留）。
- **防再犯**：「默认清单」类数据要有**增量补齐**语义，不能只在空态初始化；能写成纯函数就写，方便单测。
- **涉及文件**：`js/points.js`、`js/app-shop.mixin.js`、`tests/points.test.js`

### [2026-09] 浏览器自动化两点：生产 Vue 实例不可直调、find 结果勿直接打印
- **场景**：用 browser-use（computer_use_tool plane=bu）做端到端实测，想跳过 UI 直接切页 / 读状态。
- **现象 / 失败**：①`document.querySelector('#app').__vue_app__._instance` 在 `lib/vue.global.prod.js` 生产构建下为 `null`，读 `.proxy` 报 TypeError，无法用 JS 直接调 `goPage` 等方法。②`bu.find("积分商城")` 的返回里含 emoji（◎）代理对，直接 `print` 触发 `PY_UNICODE_ENCODE_ERROR: surrogates not allowed`，整个 cell 失败。
- **根因**：生产构建不暴露内部实例；观测结果文本可能含未配对代理对，envelope 做 utf-8 编码时崩溃。
- **修复 / 规避**：①切页/点按钮一律走真实 UI（窄屏先 `click_xy` 点 ☰ 开抽屉，再点侧边栏项），或用 `bu.js` 执行 `[...document.querySelectorAll('.sb-item')].find(x=>x.textContent.includes('积分商城')).click()` 这种 DOM 点击，不依赖 Vue 实例。②读数据用 `bu.js` 返回纯 ASCII 的 `JSON.stringify` 数字结果，不要 `print(find()/snapshot())` 原始对象。
- **防再犯**：浏览器实测脚本默认不打印可能含 emoji 的观测原文；需要断言就用 JS 读 localStorage / 文本并只回传数字、ASCII 字段。
- **涉及文件**：测试流程（非项目代码）；被测页 `index.html`、`js/app-shop.mixin.js`

### [2026-09-29] 数据层把布尔值当数字存，让全部打卡判定失效
- **场景**：给 `habit_logs` 建表时把 `value` 定义成 `INTEGER`，nested 集合写入统一做 `Number(v) || 0`。
- **现象 / 失败**：界面上打卡热力图**一整片红 ×**、连续天数 0、习惯培养度 0.0、月评分偏低。数据行数看着正常，一眼看不出是数据问题。
- **根因**：打卡的值域是 `true / "done" / "miss"`，而 `Number(true) = 1`、`Number("miss") = NaN → 0`。读回来是 `1/0`，而判定是**严格相等** `isDoneVal(v) => v === true`、`isMissVal(v) => v === "miss"` —— `1 === true` 为 false，全部判定落空。**数字和布尔混进同一列，语义就被悄悄抹掉了。**
- **修复**：nested 的值统一用 `JSON.stringify` 写入、读时 `JSON.parse`，类型往返保真（`true→true`、`"miss"→"miss"`、数字 `8→8`）；`habit_logs.value` 列改为 `TEXT`。旧库兼容：读回时 `1` 还原为 `true`（`0` 分不清是空还是 miss，保持 0）。另加一次性修复：用 localStorage 镜像整表覆盖写回（镜像里是正确值），打标记只跑一次。
- **防再犯**：**建表时先确认字段的值域，再选列类型**；只要值域里可能出现布尔 / 字符串 / 枚举，一律存 TEXT 或 JSON 编码，绝不做 `Number()` 强转。凡是"判定用严格相等"的字段，写入前必须验证往返类型不变——`tests/db.test.js` 已固化 `true/"miss"/"done"` 三条往返断言。
- **涉及文件**：`db/schema.js`、`db/index.js`、`js/store.js`、`tests/db.test.js`

### [2026-09-29] flex 子项没给 flex:1，进度条宽度塌缩成 0
- **场景**：财务页「支出分类 / 收入来源」的占比条。
- **现象 / 失败**：分类名和金额都在，**中间的条完全看不见**，页面看着像只是两列文字。
- **根因**：模板里写的是 `<div class="progress">`，但 CSS 只给 `.bar-row .bar { flex: 1 }` 定义了伸展——`.progress` 自己是 `height:9px` 没有 flex，作为 flex 子项宽度由内容决定，而它的子元素 `<i>` 是百分比宽度 → 宽度 0。
- **修复**：补 `.bar-row .progress { flex: 1 }`。
- **防再犯**：模板里的类名要和 CSS 的**选择器路径**对得上；往 flex 行里塞新元素时，先确认它的伸展规则。`progress` 这类"自适应宽度"的组件，默认就该带 `flex: 1`。
- **涉及文件**：`css/style.css`

### [2026-09-29] iframe 里的子页面用 min-height:100vh，主壳高度再也收不回去
- **场景**：理财子应用以 iframe 嵌在主壳里，主壳用 ResizeObserver 读 `contentDocument.body.scrollHeight` 做高度自适应。
- **现象 / 失败**：进理财页后底部留一大片空白，内容只有 460px，iframe 却始终占满。
- **根因**：`wealth/css/style.css` 的 `body { min-height: 100vh }` —— 在 iframe 里 `100vh` 等于 **iframe 自身高度**，于是 `scrollHeight` 永远不小于当前高度，自适应只会越撑越大、永远收不回来，形成自锁。
- **修复**：去掉 `min-height: 100vh`，让 body 高度由内容决定。
- **防再犯**：**要被 iframe 嵌入的页面不要用 `vh` 单位做最小高度**（会与父级测量互相套娃）。要么用内容高度，要么由父级传高度进来。
- **涉及文件**：`wealth/css/style.css`

### [2026-09-29] 迁移函数读「已被覆盖的缓存」，等于自己覆盖自己
- **场景**：`store.boot()` 首次接上 SQLite 时，把 localStorage 历史数据灌进库。
- **现象 / 失败**：localStorage 里明明有数据，数据库却一直是空的，历史记录像是凭空消失。
- **根因**：boot 的顺序是「cache ← localStorage」→「cache ← /api/db/all（数据库数据，此时为空）」→ 调 `migrateLocalToDb()`，而它内部用 `load(k)` 读的是**内存镜像**，此刻镜像已是数据库的空数据 → 拿空数据去「导入」，自然什么也没进来。
- **修复**：迁移函数改为直接读 `readLocal(k)`（localStorage 原文），不经过镜像。
- **防再犯**：**迁移 / 备份类逻辑要明确数据来源，直接从原始存储读**，不要顺手用业务层的读方法——业务层的读方法可能已被其它流程污染。这类 bug 静默无报错，必须用真实数据端到端跑一次才能发现。
- **涉及文件**：`js/store.js`

### [2026-09-29] 给已有表加列：只改建表语句，旧库永远拿不到新列
- **场景**：给 `habits` 加 `archived` 列（习惯归档功能）。改了 `db/schema.js` 的 `TABLES` 建表 SQL 与 `COLLECTIONS.cols`，测试全绿——因为测试用的都是 `:memory:` 新建库。
- **现象 / 失败**：**测试全绿，用户本机必崩**。用户的 `db/life-system.db` 是早就存在的旧文件，建表语句是 `CREATE TABLE IF NOT EXISTS`，表已存在就整条跳过 → 表里没有 `archived` 列 → 之后所有 `INSERT` 直接报 `table habits has no column named archived`。
- **根因**：`CREATE TABLE IF NOT EXISTS` 对**已存在的表完全不起作用**。项目的结构定义「唯一来源」是 `schema.js`，但那只对**新建库**成立；对存量库没有任何迁移机制。
- **修复**：
  1. `schema.js` 新增 `COLUMN_UPGRADES` 迁移登记表（表名 → `[{col, ddl}]`），加列必须在此登记；
  2. `db/index.js` 新增 `ensureColumns()`：`PRAGMA table_info(table)` 查已有列，缺则 `ALTER TABLE ADD COLUMN`，open() 时自动跑，幂等，结果落在 `this.migrated`；
  3. 新列一律带默认值或允许 NULL（`archived INTEGER NOT NULL DEFAULT 0`），否则旧行违反 NOT NULL；
  4. 测试里**造一个真旧库**（按加列前的 DDL 建表 + 塞一行老数据）→ open() 断言 `migrated` 含该列 → 断言补列后**能写入且往返保真** → 再 open 一次断言不重复 ALTER。
- **防再犯**：**内存库测不出迁移问题**——凡是改表结构，测试必须包含「用旧结构造库 → 用新代码打开」。这也是本项目唯一一类「测试全绿但线上必崩」的改动，务必单独覆盖。
- **涉及文件**：`db/schema.js`、`db/index.js`、`tests/db.test.js`

### [2026-09-29] 开放「自由删除」前，先看有没有「自动补齐」逻辑在对冲
- **场景**：商城以前是固定 10 个只改不增删，要改成自由增删。
- **现象 / 失败**：加完删除按钮后，删掉「奶茶」刷新一下它又回来了。因为 `ensureDefaultItems` → `mergeDefaultItems` 会把「默认清单里有、本地没有」的商品追加回去——这是**上个月专门做的特性**（上新奖励老用户可见），此刻正好与删除对冲。
- **根因**：`mergeDefaultItems` 只认「默认清单」，不区分「从来没有过」和「用户主动删掉了」。同一个设计，站在「上架」视角是优点，站在「下架」视角就是 bug。
- **修复**：新增 `settings.shopRetired`（用户删掉的默认商品 id 数组）。`removeShopItem` 删默认商品时登记 id，`mergeDefaultItems(items, retired)` 跳过它们；再配一个「↺ 恢复默认」清空账本。第二参数可选，不传时行为与旧版一致（老调用方零改动）。
- **防再犯**：**加「删除」功能前，先搜一遍有没有会把它加回来的代码**（自动补齐、默认值注入、migrate）。语义上要能区分「从未存在」与「主动移除」，否则删了等于没删。凡是「有默认值的集合」，两个方向都要设计并各自写断言。
- **涉及文件**：`js/points.js`、`js/app-shop.mixin.js`、`js/store.js`、`tests/points.test.js`

### [2026-09-28] 下架默认商品不能只删默认清单
- **场景**：给商城上架了两个默认奖励后，用户要求去掉。
- **现象 / 失败**：只把 `DEFAULT_ITEMS` 里那两项删掉是不够的——老用户的商城**已经补齐过**，这两件会失去「默认商品」身份，被 `mergeDefaultItems` 当作**自定义商品原样保留**，永远删不掉。
- **根因**：`mergeDefaultItems` 只有「补 + 追加」两个方向，没有「移除」；而下架后 `DEFAULT_ITEMS` 里已无此 id，无从判断它曾是默认商品。
- **修复**：新增 `RETIRED_ITEMS` 常量保存**下架前的完整定义快照**；`mergeDefaultItems` 增加一步——命中下架列表且 `name/cost/emoji/cat/desc` 与快照逐字段一致（即用户没改过）才移除，**改过的一律保留**。返回 `{items, added, removed}`。
- **防再犯**：凡是「默认清单 + 自动补齐」的设计，都**必须同时设计下架/回收路径**，否则只能加不能减。清理数据时用与前端同一个纯函数跑，别手搓 id 列表。
- **涉及文件**：`js/points.js`、`tests/points.test.js`

### [2026-09-28] 拆分交织改动时，提交顺序必须让「每个提交都能跑通测试」
- **场景**：一次改动含 5 个主题（目录整理 / 去标语栏+UI / 新商品 / SQLite / 文档），按 SOP-6 要求拆成小提交且每个可独立回滚。
- **现象 / 失败**：第一次按「先结构后内容」排，C1（目录整理）提交后 `node tests/run-all.js` **红**——移动后的 `tests/points.test.js` 断言「默认商品 10 个」，而工作区 `js/points.js` 已是 12 个。结构提交把测试搬走了，实现还没跟上。
- **根因**：改动在同一批文件上交织（`js/app.js` 同时含「删 pageMeta」与「加数据库状态」；`css/style.css` 同时含 UI v4 与数据库区块样式）。只按文件粒度分组，必然出现「测试与它验证的实现不在同一提交」的错位。
- **修复**：
  1. **排序原则**：让每个提交里的「测试」与「它验证的实现」成对出现。最终顺序：目录整理 → 去标语栏+UI → 新商品 → SQLite → 文档。
  2. **交织文件构造中间版**：对 `js/app.js`、`js/app-templates.js`、`css/style.css`、`tests/run-all.js`，用脚本把「属于后续主题」的片段临时摘出，验证通过后提交，最后从备份恢复完整版。
  3. **验证手段**：C1 提交前把 `js/`、`css/`、`server.js` 临时 `git checkout HEAD --` 回退到旧版，使结构提交与旧实现自洽，跑绿后再恢复。
- **防再犯**：拆提交**前先备份全部改动文件**（这次漏了 `wealth/css/`，回退后只能靠重放变换规则恢复）；分步结束后逐文件 diff 校验与备份一致，防止文件被留在中间态；每提交一步跑一次全量测试。
- **涉及文件**：全项目（流程经验，非单点代码）

### [2026-10-01] 给 RULES.KEYS 加键却漏 defaults，store 启动即整页白屏
- **场景**：生日提醒需要一个「通知去重」缓存，随手把 `anniNotified` 加进了 `RULES.KEYS`，但 `store.js` 的 `defaults` 没有对应默认值。
- **现象 / 失败**：页面加载后 `#app` 完全空白，控制台 `Uncaught SyntaxError: "undefined" is not valid JSON at JSON.parse → clone → readLocal → boot forEach`，Vue 根本没挂载。
- **根因**：`readLocal` 在 localStorage 无值时 `return clone(defaults[key])`；键不在 defaults 里时 `clone(undefined)` = `JSON.parse(JSON.stringify(undefined))` = `JSON.parse(undefined)`，而 `JSON.parse(undefined)` 会把参数转成字符串 `"undefined"` 再解析 → 抛错。更糟的是外层 `catch` 里**又调了一次 `clone(defaults[key])`**，同样抛错，异常没被兜住直接中断 boot。
- **修复**：内部去重缓存不属于用户数据，移出 `KEYS`，改在 mixin 里用独立 localStorage 键（`ls_anniNotified`）+ try/catch 私有读写，不进 SQLite、不进备份。
- **防再犯**：① **往 `RULES.KEYS` 加一个键，就必须同步在 `store.js` defaults 给默认值、在 `db/schema.js` COLLECTIONS 给映射、在 validateDump 给校验**，三处成对；② 纯 UI 内部缓存（去重标记、临时态）不要进 KEYS；③ 新增数据键后先在浏览器空 localStorage 加载一次验证 boot。
- **涉及文件**：`js/rules-config.js`、`js/store.js`、`db/schema.js`、`js/app-anniversary.mixin.js`

### [2026-10-01] 农历闰月日期换算偏移：闰月在正常月之后，要补的是「正常月」天数
- **场景**：实现农历转公历 `lunar2solar`，求闰某月某一天的公历日期。
- **现象 / 失败**：2025 年闰六月初一算成 07-24，正确是 07-25，差一天；但正常月日期、春节中秋等全部正确。
- **根因**：闰月排在「正常 m 月」之后。算闰月日期时，偏移量要先补上整个**正常 m 月**的天数（2025 六月 30 天），初稿误补成了**闰月自身**天数（29 天），少 1 天。
- **修复**：闰月分支 `offset += monthDays(y,m)`（正常月天数），闰月日期上限才用 `leapDays(y)` 校验，两者用途不同不能混用。修复后用权威日期锁断言：闰六月初一 07-25、闰六月廿九（末日）08-22、七月初一 08-23 连续无缺。
- **防再犯**：农历算法必须依赖 1900-2100 历表、不能凭记忆；用国务院放假安排公布的春节 / 端午 / 中秋 / 除夕 + 闰月年（2025 闰六月）做成单测基准，闰月要同时验证「初一 / 末日 / 下一个正常月初一」连续性。
- **涉及文件**：`js/lunar.js`、`tests/anniversary.test.js`

### [2026-10-01] 浏览器自动化：切 v-if / v-for 状态后同一步读不到新 DOM（Vue 异步更新）
- **场景**：用 bu.js 点「公历 / 农历」分段按钮后，立刻在同一个同步脚本里查询刚由 `v-if` 渲染出的闰月勾选框、重建后的月日下拉。
- **现象 / 失败**：`querySelector('.anni-leap input')` 返回 null；对重渲染前的旧 select 赋值也不生效。
- **根因**：Vue 的 DOM 更新是异步（nextTick）的，触发响应式状态变化后，同一同步执行块内 DOM 还没 patch。
- **修复**：把「点切换」和「读 / 填新控件」拆到两次工具调用，中间 `sleep(.3)` 等渲染；v-model 控件用原生 value setter + 派发 `input`/`change` 事件赋值。生产构建 `__vueParentComponent` 拿不到可调用方法的 proxy（与既有经验一致），二次触发类验证改走真实按钮或确定性代码审查。
- **防再犯**：涉及 v-if 切换、v-for 重建的交互，一律「操作 → 等待 → 再读」两步；别在一个长 bu.js 里又改状态又读新节点。
- **涉及文件**：无代码改动（测试手段经验）

### [2026-10-01]【严重】浏览器端到端造数写进共享运行库，整表 replace 软删了用户真实数据
- **场景**：做月度仪表盘时在 `http://localhost:8848` 用 `Store.save(...)` 注入一套 9 月测试数据（习惯/打卡/目标/周评分/积分）做端到端验证。
- **现象 / 失败**：注入后用户真实的 3 个习惯、3 个九月目标、6 条积分流水被「删除」，周评分五维分数被覆盖。误以为 localhost 与用户日常的 127.0.0.1 是两套数据。
- **根因**：① `server.js` 的 `new LifeDb(path.join(__dirname,'db','life-system.db'))` 是**全局唯一文件，不区分浏览器源（localhost / 127.0.0.1 共用同一个 SQLite）**；浏览器源只隔离 localStorage，不隔离后端库。② `LifeDb.replace`（即 `Store.save` 在 db 模式的落点）是**整表替换**：upsert 本次行、把「本次没带上的旧存活行」全部软删并级联子表。我只传了测试 id，真实行因此被软删。③ 第一次打开看到 localStorage 几乎空（db 模式不在 localStorage 留 `ls_*` 镜像），误判「库是空的」，其实数据真相在后端。
- **修复**：软删可恢复——`LifeDb.restore(key, ids)` 复活并级联复活子行；测试行按 id 用 SQL 物理删（`DELETE FROM habits WHERE id IN ('h1','h2')`，外键 `ON DELETE CASCADE` 连带 `habit_logs`）。逐表 dump（含 `deleted_at IS NOT NULL`）核对真实行/测试行后：复活 3 习惯 + 3 目标 + 6 积分，物理删 h1/h2 及其 45 条打卡、g1–g4、t0–t58、week_scores 的 d1–d5。**唯一不可恢复的损失**：week_scores 中文维度行被第二次同 id upsert 覆盖了 value（覆盖不是软删，旧值不留），又无污染前备份/本地镜像/导出文件，只能清空这 4 周五维分（文字周总结完好，可据文字重打）。
- **防再犯（硬规则）**：
  1. 浏览器端到端**绝不往运行库造数**。用 `new LifeDb(':memory:')`、临时 db 副本，或 `file://` 独立源；要起服务就复制一份 `db/*.db` 到临时路径并让服务指向它。
  2. 造数前先 `GET /api/db/stats` 或 dump 确认库是否为空；**localStorage 空 ≠ 后端库空**（db 模式以 SQLite 为真相）。
  3. 动库前先复制备份 `db/life-system.db`。
  4. 万一污染：先 `restore` 复活软删行，再按测试 id 精确物理删，**不要用 `purge(0)` 全清**（会连用户主动删的软删行一起删）。
  5. 理财 `wd_*` 在浏览器 localStorage（不经 Store/db），与生活库分离，清理时切勿误删 127.0.0.1 源。
- **涉及文件**：`db/index.js`（replace/restore/softDelete）、`db/schema.js`（CASCADES）、`server.js`（唯一 DB 路径）

### [2026-10-01] weekScores 维度键是中文（健康/学习工作/情绪/社交/财务），造数用 d1..d5 会读不到
- **场景**：仪表盘造周评分测试数据时，把 `weekScores[wk]` 写成 `{d1:8,d2:7,...}`。
- **现象 / 失败**：仪表盘「周评分平均」显「—」，月评分只剩目标/习惯分量（总分偏低）。
- **根因**：`engine.weekAvgScore` 按 `RULES.WEEK_DIMS.map(d => ws[d])` 取值，而 `WEEK_DIMS = ["健康","学习工作","情绪","社交","财务"]` 是**中文键**；d1..d5 这些键永远读不到，等同未填。
- **修复**：造数改用中文键；并注意 `pointsByMonth`/周复盘奖励对应的是 `W36..W39`（有周总结/奖励的周），不要多造 W40。
- **防再犯**：写任何 `weekScores` 造数或导入前，先读 `RULES.WEEK_DIMS` 真实键名（settings.weekDims 可自定义，别写死）。
- **涉及文件**：`js/rules-config.js`（WEEK_DIMS）、`js/engine.js`（weekAvgScore/monthWeekAvg）

### [2026-10-01] 浏览器自动化补充三坑：窄屏抽屉 ref 点击无效、bu.js 重复声明、emoji 回传编码
- **场景**：718px 窄视口下点侧边栏「仪表盘」、用 bu.js 抓页面文本。
- **现象 / 失败**：① `bu.click(ref)` 返回成功但页面不跳转（侧边栏是抽屉，按钮不可见）；② bu.js 里同时 `const q=...` 和末尾 `function q` 报 `Identifier 'q' has already been declared`；③ 直接回传含 emoji 的整段 `innerText` 触发 `PY_UNICODE_ENCODE_ERROR`，cell 无输出。
- **根因**：① 窄屏侧栏抽屉关闭时 ref 命中的是隐藏元素；② 同一 IIFE 内函数声明提升与 const 重名；③ emoji 代理对在回传链路编码失败。
- **修复**：① 窄屏导航用 `bu.js` 直接 `document.querySelectorAll('.sb-item').find(x=>x.textContent.includes('仪表盘')).click()` 触发 Vue `@click`；② 箭头函数 `const q=(s,r)=>(r||document).querySelector(s)`，不要再声明同名 function；③ 只回传数字/中文文本节点（避开 `.dk-ico`、`.db-title` 里的 emoji），回传前可正则剥 emoji。
- **防再犯**：结构化读字段（map 出 b/k/sub 文本）优于整段 innerText；导航/切状态后拆 cell + sleep。
- **涉及文件**：无代码改动（测试手段经验）

### [2026-10-02] 用 -U0 patch 拆分 git diff，会重复插入代码
- **场景**：把 22 个文件、606 行的未提交改动按功能拆成多个提交。改动在同一文件里高度交织（一个 hunk 内常横跨多个功能），于是用 `git diff -U0`（零上下文）把 hunk 粒度打细，再用 `git apply --cached --unidiff-zero` 逐组暂存、逐组提交。
- **现象 / 失败**：提交全部成功、每步 `node tests/run-all.js` 也都全绿，但事后 `git checkout` 到中间提交时 **`js/app.js` 语法错误**、测试挂掉。对比发现 HEAD 比工作区**多出 15 行**——`goPage` / `flash` / `saveHabits` 等方法**出现了两次**。
- **根因**：`-U0` 的 patch 没有上下文行，`git apply` 只能靠**行号**定位插入点。当「插入」型 hunk 的目标位置在目标文件里**已有同样内容**时（因为我们是从「工作区 vs HEAD」生成的 diff，而 HEAD 可能已包含该片段），git 会再插一份，而不是识别为「已应用」。
- **修复**：改用**整文件粒度**提交（`git add <file>` + commit），放弃 hunk 级拆分。按文件归组；确实交织严重的同一批文件合并为一个提交，并在提交信息里**逐条列出所含功能**，保持可读性。
- **防再犯**：
  1. 拆分 git 改动**优先按文件粒度**。确实要按 hunk 拆时用 `-U3` + `git apply --3way`——有上下文与 blob 信息，git 才可能正确识别「已应用」。
  2. **每个中间提交都必须单独 checkout 验证**：`git checkout <commit> && node --check js/app.js && node tests/run-all.js`。只跑工作区测试**测不出**这类问题：工作区始终是完整状态，测试永远绿。
  3. `git apply --cached` 只改 index、不动工作区，所以「提交成功 + 工作区测试绿」**不能**作为「中间态可用」的证据。
  4. 拆分前先 `cp` 一份完整备份，结束后用 `diff`（忽略行尾）逐文件校验与备份一致。
- **鉴别技巧**：`git diff --stat` 里**删除行数明显多于新增行数**时，值得怀疑是「重复插入」或「内容错位」，而不是真的要删代码。
- **涉及文件**：`js/app.js`、`js/app-templates.js`、`css/style.css`、`js/app-life.mixin.js`、`js/app-shop.mixin.js`（流程经验，非单点代码）

### [2026-11-13] 数据库列的默认值会伪造业务状态，判定函数必须先看状态再看数值
- **场景**：本月目标点勾选后界面毫无反应。走查发现 `Store.load("goals")` 与 `/api/db/all` 里 `status` 已经变成 `done`，但界面不打勾、评分 0、再点也取消不了。
- **现象 / 失败**：数据层正确、界面全错。`Engine.goalProgress(g)` 恒返回 0，于是所有「完成态」判定（勾选、沉底、评分、取消）一起失效。
- **根因**：`db/schema.js` 的 goals 建表语句自带 `progress_current REAL NOT NULL DEFAULT 0` 和 `progress_target REAL NOT NULL DEFAULT 1`。每个从库里读出的目标天生带 0/1 —— 这**不是**用户填的进度，是建表默认值。而 `goalProgress` 先算 `current/target`，永远得 0，把后面 `status === "done"` 的分支挡死在前面。
- **修复**：改成「打卡制优先」——先判 `status === "done" → 1`、`"partial" → 0.5`，再读 `g.progress` 对象，最后才 `hasRealProgress = Number(current) > 0 && Number(target) > 0` 算比值，否则 0。同时补 7 条断言锁死（含「DB 默认 0/1 不得覆盖 status」）。
- **防再犯**：
  1. **建表默认值是假数据**。只要某列 `NOT NULL DEFAULT` 有业务含义，读取方就必须先判断「这个值是不是默认值」，不能直接参与计算。
  2. 状态判定函数里，**枚举状态（done/partial）永远排在数值计算之前**。
  3. 这类 bug 的表现是「数据对了界面不动」，排查应从「界面调用哪个纯函数」入手，而不是继续翻 UI 代码。
- **涉及文件**：`js/domain/engine.js`（`goalProgress`）、`db/schema.js`（goals 建表默认值）、`tests/engine.test.js`

### [2026-11-13] 给表加列漏掉 cols / COLUMN_UPGRADES，前端写入会被静默丢弃
- **场景**：完成目标后可选「优秀/良好/合格/不合格」四档，选完刷新就退回默认 80 分。
- **现象 / 失败**：前端 `g.rating = "excellent"` 赋值成功、`save` 也执行了，全程零报错；但 `goals` 表里**根本没有 `rating` 列**，这行数据在入库时被 schema 丢掉。刷新读回就是空的。
- **根因**：SOP-8 要求「建表 DDL + `COLLECTIONS.cols` + `COLUMN_UPGRADES` + 升 `SCHEMA_VERSION`」四处齐改，当时只改了建表语句。漏掉的后果不是报错，而是**静默丢弃**。
- **修复**：三处齐改 + `SCHEMA_VERSION` 9→10；改前先 `POST /api/db/backup`（生成 `life-system.db.bak-20261106145300`，integrity ok）；改完**必须重启 8848 的 node 进程**，否则验的是旧进程。
- **防再犯**：
  1. 加列后立刻做一次「写入 → 刷新 → 读回」三连实测，别只看赋值不报错。
  2. 前端新字段先反查 `db/schema.js` 的 `COLLECTIONS.<key>.cols` 有没有它——没有就是黑洞。
  3. 表结构改动的备份要在**改动之前**做，不是之后。
- **涉及文件**：`db/schema.js`（建表 / `COLLECTIONS.goals.cols` / `COLUMN_UPGRADES.goals`）、`js/ui/app-life.mixin.js`（`setGoalRating`）、`tests/db.test.js`

### [2026-11-13] 判断一个文件能不能删，先临时移走跑测试，不要只读文档
- **场景**：`archive/` 里只剩 `app.js.bak`（55KB），文档里多处写着「别删」，但那是历史描述，可能早就不成立。
- **现象 / 失败**：如果不实测，很容易照文档结论直接答「不能删」；也可能反过来听信「这是历史备份，删了没事」，删完 16 个套件里挂一个。
- **根因**：引用分两种——**真依赖**（测试或代码在跑它）和**叙述引用**（文档里提了一句）。只有前者拦得住删除，后者只是要顺手改文案。
- **修复 / 验证方法**：`Rename-Item` 把目标文件临时改成 `.probe`，跑对应套件看是否 `ENOENT`，`finally` 里改回来。实测结论：`tests/verify-split.mjs:13` 是硬依赖，删了直接崩。
- **防再犯**：
  1. 删/移文件前，先 `grep` 出全部引用，再**跑一次**相关测试确认哪条是真依赖。
  2. 删除动作永远留可恢复路径：两套 git 都已跟踪 `archive/app.js.bak`，最坏也能 `git checkout` 捞回。
  3. 实测用的临时改名要放在 `try/finally` 里，保证异常时也还原。
- **涉及文件**：`tests/verify-split.mjs`、`archive/app.js.bak`、`README.md`（第 125 行描述已过时）

### [2026-11-13] 写文件时大小写与实际落盘不一致，git add 直接匹配不到
- **场景**：用 `Write` 工具创建 `agents.md`（小写），文件系统与 git 都识别成 `AGENTS.md`（大写）。
- **现象 / 失败**：`git add -- life-system/agents.md` **静默不匹配**，提交里没有这个文件；`git status` 里显示的是 `AGENTS.md`。
- **根因**：Windows 大小写不敏感 + 工具层名称规范化，两处叠加后「你以为的名字」和「实际的名字」不是同一个字符串。
- **修复**：以 `git status --short` 显示的名字为准重新 `git add`，并单独提一笔 `docs(agent): 新增 AGENTS.md`。
- **防再犯**：新增文件后**先看 `git status`** 确认大小写，再 add；不确定时用 `git add -A -- <目录>` 让它自己认。
- **涉及文件**：`AGENTS.md`

### [2026-11-13] 浏览器端到端验证的四条硬约束（缺一条就白跑）
- **场景**：反复用 Playwright 脚本验证界面（目标打卡、热力图、折线图、趣事卡）。
- **现象 / 失败**：四种典型失败——`import(".../playwright/index.js")` 返回 `undefined`；Playwright 自带 chromium 缺二进制起不来；`window.Store.load()` 不传 key 抛 `"undefined" is not valid JSON`；页面内 `fetch("/api/...")` 报 `Failed to parse URL`。
- **根因 / 修复**：
  1. 动态 `import` 对 CJS 包不可靠 → 用 `createRequire(import.meta.url)` + `require(path.join(ROOT,"node_modules","playwright"))`。
  2. 内置 chromium 无二进制 → `launch({ channel: "chrome" })` 走本机 Chrome。
  3. `Store.load(key)` 必传 key（`clone()` 第 72 行直接 `JSON.parse`）→ 一律 `load("goals")` 这种显式写法。
  4. 页面没 `goto` 时相对 URL 无 base → **先 `goto` 再 `evaluate`**。
- **防再犯**：写验证脚本时把这四条当模板固定下来；另外 `.has-text()` 定位在 overlay 打开时会超时，档位按钮打卡后随列表重排，需按文本 `.filter({ has: page.locator(...) })` 定位而不是索引。
- **涉及文件**：无代码改动（测试手段经验）

### [2026-12-07] 流程文档落后于已拍板事实，agent 会照着旧口径执行

- **场景**：2026-12-03 已拍板唯一仓库为 `Tools/.git`，但 `.agent/skills/skills.md` 的 SOP-7 仍写「仓库归属未定，别统一加 `life-system/` 前缀」。
- **现象 / 失败**：agent 按 SOP 执行时会在错误目录跑 git，或提交路径不带前缀导致 `git add` 匹配不到；同一条规则在 `AGENTS.md` 与 SOP 里互相矛盾。
- **根因**：拍板结果只写进了 `statues/` 和 `AGENTS.md`，没有回写执行流程（SOP）。`statues/` 是任务状态入口，`skills/` 才是下次干活的依据。
- **修复**：SOP-7 改为「仓库根 `Tools/`，路径前缀 `life-system/`」；SOP-6/11 与 `git-flow` skill 同步分支与提交规则。
- **防再犯**：拍板类决定落地时**同时改三处**——`AGENTS.md`（硬规则）、`skills/`（执行流程）、`statues/`（当前进度）。只改 statues 等于没改。
- **涉及文件**：`.agent/skills/skills.md`、`AGENTS.md`、`.agent/statues/2026-12-27-infra.md`

---

## 复盘规则

1. **写代码时发现坑 → 当场记一条**（不必等出事故）。
2. **测试断言就是经验固化**：能写成断言的坑（如 ISO 周）必须写进 `engine.test.js`。
3. **跨端口径（前端/后端/文档）**：涉及分类、值域、兼容的改动，检查三处是否同步。
4. **每季度回顾一次**：过时经验标注「已过时」，保留但不误导。
