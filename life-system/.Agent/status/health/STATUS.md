# health · 当前状态

> 上次更新：2026-12-29

## 正在做

- 状态：**无在办**；`feat/health-ai-prompts` 已合入 `dev`（待验收）
- 2026-12-29 AI 体型提示词工坊（方案 A：本地拼提示词，不接模型、不联网，`VERSION` 2.10.0 / `SCHEMA_VERSION` 22）：
  - 围度档案：性别 + 15 项围度（头/颈/肩/胸/腰/臀/上臂/前臂/手腕/大腿/小腿/脚踝/臂长/上身长/下身长）→ `settings.health.dims`（不走 schema，单项 1–300，越界整单拒绝）；胸/腰/臀为空沿用最近一次三围
  - `Health.buildBodyPrompts` 生成 4 段提示词（石膏立体模特图 / 六点体型评价 / 穿搭尺码 / 居家尺寸），每段自带「我的身体数据」数据行；单段复制 + 一键复制全部（`navigator.clipboard` + `execCommand` 兜底）
  - AI 回复按分类回存 `bodyReports`（表 `body_reports`，4 类：体型评价 / 穿搭尺码 / 居家尺寸 / 其他），可展开查看、确认删除；不发积分、不进周报 / MCP
  - 改动：`js/domain/health-engine.js`、`js/ui/app-health.mixin.js`、`js/ui/templates/health.js`、`css/10-health-report.css`、`js/core/rules-config.js`、`db/schema.js`、`js/data/store.js`、`js/ui/app.js`、`js/ui/icons.js`
- 历史：四件套（体重 / 训练 / 体检 / 伤病）、三围、月提醒、健康积分改版（训练 2 / 周达标 10 / 体检 20 / 按时复检 10）均已合入 `dev`。

## 下一步

- **8848 尚未重启**：进程跑在 Tools 主工作树（`feat/health-nutrition`，有未提交改动）上，重启会加载对方半成品，故留给并发会话收尾后重启；重启后验收健康页「AI 体型提示词」卡：录围度 → 保存 → 复制提示词 → 粘贴 AI 回复保存 → 刷新仍在 → 删除。
- **本地 dev 已含合并提交 `ae8179f`，领先 `origin/dev`**：代理 7897 未启动、直连失败，网络恢复后 `git push origin dev`。
- **并发提醒**：`feat/health-nutrition`（营养总账，Tools 主工作树）未提交改动也把 `SCHEMA_VERSION` 改 22、`VERSION` 改 2.10.0，并新增 `nutrition_logs` / `nutritionLogs`，且同样改了 `health-engine.js`、`app-health.mixin.js`、`templates/health.js`、`tests/health.test.js`、`css/10-health-report.css`、`docs/REQUIREMENTS.md`。它合入 `dev` 时需先把 dev 合进它的分支、把两边新增合在一起，版本号顺延（schema 23 / 版本 2.11.0），并重跑全量测试。

## 已排除

| 方向 | 为什么 |
|---|---|
| 逐组录入（组 × 次数 × 重量） | 记录成本太高，纯手动场景下必然放弃；Hevy 那套靠训练中实时记 |
| 热量 / 饮食记账、食物库 | 需要食物数据库，且与「一分钟补记」形态冲突 |
| 接体脂秤 / 穿戴设备 | 项目零依赖、纯本地，没有设备接入通道 |
| 体重目标做进度条 | BMI + 距目标 kg 已够用，进度条在体重波动下会误导 |
| 方案 B（接模型一键直连）/ 方案 C（周评 packet/submit 桥接） | 用户 2026-12-29 明确选方案 A（本地提示词工坊，最轻）；石膏模特图需生图模型，lifeos 不生成 |

## 坑

- `Store.writeKey` 整表 POST 全带 `keepalive`，超过 64KB 直接 `Failed to fetch` 且**静默失败**（页面只显示「保存失败」）。已修：`KEEPALIVE_LIMIT = 60000` 按字节数决定。以后再加集合不用担心，但**别再无条件开 keepalive**。
- 浏览器 `evaluate` 在隔离世界，`window.Store` 读不到；验数据只能走 `/api/db/all`、`/api/db/stats`；读剪贴板走 PowerShell `Get-Clipboard -Raw`（页面里 `navigator.clipboard.readText()` 会超时）。
- 浏览器窗口被关掉时 `viewport=0x0`，`click()` 和 `screenshot()` 都会失败；此时只能 `evaluate` 里 `button.click()` + 读 DOM 验证，或重新 `createBrowserTab` 拉起窗口。
- 要验证「空数据才出现」的界面，别清用户数据：把 `index.html / server.js / server-sync.js / css / js / lib / db(schema.js,index.js)` 拷到 `%TEMP%\ls-verify`，起服务（8848 被占会自动落到 8849，空库），验完停进程删目录。
- 服务用 `Start-Process` 起时 stdout 丢失，查错只能靠 API 与浏览器网络面板。

## 验证

| 验什么 | 命令 / 操作 | 结果 |
|---|---|---|
| 全量测试 | `node tests/run-all.js` | 49 套件全过（health 107 条 / db 178 条） |
| AI 体型提示词（临时副本，8849 / 临时 SQLite） | 录身高 175 + 14 项围度 → 保存 | 「已填 15 项数据」+ 4 段提示词正确，日期 2026-12-29 |
| 复制全部 | 点「复制全部提示词」后 PowerShell `Get-Clipboard -Raw` | 页面提示「已复制：4 段提示词」；剪贴板 841 字、4 个「我的身体数据：」块 |
| 回存与持久化 | 粘贴回复 → 保存 → 刷新页面 → Node 查临时 SQLite | 刷新后 15 项围度 + 1 条存档仍在；`body_reports` 1 行，`settings.health` 含 `heightCm:175` 与 `dims{...updatedAt:"2026-12-29"}` |
| 展开 / 删除 | 查看 → 删除这条 → 确认 | 展开正常，确认后「还没有存档」 |
| 越界校验 | 头围改 999 保存 | 表单不关闭、档案仍 59，错误 toast 拦截 |
| 主题布局 | 暗色 855×683 / 浅色 1280×960 截图 | <900px 单列、宽屏 2 列网格；暗色正常 |
| 历史：健康积分改版 | `node tests/health.test.js` | 训练 2 / 周达标 10 / 称重 2 / 体检 20 / 按时复检 10；自然年上限、同日多指标、删除撤回与接棒、rebuild 体检对账 |
| 历史：记体重 / 三围 / 训练 / 体检 / 伤病 / 月提醒 | 8849 临时副本实测 | 均通过（详见 git log 与测试） |