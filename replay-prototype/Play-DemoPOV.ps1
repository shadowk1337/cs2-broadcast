param(
  [Parameter(Mandatory=$true)][string]$DemoFile,
  [Parameter(Mandatory=$true)][string]$Player,
  [int]$WaitSeconds = 12
)

if (-not (Test-Path -LiteralPath $DemoFile)) { throw "Demo file not found: $DemoFile" }
$cs2 = (Join-Path $env:CS2_GAME_DIR "bin\win64\cs2.exe")
if (-not (Test-Path -LiteralPath $cs2)) {
  throw "CS2 executable not found. Update the cs2 path in this script."
}
$demo = (Resolve-Path -LiteralPath $DemoFile).Path
$args = @('-insecure','-novid','-console','+playdemo',$demo)
$proc = Start-Process -FilePath $cs2 -ArgumentList $args -PassThru
Write-Host "Demo playback started: $demo"
Write-Host "Offline client uses -insecure. Do not connect it to a VAC server."

Start-Sleep -Seconds $WaitSeconds
$proc.Refresh()
if ($proc.HasExited) { throw "CS2 exited before POV selection" }

Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class WindowFocus {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
'@
[WindowFocus]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null
Start-Sleep -Milliseconds 300
[System.Windows.Forms.SendKeys]::SendWait('`')
Start-Sleep -Milliseconds 200
[System.Windows.Forms.SendKeys]::SendWait("spec_player $Player{ENTER}")
Write-Host "POV command sent for player: $Player"
Write-Host "If the POV did not change, run manually in the CS2 console: spec_player $Player"
