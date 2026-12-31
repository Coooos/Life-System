# Agent 脚手架迁移（.agent + statues）

- 状态：done
- 更新：2026-12-30 20:52（Asia/Shanghai）
- Track：infra
- 目标与验收范围：把 `life-system/.Agent` 与 `status/<track>/STATUS.md` 重排为 Version10 风格的 `.agent/{knowledge,skills,experience,statues}`；新增 `statues/{README,current,index}.md` 与日期记录；接入 `tools/doctor.ps1`、`tools/install-hooks.ps1`、`hooks/` 模板，并把 `merge.ff=false`、`--no-ff` 写入规则；全局更新引用、测试与文档。验收：`agent-lint` error=0 warn=0、`doctor` error=0 warn=0、`node tests/run-all.js` 全绿。
- 改动与验证：
  - 目录：`.Agent/` → `.agent/`，旧 `status/<track>/STATUS.md` 迁为 `statues/YYYY-MM-DD-<track>.md` 六条记录；新增 `statues/README.md`、`current.md`、`index.md` 与本记录；删除旧 `.githooks/`，改由 `life-system/hooks/` 提供模板。
  - 规则：`AGENTS.md` 压到 50 行 / 5.3KB；`.agent/README.md`、`CONTRIBUTING.md`、`git-flow/SKILL.md` 及知识册/测试同步为 `.agent` + `statues` 路径；明确 `git merge --no-ff`，仓库本地 `merge.ff=false`。
  - 工具：重写 `tools/agent-lint.ps1`（`.agent`、statues 字段/索引、链、体量、知识索引、skills frontmatter 等，兼容 pwsh 与 Windows PowerShell 5.1）；新增 `tools/doctor.ps1`（hooks SHA256、`merge.ff=false`、skills frontmatter、索引）、`tools/install-hooks.ps1`（复制 hooks 并设 `merge.ff=false`）与 `hooks/{pre-commit,commit-msg,pre-push}`（LF，`.gitattributes` 强制）。
  - 验证：`agent-lint.ps1` 在 pwsh 与 PS5.1 均为 `error=0 warn=0`；`doctor.ps1` 为 `error=0 warn=0 ok=16`；`node tests/run-all.js` 全部 49 个套件通过。
- 阻塞与未验证项：无未验证项；本地直连 GitHub 超时，推送与合并改走 `api.github.com`，合并后核对 dev 与本地一致。
- 下一步：无；后续任务按 `statues/<YYYY-MM-DD>-<主题>.md` 新建记录，新 clone 先运行 `life-system/tools/install-hooks.ps1`。
