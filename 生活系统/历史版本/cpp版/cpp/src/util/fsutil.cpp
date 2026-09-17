#include "util/fsutil.h"

#include <algorithm>
#include <cerrno>
#include <cstring>
#include <fstream>

#ifdef _WIN32
#include <windows.h>
#else
#include <dirent.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <unistd.h>
#endif

namespace life {
namespace fsutil {

bool Exists(const std::string& path) {
#ifdef _WIN32
  DWORD attr = GetFileAttributesA(path.c_str());
  return attr != INVALID_FILE_ATTRIBUTES;
#else
  return ::access(path.c_str(), F_OK) == 0;
#endif
}

bool EnsureDir(const std::string& path) {
  if (path.empty()) return false;
  if (Exists(path)) return true;
  std::string cur;
  for (size_t i = 0; i <= path.size(); ++i) {
    char c = (i < path.size()) ? path[i] : '\0';
    if (c == '/' || c == '\\' || c == '\0') {
      if (!cur.empty()) {
#ifdef _WIN32
        if (!CreateDirectoryA(cur.c_str(), nullptr)) {
          DWORD err = GetLastError();
          if (err != ERROR_ALREADY_EXISTS) return false;
        }
#else
        if (::mkdir(cur.c_str(), 0755) != 0 && errno != EEXIST) return false;
#endif
      }
      if (c == '\0') break;
    }
    cur += c;
  }
  return Exists(path);
}

bool CopyFileTo(const std::string& from, const std::string& to) {
#ifdef _WIN32
  return CopyFileA(from.c_str(), to.c_str(), FALSE) != 0;
#else
  std::ifstream in(from, std::ios::binary);
  std::ofstream out(to, std::ios::binary);
  if (!in.is_open() || !out.is_open()) return false;
  out << in.rdbuf();
  return true;
#endif
}

std::vector<std::string> ListJsonFiles(const std::string& dir) {
  std::vector<std::string> out;
#ifdef _WIN32
  std::string pattern = dir + "/*.json";
  WIN32_FIND_DATAA fd;
  HANDLE h = FindFirstFileA(pattern.c_str(), &fd);
  if (h == INVALID_HANDLE_VALUE) return out;
  do {
    if (!(fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY)) {
      out.push_back(fd.cFileName);
    }
  } while (FindNextFileA(h, &fd));
  FindClose(h);
#else
  DIR* d = opendir(dir.c_str());
  if (!d) return out;
  struct dirent* e;
  while ((e = readdir(d)) != nullptr) {
    std::string name = e->d_name;
    if (name.size() > 5 && name.substr(name.size() - 5) == ".json") out.push_back(name);
  }
  closedir(d);
#endif
  std::sort(out.begin(), out.end(), std::greater<std::string>());
  return out;
}

}  // namespace fsutil
}  // namespace life
