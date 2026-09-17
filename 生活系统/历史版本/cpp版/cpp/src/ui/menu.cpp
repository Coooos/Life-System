#include "ui/menu.h"

#include <iostream>

#include "ui/ansi.h"
#include "ui/console.h"

namespace life {
namespace menu {

void Menu::add(const std::string& title, std::function<void()> handler) {
  items_.emplace_back(title, std::move(handler));
}

void Menu::show() const {
  console::Clear();
  std::cout << ansi::bold("━━ " + title_ + " ━━") << std::endl;
  std::cout << console::Line() << std::endl;
  for (size_t i = 0; i < items_.size(); ++i) {
    std::cout << "  " << (i + 1) << ". " << items_[i].first << std::endl;
  }
  std::cout << "  0. " << backLabel_ << std::endl;
  std::cout << console::Line() << std::endl;
}

int Menu::run() {
  while (true) {
    show();
    int choice = console::ReadInt("请选择: ", 0, static_cast<int>(items_.size()));
    if (choice == 0) return -1;
    if (choice < 1 || choice > static_cast<int>(items_.size())) continue;
    items_[static_cast<size_t>(choice - 1)].second();
  }
}

}  // namespace menu
}  // namespace life
