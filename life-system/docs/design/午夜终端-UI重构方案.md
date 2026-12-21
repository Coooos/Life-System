# LifeOS UI 重构方案 · v7「终端」双主题

> 2026-12-21 · 分支 `feat/ui-night-terminal`（从 `dev` 出）
> 视觉原型：[`docs/design/LifeOS-三套视觉方案.html`](LifeOS-三套视觉方案.html) 的 **Scheme B · 午夜终端 Night Terminal（v3 深化稿）**（已由用户选定）
> 目标：把「午夜终端」的视觉语言落到真实 LifeOS 代码里，并保留一套同语言的**亮色版（日间终端 Daylight Terminal）**；两套主题可在应用内即时切换、持久化。

---

## 1. 目标与完成口径

### 1.1 必须做到

1. **全站换肤**：7 个主页面（行动中心 / 复盘 / 健康 / 理财 / 数据分析 / 奖励 / 设置）+ 3 个二级页（今日 / 倒数日 / 周期任务总览）+ 行动中心三视图（列表 / 看板 / 日历）+ 抽屉 / 弹层 / 确认框 / 提示条 / 空态 / 表单，全部按「终端」语言统一。
2. **双主题**：
   - 暗色 = **午夜终端 Night Terminal**（原型 B v3 配色：冷黑蓝底 `#0B1015`、面板 `#111821`、灰绿 `#A9CF8E`、等宽数字、10/6/4 圆角、无阴影）。
   - 亮色 = **日间终端 Daylight Terminal**（同一套版式 / 字体 / 圆角 / 留白，冷灰绿浅色画布 `#F1F3EE`、面板 `#FBFCF9`、深灰绿 `#4C7A39`）。
   - 主题走现有机制 `html[data-theme="light"|"dark"]` + `settings.theme`（`ls_theme` 同步），不改数据库、不改 schema、不改 server。
3. **主题切换体验**：
   - 设置页「外观」从两个小按钮升级为**两张主题预览卡**（左：日间终端，右：午夜终端；带迷你界面缩略图、选中态、aria-pressed）。
   - 侧栏底部新增**一键切换**按钮（当前主题名 + 线性图标 sun/moon），点一下 `light ↔ dark` 即时切换。
   - 刷新后保持（沿用 `Store.save("settings")` + `ls_theme`）。
4. **零回归**：`node tests/run-all.js` 21 套件全绿；浏览器控制台 0 error；所有页面亮/暗双主题无白板、无溢出、文字可读（WCAG AA）；1440 / 1280 / 1024 / 390 四档宽度复查。
5. **文档同步**：本方案、`07-地基.md` §6 设计系统、`06-设置与数据.md`、`status/shell/STATUS.md` + `status/README.md`、`08-变更日志-2026-12.md`。

### 1.2 明确不做

- 不改业务逻辑、规则数字、数据模型、server.js、db/schema.js、模板结构（除设置页「外观」卡与侧栏新增一键切换按钮外不改 DOM 结构）。
- 不引入构建步骤、不引入外部字体 CDN（字体自托管进 `assets/fonts/`）。
- 不恢复 C（软糖便当）/ D（瑞士网格）方案；原型评审页保留在 `docs/design/` 不动。

---

## 2. 设计系统 v7 · 终端（两套主题 token）

> **唯一真源**：`css/tokens.css`（亮 `:root` / 暗 `[data-theme="dark"]`）。
> 主壳分块（01–07）只消费 `var(--x)`，不写裸 `:root` / `[data-theme="dark"] {` token 块（`template.test.js` §10 守门）。
> 现有 token 名一个都不能删（测试断言 `mustTokens` 清单），只重设值 + 新增 v7 token。

### 2.1 共用尺度（两套主题一致）

| 类别 | 取值 |
|---|---|
| 圆角 | `--radius-lg: 10px`（面板 / 卡片 / 弹层 / hero）/ `--radius-md: 6px`（按钮 / 输入 / 中等容器）/ `--radius-sm: 4px`（标签 / 勾选框 / 小按钮 / 徽章）/ `--radius-pill: 999px`（仅圆点、圆环、滚动条等真圆） |
| 字体 | `--font: "Segoe UI", -apple-system, "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", "Noto Sans SC", sans-serif`（无衬线；中文回退系统字体）<br>`--mono: "JetBrains Mono", "SF Mono", Consolas, monospace`（自托管 400/500/600/700，`assets/fonts/jetbrains-mono-latin-*.woff2`）<br>`--serif: var(--font)`（保留旧名作别名，全站不再用衬线标题） |
| 字号阶梯 | `--fs-hero: clamp(42px, 4.6vw, 60px)` / `--fs-num: 34px` / `--fs-num3: 24px` / `--fs-title: 15px` / `--fs-body: 14px` / `--fs-note: 12.5px`；正文 `14px / 1.62` |
| 间距 | 保持 `--sp-1..8 = 4/8/12/16/20/24/32/48` |
| 数字 | `body { font-variant-numeric: tabular-nums; }`；所有关键数字（分数 / 金额 / 天数 / 百分比 / 日期 / 表格数值）显式 `font-family: var(--mono)` |
| 阴影 | 面板**无投影**，只留 1px 描边 + 顶部内高光 `inset 0 1px 0 var(--panel-highlight)`；`--shadow: none`、`--shadow-soft: none`；`--shadow-lift` 只给弹层 / 抽屉 / hover 浮起（暗色 `0 28px 70px rgba(0,0,0,.55)`，亮色 `0 20px 48px rgba(20,35,28,.16)`） |
| 背景 | 平涂 `--bg-0` + 极淡 36px 网格（`--grid-line`；暗色 `rgba(140,170,200,.022)`，亮色 `rgba(23,38,30,.035)`），去掉所有径向光晕 / 渐变氛围 |
| 焦点环 | `--focus-ring: 0 0 0 3px color-mix(in srgb, var(--accent) 26%, transparent)` |

