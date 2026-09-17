@echo off
chcp 65001 >nul
cd /d %~dp0

REM 可选：刷新理财分页行情（wealth-dashboard/fetch_data.py，60 秒超时保护，失败自动跳过）
echo 正在刷新理财行情（可跳过，60 秒超时保护）...
powershell -NoProfile -Command "try { $p = Start-Process -FilePath 'python' -ArgumentList 'fetch_data.py' -WorkingDirectory '..\wealth-dashboard' -NoNewWindow -PassThru -ErrorAction Stop; if (-not $p.WaitForExit(60000)) { $p.Kill(); Write-Host '[warn] 行情抓取超时(60s)，已跳过 - 可在理财页设置里手动填写' } else { Write-Host '[done] 行情刷新完成，exit code:' $p.ExitCode } } catch { Write-Host '[warn] 未检测到 python，跳过行情刷新（理财页可手动填数）' }"

echo 正在启动生活系统本地服务...
node server.js
pause
