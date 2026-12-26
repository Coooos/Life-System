# docs · 文档索引

`docs/` 只放**现行权威文档**，目前共 4 份。文档描述「代码现在长什么样」，与源码冲突时以源码为准。

## 阅读顺序

| 文档 | 讲什么 | 什么时候看 |
|---|---|---|
| [README.md](./README.md)（本文件） | docs 目录索引、文档维护规则 | 想知道 docs 里有什么、该读哪份时 |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | 四层结构、页面脚本加载顺序、数据流、服务端路由、加页面 / 集合 / 规则的入口 | 改代码前理解结构、定位模块与加载顺序 |
| [REQUIREMENTS.md](./REQUIREMENTS.md) | 功能清单与锁定规则（评分权重、分类、健康 / 理财 / MCP / AI 周评约定）、明确不做什么 | 查「功能该不该有、规则数字是多少」 |
| [AI-BRIDGE.md](./AI-BRIDGE.md) | AI 周评两条 CLI 链路（weekly-brief / agent-brief）、模型配置、MCP 工具清单、回写与 Obsidian 约定 | 用豆包或其他 AI 做周复盘、接 MCP、排查回写问题 |

> 仓库根目录的 `README.md` 是项目使用入口（怎么启动、功能一览、AI 周评与 MCP 快速上手），与本文件分工不同。

## 更细的当前事实：.Agent/knowledge/

`docs/` 只放跨页面的总纲；按功能领域拆分的细册在 `../.Agent/knowledge/`。先读 [00-索引.md](../.Agent/knowledge/00-索引.md) 按问题找册，再只打开需要的那一册：

| 分册 | 管什么 |
|---|---|
| [01-行动中心.md](../.Agent/knowledge/01-行动中心.md) | 行动中心三视图、任务周期排程、打卡与目标 |
| [02-数据分析.md](../.Agent/knowledge/02-数据分析.md) | 月评分、仪表盘、周评分趋势、年度热力图 |
| [03-复盘.md](../.Agent/knowledge/03-复盘.md) | 周 / 月复盘、收支卡、生活趣事 |
| [04-理财.md](../.Agent/knowledge/04-理财.md) | 理财三 tab、WDRULES、仓位与评分引擎 |
| [05-奖励.md](../.Agent/knowledge/05-奖励.md) | 积分规则、商城、兑换与撤销 |
| [06-设置与数据.md](../.Agent/knowledge/06-设置与数据.md) | 设置页、备份导入、数据库诊断、迁移 |
| [07-地基.md](../.Agent/knowledge/07-地基.md) | 跨页面地基：仓库分支、RULES、Store、schema、server API、MCP、加载顺序 |
| [10-健康.md](../.Agent/knowledge/10-健康.md) | 体重 / BMI、训练、体检、伤病、健康积分 |
| [08-变更日志-2026-11.md](../.Agent/knowledge/08-变更日志-2026-11.md) | 2026 年 11 月改动 |
| [08-变更日志-2026-12.md](../.Agent/knowledge/08-变更日志-2026-12.md) | 2026 年 12 月改动 |
| [09-变更日志-归档.md](../.Agent/knowledge/09-变更日志-归档.md) | 2026-10 及更早改动 |

## 文档维护规则

1. **源码是最终事实标准**：文档与代码不一致时以源码为准，并顺手把过时文档改对，不留「曾经正确、现在已错」的描述。
2. **改代码要同步文档**：改动实质影响架构分层或页面加载顺序、API 路由或页面 / tab 取值、模块与函数清单、数据模型 / 集合 / 表结构 / 软删生命周期、规则数字（权重 / 阈值 / 分类）、启动与构建方式时，必须同步 `ARCHITECTURE.md`、`REQUIREMENTS.md` 与 `.Agent/knowledge/` 对应分册；知识册在任务分支**合回 `dev` 前**（发版前 `main...dev`）统一更新并改「最后核对」日期，标准流程见 SOP-7 / `.Agent/skills/git-diff-knowledge-update/SKILL.md`；纯样式 / 文案 / 文档改动在合并说明写「知识库：无影响」。
3. **docs/ 只放现行文档**：一次性方案、调研记录、历史快照不放进 docs；要留痕就进 git 历史或 `.Agent/knowledge/` 变更日志。

## 已清理的旧文档

旧的分层目录 `study/`、`design/`、`research/`、`archive/`、`diagrams/`、`images/` 以及 `项目逻辑链表.md` 已于 2026-12-23 清理删除，不再维护；历史内容可在 git 历史中查阅，不要按旧文档改代码。
