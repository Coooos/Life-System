// ================================================================
// test_roundtrip.cpp - 业务链路 + 序列化往返测试
// 覆盖：添加习惯/目标/账目 → ToJson → FromJson 数据一致
// ================================================================
#include <cassert>
#include <iostream>

#include "core/model.h"
#include "core/repository.h"
#include "core/service_finance.h"
#include "core/service_fun.h"
#include "core/service_goal.h"
#include "core/service_habit.h"
#include "core/service_week.h"

using namespace life;

int main() {
  DataStore s;

  // 习惯与打卡
  auto r1 = service_habit::AddHabit(s, "早起", "健康");
  assert(r1.ok);
  auto r2 = service_habit::AddHabit(s, "阅读", "学习");
  assert(r2.ok);
  service_habit::ToggleLog(s, s.habits[0].id, "2026-09-01");
  service_habit::ToggleLog(s, s.habits[0].id, "2026-09-02");
  service_habit::ToggleLog(s, s.habits[1].id, "2026-09-01");

  // 目标
  auto g1 = service_goal::AddGoal(s, "2026-09", "读完一本书", "高");
  assert(g1.ok);
  service_goal::SetStatus(s, "2026-09", s.goals["2026-09"][0].id, "done");

  // 周评分
  service_week::SaveWeekScore(s, "2026-W36",
                              {{"健康", 8}, {"学习工作", 7}, {"情绪", 6}, {"社交", 7}, {"财务", 8}});

  // 趣事与账目
  auto f1 = service_fun::AddFun(s, "2026-09-03", "和朋友爬山", "运动");
  assert(f1.ok);
  auto t1 = service_finance::AddTransaction(s, "2026-09-02", "out", "餐饮", 45.5, "午饭");
  assert(t1.ok);
  auto t2 = service_finance::AddTransaction(s, "2026-09-01", "in", "其他", 5000, "工资");
  assert(t2.ok);
  service_finance::SetBudget(s, "2026-09", 2000);

  // 序列化往返
  std::string json = Repository::ToJson(s);
  DataStore s2 = Repository::FromJson(json);

  assert(s2.habits.size() == 2);
  assert(s2.habits[0].name == "早起");
  assert(s2.habitLogs.count(s.habits[0].id));
  assert(s2.habitLogs.at(s.habits[0].id).at("2026-09-01") == true);
  assert(s2.goals["2026-09"].size() == 1);
  assert(s2.goals["2026-09"][0].status == "done");
  assert(s2.weekScores["2026-W36"].dims.at("健康") == 8);
  assert(s2.funEvents.size() == 1);
  assert(s2.transactions.size() == 2);
  assert(s2.budgets["2026-09"] == 2000);
  assert(s2.settings.weekDims.size() == 5);

  // 再往返一次（幂等）
  DataStore s3 = Repository::FromJson(Repository::ToJson(s2));
  assert(s3.transactions.size() == 2);
  assert(s3.goals["2026-09"][0].status == "done");

  // 空输入保护
  DataStore s4 = Repository::FromJson("{ bad json");
  assert(s4.habits.empty());

  std::cout << "test_roundtrip PASS" << std::endl;
  return 0;
}
