# shell · 当前状态

> 主壳、页面路由、渲染模板、样式。
> 上次更新：2026-12-22

## 正在做

| 任务 | 优先级 | 状态 | 依赖 | 怎么算做完 |
|---|---|---|---|---|
| S-001 暗色主题对比度修复 | P1 | **已完成** | — | 逐页截图复查：行动中心 / 数据分析 / 复盘 / 理财（仪表盘·台账·设置）/ 奖励 / 设置弹层，文字可读、无白板；浅色回归正常；16/16 套件绿（2026-11-22） |
| S-002 年度目标改纯档位评价 | P2 | **已完成** | — | 年度目标行无勾选圈，只留四档；点档定档 + 分数（100/80/60/0）并分色；排序未评价→不合格→合格→良好→优秀，同档按 `ratedAt` 倒序；档位与时间落库；16/16 + db 63 绿（2026-11-25） |
| S-003 日期显示补星期 | P3 | **已完成** | — | `E.weekdayLabel()` 统一输出「周一…周日」；行动中心大标题 `日期 · 星期 · 周键`、副标题「今天（周一）…」、全局时间锚点 `星期 · 周键 · 年月` 同步带上；1440 宽无溢出；17/17 绿（2026-12-07） |
| S-004 前端商业化改造（图标 / token / 列表） | P1 | **已完成** | — | 线性图标系统替换 emoji（新增 `js/ui/icons.js`，已合入 dev）；圆角四级收成三级 16/10/8、阴影收成两级（卡片只留发丝阴影）；今日行动与本月 / 年度目标列表改分隔线、四档胶囊改分段控件；知识册 §1.2 与 §6 已同步；17/17 绿 + 行动中心 / 奖励 / 复盘截图复核（2026-12-14） |

| S-005 侧栏重排 + 设置改嵌入页 | P1 | **已完成** | — | 侧栏顺序改为 行动中心→复盘→健康→理财→数据分析→奖励→设置；设置不再走 `showSettings` 弹层，改为 `<section v-if="page==='mine'" class="settings-page">` 嵌入主区（`openSettings()` = `goPage('mine')`）；`verify-split` KNOWN_REMOVED 收 `showSettings`；template 套件补侧栏顺序断言；截图 `.shots/settings-page/设置.png` 正常；19/19 绿（2026-12-16，commit f8fbd24 已合入 dev） |

| S-006 设置页布局重排 | P1 | **已完成** | — | 三列 auto-fit 砖墙改成一列横向分组卡（左标题说明 + 右控件区，页宽上限 1080px），六组：外观 / 复盘评分 / 收支分类 / Obsidian 同步 / 备份与迁移 / 数据库；≤1000px 单列；亮/暗色实机截图 `.shots/settings-layout/设置.png`、`.shots/settings-layout-dark/设置.png` 复核对齐无溢出；19/19 绿（2026-12-16，fix/settings-layout 已合入 dev） |

| S-007 LifeOS 暖纸换肤（只换皮肤不动布局） | P1 | **已交付 · 待验收** | — | `feat/ui-lifeos-skin`：`style.css` 末尾 v6 段（+v6.1 补丁）与 `wealth.css` 末尾 v6 段重定义亮/暗 token（暖纸 `#f1eee6` / 奶白卡 `#fcfaf4` / 发丝边 `#ded8c8` / 祖母绿 `#0f9068`；暗色 `#05070a` / `#111825` / `#39e6ad`）、侧栏改暖纸、标题换 `--serif`、`--radius-lg` 18，旧蓝字面量批量重着色为 token；无模板 / JS / DOM 改动，侧栏与各页布局保持原样；`node tests/run-all.js` 21 套件全绿；亮暗 7 页 + countdown / today 截图复核（`.shots/restyle/after1` / `after2` / `after3`），暗色底后续改为暖炭黑 `#131210 / #1d1b17`，390px 无溢出（2026-12-17） |

