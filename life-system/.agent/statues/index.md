# Statues 索引

append-only：每完成或状态变更一个任务，在表末追加一行，不改写历史行；需要修正时追加新行并注明「更正」。正文与证据在各自日期文件内，本表只放一行结论，供按时间回溯与判断是否重复踩坑。

| 日期 | 主题 | 状态 | 一句话结论 | 记录 |
| --- | --- | --- | --- | --- |
| 2026-12-26 | tasks · P3 子任务清单 checklist | done | 已合入 dev（schema v19 / VERSION 2.6.0），待实机验收 | [记录](2026-12-26-tasks.md) |
| 2026-12-27 | infra · 开源改造与 Agent 架构 | done | L-023~L-028 与 feat/ui-review-fun 已合入 dev；旧趣事迁移、3 个决定待确认 | [记录](2026-12-27-infra.md) |
| 2026-12-27 | shell · 侧栏 80px 与习惯胶囊条 | done | S-014~S-016 已合入 dev 待验收；样式只改 tokens.css | [记录](2026-12-27-shell.md) |
| 2026-12-29 | health · AI 体型提示词与每日营养 | done | 健康页两功能已合入 dev（schema v23 / VERSION 2.11.0），待实机验收 | [记录](2026-12-29-health.md) |
| 2026-12-29 | life · 周复盘三格清单 | done | 方案 A 三格清单已合入 dev（VERSION 2.9.0，schema 不变）待验收 | [记录](2026-12-29-life.md) |
| 2026-12-29 | report · 数据分析页与年度热力图 | done | 五维周评分、星期节律与年度训练热力图已合入 dev 待验收 | [记录](2026-12-29-report.md) |
| 2026-12-30 | Agent 脚手架迁移（.agent + statues） | done | `.Agent` 重排为 `.agent` + `statues`，新增 doctor/install-hooks/hooks 与 no-ff 自检；lint/doctor 0/0，49 套件全通过 | [记录](2026-12-30-agent-scaffold-restructure.md) |
