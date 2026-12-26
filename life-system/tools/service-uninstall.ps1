<#
.SYNOPSIS
    卸载 life-system 的自启、看门狗与托盘计划任务（不删文件、不动数据库）。

.DESCRIPTION
    反注册 `<TaskPrefix>-Server`、`<TaskPrefix>-Watchdog`、`<TaskPrefix>-Tray` 三条计划任务：
    - 任务不存在时提示「未安装」，不算错误，重复执行退出码 0；
    - 默认只卸载任务、不停当前正在运行的服务进程；卸载后当前服务继续运行，
      但下次开机 / 登录不再自启；
    - 默认同时结束命令行含 `service-tray.ps1` 的托盘进程（含其 wscript 包装进程），
      加 `-KeepTray` 可保留托盘；
    - 加 `-StopServer` 时，才尝试停止占用 `-Port` 端口、且命令行里含 `server.js` 的
      node 进程；停止前先查 Win32_Process 命令行确认，避免误杀别的 node。

.PARAMETER TaskPrefix
    任务名前缀，默认 `LifeSystem`。

.PARAMETER StopServer
    加上此开关才停止服务进程；默认不停。

.PARAMETER KeepTray
    加上此开关则不结束正在运行的托盘进程；默认卸载时一并停止。

.PARAMETER Port
    服务端口，默认 8848。仅在 `-StopServer` 时用于定位进程。

.EXAMPLE
    pwsh -File tools/service-uninstall.ps1
    pwsh -File tools/service-uninstall.ps1 -TaskPrefix LifeSystemTest -StopServer

.NOTES
    兼容 Windows PowerShell 5.1 与 PowerShell 7。
#>
[CmdletBinding()]
param(
    [string]$TaskPrefix = 'LifeSystem',

    [switch]$StopServer,

    [switch]$KeepTray,

    [int]$Port = 8848
)

$ErrorActionPreference = 'Continue'

$serverTask = "{0}-Server" -f $TaskPrefix
$watchTask = "{0}-Watchdog" -f $TaskPrefix
$trayTask = "{0}-Tray" -f $TaskPrefix

# ---------- 反注册任务 ----------

foreach ($name in @($serverTask, $watchTask, $trayTask)) {
    $existing = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
    if ($existing) {
        Unregister-ScheduledTask -TaskName $name -Confirm:$false
        Write-Host "已卸载：$name"
    }
    else {
        Write-Host "未安装：$name"
    }
}

# ---------- 可选：停止托盘进程 ----------

# 托盘由 wscript + service-hidden.vbs 包一层 powershell 启动，
# 所以 powershell / pwsh / wscript 三类进程都要按命令行匹配，避免留下残留。
if (-not $KeepTray) {
    $trayProcesses = Get-CimInstance Win32_Process `
        -Filter "Name='powershell.exe' OR Name='pwsh.exe' OR Name='wscript.exe'" `
        -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -match 'service-tray\.ps1' }

    if ($trayProcesses) {
        foreach ($p in $trayProcesses) {
            try {
                Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop
                Write-Host ("已停止托盘进程：PID {0}（{1}）" -f $p.ProcessId, $p.Name)
            }
            catch {
                Write-Host ("停止托盘进程 PID {0} 失败：{1}" -f $p.ProcessId, $_.Exception.Message)
            }
        }
    }
    else {
        Write-Host "没有正在运行的托盘进程。"
    }
}
else {
    Write-Host "已按 -KeepTray 保留托盘进程。"
}

# ---------- 停止服务：先 POST /api/shutdown 优雅退出，失败再强杀 ----------

# 三态：ours=确认本服务；foreign=有 HTTP 响应但不是本服务；down=连不上/超时/出错。
function Get-ServerHealthState {
    param([int]$ProbePort)

    $url = "http://127.0.0.1:{0}/api/health" -f $ProbePort
    $resp = $null
    try {
        $req = [System.Net.HttpWebRequest]::Create($url)
        $req.Method = 'GET'
        $req.Proxy = $null
        $req.Timeout = 2000
        $req.ReadWriteTimeout = 2000
        $resp = $req.GetResponse()
        $reader = New-Object System.IO.StreamReader($resp.GetResponseStream())
        try { $body = $reader.ReadToEnd() } finally { $reader.Close() }
        if ($body -match 'life-system-server') { return 'ours' }
        return 'foreign'
    }
    catch {
        $errResp = $null
        try { $errResp = $_.Exception.Response } catch { }
        if ($errResp) {
            try {
                $reader = New-Object System.IO.StreamReader($errResp.GetResponseStream())
                $body = $reader.ReadToEnd()
                $reader.Close()
                if ($body -match 'life-system-server') { return 'ours' }
                return 'foreign'
            }
            catch { }
        }
        return 'down'
    }
    finally {
        if ($resp) { $resp.Close() }
    }
}

