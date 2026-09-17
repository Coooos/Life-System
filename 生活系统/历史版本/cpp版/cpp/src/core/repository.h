#pragma once
// ================================================================
// repository.h - 数据仓库：DataStore <-> JSON 文件
// 唯一持久化入口；可整体替换存储实现而不影响上层。
// 字段与网页版导出 JSON 兼容，支持直接导入。
// 接口只暴露 std::string / DataStore，不泄漏 nlohmann 类型。
// ================================================================
#include <string>

#include "core/model.h"

namespace life {

class Repository {
 public:
  // 从文件加载；文件不存在则生成默认空数据；损坏则备份后重建默认。
  static DataStore Load(const std::string& path);
  // 保存到文件；失败返回 false。
  static bool Save(const DataStore& store, const std::string& path);

  // JSON 双向转换（public，便于测试与导入外部备份）
  static DataStore FromJson(const std::string& jsonText);
  static std::string ToJson(const DataStore& store, bool pretty = true);
};

}  // namespace life
