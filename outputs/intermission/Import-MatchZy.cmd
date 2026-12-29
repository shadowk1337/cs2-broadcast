@echo off
setlocal
chcp 65001 >nul
powershell.exe -NoProfile -STA -File "%~dp0Import-MatchZy.ps1" %*
set "IMPORT_EXIT=%errorlevel%"
pause
exit /b %IMPORT_EXIT%