### 2.2 暗色 · 午夜终端 Night Terminal（`[data-theme="dark"]`）

| Token | 值 | 用途 |
|---|---|---|
| `--bg-0` / `--bg-1` | `#0B1015` / `#0C1218` | 画布 / 次级画布（侧栏、条带） |
| `--card` / `--paper` | `#111821` | 面板 / 卡片 |
| `--mist` | `#16202A` | 槽 / 次级小面 / hover 底 |
| `--line` / `--line-soft` / `--line-strong` / `--line-hover` | `#1E2A36` / `#18222C` / `#2A3846` / `#33465A` | 描边 / 面板内分隔线 / 控件描边 / hover 描边 |
| `--text` | `#E9EFF5` | 主文字 |
| `--muted` | `#8B9BAC` | 次文字（对比 6.3:1） |
| `--faint` | `#6B7E91` | 微标签 / 装饰性文字（≥10px 只在非关键信息用） |
| `--ink-950/900/800/700/600/500` | `#E9EFF5` / `#DCE6EF` / `#C9D6E2` / `#B0C0CF` / `#93A6B8` / `#788B9D` | 文字梯度（旧组件兼容） |
| `--accent` / `--accent-deep` / `--accent-soft` / `--on-accent` | `#A9CF8E` / `#BCE0A2` / `#1A2A20` / `#0B1015` | 灰绿主色 / hover / 软底 / 主色上的字 |
| `--green` / `--green-soft` / `--teal` / `--teal-soft` | `#A9CF8E` / `#1A2A20` / `#A9CF8E` / `#1A2A20` | 同主色（语义统一为灰绿） |
| `--cyan` / `--cyan-soft` / `--sky` / `--sky-soft` | `#79B4C4` / `#15262C` / `#79B4C4` / `#15262C` | 次级冷色（折线 / 任务标签 / 链接） |
| `--amber` / `--amber-soft` | `#D3A15C` / `#2B2114` | 警示 / 待更新 / 评分星 |
| `--rose` / `--rose-soft` | `#D9838A` / `#2F1D20` | 危险 / 超支 / 下跌 |
| `--sidebar` / `--sidebar-soft` | `#0D131A` / `#0B1015` | 侧栏 |
| `--grid-line` / `--panel-highlight` / `--overlay` | `rgba(140,170,200,.022)` / `rgba(255,255,255,.03)` / `rgba(0,0,0,.62)` | 网格 / 面板顶高光 / 弹层遮罩 |
| `--ac-paper` / `--ac-paper-2` / `--ac-line` / `--ac-line-soft` / `--ac-ink` / `--ac-muted` | `#111821` / `#0E151D` / `#1E2A36` / `#18222C` / `#E9EFF5` / `#8B9BAC` | 行动中心工作台 |
| `--ac-teal` / `--ac-teal-deep` / `--ac-teal-soft` | `#A9CF8E` / `#BCE0A2` / `#1A2A20` | 习惯语义 |
| `--ac-task-soft` / `--ac-task-ink` | `#15262C` / `#8FC0CE` | 任务语义（cyan 族） |
| `--ac-amber-soft` / `--ac-amber-ink` | `#2B2114` / `#D3A15C` | 到期 / 目标 |
| `--ac-green-soft` / `--ac-green-ink` | `#1A2A20` / `#A9CF8E` | 正向 |
| `--ac-raise` | `#111821` | 行浮起面（配合透明底 + 分隔线） |
| `--hb-1..5-soft / ink / line` | 1 灰绿 `#1A2A20/#A9CF8E/#A9CF8E`；2 冷青 `#15262C/#8FC0CE/#79B4C4`；3 琥珀 `#2B2114/#D3A15C/#D3A15C`；4 玫瑰 `#2F1D20/#D9838A/#D9838A`；5 紫 `#221F33/#B4A6DC/#9F8FD0` | 看板习惯卡轮换色（降饱和） |
| `--blue-1..5` | `#D5E8C7` / `#BCE0A2` / `#A9CF8E` / `#1A2A20` / `#131D17` | 年度目标单色系（灰绿明度阶梯） |
| `--hm-1/2/3` + `--hm-1-ink/2-ink/3-ink` | `#23362A` / `#3C5B3A` / `#A9CF8E`；ink `#C7DCC0` / `#E6F0DE` / `#0B1015` | 热力图三阶（0 阶用 `--mist`） |
| `--rate-excellent/good/qualified/fail` | `#3E7A6B` / `#3E5F8C` / `#8A5C1C` / `#9E4747`（白字 ≥4.5:1，双主题共用） | 年度目标档位 |
| `--shadow` / `--shadow-soft` / `--shadow-lift` / `--focus-ring` | `none` / `none` / `0 28px 70px rgba(0,0,0,.55)` / `0 0 0 3px rgba(169,207,142,.28)` | 阴影 / 焦点 |

