# health · 当前状态

> 上次更新：2026-12-14

## 正在做

- 任务：新增「健康」页面（分支 `feat/health`）｜ 状态：功能完成、真实浏览器验收通过、已分四批提交；三围与月提醒已追加 ｜ 依赖：`dev`

四件套范围（体重 / 训练 / 体检 / 伤病）、训练一句话摘要、健康积分独立来源——三条口径都是用户本轮拍板的；第二轮追加「三围（胸 / 腰 / 臀）+ 每月至少更新一次提醒」。`SCHEMA_VERSION` 已到 **14**（`body_metrics` 补 `chest` / `hip`）。

## 下一步

1. 合回 `dev`（`--no-ff`），然后处理周报分支的 stash：`git stash pop`（`stash@{0}`，基于 `feat/weekly-brief`），冲突集中在 `db/schema.js`（周报分支是 13、健康页已到 14，取 14 并保证 `aiReviews` 与四个健康表都在）、`rules-config.js`、`app.js`、`app-templates.js`、`style.css`、`tests/run-all.js`。
2. 恢复 stash 后 `node tests/run-all.js` 复跑，确认 19 个套件全绿。

## 已排除

| 方向 | 为什么 |
|---|---|
| 逐组录入（组 × 次数 × 重量） | 记录成本太高，纯手动场景下必然放弃；Hevy 那套靠训练中实时记 |
| 热量 / 饮食记账、食物库 | 需要食物数据库，且与「一分钟补记」形态冲突 |
| 接体脂秤 / 穿戴设备 | 项目零依赖、纯本地，没有设备接入通道 |
| 体重目标做进度条 | BMI + 距目标 kg 已够用，进度条在体重波动下会误导 |

## 坑

- `Store.writeKey` 整表 POST 全带 `keepalive`，超过 64KB 直接 `Failed to fetch` 且**静默失败**（页面只显示「保存失败」）。已修：`KEEPALIVE_LIMIT = 60000` 按字节数决定。以后再加集合不用担心，但**别再无条件开 keepalive**。
- 浏览器 `evaluate` 在隔离世界，`window.Store` 读不到；验数据只能走 `/api/db/all`、`/api/db/stats`。
- `SCHEMA_VERSION` 与 `feat/weekly-brief` 分支撞号（周报 13、健康页已 14），恢复 stash 取 14 并保证两边表集合都在。
- 浏览器窗口被关掉时 `viewport=0x0`，`click()` 和 `screenshot()` 都会失败；此时只能 `evaluate` 里 `button.click()` + 读 DOM 验证，或重新 `createBrowserTab` 拉起窗口。
- 要验证「空数据才出现」的界面，别清用户数据：把 `index.html / server.js / server-sync.js / css / js / lib / db(schema.js,index.js)` 拷到 `%TEMP%\ls-verify`，起服务（8848 被占会自动落到 8849，空库），验完停进程删目录。
- 服务用 `Start-Process` 起时 stdout 丢失，查错只能靠 API 与浏览器网络面板。

## 验证

| 验什么 | 命令 / 操作 | 结果 |
|---|---|---|
| 单测 | `node tests/run-all.js` | 18 套件全过（health 63 条） |
| 记体重 | 页面记 77.6kg | toast「记下了 · +2 分」、状态「已保存」、`pointLogs` 落 `healthWeigh\|2\|weigh@日期` |
| 三围 | 录 2026-12-13：体重 77.2 / 胸 101 / 腰 86.5 / 臀 97 | 表单 7 个输入按序为 日期/体重/体脂/胸/腰/臀/备注；**库里 `chest=101, waist=86.5, hip=97`**；页面出三围块「首次」；随后删除该行，`weigh@2026-12-13` 的 2 分同时撤回（测试完不留残留） |
| 记训练 | 推 / 60 分钟 / RPE 7 | `+5`，本周 1/3、柱状 W51 +1、`healthWorkout\|5\|wo@<id>` |
| 周达标 | 补到 3 次 | 追加 `healthWeek\|20`，不重复给 |
| 删除撤回 | 删训练 / 删体重 | 积分与达标奖一起撤回，`pointLogs` 回到原条数 |
| 体检 | 录尿酸 468 μmol/L | chip 正常，「还有 365 天 / 下次复检 2027-12-14」 |
| 伤病 | 录右踝 | 「恢复中 · 第 1 天」，可标记已恢复 / 删除 |
| BMI 联动 | 身高 175、目标 72.5 | BMI 25.3 超重，距目标还差 5.1 kg |
| 三围空态 | 只有体重、没有围度 | 三围块整块不渲染，不出现空壳卡片 |
| 月提醒 | 空库副本（临时起在 8849，只拷 index/css/js/lib/db 的 schema+index） | 条正常出现「本月还没更新过身体数据…｜去记录｜本月不再提醒｜关闭此提醒」；「去记录」跳到健康页并直接展开体重表单；「本月不再提醒」写入 `ls_healthTipSnoozed=2026-12` 且刷新后不再出现。本机 8848 当月已有记录，故不出现——符合判定 |
| 数据残留 | 清掉演示数据后 `/api/db/stats` | 4 个集合 0 条，`pointLogs` 仍 382 |