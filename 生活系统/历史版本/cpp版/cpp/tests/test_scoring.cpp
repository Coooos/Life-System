// ================================================================
// test_scoring.cpp - 评分公式单测
// 覆盖：周均值、目标完成度、习惯培养度、月评分 6:2:2、空数据
// ================================================================
#include <cassert>
#include <cmath>
#include <cstdio>
#include <iostream>
#include <set>

#include "core/model.h"
#include "core/scoring.h"
#include "util/date.h"

using namespace life;

int main() {
  DataStore s;

  // 目标：2026-08 三个，2 个 done -> 6.7
  auto& gs = s.goals["2026-08"];
  gs.push_back({"g1", "目标1", "高", "done", ""});
  gs.push_back({"g2", "目标2", "中", "done", ""});
  gs.push_back({"g3", "目标3", "中", "undone", ""});

  // 习惯：3 个启用，8 月每天全打 -> 10.0（8 月为完整历史月，与运行日期无关）
  for (int i = 1; i <= 3; ++i) {
    Habit h;
    h.id = "h" + std::to_string(i);
    h.name = "习惯" + std::to_string(i);
    h.active = true;
    s.habits.push_back(h);
    for (int d = 1; d <= 31; ++d) {
      char buf[16];
      std::snprintf(buf, sizeof(buf), "2026-08-%02d", d);
      s.habitLogs[h.id][buf] = true;
    }
  }

  // 周评分：8 月覆盖的所有周，维度 {8,8,6,6,7} -> 均值 7.0
  std::set<std::string> weeks;
  for (int d = 1; d <= 31; ++d) weeks.insert(WeekKey(2026, 8, d));
  for (const auto& wk : weeks) {
    s.weekScores[wk].dims = {{"健康", 8}, {"学习工作", 8}, {"情绪", 6},
                             {"社交", 6}, {"财务", 7}};
  }

  double goal = MonthGoalScore(s, "2026-08");  // 2/3*10 = 6.67 -> 6.7
  assert(std::abs(goal - 6.7) < 0.01);
  std::printf("goal=%.2f\n", goal);

  double habit = MonthHabitScore(s, 2026, 8);
  assert(std::abs(habit - 10.0) < 0.01);
  std::printf("habit=%.2f\n", habit);

  double wavg = MonthWeekAvg(s, 2026, 8);
  assert(std::abs(wavg - 7.0) < 0.01);
  std::printf("weekAvg=%.2f\n", wavg);

  double total = MonthScore(s, 2026, 8);  // 7.0*0.6 + 6.7*0.2 + 10.0*0.2 = 7.54 -> 7.5
  assert(std::abs(total - 7.5) < 0.01);
  std::printf("monthScore=%.2f\n", total);

  double wa = WeekAvgScore(s, *weeks.begin());
  assert(std::abs(wa - 7.0) < 0.01);

  // 空数据边界
  DataStore empty;
  assert(WeekAvgScore(empty, "2026-W01") == -1);
  assert(MonthWeekAvg(empty, 2026, 8) == -1);
  assert(MonthGoalScore(empty, "2026-08") == 0);
  assert(MonthHabitScore(empty, 2026, 8) == 0);

  std::cout << "test_scoring PASS" << std::endl;
  return 0;
}
