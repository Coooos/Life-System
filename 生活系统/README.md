# 生活系统（life-system）

本地个人生活管理网页应用：**双击 run.bat 即用**。数据全部留在本机（浏览器 localStorage + 可选同步到 Obsidian 库）。

## 快速开始

1. 双击 `run.bat`（自动启动本地服务并打开浏览器 http://127.0.0.1:8848）
2. 首次进入是空状态，从「生活」页添加习惯开始
3. 换浏览器/清缓存前，在「设置 ⚙」导出备份 JSON

> 直接双击 `index.html` 也能用（除"同步 Obsidian"外全部功能正常）。

## 两个分页

| 分页 | 内容 |
| --- | --- |
| **生活** | 本月概览（月评分 6:2:2 大卡）· 每日打卡（月历热力图，习惯≤3）· **年度打卡总览（GitHub 贡献图风格全年热力图）**· 本月目标（≤3）· 本周复盘（**5 星打分**+总结）· 生活趣事 |
| **财务** | 收入/支出/结余/预算剩余 · 记一笔（分类与 Obsidian 对齐）· 支出分类占比 · 月预算 · 明细 · 一键同步 Obsidian |
| **理财** | 轻量三卡（本月定投 / 下单绿灯 / 仓位红线）+ 最近流水 + 右上角「完整版 ↗」新窗口打开 wealth-dashboard 全功能（评分/台账/设置）；复用兄弟目录 `Tools\wealth-dashboard\` 的引擎与规则（WDRULES 命名空间隔离，规则数字零改动） |

设置（⚙ 齿轮）：维度 / 分类 / 月评分权重（默认 60:20:20）/ Obsidian 财务目录 / 备份导入导出 / 旧版迁移。

## v2.4 新增

- **理财分页改为轻量卡**（替换原 iframe 嵌入）：一屏三卡——本月定投（红利年线档位 + 纳指估值定投，含应投金额与结论）、下单绿灯（六维 ✓/✗ 可点勾选，env 自动判断，结论"可以操作/今日无事"）、仓位红线（长期/交易/总资产 + 环境上限 + 超限红字）；下方最近 5 笔流水；右上角「完整版 ↗」新窗口打开 wealth-dashboard 全功能。
- **复用 wealth 引擎**：`index.html` 引入 wealth 的 rules-config/engine/data/data-loader/store 五个脚本；wealth 侧加 `WDRULES` 命名空间别名（rules-config.js / engine.js / data-loader.js 各 1 行），双方 RULES 互不覆盖；生活系统 app.js 中 `R.MAX_HABITS/MAX_GOALS` 改 `this.MAX_HABITS/MAX_GOALS` 防止运行时被 wealth RULES 覆盖。
- 绿灯勾选状态存 `ls_wdGreen`，刷新保留；收益卡按需求不做。

## v2.3 新增

- **第三个分页「理财」**：iframe 嵌入 wealth-dashboard 系统（技术栈相同、数据 key 互不冲突 `wd_` vs `ls_`），懒加载 + 同源高度自适应；`run.bat` 启动时可选刷新理财行情（调 `fetch_data.py`，60 秒超时保护，无 Python 自动跳过，可手动填数降级）。

## v2.2 新增

- **年度打卡总览**：全年 53 周 × 7 天 GitHub 贡献图风格热力图，按当日完成习惯数 5 级着色；顶部统计打卡天数/完成次数/完成率/当前连续/最长连续，支持年份切换，悬停看每日明细。
- **自动备份提醒**：距上次备份超过 7 天（或从未备份）时，顶部出现提醒条，一键导出备份并记录日期；支持"今天稍后/不再提醒"。
- **周评分改 5 星**：五维维度由 1-10 数字改为 ★ 点击打分（再点同星清空），**内部仍按 0-10 存储（星数×2），月评分 6:2:2 口径不变**；周复盘自动得分、近 8 周趋势、手动覆盖分均按 5 星显示。

## Obsidian 财务联动

- 财务页「一键同步本月」：自动更新 `B20复盘/收支记录&复盘/月度记录/{YYYY-MM}月度收支.md`
  - 更新：收入合计、支出合计、本月汇总（总收入/总支出/结余/储蓄率）
  - 追加：「八、生活系统流水汇总」小节（含支出分类明细，可追溯）
  - **不覆盖**：你手写的明细行、大额开销评估、frontmatter 与文字分析
  - 原文件每次同步前自动备份到「.备份」文件夹
- 目录可在设置里改（默认指向你的 Obsidian 库）

## 目录结构

```
生活系统/
├── run.bat           一键启动（node server.js + 自动开浏览器）
├── server.js         本地服务：静态文件 + Obsidian 同步 API（零依赖）
├── index.html        页面壳
├── test.html         浏览器自检页（29 项断言）
├── engine.test.js    node 版自检（node engine.test.js）
├── PRD.md / plan.md / README.md
├── css/style.css     v2.1 设计系统
├── js/
│   ├── rules-config.js  规则常量（3 上限 / 6:2:2 / 分类）
│   ├── engine.js        纯函数层（无 DOM）
│   ├── store.js         存储层（localStorage + 导出/导入/迁移）
│   └── app.js           Vue 3 应用层（双分页）
└── lib/vue.global.prod.js  Vue3 本地库
```

## 自检

- 浏览器：打开 `test.html`，23 项断言应全部通过
- 命令行：`node engine.test.js`

## 数据说明

- localStorage key：`ls_habits / ls_habitLogs / ls_goals / ls_weekScores / ls_weekSummaries / ls_monthSummaries / ls_funEvents / ls_transactions / ls_budgets / ls_settings / ls_obsDir`
- 旧网页版（key `lifeSystem_v1`）可在设置页一键迁移
- 版本：2.1.0（双分页 + Obsidian 联动；替代网页版 v1 与 cpp 版）
