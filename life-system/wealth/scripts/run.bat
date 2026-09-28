@echo off
chcp 65001 >nul
cd /d %~dp0

REM Refresh market data. fetch_data.py is stdlib-only, no dependency install needed.
REM 60s process-level timeout: a hung or failed fetch must not block opening the page.
powershell -NoProfile -Command "try { $p = Start-Process -FilePath 'python' -ArgumentList 'fetch_data.py' -NoNewWindow -PassThru -ErrorAction Stop; if (-not $p.WaitForExit(60000)) { $p.Kill(); Write-Host '[warn] fetch timeout (60s), skipped - fill data manually if needed' } else { Write-Host '[done] fetch finished, exit code:' $p.ExitCode } } catch { Write-Host '[warn] python unavailable: ' $_.Exception.Message }"

start "" ..\index.html
