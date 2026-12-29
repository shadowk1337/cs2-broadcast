@echo off
setlocal
powershell -NoProfile -File "%~dp0Start-HUD.ps1" %*
if errorlevel 1 pause
