#pragma once
// ================================================================
// scoring.h - 评分纯函数（无副作用，可单测）
// 周综合分 / 月评分 6:2:2（权重读 settings，默认 60/20/20）
// ================================================================
#include <string>

#include "core/model.h"

namespace life {

// 周综合分 = 各维度均值；无评分返回 -1
double WeekAvgScore(const DataStore& store, const std::string& wk);
// 周总结评分 = 覆盖值(若有) 否则周综合分；无评分返回 -1
double WeekTotalScore(const DataStore& store, const std::string& wk);
// 当月各周综合分均值；无评分返回 -1
double MonthWeekAvg(const DataStore& store, int y, int m);
// 习惯培养度 0-10 = 当月完成率 x10
double MonthHabitScore(const DataStore& store, int y, int m);
// 目标完成度 0-10 = 达成数/总数 x10；无目标返回 0
double MonthGoalScore(const DataStore& store, const std::string& ym);
// 月评分 = 周评分平均x wWeek% + 目标完成度x wGoal% + 习惯培养度x wHabit%（保留 1 位小数）
double MonthScore(const DataStore& store, int y, int m);

}  // namespace life
