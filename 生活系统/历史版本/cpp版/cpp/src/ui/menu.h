#pragma once
// ================================================================
// menu.h - 注册式菜单框架
// 新增功能 = 注册一个新菜单项（标题 + 处理函数），主循环零改动。
// ================================================================
#include <functional>
#include <string>
#include <vector>

namespace life {
namespace menu {

class Menu {
 public:
  void setTitle(const std::string& t) { title_ = t; }
  void setBackLabel(const std::string& l) { backLabel_ = l; }
  void add(const std::string& title, std::function<void()> handler);
  // 显示菜单并等待选择；选择"返回/退出"项时返回 -1，否则执行后返回 0
  int run();
  void show() const;

 private:
  std::string title_;
  std::string backLabel_ = "0. 返回";
  std::vector<std::pair<std::string, std::function<void()>>> items_;
};

}  // namespace menu
}  // namespace life
