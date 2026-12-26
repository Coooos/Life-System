<#
.SYNOPSIS
    life-system 托盘小图标：打开应用 / 立即备份 / 重启服务 / 查看日志 / 退出托盘。

.DESCRIPTION
    - 图标使用 <Root>\assets\life-system.ico，悬停提示「生活系统」；
    - 双击托盘图标 = 打开应用（调 open-app.ps1，经 wscript + VBS 静默启动，不闪黑窗）；
    - 立即备份：POST http://127.0.0.1:<Port>/api/db/backup，JSON body {"keep":5}，
      结果用气泡提示并写 logs/tray.log；
    - 重启服务：只杀监听 <Port> 且命令行含 server.js 的 node 进程，再启动
      <TaskPrefix>-Server 计划任务（任务不存在则隐藏直启 node），轮询 /api/health 恢复；
    - 退出托盘：移除图标、释放资源、退出消息循环，不留幽灵图标；
    - 单实例：按端口区分的 Local Mutex，重复启动直接退出（不同端口互不影响）；
    - 所有异常只写日志，不弹错误窗。

    无界面单次动作模式（供自动化测试 / 命令行调用，复用同一套函数，不创建托盘图标）：
      -Action backup   执行一次备份
      -Action restart   执行一次重启
      -Action open      调用打开应用

.PARAMETER Root
    项目根目录，默认为本脚本所在目录的上一级。

.PARAMETER Port
    服务端口，默认 8848。

.PARAMETER TaskPrefix
    计划任务前缀，默认 LifeSystem。

.PARAMETER NodePath
    node.exe 完整路径；不传则自动解析（跳过 sandbox_runtime 临时 node）。

.PARAMETER Action
    单次执行模式：backup / restart / open；不传则启动托盘 GUI。

.EXAMPLE
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\service-tray.ps1
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\service-tray.ps1 -Action backup -Port 8877

.NOTES
    兼容 Windows PowerShell 5.1 与 PowerShell 7。日志：<Root>\logs\tray.log（超过 1MB 滚动）。
#>
[CmdletBinding()]
param(
    [string]$Root,

    [int]$Port = 8848,

    [string]$TaskPrefix = 'LifeSystem',

    [string]$NodePath,

    [ValidateSet('backup', 'restart', 'open')]
    [string]$Action
)

$ErrorActionPreference = 'Stop'

# ---------- 路径与日志 ----------

if (-not $Root) {
    $Root = Split-Path -Parent $PSScriptRoot
}
try {
    $Root = (Resolve-Path -LiteralPath $Root).Path
}
catch {
    exit 1
}

$logDir = Join-Path $Root 'logs'
try {
    if (-not (Test-Path -LiteralPath $logDir)) {
        New-Item -ItemType Directory -Path $logDir -Force | Out-Null
    }
}
catch { }
$logFile = Join-Path $logDir 'tray.log'

function Write-TrayLog {
    param(
        [string]$Message,
        [ValidateSet('INFO', 'WARN', 'ERROR')]
        [string]$Level = 'INFO'
    )
    try {
        if ((Test-Path -LiteralPath $logFile) -and (Get-Item -LiteralPath $logFile).Length -gt 1MB) {
            $oldFile = Join-Path $logDir 'tray.log.old'
            if (Test-Path -LiteralPath $oldFile) {
                Remove-Item -LiteralPath $oldFile -Force -ErrorAction SilentlyContinue
            }
            Rename-Item -LiteralPath $logFile -NewName 'tray.log.old' -ErrorAction SilentlyContinue
        }
        $line = '[{0}] [{1}] {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Level, $Message
        Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
    }
    catch { }
}

# ---------- 健康检查（不走系统代理） ----------

# 返回三态：
#   ours    = 200 且响应含 life-system-server，确认是本服务；
#   foreign = 拿到了 HTTP 响应，但不是本服务（端口被别的程序占用 / 旧版异常响应）；
#   down    = 连不上、超时或请求出错（服务没起 / 卡住）。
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
        # 5xx / 4xx 会抛 WebException，但响应体仍可能用来判断身份。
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

