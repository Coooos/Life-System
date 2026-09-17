#pragma once
// ================================================================
// ansi.h - 控制台 ANSI 转义封装（颜色 / 样式 / VT 启用）
// ================================================================
#include <string>

#ifdef _WIN32
#include <windows.h>
// MinGW 8.1 头文件较老，可能未定义该常量
#ifndef ENABLE_VIRTUAL_TERMINAL_PROCESSING
#define ENABLE_VIRTUAL_TERMINAL_PROCESSING 0x0004
#endif
#endif

namespace life {
namespace ansi {

inline constexpr const char* kReset  = "\x1b[0m";
inline constexpr const char* kRed    = "\x1b[31m";
inline constexpr const char* kGreen  = "\x1b[32m";
inline constexpr const char* kYellow = "\x1b[33m";
inline constexpr const char* kBlue   = "\x1b[34m";
inline constexpr const char* kCyan   = "\x1b[36m";
inline constexpr const char* kGray   = "\x1b[90m";
inline constexpr const char* kBold   = "\x1b[1m";

inline std::string red(const std::string& s) { return std::string(kRed) + s + kReset; }
inline std::string green(const std::string& s) { return std::string(kGreen) + s + kReset; }
inline std::string yellow(const std::string& s) { return std::string(kYellow) + s + kReset; }
inline std::string blue(const std::string& s) { return std::string(kBlue) + s + kReset; }
inline std::string cyan(const std::string& s) { return std::string(kCyan) + s + kReset; }
inline std::string gray(const std::string& s) { return std::string(kGray) + s + kReset; }
inline std::string bold(const std::string& s) { return std::string(kBold) + s + kReset; }

// Windows 10+ 启用虚拟终端处理（VT 序列）
inline void EnableVt() {
#ifdef _WIN32
  HANDLE h = GetStdHandle(STD_OUTPUT_HANDLE);
  if (h == INVALID_HANDLE_VALUE) return;
  DWORD mode = 0;
  if (GetConsoleMode(h, &mode)) {
    SetConsoleMode(h, mode | ENABLE_VIRTUAL_TERMINAL_PROCESSING);
  }
#endif
}

}  // namespace ansi
}  // namespace life
