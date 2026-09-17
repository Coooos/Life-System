#include "core/service_month.h"

#include "util/logger.h"

namespace life {
namespace service_month {

void SaveMonthSummary(DataStore& store, const std::string& ym, const MonthSummary& sm) {
  store.monthSummaries[ym] = sm;
  LOG_DEBUG("SaveMonthSummary: ym=%s", ym.c_str());
}

}  // namespace service_month
}  // namespace life
