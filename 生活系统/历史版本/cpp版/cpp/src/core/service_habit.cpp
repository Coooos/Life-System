#include "core/service_habit.h"

#include <chrono>
#include <cmath>
#include <cstdio>
#include <ctime>

#include "config.h"
#include "util/date.h"
#include "util/logger.h"
#include "util/strutil.h"

namespace life {
namespace service_habit {

AddResult AddHabit(DataStore& store, const std::string& name, const std::string& group) {
  if (name.empty()) return {false, "习惯名称不能为空"};
  if (ActiveCount(store) >= kMaxHabitsPerMonth) {
    LOG_WARN("AddHabit rejected (limit %d): name=%s", kMaxHabitsPerMonth, name.c_str());
    return {false, "每月最多启用 " + std::to_string(kMaxHabitsPerMonth) + " 个习惯，请先停用或删除一个"};
  }
  Habit h;
  h.id = strutil::MakeId();
  h.name = name;
  h.group = group.empty() ? "其他" : group;
  h.active = true;
  h.createdAt = TodayStr();
  store.habits.push_back(std::move(h));
  LOG_INFO("AddHabit ok: name=%s group=%s active=%d", name.c_str(), group.c_str(), ActiveCount(store));
  return {true, "已添加习惯：" + name};
}

bool RemoveHabit(DataStore& store, const std::string& id) {
  for (auto it = store.habits.begin(); it != store.habits.end(); ++it) {
    if (it->id == id) {
      std::string name = it->name;
      store.habits.erase(it);
      store.habitLogs.erase(id);
      LOG_INFO("RemoveHabit ok: name=%s", name.c_str());
      return true;
    }
  }
  return false;
}

bool SetActive(DataStore& store, const std::string& id, bool active) {
  for (auto& h : store.habits) {
    if (h.id == id) {
      h.active = active;
      LOG_INFO("SetActive ok: id=%s active=%d", id.c_str(), active);
      return true;
    }
  }
  return false;
}

void ToggleLog(DataStore& store, const std::string& habitId, const std::string& date) {
  if (!IsValidDate(date)) {
    LOG_WARN("ToggleLog invalid date: %s", date.c_str());
    return;
  }
  auto& days = store.habitLogs[habitId];
  bool on = days.count(date) && days[date];
  if (on) {
    days.erase(date);
  } else {
    days[date] = true;
  }
  LOG_DEBUG("ToggleLog: habit=%s date=%s -> %s", habitId.c_str(), date.c_str(), on ? "off" : "on");
}

int ActiveCount(const DataStore& store) {
  int n = 0;
  for (const auto& h : store.habits)
    if (h.active) ++n;
  return n;
}

double MonthHabitRate(const DataStore& store, int y, int m) {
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
  return total ? std::round(done * 100.0 / total) : 0.0;
}

int CalcStreak(const DataStore& store) {
  int streak = 0;
  std::time_t t = std::time(nullptr);
  std::tm tm{};
#ifdef _WIN32
  localtime_s(&tm, &t);
#else
  localtime_r(&t, &tm);
#endif
  char buf[16];
  auto anyDone = [&](std::tm d) {
    std::snprintf(buf, sizeof(buf), "%04d-%02d-%02d",
                  d.tm_year + 1900, d.tm_mon + 1, d.tm_mday);
    std::string ds = buf;
    for (const auto& h : store.habits) {
      auto it = store.habitLogs.find(h.id);
      if (it != store.habitLogs.end()) {
        auto day = it->second.find(ds);
        if (day != it->second.end() && day->second) return true;
      }
    }
    return false;
  };
  if (!anyDone(tm)) {
    tm.tm_mday -= 1;
    std::mktime(&tm);
  }
  while (anyDone(tm)) {
    ++streak;
    tm.tm_mday -= 1;
    std::mktime(&tm);
  }
  return streak;
}

}  // namespace service_habit
}  // namespace life
