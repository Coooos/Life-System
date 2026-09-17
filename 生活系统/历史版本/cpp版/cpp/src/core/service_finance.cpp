#include "core/service_finance.h"

#include <algorithm>

#include "util/date.h"
#include "util/logger.h"
#include "util/strutil.h"

namespace life {
namespace service_finance {

AddResult AddTransaction(DataStore& store, const std::string& date, const std::string& type,
                         const std::string& category, double amount, const std::string& note) {
  if (amount <= 0) return {false, "金额必须大于 0"};
  if (type != "in" && type != "out") return {false, "类型必须是 收入/支出"};
  Transaction t;
  t.id = strutil::MakeId();
  t.date = IsValidDate(date) ? date : TodayStr();
  t.type = type;
  t.category = category.empty() ? "其他" : category;
  t.amount = amount;
  t.note = note;
  store.transactions.push_back(std::move(t));
  LOG_INFO("AddTransaction ok: date=%s type=%s cat=%s amount=%.2f",
           t.date.c_str(), type.c_str(), category.c_str(), amount);
  return {true, "已记账"};
}

bool RemoveTransaction(DataStore& store, const std::string& id) {
  for (auto it = store.transactions.begin(); it != store.transactions.end(); ++it) {
    if (it->id == id) {
      store.transactions.erase(it);
      LOG_INFO("RemoveTransaction ok");
      return true;
    }
  }
  return false;
}

void SetBudget(DataStore& store, const std::string& ym, double amount) {
  if (amount > 0) store.budgets[ym] = amount;
  else store.budgets.erase(ym);
  LOG_INFO("SetBudget: ym=%s amount=%.2f", ym.c_str(), amount);
}

FinanceStats Stats(const DataStore& store, int y, int m) {
  FinanceStats st;
  for (const auto& t : store.transactions) {
    if (t.date.compare(0, 7, MonthKey(y, m)) != 0) continue;
    if (t.type == "in") {
      st.inc += t.amount;
    } else {
      st.out += t.amount;
      st.cats[t.category] += t.amount;
    }
  }
  st.bal = st.inc - st.out;
  return st;
}

double BudgetOf(const DataStore& store, const std::string& ym) {
  auto it = store.budgets.find(ym);
  return it == store.budgets.end() ? -1.0 : it->second;
}

double BudgetLeft(const DataStore& store, const std::string& ym) {
  auto it = store.budgets.find(ym);
  if (it == store.budgets.end()) return -1.0;
  auto p = ParseMonthKey(ym);
  double out = Stats(store, p.first, p.second).out;
  return it->second - out;
}

std::vector<Transaction> List(const DataStore& store, const std::string& ym) {
  std::vector<Transaction> out;
  for (const auto& t : store.transactions) {
    if (t.date.compare(0, 7, ym) == 0) out.push_back(t);
  }
  std::sort(out.begin(), out.end(), [](const Transaction& a, const Transaction& b) {
    return a.date > b.date;
  });
  return out;
}

}  // namespace service_finance
}  // namespace life
