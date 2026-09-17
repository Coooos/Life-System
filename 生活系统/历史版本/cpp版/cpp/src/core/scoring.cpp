#include "core/scoring.h"

#include <chrono>
#include <cmath>
#include <cstdio>
#include <ctime>
#include <set>

#include "util/date.h"
#include "util/logger.h"

namespace life {

double WeekAvgScore(const DataStore& store, const std::string& wk) {
  auto it = store.weekScores.find(wk);
  if (it == store.weekScores.end()) return -1.0;
  double sum = 0.0;
  int n = 0;
  for (const auto& dim : store.settings.weekDims) {
    auto d = it->second.dims.find(dim);
    if (d != it->second.dims.end() && d->second > 0) {
      sum += d->second;
      ++n;
    }
  }
  if (n == 0) return -1.0;
  return std::round(sum / n * 10.0) / 10.0;
}

double WeekTotalScore(const DataStore& store, const std::string& wk) {
  auto it = store.weekSummaries.find(wk);
  if (it != store.weekSummaries.end() && it->second.override) return it->second.total;
  return WeekAvgScore(store, wk);
}

double MonthWeekAvg(const DataStore& store, int y, int m) {
  double sum = 0.0;
  int n = 0;
  std::set<std::string> seen;
  int days = DaysInMonth(y, m);
  for (int d = 1; d <= days; ++d) {
    std::string wk = WeekKey(y, m, d);
    if (seen.insert(wk).second) {
      double v = WeekAvgScore(store, wk);
      if (v >= 0) { sum += v; ++n; }
    }
  }
  if (n == 0) return -1.0;
  return std::round(sum / n * 10.0) / 10.0;
}

double MonthHabitScore(const DataStore& store, int y, int m) {
  int active = 0;
  for (const auto& h : store.habits)
    if (h.active) ++active;
  if (active == 0) return 0.0;
  auto now = std::chrono::system_clock::now();
  std::time_t t = std::chrono::system_clock::to_time_t(now);
  std::tm tm{};
#ifdef _WIN32
  localtime_s(&tm, &t);
#else
  localtime_r(&t, &tm);
#endif
  int curY = tm.tm_year + 1900, curM = tm.tm_mon + 1;
  int maxDay = (y == curY && m == curM) ? tm.tm_mday : DaysInMonth(y, m);
  if (maxDay <= 0) return 0.0;
  int done = 0, total = 0;
  char buf[16];
  for (int d = 1; d <= maxDay; ++d) {
    std::snprintf(buf, sizeof(buf), "%04d-%02d-%02d", y, m, d);
    std::string ds = buf;
    for (const auto& h : store.habits) {
      if (!h.active) continue;
      auto it = store.habitLogs.find(h.id);
      if (it != store.habitLogs.end()) {
        auto day = it->second.find(ds);
        if (day != it->second.end() && day->second) ++done;
      }
      ++total;
    }
  }
  return total ? std::round(done * 100.0 / total) / 10.0 : 0.0;
}

double MonthGoalScore(const DataStore& store, const std::string& ym) {
  auto it = store.goals.find(ym);
  if (it == store.goals.end() || it->second.empty()) return 0.0;
  int done = 0;
  for (const auto& g : it->second)
    if (g.status == "done") ++done;
  return std::round(done * 100.0 / it->second.size()) / 10.0;
}

double MonthScore(const DataStore& store, int y, int m) {
  double w = MonthWeekAvg(store, y, m);
  if (w < 0) w = 0;
  double g = MonthGoalScore(store, MonthKey(y, m));
  double h = MonthHabitScore(store, y, m);
  const auto& s = store.settings;
  double score = (w * s.wWeek + g * s.wGoal + h * s.wHabit) / 100.0;
  LOG_DEBUG("MonthScore(y=%d,m=%d): weekAvg=%.1f goal=%.1f habit=%.1f weights=%d/%d/%d -> %.1f",
            y, m, w, g, h, s.wWeek, s.wGoal, s.wHabit, std::round(score * 10.0) / 10.0);
  return std::round(score * 10.0) / 10.0;
}

}  // namespace life
