#include "util/strutil.h"

#include <cctype>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <random>

namespace life {
namespace strutil {

std::string Trim(const std::string& s) {
  size_t b = 0, e = s.size();
  while (b < e && std::isspace(static_cast<unsigned char>(s[b]))) ++b;
  while (e > b && std::isspace(static_cast<unsigned char>(s[e - 1]))) --e;
  return s.substr(b, e - b);
}

std::vector<std::string> Split(const std::string& s, char sep) {
  std::vector<std::string> out;
  size_t start = 0;
  for (size_t i = 0; i <= s.size(); ++i) {
    if (i == s.size() || s[i] == sep) {
      out.push_back(s.substr(start, i - start));
      start = i + 1;
    }
  }
  return out;
}

bool IsNumber(const std::string& s) {
  if (s.empty()) return false;
  bool dot = false;
  for (size_t i = 0; i < s.size(); ++i) {
    char c = s[i];
    if (c == '.') {
      if (dot) return false;
      dot = true;
    } else if (!std::isdigit(static_cast<unsigned char>(c))) {
      return false;
    }
  }
  return true;
}

double ToDouble(const std::string& s) {
  if (!IsNumber(s)) return 0.0;
  return std::stod(s);
}

std::string MakeId() {
  auto now = std::chrono::system_clock::now().time_since_epoch();
  long long ms = std::chrono::duration_cast<std::chrono::milliseconds>(now).count();
  static std::mt19937 rng(static_cast<unsigned>(ms));
  char buf[32];
  std::snprintf(buf, sizeof(buf), "%llx%04x",
                static_cast<unsigned long long>(ms),
                static_cast<unsigned>(rng() & 0xffff));
  return buf;
}

std::string ToLower(const std::string& s) {
  std::string out = s;
  for (auto& c : out) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
  return out;
}

std::string ToConsole(const std::string& s) { return s; }
std::string FromConsole(const std::string& s) { return s; }

}  // namespace strutil
}  // namespace life