### 2.3 亮色 · 日间终端 Daylight Terminal（`:root`）

| Token | 值 | 用途 |
|---|---|---|
| `--bg-0` / `--bg-1` | `#F1F3EE` / `#ECEFE9` | 画布 / 次级画布 |
| `--card` / `--paper` | `#FBFCF9` | 面板 / 卡片 |
| `--mist` | `#E9EDE6` | 槽 / 次级小面 / hover 底 |
| `--line` / `--line-soft` / `--line-strong` / `--line-hover` | `#D8DFD6` / `#E5EAE2` / `#B6C3B8` / `#A9B9AC` | 描边 / 分隔线 / 控件描边 / hover 描边 |
| `--text` | `#111B16` | 主文字（17:1） |
| `--muted` | `#5B6B62` | 次文字（5.5:1） |
| `--faint` | `#7E8E84` | 微标签 / 装饰（≥3:1，只做非关键） |
| `--ink-950/900/800/700/600/500` | `#111B16` / `#1B2821` / `#2A3A31` / `#3E4F45` / `#55665C` / `#74857B` | 文字梯度 |
| `--accent` / `--accent-deep` / `--accent-soft` / `--on-accent` | `#4C7A39` / `#3C642C` / `#E6EFDD` / `#F7FBF2` | 深灰绿主色（对卡 4.9:1；按钮白字 4.8:1） |
| `--green` / `--green-soft` / `--teal` / `--teal-soft` | `#3F6E2F` / `#E6EFDD` / `#4C7A39` / `#E6EFDD` | 同主色 |
| `--cyan` / `--cyan-soft` / `--sky` / `--sky-soft` | `#2F6C7C` / `#E3EEF0` / `#2F6C7C` / `#E3EEF0` | 次级冷色 |
| `--amber` / `--amber-soft` | `#8A601C` / `#F4EBD9` | 警示 / 待更新 |
| `--rose` / `--rose-soft` | `#A8434B` / `#F6E4E5` | 危险 / 超支 |
| `--sidebar` / `--sidebar-soft` | `#F4F6F1` / `#EEF1EB` | 侧栏 |
| `--grid-line` / `--panel-highlight` / `--overlay` | `rgba(23,38,30,.035)` / `rgba(255,255,255,.72)` / `rgba(17,25,19,.42)` | 网格 / 顶高光 / 遮罩 |
| `--ac-paper` / `--ac-paper-2` / `--ac-line` / `--ac-line-soft` / `--ac-ink` / `--ac-muted` | `#FBFCF9` / `#F2F4EF` / `#D8DFD6` / `#E5EAE2` / `#111B16` / `#5B6B62` | 工作台 |
| `--ac-teal` / `--ac-teal-deep` / `--ac-teal-soft` | `#4C7A39` / `#3C642C` / `#E6EFDD` | 习惯 |
| `--ac-task-soft` / `--ac-task-ink` | `#E3EEF0` / `#2A5D6B` | 任务 |
| `--ac-amber-soft` / `--ac-amber-ink` | `#F4EBD9` / `#7E5A1C` | 到期 / 目标 |
| `--ac-green-soft` / `--ac-green-ink` | `#E6EFDD` / `#3F6E2F` | 正向 |
| `--ac-raise` | `#FFFFFF` | 行浮起面 |
| `--hb-1..5-soft / ink / line` | 1 `#E6EFDD/#3C642C/#4C7A39`；2 `#E3EEF0/#2A5D6B/#3B7A8C`；3 `#F4EBD9/#7E5A1C/#A67A2E`；4 `#F6E4E5/#934048/#B2575F`；5 `#ECE8F4/#5A4A8A/#7A68AE` | 看板习惯卡（低饱和） |
| `--blue-1..5` | `#35592A` / `#426E33` / `#4C7A39` / `#E6EFDD` / `#F1F4EC` | 年度目标单色系 |
| `--hm-1/2/3` + ink | `#D3E2C6` / `#A6C492` / `#4C7A39`；ink `#2F4A26` / `#1F341A` / `#F7FBF2` | 热力图三阶 |
| `--shadow` / `--shadow-soft` / `--shadow-lift` / `--focus-ring` | `none` / `none` / `0 20px 48px rgba(20,35,28,.16)` / `0 0 0 3px rgba(76,122,57,.25)` | 阴影 / 焦点 |

> 对比度已验算（WCAG）：亮色 text 17.1 / muted 5.5 / accent-on-card 4.9 / on-accent-on-accent 4.8 / amber 5.4 / rose 5.7 / cyan 5.7；暗色 text 15.4 / muted 6.3 / accent 10.2 / on-accent 10.9 / amber 7.7 / rose 6.4 / cyan 7.8。**实现后仍需用脚本对浏览器 computed style 复验**。

### 2.4 用色纪律（两套主题通用）

- 灰绿（accent）只给：主按钮、选中导航（图标/文字/左边条/淡底）、勾选态、进度条填充、正向数值/状态点、焦点环、选中标签页。
- 其他区域一律中性灰阶 + 1px 描边；amber / rose / cyan 只做语义（到期、危险、数据冷色）。
- 禁止：大面积渐变填充、彩色光晕（glow）、衬线标题、emoji 当图标（主题切换、商品封面除外）、16px+ 大圆角、卡片投影。
- 风格关键词：**等宽数据、中文优先标题、细描边、紧凑行距、安静留白**。

