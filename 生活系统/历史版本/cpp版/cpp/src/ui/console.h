#pragma once
// ================================================================
// console.h - 控制台渲染与输入
// 只负责"画"与"读"，不修改数据。
// ================================================================
#include <map>
#include <string>
#include <vector>

#include "core/model.h"

namespace life {
namespace console {

// ---- 基础 ----
std::string Line(char ch = '-', int n = 62);
void Clear();
void Pause();
std::string ReadLine(const std::string& prompt);
std::string ReadText(const std::string& prompt);           // 非空文本
std::string ReadTextOptional(const std::string& prompt);   // 可空
int ReadInt(const std::string& prompt, int min, int max);  // max<=min 表示无上限
double ReadDouble(const std::string& prompt, double min, double max);
void ShowResult(const std::string& msg);  // 成功/失败信息 + 暂停

// ---- 渲染 ----
std::string Bar(double ratio, int width);  // 字符块进度条
void RenderMonthHeatmap(const DataStore& store, int y, int m);
void RenderHabitTable(const DataStore& store, int y, int m);
void RenderScoreTrend(const DataStore& store);  // 最近 12 周综合分条形
void RenderCatBars(const std::map<std::string, double>& cats);

}  // namespace console
}  // namespace life
