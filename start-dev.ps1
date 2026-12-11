<#
.SYNOPSIS
    后台启动前后端服务（Windows），不弹浏览器。

.DESCRIPTION
    和 launch.ps1 是同一套逻辑，区别只是不打开浏览器。

    服务由 scripts/dev_supervisor.py 托管：守护进程跑在 pythonw（无控制台）里，
    所以关掉这个窗口、关掉终端，服务都不会停；服务自己崩了还会被自动拉起。

.EXAMPLE
    .\start-dev.ps1
    .\start-dev.ps1 -BackendOnly
    .\start-dev.ps1 -Force
#>
param(
    [switch]$BackendOnly,
    [switch]$FrontendOnly,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

# 用哈希表 splat：数组 splat 传进去的 '-ForceRestart' 之类的字符串不一定
# 能被参数绑定器当成参数名，会被当成位置参数吞掉。
$launchParams = @{ NoBrowser = $true }
if ($Force) { $launchParams.ForceRestart = $true }
if ($BackendOnly) { $launchParams.BackendOnly = $true }
if ($FrontendOnly) { $launchParams.FrontendOnly = $true }

& (Join-Path $root 'launch.ps1') @launchParams
exit $LASTEXITCODE
