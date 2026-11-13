# infra · 当前状态

> 跨功能的地基：仓库归属、知识库与文档结构、测试框架、提交流程。
> 上次更新：2026-11-13

## 正在做

| 任务 | 优先级 | 状态 | 依赖 | 怎么算做完 |
|---|---|---|---|---|
| L-001 冻结未提交改动 | P0 | **已完成** | — | 2026-11-13 拆 4 笔提交（`fbba573` / `2a90965` / `e2b6541` / `45476c6`），`git status` 干净，16/16 绿 |
| L-007 定唯一真相仓库 | P0 | 等拍板 | 不可逆，需人确认 | 只剩一个 `.git` 作为工作仓库 |
| L-002 拆 `knowledge.md` 为 7 册 + 索引 | P1 | **已完成** | — | 7 册 + `00-索引.md`，§1–§7 编号保留；11 月日志册 25.8KB（当月重构密集），12 月自动新册后回落 |
| L-003 同步改 `sync-knowledge.mjs` 路径与 §7 锚点 | P1 | 等 L-002 | 与 L-002 同批 | `--apply` 能把日志写进 07-changelog，不报缺锚点 |
| L-004 `experience.md` 建症状索引 | P1 | 待开始 | 无 | 按"现象"能查到条目；旧文件留作归档 |
| L-006 `docs/` 分层：权威 / specs / archive | P2 | 等拍板 | 先定权威范围 | 每份文档只有一个归属，README 链接全部有效 |
| L-008 清理 `archive/` | P2 | 等拍板 | 先定基线放哪 | 基线搬 `tests/fixtures/` + 改 `verify-split.mjs` 一行后删目录，16/16 仍绿 |

## 下一步

等你回 L-007（仓库归属）与 L-008（archive 去留）两个决定；L-002 排在 L-007 之后。

## 已排除

| 方向 | 为什么 |
|---|---|
| 直接拆 `knowledge.md` | 已解决（2026-11-13）：先改脚本再拆——`sync-knowledge.mjs` 现按月份定位 `06-变更日志-YYYY-MM.md`，不存在则自动建册；旧「硬编码单文件 + §7 锚点」的隐患已消除 |
| 现在合并两个 git 仓库 | 涉及改写/作废提交历史，不可逆 |
| 通读 76KB 的 knowledge | 按章节查就够，整读等于自造上下文卡车 |
| 单独维护一份 RULES.md / TODO.md | 规则本来就在 `AGENTS.md` §2–§6，同一规则两处正文必然打架（已删） |
| 给每个 feature 预先建 STATUS | 空状态比没有更糟，会让下个会话以为这里有人在干 |

## 坑

- **磁盘是重构后的结构，`life-system/.git` 还停在重构前。** 这期间不要跑 `git checkout .` / `git reset --hard`，会把 js 分层和 docs 搬家整个回滚。
- 改 `db/schema.js` 或 `server.js` 后必须重启 8848 上的 node 进程，否则验的是旧进程。
- `AGENTS.md` 与 `skills.md` 都写过"git 仓库根在上级 `Tools/`"，但 `life-system` 自己也有一套 `.git`（16 次提交）。**仓库归属未定前，别照那句话执行 git 命令**。

## 验证

| 验什么 | 命令 | 结果 |
|---|---|---|
| 全量回归 | `node tests/run-all.js` | 16 个套件全通过（2026-11-13，重构前基线） |
| 本次改动（只动 md） | `node tests/run-all.js` | **16/16 通过，退出码 0**（2026-11-13） |
| 提交后全量回归 | `node tests/run-all.js` | **16/16 通过**（2026-11-13，提交 `45476c6` 之后） |
| `archive/app.js.bak` 是否硬依赖 | 改成 `.probe` 后跑 `node tests/verify-split.mjs`，`finally` 还原 | **exit 1 / ENOENT**，确认 `verify-split.mjs:13` 硬依赖该文件 |
| 知识库拆分完整性 | 各册体积 + 全项目 grep 旧路径 | 8 个文件（索引 2.9KB、最大 06 日志册 25.8KB）；`knowledge.md` 仅剩叙述性提及，**零路径残留**（2026-11-13） |
| `sync-knowledge.mjs` 按月写入 | `node .../sync-knowledge.mjs --apply` | 正确追加到 `06-变更日志-2026-11.md` 的 `## 7. 变更日志 · 2026-11` 下（2026-11-13） |
| 拆分后全量回归 | `node tests/run-all.js` | **16/16 通过**（2026-11-13） |

## 未决（需要你拍板）

1. **唯一真相仓库**：`Tools/.git`（3 次提交，HEAD 已是重构后的树）还是 `life-system/.git`（16 次提交，索引停在重构前）？建议后者。
2. ~~**118 项未提交改动**~~ → 已于 2026-11-13 拆 4 笔提交完成（见 L-001）。
3. **`docs/` 权威范围**：只认 `ARCHITECTURE.md` + `REQUIREMENTS.md`，其余归档？`ROADMAP` / `EXECUTION-PLAN` 的职责已被 `status/` 接管。
4. **`archive/` 去留**：只剩 `app.js.bak`（55KB），实测唯一硬依赖是 `tests/verify-split.mjs:13`（临时移走后该套件 ENOENT）。建议基线搬 `tests/fixtures/` 再删目录。另 `README.md:125` 仍写「网页版 v1 归档在 `archive/网页版v1/`」，该目录已不存在，需一并改。