| S-009 午夜终端 UI 重构（双主题 v7） | P1 | **已交付 · 待验收** | — | `feat/ui-night-terminal`（基础层 `b690cd1` + 三并行子分支 `e867121` 行动域 / `0962c6c` 洞察域 / `3249058` 理财域，`--no-ff` 合入并删 worktree）；按 `docs/design/午夜终端-UI重构方案.md`：重写 `css/tokens.css`（亮 日间终端 / 暗 午夜终端 两套完整 v7 token；`--faint` 亮 #5E6E64 / 暗 #73869A、亮 `--accent-soft` #F0F5EB 为过 AA 微调）、`07-skin.css` 全局终端层 + 外观双主题预览卡 `.theme-choice.t-light/.t-dark`、`01-base.css` JetBrains Mono 4 个 `@font-face` + token 化、`02-layout.css`、`03-dashboard.css`、`05-health.css`、`06-action-center.css`、`wealth.css`（守 12 token）全量重写；`icons.js` +sun/terminal、`head.js` + `.sb-theme` 一键切换 + `.sb-status` 侧栏底栏（`.save-state` / `.data-source-note` 从 fixed 右下收进侧栏）、`tail.js` 外观卡、`today.js` / `dashboard.js` / `wealth-panel.js` 仅内联色 token 化；`tests/template.test.js` 340 通过、`node tests/run-all.js` 21/21 绿；8861 副本 `audit.mjs` 全站审计：亮/暗 12 主页面 + 理财三页签 + 抽屉/弹层截图目检、consoleErrors 0、四档视口（1440/1280/1024/390）overflow 0、主题切换持久化 3 项通过、对比度抽样 0 页低于 AA；knowledge 07 §6 / 06 §1·§4.5 / 08 变更日志已同步（2026-12-21） |

| S-008 设计 token 收敛到 `css/tokens.css`（零视觉变化） | P1 | **已交付 · 待验收** | — | `refactor/ui-tokens`：新增 `css/tokens.css`（亮 `:root` 98 / 暗 `[data-theme="dark"]` 70 覆盖，`index.html` 最先加载）；`style.css` 删 4 段 `:root` + 3 段暗色 token 块；`wealth.css` 4 段 `.wd-page` token 块收成 1 块 12 个（涨红跌绿原样 + 6 个别名 → 主壳 + 自己的 `--radius-md` / `--shadow` / `--font`）；`tests/template.test.js` §10 守门（132 通过）；`node tests/run-all.js` 21 套件全绿；Chrome 前后对比 26 状态（7 页 × 亮暗 + 行动中心三视图 + 理财三 tab）computed-style 0 差异、token 计算值 0 差异、截图像素差 ≤0.004%（同 CSS 连拍噪声同量级）；`agent-lint` error=0（2026-12-18） |

| S-010 五页排版 AABBB（用户拍板） | P1 | **已交付 · 待验收** | — | `feat/ui-layout-aabbb`（从 `dev` 出，`--no-ff` 合回 `dev` 后删分支）：按 `docs/design/LifeOS-五页排版三方案.html` 用户选中的 AABBB 落地——行动中心 A「今日主舱」（`head.js` 新 `.ac-deck-topbar` 页头 + `action-center.js` 12 栏：左 7 今日行动（HABITS → TASKS）/ 右 5 本周节奏·本月目标·倒数日；年度目标留下方；旧三卡 / 小月历 / 倒数日大卡移除）、复盘 A「评分台」（5 列总分环 + 五维圆点 + 7 列 JOURNAL + 近 8 周柱图；月总结 / 收支 / 趣事保留在下方）、健康 B「体检报告单」（Bento：体重 / 本周训练 / 连续训练 / 体检指标 / 训练记录 / 伤病通栏 + 详细记录区）、理财 B「交易三栏」（`dash`：持仓 4 / 三标的信号 5 / 六维绿灯 3 / 最近台账 12；records·settings 原样）、数据分析 B「Bento 总览」（4 KPI + 8 区块 Bento + 折叠其余 4 区块）；新增 `css/08-ac-deck.css`…`12-data-bento.css` 五个排版层（index.html 按序挂载，全部 `var()`/作用域限定/无 token 块）；新 computed 纯新增进 4 个 mixin + `wealth-panel.js`（`deck*` / `review*` / `hr*` / `wd*` / `bento*`）；`tests/template.test.js` 旧排版断言改写为方案 A/B 版式断言（334 通过）；`node tests/run-all.js` 22/22 全绿；8861 副本全站审计（亮/暗 × 1440/1280/1024/390：console 0、overflow 0、对比度 0 页低于 AA）；knowledge 01/02/03/04/10/07 + 08 变更日志已同步（2026-12-22） |

