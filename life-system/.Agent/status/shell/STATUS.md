# shell · 当前状态

> 主壳、页面路由、渲染模板、样式。
> 上次更新：2026-12-31

## 正在做

- 最近交付待验收：S-017 第三套主题「石墨终端 Graphite Terminal」（`feat/theme-graphite` 1 提交 `0cba37e`，`--no-ff` 合入 `dev` `07b9f37`；`tokens.css` 末尾 `[data-theme="dark"][data-palette="graphite"]` 覆盖块，`settings.theme` 三值 `light/dark/graphite`，设置页三张预览卡 + 侧栏 `.sb-theme` 一键循环，`index.html` theme-color 跟 `data-palette`；`template.test.js` 560 通过 / `store.test.js` 144 通过 / 全量 51 套件通过，副本库真机验收 33 通过 / 0）。
- 上一交付待验收：S-016 侧栏尺寸改回方案 B · 80px（`feat/ui-sidebar-80` 2 提交 `a37253b` / `19e3f9b`，`--no-ff` 合入 `dev` `d451442`；轨道 62→80px，导航 13px / 图标 20 / 单项约 64×50，`template.test.js` 531 通过 / 全量 48 套件通过，副本验收 50 通过 / 0）。
- 上一交付待验收：S-015 方案 A「上下分卡 · 习惯胶囊条」+ 侧栏再缩 30%（`feat/ui-habits-split` 2 提交 `c685bb4` / `efd74fb`，`--no-ff` 合入 `dev` `e699818`；行动中心列表拆「今日习惯」胶囊卡 +「今日任务」卡，侧栏 88→62px，`template.test.js` 530 通过 / 全量 48 套件通过）。
- 早期待验收（均已合入 `dev`）：S-014 方案 B「图标轨道 · 宽幅」+ 习惯子任务（`feat/ui-plan-b-rail` 3 提交 `bffde45` / `488535f` / `bbaaaf7`，`--no-ff` 合入 `dev` `eb30e92`；schema v20，主库已迁移、8848 PID 25384）；S-008 token 收敛、S-009 午夜终端 v7、S-010 五页排版 AABBB、S-011 奖励 B + 设置 C、S-012 体检两轮、S-013 第三阶段收尾 / v1.5.0。

## 下一步

- 等用户验收 S-017（石墨终端灰色主题）；顺带验收 S-015（方案 A 习惯胶囊 + 任务卡）与 S-016（侧栏 80px 方案 B）以及 S-014。
- 仍待用户确认的小项（不阻塞）：`R.POINTS.financeExpenseReview` 已无代码调用，是否下线走 SOP-3；`docs/REQUIREMENTS.md` 与历史文档里「快速捕捉」的旧描述是否要一起清。
- 改样式只改 `css/tokens.css`；页面排版层叠 `08–14`，`01–07` 只消费 `var()` 不写 token；页面结构断言已按方案版式。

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
- **多 agent worktree 的 junction 坑**：`git worktree remove --force` 会顺着 `node_modules` / `mcp\node_modules` 的 junction 把**主目录**里的目标内容一起删掉（2026-12-22 两次踩到，主 `node_modules` 与 `mcp\node_modules` 被清空，`mcp` 套件静默跳过）。删 worktree 前先 `cmd /c rmdir <wt>\life-system\node_modules` 与 `mcp\node_modules` 解除 junction；已删就从 `.shots/hc2-ui/node_modules` 复制回 playwright，并在主目录 `mcp/` 重跑 `npm ci`。
- **`--focus-ring` 是 box-shadow 值**：写 `outline: var(--focus-ring)` 是无效声明；焦点环统一 `outline:none; box-shadow: var(--focus-ring)`。`.btn:disabled{opacity:.45}` 会把承载信息的禁用按钮压到不达 AA，需要时在页面层用更高特异性恢复。
- **`new Date().toISOString().slice(0,10)` 是 UTC 日期**：UTC+8 凌晨 0–8 点会错记成前一天；记录日期只用 `E.today()` / 理财 `wdToday()`。
- **`--breakpoint` 转纵向轴**：flex 容器 `flex-direction: column` 后子项的 `flex-basis` 被当成高度基准（11 `.wd-desk-head-l` ≤720 已重置 `flex: 0 0 auto`）。
- **主题别只读 `data-theme`**：石墨终端 DOM 是 `data-theme="dark"` + `data-palette="graphite"`（复用暗色结构规则，只在 `tokens.css` 末尾覆盖配色）；新增 / 判断主题走 `app.js` 的 `THEME_ORDER` / `THEME_META`，同时改 `store.js mergeSettings`、设置页预览卡、`14-settings-ops.css` 缩略图、`index.html` theme-color 脚本（`attributeFilter` 要带 `data-palette`）。

## 验证

| 验什么 | 命令 | 结果 |
|---|---|---|
| S-014 合并后全量回归 | `node tests/run-all.js` | 48/48 通过，退出码 0（2026-12-26） |
| 方案 B 副本验收 + 真库迁移 | `.shots/ui-plan-b/verify-real.cjs http://127.0.0.1:8867/`；`POST /api/shutdown` → `/api/db/stats` | 143 通过 / 0 失败；主库 v20、PID 25384（2026-12-26） |
| S-015 方案 A 全量测试 | `node tests/run-all.js`（worktree `habits-split`） | 48/48 通过；`template.test.js` 530 通过 / 0（2026-12-27） |
| S-015 副本验收 | `.shots/habits-split-verify/verify.cjs`（副本库 + 端口 8869，Playwright 1440×900 / 1920×1080 / 1366×768） | 139 通过 / 0 失败，0 console error；侧栏 62px、胶囊 36px、习惯卡约 92px（2026-12-27） |
| S-016 侧栏 80px 全量测试 | `node tests/run-all.js`（worktree `sidebar-proposals`） | 48/48 通过；`template.test.js` 531 通过 / 0（2026-12-27） |
| S-016 副本验收 | `.shots/sidebar-proposals-verify/verify.cjs`（副本库 + 端口 8870，Playwright 1440×900 / 1920×1080 / 1366×768） | 50 通过 / 0 失败，0 console error；侧栏 80px、单项 63×51.9、图标 20、保存状态 12.5px（2026-12-27） |
| S-017 石墨主题全量测试 | `node tests/run-all.js`；`node tests/template.test.js`；`node tests/store.test.js` | 51/51 套件通过；template 560 通过 / 0；store 144 通过 / 0（2026-12-31） |
| S-017 副本验收 | `.shots/gray-verify/verify.cjs`（副本库 `.shots/gray-verify/verify.db` + 端口 8869，Playwright Chrome 1440×900） | 33 通过 / 0 失败，0 console error；三卡可切、石墨 `data-theme=dark`+`data-palette=graphite`、刷新保持、侧栏 light→dark→graphite 循环（2026-12-31） |
