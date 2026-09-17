#include "app.h"

#include <algorithm>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <sstream>

#include "config.h"
#include "core/repository.h"
#include "core/scoring.h"
#include "core/service_finance.h"
#include "core/service_fun.h"
#include "core/service_goal.h"
#include "core/service_habit.h"
#include "core/service_month.h"
#include "core/service_week.h"
#include "ui/ansi.h"
#include "ui/console.h"
#include "ui/menu.h"
#include "util/date.h"
#include "util/fsutil.h"
#include "util/logger.h"
#include "util/strutil.h"

using namespace life;

void App::Save() {
  if (!Repository::Save(store_, kDataFile)) {
    std::cout << ansi::red("保存失败，请检查 data 目录权限") << std::endl;
    console::Pause();
  }
}

// ================================================================
// 主菜单
// ================================================================
void App::Run() {
  menu::Menu main;
  main.setTitle("生活系统 v" + std::string(kVersion) + " · 主菜单");
  main.setBackLabel("退出");
  main.add("打卡（习惯）", [this] { RunCheckin(); });
  main.add("目标", [this] { RunGoals(); });
  main.add("周复盘", [this] { RunWeek(); });
  main.add("月复盘", [this] { RunMonth(); });
  main.add("趣事", [this] { RunFun(); });
  main.add("财务", [this] { RunFinance(); });
  main.add("设置", [this] { RunSettings(); });
  main.run();
  std::cout << ansi::green("再见，生活继续。") << std::endl;
}

// ================================================================
// 打卡
// ================================================================
void App::RunCheckin() {
  menu::Menu m;
  m.setTitle("打卡 · " + checkinYM_);
  m.add("查看本月热力图与明细", [this] { CheckinView(); });
  m.add("打卡（切换某天状态）", [this] { CheckinDo(); });
  m.add("添加习惯（每月最多 3 个）", [this] { CheckinAdd(); });
  m.add("停用 / 启用习惯", [this] { CheckinToggleActive(); });
  m.add("删除习惯", [this] { CheckinRemove(); });
  m.add("切换月份", [this] { WeekSwitchMonth(checkinYM_); });
  m.run();
}

void App::CheckinView() {
  auto p = ParseMonthKey(checkinYM_);
  console::Clear();
  console::RenderMonthHeatmap(store_, p.first, p.second);
  std::cout << std::endl;
  console::RenderHabitTable(store_, p.first, p.second);
  std::printf("\n  当月完成率: %.0f%%   连续打卡: %d 天\n",
              service_habit::MonthHabitRate(store_, p.first, p.second),
              service_habit::CalcStreak(store_));
  console::Pause();
}

void App::CheckinDo() {
  std::string date = console::ReadText("打卡日期 (YYYY-MM-DD，回车=今天): ");
  if (date.empty()) date = TodayStr();
  if (!IsValidDate(date)) {
    std::cout << ansi::red("日期格式无效") << std::endl;
    console::Pause();
    return;
  }
  while (true) {
    console::Clear();
    std::cout << ansi::bold("打卡 · " + date) << std::endl;
    std::vector<const Habit*> active;
    for (const auto& h : store_.habits)
      if (h.active) active.push_back(&h);
    if (active.empty()) {
      std::cout << ansi::gray("（暂无启用习惯）") << std::endl;
      console::Pause();
      return;
    }
    for (size_t i = 0; i < active.size(); ++i) {
      auto it = store_.habitLogs.find(active[i]->id);
      bool on = false;
      if (it != store_.habitLogs.end()) {
        auto day = it->second.find(date);
        on = day != it->second.end() && day->second;
      }
      std::cout << "  " << (i + 1) << ". " << active[i]->name
                << " [" << (on ? ansi::green("已完成") : ansi::gray("未完成")) << "]" << std::endl;
    }
    std::cout << "  0. 结束打卡" << std::endl;
    int idx = console::ReadInt("选择习惯编号: ", 0, static_cast<int>(active.size()));
    if (idx == 0) { Save(); return; }
    service_habit::ToggleLog(store_, active[static_cast<size_t>(idx - 1)]->id, date);
    Save();
  }
}