## 下一步

S-009（午夜终端 v7 双主题）与 S-010（五页排版 AABBB）均已合入 `dev`，待用户验收。之后改样式只改 `css/tokens.css`（亮 `:root` 日间终端 + 暗 `[data-theme="dark"]` 午夜终端各一套完整 token），页面排版层再叠 `08–12`（各自页面根作用域）；`01–07` 只消费 `var()`、不再写 token 块（`template.test.js` §10 会拦）。页面结构断言已改为方案 A/B 版式；如用户要继续微调某一页，改对应模板 + 该页 `08–12` 排版层，别动 `tokens.css` 的值。

遗留（有意没做）：理财面板 `T.wealthPanel` 有自己的设计系统与暗色块，本轮**没纳入图标替换**，里面仍有 emoji（`📝` 备注、`🔔` 待更新、`✅ 全亮 / 🌙 未全亮`、`📆` 定投计划、`🔴` 超预算）。要统一得先确认理财面板是否跟主壳共用同一套 `<ui-icon>`。

## 已排除

| 方向 | 为什么 |
|---|---|
| 给暗色单独写一套组件 CSS | 走变量映射 + 暗色选择器覆盖，亮色 :root 不动，避免两套样式长期分叉 |
| 改理财 `.wd-page` 配色 | wealth.css 已有独立暗色变量块，复查达标，未动 |

## 坑

- `--ink-950` 在亮色里既当文字色也当深色填充（侧栏背景、主按钮、分页选中态）；暗色把文字映射成浅色后，这几处填充必须显式改回主色，否则反白。
- 暗色覆盖块只列 `.card/.action-row` 等容器不够：内层白色小块（勾选圆、图标圆、商品封面、次按钮、删除钮、胶囊、进度槽）要逐个覆盖，否则白板浮在深背景上。
- bu 浏览器会话 resync / 切页后视口可能被压到 219px；重开 `new_tab` 才恢复 1280×960，窄屏截图不能当宽屏结论。
- `year_goals` 表起初没有 `rating` 列，档位写入会被 DB 层静默丢弃（页面内看着对、刷新就丢）；改 schema 必须 TABLES + COLLECTIONS + COLUMN_UPGRADES 三处齐改并重启 node。
- token 定义已统一收进 `css/tokens.css`（2026-12-18）：`style.css` 里一个 `:root` 都不剩，改配色别再去那里找变量；`template.test.js` §10 会拦回归。
- bu 的自动化 Chrome 窗口一旦被关掉就 `window binding timed out`，重开只是普通 profile，接不回去；此时改用 `chrome --headless=new --screenshot` + 同源 iframe 包一层强制 `data-theme="dark"` 取暗色图，比在桌面里点坐标稳。
- headless Playwright 读 Vue 根实例：`document.querySelector("#app").__vue_app__._instance` 为 null，必须用 `.__vue_app__._container._vnode.component.proxy` 再调 `goPage(key)`；`today` 无 UI 导航入口只能这样切，`countdown` / `recurring` 有按钮可点。
- v7 后 accent 小字不要落在 `--bg-1 / --mist` 或亮色 `--accent-soft` 上（`--accent #4C7A39` 在 `--bg-1` 上仅 4.36、在 `--mist` 上 4.27）：这类小字用 `var(--accent-deep)`（5.5+），或用 `var(--accent)` 落在 `--card` 上（4.9+）。`hm-mark.hist.on` 必须实底 accent，不能 `color-mix(accent 62%, card)`（亮 1.83 / 暗 2.5）。
- 01/02 有三处源色被 03 以同特异性后加载覆盖（`.svg-m/.sw-m` amber→cyan、`.kick-*` green→accent、`.ps-v` text→accent）；改这三处要么改 03 的覆盖要么同改两份，别只改 01/02。
- `03-dashboard.css` 与 `06-action-center.css` 在 today / countdown 有同特异性规则，靠 06 后加载生效；调整 `index.html` 加载顺序前先回归这两页。
- 固定/绝对定位的状态条（`.save-state` / `.data-source-note`）别贴视口右下，会压住滚动内容；v7 已收进侧栏 `.sb-status`（`position: static`），模板测试断言 `save-state` 与文案「仅保存在当前浏览器」仍在（`head.js`）。

