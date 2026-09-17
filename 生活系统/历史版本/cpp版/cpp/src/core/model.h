#pragma once
// ================================================================
// model.h - 领域模型（纯数据结构，无 IO 无控制台）
// 字段命名与网页版 JSON 保持兼容，便于数据迁移。
// ================================================================
#include <map>
#include <string>
#include <vector>

namespace life {

struct Habit {
  std::string id;
  std::string name;
  std::string group;
  bool active = true;
  std::string createdAt;
};

struct Goal {
  std::string id;
  std::string text;
  std::string prio;   // 高 / 中 / 低
  std::string status; // "" / done / partial / undone
  std::string note;
};

struct WeekScore {
  std::map<std::string, int> dims;  // 维度名 -> 1-10
};

struct WeekSummary {
  std::string highlights;
  std::string shortcomings;
  std::string nextPlan;
  bool override = false;   // 是否手动覆盖总评分
  double total = 0.0;      // 覆盖值
};

struct MonthSummary {
  std::string highlights;
  std::string shortcomings;
  std::string nextPlan;
};

struct FunEvent {
  std::string id;
  std::string date;    // YYYY-MM-DD
  std::string content;
  std::string tags;
};

struct Transaction {
  std::string id;
  std::string date;     // YYYY-MM-DD
  std::string type;     // in / out
  std::string category;
  double amount = 0.0;
  std::string note;
};

struct Settings {
  std::vector<std::string> weekDims = {"健康", "学习工作", "情绪", "社交", "财务"};
  std::vector<std::string> outCats = {"餐饮", "交通", "购物", "娱乐", "学习", "医疗", "其他"};
  int wWeek = 60;   // 月评分权重：周评分平均
  int wGoal = 20;   // 目标完成度
  int wHabit = 20;  // 习惯培养度
};

struct DataStore {
  std::vector<Habit> habits;
  std::map<std::string, std::map<std::string, bool>> habitLogs;  // habitId -> date -> done
  std::map<std::string, std::vector<Goal>> goals;                // "YYYY-MM" -> goals
  std::map<std::string, WeekScore> weekScores;                   // "YYYY-Wxx"
  std::map<std::string, WeekSummary> weekSummaries;
  std::map<std::string, MonthSummary> monthSummaries;
  std::vector<FunEvent> funEvents;
  std::vector<Transaction> transactions;
  std::map<std::string, double> budgets;  // "YYYY-MM" -> 预算
  Settings settings;
};

}  // namespace life
