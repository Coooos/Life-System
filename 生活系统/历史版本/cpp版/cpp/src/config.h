#pragma once
// ================================================================
// config.h - 全局常量集中地
// 约束、路径、默认值统一在这里调整，一处修改全局生效。
// ================================================================
#include <string>

namespace life {

// ---- 业务约束 ----
inline constexpr int kMaxHabitsPerMonth = 3;  // 每月最多 3 个启用习惯
inline constexpr int kMaxGoalsPerMonth  = 3;  // 每月最多 3 个目标

// ---- 评分维度上限 ----
inline constexpr int kMinScore = 1;
inline constexpr int kMaxScore = 10;

// ---- 文件路径（相对可执行文件所在目录） ----
inline const std::string kDataFile = "data/life_data.json";
inline const std::string kLogFile  = "data/life.log";
inline const std::string kBackupDir = "data/backup";

// ---- 版本 ----
inline const char* kVersion = "1.0.0";

}  // namespace life
