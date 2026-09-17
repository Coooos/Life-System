#include "core/repository.h"

#include <chrono>
#include <cstdio>
#include <fstream>
#include <sstream>

#include <nlohmann/json.hpp>

#include "config.h"
#include "util/fsutil.h"
#include "util/logger.h"
#include "util/strutil.h"

namespace life {

using nlohmann::json;

namespace {

// 确保父目录存在（取最后一个 / 或 \ 之前的部分）
bool EnsureParent(const std::string& path) {
  size_t pos = path.find_last_of("/\\");
  if (pos == std::string::npos || pos == 0) return true;
  return fsutil::EnsureDir(path.substr(0, pos));
}

DataStore FromJsonObjImpl(const json& j) {
  DataStore s;

  // habits
  if (j.contains("habits") && j["habits"].is_array()) {
    for (const auto& h : j["habits"]) {
      Habit it;
      it.id = h.value("id", strutil::MakeId());
      it.name = h.value("name", "");
      it.group = h.value("group", "其他");
      it.active = h.value("active", true);
      it.createdAt = h.value("createdAt", "");
      if (!it.name.empty()) s.habits.push_back(std::move(it));
    }
  }
  // habitLogs
  if (j.contains("habitLogs") && j["habitLogs"].is_object()) {
    for (auto it = j["habitLogs"].begin(); it != j["habitLogs"].end(); ++it) {
      if (!it.value().is_object()) continue;
      std::map<std::string, bool> days;
      for (auto d = it.value().begin(); d != it.value().end(); ++d) {
        days[d.key()] = d.value().is_boolean() ? d.value().get<bool>() : false;
      }
      s.habitLogs[it.key()] = std::move(days);
    }
  }
  // goals
  if (j.contains("goals") && j["goals"].is_object()) {
    for (auto it = j["goals"].begin(); it != j["goals"].end(); ++it) {
      if (!it.value().is_array()) continue;
      std::vector<Goal> gs;
      for (const auto& g : it.value()) {
        Goal g2;
        g2.id = g.value("id", strutil::MakeId());
        g2.text = g.value("text", "");
        g2.prio = g.value("prio", "中");
        g2.status = g.value("status", "");
        g2.note = g.value("note", "");
        if (!g2.text.empty()) gs.push_back(std::move(g2));
      }
      s.goals[it.key()] = std::move(gs);
    }
  }
  // weekScores
  if (j.contains("weekScores") && j["weekScores"].is_object()) {
    for (auto it = j["weekScores"].begin(); it != j["weekScores"].end(); ++it) {
      if (!it.value().is_object()) continue;
      WeekScore ws;
      for (auto d = it.value().begin(); d != it.value().end(); ++d) {
        ws.dims[d.key()] = d.value().is_number() ? d.value().get<int>() : 0;
      }
      s.weekScores[it.key()] = std::move(ws);
    }
  }
  // weekSummaries
  if (j.contains("weekSummaries") && j["weekSummaries"].is_object()) {
    for (auto it = j["weekSummaries"].begin(); it != j["weekSummaries"].end(); ++it) {
      const auto& o = it.value();
      WeekSummary w;
      w.highlights = o.value("highlights", "");
      w.shortcomings = o.value("shortcomings", "");
      w.nextPlan = o.value("nextPlan", "");
      w.override = o.value("override", false);
      w.total = o.value("total", 0.0);
      s.weekSummaries[it.key()] = std::move(w);
    }
  }
  // monthSummaries
  if (j.contains("monthSummaries") && j["monthSummaries"].is_object()) {
    for (auto it = j["monthSummaries"].begin(); it != j["monthSummaries"].end(); ++it) {
      const auto& o = it.value();
      MonthSummary ms;
      ms.highlights = o.value("highlights", "");
      ms.shortcomings = o.value("shortcomings", "");
      ms.nextPlan = o.value("nextPlan", "");
      s.monthSummaries[it.key()] = std::move(ms);
    }
  }
  // funEvents
  if (j.contains("funEvents") && j["funEvents"].is_array()) {
    for (const auto& f : j["funEvents"]) {
      FunEvent e;
      e.id = f.value("id", strutil::MakeId());
      e.date = f.value("date", "");
      e.content = f.value("content", "");
      e.tags = f.value("tags", "");
      if (!e.content.empty()) s.funEvents.push_back(std::move(e));
    }
  }
  // transactions
  if (j.contains("transactions") && j["transactions"].is_array()) {
    for (const auto& t : j["transactions"]) {
      Transaction tx;
      tx.id = t.value("id", strutil::MakeId());
      tx.date = t.value("date", "");
      tx.type = t.value("type", "out");
      tx.category = t.value("category", "其他");
      tx.amount = t.value("amount", 0.0);
      tx.note = t.value("note", "");
      s.transactions.push_back(std::move(tx));
    }
  }
  // budgets
  if (j.contains("budgets") && j["budgets"].is_object()) {
    for (auto it = j["budgets"].begin(); it != j["budgets"].end(); ++it) {
      s.budgets[it.key()] = it.value().is_number() ? it.value().get<double>() : 0.0;
    }
  }
  // settings（网页版：weekDims / outCats / weights{week,goal,habit}）
  if (j.contains("settings") && j["settings"].is_object()) {
    const auto& st = j["settings"];
    if (st.contains("weekDims") && st["weekDims"].is_array() && !st["weekDims"].empty()) {
      s.settings.weekDims.clear();
      for (const auto& d : st["weekDims"]) s.settings.weekDims.push_back(d.get<std::string>());
    }
    if (st.contains("outCats") && st["outCats"].is_array() && !st["outCats"].empty()) {
      s.settings.outCats.clear();
      for (const auto& c : st["outCats"]) s.settings.outCats.push_back(c.get<std::string>());
    }
    if (st.contains("weights") && st["weights"].is_object()) {
      const auto& w = st["weights"];
      s.settings.wWeek = w.value("week", 60);
      s.settings.wGoal = w.value("goal", 20);
      s.settings.wHabit = w.value("habit", 20);
    }
  }
  return s;
}

json ToJsonObjImpl(const DataStore& s) {
  json j;
  j["version"] = 1;

  json habits = json::array();
  for (const auto& h : s.habits) {
    habits.push_back({{"id", h.id}, {"name", h.name}, {"group", h.group},
                      {"active", h.active}, {"createdAt", h.createdAt}});
  }
  j["habits"] = habits;

  json habitLogs = json::object();
  for (const auto& kv : s.habitLogs) {
    json days = json::object();
    for (const auto& d : kv.second) days[d.first] = d.second;
    habitLogs[kv.first] = days;
  }
  j["habitLogs"] = habitLogs;

  json goals = json::object();
  for (const auto& kv : s.goals) {
    json gs = json::array();
    for (const auto& g : kv.second) {
      gs.push_back({{"id", g.id}, {"text", g.text}, {"prio", g.prio},
                    {"status", g.status}, {"note", g.note}});
    }
    goals[kv.first] = gs;
  }
  j["goals"] = goals;

  json weekScores = json::object();
  for (const auto& kv : s.weekScores) {
    json dims = json::object();
    for (const auto& d : kv.second.dims) dims[d.first] = d.second;
    weekScores[kv.first] = dims;
  }
  j["weekScores"] = weekScores;

  json weekSummaries = json::object();
  for (const auto& kv : s.weekSummaries) {
    weekSummaries[kv.first] = {{"highlights", kv.second.highlights},
                               {"shortcomings", kv.second.shortcomings},
                               {"nextPlan", kv.second.nextPlan},
                               {"override", kv.second.override},
                               {"total", kv.second.total}};
  }
  j["weekSummaries"] = weekSummaries;

  json monthSummaries = json::object();
  for (const auto& kv : s.monthSummaries) {
    monthSummaries[kv.first] = {{"highlights", kv.second.highlights},
                                {"shortcomings", kv.second.shortcomings},
                                {"nextPlan", kv.second.nextPlan}};
  }
  j["monthSummaries"] = monthSummaries;

  json funEvents = json::array();
  for (const auto& f : s.funEvents) {
    funEvents.push_back({{"id", f.id}, {"date", f.date}, {"content", f.content}, {"tags", f.tags}});
  }
  j["funEvents"] = funEvents;

  json transactions = json::array();
  for (const auto& t : s.transactions) {
    transactions.push_back({{"id", t.id}, {"date", t.date}, {"type", t.type},
                            {"category", t.category}, {"amount", t.amount}, {"note", t.note}});
  }
  j["transactions"] = transactions;

  json budgets = json::object();
  for (const auto& kv : s.budgets) budgets[kv.first] = kv.second;
  j["budgets"] = budgets;

  json dims = json::array();
  for (const auto& d : s.settings.weekDims) dims.push_back(d);
  json cats = json::array();
  for (const auto& c : s.settings.outCats) cats.push_back(c);
  j["settings"] = {{"weekDims", dims},
                   {"outCats", cats},
                   {"weights", {{"week", s.settings.wWeek},
                                {"goal", s.settings.wGoal},
                                {"habit", s.settings.wHabit}}}};
  return j;
}

}  // namespace

DataStore Repository::FromJson(const std::string& jsonText) {
  try {
    json j = json::parse(jsonText);
    return FromJsonObjImpl(j);
  } catch (const std::exception& e) {
    LOG_WARN("Repository::FromJson parse failed: %s", e.what());
    return DataStore{};
  }
}

std::string Repository::ToJson(const DataStore& store, bool pretty) {
  json j = ToJsonObjImpl(store);
  return pretty ? j.dump(2) : j.dump();
}

DataStore Repository::Load(const std::string& path) {
  std::ifstream in(path);
  if (!in.is_open()) {
    LOG_INFO("data file not found, start with empty store: %s", path.c_str());
    return DataStore{};
  }
  std::stringstream ss;
  ss << in.rdbuf();
  std::string text = ss.str();
  try {
    json j = json::parse(text);
    auto store = FromJsonObjImpl(j);
    LOG_INFO("data loaded: %s (habits=%zu, goals=%zu, weekScores=%zu, fun=%zu, tx=%zu)",
             path.c_str(), store.habits.size(), store.goals.size(),
             store.weekScores.size(), store.funEvents.size(), store.transactions.size());
    return store;
  } catch (const std::exception& e) {
    // 损坏：备份原文件后重建
    LOG_ERROR("data file corrupt (%s), backing up and resetting", e.what());
    fsutil::EnsureDir(kBackupDir);
    auto now = std::chrono::system_clock::to_time_t(std::chrono::system_clock::now());
    std::string bak = std::string(kBackupDir) + "/life_data_corrupt_" +
                      std::to_string(now) + ".json";
    if (!fsutil::CopyFileTo(path, bak)) {
      LOG_WARN("backup corrupt file failed: %s", path.c_str());
    }
    return DataStore{};
  }
}

bool Repository::Save(const DataStore& store, const std::string& path) {
  if (!EnsureParent(path)) {
    LOG_ERROR("cannot create data dir for %s", path.c_str());
    return false;
  }
  try {
    std::ofstream out(path, std::ios::trunc);
    if (!out.is_open()) {
      LOG_ERROR("cannot open %s for write", path.c_str());
      return false;
    }
    out << ToJsonObjImpl(store).dump(2);
    out.flush();
    LOG_DEBUG("data saved: %s", path.c_str());
    return true;
  } catch (const std::exception& e) {
    LOG_ERROR("save failed: %s", e.what());
    return false;
  }
}

}  // namespace life
