#include "core/service_fun.h"

#include <algorithm>

#include "util/date.h"
#include "util/logger.h"
#include "util/strutil.h"

namespace life {
namespace service_fun {

AddResult AddFun(DataStore& store, const std::string& date, const std::string& content,
                 const std::string& tags) {
  if (content.empty()) return {false, "趣事内容不能为空"};
  FunEvent e;
  e.id = strutil::MakeId();
  e.date = IsValidDate(date) ? date : TodayStr();
  e.content = content;
  e.tags = tags;
  store.funEvents.push_back(std::move(e));
  LOG_INFO("AddFun ok: date=%s", e.date.c_str());
  return {true, "已记录"};
}

bool RemoveFun(DataStore& store, const std::string& id) {
  for (auto it = store.funEvents.begin(); it != store.funEvents.end(); ++it) {
    if (it->id == id) {
      store.funEvents.erase(it);
      LOG_INFO("RemoveFun ok");
      return true;
    }
  }
  return false;
}

std::vector<FunEvent> List(const DataStore& store, const std::string& monthKey) {
  std::vector<FunEvent> out;
  for (const auto& e : store.funEvents) {
    if (monthKey.empty() || e.date.compare(0, 7, monthKey) == 0) out.push_back(e);
  }
  std::sort(out.begin(), out.end(), [](const FunEvent& a, const FunEvent& b) {
    return a.date > b.date;
  });
  return out;
}

}  // namespace service_fun
}  // namespace life