## 验证

| 验什么 | 命令 | 结果 |
|---|---|---|
| 全量回归 | `node tests/run-all.js` | **16/16 通过，退出码 0**（2026-11-25） |
| 全量回归（补星期后） | `node tests/run-all.js` | **17/17 通过，退出码 0**（2026-12-07） |
| 全量回归（商业化改造后） | `node tests/run-all.js` | **17/17 通过，退出码 0**（2026-12-14） |
| 改造后目检 | CDP 截图 `.shots/ui-polish/after-*`（临时产物，gitignored） | 行动中心 / 奖励 / 复盘：图标为单色线性、卡片只留发丝阴影、行列表为分隔线、档位为分段控件；无白板、无横向溢出 |
| 日期星期渲染 | CDP 读 `.hero-date` / `.gt-info` | `2026-12-07 · 周一 · 2026-W50`、`周一 · 2026-W50 · 2026-12`；`hero-title-row` 无横向溢出 |
| 暗色逐页目检 | bu 截图 `shots/fix-0*.png` | 六页 + 设置弹层文字可读、无白板；浅色 `light-regress.png` 回归正常 |
| 年度目标档位 | 浏览器截图 `shots/yg-01/02/03.png` | 点档常亮 + 分色；排序未评价→不合格→合格→良好→优秀；同档后点在前；再点取消；暗色可读 |
| 全量回归（token 收敛后） | `node tests/run-all.js` | **21/21 通过，退出码 0**（2026-12-18） |
| 全量回归（午夜终端 v7 后） | `node tests/run-all.js` | **21/21 通过，退出码 0**，template 340 / 0（2026-12-21） |
| v7 全站审计（8861 副本） | `node .shots/ui-terminal/audit.mjs .shots/ui-terminal/after http://127.0.0.1:8861/` | 亮/暗 12 主页面 + 理财三页签 + 抽屉/弹层 + full 截图 90 张；consoleErrors 0；四档视口 1440/1280/1024/390 overflow 0；主题切换（侧栏 `.sb-theme` 与设置页两张 `.theme-choice` 卡）即时生效且刷新保持；对比度抽样 0 页低于 AA（`audit-report.json`，2026-12-21） |
| v7 对比度修复前后 | `audit.mjs` 对比度抽样（`contrast` 字段） | 修前 32 个页面有低于 4.5 项（`--faint` 3.09–3.35、accent on `--accent-soft` 4.28、`hm-mark.hist.on` 1.83/2.5）→ 修后 0 页（亮 `--faint #5E6E64` / 暗 `#73869A`、亮 `--accent-soft #F0F5EB`、accent-on-bg1/mist 小字改 `--accent-deep`、`hm-mark.hist.on` 实底；2026-12-21） |
| token 收敛零视觉变化 | `.shots/tokens-refactor/verify-tokens.mjs`（Playwright 拦截 CSS 前后对比） | 26 状态 computed-style 0 差异、token 计算值 0 差异、截图像素差 ≤0.004% 像素（Δ≤5，同 CSS 连拍噪声同量级）（2026-12-18） |
| 全量回归（五页排版 AABBB 后） | `node tests/run-all.js` | **22/22 通过，退出码 0**，template 334 / 0（2026-12-22） |
| AABBB 全站审计（8861 副本） | `node .shots/layout-aabbb/audit-aabbb.mjs .shots/layout-aabbb/final http://127.0.0.1:8861/` | 亮/暗 × 五页 + 行动三视图 + 理财三页签 + 今日/倒数/周期/奖励/设置 + dashboard 展开态：consoleErrors 0、overflow 0（1440/1280/1024/390）、对比度 0 页低于 AA、`audit-report.json`（2026-12-22） |
