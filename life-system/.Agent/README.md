# .Agent · Agent 架构总览

> 项目内的 agent 工作层。`../AGENTS.md` 是入口规则，本文件回答「`.Agent` 里有什么、什么时候读写哪一块」。
> 建立：2026-12-07 ｜ 维护：架构或目录变化时

---

## 一、四层结构

```
.Agent/
├── README.md                 本文件：架构总览与读写边界
├── status/                   现在在哪（每次会话读写）
│   ├── README.md             在办表 + 全部 track 分域地图
│   └── <track>/STATUS.md     单 track：正在做 / 下一步 / 已排除 / 坑 / 验证
├── knowledge/                代码是什么样（合并回 dev 前更新，SOP-7）
│   ├── 00-索引.md            按问题找册（含 01 / 07 分册清单与导读）
│   ├── 01–06、10 页面册       行动中心 / 数据分析 / 复盘 / 理财 / 奖励 / 设置 / 健康
│   ├── 01-行动中心-*.md       行动中心 4 个分册：任务排程 / 提醒校验 / 习惯目标 / 视图测试
│   ├── 07-地基.md            跨页面主册：目录、加载顺序、RULES、全局红线
│   ├── 07-地基-*.md          地基 5 个分册：数据存储 / 接口托管 / MCP / 设计系统 / 测试发布
│   └── 08–09 变更日志        按月追加·一行摘要，脚本维护
├── skills/                   怎么干（流程变化时更新）
│   ├── skills.md             SOP 总纲（SOP-1…SOP-11）
│   ├── git-flow/SKILL.md     简版 Git Flow：分支、合并、发版、hotfix
│   ├── git-diff-knowledge-update/  合并前按 diff 更新知识库（含脚本）
│   ├── grill/SKILL.md        需求说不清时先追问（结论落 REQUIREMENTS.md）
│   ├── tdd/SKILL.md          测试先行：先写失败断言，再写最少实现
│   └── diagnosing-bugs/SKILL.md  硬 bug：造变红的回路 → 最小化 → 假设 → 埋点 → 回归
└── experience/               哪里翻过车（按需查，用户要求时写）
    └── experience.md         现象 / 根因 / 修复 / 防再犯 / 涉及文件
```

---

## 二、四个问题，四块资料

| 你想知道 | 读 | 什么时候写 |
|---|---|---|
| 现在做到哪、下一步是什么 | `status/` | 每次会话收工 |
| 代码现在长什么样（模块、数据、API、规则） | `knowledge/` | 任务分支**合并回 `dev` 前**（SOP-7） |
| 这类活标准怎么做（含 Git 分支与发版） | `skills/` | 流程、路径、命令变化时 |
| 以前哪里翻过车、怎么防 | `experience/` | 仅用户明确要求时 |

---

## 三、会话读写顺序

**进场**

1. `status/README.md` 在办表 → 定位 track。
2. `status/<track>/STATUS.md` → 一句话复述「track / 任务 / 做到哪 / 下一步」。
3. 按任务读 `knowledge/00-索引.md` 定位到册，只读需要的节，不整册通读。
4. 有历史坑 → 按主题检索 `experience/`；要动手 → 读 `skills/` 下对应 `SKILL.md`。
5. 涉及分支、提交、发版 → `skills/git-flow/SKILL.md`。

**收工**

1. 写 `status/<track>/STATUS.md`（任务状态、下一步、新坑）。
2. 同步 `status/README.md` 在办表的「状态 / 最近更新」两列。
3. 结构变了 → 先在 STATUS 记一句；**合并回 `dev` 前**按 `git-diff-knowledge-update`（SOP-7）更新 `knowledge/` 并更新「最后核对」。
4. 按 `git-flow` 提交：日常落 `dev`，功能 / 修复走任务分支。

---

## 四、边界（别混用）

| 类别 | 是什么 | 不是什么 |
|---|---|---|
| Knowledge | 当前代码事实 | 教程、愿望清单、历史过程 |
| Experience | 可复用的翻车经验 | 当前代码状态的证明 |
| Status | 当前进度快照 | 日记、历史归档 |
| Skill | 可重复执行的流程 | 项目事实 |
| Memory | agent 自己的工作上下文 | 仓库文档的替代品 |

> 事实冲突时以源码为准；Git 分支硬规则在 `../AGENTS.md` §7，操作细节在本目录 `skills/git-flow/SKILL.md`。

---

## 五、变更记录

- 2026-12-07：建立本总览；新增 `skills/git-flow/`（简版 Git Flow）；`AGENTS.md` 增加 §7；SOP-6/7 对齐仓库现状，新增 SOP-11；`07-地基.md` 补 §1.3 仓库与分支。
- 2026-12-26：借鉴 mattpocock/skills 新增 `skills/grill/`、`skills/tdd/`、`skills/diagnosing-bugs/` 三个动作册；`skills.md` 的 SOP-1 第 1/6 步、SOP-2 第 2 步挂上指针；顺手把 `experience` 写法对齐 `AGENTS.md` §4（只在用户明确要求时写）。
- 2026-12-26（L-028 知识库卫生）：status 四个文件瘦身（只留快照）+ 六条规则；`00-索引.md` 去重、去掉过期体量列；知识册统一加 `> 最后核对：YYYY-MM-DD`；`08-变更日志-2026-12` 压成一行摘要；`agent-lint` 新增 status/日志体量、日志行宽、最后核对、册清单重复检查；知识库更新从「每次提交后」挪到「合并回 `dev` / 发版前」（SOP-7）。
