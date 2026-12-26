<#
.SYNOPSIS
    安装 life-system 的 Windows 自启、看门狗与托盘计划任务（只用系统自带计划任务 + PowerShell + VBS）。

.DESCRIPTION
    注册三条当前用户登录触发的计划任务：
      - `<TaskPrefix>-Server`：登录后前台驻留 `node server.js --no-open`；
      - `<TaskPrefix>-Watchdog`：登录后每分钟巡检健康接口，不通则由看门狗脚本拉起；
      - `<TaskPrefix>-Tray`：登录后启动托盘图标（service-tray.ps1，可在菜单里打开应用 / 备份 / 重启）。

    三条任务的动作都走 `wscript.exe //B //Nologo service-hidden.vbs ...`：
    VBS 用 WScript.Shell.Run 以窗口样式 0（隐藏）启动 powershell.exe，
    避免计划任务直接调 powershell.exe 时弹出 / 闪现 conhost 黑窗。

    幂等：重复执行先反注册旧任务再重新注册，不会报错；
    安装过程不会自动启动服务，也不会杀掉已在端口运行的现有进程，避免和手动启动的实例冲突。

    不依赖 pm2 / nssm 等任何第三方工具。

.PARAMETER TaskPrefix
    任务名前缀，默认 `LifeSystem`。最终任务名为 `<prefix>-Server`、`<prefix>-Watchdog`、`<prefix>-Tray`。

.PARAMETER NodePath
    node.exe 完整路径。默认自动解析：先取 `Get-Command node`（跳过路径含 sandbox_runtime 的临时 node），
    找不到再试 `$env:ProgramFiles\nodejs\node.exe`、`D:\nodejs\node.exe`；仍找不到则报错退出 1。

.PARAMETER Root
    项目根目录（life-system 目录）。默认为本脚本所在目录的上一级。

.PARAMETER Port
    服务端口，默认 8848。

.PARAMETER SkipTray
    加上此开关则不注册 `<TaskPrefix>-Tray` 托盘任务（已存在的旧托盘任务仍会被反注册）。

.EXAMPLE
    pwsh -File tools/service-install.ps1
    pwsh -File tools/service-install.ps1 -TaskPrefix LifeSystemTest -Port 8848

.NOTES
    兼容 Windows PowerShell 5.1 与 PowerShell 7。卸载：
    `pwsh -File tools/service-uninstall.ps1`（可加 `-StopServer` 同时停掉服务进程）。
#>
[CmdletBinding()]
param(
    [string]$TaskPrefix = 'LifeSystem',

    [string]$NodePath,

    [string]$Root,

    [int]$Port = 8848,

    [switch]$SkipTray
)

$ErrorActionPreference = 'Stop'

# ---------- 解析路径 ----------

if (-not $Root) {
    $Root = Split-Path -Parent $PSScriptRoot
}
$Root = (Resolve-Path -LiteralPath $Root).Path

