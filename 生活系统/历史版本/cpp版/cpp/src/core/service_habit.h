#pragma once
// ================================================================
// service_habit.h - 打卡领域服务（含每月 3 个约束）
// ================================================================
#include <string>

#include "core/model.h"

namespace life {

struct AddResult {
  bool ok = false;
  std::string msg;
};

namespace service_habit {

// 添加习惯；当月启用数 >= kMaxHabitsPerMonth 时拒绝。
AddResult AddHabit(DataStore& store, const std::string& name, const std::string& group);
// 删除习惯（连带其打卡记录）
bool RemoveHabit(DataStore& store, const std::string& id);
bool SetActive(DataStore& store, const std::string& id, bool active);
// 切换某天打卡状态
void ToggleLog(DataStore& store, const std::string& habitId, const std::string& date);
int ActiveCount(const DataStore& store);
// 当月完成率 0-100（只统计到今天）
double MonthHabitRate(const DataStore& store, int y, int m);
// 连续打卡天数（今天未打则从昨天起算）
int CalcStreak(const DataStore& store);

}  // namespace service_habit
}  // namespace life
