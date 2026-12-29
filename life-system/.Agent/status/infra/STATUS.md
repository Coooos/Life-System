# infra · 当前状态

> 跨功能的地基：仓库归属、知识库与文档结构、测试框架、提交流程。
> 上次更新：2026-12-29

## 正在做

- 2026-12-29 指令文件精简（`docs/agent-trim`，待合 `dev`）：9 份给 AI 看的文件 1318 行 / 114KB → 639 行 / 50KB（AGENTS 110→54、skills.md 256→156、git-flow 222→143、experience 382→79、git-diff 83→29、diagnosing-bugs 79→34、tdd 42→22、grill 39→20、00-索引 §四 6→4 条）；删三处重复的 skill 描述、已进测试/lint 的规则、已修的一次性坑；AGENTS 章节重排后 §7→§5，引用已同步。
- 最近合并：`feat/ui-review-fun`（`1411346` 代码 + `c0d8b2d` 知识册）已 `--no-ff` 合入 `dev` `f0a12ec`：复盘旧「生活趣事」独立卡下线、趣事并入周复盘第 4 项（`weekSummaries.fun`，schema 20→21，`tools/migrate-fun-events.js` 迁历史数据）；日历按当月实际周数 4–6 行（`--cal-weeks`）且点格子建任务；看板已完成列收起、年度目标展开滚动、备份防连点、设置页路径换行等 12-26 审查项；全量 49 套件通过（template 539/0，migrate-fun-events 27/0），`agent-lint` 0/0；主工作区已切回 `dev`，8848 已重启（PID 14932，schema v21 / `fun` 字段生效）。
- 2026-12-29 机器化检查补齐（`chore/agent-guard-checks`，已合 `dev`）：`/api/health` 回 `startedAt` + `tools/check-server-fresh.ps1`；新测试 `schema-consistency`（9/0）、`syntax`（75 文件），全量 51 套件；`agent-lint` 加 SUITES 对齐 / 知识册最后核对新鲜度 / `[DEBUG-` 残留 / `life-system/.git` 空壳；`git-guard` 加提交邮箱；`pre-push` 加 main/dev 非快进拦截 + 先跑 lint；新增 `pre-rebase` 自动备份；`life-system/.git` 空壳已删。8848 目前仍是旧进程，重启后才过 `check-server-fresh.ps1`。
- 无在办开发任务。最近完成（均已 `--no-ff` 合入 `dev`、未推送）：**L-028 知识库卫生整理**（status 瘦身、变更日志压成一行摘要、索引去重、knowledge 每册加「最后核对」、agent-lint 加上限 / 重复 / 日期检查、知识库更新挪到 merge 前）；L-027 借鉴 mattpocock/skills 增加 grill / tdd / diagnosing-bugs 三个动作册；L-026 静默任务 + 本地应用化 + SQLite WAL（实机验收通过）；L-025 每日早报 / 晚报 / 周报闭环；L-024 定时从页面搬到服务端。
- **L-028 已合入 `dev` 待验收**（`docs/agent-knowledge-hygiene`，`--no-ff` 合并 `82c5d9b`）：已吸收 `feat/year-goals-2027` 的文档与日志；合并冲突两处（08 变更日志 / status README）已人工合并，全量 48 套件与 agent-lint 复验通过。

## 下一步

- 旧生活趣事数据迁移待用户确认：`node tools/migrate-fun-events.js --dry-run` 显示 10 条旧趣事可写入 6 个周复盘（2026-W39…W45）；确认后先备份再 `--apply`（脚本幂等）。
- 把本地 `dev` 推远端（先确认 Clash 代理 7897 已起；这一批含 L-023~L-028）。
- 等用户拍板 3 件事（见下方「未决」）：仓库转 public、历史邮箱、目录层级。
- L-027 的三个新 skill 先用起来；连着两次觉得好使，再考虑要不要第 4 个（`code-review`，未定）。

## 已排除

| 方向 | 为什么 |
|---|---|
| 直接拆 `knowledge.md` | 已解决（2026-11-13）：先改脚本再拆——`sync-knowledge.mjs` 现按月份定位 `08-变更日志-YYYY-MM.md`，不存在则自动建册；旧「硬编码单文件 + §7 锚点」的隐患已消除 |
| 现在合并两个 git 仓库 | 涉及改写/作废提交历史，不可逆（改为把旧 `life-system/.git` 移出仓库，不动历史） |
| 通读 76KB 的 knowledge | 按章节查就够，整读等于自造上下文卡车 |
| 单独维护一份 RULES.md / TODO.md | 规则本来就在 `AGENTS.md` §2–§6，同一规则两处正文必然打架（已删） |
| 给每个 feature 预先建 STATUS | 空状态比没有更糟，会让下个会话以为这里有人在干 |
| 开源时保留真实数据做 demo | 截图与 seed 全部改虚构示例，真实快照只留在 `_private/` |
| 整套安装 mattpocock/skills（27 个）或用它的 issue tracker 流水线 | 会和现有 `status/` 状态机、SOP-1~11、`.githooks/` 抢方向盘，且它不知道本项目的 8848 重启、schema 三处齐改、`run-all` 48 套件等硬约束。只借 3 个动作册（grill / tdd / diagnosing-bugs），2026-12-26（L-027） |

## 坑