void App::CheckinAdd() {
  std::string name = console::ReadText("习惯名称: ");
  std::string group = console::ReadLine("分组 [健康/学习/理财/关系，回车=其他]: ");
  if (group.empty()) group = "其他";
  auto r = service_habit::AddHabit(store_, name, group);
  std::cout << (r.ok ? ansi::green(r.msg) : ansi::red(r.msg)) << std::endl;
  if (r.ok) Save();
  console::Pause();
}

void App::CheckinToggleActive() {
  console::Clear();
  std::cout << ansi::bold("停用 / 启用习惯") << std::endl;
  if (store_.habits.empty()) {
    std::cout << ansi::gray("（还没有习惯）") << std::endl;
    console::Pause();
    return;
  }
  for (size_t i = 0; i < store_.habits.size(); ++i) {
    std::cout << "  " << (i + 1) << ". " << store_.habits[i].name
              << " [" << (store_.habits[i].active ? ansi::green("启用中") : ansi::gray("已停用"))
              << "]" << std::endl;
  }
  int idx = console::ReadInt("选择编号: ", 1, static_cast<int>(store_.habits.size()));
  auto& h = store_.habits[static_cast<size_t>(idx - 1)];
  h.active = !h.active;
  service_habit::SetActive(store_, h.id, h.active);
  Save();
  std::cout << (h.active ? ansi::green("已启用") : ansi::gray("已停用")) << "：" << h.name << std::endl;
  console::Pause();
}

void App::CheckinRemove() {
  console::Clear();
  std::cout << ansi::bold("删除习惯（其打卡记录一并删除）") << std::endl;
  if (store_.habits.empty()) {
    std::cout << ansi::gray("（还没有习惯）") << std::endl;
    console::Pause();
    return;
  }
  for (size_t i = 0; i < store_.habits.size(); ++i) {
    std::cout << "  " << (i + 1) << ". " << store_.habits[i].name << std::endl;
  }
  int idx = console::ReadInt("选择编号: ", 1, static_cast<int>(store_.habits.size()));
  auto& h = store_.habits[static_cast<size_t>(idx - 1)];
  if (console::ReadLine("确认删除 [" + h.name + "]？(y/n): ") == "y") {
    service_habit::RemoveHabit(store_, h.id);
    Save();
    std::cout << ansi::green("已删除") << std::endl;
  }
  console::Pause();
}

// ================================================================
// 目标
// ================================================================
void App::RunGoals() {
  menu::Menu m;
  m.setTitle("目标 · " + goalYM_);
  m.add("查看本月目标", [this] { GoalsView(); });
  m.add("添加目标（每月最多 3 个）", [this] { GoalsAdd(); });
  m.add("标记达成状态", [this] { GoalsMark(); });
  m.add("删除目标", [this] { GoalsRemove(); });
  m.add("切换月份", [this] { WeekSwitchMonth(goalYM_); });
  m.run();
}

void App::GoalsView() {
  auto st = service_goal::Stats(store_, goalYM_);
  console::Clear();
  std::cout << ansi::bold("目标 · " + goalYM_ + "（完成 " +
                          std::to_string(st.done) + "/" + std::to_string(st.total) + "）")
            << std::endl;
  double ratio = st.total ? static_cast<double>(st.done) / st.total : 0;
  std::cout << "  完成度 " << console::Bar(ratio, 24) << " "
            << static_cast<int>(ratio * 100) << "%" << std::endl;
  auto& goals = store_.goals[goalYM_];
  if (goals.empty()) {
    std::cout << ansi::gray("（本月暂无目标）") << std::endl;
  } else {
    for (size_t i = 0; i < goals.size(); ++i) {
      const auto& g = goals[i];
      const char* stLabel = g.status == "done" ? "已达成" :
                            g.status == "partial" ? "部分" :
                            g.status == "undone" ? "未达成" : "未标记";
      std::string mark = g.status == "done" ? ansi::green("√") :
                         g.status == "partial" ? ansi::cyan("◐") :
                         g.status == "undone" ? ansi::red("×") : ansi::gray("-");
      std::printf("  %s [%s] %s (%s)\n", mark.c_str(), stLabel, g.text.c_str(), g.prio.c_str());
    }
  }
  console::Pause();
}

