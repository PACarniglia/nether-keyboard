<#
.SYNOPSIS
  Applies the nether portal overlay to Keychron's QMK fork and builds the Q6 Max (ANSI + knob) firmware.
.PARAMETER QmkDir
  Where Keychron's QMK fork lives (cloned if missing). Keep it outside OneDrive.
.PARAMETER MsysDir
  QMK MSYS install directory (https://msys.qmk.fm).
.PARAMETER SkipBuild
  Only apply the overlay.
#>
param(
    [string]$QmkDir = (Join-Path $env:LOCALAPPDATA 'nether-keyboard\keychron_qmk'),
    [string]$MsysDir = 'C:\QMK_MSYS',
    [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$pinnedCommit = '57e682caa0a821e6de1b589e6f983f266151ab02'
$keyboard = 'keychron/q6_max/ansi_encoder'
$keymapName = 'nether'

if (-not (Test-Path "$MsysDir\usr\bin\bash.exe")) { throw "QMK MSYS not found at $MsysDir (install from https://msys.qmk.fm or pass -MsysDir)." }

function Invoke-Msys([string]$command) {
    $env:MSYSTEM = 'MINGW64'
    $env:CHERE_INVOKING = '1'
    & "$MsysDir\usr\bin\bash.exe" -lc $command
    if ($LASTEXITCODE -ne 0) { throw "MSYS command failed ($LASTEXITCODE): $command" }
}

if (-not (Test-Path "$QmkDir\.git")) {
    New-Item -ItemType Directory -Force (Split-Path $QmkDir -Parent) | Out-Null
    git clone --depth 1 https://github.com/Keychron/qmk_firmware.git $QmkDir
    if ($LASTEXITCODE -ne 0) { throw 'clone failed' }
}
Push-Location $QmkDir
try {
    if ((git rev-parse HEAD) -ne $pinnedCommit) {
        git fetch --depth 1 origin $pinnedCommit
        git checkout --detach $pinnedCommit
        if ($LASTEXITCODE -ne 0) { throw "could not check out $pinnedCommit" }
    }
} finally { Pop-Location }

$board = "$QmkDir\keyboards\$($keyboard -replace '/', '\')"
$target = "$board\keymaps\$keymapName"
if (Test-Path $target) { Remove-Item $target -Recurse -Force }
Copy-Item "$board\keymaps\keychron" $target -Recurse
Copy-Item "$repo\firmware\*" $target -Force
Copy-Item "$repo\core\nether_portal.c", "$repo\core\nether_portal.h" $target -Force
Write-Host "Overlay applied to $target"

if ($SkipBuild) { return }

$qmkUnix = (& "$MsysDir\usr\bin\cygpath.exe" -u $QmkDir).Trim()
Invoke-Msys "cd '$qmkUnix' && make git-submodule && make ${keyboard}:${keymapName}"

$bin = Get-ChildItem "$QmkDir\.build" -Filter "*_${keymapName}.bin" | Select-Object -First 1
if (-not $bin) { throw 'Build finished but no .bin was produced.' }
New-Item -ItemType Directory -Force "$repo\dist" | Out-Null
Copy-Item $bin.FullName "$repo\dist\" -Force
Write-Host "Firmware: $repo\dist\$($bin.Name)"
