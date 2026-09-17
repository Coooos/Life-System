#include "util/logger.h"

#include <chrono>
#include <cstdarg>
#include <cstdio>
#include <ctime>
#include <iostream>

#include "ui/ansi.h"
#include "util/fsutil.h"

namespace life {

Logger& Logger::instance() {
  static Logger logger;
  return logger;
}

const char* Logger::levelName(LogLevel lv) {
  switch (lv) {
    case LogLevel::Debug: return "DEBUG";
    case LogLevel::Info:  return "INFO";
    case LogLevel::Warn:  return "WARN";
    case LogLevel::Error: return "ERROR";
  }
  return "?";
}

void Logger::init(const std::string& file, LogLevel lv) {
  std::lock_guard<std::mutex> lock(mu_);
  level_ = lv;
  if (file.empty()) return;
  // 确保日志目录存在
  size_t pos = file.find_last_of("/\\");
  if (pos != std::string::npos && pos > 0) {
    fsutil::EnsureDir(file.substr(0, pos));
  }
  file_.open(file, std::ios::app);
  if (file_.is_open()) consoleOnly_ = false;
}

std::string LogFormat(const char* fmt, ...) {
  if (!fmt) return "";
  va_list ap, ap2;
  va_start(ap, fmt);
  va_copy(ap2, ap);
  int n = vsnprintf(nullptr, 0, fmt, ap);
  va_end(ap);
  std::string s;
  if (n > 0) {
    s.resize(static_cast<size_t>(n));
    vsnprintf(&s[0], static_cast<size_t>(n) + 1, fmt, ap2);
  }
  va_end(ap2);
  return s;
}

void Logger::log(LogLevel lv, const std::string& msg) {
  if (lv < level_) return;
  // 时间戳
  auto now = std::chrono::system_clock::now();
  std::time_t t = std::chrono::system_clock::to_time_t(now);
  std::tm tm{};
#ifdef _WIN32
  localtime_s(&tm, &t);
#else
  localtime_r(&t, &tm);
#endif
  char ts[32];
  std::snprintf(ts, sizeof(ts), "%04d-%02d-%02d %02d:%02d:%02d",
                tm.tm_year + 1900, tm.tm_mon + 1, tm.tm_mday,
                tm.tm_hour, tm.tm_min, tm.tm_sec);
  std::string line = std::string("[") + ts + "][" + levelName(lv) + "] " + msg;

  {
    std::lock_guard<std::mutex> lock(mu_);
    if (!consoleOnly_) file_ << line << std::endl;
    // 控制台：WARN/ERROR 加色
    if (lv == LogLevel::Warn)
      std::cout << ansi::yellow(line) << std::endl;
    else if (lv == LogLevel::Error)
      std::cout << ansi::red(line) << std::endl;
    else
      std::cout << line << std::endl;
  }
}

}  // namespace life
