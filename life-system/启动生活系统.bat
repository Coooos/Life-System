@echo off
chcp 65001 >nul
cd /d "%~dp0"

REM 可选：启动前刷新理财行情（tools/fetch_wealth_market.py，60 秒超时保护，失败自动跳过）
echo 正在刷新理财行情（可跳过，最多等 60 秒）...
powershell -NoProfile -Command "try { $p = Start-Process -FilePath 'python' -ArgumentList 'fetch_wealth_market.py' -WorkingDirectory '.\tools' -NoNewWindow -PassThru -ErrorAction Stop; if (-not $p.WaitForExit(60000)) { $p.Kill(); Write-Host '[warn] 行情抓取超时(60s)，已跳过 - 可在理财页设置里手动填写' } else { Write-Host '[done] 行情刷新完成，exit code:' $p.ExitCode } } catch { Write-Host '[warn] 未检测到 python，跳过行情刷新（理财页可手动填数）' }"

REM 若 8848 未监听则后台静默启动 node server（--no-open：浏览器由本脚本打开，避免弹两次），已运行则不动
powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort 8848 -State Listen -ErrorAction SilentlyContinue; if (-not $c) { Start-Process node -ArgumentList 'server.js','--no-open' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden }"
ping -n 3 127.0.0.1 >nul
start "" "http://127.0.0.1:8848/"
