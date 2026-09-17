#pragma once
// ================================================================
// strutil.h - 字符串与输入工具
// ================================================================
#include <string>
#include <vector>

namespace life {
namespace strutil {

// 去首尾空白（空格 / \t / \r / \n）
std::string Trim(const std::string& s);
// 按分隔符切分
std::vector<std::string> Split(const std::string& s, char sep);
// 用分隔符连接
template <typename Container>
std::string Join(const Container& c, const std::string& sep) {
  std::string out;
  bool first = true;
  for (const auto& v : c) {
    if (!first) out += sep;
    out += v;
    first = false;
  }
  return out;
}
// 是否为合法非负数字（含小数）
bool IsNumber(const std::string& s);
// 转 double，失败返回 0
double ToDouble(const std::string& s);
// 生成唯一 ID（时间戳 + 随机后缀）
std::string MakeId();
// 小写
std::string ToLower(const std::string& s);

// 控制台编码转换（Windows：UTF-8 内码，控制台代码页设为 65001 时原样返回）
std::string ToConsole(const std::string& s);
std::string FromConsole(const std::string& s);

}  // namespace strutil
}  // namespace life