# node.exe 自动解析
# 若是在 AI Agent 的沙箱 shell 里执行，PATH 里排在前面的可能是随会话临时的沙箱 node
# （路径含 sandbox_runtime，会话结束就没了），计划任务指向它会失效，所以先跳过这类候选。
if (-not $NodePath) {
    $candidates = @(Get-Command node -CommandType Application -ErrorAction SilentlyContinue)
    $stable = $candidates | Where-Object { $_.Source -notmatch 'sandbox_runtime' } | Select-Object -First 1
    if ($stable) { $NodePath = $stable.Source }
    elseif ($candidates.Count -gt 0) { $NodePath = $candidates[0].Source }

    if (-not $NodePath) {
        $fallbacks = @(
            (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
            'D:\nodejs\node.exe'
        )
        foreach ($fb in $fallbacks) {
            if (Test-Path -LiteralPath $fb) { $NodePath = $fb; break }
        }
    }
}

# ---------- 前置校验 ----------

$expectedFiles = @(
    @{ Path = (Join-Path $Root 'server.js'); Label = 'server.js' },
    @{ Path = (Join-Path $Root 'tools\service-run.ps1'); Label = 'tools\service-run.ps1' },
    @{ Path = (Join-Path $Root 'tools\service-watchdog.ps1'); Label = 'tools\service-watchdog.ps1' },
    @{ Path = (Join-Path $Root 'tools\service-hidden.vbs'); Label = 'tools\service-hidden.vbs' },
    @{ Path = (Join-Path $Root 'tools\open-app.ps1'); Label = 'tools\open-app.ps1' }
)
if (-not $SkipTray) {
    $expectedFiles += @{ Path = (Join-Path $Root 'tools\service-tray.ps1'); Label = 'tools\service-tray.ps1' }
}
foreach ($f in $expectedFiles) {
    if (-not (Test-Path -LiteralPath $f.Path)) {
        Write-Error ("缺少文件：{0}（{1}）" -f $f.Label, $f.Path)
        exit 1
    }
}

if (-not $NodePath -or -not (Test-Path -LiteralPath $NodePath)) {
    Write-Error "找不到 node.exe，请用 -NodePath 显式指定。"
    exit 1
}

$serverTask = "{0}-Server" -f $TaskPrefix
$watchTask = "{0}-Watchdog" -f $TaskPrefix
$trayTask = "{0}-Tray" -f $TaskPrefix

# ---------- 组装动作：wscript + VBS 隐藏启动 powershell ----------

$toolsDir = Join-Path $Root 'tools'
$vbsPath = Join-Path $toolsDir 'service-hidden.vbs'

# 任务计划程序里直接写 wscript.exe 一般也能解析到 System32，这里给绝对路径更稳。
$wscriptPath = Join-Path $env:WINDIR 'System32\wscript.exe'
if (-not (Test-Path -LiteralPath $wscriptPath)) {
    $wscriptPath = 'wscript.exe'
}

# 生成任务动作的参数字符串。
# 最终命令行形如：
#   wscript.exe //B //Nologo "<root>\tools\service-hidden.vbs" powershell.exe
#     -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden
#     -File "<script>" <额外参数...>
# VBS 负责以 SW_HIDE 启动 powershell 并等待退出码，从根上避免黑窗闪现。
function New-HiddenTaskArgument {
    param(
        [Parameter(Mandatory = $true)][string]$ScriptPath,
        [string]$ScriptArguments
    )

    $parts = @(
        '//B',
        '//Nologo',
        ('"{0}"' -f $vbsPath),
        '"powershell.exe"',
        '"-NoProfile"',
        '"-NonInteractive"',
        '"-ExecutionPolicy"',
        '"Bypass"',
        '"-WindowStyle"',
        '"Hidden"',
        '"-File"',
        ('"{0}"' -f $ScriptPath)
    )
    if ($ScriptArguments) {
        $parts += $ScriptArguments
    }
    return ($parts -join ' ')
}

$runScript = Join-Path $toolsDir 'service-run.ps1'
$runExtra = '-Root "{0}" -NodePath "{1}" -Port {2}' -f $Root, $NodePath, $Port
$serverAction = New-ScheduledTaskAction -Execute $wscriptPath `
    -Argument (New-HiddenTaskArgument -ScriptPath $runScript -ScriptArguments $runExtra)

$watchScript = Join-Path $toolsDir 'service-watchdog.ps1'
# TaskPrefix 透传给看门狗：health 不通时优先 Start-ScheduledTask <prefix>-Server，
# 和托盘重启走同一条拉起路径，避免竞态起两个 node。
$watchExtra = '-Root "{0}" -NodePath "{1}" -Port {2} -TaskPrefix "{3}"' -f `
    $Root, $NodePath, $Port, $TaskPrefix
$watchAction = New-ScheduledTaskAction -Execute $wscriptPath `
    -Argument (New-HiddenTaskArgument -ScriptPath $watchScript -ScriptArguments $watchExtra)

$trayAction = $null
if (-not $SkipTray) {
    $trayScript = Join-Path $toolsDir 'service-tray.ps1'
    $trayExtra = '-Root "{0}" -Port {1} -TaskPrefix "{2}" -NodePath "{3}"' -f `
        $Root, $Port, $TaskPrefix, $NodePath
    $trayAction = New-ScheduledTaskAction -Execute $wscriptPath `
        -Argument (New-HiddenTaskArgument -ScriptPath $trayScript -ScriptArguments $trayExtra)
}

# 当前用户、交互式登录
# 注意：AtLogOn 触发器必须显式 -User 指定当前用户，否则会被当作「任意用户登录」，
# 非管理员注册时会直接「拒绝访问」。
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive

# ---------- Server 任务：登录触发，常驻 ----------

$serverTrigger = New-ScheduledTaskTrigger -AtLogOn -User $identity

$serverSettings = New-ScheduledTaskSettingsSet `
    -Hidden `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -MultipleInstances IgnoreNew `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -StartWhenAvailable

# ---------- Watchdog 任务：登录触发 + 每分钟重复 ----------

$watchLogonTrigger = New-ScheduledTaskTrigger -AtLogOn -User $identity
$watchRepeatTrigger = New-ScheduledTaskTrigger -Once `
    -At (Get-Date).AddMinutes(1) `
    -RepetitionInterval (New-TimeSpan -Minutes 1) `
    -RepetitionDuration (New-TimeSpan -Days 3650)
$watchTriggers = @($watchLogonTrigger, $watchRepeatTrigger)

$watchSettings = New-ScheduledTaskSettingsSet `
    -Hidden `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew `
    -RestartCount 0

# ---------- Tray 任务：登录触发，常驻托盘 ----------

$trayTrigger = $null
$traySettings = $null
if (-not $SkipTray) {
    $trayTrigger = New-ScheduledTaskTrigger -AtLogOn -User $identity

    # 托盘是常驻 GUI 进程：不限制运行时长、忽略重复实例、电池供电也照跑。
    $traySettings = New-ScheduledTaskSettingsSet `
        -Hidden `
        -AllowStartIfOnBatteries `
        -DontStopIfGoingOnBatteries `
        -ExecutionTimeLimit ([TimeSpan]::Zero) `
        -MultipleInstances IgnoreNew
}

# ---------- 幂等注册：先清旧任务，再 Force 注册 ----------

$allTaskNames = @($serverTask, $watchTask)
if (-not $SkipTray) {
    $allTaskNames += $trayTask
}
foreach ($name in $allTaskNames) {
    Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}

Register-ScheduledTask -TaskName $serverTask `
    -Trigger $serverTrigger `
    -Action $serverAction `
    -Settings $serverSettings `
    -Principal $principal `
    -Description ('life-system 服务自启（node server.js --no-open，127.0.0.1:{0}），经 VBS 静默启动' -f $Port) `
    -Force | Out-Null

Register-ScheduledTask -TaskName $watchTask `
    -Trigger $watchTriggers `
    -Action $watchAction `
    -Settings $watchSettings `
    -Principal $principal `
    -Description 'life-system 看门狗：每分钟巡检 /api/health，不通则拉起服务（经 VBS 静默启动）' `
    -Force | Out-Null

if (-not $SkipTray) {
    Register-ScheduledTask -TaskName $trayTask `
        -Trigger $trayTrigger `
        -Action $trayAction `
        -Settings $traySettings `
        -Principal $principal `
        -Description 'life-system 托盘图标：打开应用 / 立即备份 / 重启服务（经 VBS 静默启动）' `
        -Force | Out-Null
}

# ---------- 结果说明 ----------

Write-Host ""
Write-Host "[完成] 已注册计划任务（动作均为 wscript + service-hidden.vbs 静默启动）：" -ForegroundColor Green
Write-Host ("  - {0}（登录自启，常驻服务进程）" -f $serverTask)
Write-Host ("  - {0}（登录后每分钟巡检健康接口）" -f $watchTask)
if (-not $SkipTray) {
    Write-Host ("  - {0}（登录后启动托盘图标）" -f $trayTask)
}
Write-Host ""
Write-Host "立即启动（不自动启动，需要时手动执行）："
Write-Host ("  Start-ScheduledTask -TaskName `"{0}`"" -f $serverTask)
Write-Host ("  Start-ScheduledTask -TaskName `"{0}`"" -f $watchTask)
if (-not $SkipTray) {
    Write-Host ("  Start-ScheduledTask -TaskName `"{0}`"" -f $trayTask)
}
Write-Host ""
Write-Host "查看任务："
Write-Host ("  Get-ScheduledTask -TaskName `"{0}-*`"" -f $TaskPrefix)
Write-Host ""
Write-Host "卸载："
Write-Host "  pwsh -File tools/service-uninstall.ps1"
Write-Host ""
Write-Host ("说明：安装不会自动启动服务，也不会杀掉已在端口 {0} 运行的现有进程。" -f $Port)
