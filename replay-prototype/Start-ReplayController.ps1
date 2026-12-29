param(
  [Parameter(Mandatory=$true)][string]$DemoFile,
  [Parameter(Mandatory=$true)][string]$Player,
  [int]$StartTick = -1,
  [int]$DurationSeconds = 10,
  [string]$OutputFolder = (Join-Path $HOME "Videos\HLAE_Replays"),
  [string]$HlaePath = $env:HLAE_PATH,
  [string]$Cs2Path = (Join-Path $env:CS2_GAME_DIR "bin\win64\cs2.exe")
)

if (-not (Test-Path -LiteralPath $DemoFile)) { throw "Demo file not found: $DemoFile" }
if (-not (Test-Path -LiteralPath $HlaePath)) { throw "HLAE not found: $HlaePath" }
if (-not (Test-Path -LiteralPath $Cs2Path)) { throw "CS2 not found: $Cs2Path" }
$root = Split-Path -Parent $HlaePath
$hook = Join-Path $root 'x64\AfxHookSource2.dll'
if (-not (Test-Path -LiteralPath $hook)) { throw "AfxHookSource2.dll not found: $hook" }
New-Item -ItemType Directory -Force -Path $OutputFolder | Out-Null

$gameDir = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $Cs2Path))
$log = Join-Path $gameDir 'csgo\console.log'
if (Test-Path -LiteralPath $log) { Remove-Item -LiteralPath $log -Force }
$demo = (Resolve-Path -LiteralPath $DemoFile).Path
$cmdLine = "-steam -insecure -condebug -novid -console +playdemo `"$demo`""
$argLine = '-customLoader -noGui -autoStart' +
  ' -hookDllPath "' + $hook + '"' +
  ' -programPath "' + $Cs2Path + '"' +
  ' -cmdLine "' + $cmdLine + '"'

Write-Host 'Starting HLAE replay controller...'
$hlae = Start-Process -FilePath $HlaePath -ArgumentList $argLine -WorkingDirectory $root -PassThru

function Get-ConsoleLogText {
  if (Test-Path -LiteralPath $log) { return (Get-Content -LiteralPath $log -Raw -ErrorAction SilentlyContinue) }
  return ''
}

Add-Type -AssemblyName System.Windows.Forms
if (-not ('ReplayWindowInputV2' -as [type])) {
  Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class ReplayWindowInputV2 {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
'@
}

function Write-Cs2Config([string]$Name, [string[]]$Lines) {
  $cfgDir = Join-Path $gameDir 'csgo\cfg'
  New-Item -ItemType Directory -Force -Path $cfgDir | Out-Null
  $path = Join-Path $cfgDir $Name
  Set-Content -LiteralPath $path -Value $Lines -Encoding ASCII
  return $path
}

function Send-Cs2Command([string]$Command) {
  $hlae.Refresh()
  $cs = Get-Process cs2 -ErrorAction SilentlyContinue | Sort-Object StartTime -Descending | Select-Object -First 1
  if (-not $cs) { throw 'CS2 process is not running' }
  [ReplayWindowInputV2]::SetForegroundWindow($cs.MainWindowHandle) | Out-Null
  Start-Sleep -Milliseconds 500
  # VK_OEM_3 is the physical backtick/tilde key used by the CS2 console.
  [ReplayWindowInputV2]::keybd_event(0xC0, 0, 0, [UIntPtr]::Zero)
  [ReplayWindowInputV2]::keybd_event(0xC0, 0, 2, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 250
  Set-Clipboard -Value $Command
  [System.Windows.Forms.SendKeys]::SendWait('^v{ENTER}')
}

$deadline = (Get-Date).AddSeconds(90)
do {
  Start-Sleep -Milliseconds 250
  $text = Get-ConsoleLogText
  # CS2 writes this only after the demo has finished its initial load/skip.
  if ($text -match '\[Demo\] Demo Skipping finished') { break }
  if ((Get-Date) -gt $deadline) { throw 'Timed out waiting for demo to finish loading' }
} while ($true)

$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$out = (Join-Path $OutputFolder ("replay_{0}_{1}.mp4" -f $Player,$stamp)).Replace('\','/')
$startLines = @(
  'spec_autodirector 0',
  "spec_player $Player",
  'spec_mode 4'
)
if ($StartTick -ge 0) { $startLines += "demo_goto $StartTick" }
$startLines += @(
  'mirv_streams record screen enabled 1',
  'mirv_streams record screen settings afxFfmpegYuv420p',
  'mirv_streams record fps 60',
  "mirv_streams record name `"$out`"",
  'mirv_streams record start'
)
Write-Cs2Config 'replay_controller_start.cfg' $startLines | Out-Null
Send-Cs2Command 'exec replay_controller_start.cfg'
Write-Host "Recording POV for $DurationSeconds seconds..."
Start-Sleep -Seconds $DurationSeconds
Write-Cs2Config 'replay_controller_stop.cfg' @('mirv_streams record end') | Out-Null
Send-Cs2Command 'exec replay_controller_stop.cfg'
Write-Host "Recording command completed: $out"
