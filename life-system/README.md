# Life System · 生活系统

本地、零依赖、双击即用的个人生活管理：**生活打卡 + 月度财务 + 理财仪表盘**三合一。数据全部留在你自己的浏览器和电脑上，不上云。

## 快速开始

```bash
# 方式一：一键（Windows）
run.bat

# 方式二：手动
node server.js
# 浏览器打开 http://127.0.0.1:8848/
```

不需要 npm install，不需要联网依赖。直接用 `file://` 双击 index.html 也能打开主功能，但 **Obsidian 财务同步**需要本地服务（即上面两种方式之一）。

## 三个分页

| 分页 | 功能 |
|------|------|
| 🏠 **生活** | 本月月评分圆环（周评分 60% + 目标 20% + 习惯 20%）、每日打卡热力图、年度打卡总览、本月目标（未完成自动置顶）、年度目标、本周 5 星复盘、生活趣事、本月总结、**月度复盘报告**（生成 Markdown 供 AI 评判） |
| 💰 **财务** | 月度收支记账、支出分类占比、预算剩余、明细列表；一键把当月账目写回 Obsidian《月度收支.md》（自动备份原文件） |
| 📈 **理财** | 完整版嵌入式仪表盘：红利 ETF 年线定投档位、纳指估值定投、仓位红线、六维下单绿灯、评分/台账/设置 |

## 特性

- **纯本地**：所有数据存浏览器 localStorage（`ls_*` / `wd_*` 两套命名空间），清浏览器前用「设置 → 导出备份」。
- **零构建**：Vue3 用本地 `lib/vue.global.prod.js`，改代码刷新即生效。
- **可观测**：内置分级日志（控制台 `Logger.setLevel('debug')` 开全量）。
- **可扩展**：架构、模块边界、扩展指引见 [ARCHITECTURE.md](./ARCHITECTURE.md)。

## 月度 AI 复盘（豆包评判）

生活页「本月总结」卡片的「生成月度复盘报告」按钮，一键把当月状态整理成一份 Markdown（评分口径 + 本月事实 + 周复盘原文 + 年度目标进展 + 上月对比 + AI 评判指令模板），写入 Obsidian 月度记录目录（`YYYY-MM月度复盘报告.md`）；以 `file://` 打开时降级为浏览器下载。拿到文件后在**豆包**对话框直接上传，即可让它按月评判并给出方向指引。

- 年度目标（生活页卡片，最多 5 条）是评判的基准，会带进报告。
- 报告只在你主动生成时产生；数据仍留在本机，仅在你主动上传豆包时共享。

## Obsidian 财务联动

- 财务页「一键同步本月」：自动更新 `B20复盘/收支记录&复盘/月度记录/{YYYY-MM}月度收支.md`
  - 更新：收入合计、支出合计、本月汇总（收入/支出/结余/储蓄率）
  - 追加：「生活系统同步」小节（自动生成，含收入明细 + 大额消费明细；兼容旧「生活系统流水汇总」小节并自动升级）
  - **不覆盖**：你手写的明细行、大额开销评估、frontmatter 与文字分析
  - 原文件每次同步前自动备份到「.备份」文件夹
- 目录可在设置里改（默认指向你的 Obsidian 库）

## 目录

- 功能需求与规则：[REQUIREMENTS.md](./REQUIREMENTS.md)
- 架构、模块边界、扩展指引：[ARCHITECTURE.md](./ARCHITECTURE.md)
- 核心：`index.html`（主壳）+ `js/`（logger/rules/engine/store/report/app-life/app-finance/app）+ `wealth/`（理财子应用）+ `server.js`（本地服务）+ `server-sync.js`（Obsidian 同步纯函数）。

## 数据与隐私

- 不上传任何服务器；唯一写本机文件的是「财务 → 同步到 Obsidian」，目标目录在设置里可改。
- 行情数据：理财模块的市场行情由 `wealth/fetch_data.py` 抓取并落在 `wealth/data.js`（已 gitignore）；抓取失败时可在理财「设置」手动填数降级。

## 自检

- 主壳引擎：`cd life-system && node engine.test.js`（29 断言）
- Obsidian 同步逻辑：`node server-sync.test.js`（21 断言）
- 前后端口径一致性：`node consistency.test.js`（9 断言）
- 数据导入校验：`node store.test.js`（14 断言）
- 月度报告生成器：`node report.test.js`（28 断言）
- app.js 拆分完整性：`node verify-split.mjs`
- 浏览器端：打开 `/test.html`
- 理财子应用：打开 `/wealth/test.html`

## 历史

- cpp 控制台版已删除；网页版 v1 归档在 `archive/网页版v1/`（设置里可一键迁移旧数据）。
