# Experience · 失败经验库

> 只记**测试和 SOP 没覆盖、下次还会犯**的判断型坑。能写成测试断言或 lint 的坑不进这里（直接去写检查）；已修的一次性 bug 也不留，历史看 `git log`。
> 每条标出处与日期；新增前先问「能不能变成检查」，不能才按下面模板写。最后清理：2026-12-29。

## 记录模板（新增时复制）

```markdown
## [YYYY-MM-DD] 一句话标题
- 场景与现象：
- 根因：
- 修复 / 防再犯：
- 涉及文件：
```

---

## [2026-09] 用户输入拼路径必须校验 base 前缀

- **场景与现象**：`POST /api/finance/{ym}` 接收目录路径，不校验时 `path.join` 可能拼出目标目录外文件（`../xxx`）。
- **修复 / 防再犯**：`monthFile()` 要求月份严格匹配 `/^\d{4}-\d{2}$/` 且 `path.normalize(f)` 不越出 base；静态托管同样校验 `full.startsWith(base + sep)`，越界 403。**新增任何「用户输入路径 + 文件读写」接口，第一步做 base 前缀校验。**
- **涉及文件**：`server.js`（`monthFile` / `serveStatic`）

## [2026-09] 老数据兼容口径必须前后端同一份

- **场景与现象**：老收入分类写死「收入」，新数据有独立分类，前端 `financeStats` 与后端 `updateMd` 各写各的归一逻辑，统计对不上。
- **修复 / 防再犯**：两端统一 `category !== "收入" ? category : "其他"` 并加注释互指；改兼容口径时前后端必须同步改。
- **涉及文件**：`js/domain/engine.js`、`server.js`

## [2026-09] Obsidian 同步小节要整段替换，别按标题字符串乱替

- **场景与现象**：旧小节标题「生活系统流水汇总」改名为「生活系统同步」，简单查找替换会留残留或误替换用户手写内容。
- **修复 / 防再犯**：`updateMd` 正则**锚定标题行**（兼容两种旧标题），向下扫到下一个 `##` 或文末，整段 `splice` 替换；写盘前备份到 `.备份/`。同步类写盘都做「整段替换 + 边界扫描」。
- **涉及文件**：`server-sync.js`（`updateMd`）

## [2026-09-28] 看似相等的字符串匹配不上 → 先怀疑不可见字符

- **场景与现象**：`db/index.js` 用 `o + " " + i` 当复合键，写文件时那个空格落成了 NUL 字节 `\x00`，肉眼和打印都一样，`Set.has()` 永远不命中，刚写入的打卡全被软删。
- **修复 / 防再犯**：用 `python` 读二进制 `count(b'\x00')` 定位并替换。拼「键」时分隔符用不可能出现在 id 里的可见字符；遇到「看起来相等却不命中」优先查不可见字符；批量写文件后扫一遍 NUL。
- **涉及文件**：`db/index.js`

## [2026-09~10] 拆分提交的两条教训

- **场景与现象**：① 5 个主题交织改动，按「先结构后内容」排导致中间提交测试红（测试已搬走、实现没跟上）；② 用 `git diff -U0` + `git apply --cached` 按 hunk 拆，HEAD 里方法重复出现两次，工作区测试全绿但 checkout 中间提交语法错误。
- **根因**：① 提交里「测试」与「它验证的实现」没成对；② `-U0` 没上下文，git 只按行号插入，看不出「已应用」；`--cached` 只改 index 不动工作区，工作区绿不代表中间态可用。
- **修复 / 防再犯**：优先**整文件粒度**提交；按 hunk 拆必须 `-U3` + `git apply --3way`；拆前备份全部改动文件，分步结束逐文件 diff 核对；**每个中间提交单独 checkout 跑 `node --check` + 全量测试**；`git diff --stat` 删除行明显多于新增行时警觉重复插入。
- **涉及文件**：全项目（流程经验）