---

## 3. 组件与页面改造要点

### 3.1 全局壳（`01-base.css` / `02-layout.css` / `07-skin.css` / `head.js`）

- **字体**：`01-base.css` 顶部写入 4 条 `@font-face`（`JetBrains Mono` 400/500/600/700，`font-display: swap`，路径 `../assets/fonts/…`）；`body` 用 `var(--font)`、`14px/1.62`、`tabular-nums`、`color: var(--text)`；背景改平涂 `--bg-0` + 36px 网格（`background-image: linear-gradient(var(--grid-line) 1px, transparent 1px), …; background-size: 36px 36px;`），去掉 radial 光晕。
- **侧栏**：背景 `--sidebar`，右边框 `--line`；品牌 `sb-mark` = 36–38px 方形、`radius 10px`、背景 `--card`、1px `color-mix(accent 40%)` 描边、`--mono` 字母 `L`、`--accent` 色、无投影；`sb-name` 无衬线 17px/600；`sb-sub` 12px `--muted`。导航项 `.sb-item`：`radius 8px`、`--ink-600` 文字、图标 `--muted`；hover 淡底 `color-mix(accent 7%)` + 文字 `--text`；active = `--accent-soft` 底 + `--accent` 文字/图标 + 左侧 2px accent 条 + 1px `color-mix(accent 22%)` 描边。
- **侧栏一键主题切换（新增）**：在 `.sb-backup` 上方加按钮 `.sb-theme`（模板 `@click="setTheme(settings.theme === 'dark' ? 'light' : 'dark')"`，图标 `<ui-icon :name="settings.theme === 'dark' ? 'moon' : 'sun'" />`，文字 `{{ settings.theme === 'dark' ? '午夜终端' : '日间终端' }}`，右侧微标签 `⌘ 切换` 或 `LIGHT/DARK`）；样式同 `.sb-backup` 的尺寸语汇：1px `--line` 描边、`radius 6px`、`--card` 底、hover 边框 accent。`js/ui/icons.js` 补 `sun`、`terminal` 两个 Lucide 路径。
- **顶部提示条**（`.backup-tip` / `.msg` / `.save-state` / `.data-source-note` / `.action-undo-toast`）：`backup-tip` 改中性面板（`--card` + 1px `--line`、radius 10px、无绿色渐变底），图标 `--accent`，主按钮 `.btn-primary`；`save-state` 改深/浅同构的小胶囊（`--card` 底、1px `--line`、`--mono` 11px、无投影）；`data-source-note` 改 `--faint` 11px 等宽、贴右下，不挡内容（保持 position fixed）。
- **卡片 `.card`**：`background: var(--card)`、`border: 1px solid var(--line)`、`border-radius: var(--radius-lg)`、padding 18px 20px、`box-shadow: inset 0 1px 0 var(--panel-highlight)`；hover 边框 `--line-hover`。卡片标题：中文 15px/600、无衬线；标题图标 18–20px、颜色按语义（默认 `--accent` / `--muted`），不再套彩色圆底；如已有 `.card-title` 右侧说明文字改 `--mono` 11px `--muted`。
- **按钮**：`.btn` = 1px `--line-strong` 描边、`--card` 底、`--ink-800` 文字、radius 6px、padding 7px 13px、字重 500、`line-height: 1.2`、无投影；hover 边框 `--line-hover` + 文字 `--text`（不染绿）；`.btn-primary` = `--accent` 底 + `--on-accent` 字、600、无投影/glow，hover `--accent-deep`；`.btn-ghost` 透明底 `--muted`，hover `--mist` 底 + `--text`；`.btn-danger` 透明/软底 `--rose` 描边与文字；`.btn-sm` radius 4–5px；`.btn-xs` radius 4px。
- **输入 / 下拉 / 文本域**：`--bg-1`（暗）/`--card`（亮）底、1px `--line-strong`、radius 6px、padding 7px 10px、14px；focus 边框 `--accent` + 3px 淡光环；`accent-color: var(--accent)`。
- **分段控件**（`.seg-tabs` / `.seg` / `.ac-view-switch`）：容器 `--bg-1`/`--mist` 底 + 1px `--line`、radius 6px、内边距 3px；激活项 `--accent` 底 + `--on-accent` 字 600（终端签名）；未激活 `--muted`，hover `--text`。
- **标签 / 胶囊 / 徽章**：radius 4px（`.tag` `.badge` `.chip` `.type-badge` `.ac-tag` 等），`--mono` 10.5–11px、1px 描边（中性 `--line-strong` + `--bg-1` 底 + `--muted` 字），语义色走 soft bg + 语义 ink + 30% 同色描边；不再用 `999px` 胶囊（除非是真圆点）。
- **进度条**：高 4–6px、轨道 `--mist`、填充纯色 `--accent`（去渐变），radius 2px。
- **弹层 / 抽屉 / 确认框**：`--card` 底、1px `--line-strong`、radius 10–12px、`--shadow-lift`、遮罩 `--overlay`；标题 15px/600；正文 13.5px。
- **空态 `.empty-state`**：图标块 `--mist` 底 + 1px `--line`、radius 8px、`--muted`；标题 14px、说明 12.5px。
- **滚动条**：`::-webkit-scrollbar` 8px、轨道透明、滑块 `--line-strong` radius 999，hover `--line-hover`；`::selection` accent 25%。