void App::GoalsAdd() {
  std::string text = console::ReadText("目标内容: ");
  std::string prio = console::ReadLine("优先级 [高/中/低，回车=中]: ");
  if (prio.empty()) prio = "中";
  auto r = service_goal::AddGoal(store_, goalYM_, text, prio);
  std::cout << (r.ok ? ansi::green(r.msg) : ansi::red(r.msg)) << std::endl;
  if (r.ok) Save();
  console::Pause();
}

void App::GoalsMark() {
  auto& goals = store_.goals[goalYM_];
  if (goals.empty()) {
    std::cout << ansi::gray("（本月暂无目标）") << std::endl;
    console::Pause();
    return;
  }
  console::Clear();
  for (size_t i = 0; i < goals.size(); ++i) {
    std::cout << "  " << (i + 1) << ". " << goals[i].text
              << " [当前: " << goals[i].status << "]" << std::endl;
  }
  int idx = console::ReadInt("选择目标: ", 1, static_cast<int>(goals.size()));
  std::cout << "  1=已达成 2=部分 3=未达成 0=清除标记" << std::endl;
  int st = console::ReadInt("选择状态: ", 0, 3);
  std::string status = st == 1 ? "done" : st == 2 ? "partial" : st == 3 ? "undone" : "";
  service_goal::SetStatus(store_, goalYM_, goals[static_cast<size_t>(idx - 1)].id, status);
  Save();
  console::Pause();
}

void App::GoalsRemove() {
  auto& goals = store_.goals[goalYM_];
  if (goals.empty()) {
    std::cout << ansi::gray("（本月暂无目标）") << std::endl;
    console::Pause();
    return;
  }
  console::Clear();
  for (size_t i = 0; i < goals.size(); ++i) {
    std::cout << "  " << (i + 1) << ". " << goals[i].text << std::endl;
  }
  int idx = console::ReadInt("选择编号: ", 1, static_cast<int>(goals.size()));
  if (console::ReadLine("确认删除？(y/n): ") == "y") {
    service_goal::RemoveGoal(store_, goalYM_, goals[static_cast<size_t>(idx - 1)].id);
    Save();
  }
  console::Pause();
}

// ================================================================
// 周复盘
// ================================================================
void App::RunWeek() {
  menu::Menu m;
  m.setTitle("周复盘 · " + weekKey_);
  m.add("评分与总结（编辑本周）", [this] { WeekEdit(); });
  m.add("切换周（上一周/下一周）", [this] { WeekSwitch(); });
  m.add("查看评分趋势", [this] { WeekTrend(); });
  m.add("历史周总结列表", [this] { WeekHistory(); });
  m.run();
}

void App::WeekEdit() {
  auto p = ParseWeekKey(weekKey_);
  std::string range = "（" + MondayOfWeek(p.first, p.second) + " 起）";
  console::Clear();
  std::cout << ansi::bold("周评分与总结 · " + weekKey_ + " " + range) << std::endl;
  auto dims = service_week::LoadWeekScore(store_, weekKey_);
  std::map<std::string, int> scores;
  for (const auto& d : store_.settings.weekDims) {
    int cur = dims.count(d) ? dims[d] : 5;
    int v = console::ReadInt("  " + d + " (1-10，当前 " + std::to_string(cur) + "): ", 1, 10);
    scores[d] = v;
  }
  auto sm = store_.weekSummaries.count(weekKey_) ? store_.weekSummaries[weekKey_] : WeekSummary{};
  std::cout << "  本周亮点: ";
  std::getline(std::cin, sm.highlights);
  std::cout << "  本周不足: ";
  std::getline(std::cin, sm.shortcomings);
  std::cout << "  下周计划: ";
  std::getline(std::cin, sm.nextPlan);

  service_week::SaveWeekScore(store_, weekKey_, scores);
  double autoScore = WeekAvgScore(store_, weekKey_);
  std::cout << "  自动得分（维度均值）: " << ansi::bold(std::to_string(autoScore)) << std::endl;
  if (console::ReadLine("  手动覆盖？(y/n): ") == "y") {
    sm.override = true;
    sm.total = console::ReadDouble("  覆盖分值 (0-10): ", 0, 10);
  } else {
    sm.override = false;
  }
  service_week::SaveWeekSummary(store_, weekKey_, sm);
  Save();
  std::cout << ansi::green("已保存本周复盘") << std::endl;
  console::Pause();
}