function Test-ServerHealth {
    param([int]$ProbePort)
    return ((Get-ServerHealthState -ProbePort $ProbePort) -eq 'ours')
}

function Wait-ServerHealth {
    param(
        [int]$ProbePort,
        [int]$TimeoutSeconds = 10,
        [double]$IntervalSeconds = 0.5
    )

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-ServerHealth -ProbePort $ProbePort) { return $true }
        Start-Sleep -Seconds $IntervalSeconds
    }
    return (Test-ServerHealth -ProbePort $ProbePort)
}

# ---------- node 解析 ----------

function Resolve-NodePath {
    param([string]$Explicit)

    if ($Explicit -and (Test-Path -LiteralPath $Explicit)) { return $Explicit }

    $candidates = @(Get-Command node -CommandType Application -ErrorAction SilentlyContinue)
    $stable = $candidates | Where-Object { $_.Source -notmatch 'sandbox_runtime' } | Select-Object -First 1
    if ($stable) { return $stable.Source }
    if ($candidates.Count -gt 0) { return $candidates[0].Source }

    foreach ($fb in @(
        (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
        'D:\nodejs\node.exe'
    )) {
        if ($fb -and (Test-Path -LiteralPath $fb)) { return $fb }
    }
    return $null
}

# ---------- 立即备份 ----------

function Invoke-LifeBackup {
    param([int]$ProbePort)

    $url = "http://127.0.0.1:{0}/api/db/backup" -f $ProbePort
    try {
        $resp = Invoke-RestMethod -Uri $url -Method Post `
            -ContentType 'application/json; charset=utf-8' `
            -Body '{"keep":5}' -TimeoutSec 15

        if ($resp -and $resp.ok -eq $true) {
            $file = $resp.backup.file
            if (-not $file) {
                $file = ($resp.backup | ConvertTo-Json -Compress -Depth 4)
            }
            return @{ Ok = $true; Message = ("备份成功：{0}" -f $file) }
        }

        $msg = if ($resp -and $resp.msg) { $resp.msg } else { '服务器返回失败' }
        return @{ Ok = $false; Message = ("备份失败：{0}" -f $msg) }
    }
    catch {
        return @{ Ok = $false; Message = ("备份失败：{0}" -f $_.Exception.Message) }
    }
}

# ---------- 停止服务：先 POST /api/shutdown 优雅退出，失败再强杀 ----------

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

        # 硬安全闸：只认 node 且命令行含 server.js 的进程，别的程序一律不碰。
        if (-not $proc -or $proc.Name -notmatch 'node' -or $proc.CommandLine -notmatch 'server\.js') {
            $result.Skipped += $targetPid
            $who = if ($proc) { $proc.Name } else { '未知进程' }
            Write-TrayLog ("端口 {0} 的 PID {1}（{2}）不是本服务，跳过：不调用关闭接口、不结束进程。" -f `
                $ProbePort, $targetPid, $who) 'WARN'
            continue
        }

        $useGraceful = $false

        # 只有健康检查明确是本服务时才调 /api/shutdown，避免把关闭请求发给占用同端口的别的程序。
        $healthState = Get-ServerHealthState -ProbePort $ProbePort
        if ($healthState -eq 'ours') {
            try {
                $shutdownUrl = "http://127.0.0.1:{0}/api/shutdown" -f $ProbePort
                # 不发 Origin 头；Host 是 127.0.0.1，能过本机闸门。3 秒超时。
                $null = Invoke-RestMethod -Uri $shutdownUrl -Method Post `
                    -ContentType 'application/json; charset=utf-8' `
                    -Body '{}' -TimeoutSec 3
                $useGraceful = $true
                Write-TrayLog ("已请求 PID {0} 优雅退出（POST /api/shutdown），等待端口释放。" -f $targetPid)
            }
            catch {
                # 404/405 = 旧版服务没有该接口；超时/连接失败 = 服务卡住，都回退强杀。
                Write-TrayLog ("PID {0} 优雅关闭请求失败（{1}），回退强制结束。" -f `
                    $targetPid, $_.Exception.Message) 'WARN'
            }
        }
        else {
            # 有 HTTP 响应但不是本服务（foreign），或连不上（down）：不调关闭接口，按原逻辑强杀识别到的 server.js 进程。
            Write-TrayLog ("PID {0} 健康状态为 {1}，不调用 /api/shutdown，按强制结束处理。" -f `
                $targetPid, $healthState) 'WARN'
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
                Write-TrayLog ("PID {0} 已优雅退出（数据库 checkpoint 后关闭）。" -f $targetPid)
                continue
            }

            Write-TrayLog ("等待 {0} 秒后 PID {1} 仍未退出，回退强制结束。" -f `
                $GraceTimeoutSeconds, $targetPid) 'WARN'
        }

        try {
            Stop-Process -Id $targetPid -Force -ErrorAction Stop
            $result.Forced += $targetPid
            Write-TrayLog ("已强制结束服务进程 PID {0}（命令行含 server.js）。" -f $targetPid) 'WARN'
        }
        catch {
            Write-TrayLog ("强制结束 PID {0} 失败：{1}" -f $targetPid, $_.Exception.Message) 'ERROR'
        }
    }

    return $result
}

