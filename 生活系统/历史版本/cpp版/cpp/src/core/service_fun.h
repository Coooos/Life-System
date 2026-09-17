#pragma once
// ================================================================
// service_fun.h - 趣事领域服务
// ================================================================
#include <string>
#include <vector>

#include "core/model.h"
#include "core/service_habit.h"  // AddResult

namespace life {
namespace service_fun {

AddResult AddFun(DataStore& store, const std::string& date, const std::string& content,
                 const std::string& tags);
bool RemoveFun(DataStore& store, const std::string& id);
// 按日期倒序返回；monthKey 为空返回全部，否则按 "YYYY-MM" 过滤
std::vector<FunEvent> List(const DataStore& store, const std::string& monthKey);

}  // namespace service_fun
}  // namespace life