void App::WeekSwitch() {
  console::Clear();
  std::cout << "当前: " << weekKey_ << std::endl;
  std::cout << "  1. 上一周\n  2. 下一周\n  0. 返回" << std::endl;
  int c = console::ReadInt("选择: ", 0, 2);
  if (c == 1) weekKey_ = ShiftWeek(weekKey_, -1);
  else if (c == 2) weekKey_ = ShiftWeek(weekKey_, 1);
}

void App::WeekTrend() {
  console::Clear();
  console::RenderScoreTrend(store_);
  console::Pause();
}

void App::WeekHistory() {
  console::Clear();
  std::vector<std::string> keys;
  for (const auto& kv : store_.weekSummaries) keys.push_back(kv.first);
  std::sort(keys.begin(), keys.end(), std::greater<std::string>());
  if (keys.empty()) {
    std::cout << ansi::gray("（暂无周总结记录）") << std::endl;
    console::Pause();
    return;
  }
  for (size_t i = 0; i < keys.size() && i < 15; ++i) {
    double t = WeekTotalScore(store_, keys[i]);
    std::printf("  %zu. %s  得分 %.1f\n", i + 1, keys[i].c_str(), t);
  }
  int idx = console::ReadInt("选择查看（0 返回）: ", 0, static_cast<int>(keys.size()));
  if (idx == 0) return;
  weekKey_ = keys[static_cast<size_t>(idx - 1)];
  auto& sm = store_.weekSummaries[weekKey_];
  std::cout << ansi::bold("周总结 · " + weekKey_) << std::endl;
  std::cout << "  亮点: " << sm.highlights << std::endl;
  std::cout << "  不足: " << sm.shortcomings << std::endl;
  std::cout << "  下周计划: " << sm.nextPlan << std::endl;
  console::Pause();
}

// ================================================================
// 月复盘
// ================================================================
void App::RunMonth() {
  menu::Menu m;
  m.setTitle("月复盘 · " + monthYM_);
  m.add("查看数据底座与月评分", [this] { MonthView(); });
  m.add("编辑月总结", [this] { MonthEditSummary(); });
  m.add("切换月份", [this] { WeekSwitchMonth(monthYM_); });
  m.run();
}

void App::MonthView() {
  auto p = ParseMonthKey(monthYM_);
  auto s = store_.settings;
  double w = MonthWeekAvg(store_, p.first, p.second);
  double g = MonthGoalScore(store_, monthYM_);
  double h = MonthHabitScore(store_, p.first, p.second);
  double score = MonthScore(store_, p.first, p.second);
  auto gst = service_goal::Stats(store_, monthYM_);
  double rate = service_habit::MonthHabitRate(store_, p.first, p.second);
  auto fin = service_finance::Stats(store_, p.first, p.second);

  console::Clear();
  std::cout << ansi::bold("月复盘 · " + monthYM_) << std::endl;
  std::cout << "  " << ansi::bold("月评分: ") << ansi::green(std::to_string(score) + " / 10")
            << std::endl;
  std::printf("  ── 构成（权重 %d/%d/%d）──\n", s.wWeek, s.wGoal, s.wHabit);
  std::printf("  周评分平均: %.1f  (权重 %d%%)\n", w < 0 ? 0 : w, s.wWeek);
  std::printf("  目标完成度: %.1f  (权重 %d%%)  达成 %d/%d\n", g, s.wGoal, gst.done, gst.total);
  std::printf("  习惯培养度: %.1f  (权重 %d%%)  完成率 %.0f%%\n", h, s.wHabit, rate);
  std::printf("  财务结余:   %.2f 元\n", fin.bal);
  console::Pause();
}

void App::MonthEditSummary() {
  auto sm = store_.monthSummaries.count(monthYM_) ? store_.monthSummaries[monthYM_] : MonthSummary{};
  std::cout << "  本月亮点: ";
  std::getline(std::cin, sm.highlights);
  std::cout << "  本月不足: ";
  std::getline(std::cin, sm.shortcomings);
  std::cout << "  下月计划: ";
  std::getline(std::cin, sm.nextPlan);
  service_month::SaveMonthSummary(store_, monthYM_, sm);
  Save();
  std::cout << ansi::green("已保存月总结") << std::endl;
  console::Pause();
}