### 3.2 设置页「外观」（`js/ui/templates/tail.js` + `07-skin.css`）

- 替换 `.theme-choices` 内部为两张卡片按钮（保留 `setTheme('light')` / `setTheme('dark')` 调用与 `:class="{active: settings.theme === 'light'}"`、`:aria-pressed`）：
  - 卡片内含 16:9 **迷你界面缩略图**（纯 HTML/CSS `span` 拼：侧栏条 + 顶条 + 两块面板 + 一颗灰绿主按钮，亮/暗各用对应 token 上色）、主题名（**日间终端** / **午夜终端**）、英文副标（`Daylight Terminal` / `Night Terminal`）、一句说明（「冷灰绿浅色 · 白天使用」/「冷黑蓝深色 · 夜间使用」）、右上角单选圆点（选中 = accent 实心 + 对勾）。
  - 选中卡：`border-color: var(--accent)` + 顶部 2px accent 条或角标 `当前`；未选中 hover 边框 `--line-hover`。
- `tests/template.test.js` 第 115 行原断言 `src.includes("☀️ 浅色") && src.includes("🌙 深色")` 改为断言新卡片文案：「日间终端」与「午夜终端」+ `setTheme('light')` / `setTheme('dark')`（第 116 行保持不变）。
- 说明文案同步：外观分组说明改为「日间终端 / 午夜终端两套主题，切换立即生效并记住选择」。

### 3.3 行动中心（`css/06-action-center.css` + 相关壳层）

- 顶部（`.action-topbar`）：三张指标卡 + 小月历 + 倒数日卡 + 视图切换，全部改平涂 `--card` 面板、1px `--line`、radius 10px；`gt-k` 小标签用 `--mono` 11px `--muted`（可加字母间距 .06em），`gt-v` 大数字 `--mono` 28–32px 600；`gt-score` 不再整块绿底 → 中性面板 + 大数字 `--accent` + 右侧分解用 `--mono`；`gt-bar` 进度条纯色。
- 小月历 `.mini-cal`：面板化；日期格 `--mono` 12px；今天 = 1px accent 边框 + accent 字；选中日 = accent 实底 + on-accent；休/假/节气标记保留语义但降饱和；箭头按钮 28px 方、radius 6px、1px line。
- 倒数日卡 `.countdown-panel`：面板化，图标 `--amber` 或 `--accent`，`cp-days` `--mono` 24px accent。
- 视图切换 `.ac-view-switch`：分段控件风格（容器 `--bg-1`、激活项 accent 实底）。
- 列表视图：`.ac-card` / `.ac-block` 面板化；**今日行动列表行去掉每行独立白卡 + 投影**，改透明底 + 行间 1px `--line-soft` 分隔线 + hover `color-mix(accent 4%)`；勾选框 19px 方形 radius 4px（未选 1px `--line-strong` 描边 + `--bg-1` 底；选中 accent 底 + on-accent 勾）；习惯行 `.ac-habit-ico` 方形 28px radius 6px `--accent-soft` 底 + accent 图标；任务行图标同理 cyan 族；行内标签 radius 4px 等宽；到期/今天琥珀、明天中性；`ac-section-head` 用 `--mono` 11px 大写感标签。
- 看板：列容器 `--bg-1` 底 + 1px `--line`，每列标题 `--mono`；任务卡 `--card` + 1px line + radius 8–10px + 无投影；习惯卡用 `--hb-*` 低饱和软底 + 左侧 3px 色条 + 4px 标签。
- 日历：月格 1px `--line-soft` 分隔、非本月日 `--faint`、今天 accent 描边；chip 圆角 4px、等宽小字；节假日/调休/倒数日/跳过/改期/错过保持语义色但降饱和、无重影。
- 抽屉：右侧滑出 `--card` 面板、左边 1px `--line-strong`、`--shadow-lift`；分节标题 `.ac-drawer-label` 改 `--mono` 11px `--muted`；输入/按钮沿用新语汇；底部操作按钮区保持。
- 今日页（`T.today`）：`.today-command-center` 去渐变 → 面板 + 1px line；`.today-week-brief` 分格保留但底色 `--card`、分隔 `--line`；主行动按钮 accent。
- 倒数日页 `.countdown-hero`：去渐变 → 面板，大数字 `--mono` accent；列表卡片同款。
- 周期总览 `.recurring-*`：卡片面板化、分组标题等宽、状态徽标 4px 圆角。

### 3.4 数据分析 / 复盘 / 健康 / 奖励（`css/03-dashboard.css` / `05-health.css` + 对应模板）

