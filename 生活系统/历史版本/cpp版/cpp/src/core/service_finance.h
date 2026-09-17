#pragma once
// ================================================================
// service_finance.h - 财务领域服务
// ================================================================
#include <map>
#include <string>
#include <vector>

#include "core/model.h"
#include "core/service_habit.h"  // AddResult

namespace life {
namespace service_finance {

struct FinanceStats {
  double inc = 0.0;
  double out = 0.0;
  double bal = 0.0;
  std::map<std::string, double> cats;  // 支出分类汇总
};

AddResult AddTransaction(DataStore& store, const std::string& date, const std::string& type,
                         const std::string& category, double amount, const std::string& note);
bool RemoveTransaction(DataStore& store, const std::string& id);
void SetBudget(DataStore& store, const std::string& ym, double amount);
FinanceStats Stats(const DataStore& store, int y, int m);
double BudgetOf(const DataStore& store, const std::string& ym);
// 预算剩余 = 预算 - 支出；未设置预算返回 -1
double BudgetLeft(const DataStore& store, const std::string& ym);
std::vector<Transaction> List(const DataStore& store, const std::string& ym);

}  // namespace service_finance
}  // namespace life