// ================================================================
// 趣事
// ================================================================
void App::RunFun() {
  menu::Menu m;
  m.setTitle("趣事");
  m.add("记录趣事", [this] { FunAdd(); });
  m.add("查看时间线", [this] { FunView(); });
  m.add("删除趣事", [this] { FunRemove(); });
  m.run();
}

void App::FunAdd() {
  std::string date = console::ReadLine("日期 (YYYY-MM-DD，回车=今天): ");
  if (date.empty()) date = TodayStr();
  std::string content = console::ReadText("内容: ");
  std::string tags = console::ReadLine("标签（逗号分隔，可空）: ");
  auto r = service_fun::AddFun(store_, date, content, tags);
  std::cout << (r.ok ? ansi::green(r.msg) : ansi::red(r.msg)) << std::endl;
  if (r.ok) Save();
  console::Pause();
}

void App::FunView() {
  console::Clear();
  std::string filter = console::ReadLine("按月份筛选 (YYYY-MM，回车=全部): ");
  auto list = service_fun::List(store_, filter);
  std::cout << ansi::bold("趣事时间线") << std::endl;
  if (list.empty()) {
    std::cout << ansi::gray("（暂无趣事记录）") << std::endl;
    console::Pause();
    return;
  }
  for (const auto& e : list) {
    std::cout << "  " << ansi::cyan(e.date) << "  " << e.content;
    if (!e.tags.empty()) std::cout << "  [" << e.tags << "]";
    std::cout << std::endl;
  }
  console::Pause();
}

void App::FunRemove() {
  auto list = service_fun::List(store_, "");
  if (list.empty()) {
    std::cout << ansi::gray("（暂无趣事记录）") << std::endl;
    console::Pause();
    return;
  }
  console::Clear();
  for (size_t i = 0; i < list.size() && i < 20; ++i) {
    std::cout << "  " << (i + 1) << ". " << list[i].date << "  " << list[i].content << std::endl;
  }
  int idx = console::ReadInt("选择编号 (0 返回): ", 0, static_cast<int>(std::min<size_t>(list.size(), 20)));
  if (idx == 0) return;
  service_fun::RemoveFun(store_, list[static_cast<size_t>(idx - 1)].id);
  Save();
  console::Pause();
}

// ================================================================
// 财务
// ================================================================
void App::RunFinance() {
  menu::Menu m;
  m.setTitle("财务 · " + finYM_);
  m.add("记一笔", [this] { FinanceAdd(); });
  m.add("本月统计", [this] { FinanceStatsView(); });
  m.add("设置预算", [this] { FinanceBudget(); });
  m.add("明细列表（可删除）", [this] { FinanceList(); });
  m.add("切换月份", [this] { WeekSwitchMonth(finYM_); });
  m.run();
}

void App::FinanceAdd() {
  std::string date = console::ReadLine("日期 (回车=今天): ");
  if (date.empty()) date = TodayStr();
  std::cout << "  1. 支出  2. 收入" << std::endl;
  int t = console::ReadInt("类型: ", 1, 2);
  std::string type = t == 1 ? "out" : "in";
  std::cout << "分类 [" << strutil::Join(store_.settings.outCats, " / ") << "]: ";
  std::string cat = console::ReadLine("");
  if (cat.empty()) cat = "其他";
  double amount = console::ReadDouble("金额: ", 0.01, 100000000);
  std::string note = console::ReadLine("备注（可空）: ");
  auto r = service_finance::AddTransaction(store_, date, type, cat, amount, note);
  std::cout << (r.ok ? ansi::green(r.msg) : ansi::red(r.msg)) << std::endl;
  if (r.ok) Save();
  console::Pause();
}

void App::FinanceStatsView() {
  auto p = ParseMonthKey(finYM_);
  auto st = service_finance::Stats(store_, p.first, p.second);
  double budget = service_finance::BudgetOf(store_, finYM_);
  double left = service_finance::BudgetLeft(store_, finYM_);
  console::Clear();
  std::cout << ansi::bold("财务统计 · " + finYM_) << std::endl;
  std::printf("  收入: %10.2f\n  支出: %10.2f\n  结余: %10.2f\n",
              st.inc, st.out, st.bal);
  if (budget >= 0) {
    std::printf("  预算: %10.2f   剩余: %10.2f\n", budget, left);
    if (left < 0) std::cout << "  " << ansi::red("已超支 " + std::to_string(-left)) << std::endl;
  } else {
    std::cout << ansi::gray("  （本月未设置预算）") << std::endl;
  }
  std::cout << ansi::bold("支出分类占比:") << std::endl;
  console::RenderCatBars(st.cats);
  console::Pause();
}

