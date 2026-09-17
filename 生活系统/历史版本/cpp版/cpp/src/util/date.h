#pragma once
// ================================================================
// date.h - 日期与 ISO 周工具
// 全部为纯函数，不依赖 IO。
// ================================================================
#include <string>
#include <utility>

namespace life {

// 今天 "YYYY-MM-DD"（本地时区）
std::string TodayStr();
// 当前年月
std::pair<int, int> CurrentYearMonth();
// 月份键 "YYYY-MM"
std::string MonthKey(int y, int m);
std::string CurrentMonthKey();
// 月份前后移动 "YYYY-MM" -> "YYYY-MM"
std::string PrevMonth(const std::string& ym);
std::string NextMonth(const std::string& ym);
int DaysInMonth(int y, int m);
// 月份键解析 -> (y, m)；失败返回 {0,0}
std::pair<int, int> ParseMonthKey(const std::string& ym);

// ISO-8601 周
struct IsoWeek { int year = 0; int week = 0; };
IsoWeek IsoWeekOf(int y, int m, int d);
std::string WeekKey(int y, int m, int d);
std::string WeekKeyOfToday();
// "YYYY-Wxx" -> 该周周一 "YYYY-MM-DD"
std::string MondayOfWeek(int y, int week);
// "YYYY-Wxx" 前后移动 delta 周
std::string ShiftWeek(const std::string& wk, int delta);
// 解析 "YYYY-Wxx" -> (year, week)
std::pair<int, int> ParseWeekKey(const std::string& wk);

// 合法性
bool IsValidDate(const std::string& s);  // YYYY-MM-DD

}  // namespace life
