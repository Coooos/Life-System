#pragma once
// ================================================================
// service_month.h - 月复盘领域服务
// ================================================================
#include <string>

#include "core/model.h"

namespace life {
namespace service_month {

void SaveMonthSummary(DataStore& store, const std::string& ym, const MonthSummary& sm);

}  // namespace service_month
}  // namespace life