void App::FinanceBudget() {
  double v = console::ReadDouble("预算金额 (0=清除预算): ", 0, 100000000);
  service_finance::SetBudget(store_, finYM_, v);
  Save();
  console::Pause();
}

void App::FinanceList() {
  auto list = service_finance::List(store_, finYM_);
  console::Clear();
  std::cout << ansi::bold("账目明细 · " + finYM_) << std::endl;
  if (list.empty()) {
    std::cout << ansi::gray("（本月暂无账目）") << std::endl;
    console::Pause();
    return;
  }
  for (size_t i = 0; i < list.size(); ++i) {
    const auto& t = list[i];
    std::string tag = t.type == "in" ? ansi::green("收") : ansi::red("支");
    std::printf("  %2zu. %s %s  %-6s %10.2f  %s\n", i + 1, tag.c_str(), t.date.c_str(),
                t.category.c_str(), t.amount, t.note.c_str());
  }
  int idx = console::ReadInt("删除哪一条 (0 返回): ", 0, static_cast<int>(list.size()));
  if (idx == 0) return;
  if (console::ReadLine("确认删除？(y/n): ") == "y") {
    service_finance::RemoveTransaction(store_, list[static_cast<size_t>(idx - 1)].id);
    Save();
  }
  console::Pause();
}

// ================================================================
// 设置
// ================================================================
void App::RunSettings() {
  menu::Menu m;
  m.setTitle("设置");
  m.add("周评分维度管理", [this] { SettingsDims(); });
  m.add("支出分类管理", [this] { SettingsCats(); });
  m.add("月评分权重", [this] { SettingsWeights(); });
  m.add("导出备份", [this] { SettingsExport(); });
  m.add("导入备份", [this] { SettingsImport(); });
  m.add("查看日志", [this] { SettingsLog(); });
  m.add("日志级别", [this] { SettingsLogLevel(); });
  m.run();
}

void App::SettingsDims() {
  console::Clear();
  std::cout << ansi::bold("周评分维度:") << std::endl;
  for (size_t i = 0; i < store_.settings.weekDims.size(); ++i) {
    std::cout << "  " << (i + 1) << ". " << store_.settings.weekDims[i] << std::endl;
  }
  std::cout << "  1. 添加  2. 删除  0. 返回" << std::endl;
  int c = console::ReadInt("选择: ", 0, 2);
  if (c == 1) {
    std::string name = console::ReadText("新维度名称: ");
    if (std::find(store_.settings.weekDims.begin(), store_.settings.weekDims.end(), name) !=
        store_.settings.weekDims.end()) {
      std::cout << ansi::yellow("维度已存在") << std::endl;
    } else {
      store_.settings.weekDims.push_back(name);
      Save();
      std::cout << ansi::green("已添加") << std::endl;
    }
    console::Pause();
  } else if (c == 2) {
    int idx = console::ReadInt("删除第几个 (0 返回): ", 0,
                               static_cast<int>(store_.settings.weekDims.size()));
    if (idx > 0) {
      store_.settings.weekDims.erase(store_.settings.weekDims.begin() + idx - 1);
      Save();
      std::cout << ansi::green("已删除") << std::endl;
      console::Pause();
    }
  }
}

void App::SettingsCats() {
  console::Clear();
  std::cout << ansi::bold("支出分类:") << std::endl;
  for (size_t i = 0; i < store_.settings.outCats.size(); ++i) {
    std::cout << "  " << (i + 1) << ". " << store_.settings.outCats[i] << std::endl;
  }
  std::cout << "  1. 添加  2. 删除  0. 返回" << std::endl;
  int c = console::ReadInt("选择: ", 0, 2);
  if (c == 1) {
    std::string name = console::ReadText("新分类名称: ");
    if (std::find(store_.settings.outCats.begin(), store_.settings.outCats.end(), name) !=
        store_.settings.outCats.end()) {
      std::cout << ansi::yellow("分类已存在") << std::endl;
    } else {
      store_.settings.outCats.push_back(name);
      Save();
      std::cout << ansi::green("已添加") << std::endl;
    }
    console::Pause();
  } else if (c == 2) {
    int idx = console::ReadInt("删除第几个 (0 返回): ", 0,
                               static_cast<int>(store_.settings.outCats.size()));
    if (idx > 0) {
      store_.settings.outCats.erase(store_.settings.outCats.begin() + idx - 1);
      Save();
      std::cout << ansi::green("已删除") << std::endl;
      console::Pause();
    }
  }
}

