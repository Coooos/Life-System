# 参与这个项目

先说清楚：这是一个**个人项目**，不是产品。它服务的是「一个用户、一台电脑、一份数据」的场景，因此有些决定（不上云、不做多用户、不接第三方统计）是刻意的，提 PR 时不必劝我改方向。

但对下面这些，非常欢迎。

## 分支模型（简版 Git Flow）

| 分支 | 用途 | 规则 |
|---|---|---|
| `main` | 稳定分支 | 只接受 `dev` / `hotfix/*` 的 PR；每次合并打 `vX.Y.Z` tag；始终能跑通全部测试 |
| `dev` | 开发主干 | 日常功能、修复、文档都汇到这里；只允许文档 / 状态类小改直提 |
| `feat/*`、`fix/*`、`refactor/*`、`docs/*`、`chore/*`、`test/*`、`perf/*` | 功能 / 修复 / 重构 / 文档 / 工程维护 / 测试 / 性能 | 从 `dev` 拉出，合回 `dev`，合并后删分支 |
| `hotfix/*` | 稳定版紧急修复 | 从 `main` 拉出，合回 `main` 打 patch tag 后，必须回灌 `dev` |

不设 `release/*`：发版就是 `dev` → `main` 的一次 PR。所以：**开发需求一律提 PR 到 `dev`，不要直接提到 `main`**；`main` 上的提交只在发布时由我（或维护者）从 `dev` 合并。合回 `dev` / `main` 一律用 `git merge --no-ff`（保留合并提交、禁止快进）；仓库本地 `merge.ff=false` 由 `life-system/tools/install-hooks.ps1` 设置，`tools/doctor.ps1` 可自检。完整命令见 `.agent/skills/git-flow/SKILL.md`。

## 适合提 PR 的地方

- 修 bug：尤其是数据一致性（内存镜像 / localStorage / SQLite 三份）、日期与时区、软删与恢复。
- 加规则模板：不同的评分权重、预算体系、习惯上限，只要能通过配置实现，不改核心结构。
- 补测试：套件数以 `tests/run-all.js` 的 `SUITES` 为准，边缘情况（空周、缺维、并列峰值、未来日期）永远不够。
- 文档与图示：看不懂的地方，往往就是该补文档的地方。

## 提之前

1. 先看 [README](README.md) 和 [docs/README.md](docs/README.md)，确认这不是「设计如此」。
2. 跑一遍 `node tests/run-all.js`，确保你的改动没有打破既有断言。
3. 涉及规则数字的改动，**只改** `js/core/rules-config.js`（或 `wealth-rules-config.js`），不要散落到 engine / app。
4. 涉及 `db/schema.js` 的表结构改动，请同时改「建表 DDL + `COLLECTIONS.cols` + `COLUMN_UPGRADES`」并升 `SCHEMA_VERSION`，否则老数据库升不上来。
5. 不要提交真实个人数据：`db/`、`_private/`、`js/data/wealth-market.js` 都已在 `.gitignore` 里；示例数据请保持虚构。

## 提交信息

用「类型(范围): 说明」的格式，一行说清做了什么，必要时在正文写「为什么」：

```
fix(dashboard): 五维雷达缺维时不再画成 0
feat(shop): 奖励支持自定义图标
docs(knowledge): 同步本月变更日志
```

一次提交只做一件事。代码和文档分开提交。前缀与分支类型同名：开 `feat/xxx` 分支，提交写 `feat(scope): …`，不要一边 `feature/` 一边 `feat(...)`。

提交前可以先跑闸门（只读检查分支、暂存黑名单、消息格式，`error=0` 再 commit）：

```powershell
pwsh -File life-system/tools/git-guard.ps1 -Message "feat(shop): 奖励支持自定义图标"
```

仓库里带了 Version10 风格的 hook 模板 `life-system/hooks/`（`pre-commit` 跑 `agent-lint` + `git-guard`，`commit-msg` 查消息与暂存，`pre-push` 跑全量测试）。clone 后在仓库根执行一次，之后所有 worktree 共享：

```powershell
pwsh -File life-system/tools/install-hooks.ps1
pwsh -File life-system/tools/doctor.ps1
```

它会复制模板到 git 公共 hooks 目录并设置仓库本地 `merge.ff=false`。如果以前设过旧的 `core.hooksPath`，先执行 `git config --unset core.hooksPath`（脚本只提示，不擅自改）。`--no-verify` 能绕过，但请在 PR 描述里说明绕过原因。

## PR 描述模板

开 PR 时把下面四段填上，比写「修了点东西」有用得多：

```markdown
## 改了什么

- 一句话说清动机和结果
- 关键取舍：为什么这样改，而不是另一种改法

## 测试

- `node tests/run-all.js`：全部通过（写明套件数）
- 手动验证：哪个页面、什么操作、看到什么结果

## 影响范围

- 涉及模块、数据字段、API 路由或页面取值
- 改了规则数字 / 表结构吗？改了要说明同步了哪几份文档

## 风险与回滚

- 已知问题、没覆盖到的边界
- 出事怎么退：revert 哪个提交，或恢复哪份备份
```

## 代码风格

- 不引入构建工具、不引入运行时依赖（`lib/vue.global.prod.js` 是仓库内文件，不是 npm 包）。
- 业务逻辑写在 `js/domain/` 的纯函数里，UI 只负责取值和渲染。
- 新页面模块请按 `js/ui/app-<页>.mixin.js` 的方式拆，别往 `app.js` 里堆。
- 中文字符串直接写中文，不做 i18n 抽象（这个项目只面向中文用户）。

## Issue

- Bug：写清「怎么复现 / 期望什么 / 实际什么 / 用的模式（服务 or file://）」。
- 功能建议：先说你想解决的具体场景，而不是「加个 XX 功能」。个人项目最怕功能膨胀。
