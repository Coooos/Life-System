#pragma once
// ================================================================
// logger.h - 轻量分级日志
// 等级：DEBUG < INFO < WARN < ERROR
// 同时输出到控制台（WARN/ERROR 带颜色）与日志文件。
// ================================================================
#include <string>
#include <fstream>
#include <mutex>

namespace life {

enum class LogLevel { Debug = 0, Info = 1, Warn = 2, Error = 3 };

class Logger {
 public:
  static Logger& instance();

  // 初始化日志文件；失败时仅控制台输出。
  void init(const std::string& file, LogLevel lv = LogLevel::Info);
  void setLevel(LogLevel lv) { level_ = lv; }
  LogLevel level() const { return level_; }

  void log(LogLevel lv, const std::string& msg);
  static const char* levelName(LogLevel lv);

 private:
  Logger() = default;
  std::ofstream file_;
  std::mutex mu_;
  LogLevel level_ = LogLevel::Info;
  bool consoleOnly_ = true;
};

// 格式化辅助（printf 风格 -> std::string）
std::string LogFormat(const char* fmt, ...);

}  // namespace life

#define LOG_DEBUG(...) \
  life::Logger::instance().log(life::LogLevel::Debug, life::LogFormat(__VA_ARGS__))
#define LOG_INFO(...) \
  life::Logger::instance().log(life::LogLevel::Info, life::LogFormat(__VA_ARGS__))
#define LOG_WARN(...) \
  life::Logger::instance().log(life::LogLevel::Warn, life::LogFormat(__VA_ARGS__))
#define LOG_ERROR(...) \
  life::Logger::instance().log(life::LogLevel::Error, life::LogFormat(__VA_ARGS__))
