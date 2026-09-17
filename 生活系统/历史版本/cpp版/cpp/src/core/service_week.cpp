#include "core/service_week.h"

#include "util/logger.h"

namespace life {
namespace service_week {

void SaveWeekScore(DataStore& store, const std::string& wk,
                   const std::map<std::string, int>& dims) {
  WeekScore ws;
  for (const auto& kv : dims) ws.dims[kv.first] = kv.second;
  store.weekScores[wk] = std::move(ws);
  LOG_DEBUG("SaveWeekScore: wk=%s dims=%zu", wk.c_str(), dims.size());
}

void SaveWeekSummary(DataStore& store, const std::string& wk, const WeekSummary& sm) {
  store.weekSummaries[wk] = sm;
  LOG_DEBUG("SaveWeekSummary: wk=%s override=%d total=%.1f", wk.c_str(), sm.override, sm.total);
}

std::map<std::string, int> LoadWeekScore(const DataStore& store, const std::string& wk) {
  std::map<std::string, int> out;
  auto it = store.weekScores.find(wk);
  if (it != store.weekScores.end()) out = it->second.dims;
  return out;
}

}  // namespace service_week
}  // namespace life
