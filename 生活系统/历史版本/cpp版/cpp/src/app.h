#pragma once
// ================================================================
// app.h - 应用层：命令分发与调用编排
// 每个菜单动作 = 一个命令：读输入 → service 规则 → 落盘 → 渲染反馈
// ================================================================
#include <string>

#include "core/model.h"
#include "util/date.h"

namespace life {

class App {
 public:
  explicit App(DataStore& store) : store_(store) {}

  void Run();  // 主菜单循环

 private:
  DataStore& store_;
  // 各模块当前浏览位置
  std::string checkinYM_ = CurrentMonthKey();
  std::string goalYM_ = CurrentMonthKey();
  std::string weekKey_ = WeekKeyOfToday();
  std::string monthYM_ = CurrentMonthKey();
  std::string finYM_ = CurrentMonthKey();

  // 保存（写操作后调用）
  void Save();

  // 子菜单
  void RunCheckin();
  void RunGoals();
  void RunWeek();
  void RunMonth();
  void RunFun();
  void RunFinance();
  void RunSettings();

  // 子菜单内部动作
  void CheckinView();      // 热力图 + 习惯表
  void CheckinDo();        // 打卡
  void CheckinAdd();       // 添加习惯（≤3）
  void CheckinToggleActive();  // 停用/启用
  void CheckinRemove();    // 删除习惯

  void GoalsView();
  void GoalsAdd();
  void GoalsMark();
  void GoalsRemove();

  void WeekEdit();   // 评分 + 总结 + 评分
  void WeekSwitch();
  void WeekTrend();
  void WeekHistory();

  void MonthView();  // 数据底座 + 月评分
  void MonthEditSummary();

  void FunAdd();
  void FunView();
  void FunRemove();

  void FinanceAdd();
  void FinanceStatsView();
  void FinanceBudget();
  void FinanceList();

  void SettingsDims();
  void SettingsCats();
  void SettingsWeights();
  void SettingsExport();
  void SettingsImport();
  void SettingsLog();
  void SettingsLogLevel();

  // 月份切换共用辅助（引用成员，直接修改）
  void WeekSwitchMonth(std::string& ym);
};

}  // namespace life
