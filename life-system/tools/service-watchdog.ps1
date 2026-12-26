<#
.SYNOPSIS
    life-system 看门狗：每分钟巡检健康接口，不通则尝试拉起服务。

.DESCRIPTION
    由计划任务 `<prefix>-Watchdog` 每分钟调用一次：
    - 探测 `http://127.0.0.1:<Port>/api/health`：
      返回 200 且响应内容含 `life-system-server` → 健康，安静退出 0，不写日志；
    - 探测不通（或被别的程序占用、响应不是本服务）→ 记一行日志，优先通过
      `<TaskPrefix>-Server` 计划任务拉起（和托盘「重启服务」同一条路径，避免竞态起两个 node）；
      任务不存在或启动失败时，才回退隐藏直启 node；
    - 拉起后最多等 5 秒轮询恢复情况，恢复写「已恢复（新 PID ...）」，否则写「拉起后仍未恢复」；
    - 脚本自身始终退出 0，避免任务历史里刷错误记录。

    防并发：用 `<Root>\logs\watchdog.lock` 做简单锁，锁文件存在且在 60 秒内则直接退出；
    正常结束会删掉锁文件。

    注意：如果端口被别的程序占着（响应不是 life-system-server），只拉起一次、不做循环重试；
    server.js 自带单实例检查，端口占用时会自行退出，下个巡检周期再试。

.PARAMETER Root
    项目根目录（life-system 目录）。

.PARAMETER NodePath
    node.exe 的完整路径。

.PARAMETER Port
    服务端口，默认 8848。

.PARAMETER TaskPrefix
    计划任务前缀，默认 LifeSystem。拉起时优先启动 `<TaskPrefix>-Server` 任务。

.EXAMPLE
    pwsh -File tools/service-watchdog.ps1 -Root "D:\...\life-system" -NodePath "D:\nodejs\node.exe" -Port 8848 -TaskPrefix LifeSystem

.NOTES
    兼容 Windows PowerShell 5.1 与 PowerShell 7。日志：`<Root>\logs\watchdog.log`，
    超过 1MB 滚动为 watchdog.log.old；可回退：删除看门狗计划任务即停止巡检。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Root,

    [Parameter(Mandatory = $true)]
    [string]$NodePath,

    [int]$Port = 8848,

    [string]$TaskPrefix = 'LifeSystem'
)

$ErrorActionPreference = 'Continue'

# ---------- 工具函数 ----------

function Test-Health {
    param([int]$ProbePort)

    $url = "http://127.0.0.1:{0}/api/health" -f $ProbePort
    try {
        $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3
        if ($resp.StatusCode -eq 200 -and $resp.Content -match 'life-system-server') {
            return @{ Ok = $true; Reason = 'healthy' }
        }
        return @{ Ok = $false; Reason = "响应不是本服务（HTTP {0}）" -f $resp.StatusCode }
    }
    catch {
        return @{ Ok = $false; Reason = $_.Exception.Message }
    }
}

function Write-WatchdogLog {
    param([string]$LogFile, [string]$Message)
    $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    Add-Content -Path $LogFile -Value ("[{0}] {1}" -f $ts, $Message) -Encoding UTF8
}

# ---------- 前置检查 ----------

if (-not (Test-Path -LiteralPath $Root)) {
    Write-Warning "项目根目录不存在：$Root"
    exit 0
}
if (-not $NodePath -or -not (Test-Path -LiteralPath $NodePath)) {
    Write-Warning "node.exe 不存在：$NodePath"
    exit 0
}

$logDir = Join-Path $Root 'logs'
if (-not (Test-Path -LiteralPath $logDir)) {
    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}
$logFile = Join-Path $logDir 'watchdog.log'
$lockFile = Join-Path $logDir 'watchdog.lock'

# 简单并发锁：60 秒内已有一次巡检在跑，直接退出，避免重复拉起
if (Test-Path -LiteralPath $lockFile) {
    $age = (Get-Date) - (Get-Item -LiteralPath $lockFile).LastWriteTime
    if ($age.TotalSeconds -lt 60) {
        exit 0
    }
    Remove-Item -LiteralPath $lockFile -Force -ErrorAction SilentlyContinue
}
New-Item -ItemType File -Path $lockFile -Force | Out-Null

