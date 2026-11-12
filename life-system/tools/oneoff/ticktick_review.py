import csv, json, re
from pathlib import Path

src = Path(r"D:\桌面\.csv")
out = Path("TICKTICK-IMPORT-REVIEW.md")
records = list(csv.reader(src.open(encoding="utf-8-sig", newline="")))
header_i = next(i for i, row in enumerate(records) if "Title" in row and "Status" in row)
header = records[header_i]
rows = [dict(zip(header, row)) for row in records[header_i + 1:] if len(row) == len(header)]
recurring = [r for r in rows if r.get("Repeat", "").strip()]
open_tasks = [r for r in rows if r.get("Status") == "0" and not r.get("Repeat", "").strip()]
completed = [r for r in rows if r.get("Status") == "2"]
abandoned = [r for r in rows if r.get("Status") == "-1"]

existing = [
    "每日复习/刷题", "运动 20 分钟", "23:30 前睡觉", "Linux/MySQL学习", "ob笔记整理", "健身", "减脂饮食", "刷算法题", "口播练习", "周记", "喝水", "实习签到", "拉伸", "控制欲望", "收藏清理", "月复盘总结", "每日学习任务", "温水敷手", "理性看盘", "生活习惯打卡", "给家里电话", "背八股文", "记单词", "锻炼五官", "项目实战", "剪头发（每月19号）"
]

def row(title, repeat, status, due=""):
    return f"| {title} | {repeat or '一次性'} | {status} | {due or '—'} |"

lines = []
lines += ["# TickTick 习惯与任务迁移审查", "", f"来源：`{src}`", f"记录总数：{len(rows)} 条；重复任务：{len(recurring)} 条；未完成一次性任务：{len(open_tasks)} 条；已完成：{len(completed)} 条；已放弃：{len(abandoned)} 条", ""]
lines += ["## 结论", "", "当前系统的习惯模型按‘每天打卡’统计，不支持周/月重复频率。因此 TickTick 的重复任务不能全部直接变成习惯，否则会把每周或每月事项错误计入每日完成率。", "", "建议统一到当前本地服务和 SQLite：", "", "1. 每日重复且仍有价值的事项 → 习惯。", "2. 每周/月重复事项 → 行动或保留为低频提醒，不进入每日习惯统计。", "3. 未完成的一次性任务 → `actions`，状态先放 `inbox`，保留截止日期。", "4. 已完成/已放弃历史 → 只留在 TickTick CSV 备份，不倒灌成当前待办。", ""]
lines += ["## 重复任务审查", "", "| 标题 | 重复规则 | TickTick 状态 | 截止日期 |", "|---|---|---:|---|"]
for r in recurring:
    status = {"0": "未完成", "2": "已完成", "-1": "已放弃"}.get(r.get("Status"), r.get("Status"))
    lines.append(row(r.get("Title", "").strip(), r.get("Repeat", "").strip(), status, r.get("Due Date", "").strip()))
lines += ["", "### 推荐处理", "", "| TickTick 项目 | 建议 | 原因 |", "|---|---|---|"]
recommendations = [
    ("八股文：1h学习 / 八股文1h学习 / 八股文背诵 / 学习安排", "不新增", "与当前‘每日复习/刷题’重复；历史任务已完成或属于同一学习主题。"),
    ("多喝水，2.4升水", "保留为 inactive 习惯，暂不启用", "当前已有‘喝水’，但每日启用名额已满。"),
    ("给家里电话", "保留已有 inactive 习惯，暂不启用", "周重复事项，当前已有同名习惯；不应按每日习惯计分。"),
    ("剪头发", "保留已有 archived 习惯，并转为一次性行动", "每月 19 日是低频提醒，不适合每日打卡。"),
    ("收藏清理", "保留已有 inactive 习惯，必要时转行动", "周/月清理事项，不适合每日习惯。"),
    ("完成月复盘总结 / ob笔记整理归纳总结", "保留已有 inactive 习惯，必要时转行动", "月度复盘事项，应进入复盘流程而非每日统计。"),
]
for a,b,c in recommendations: lines.append(f"| {a} | {b} | {c} |")
lines += ["", "## 可转入 actions 的未完成一次性任务", "", "这些任务共 " + str(len(open_tasks)) + " 条，建议导入 `actions` 的 `inbox`，这样不会污染习惯统计。", "", "| 标题 | 清单 | 截止日期 |", "|---|---|---|"]
for r in open_tasks:
    title = r.get("Title", "").strip().replace("|", "/")
    lines.append(f"| {title} | {r.get('List Name','').strip()} | {r.get('Due Date','').strip() or '—'} |")
lines += ["", "## 不建议导入", "", f"- {len(completed)} 条已完成历史任务：保留原 CSV 作为历史，不生成当前待办。", f"- {len(abandoned)} 条已放弃任务：不导入。", "- 年度目标类任务（2024/2025/2026 年度计划）：应人工筛选后进入目标页，不自动变成习惯。", "- Checklist 子任务：先保留在 CSV，避免把项目步骤批量变成独立习惯。", "", "## 统一存储方案", "", "- 当前生活系统主数据：项目目录 `db/life-system.db`。", "- 习惯统一写入 `habits` 集合，打卡写入 `habitLogs`。", "- 一次性任务统一写入 `actions` 集合。", "- TickTick 原始 CSV 保留为只读备份，不再作为运行时数据源。", "- 导入过程必须去重：按标准化标题匹配，不覆盖当前习惯和行动。", ""]
out.write_text("\n".join(lines), encoding="utf-8")
print(out.resolve())
print(json.dumps({"total":len(rows),"recurring":len(recurring),"open":len(open_tasks),"completed":len(completed),"abandoned":len(abandoned)}, ensure_ascii=False))
