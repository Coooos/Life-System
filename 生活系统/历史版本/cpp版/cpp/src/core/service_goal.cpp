#include "core/service_goal.h"

#include "config.h"
#include "util/logger.h"
#include "util/strutil.h"

namespace life {
namespace service_goal {

AddResult AddGoal(DataStore& store, const std::string& ym, const std::string& text,
                  const std::string& prio) {
  if (text.empty()) return {false, "目标内容不能为空"};
  auto& goals = store.goals[ym];
  if (goals.size() >= static_cast<size_t>(kMaxGoalsPerMonth)) {
    LOG_WARN("AddGoal rejected (limit %d): ym=%s text=%s", kMaxGoalsPerMonth, ym.c_str(), text.c_str());
    return {false, "每月最多 " + std::to_string(kMaxGoalsPerMonth) + " 个目标，请先删除一个"};
  }
  Goal g;
  g.id = strutil::MakeId();
  g.text = text;
  g.prio = prio.empty() ? "中" : prio;
  g.status = "";
  goals.push_back(std::move(g));
  LOG_INFO("AddGoal ok: ym=%s text=%s count=%zu", ym.c_str(), text.c_str(), goals.size());
  return {true, "已添加目标：" + text};
}

bool RemoveGoal(DataStore& store, const std::string& ym, const std::string& id) {
  auto it = store.goals.find(ym);
  if (it == store.goals.end()) return false;
  for (auto g = it->second.begin(); g != it->second.end(); ++g) {
    if (g->id == id) {
      it->second.erase(g);
      LOG_INFO("RemoveGoal ok: ym=%s", ym.c_str());
      return true;
    }
  }
  return false;
}

bool SetStatus(DataStore& store, const std::string& ym, const std::string& id,
               const std::string& status) {
  auto it = store.goals.find(ym);
  if (it == store.goals.end()) return false;
  for (auto& g : it->second) {
    if (g.id == id) {
      g.status = status;
      LOG_DEBUG("SetGoalStatus: ym=%s id=%s status=%s", ym.c_str(), id.c_str(), status.c_str());
      return true;
    }
  }
  return false;
}

GoalStats Stats(const DataStore& store, const std::string& ym) {
  GoalStats st;
  auto it = store.goals.find(ym);
  if (it == store.goals.end()) return st;
  st.total = static_cast<int>(it->second.size());
  for (const auto& g : it->second)
    if (g.status == "done") ++st.done;
  return st;
}

}  // namespace service_goal
}  // namespace life
