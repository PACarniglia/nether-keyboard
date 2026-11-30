<#
.SYNOPSIS
  Flashes a firmware file onto the Keychron Q6 Max. Run it, then put the keyboard in flashing mode.
.PARAMETER Profile
  'stock' flashes the brighter build for the stock keycaps. Leave empty for the build tuned for the Nether keycaps.
.PARAMETER File
  Flash a specific .bin file instead.
.PARAMETER MsysDir
  QMK MSYS install directory (it provides dfu-util).
.PARAMETER TimeoutSeconds
  How long to wait for the keyboard to enter flashing mode.
#>
param(
    [string]$Profile = '',
    [string]$File = '',
    [string]$MsysDir = 'C:\QMK_MSYS',
    [int]$TimeoutSeconds = 300
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent

if (-not $File) {
    $name = if ($Profile) { "keychron_q6_max_ansi_encoder_nether_$Profile.bin" } else { 'keychron_q6_max_ansi_encoder_nether.bin' }
    $File = Join-Path $repo "dist\$name"
}
if (-not (Test-Path $File)) { throw "Firmware not found: $File. Build it first with scripts\build.ps1." }
if (-not (Test-Path "$MsysDir\usr\bin\bash.exe")) { throw "QMK MSYS not found at $MsysDir (pass -MsysDir)." }

function Test-Bootloader { [bool](Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object InstanceId -match 'VID_0483&PID_DF11') }

Write-Host "Firmware: $File"
Write-Host ''
Write-Host 'Put the keyboard in flashing mode now:'
Write-Host '  1. Unplug the USB cable.'
Write-Host '  2. Slide the mode switch to "Cable".'
Write-Host '  3. Hold down the Esc key and plug the USB cable back in. Keep holding Esc for a couple of seconds.'
Write-Host ''
Write-Host "Waiting up to $TimeoutSeconds seconds for the keyboard..."

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
while ((Get-Date) -lt $deadline -and -not (Test-Bootloader)) { Start-Sleep -Milliseconds 500 }
if (-not (Test-Bootloader)) { throw 'The keyboard never showed up in flashing mode. Try again, holding Esc before plugging in.' }

Start-Sleep 2
Write-Host 'Keyboard found, flashing. Do not unplug it.'
$unixFile = (& "$MsysDir\usr\bin\cygpath.exe" -u $File).Trim()
$env:MSYSTEM = 'MINGW64'
$env:CHERE_INVOKING = '1'
$output = & "$MsysDir\usr\bin\bash.exe" -lc "dfu-util -a 0 -d 0483:df11 -s 0x08000000:leave -D '$unixFile' > /tmp/flash.log 2>&1; rc=`$?; tail -n 4 /tmp/flash.log; exit `$rc" 2>&1
$exitCode = $LASTEXITCODE
$output | Where-Object { $_ -match 'Download done|File downloaded|Submitting|rror|No DFU|annot|nable|ailed' } | ForEach-Object { Write-Host $_ }
if ($exitCode -ne 0) { throw "Flashing failed (dfu-util exit code $exitCode). Unplug the keyboard and try again." }

Write-Host ''
Write-Host 'Done. The keyboard restarts by itself. You can leave it plugged in.'
