<#
.SYNOPSIS
  Applies the nether portal overlay to Keychron's QMK fork and builds the Q6 Max (ANSI + knob) firmware.
.PARAMETER QmkDir
  Where Keychron's QMK fork lives (cloned if missing). Keep it outside OneDrive.
.PARAMETER MsysDir
  QMK MSYS install directory (https://msys.qmk.fm).
.PARAMETER SkipBuild
  Only apply the overlay.
.PARAMETER Profile
  Optional build profile from firmware\profiles (e.g. 'stock' for a brighter glow under opaque keycaps).
  The output gets the profile name as a suffix.
#>
param(
    [string]$QmkDir = (Join-Path $env:LOCALAPPDATA 'nether-keyboard\keychron_qmk'),
    [string]$MsysDir = 'C:\QMK_MSYS',
    [switch]$SkipBuild,
    [string]$Profile = ''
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
Copy-Item "$repo\firmware\*" $target -Force -Exclude 'profiles'
Copy-Item "$repo\core\nether_portal.c", "$repo\core\nether_portal.h" $target -Force
if ($Profile) {
    $profileFile = "$repo\firmware\profiles\$Profile.mk"
    if (-not (Test-Path $profileFile)) { throw "Unknown profile '$Profile' (no $profileFile)." }
    Add-Content "$target\rules.mk" ("`n" + (Get-Content $profileFile -Raw))
}
Write-Host "Overlay applied to $target$(if ($Profile) { " (profile: $Profile)" })"

if ($SkipBuild) { return }

$qmkUnix = (& "$MsysDir\usr\bin\cygpath.exe" -u $QmkDir).Trim()
Invoke-Msys "cd '$qmkUnix' && make git-submodule && make ${keyboard}:${keymapName}"

$bin = Get-ChildItem "$QmkDir\.build" -Filter "*_${keymapName}.bin" | Select-Object -First 1
if (-not $bin) { throw 'Build finished but no .bin was produced.' }
New-Item -ItemType Directory -Force "$repo\dist" | Out-Null
$outName = if ($Profile) { "$($bin.BaseName)_$Profile.bin" } else { $bin.Name }
Copy-Item $bin.FullName "$repo\dist\$outName" -Force
Write-Host "Firmware: $repo\dist\$outName"