- **仓库根是 `LifeOS/`（原 `Tools/`），不是 `life-system/`。** 提交时路径前缀要带 `life-system/`；`life-system/.git` 别在项目目录里单独 init 仓库（`agent-lint` 会拦）。
- 改 `db/schema.js` 或 `server.js` 后必须重启 8848 上的 node 进程，否则验的是旧进程。
- **推 GitHub 要走代理**：直连 `github.com:443` 会被 reset，需 `-c http.proxy=http://127.0.0.1:7897`（本机 Clash 端口）。
- **`main` 现在只放稳定版**：日常提交进 `dev`，往 `main` 提交会被分支模型打脸。
- 新提交别用 `kjm@zixel.cn`（工作邮箱，仓库要开源），统一 `Coooos@users.noreply.github.com`。
- **发版 / hotfix 合并 `main` 后必须回灌 `dev`**（`git switch dev && git merge --no-ff main`），否则 `dev` 缺 tag 提交，下轮发版会重复或冲突。
- **本机原仓库身份是 `KJM <kjm@zixel.cn>`**，2026-12-07 已改为仓库级 `Coooos`；换机器后先 `git config user.email` 核一遍再提交。
- **`git add -A -- life-system/` 会顺带 `tools/oneoff/` 的临时脚本**：暂存只点名文件；提交前跑 `tools/git-guard.ps1` 把黑名单和消息格式一次过。
- **本机 `git.exe` 在 `E:\Git\cmd`，profile 里还可能有同名别名**：脚本里一律用 `(Get-Command git -CommandType Application).Source` 取绝对路径再调，别直接 `& git`（会绕成递归、报 call depth overflow）。Windows 上 `where git` 会命中三个路径，必须取第一个。
- **本机没有 PowerShell 7**：`sh` 里找不到 `pwsh`，hook 退到 `powershell.exe`（5.1）。5.1 按 ANSI/GBK 读脚本，所以 `git-guard.ps1` 必须存成 **UTF-8 带 BOM**，否则中文直接语法报错；用 `Edit`/`Write` 改完要重新补 BOM。`tools/service-*.ps1`（安装 / 运行 / 看门狗 / 卸载）同理，必须 UTF-8 带 BOM 兼容 5.1 与 7。
- **看门狗靠计划任务每分钟触发**：`service-watchdog.ps1` 本身只跑一轮就退出，不是常驻进程；防并发靠 `logs\watchdog.lock`（60 秒内视为在跑），别在脚本外另起循环重复拉起。安装 / 卸载脚本都可重复执行，先反注册旧任务再登记，不会自动启动或杀现有进程。2026-12-26 L-026 起计划任务为 Server / Watchdog / Tray 三条，动作统一经 `service-hidden.vbs` 隐藏；看门狗 health 不通时**优先 `Start-ScheduledTask <prefix>-Server`**（IgnoreNew 去重），任务不存在才回退隐藏直启；托盘重启与卸载 `-StopServer` 都先走 `POST /api/shutdown` 优雅停（checkpoint 后关库），失败才强杀。
- **`aiReviews` 是脚本独占集合，写它必须先读全量**：它不在 `RULES.KEYS` 里，前端不会替你合并；脚本只 `replace` 一条就会把别的区间评语全软删。正确做法：`all().aiReviews` 读回 → 换同 id → 整表 `replace`。
- **提示词模板里别写裸占位符**：`tools/prompts/weekly-brief.md` 顶部说明块若出现 `RANGE`/`FACTS` 字面量，渲染时会被真数据替换两次（事实段重复出现）。说明块用 `<!-- -->` 包住，渲染时剥掉。
- **主工作区长期有别人未提交的改动**：改 `db/schema.js` 这类共用文件前先看 `git status`，用独立 worktree 干活（`git worktree add -b <branch> <dir> dev`），干完再 `-C 主仓库 merge` 回来，别在脏工作区里切分支。
- **`git branch -d` 在错误的分支上会被拒**：判断「是否已合入」比的是当前 HEAD；要删已合入 `dev` 的分支，必须先 `switch dev` 再删。

## 验证

| 验什么 | 命令 | 结果 |
|---|---|---|
| L-028 知识库卫生整理（已合入 dev） | `pwsh -File tools/agent-lint.ps1`；`node tests/run-all.js` | 通过：agent-lint error=0 warn=0；48 个套件全部通过（合并 dev 后 2026-12-27 复验） |
| 机器化检查补齐（2026-12-29，已合入 dev） | `pwsh -File tools/agent-lint.ps1`；`node tests/run-all.js` | 通过：error=0 warn=0；51 套件全绿（schema-consistency 9/0、syntax 75 文件、server-http 45/0） |
| 指令文件精简（2026-12-29） | `pwsh -File tools/agent-lint.ps1`；`node tests/run-all.js` | 通过：AGENTS 54 行（预算 120）、error=0 warn=0；51 套件全绿 |

## 交付物

- `assets/life-system-icon.png`（512×512，四角透明）、`assets/life-system.ico`（7 帧）、`assets/favicon.png`（64×64，`index.html` 的 `<link rel="icon">` 指向它）。
- 桌面快捷方式 `生活系统.lnk`（2026-12-26 L-026 起由 `tools/install-app-shortcut.ps1` 幂等重建）：双击经 `service-hidden.vbs` → `open-app.ps1` 探活 / 拉起 8848，再用 Edge/Chrome `--app` 开独立应用窗口（无地址栏、自定义图标）；旧版「等 8848 就绪 → 开浏览器」行为由 `启动生活系统.bat` 保留。快捷方式本身不入库（每台机器路径不同），默认落 `D:\桌面\生活系统.lnk`。

## 未决（需要你拍板）

1. **仓库转 public**：GitHub Settings → Danger Zone，或授权用 API 改。
2. **历史邮箱**：`main` 上 6 个提交仍是 `KJM <kjm@zixel.cn>`；要清得重写远端历史 + force push（不可逆）。
3. **目录层级**：仓库根是 `LifeOS/`（原 `Tools/`），应用在 `life-system/`；合并成单层需重写全部路径，建议单独一轮。
