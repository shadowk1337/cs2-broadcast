@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; if (!(Get-Process cs-hud-server-win -ErrorAction SilentlyContinue)) {Start-Process -FilePath '.\cs-hud-server-win.exe' -WorkingDirectory $PWD.Path -WindowStyle Hidden}; for($n=0;$n -lt 15;$n++){try{if((Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:31982/hud?transparent' -TimeoutSec 1).StatusCode -eq 200){break}}catch{}; Start-Sleep -Milliseconds 400}; if($n -eq 15){throw 'HUD server unavailable'}; if(!(Get-Process cs-hud-overlay -ErrorAction SilentlyContinue | Where-Object MainWindowHandle)){Start-Process -FilePath '.\overlay\cs-hud-overlay-win32-x64\cs-hud-overlay.exe'}; Write-Host 'HUD ready. Ctrl+Alt+H to toggle.'"
if errorlevel 1 pause