- **数据分析**：`.dk-score` 深色绿渐变卡 → 中性面板（`--card` + 1px line + 顶部内高光），大数字 `--mono` 600 `--accent`，副标 `--mono`；KPI 其它卡面板化，图标去彩底；`本月任务` 四格 `--bg-1` 底 + 1px line + radius 6px，数值 `--mono`；坚持情况/月评分构成进度条纯色 accent；每日打卡柱状图、星期节律、五维雷达、近 6 月积分柱：线/柱用 `--accent` + `--cyan`，网格线 `--line-soft`，坐标文字 `--faint` 等宽；年度热力图用 `--hm-*` 三阶（0 阶 `--mist`）。
- **复盘**：`.review-brief` 去渐变 → 面板；两个大数字 `--mono` accent；五颗星：未选 `--line-strong`、选中 `--amber`；输入框/按钮统一；收支卡、明细表、分类占比条改「终端表格」（表头 `--mono` 11px `--muted`、行分隔 `--line-soft`、金额 `--mono` 靠右、支出 `--rose`、收入 `--green`）。
- **健康**：四张概览卡面板化，数值 `--mono` 大号；`.h-chart-empty` 空态 `--mist`；体重折线 `--accent`、目标线 `--amber` 虚线；训练热力图用 `--hm-*`；记录行分隔线化；按钮与输入统一。
- **奖励**：积分三统计卡面板化 + 大数字 `--mono` accent；商品网格卡片 `--card` + 1px line + radius 10px + 无投影（hover 边框 `--line-hover` 轻微上浮 `translateY(-1px)`），商品封面 emoji 圆底改 `--mist` 方形圆角 8px；积分/按钮/流水分隔线统一。

### 3.5 理财面板（`css/wealth.css` + `wealth-panel` 模板）

- `.wd-page` 顶部 12 个 token 别名保持不变（`--bg/--border/--border-strong/--ok-bg/--warn-bg/--danger-bg/--up/--down/--warn/--radius-md/--shadow/--font`，测试守门），其中 `--radius-md` 改 8px、`--shadow` 改 none（或 `inset 0 1px 0 var(--panel-highlight)` 走组件规则）。
- 总资产数字 `--mono`；页签 `.wd-tabs` 用分段控件（激活 accent 实底）；总仓位条去掉亮绿渐变 → 纯色 `--accent` 轨道 `--mist`，长期仓/交易仓图例色改 accent/cyan；持仓表格 `--mono` 数值、行分隔 `--line-soft`、删按钮 hover `--rose`；表单输入/按钮统一（`+ 添加持仓` 用 `.btn-primary` 语汇：accent 底 + on-accent 字）；提示条 `--warn-bg`/`--ok-bg` 降饱和；三张标的卡（年线档位 / 估值定投 / PE 定投）面板化、标题中文 14px/600 + 状态徽标 4px；暗色跟随 `html[data-theme="dark"] .wd-page`，不新增 token 名。
- 涨红跌绿（`--up/--down`）语义**不改**；可在两套主题里微调明度保证可读（红 `#C25555`/暗 `#E58A8A`，绿 `#3F8A5A`/暗 `#7CC79A`），但不得互换。

### 3.6 响应式与细节

- 保持现有断点布局（≤920 侧栏抽屉；≤1180 顶部三卡折行；≤1000 设置单列；≤720 移动端单列）。只改皮肤不破坏栅格；每页在 1440 / 1280 / 1024 / 390 复查无横向滚动、无文字截断、无小盒大字。
- 动效：transition 120–160ms（border-color / background / color）；hover 不上浮超过 1px；无闪烁/脉冲/glow 动画。
- 打印样式（若已有）不破坏。

---

## 4. 技术方案与文件职责

| 文件 | 负责 | 说明 |
|---|---|---|
| `assets/fonts/*.woff2` + `README.md` | 已备好（自托管 JetBrains Mono） | 400/500/600/700，latin 子集，约 86KB |
| `css/tokens.css` | **重写** v7 双主题 token（§2） | 保留所有 mustTokens 名；新增 `--line-soft/--line-hover/--faint/--cyan/--cyan-soft/--grid-line/--panel-highlight/--overlay/--hm-*` 等 |
| `css/01-base.css` | `@font-face`、body 基础排版/背景、全局组件（card/btn/input/modal/empty/heatmap/表格）源头色值清理 | 把 `#fff`/旧蓝/旧绿硬编码换成 token 或新规则；不新增 `:root` 块 |
| `css/02-layout.css` | 侧栏、备份/主题按钮、行动行、商品网格、顶部三卡/月历、复盘摘要、目标列表 | 同上；把旧暖纸/白色硬编码换 token |
| `css/07-skin.css` | **重写**为 v7 全局终端换肤层（壳 + 通用组件 + 跨页 hero + 设置页外观卡样式） | 不再保留 v6 暖纸块；禁止裸 `[data-theme="dark"] {` token 块（只允许选择器覆盖） |
| `css/06-action-center.css` | 子 Agent A：行动中心/今日/倒数日/周期总览/看板/日历/抽屉 | 只改此 CSS（+ 必要的模板 class 微调，不改测试断言的字符串） |
| `css/03-dashboard.css` + `css/05-health.css` | 子 Agent B：数据分析 / 复盘 / 奖励 / 健康 / 设置页（除外观卡） | 同上 |
| `css/wealth.css` | 子 Agent C：理财面板 | 守 12 个 `.wd-page` token 规则 |
| `js/ui/icons.js` | 新增 `sun` / `terminal` 图标路径 | Lucide 24×24 |
| `js/ui/templates/head.js` | 侧栏新增 `.sb-theme` 一键切换按钮 | 不改原有导航结构 |
| `js/ui/templates/tail.js` | 设置页「外观」两张主题预览卡 | 保留 `setTheme('light'/'dark')` |
| `tests/template.test.js` | 更新 §主题断言（新文案）+ 可补 v7 token 守护断言 | 不削弱既有断言 |
| `docs/design/午夜终端-UI重构方案.md` | 本方案 | 已存在 |

