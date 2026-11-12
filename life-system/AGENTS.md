# AGENTS · 本仓库的 agent 工作规则

> 给所有 AI agent（以及接手的人）的入口说明：**开始干活前先读这里**，再按下面顺序加载资料。
> 本文件只放规则；项目事实在 `.Agent/knowledge/`，历史经验在 `.Agent/experience/`，标准流程在 `.Agent/skills/`。

---

## 1. 开工顺序

1. **接手仓库之前**：先读根目录 `README.md`（怎么跑、有哪些功能），再读 `docs/ARCHITECTURE.md`（分几层、数据怎么流）。
2. **编码、诊断、审查、架构讨论之前**：先加载 `.Agent/knowledge/` 下相关的内容：
   - `.Agent/knowledge/knowledge.md` —— 路由 / 模块 / 数据模型 / 生命周期 / API 的事实清单，按章节查。
3. **历史经验相关时**（以前调试过同类问题、启动或构建失败过、有既定的设计决策或流程）：动手前**按主题**检索 `.Agent/experience/`：
   - `.Agent/experience/experience.md` —— 踩坑经验库，每条含「现象 / 根因 / 修复 / 防再犯 / 涉及文件」。
4. **找标准流程**：按任务类型挑 `.Agent/skills/` 下匹配的 skill，**读它的 `SKILL.md` 并完整照做**：
   - `.Agent/skills/skills.md` —— SOP 总纲（新增功能、修 bug、改规则数字、数据迁移、测试发布、提交规范、改数据库结构、商城奖励增删）。
   - `.Agent/skills/git-diff-knowledge-update/SKILL.md` —— 按 git diff 更新知识库。

---

## 2. 事实优先级（冲突时按这个裁决）

**源码是最终事实标准。**

- Knowledge 与源码不一致 → 以源码为准，不要照着过时文档写代码；同时把 Knowledge 里那段标为过时并改正，不要留「曾经正确、现在已错」的描述。
- **Experience 是历史指引，不是当前代码状态的证据。** 它记的坑可能带着当时的前提，用之前按现在的代码再核一遍。
- 发现自己改错了 Knowledge 的判断，就在回复里说清楚改了什么，别默默改。

---

## 3. 什么时候必须更新 Knowledge

源码改动**实质影响**以下任一项后，先跑 `git-diff-knowledge-update`，按它给出的范围 / 摘要 / 校对清单处理，再改写 `.Agent/knowledge/knowledge.md`：

- 架构分区与分层、页面脚本加载顺序
- API 路由、页面或标签页取值（主壳 `page`、wealth `tab`）
- 模块与函数清单（新增 / 改名 / 删除）
- 数据模型、集合、表结构、软删与生命周期
- 规则块数字（权重 / 阈值 / 分类）
- 启动与构建方式、平台支持

脚本只负责列 diff 和追加变更日志，**正文的实质改动必须自己动手改**。

---

## 4. 什么时候写 Experience

**只在用户明确要求时**，才把可复用的流程或调试经验写进 `.Agent/experience/experience.md`，按文件开头给的模板写（场景 / 现象 / 根因 / 修复 / 防再犯 / 涉及文件）。一次性的临时上下文、当次任务的参数，不要写进去。

---

## 5. 三条边界，别混用

| 类别 | 是什么 | 不是什么 |
|---|---|---|
| **Knowledge** | 当前项目的事实：代码现在长什么样 | 不是教程，不是待办愿望清单 |
| **Experience** | 从项目工作里学到的可复用经验：哪里翻过车、怎么防 | 不是当前代码状态的证明 |
| **Memory** | agent 自己的工作上下文 | **永远不能替代仓库文档** |

---

## 6. 本项目额外约定（原文没有，按踩过的坑补的）

- 改完代码跑 `node tests/run-all.js`，全绿才算完成。
- 改了 `db/schema.js` 或 `server.js`，**必须重启 8848 上的 node 进程**才生效，否则会打到旧进程、误判「改了没用」。
- 给已有表加字段：建表 DDL + `COLLECTIONS.cols` + `COLUMN_UPGRADES` 三处齐改，并升 `SCHEMA_VERSION`；流程见 `.Agent/skills/skills.md` 的 SOP-8。
- git 仓库根在**上一级** `Tools/`，命令里的路径前缀要带 `life-system/`。