## [2026-09~11] 浏览器端到端自动化的固定套路与坑

- **场景与现象**：用 Playwright / 浏览器工具实测界面时反复踩同一批坑。
- **四条硬约束**：① 动态 `import` CJS 包不可靠 → `createRequire` + `require("playwright")`；② 自带 chromium 缺二进制 → `launch({channel:"chrome"})`；③ `Store.load(key)` 必传 key；④ 先 `goto` 再 `evaluate`。
- **Vue 交互**：响应用户操作后的 DOM 更新是异步的 → 「点切换」和「读/填新控件」拆成两次调用，中间等渲染；v-model 控件用原生 value setter + 派发 `input`/`change`；生产构建拿不到 `__vue_app__` 实例，统一点真实按钮或 DOM 点击；窄屏先开抽屉再点可见项；`.has-text()` 在 overlay 打开时会超时，按文本过滤定位而不是索引。
- **回传数据**：别 `print` 原始对象 / `innerText`（含 emoji 代理对会触发编码错误，且 `bu.js` 里 `const` 与 `function` 同名会报重复声明）；只回传 ASCII `JSON.stringify` 的数字或剥过 emoji 的字段。
- **涉及文件**：无代码改动（测试手段经验）

## [2026-10-01]【严重】浏览器造数写进共享运行库，整表 replace 软删了真实数据

- **场景与现象**：在 `localhost:8848` 用 `Store.save` 注入测试数据，误以为和 `127.0.0.1` 是两套库；实际后端只有一个 SQLite 文件，`LifeDb.replace` 是整表替换（没带上的旧行全部软删并级联），真实习惯/目标/积分被删，周评分维度值被覆盖无法恢复。
- **修复 / 防再犯（硬规则）**：
  1. 浏览器端到端**绝不往运行库造数**：用 `:memory:`、临时 db 副本、或让服务指向复制出来的库。
  2. `localStorage` 空 ≠ 后端库空（db 模式真相在 SQLite）；造数前先 `GET /api/db/stats` 确认。
  3. 动库前先备份 `db/life-system.db`。
  4. 污染后先 `restore` 复活软删行，再按测试 id 精确物理删；**别 `purge(0)` 全清**（会连用户主动删的一起清）。理财 `wd_*` 在 localStorage，与生活库分离。
- **涉及文件**：`db/index.js`（replace/restore/softDelete）、`db/schema.js`（CASCADES）、`server.js`

## [2026-10-01] weekScores 的维度键是中文，不是 d1..d5

- **场景与现象**：造数把 `weekScores[wk]` 写成 `{d1:8,...}`，仪表盘周评分平均显示「—」。
- **根因**：`engine.weekAvgScore` 按 `RULES.WEEK_DIMS`（「健康」「学习工作」「情绪」「社交」「财务」）取值，`d1..d5` 永远读不到。
- **防再犯**：写 `weekScores` 造数或导入前先读 `RULES.WEEK_DIMS` 真实键名（`settings.weekDims` 可自定义，别写死）；周复盘奖励只对应有周总结的周。
- **涉及文件**：`js/core/rules-config.js`、`js/domain/engine.js`

## [2026-12-07] 拍板的事只改 status，执行流程还会照着旧口径跑

- **场景与现象**：仓库归属已拍板，但 `skills.md` 的 SOP 仍写旧口径，agent 按 SOP 执行就会在错误目录跑 git、同一条规则两处打架。
- **根因**：拍板结果只写进 `status/` 和 `AGENTS.md`，没回写执行流程。
- **修复 / 防再犯**：拍板类决定落地**同时改三处**——`AGENTS.md`（硬规则）、`skills/`（执行流程）、`status/`（当前进度）；只改 status 等于没改。改完搜一遍旧说法有没有残留在别的文档里。
- **涉及文件**：`.Agent/skills/skills.md`、`AGENTS.md`、`.Agent/status/infra/STATUS.md`