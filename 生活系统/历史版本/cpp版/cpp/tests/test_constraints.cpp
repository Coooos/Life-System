// ================================================================
// test_constraints.cpp - 每月 3 个约束拦截单测
// ================================================================
#include <cassert>
#include <iostream>

#include "core/model.h"
#include "core/service_goal.h"
#include "core/service_habit.h"

using namespace life;

int main() {
  DataStore s;

  // 习惯：第 4 个启用习惯必须被拒绝
  for (int i = 0; i < 3; ++i) {
    auto r = service_habit::AddHabit(s, "习惯" + std::to_string(i), "健康");
    assert(r.ok);
  }
  auto r4 = service_habit::AddHabit(s, "习惯4", "健康");
  assert(!r4.ok);
  std::cout << "4th habit rejected: " << r4.msg << std::endl;

  // 停用一个后可继续添加
  assert(service_habit::SetActive(s, s.habits[0].id, false));
  auto r5 = service_habit::AddHabit(s, "习惯5", "健康");
  assert(r5.ok);
  assert(service_habit::ActiveCount(s) == 3);

  // 目标：同一月第 4 个目标必须被拒绝
  for (int i = 0; i < 3; ++i) {
    auto r = service_goal::AddGoal(s, "2026-09", "目标" + std::to_string(i), "中");
    assert(r.ok);
  }
  auto g4 = service_goal::AddGoal(s, "2026-09", "目标4", "中");
  assert(!g4.ok);
  std::cout << "4th goal rejected: " << g4.msg << std::endl;

  // 其他月份不受影响
  auto g_other = service_goal::AddGoal(s, "2026-10", "下月目标", "高");
  assert(g_other.ok);

  // 空名称拦截
  auto g_empty = service_goal::AddGoal(s, "2026-09", "", "中");
  assert(!g_empty.ok);
  auto h_empty = service_habit::AddHabit(s, "", "健康");
  assert(!h_empty.ok);

  std::cout << "test_constraints PASS" << std::endl;
  return 0;
}