void App::SettingsWeights() {
  auto& s = store_.settings;
  console::Clear();
  std::cout << ansi::bold("月评分权重（和应为 100）") << std::endl;
  s.wWeek = console::ReadInt("  周评分平均 (%): ", 0, 100);
  s.wGoal = console::ReadInt("  目标完成度 (%): ", 0, 100);
  s.wHabit = console::ReadInt("  习惯培养度 (%): ", 0, 100);
  if (s.wWeek + s.wGoal + s.wHabit != 100) {
    std::cout << ansi::red("三项之和必须为 100，本次未保存") << std::endl;
  } else {
    Save();
    std::cout << ansi::green("权重已保存") << std::endl;
  }
  console::Pause();
}

void App::SettingsExport() {
  fsutil::EnsureDir(kBackupDir);
  auto now = std::chrono::system_clock::to_time_t(std::chrono::system_clock::now());
  std::string dst = std::string(kBackupDir) + "/life_backup_" + std::to_string(now) + ".json";
  if (fsutil::CopyFileTo(kDataFile, dst)) {
    Save();
    std::cout << ansi::green("已导出到 " + dst) << std::endl;
  } else {
    std::cout << ansi::red("导出失败（请确认 data/life_data.json 已存在）") << std::endl;
  }
  console::Pause();
}

void App::SettingsImport() {
  std::vector<std::string> backups = fsutil::ListJsonFiles(kBackupDir);
  console::Clear();
  if (backups.empty()) {
    std::cout << ansi::gray("（backup 目录没有备份文件）") << std::endl;
    console::Pause();
    return;
  }
  std::cout << ansi::bold("可导入的备份:") << std::endl;
  for (size_t i = 0; i < backups.size() && i < 10; ++i) {
    std::cout << "  " << (i + 1) << ". " << backups[i] << std::endl;
  }
  int idx = console::ReadInt("选择 (0 返回): ", 0,
                             static_cast<int>(std::min<size_t>(backups.size(), 10)));
  if (idx == 0) return;
  if (console::ReadLine("导入将覆盖当前数据，确认？(y/n): ") != "y") return;
  store_ = Repository::Load(std::string(kBackupDir) + "/" + backups[static_cast<size_t>(idx - 1)]);
  Save();
  std::cout << ansi::green("导入完成") << std::endl;
  console::Pause();
}

void App::SettingsLog() {
  std::ifstream in(kLogFile);
  std::vector<std::string> lines;
  std::string line;
  while (std::getline(in, line)) lines.push_back(line);
  console::Clear();
  std::cout << ansi::bold("日志（最后 30 行） · " + std::string(kLogFile)) << std::endl;
  size_t start = lines.size() > 30 ? lines.size() - 30 : 0;
  for (size_t i = start; i < lines.size(); ++i) std::cout << lines[i] << std::endl;
  if (lines.empty()) std::cout << ansi::gray("（暂无日志）") << std::endl;
  console::Pause();
}

void App::SettingsLogLevel() {
  console::Clear();
  std::cout << "  0. DEBUG  1. INFO  2. WARN  3. ERROR" << std::endl;
  int lv = console::ReadInt("当前级别 " + std::to_string(static_cast<int>(Logger::instance().level())) +
                            "，选择: ", 0, 3);
  Logger::instance().setLevel(static_cast<LogLevel>(lv));
  std::cout << ansi::green("日志级别已切换") << std::endl;
  console::Pause();
}

// 月份切换共用辅助
void App::WeekSwitchMonth(std::string& ym) {
  console::Clear();
  std::cout << "当前: " << ym << std::endl;
  std::cout << "  1. 上一月\n  2. 下一月\n  0. 返回" << std::endl;
  int c = console::ReadInt("选择: ", 0, 2);
  if (c == 1) ym = PrevMonth(ym);
  else if (c == 2) ym = NextMonth(ym);
}
