$ErrorActionPreference = "Stop"
if (-not (Test-Path "$PSScriptRoot\config.json")) { throw "Create config.json first." }
Push-Location $PSScriptRoot
npm.cmd ci --omit=dev
if ($LASTEXITCODE -ne 0) { throw "Install failed" }
npm.cmd run check
if ($LASTEXITCODE -ne 0) { throw "Printer check failed" }
$node = (Get-Command node).Source
$script = "$PSScriptRoot\index.js"
Write-Host "Bridge check passed. For automatic startup, create a Windows Task Scheduler task that runs:"
Write-Host "`"$node`" `"$script`""
Pop-Location