try {
    $health = Test-Health -ProbePort $Port

    # 健康：安静退出，不写日志、不拉起
    if ($health.Ok) {
        exit 0
    }

    # 日志滚动：超过 1MB 则把旧文件改名 watchdog.log.old（覆盖上一份）
    if (Test-Path -LiteralPath $logFile) {
        if ((Get-Item -LiteralPath $logFile).Length -gt 1MB) {
            $oldFile = Join-Path $logDir 'watchdog.log.old'
            if (Test-Path -LiteralPath $oldFile) {
                Remove-Item -LiteralPath $oldFile -Force
            }
            Rename-Item -LiteralPath $logFile -NewName 'watchdog.log.old'
        }
    }

    Write-WatchdogLog -LogFile $logFile -Message ("/api/health 不通（{0}），尝试拉起服务" -f $health.Reason)

    # 优先走 <TaskPrefix>-Server 计划任务：和托盘「重启服务」是同一条拉起路径。
    # 托盘优雅停服后的几百毫秒~几秒窗口里若恰逢巡检，两边都 Start-ScheduledTask，
    # Server 任务的 MultipleInstances=IgnoreNew 会挡掉重复实例，避免各起一个 node 抢端口。
    $serverTaskName = "{0}-Server" -f $TaskPrefix
    $serverTask = Get-ScheduledTask -TaskName $serverTaskName -ErrorAction SilentlyContinue
    $launchMode = $null
    $launchPid = $null

    if ($serverTask) {
        try {
            Start-ScheduledTask -TaskName $serverTaskName -ErrorAction Stop
            $launchMode = "scheduled-task:$serverTaskName"
            Write-WatchdogLog -LogFile $logFile -Message ("已通过计划任务 {0} 拉起服务。" -f $serverTaskName)
        }
        catch {
            Write-WatchdogLog -LogFile $logFile -Message ("计划任务 {0} 启动失败（{1}），回退隐藏直启 node。" -f `
                $serverTaskName, $_.Exception.Message)
            $serverTask = $null
        }
    }

    if (-not $launchMode) {
        # 任务不存在 / 启动失败时的兜底：后台隐藏直启一次。
        # 把探测端口透传给子进程（与 service-run.ps1 一致），自定义端口时拉起的实例才绑同一个端口。
        $env:PORT = "$Port"
        $proc = Start-Process -FilePath $NodePath `
            -ArgumentList @('server.js', '--no-open') `
            -WorkingDirectory $Root `
            -WindowStyle Hidden `
            -PassThru
        $launchMode = 'direct-node'
        $launchPid = $proc.Id
    }

    # 最多等 5 秒，每秒探一次，看是否恢复
    $recovered = $false
    for ($i = 0; $i -lt 5; $i++) {
        Start-Sleep -Seconds 1
        $health2 = Test-Health -ProbePort $Port
        if ($health2.Ok) {
            $recovered = $true
            break
        }
    }

    if ($recovered) {
        # 计划任务拉起时没有直接的进程对象，从监听端口反查实际 PID。
        $listenerPid = $null
        try {
            $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
                Select-Object -First 1
            if ($listener) { $listenerPid = $listener.OwningProcess }
        }
        catch { }
        $pidText = if ($listenerPid) { $listenerPid } elseif ($launchPid) { $launchPid } else { '未知' }
        Write-WatchdogLog -LogFile $logFile -Message ("已恢复（新 PID {0}，拉起方式 {1}）" -f $pidText, $launchMode)
    }
    else {
        Write-WatchdogLog -LogFile $logFile -Message ("拉起后仍未恢复（拉起方式 {0}）" -f $launchMode)
    }

    exit 0
}
finally {
    # 无论正常退出还是出错，都释放锁
    Remove-Item -LiteralPath $lockFile -Force -ErrorAction SilentlyContinue
}
