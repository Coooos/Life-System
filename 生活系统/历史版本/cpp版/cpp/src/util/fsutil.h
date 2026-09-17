#pragma once
// ================================================================
// fsutil.h - 轻量文件系统工具（避开 MinGW 8.1 的 filesystem 编码坑）
// ================================================================
#include <string>
#include <vector>

namespace life {
namespace fsutil {

// 递归创建目录（支持 "a/b/c" 形态）
bool EnsureDir(const std::string& path);
// 复制文件，成功返回 true（命名避开 Windows 的 CopyFile 宏）
bool CopyFileTo(const std::string& from, const std::string& to);
// 列出目录下所有 .json 文件名（不含目录前缀）
std::vector<std::string> ListJsonFiles(const std::string& dir);
bool Exists(const std::string& path);

}  // namespace fsutil
}  // namespace life
