<#
.SYNOPSIS
    在桌面（或指定路径）重建「生活系统」快捷方式：双击经 VBS 静默启动 open-app.ps1，不闪黑窗。

.DESCRIPTION
    快捷方式目标是系统自带的 wscript.exe，参数为
    `service-hidden.vbs -> powershell.exe -WindowStyle Hidden -File open-app.ps1 ...`，
    由 VBS 在创建进程时就以隐藏窗口启动 PowerShell，双击不会出现 conhost 黑窗。

    快捷方式图标使用 <Root>\assets\life-system.ico，工作目录设为项目根。
    脚本可重复执行（幂等覆盖）；仓库本身不存放 .lnk 文件。

    加 -Remove 只删除快捷方式（不存在时也算成功，退出码 0）。

.PARAMETER Root
    项目根目录，默认为本脚本所在目录的上一级。

.PARAMETER ShortcutPath
    快捷方式完整路径，默认为当前用户桌面的「生活系统.lnk」。

.PARAMETER Port
    服务端口，默认 8848。

.PARAMETER TaskPrefix
    计划任务前缀，默认 LifeSystem；透传给 open-app.ps1。

.PARAMETER NodePath
    可选，显式指定 node.exe 并透传给 open-app.ps1；不传则由 open-app.ps1 自动解析。

.PARAMETER Remove
    删除指定快捷方式，而不是创建 / 覆盖。

.EXAMPLE
    pwsh -File tools/install-app-shortcut.ps1
    pwsh -File tools/install-app-shortcut.ps1 -ShortcutPath "$env:TEMP\生活系统测试.lnk" -Port 8877
    pwsh -File tools/install-app-shortcut.ps1 -Remove

.NOTES
    兼容 Windows PowerShell 5.1 与 PowerShell 7。
#>
[CmdletBinding()]
param(
    [string]$Root,

    [string]$ShortcutPath,

    [int]$Port = 8848,

    [string]$TaskPrefix = 'LifeSystem',

    [string]$NodePath,

    [switch]$Remove
)

$ErrorActionPreference = 'Stop'

if (-not $Root) {
    $Root = Split-Path -Parent $PSScriptRoot
}
$Root = (Resolve-Path -LiteralPath $Root).Path

# ---------- 删除模式 ----------

if ($Remove) {
    if ($ShortcutPath -and (Test-Path -LiteralPath $ShortcutPath)) {
        Remove-Item -LiteralPath $ShortcutPath -Force
        Write-Host "已删除快捷方式：$ShortcutPath"
    }
    else {
        $target = if ($ShortcutPath) { $ShortcutPath } else { '(默认桌面快捷方式)' }
        Write-Host "快捷方式不存在，无需删除：$target"
    }
    exit 0
}

# ---------- 默认桌面路径（兼容 OneDrive / 自定义桌面重定向） ----------

if (-not $ShortcutPath) {
    $desktop = [Environment]::GetFolderPath('Desktop')
    if (-not $desktop) {
        $desktop = Join-Path $env:USERPROFILE 'Desktop'
    }
    $ShortcutPath = Join-Path $desktop '生活系统.lnk'
}

# ---------- 前置文件校验 ----------

$vbsPath = Join-Path $Root 'tools\service-hidden.vbs'
$openAppPath = Join-Path $Root 'tools\open-app.ps1'
$iconPath = Join-Path $Root 'assets\life-system.ico'

foreach ($f in @(
    @{ Path = $vbsPath; Label = 'tools\service-hidden.vbs' },
    @{ Path = $openAppPath; Label = 'tools\open-app.ps1' },
    @{ Path = $iconPath; Label = 'assets\life-system.ico' }
)) {
    if (-not (Test-Path -LiteralPath $f.Path)) {
        Write-Error ("缺少文件：{0}（{1}）" -f $f.Label, $f.Path)
        exit 1
    }
}

$wscriptPath = Join-Path $env:WINDIR 'System32\wscript.exe'
if (-not (Test-Path -LiteralPath $wscriptPath)) {
    $wscriptPath = 'wscript.exe'
}

# ---------- 组装快捷方式参数 ----------

function Quote-Argument {
    param([string]$Value)
    return '"' + $Value + '"'
}

# 最终 Arguments（Task Scheduler / 快捷方式都按 CreateProcess 命令行解析）：
# //B //Nologo "<vbs>" "powershell.exe" -NoProfile ... -File "<open-app.ps1>"
#   -Root "<root>" -Port <port> -TaskPrefix "<prefix>" [-NodePath "<node>"]
$argParts = @(
    '//B',
    '//Nologo',
    (Quote-Argument $vbsPath),
    '"powershell.exe"',
    '"-NoProfile"',
    '"-NonInteractive"',
    '"-ExecutionPolicy"',
    '"Bypass"',
    '"-WindowStyle"',
    '"Hidden"',
    '"-File"',
    (Quote-Argument $openAppPath),
    '"-Root"',
    (Quote-Argument $Root),
    '"-Port"',
    ("{0}" -f $Port),
    '"-TaskPrefix"',
    (Quote-Argument $TaskPrefix)
)
if ($NodePath) {
    $argParts += '"-NodePath"'
    $argParts += (Quote-Argument $NodePath)
}
$arguments = $argParts -join ' '

# ---------- 父目录不存在则创建 ----------

$shortcutParent = Split-Path -Parent $ShortcutPath
if ($shortcutParent -and -not (Test-Path -LiteralPath $shortcutParent)) {
    New-Item -ItemType Directory -Path $shortcutParent -Force | Out-Null
}

# ---------- 创建 / 覆盖快捷方式 ----------

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($ShortcutPath)
$shortcut.TargetPath = $wscriptPath
$shortcut.Arguments = $arguments
$shortcut.WorkingDirectory = $Root
$shortcut.IconLocation = ("{0},0" -f $iconPath)
$shortcut.Description = '生活系统：静默启动本地服务并以应用窗口打开'
$shortcut.WindowStyle = 7
$shortcut.Save()

# 释放 COM 对象，避免文件句柄残留
[System.Runtime.InteropServices.Marshal]::ReleaseComObject($shortcut) | Out-Null
[System.Runtime.InteropServices.Marshal]::ReleaseComObject($shell) | Out-Null
[GC]::Collect()
[GC]::WaitForPendingFinalizers()

Write-Host "[完成] 已重建快捷方式：$ShortcutPath" -ForegroundColor Green
Write-Host ("  目标：{0}" -f $wscriptPath)
Write-Host ("  参数：{0}" -f $arguments)
Write-Host ("  图标：{0}" -f $iconPath)
Write-Host ("  工作目录：{0}" -f $Root)