function Wait-PortFree {
    param([int]$ProbePort, [int]$TimeoutSeconds = 5)

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        $conn = Get-NetTCPConnection -LocalPort $ProbePort -State Listen -ErrorAction SilentlyContinue
        if (-not $conn) { return $true }
        Start-Sleep -Milliseconds 300
    }
    return $false
}

function Start-LifeServer {
    param(
        [string]$Node,
        [int]$ProbePort,
        [string]$Prefix,
        [string]$ProjectRoot
    )

    $taskName = "{0}-Server" -f $Prefix
    $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($task) {
        try {
            Start-ScheduledTask -TaskName $taskName -ErrorAction Stop
            return "scheduled-task:$taskName"
        }
        catch {
            Write-TrayLog ("计划任务 {0} 启动失败，回退直接拉起 node：{1}" -f `
                $taskName, $_.Exception.Message) 'WARN'
        }
    }

    if (-not $Node -or -not (Test-Path -LiteralPath $Node)) {
        return 'none'
    }

    # 数组形式 -ArgumentList，避开 PS5.1 拼接字符串启动 node 的卡顿坑。
    $env:PORT = "$ProbePort"
    $proc = Start-Process -FilePath $Node `
        -ArgumentList @('server.js', '--no-open') `
        -WorkingDirectory $ProjectRoot `
        -WindowStyle Hidden `
        -PassThru
    return ("direct-node:PID{0}" -f $proc.Id)
}

function Restart-LifeServer {
    param(
        [int]$ProbePort,
        [string]$Prefix,
        [string]$Node,
        [string]$ProjectRoot
    )

    $stop = Stop-LifeServerGracefully -ProbePort $ProbePort
    if ($stop.Graceful.Count -gt 0) {
        Write-TrayLog ("重启：旧服务已优雅退出 PID {0}" -f ($stop.Graceful -join ','))
    }
    if ($stop.Forced.Count -gt 0) {
        Write-TrayLog ("重启：旧服务被强制结束 PID {0}" -f ($stop.Forced -join ',')) 'WARN'
    }
    if ($stop.Skipped.Count -gt 0) {
        Write-TrayLog ("重启：跳过非本服务进程 PID {0}" -f ($stop.Skipped -join ',')) 'WARN'
    }
    if (($stop.Graceful.Count + $stop.Forced.Count) -eq 0) {
        Write-TrayLog '重启：端口上没有匹配的服务进程，直接尝试启动。'
    }

    [void](Wait-PortFree -ProbePort $ProbePort -TimeoutSeconds 5)

    $source = Start-LifeServer -Node $Node -ProbePort $ProbePort -Prefix $Prefix -ProjectRoot $ProjectRoot
    Write-TrayLog ("重启：拉起方式 {0}" -f $source)

    if ($source -eq 'none') {
        return @{ Ok = $false; Message = '重启失败：找不到 node.exe，且计划任务不可用' }
    }

    if (Wait-ServerHealth -ProbePort $ProbePort -TimeoutSeconds 10) {
        return @{ Ok = $true; Message = '服务已重启并恢复' }
    }
    return @{ Ok = $false; Message = '重启后 10 秒内健康检查未通过，请查看日志' }
}

# ---------- 打开应用（统一走 VBS 隐藏包装，避免任何黑窗） ----------

function Open-LifeApp {
    param(
        [string]$ProjectRoot,
        [int]$ProbePort,
        [string]$Prefix,
        [string]$Node
    )

    $vbsPath = Join-Path $ProjectRoot 'tools\service-hidden.vbs'
    $openAppPath = Join-Path $ProjectRoot 'tools\open-app.ps1'
    $wscriptPath = Join-Path $env:WINDIR 'System32\wscript.exe'
    if (-not (Test-Path -LiteralPath $wscriptPath)) { $wscriptPath = 'wscript.exe' }

    $argLine = '//B //Nologo "{0}" "powershell.exe" "-NoProfile" "-NonInteractive" "-ExecutionPolicy" "Bypass" "-WindowStyle" "Hidden" "-File" "{1}" "-Root" "{2}" "-Port" {3} "-TaskPrefix" "{4}"' -f `
        $vbsPath, $openAppPath, $ProjectRoot, $ProbePort, $Prefix
    if ($Node) {
        $argLine += ' "-NodePath" "{0}"' -f $Node
    }

    Start-Process -FilePath $wscriptPath -ArgumentList $argLine -WindowStyle Hidden
}

# ---------- 单次动作模式（无 GUI） ----------

if ($Action) {
    $resolvedNode = Resolve-NodePath -Explicit $NodePath
    Write-TrayLog ("单次动作开始：{0}（Port={1}）" -f $Action, $Port)

    $result = $null
    switch ($Action) {
        'backup' {
            $result = Invoke-LifeBackup -ProbePort $Port
        }
        'restart' {
            $result = Restart-LifeServer -ProbePort $Port -Prefix $TaskPrefix `
                -Node $resolvedNode -ProjectRoot $Root
        }
        'open' {
            Open-LifeApp -ProjectRoot $Root -ProbePort $Port -Prefix $TaskPrefix -Node $resolvedNode
            $result = @{ Ok = $true; Message = '已调用打开应用' }
        }
    }

    $level = if ($result.Ok) { 'INFO' } else { 'ERROR' }
    Write-TrayLog ("单次动作结束：{0} => {1}" -f $Action, $result.Message) $level
    Write-Output $result.Message
    if (-not $result.Ok) { exit 1 }
    exit 0
}

# ---------- 托盘 GUI 模式 ----------

$mutex = $null
$mutexOwned = $false
$notifyIcon = $null
$contextMenu = $null

try {
    # 单实例保护：已有托盘在跑就安静退出。锁名带端口，不同端口实例互不干扰。
    $mutex = New-Object System.Threading.Mutex($false, ('Local\LifeSystemTrayMutex-{0}' -f $Port))
    $mutexOwned = $mutex.WaitOne(0)
    if (-not $mutexOwned) {
        Write-TrayLog '已有托盘实例在运行，本次退出。'
        exit 0
    }

    $resolvedNode = Resolve-NodePath -Explicit $NodePath

    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing

    # UI 线程未捕获异常只记日志，不让进程崩溃弹窗。
    [System.Windows.Forms.Application]::add_ThreadException({
        param($sender, $eventArgs)
        try {
            Write-TrayLog ("UI 线程异常：{0}" -f $eventArgs.Exception.Message) 'ERROR'
        }
        catch { }
    })

    function Show-TrayBalloon {
        param(
            [string]$Title,
            [string]$Text,
            [System.Windows.Forms.ToolTipIcon]$Icon = [System.Windows.Forms.ToolTipIcon]::Info
        )
        try {
            if ($script:notifyIcon) {
                $script:notifyIcon.ShowBalloonTip(4000, $Title, $Text, $Icon)
            }
        }
        catch {
            Write-TrayLog ("气泡提示失败：{0}" -f $_.Exception.Message) 'WARN'
        }
    }

    # 菜单：打开应用 / 立即备份 / 重启服务 / 分隔 / 查看日志 / 分隔 / 退出托盘
    $contextMenu = New-Object System.Windows.Forms.ContextMenuStrip

    $miOpen = New-Object System.Windows.Forms.ToolStripMenuItem('打开应用')
    $miOpen.add_Click({
        try {
            Write-TrayLog '菜单：打开应用'
            Open-LifeApp -ProjectRoot $script:Root -ProbePort $script:Port `
                -Prefix $script:TaskPrefix -Node $script:resolvedNode
            Show-TrayBalloon -Title '生活系统' -Text '正在打开应用窗口…'
        }
        catch {
            Write-TrayLog ("打开应用失败：{0}" -f $_.Exception.Message) 'ERROR'
            Show-TrayBalloon -Title '生活系统' -Text ('打开失败：{0}' -f $_.Exception.Message) `
                -Icon ([System.Windows.Forms.ToolTipIcon]::Warning)
        }
    })

    $miBackup = New-Object System.Windows.Forms.ToolStripMenuItem('立即备份')
    $miBackup.add_Click({
        try {
            Write-TrayLog '菜单：立即备份'
            Show-TrayBalloon -Title '生活系统' -Text '正在备份数据库…'
            $r = Invoke-LifeBackup -ProbePort $script:Port
            $icon = if ($r.Ok) { [System.Windows.Forms.ToolTipIcon]::Info } else { [System.Windows.Forms.ToolTipIcon]::Warning }
            $level = if ($r.Ok) { 'INFO' } else { 'ERROR' }
            Write-TrayLog $r.Message $level
            Show-TrayBalloon -Title '生活系统' -Text $r.Message -Icon $icon
        }
        catch {
            Write-TrayLog ("备份异常：{0}" -f $_.Exception.Message) 'ERROR'
            Show-TrayBalloon -Title '生活系统' -Text ('备份异常：{0}' -f $_.Exception.Message) `
                -Icon ([System.Windows.Forms.ToolTipIcon]::Warning)
        }
    })

    $miRestart = New-Object System.Windows.Forms.ToolStripMenuItem('重启服务')
    $miRestart.add_Click({
        try {
            Write-TrayLog '菜单：重启服务'
            Show-TrayBalloon -Title '生活系统' -Text '正在重启服务…'
            $r = Restart-LifeServer -ProbePort $script:Port -Prefix $script:TaskPrefix `
                -Node $script:resolvedNode -ProjectRoot $script:Root
            $icon = if ($r.Ok) { [System.Windows.Forms.ToolTipIcon]::Info } else { [System.Windows.Forms.ToolTipIcon]::Warning }
            $level = if ($r.Ok) { 'INFO' } else { 'ERROR' }
            Write-TrayLog $r.Message $level
            Show-TrayBalloon -Title '生活系统' -Text $r.Message -Icon $icon
        }
        catch {
            Write-TrayLog ("重启异常：{0}" -f $_.Exception.Message) 'ERROR'
            Show-TrayBalloon -Title '生活系统' -Text ('重启异常：{0}' -f $_.Exception.Message) `
                -Icon ([System.Windows.Forms.ToolTipIcon]::Warning)
        }
    })

    $sep1 = New-Object System.Windows.Forms.ToolStripSeparator

    $miLog = New-Object System.Windows.Forms.ToolStripMenuItem('查看日志')
    $miLog.add_Click({
        try {
            if (Test-Path -LiteralPath $script:logFile) {
                Start-Process -FilePath 'notepad.exe' -ArgumentList $script:logFile
            }
            else {
                Show-TrayBalloon -Title '生活系统' -Text '日志文件还不存在。'
            }
        }
        catch {
            Write-TrayLog ("打开日志失败：{0}" -f $_.Exception.Message) 'ERROR'
        }
    })

    $sep2 = New-Object System.Windows.Forms.ToolStripSeparator

    $miExit = New-Object System.Windows.Forms.ToolStripMenuItem('退出托盘')
    $miExit.add_Click({
        Write-TrayLog '菜单：退出托盘'
        try {
            if ($script:notifyIcon) {
                $script:notifyIcon.Visible = $false
                $script:notifyIcon.Dispose()
                $script:notifyIcon = $null
            }
            if ($script:contextMenu) {
                $script:contextMenu.Dispose()
                $script:contextMenu = $null
            }
        }
        catch { }
        [System.Windows.Forms.Application]::Exit()
    })

    [void]$contextMenu.Items.Add($miOpen)
    [void]$contextMenu.Items.Add($miBackup)
    [void]$contextMenu.Items.Add($miRestart)
    [void]$contextMenu.Items.Add($sep1)
    [void]$contextMenu.Items.Add($miLog)
    [void]$contextMenu.Items.Add($sep2)
    [void]$contextMenu.Items.Add($miExit)

    # 图标：优先仓库 ico，缺失时用系统应用图标兜底。
    $iconPath = Join-Path $Root 'assets\life-system.ico'
    if (Test-Path -LiteralPath $iconPath) {
        $trayIcon = New-Object System.Drawing.Icon($iconPath)
    }
    else {
        $trayIcon = [System.Drawing.SystemIcons]::Application
    }

    $notifyIcon = New-Object System.Windows.Forms.NotifyIcon
    $notifyIcon.Icon = $trayIcon
    $notifyIcon.Text = '生活系统'
    $notifyIcon.ContextMenuStrip = $contextMenu
    $notifyIcon.Visible = $true

    # 双击托盘图标 = 打开应用。
    $notifyIcon.add_DoubleClick({
        try {
            Write-TrayLog '托盘双击：打开应用'
            Open-LifeApp -ProjectRoot $script:Root -ProbePort $script:Port `
                -Prefix $script:TaskPrefix -Node $script:resolvedNode
        }
        catch {
            Write-TrayLog ("双击打开应用失败：{0}" -f $_.Exception.Message) 'ERROR'
        }
    })

    Write-TrayLog ("托盘启动（Port={0} Prefix={1} Root={2} Node={3}）" -f `
        $Port, $TaskPrefix, $Root, $(if ($resolvedNode) { $resolvedNode } else { '未解析到' }))

    # 无窗体消息循环；退出菜单里调用 Application.Exit() 结束。
    [System.Windows.Forms.Application]::Run()

    Write-TrayLog '托盘消息循环结束。'
}
catch {
    Write-TrayLog ("托盘致命错误：{0}" -f $_.Exception.Message) 'ERROR'
    exit 1
}
finally {
    try {
        if ($notifyIcon) {
            $notifyIcon.Visible = $false
            $notifyIcon.Dispose()
        }
        if ($contextMenu) { $contextMenu.Dispose() }
    }
    catch { }
    if ($mutexOwned -and $mutex) {
        try { $mutex.ReleaseMutex() } catch { }
    }
    if ($mutex) { $mutex.Dispose() }
}
