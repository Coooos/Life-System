<#
.SYNOPSIS
    打开 life-system 应用窗口：健康检查 -> 必要时拉起服务 -> 用 Edge/Chrome 的 --app 模式打开。

.DESCRIPTION
    由桌面快捷方式（经 wscript + service-hidden.vbs 静默包装）或托盘菜单调用，自身不弹任何窗口：
      1. 短超时探测 http://127.0.0.1:<Port>/api/health，响应含 life-system-server 才算通；
      2. 不通时优先 Start-ScheduledTask <TaskPrefix>-Server；任务不存在则隐藏启动
         `node server.js --no-open`（node 路径自动解析，跳过 sandbox_runtime 临时 node）；
      3. 最多轮询约 15 秒（0.4 秒一次）等服务就绪，不无限阻塞；
      4. 优先用本机 Edge / Chrome 的应用窗口模式打开（独立窗口、无地址栏），
         都没有则回退系统默认浏览器；
      5. 全程写 logs/app-launcher.log，任何错误只写日志并静默退出，不弹错误框。

    加 -DryRun 只做只读探测并打印将使用的浏览器与参数，不启动服务、不打开窗口。

.PARAMETER Root
    项目根目录，默认为本脚本所在目录的上一级。

.PARAMETER Port
    服务端口，默认 8848。

.PARAMETER TaskPrefix
    计划任务前缀，默认 LifeSystem；服务未运行时优先启动 `<TaskPrefix>-Server`。

.PARAMETER NodePath
    node.exe 完整路径；不传则自动解析。

.PARAMETER DryRun
    只打印诊断信息与将要执行的浏览器命令行，不产生任何副作用。

.EXAMPLE
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\open-app.ps1
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\open-app.ps1 -Port 8877 -DryRun

.NOTES
    兼容 Windows PowerShell 5.1 与 PowerShell 7。
#>
[CmdletBinding()]
param(
    [string]$Root,

    [int]$Port = 8848,

    [string]$TaskPrefix = 'LifeSystem',

    [string]$NodePath,

    [switch]$DryRun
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
    # Root 都无效时连日志目录都没法建，只能静默退出（本脚本由隐藏窗口启动，不能弹窗）。
    exit 1
}

$logDir = Join-Path $Root 'logs'
try {
    if (-not (Test-Path -LiteralPath $logDir)) {
        New-Item -ItemType Directory -Path $logDir -Force | Out-Null
    }
}
catch { }
$logFile = Join-Path $logDir 'app-launcher.log'

function Write-AppLog {
    param([string]$Message, [string]$Level = 'INFO')
    try {
        if ((Test-Path -LiteralPath $logFile) -and (Get-Item -LiteralPath $logFile).Length -gt 1MB) {
            $oldFile = Join-Path $logDir 'app-launcher.log.old'
            if (Test-Path -LiteralPath $oldFile) {
                Remove-Item -LiteralPath $oldFile -Force -ErrorAction SilentlyContinue
            }
            Rename-Item -LiteralPath $logFile -NewName 'app-launcher.log.old' -ErrorAction SilentlyContinue
        }
        $line = '[{0}] [{1}] {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Level, $Message
        Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
    }
    catch { }
}

# ---------- 健康检查（不走系统代理，避免 127.0.0.1 被代理拦） ----------

function Test-ServerHealth {
    param([int]$ProbePort)

    $url = "http://127.0.0.1:{0}/api/health" -f $ProbePort
    $req = $null
    $resp = $null
    try {
        $req = [System.Net.HttpWebRequest]::Create($url)
        $req.Method = 'GET'
        $req.Proxy = $null
        $req.Timeout = 2000
        $req.ReadWriteTimeout = 2000
        $resp = $req.GetResponse()
        $reader = New-Object System.IO.StreamReader($resp.GetResponseStream())
        try {
            $body = $reader.ReadToEnd()
        }
        finally {
            $reader.Close()
        }
        return ($body -match 'life-system-server')
    }
    catch {
        return $false
    }
    finally {
        if ($resp) { $resp.Close() }
    }
}

