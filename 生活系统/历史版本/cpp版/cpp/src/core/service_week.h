#pragma once
// ================================================================
// service_week.h - 周复盘领域服务
// ================================================================
#include <map>
#include <string>

#include "core/model.h"

namespace life {
namespace service_week {

void SaveWeekScore(DataStore& store, const std::string& wk,
                   const std::map<std::string, int>& dims);
void SaveWeekSummary(DataStore& store, const std::string& wk, const WeekSummary& sm);
// 读取某周各维度分（缺失维度为 0）
std::map<std::string, int> LoadWeekScore(const DataStore& store, const std::string& wk);

}  // namespace service_week
}  // namespace life
