<#
.SYNOPSIS
    卸载 life-system 的自启与看门狗计划任务（不删文件、不动数据库）。

.DESCRIPTION
    反注册 `<TaskPrefix>-Server` 与 `<TaskPrefix>-Watchdog` 两条计划任务：
    - 任务不存在时提示「未安装」，不算错误，重复执行退出码 0；
    - 默认只卸载任务、不停当前正在运行的服务进程；卸载后当前服务继续运行，
      但下次开机 / 登录不再自启；
    - 加 `-StopServer` 时，才尝试停止占用 `-Port` 端口、且命令行里含 `server.js` 的
      node 进程；停止前先查 Win32_Process 命令行确认，避免误杀别的 node。

.PARAMETER TaskPrefix
    任务名前缀，默认 `LifeSystem`。

.PARAMETER StopServer
    加上此开关才停止服务进程；默认不停。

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

    [int]$Port = 8848
)

$ErrorActionPreference = 'Continue'

$serverTask = "{0}-Server" -f $TaskPrefix
$watchTask = "{0}-Watchdog" -f $TaskPrefix

# ---------- 反注册任务 ----------

foreach ($name in @($serverTask, $watchTask)) {
    $existing = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
    if ($existing) {
        Unregister-ScheduledTask -TaskName $name -Confirm:$false
        Write-Host "已卸载：$name"
    }
    else {
        Write-Host "未安装：$name"
    }
}

# ---------- 可选：停止服务进程 ----------

if ($StopServer) {
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -First 1

    if (-not $conn) {
        Write-Host "端口 $Port 上没有监听进程，无需停止。"
        exit 0
    }

    $targetPid = $conn.OwningProcess
    $proc = Get-CimInstance Win32_Process -Filter ("ProcessId = {0}" -f $targetPid) -ErrorAction SilentlyContinue

    # 只认 node 且命令行含 server.js 的进程，别的程序一律不动
    if ($proc -and $proc.Name -match 'node' -and $proc.CommandLine -match 'server\.js') {
        Stop-Process -Id $targetPid -Force
        Write-Host "已停止服务进程：PID $targetPid（命令行含 server.js）"
    }
    else {
        Write-Host "端口 $Port 占用进程 PID $targetPid 的命令行不含 server.js，未停止。"
    }

    exit 0
}

# 默认行为：提示当前进程继续运行
Write-Host ""
Write-Host "卸载后当前服务继续运行，下次开机 / 登录不再自启。"
Write-Host "如需同时停掉服务，加 -StopServer 参数重新执行。"