function Wait-ServerHealth {
    param(
        [int]$ProbePort,
        [int]$TimeoutSeconds = 15,
        [double]$IntervalSeconds = 0.4
    )

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-ServerHealth -ProbePort $ProbePort) {
            return $true
        }
        Start-Sleep -Seconds $IntervalSeconds
    }
    return (Test-ServerHealth -ProbePort $ProbePort)
}

# ---------- node 解析（跳过 AI 沙箱临时 node） ----------

function Resolve-NodePath {
    param([string]$Explicit)

    if ($Explicit -and (Test-Path -LiteralPath $Explicit)) {
        return $Explicit
    }

    $candidates = @(Get-Command node -CommandType Application -ErrorAction SilentlyContinue)
    $stable = $candidates | Where-Object { $_.Source -notmatch 'sandbox_runtime' } | Select-Object -First 1
    if ($stable) {
        return $stable.Source
    }
    if ($candidates.Count -gt 0) {
        return $candidates[0].Source
    }

    $fallbacks = @(
        (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
        'D:\nodejs\node.exe'
    )
    foreach ($fb in $fallbacks) {
        if ($fb -and (Test-Path -LiteralPath $fb)) {
            return $fb
        }
    }
    return $null
}

# ---------- 浏览器解析：优先 Edge，再 Chrome，最后默认浏览器 ----------

function Resolve-Browser {
    # 允许用环境变量显式指定浏览器，方便排查 / 换浏览器。
    if ($env:LIFE_BROWSER_PATH -and (Test-Path -LiteralPath $env:LIFE_BROWSER_PATH)) {
        return @{ Path = $env:LIFE_BROWSER_PATH; Kind = 'custom' }
    }

    $candidates = @(
        @{ Path = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'; Kind = 'edge' },
        @{ Path = Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'; Kind = 'edge' },
        @{ Path = Join-Path $env:LocalAppData 'Microsoft\Edge\Application\msedge.exe'; Kind = 'edge' },
        @{ Path = Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'; Kind = 'chrome' },
        @{ Path = Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'; Kind = 'chrome' },
        @{ Path = Join-Path $env:LocalAppData 'Google\Chrome\Application\chrome.exe'; Kind = 'chrome' }
    )

    foreach ($b in $candidates) {
        if ($b.Path -and (Test-Path -LiteralPath $b.Path)) {
            return $b
        }
    }
    return $null
}

# ---------- 拉起服务：优先计划任务，否则隐藏直启 node ----------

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
            return @{ Source = "scheduled-task:$taskName"; Detail = '已通过计划任务启动' }
        }
        catch {
            Write-AppLog ("计划任务 {0} 启动失败，回退直接拉起 node：{1}" -f $taskName, $_.Exception.Message) 'WARN'
        }
    }

    if (-not $Node -or -not (Test-Path -LiteralPath $Node)) {
        return @{ Source = 'none'; Detail = '找不到 node.exe，且计划任务不可用' }
    }

    # 注意：必须用 -FilePath + 数组形式的 -ArgumentList。
    # Windows PowerShell 5.1 下把参数拼成单个字符串传给 Start-Process node 会莫名卡约 30 秒。
    $env:PORT = "$ProbePort"
    $proc = Start-Process -FilePath $Node `
        -ArgumentList @('server.js', '--no-open') `
        -WorkingDirectory $ProjectRoot `
        -WindowStyle Hidden `
        -PassThru

    return @{ Source = 'direct-node'; Detail = ("已隐藏启动 node，PID {0}" -f $proc.Id) }
}

# ---------- 打开应用窗口 ----------

function Open-AppWindow {
    param(
        [int]$ProbePort,
        $Browser
    )

    $url = "http://127.0.0.1:{0}/" -f $ProbePort

    if ($Browser) {
        $appArg = "--app=$url"
        Start-Process -FilePath $Browser.Path -ArgumentList @($appArg)
        return @{
            Mode    = 'app-window'
            Command = ('"{0}" {1}' -f $Browser.Path, $appArg)
        }
    }

    # 没有 Edge/Chrome：交给系统默认浏览器（Start-Process 直接打开 URL）。
    Start-Process -FilePath $url
    return @{
        Mode    = 'default-browser'
        Command = $url
    }
}

# ---------- 主流程 ----------

$mutex = $null
$mutexOwned = $false

try {
    $nodePathResolved = Resolve-NodePath -Explicit $NodePath
    $browser = Resolve-Browser
    $serverTaskName = "{0}-Server" -f $TaskPrefix
    $serverTask = Get-ScheduledTask -TaskName $serverTaskName -ErrorAction SilentlyContinue

    if ($DryRun) {
        # 只读诊断：不启动服务、不开窗口。
        $healthy = Test-ServerHealth -ProbePort $Port
        Write-Output ("[DryRun] Root={0}" -f $Root)
        Write-Output ("[DryRun] Port={0} Health={1}" -f $Port, $(if ($healthy) { 'ok' } else { 'down' }))
        Write-Output ("[DryRun] Node={0}" -f $(if ($nodePathResolved) { $nodePathResolved } else { '(未找到)' }))
        Write-Output ("[DryRun] ServerTask={0} ({1})" -f $serverTaskName, $(if ($serverTask) { 'exists' } else { 'missing' }))
        if ($browser) {
            $url = "http://127.0.0.1:{0}/" -f $Port
            Write-Output ("[DryRun] Browser={0} ({1})" -f $browser.Kind, $browser.Path)
            Write-Output ("[DryRun] WouldRun: `"{0}`" --app={1}" -f $browser.Path, $url)
        }
        else {
            Write-Output ("[DryRun] Browser=none，将回退默认浏览器打开 http://127.0.0.1:{0}/" -f $Port)
        }
        exit 0
    }

    # 单实例：重复双击快捷方式时，后一个直接退出，避免叠一串窗口。
    # 锁名带端口，不同端口的实例互不干扰。
    $mutex = New-Object System.Threading.Mutex($false, ('Local\LifeSystemOpenAppMutex-{0}' -f $Port))
    $mutexOwned = $mutex.WaitOne(0)
    if (-not $mutexOwned) {
        Write-AppLog '已有一次打开动作在执行，本次退出。'
        exit 0
    }

    $healthy = Test-ServerHealth -ProbePort $Port
    if (-not $healthy) {
        Write-AppLog ("健康检查不通（端口 {0}），尝试拉起服务。" -f $Port)
        $startResult = Start-LifeServer -Node $nodePathResolved -ProbePort $Port -Prefix $TaskPrefix -ProjectRoot $Root
        Write-AppLog ("拉起方式：{0}；{1}" -f $startResult.Source, $startResult.Detail)

        $healthy = Wait-ServerHealth -ProbePort $Port -TimeoutSeconds 15
        if (-not $healthy) {
            Write-AppLog '等待 15 秒后服务仍未就绪，本次不打开浏览器。' 'ERROR'
            exit 1
        }
        Write-AppLog '服务已就绪。'
    }

    $openResult = Open-AppWindow -ProbePort $Port -Browser $browser
    Write-AppLog ("已打开应用（{0}）：{1}" -f $openResult.Mode, $openResult.Command)
    exit 0
}
catch {
    Write-AppLog ("打开应用失败：{0}" -f $_.Exception.Message) 'ERROR'
    exit 1
}
finally {
    if ($mutexOwned -and $mutex) {
        try { $mutex.ReleaseMutex() } catch { }
    }
    if ($mutex) { $mutex.Dispose() }
}
