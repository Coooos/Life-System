<#
.SYNOPSIS
    life-system 服务前台驻留脚本（被计划任务调用，不直接手动运行）。

.DESCRIPTION
    在项目根目录以前台方式启动 `node server.js --no-open`：
    - 由计划任务 `<prefix>-Server` 通过 `powershell.exe -Hidden` 调起；
    - 用前台方式（`&`）启动 node，而不是 Start-Process，这样任务被停止时
      node 进程会跟着一起结束，不会留下孤儿进程；
    - 进程退出后把 node 的退出码原样传出。

    服务自身的日志由 server.js 落到 `<项目根>\logs\server-YYYY-MM-DD.log`，
    本脚本不重定向 stdout / stderr。

.PARAMETER Root
    项目根目录（life-system 目录），即 server.js 所在目录。

.PARAMETER NodePath
    node.exe 的完整路径。

.PARAMETER Port
    服务端口，默认 8848。仅当环境变量 PORT 未设置时才写入 $env:PORT。

.EXAMPLE
    # 一般由计划任务调用，等价于：
    pwsh -File tools/service-run.ps1 -Root "D:\...\life-system" -NodePath "D:\nodejs\node.exe" -Port 8848

.NOTES
    兼容 Windows PowerShell 5.1 与 PowerShell 7；可回退：删除计划任务即可停止自启。
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Root,

    [Parameter(Mandatory = $true)]
    [string]$NodePath,

    [int]$Port = 8848
)

# 切到项目根，保证 server.js 按相对路径读 db / logs 等目录
Set-Location -LiteralPath $Root

# 仅在外部没有显式指定 PORT 时才补默认端口，避免覆盖已有环境变量
if (-not $env:PORT) {
    $env:PORT = "$Port"
}

# 前台驻留：任务停止时本进程退出，node 随之结束
& $NodePath server.js --no-open

# 把 node 的退出码原样传给计划任务；node 根本没起来时 $LASTEXITCODE 可能为空，按失败 1 处理
if ($null -eq $LASTEXITCODE) { exit 1 }
exit $LASTEXITCODE