**加载顺序**（`index.html` 不改）：`tokens.css → 01-base → 02-layout → 03-dashboard → 04-icons → 05-health → 06-action-center → 07-skin → wealth.css`。
**测试守门**（`tests/template.test.js` §10）：所有 `css/*.css` 必须都被 `index.html` link；`tokens.css` 最先、`wealth.css` 最后；`tokens.css` 首行级含 `:root {` 与 `[data-theme="dark"] {`；01–07 里不得出现行首 `:root {` / `[data-theme="dark"] {` token 块；`wealth.css` 的 `--*:` 定义只能有允许的 12 个。

---

## 5. 执行编排（先基础层 → 再并行子 Agent → 合并验收）

### 阶段 0 · 准备（已完成 / MainAgent）
- [x] 方案文档（本文件）
- [x] 字体下载到 `assets/fonts/` + README
- [x] 从 `dev` 切出 `feat/ui-night-terminal`（**不提交** `js/data/wealth-market.js` 的既有改动、`docs/research/`、`docs/design/LifeOS-三套视觉方案.html` 原型文件）
- [x] 基线：`node tests/run-all.js` 21/21 绿；Playwright 现状截图 `.shots/ui-terminal/before/`（14 张）
- [x] 副本库验收法：`.shots/ui-terminal/` 下放应用副本 + 复制主库 + 自定义端口（如 8861）起服务，**严禁对 8848 主库做写入 / 点击打卡 / 切主题落库**；8848 只做只读截图。

### 阶段 1 · 基础层（Organizer 亲自或 1 个子 Agent，串行，先提交）
1. 重写 `css/tokens.css`（§2 双主题；核对 mustTokens 全在）。
2. 重写 `css/07-skin.css`（全局壳 + 通用组件 + 跨页 hero + 主题预览卡样式）。
3. 清理 `css/01-base.css`、`css/02-layout.css`：`@font-face`、body 背景/排版、旧硬编码色 → token、侧栏与卡片/按钮/输入等源头规则对齐 v7；不破坏布局。
4. `js/ui/icons.js` 加 `sun`、`terminal`；`head.js` 加 `.sb-theme` 一键切换；`tail.js` 改外观两张预览卡；同步 `tests/template.test.js` 主题断言（+ 可补 v7 token 断言）。
5. 跑 `node tests/run-all.js` 确认仍全绿；Playwright 截 `after-foundation/`（行动中心 + 设置 亮暗）自检后提交 `feat(ui): 重设终端双主题 token 与全局壳层`。
6. 把基础层提交打成一个基线 commit，供并行 worktree 使用。

### 阶段 2 · 三个并行子 Agent（各自独立 git worktree，从阶段 1 提交出）
> 由 Organizer 用 `git worktree add` 在 `Tools/.worktrees/<name>` 建；每个 worktree 只自己改自己的文件；完成后各自跑 `node tests/run-all.js` + 用 `.shots/ui-terminal/` 副本库起独立端口截图自检，再汇报「改动文件 / 关键决策 / 截图路径 / 遗留问题」，由 Organizer 依次 `git merge --no-ff` 回 `feat/ui-night-terminal`。

| 子 Agent | 工作树 | 独占文件 | 验收截图（亮+暗） |
|---|---|---|---|
| **A · 行动域** | `wt-terminal-action` | `css/06-action-center.css`（必要时 `templates/action-center.js`、`today.js`、`countdown.js`、`recurring.js` 的 class 微调，不能破坏测试断言的字符串） | 行动中心（列表/看板/日历）、今日、倒数日、周期总览、任务抽屉 |
| **B · 洞察域** | `wt-terminal-insight` | `css/03-dashboard.css`、`css/05-health.css`（必要时 `templates/dashboard.js`、`review.js`、`shop.js`、`health.js` 微调） | 数据分析、复盘、健康、奖励（+ 设置页设置分组样式统一） |
| **C · 理财域** | `wt-terminal-wealth` | `css/wealth.css`（必要时 `templates/wealth-panel.js` / `wealth-panel.js` 的 class 微调；不新增 `.wd-page` token 名） | 理财 仪表盘 / 评分台账 / 设置 |
| **D · 审计（合并后）** | 无（主树只读审计 + 写报告） | `.shots/ui-terminal/qa-report.md`（不提交） | 全站 7 页 + 3 二级页 + 三视图 × 亮暗 × 1440/1280/1024/390；控制台错误；对比度；交互（切主题即时生效 + 刷新保持、切页、开抽屉、开弹层） |

> 合并冲突预期：A/B/C 互不触碰同一文件；如模板文件被基础层改过，子 Agent 需先 `git merge feat/ui-night-terminal` 再动手。

