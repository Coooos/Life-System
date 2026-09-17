// ================================================================
// main.cpp - 生活系统入口
// 职责：初始化编码/日志 → 加载数据 → 启动应用 → 退出前保存
// ================================================================
#include <iostream>

#ifdef _WIN32
#include <windows.h>
#endif

#include "app.h"
#include "config.h"
#include "core/repository.h"
#include "ui/ansi.h"
#include "util/logger.h"

int main() {
  life::ansi::EnableVt();
#ifdef _WIN32
  SetConsoleOutputCP(65001);
  SetConsoleCP(65001);
#endif
  life::Logger::instance().init(life::kLogFile, life::LogLevel::Info);
  LOG_INFO("================ life_system v%s start ================", life::kVersion);

  life::DataStore store = life::Repository::Load(life::kDataFile);
  try {
    life::App app(store);
    app.Run();
  } catch (const std::exception& e) {
    LOG_ERROR("unhandled exception: %s", e.what());
    std::cout << life::ansi::red("发生未处理异常，详情见 " + std::string(life::kLogFile))
              << std::endl;
  }

  if (life::Repository::Save(store, life::kDataFile)) {
    LOG_INFO("life_system exit: data saved");
  } else {
    LOG_ERROR("life_system exit: data save FAILED");
  }
  return 0;
}