# 返回 @{ Graceful=@(PID...); Forced=@(PID...); Skipped=@(PID...) }
# 安全闸：只处理「node 且命令行含 server.js」的监听进程；不认识的进程不发接口、也不杀。
function Stop-LifeServerGracefully {
    param(
        [int]$ProbePort,
        [int]$GraceTimeoutSeconds = 5
    )

    $result = @{ Graceful = @(); Forced = @(); Skipped = @() }

    $conns = @(Get-NetTCPConnection -LocalPort $ProbePort -State Listen -ErrorAction SilentlyContinue)
    if ($conns.Count -eq 0) { return $result }

    $targetPids = @($conns | Select-Object -ExpandProperty OwningProcess -Unique)
    foreach ($targetPid in $targetPids) {
        if (-not $targetPid) { continue }

        $proc = Get-CimInstance Win32_Process -Filter ("ProcessId = {0}" -f $targetPid) -ErrorAction SilentlyContinue

        if (-not $proc -or $proc.Name -notmatch 'node' -or $proc.CommandLine -notmatch 'server\.js') {
            $result.Skipped += $targetPid
            $who = if ($proc) { $proc.Name } else { '未知进程' }
            Write-Host "端口 $ProbePort 的 PID $targetPid（$who）不是本服务，跳过：不调用关闭接口、不结束进程。"
            continue
        }

        $useGraceful = $false
        $healthState = Get-ServerHealthState -ProbePort $ProbePort

        if ($healthState -eq 'ours') {
            try {
                $shutdownUrl = "http://127.0.0.1:{0}/api/shutdown" -f $ProbePort
                # 不发 Origin 头；Host 是 127.0.0.1，能过本机闸门。3 秒超时。
                $null = Invoke-RestMethod -Uri $shutdownUrl -Method Post `
                    -ContentType 'application/json; charset=utf-8' `
                    -Body '{}' -TimeoutSec 3
                $useGraceful = $true
                Write-Host "已请求 PID $targetPid 优雅退出（POST /api/shutdown），等待端口释放。"
            }
            catch {
                # 404/405=旧版服务没有该接口；超时/连接失败=服务卡住，都回退强杀。
                Write-Host "PID $targetPid 优雅关闭请求失败（$($_.Exception.Message)），回退强制结束。"
            }
        }
        else {
            Write-Host "PID $targetPid 健康状态为 $healthState，不调用 /api/shutdown，按强制结束处理。"
        }

        if ($useGraceful) {
            $deadline = (Get-Date).AddSeconds($GraceTimeoutSeconds)
            $exited = $false
            while ((Get-Date) -lt $deadline) {
                Start-Sleep -Milliseconds 400
                $stillListen = Get-NetTCPConnection -LocalPort $ProbePort -State Listen -ErrorAction SilentlyContinue
                $alive = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
                if (-not $stillListen -and -not $alive) {
                    $exited = $true
                    break
                }
            }

            if ($exited) {
                $result.Graceful += $targetPid
                Write-Host "PID $targetPid 已优雅退出（数据库 checkpoint 后关闭）。"
                continue
            }

            Write-Host "等待 $GraceTimeoutSeconds 秒后 PID $targetPid 仍未退出，回退强制结束。"
        }

        try {
            Stop-Process -Id $targetPid -Force -ErrorAction Stop
            $result.Forced += $targetPid
            Write-Host "已强制结束服务进程：PID $targetPid（命令行含 server.js）。"
        }
        catch {
            Write-Host "强制结束 PID $targetPid 失败：$($_.Exception.Message)"
        }
    }

    return $result
}

# ---------- 可选：停止服务进程（先优雅、后强杀） ----------

if ($StopServer) {
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -First 1

    if (-not $conn) {
        Write-Host "端口 $Port 上没有监听进程，无需停止。"
        exit 0
    }

    [void](Stop-LifeServerGracefully -ProbePort $Port -GraceTimeoutSeconds 5)

    exit 0
}

# 默认行为：提示当前进程继续运行
Write-Host ""
Write-Host "卸载后当前服务继续运行，下次开机 / 登录不再自启。"
Write-Host "如需同时停掉服务，加 -StopServer 参数重新执行。"