### 阶段 3 · 集成验收（Organizer + D）
1. 串行合并 A/B/C（`--no-ff`），删 worktree 与分支；全量 `node tests/run-all.js` 21/21。
2. 建应用副本（`.shots/ui-terminal/appcopy/` = 工作树文件去掉 node_modules/.shots/.git/db，再复制 `db/life-system.db` → `appcopy/db/`），起 8861 服务；D 执行截图与交互脚本：
   - 页面：`action-center(list/board/calendar)`、`today`、`countdown`、`recurring`、`review`、`health`、`wealth(3 tab)`、`dashboard`、`shop`、`mine`；主题 `light`/`dark`；视口 1440×950、1280×900、1024×800、390×844。
   - 断言：`console error = 0`；`pageerror = 0`；`document.documentElement.scrollWidth <= innerWidth + 1`（390 检查）；亮/暗各页关键区域 computed color 对比度 ≥4.5（正文/次文字/按钮/徽章）；主题切换：点 `.sb-theme` → `data-theme` 翻转 + 刷新后保持（副本库）；点设置两张卡片同样生效；`saveState` 正常。
3. Organizer 亲自逐张看截图（Read），列出并修复视觉问题（白板、对比度、溢出、标题换行、圆角不一致、残留暖纸色/亮绿），必要时再派子 Agent 修；复跑测试 + 截图直至干净。
4. 截图归档：`.shots/ui-terminal/after/{theme}-{page}.png`（最终版），供最终回复挑选展示。

### 阶段 4 · 文档、状态与提交
- 更新 `.Agent/knowledge/07-地基.md` §6 为「设计系统 v7 · 终端双主题」（新 token 表、字体/圆角、主题切换位置、组件口径；删掉过时的 v6 暖纸描述）。
- 更新 `.Agent/knowledge/06-设置与数据.md` §1/§4.5（外观两张预览卡 + 侧栏一键切换）、必要时 `README.md` 提一句双主题。
- 更新 `.Agent/status/shell/STATUS.md`（新任务行 S-009 + 坑 + 验证表）与 `.Agent/status/README.md` shell 行日期/状态。
- 跑 `node .Agent/skills/git-diff-knowledge-update/sync-knowledge.mjs --apply` 追加 `08-变更日志-2026-12.md`，检查受影响章节。
- `pwsh -File tools/agent-lint.ps1` → error=0。
- 提交（点名文件，绝不带上 `js/data/wealth-market.js`、`docs/research/`、`docs/design/LifeOS-三套视觉方案.html` 除非有意单独提交）：
  1. `feat(ui): 重设终端双主题 token 与全局壳层`（tokens / 01 / 02 / 07 / fonts / icons / head / tail / 测试断言）
  2. `feat(ui): 行动中心与今日页终端化换肤`（A）
  3. `feat(ui): 分析复盘健康奖励页面终端化换肤`（B）
  4. `feat(ui): 理财面板终端化换肤`（C）
  5. `docs(design): 记录午夜终端 UI 重构方案与知识库同步`
- 全部完成、测试全绿后 `git switch dev && git merge --no-ff feat/ui-night-terminal && git branch -d feat/ui-night-terminal`（本地合并，不 push，除非用户要求）。

---

## 6. 风险与回滚

| 风险 | 对策 |
|---|---|
| 模板字符串被 `tests/template.test.js` 精确断言，改文案破测试 | 外观卡保留 `setTheme('light'/'dark')` 调用；仅更新第 115 行对应断言；模板其它改动只加 class/装饰节点，不改已断言文本 |
| 旧 CSS 里大量 `#fff` / 旧蓝 / 旧绿在暗色浮白板 | 基础层清理 01/02；A/B/C 在自己文件里逐块检查暗色；审计脚本按页面扫「亮色块浮在深底」并逐张看图 |
| v6 暖纸色残留（`#f1eee6`、`#0f9068`、`#39e6ad`、`#fcfaf4` 等） | 收尾 grep `css/` 确认旧值只出现在注释，不参与生效规则；以 computed style 抽检为准 |
| 两套主题下都「太花」 | 用色纪律：accent 只做状态/主动作/选中；无渐变、无 glow、无大色块；卡片无投影 |
| 并行 worktree 合并冲突 | 每个子 Agent 独占文件；基础层先提交；如冲突由 Organizer 在 `feat/ui-night-terminal` 解 |
| 真实主库被测试写脏 | 只允许 `.shots/ui-terminal/appcopy` 副本库 + 8861 端口做写操作；8848 只读；收尾核验主库 hash 未变（可选 `Get-FileHash db/life-system.db` 前后对比） |

---

## 7. 附：关键参考（原型 B v3 摘要）

- 顶栏/系统条：高 42px、底色 `#0D131A`、10.5px 等宽字，左侧 `● LifeOS / 今日`，右侧 `本地数据 · 20:14`。
- 侧栏：76px 图标轨；当前真实应用保留 200px 文字侧栏（布局不动），只换皮肤：方形描边 logo、8px 导航项、选中淡绿底+accent 字+左条。
- 面板标题：中文 13.5/600 + 右侧等宽 meta（本应用通过标题区已有 `.card-title` 呈现，可给关键卡右侧说明加等宽样式）。
- 列表行：19px 方形复选框（4px 圆角）、单行标题 + 内联说明（10px muted）、右侧 4px 等宽小徽标（中性描边；今天琥珀）。
- 数据展示：所有数字 JetBrains Mono + tabular-nums；面板之间 12px 间距；面板内边距 15–17px；面板描边 1px、圆角 10px、顶部内高光。