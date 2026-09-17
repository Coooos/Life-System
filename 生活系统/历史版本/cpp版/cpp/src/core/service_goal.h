#pragma once
// ================================================================
// service_goal.h - 目标领域服务（每月最多 3 个）
// ================================================================
#include <string>

#include "core/model.h"
#include "core/service_habit.h"  // AddResult

namespace life {
namespace service_goal {

struct GoalStats {
  int done = 0;
  int total = 0;
};

// 添加目标；当月目标数 >= kMaxGoalsPerMonth 时拒绝。
AddResult AddGoal(DataStore& store, const std::string& ym, const std::string& text,
                  const std::string& prio);
bool RemoveGoal(DataStore& store, const std::string& ym, const std::string& id);
// status: "" / done / partial / undone
bool SetStatus(DataStore& store, const std::string& ym, const std::string& id,
               const std::string& status);
GoalStats Stats(const DataStore& store, const std::string& ym);

}  // namespace service_goal
}  // namespace life
