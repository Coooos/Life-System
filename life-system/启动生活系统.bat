@echo off
chcp 65001 >nul
cd /d "%~dp0"

REM 理财行情抓取已搬到常驻服务后台定时跑（服务启动后当天没跑过会先异步跑一次 + 每天 09:05 再跑），这里不再同步等待
REM 若 8848 未监听则后台静默启动 node server（--no-open：浏览器由本脚本打开，避免弹两次），已运行则不动
powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort 8848 -State Listen -ErrorAction SilentlyContinue; if (-not $c) { Start-Process -FilePath node -ArgumentList @('server.js','--no-open') -WorkingDirectory (Get-Location).Path -WindowStyle Hidden }"

REM 服务就绪（/api/health 通）马上打开浏览器，最多等约 8 秒，不再等行情刷新
powershell -NoProfile -Command "for ($i = 0; $i -lt 20; $i++) { try { $r = Invoke-WebRequest 'http://127.0.0.1:8848/api/health' -UseBasicParsing -TimeoutSec 2; if ($r.Content -match 'life-system-server') { break } } catch {}; Start-Sleep -Milliseconds 400 }"
start "" "http://127.0.0.1:8848/"
