#include "util/date.h"

#include <chrono>
#include <ctime>
#include <cstdio>

namespace life {

namespace {

// 公历 -> 1970-01-01 起天数（Howard Hinnant civil 算法）
int DaysFromCivil(int y, int m, int d) {
  y -= m <= 2;
  const int era = (y >= 0 ? y : y - 399) / 400;
  const unsigned yoe = static_cast<unsigned>(y - era * 400);
  const unsigned doy = static_cast<unsigned>((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1);
  const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return era * 146097 + static_cast<int>(doe) - 719468;
}

// 天数 -> 公历
void CivilFromDays(int z, int& y, int& m, int& d) {
  z += 719468;
  const int era = (z >= 0 ? z : z - 146096) / 146097;
  const unsigned doe = static_cast<unsigned>(z - era * 146097);
  const unsigned yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  const int yy = static_cast<int>(yoe) + era * 400;
  const unsigned doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  const unsigned mp = (5 * doy + 2) / 153;
  d = static_cast<int>(doy - (153 * mp + 2) / 5 + 1);
  m = static_cast<int>(mp + (mp < 10 ? 3 : -9));
  y = yy + (m <= 2);
}

// 某日距离 1970-01-01 的天数（周一=0 的星期序）
int DowMon0(int days) {
  int wd = (days + 3) % 7;  // 1970-01-01 是周四(3)
  return wd < 0 ? wd + 7 : wd;
}

std::string Pad2(int n) {
  char buf[4];
  std::snprintf(buf, sizeof(buf), "%02d", n);
  return buf;
}

std::tm LocalNow() {
  auto now = std::chrono::system_clock::now();
  std::time_t t = std::chrono::system_clock::to_time_t(now);
  std::tm tm{};
#ifdef _WIN32
  localtime_s(&tm, &t);
#else
  localtime_r(&t, &tm);
#endif
  return tm;
}

}  // namespace

std::string TodayStr() {
  std::tm tm = LocalNow();
  return std::to_string(tm.tm_year + 1900) + "-" + Pad2(tm.tm_mon + 1) + "-" + Pad2(tm.tm_mday);
}

std::pair<int, int> CurrentYearMonth() {
  std::tm tm = LocalNow();
  return {tm.tm_year + 1900, tm.tm_mon + 1};
}

std::string MonthKey(int y, int m) { return std::to_string(y) + "-" + Pad2(m); }
std::string CurrentMonthKey() {
  auto p = CurrentYearMonth();
  return MonthKey(p.first, p.second);
}

std::string PrevMonth(const std::string& ym) {
  auto p = ParseMonthKey(ym);
  int y = p.first, m = p.second;
  if (!y) return ym;
  --m;
  if (m < 1) { m = 12; --y; }
  return MonthKey(y, m);
}

std::string NextMonth(const std::string& ym) {
  auto p = ParseMonthKey(ym);
  int y = p.first, m = p.second;
  if (!y) return ym;
  ++m;
  if (m > 12) { m = 1; ++y; }
  return MonthKey(y, m);
}

int DaysInMonth(int y, int m) {
  static const int days[] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
  if (m < 1 || m > 12) return 0;
  int d = days[m - 1];
  if (m == 2 && ((y % 4 == 0 && y % 100 != 0) || y % 400 == 0)) d = 29;
  return d;
}

std::pair<int, int> ParseMonthKey(const std::string& ym) {
  int y = 0, m = 0;
  if (std::sscanf(ym.c_str(), "%d-%d", &y, &m) == 2 && m >= 1 && m <= 12) return {y, m};
  return {0, 0};
}

IsoWeek IsoWeekOf(int y, int m, int d) {
  int days = DaysFromCivil(y, m, d);
  int dow = DowMon0(days);
  int thursday = days + 3 - dow;
  int ty, tm, td;
  CivilFromDays(thursday, ty, tm, td);
  int jan4 = DaysFromCivil(ty, 1, 4);
  int week = (thursday - jan4) / 7 + 1;
  return {ty, week};
}

std::string WeekKey(int y, int m, int d) {
  IsoWeek w = IsoWeekOf(y, m, d);
  return std::to_string(w.year) + "-W" + Pad2(w.week);
}

std::string WeekKeyOfToday() {
  std::tm tm = LocalNow();
  return WeekKey(tm.tm_year + 1900, tm.tm_mon + 1, tm.tm_mday);
}

std::string MondayOfWeek(int y, int week) {
  int jan4 = DaysFromCivil(y, 1, 4);
  int dow = DowMon0(jan4);
  int week1Thu = jan4 + 3 - dow;
  int thu = week1Thu + (week - 1) * 7;
  int mon = thu - 3;
  int yy, mm, dd;
  CivilFromDays(mon, yy, mm, dd);
  return std::to_string(yy) + "-" + Pad2(mm) + "-" + Pad2(dd);
}

std::string ShiftWeek(const std::string& wk, int delta) {
  auto p = ParseWeekKey(wk);
  if (!p.first) return wk;
  // 解析周一日期
  std::string mon = MondayOfWeek(p.first, p.second);
  int yy, mm, dd;
  std::sscanf(mon.c_str(), "%d-%d-%d", &yy, &mm, &dd);
  int monDays = DaysFromCivil(yy, mm, dd) + delta * 7;
  CivilFromDays(monDays, yy, mm, dd);
  return WeekKey(yy, mm, dd);
}

std::pair<int, int> ParseWeekKey(const std::string& wk) {
  int y = 0, w = 0;
  if (std::sscanf(wk.c_str(), "%d-W%d", &y, &w) == 2 && w >= 1 && w <= 53) return {y, w};
  return {0, 0};
}

bool IsValidDate(const std::string& s) {
  int y = 0, m = 0, d = 0;
  if (std::sscanf(s.c_str(), "%d-%d-%d", &y, &m, &d) != 3) return false;
  if (y < 1970 || m < 1 || m > 12 || d < 1) return false;
  return d <= DaysInMonth(y, m);
}

}  // namespace life
