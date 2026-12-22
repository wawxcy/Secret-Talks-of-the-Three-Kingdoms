$ErrorActionPreference = 'Stop'
$taskServerPath = Join-Path $PSScriptRoot 'server.cjs'
$taskPidPath = Join-Path $PSScriptRoot 'server.pid'
if (!(Test-Path -LiteralPath $taskPidPath)) { Write-Output '没有找到本项目的服务记录。'; exit 0 }
$taskProcessId = 0
if (![int]::TryParse((Get-Content -LiteralPath $taskPidPath -Raw).Trim(), [ref]$taskProcessId)) { throw '服务记录格式有误。' }
$taskProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $taskProcessId"
if (!$taskProcess) { Write-Output '服务已经停止。'; exit 0 }
if ($taskProcess.Name -ne 'node.exe' -or !$taskProcess.CommandLine -or $taskProcess.CommandLine.IndexOf($taskServerPath, [StringComparison]::OrdinalIgnoreCase) -lt 0) { throw '进程与本项目不匹配，已取消停止操作。' }
Stop-Process -Id $taskProcessId
Write-Output '三国密议服务已停止。房间存档已保留，双击 start.cmd 可以恢复。'
