#include "ui/console.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <ctime>
#include <iostream>

#include "core/scoring.h"
#include "core/service_habit.h"
#include "ui/ansi.h"
#include "util/date.h"
#include "util/strutil.h"

namespace life {
namespace console {

std::string Line(char ch, int n) { return std::string(n, ch); }

void Clear() { std::cout << "\x1b[2J\x1b[H"; }

void Pause() {
  std::cout << ansi::gray("按回车继续...");
  std::string s;
  std::getline(std::cin, s);
}

std::string ReadLine(const std::string& prompt) {
  std::cout << prompt;
  std::string s;
  std::getline(std::cin, s);
  return strutil::Trim(s);
}

std::string ReadText(const std::string& prompt) {
  while (true) {
    std::string s = ReadLine(prompt);
    if (!s.empty()) return s;
    std::cout << ansi::yellow("输入不能为空，请重新输入") << std::endl;
  }
}

std::string ReadTextOptional(const std::string& prompt) {
  return ReadLine(prompt);
}

int ReadInt(const std::string& prompt, int min, int max) {
  while (true) {
    std::string s = ReadLine(prompt);
    if (!strutil::IsNumber(s)) {
      std::cout << ansi::yellow("请输入数字") << std::endl;
      continue;
    }
    int v = static_cast<int>(std::stod(s));
    if (v < min || (max > min && v > max)) {
      std::cout << ansi::yellow("请输入 " + std::to_string(min) +
                                (max > min ? " ~ " + std::to_string(max) : " 以上") + " 的数字")
                << std::endl;
      continue;
    }
    return v;
  }
}

double ReadDouble(const std::string& prompt, double min, double max) {
  while (true) {
    std::string s = ReadLine(prompt);
    if (!strutil::IsNumber(s)) {
      std::cout << ansi::yellow("请输入数字") << std::endl;
      continue;
    }
    double v = strutil::ToDouble(s);
    if (v < min || (max > min && v > max)) {
      std::cout << ansi::yellow("请输入 " + std::to_string(min) +
                                (max > min ? " ~ " + std::to_string(max) : " 以上") + " 的数字")
                << std::endl;
      continue;
    }
    return v;
  }
}

void ShowResult(const std::string& msg) {
  std::cout << msg << std::endl;
  Pause();
}

std::string Bar(double ratio, int width) {
  if (ratio < 0) ratio = 0;
  if (ratio > 1) ratio = 1;
  int filled = static_cast<int>(std::round(ratio * width));
  return std::string(filled, '#' ) + std::string(width - filled, '-');
}

void RenderMonthHeatmap(const DataStore& store, int y, int m) {
  std::cout << ansi::bold("月历热力图（" + std::to_string(y) + "-" + std::to_string(m) + "）")
            << std::endl;
  static const char* wd[] = {"一", "二", "三", "四", "五", "六", "日"};
  for (int i = 0; i < 7; ++i) std::cout << "  " << wd[i] << "  ";
  std::cout << std::endl;

  // 完成度符号：0/3 空、1/3 ░、2/3 ▓、3/3 █（绿色）
  int days = DaysInMonth(y, m);
  // 周一起始偏移
  std::tm t{};
  t.tm_year = y - 1900;
  t.tm_mon = m - 1;
  t.tm_mday = 1;
  std::mktime(&t);
  int wd0 = (t.tm_wday + 6) % 7;  // 周一=0

  std::vector<int> doneCount(days + 1, 0);
  std::vector<int> totalCount(days + 1, 0);
  char buf[16];
  for (int d = 1; d <= days; ++d) {
    std::snprintf(buf, sizeof(buf), "%04d-%02d-%02d", y, m, d);
    std::string ds = buf;
    for (const auto& h : store.habits) {
      if (!h.active) continue;
      totalCount[d]++;
      auto it = store.habitLogs.find(h.id);
      if (it != store.habitLogs.end()) {
        auto day = it->second.find(ds);
        if (day != it->second.end() && day->second) doneCount[d]++;
      }
    }
  }

  int col = 0;
  for (int i = 0; i < wd0; ++i) { std::cout << "      "; col++; }
  for (int d = 1; d <= days; ++d) {
    int done = doneCount[d], total = totalCount[d];
    std::string cell;
    std::string head = (d < 10 ? " " : "") + std::to_string(d);
    if (total == 0 || done == 0) cell = "  " + head + "  ";
    else if (done == total) cell = ansi::green("  " + head + "█ ");
    else if (done * 2 >= total) cell = ansi::cyan("  " + head + "▓ ");
    else cell = ansi::gray("  " + head + "░ ");
    std::cout << cell;
    if (++col % 7 == 0) std::cout << std::endl;
  }
  if (col % 7 != 0) std::cout << std::endl;
  std::cout << ansi::gray("  ░=部分  ▓=过半  █=全部完成") << std::endl;
}

void RenderHabitTable(const DataStore& store, int y, int m) {
  std::vector<const Habit*> active;
  for (const auto& h : store.habits)
    if (h.active) active.push_back(&h);
  if (active.empty()) {
    std::cout << ansi::gray("（暂无启用习惯，先添加一个）") << std::endl;
    return;
  }
  int days = DaysInMonth(y, m);
  std::cout << ansi::bold("习惯明细（√=完成）") << std::endl;
  for (const auto* h : active) {
    int done = 0;
    char buf[16];
    std::string row = "  " + h->name + ": ";
    for (int d = 1; d <= days; ++d) {
      std::snprintf(buf, sizeof(buf), "%04d-%02d-%02d", y, m, d);
      auto it = store.habitLogs.find(h->id);
      bool on = false;
      if (it != store.habitLogs.end()) {
        auto day = it->second.find(buf);
        on = day != it->second.end() && day->second;
      }
      if (on) { row += ansi::green("√"); done++; }
      else row += "·";
      if (d % 7 == 0) row += " ";
    }
    int total = days;
    int rate = total ? static_cast<int>(std::round(done * 100.0 / total)) : 0;
    row += "  " + std::to_string(rate) + "%";
    std::cout << row << std::endl;
  }
}

void RenderScoreTrend(const DataStore& store) {
  std::vector<std::pair<std::string, double>> pairs;
  for (const auto& kv : store.weekScores) {
    double v = WeekAvgScore(store, kv.first);
    if (v >= 0) pairs.push_back({kv.first, v});
  }
  std::sort(pairs.begin(), pairs.end(),
            [](const auto& a, const auto& b) { return a.first < b.first; });
  if (pairs.empty()) {
    std::cout << ansi::gray("（暂无周评分数据）") << std::endl;
    return;
  }
  size_t start = pairs.size() > 12 ? pairs.size() - 12 : 0;
  std::cout << ansi::bold("周综合分趋势（最近 12 周）") << std::endl;
  for (size_t i = start; i < pairs.size(); ++i) {
    auto wk = pairs[i].first;
    int w = std::atoi(wk.substr(wk.find('W') + 1).c_str());
    double v = pairs[i].second;
    std::printf("  W%02d %s %.1f\n", w, Bar(v / 10.0, 20).c_str(), v);
  }
}

void RenderCatBars(const std::map<std::string, double>& cats) {
  if (cats.empty()) {
    std::cout << ansi::gray("（本月暂无支出）") << std::endl;
    return;
  }
  double total = 0;
  for (const auto& kv : cats) total += kv.second;
  std::vector<std::pair<std::string, double>> items(cats.begin(), cats.end());
  std::sort(items.begin(), items.end(),
            [](const auto& a, const auto& b) { return a.second > b.second; });
  for (const auto& kv : items) {
    double pct = total > 0 ? kv.second / total : 0;
    std::printf("  %-6s %s %8.2f  %5.1f%%\n",
                kv.first.c_str(), Bar(pct, 20).c_str(), kv.second, pct * 100);
  }
}

}  // namespace console
}  // namespace life
