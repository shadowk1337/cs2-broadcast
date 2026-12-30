@echo off
setlocal
cd /d "%~dp0"
:menu
echo.
echo CS2 Broadcast
echo 1. Open offline demo
echo 2. Developer setup and tests
echo 3. Check this PC
echo 4. Prepare CS2 and OBS
echo 5. Exit
choice /c 12345 /n /m "Select [1-5] "
set "mode=%errorlevel%"
if "%mode%"=="5" exit /b
if "%mode%"=="1" (
  start "" "%~dp0START.html"
  goto menu
)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 LTS from https://nodejs.org/ and reopen START.cmd.
  goto menu
)
chcp 65001 >nul
if "%mode%"=="2" (
  call npm.cmd run setup && call npm.cmd test && call npm.cmd run test:board
)
if "%mode%"=="3" node onboarding.cjs
if "%mode%"=="4" node onboarding.cjs --prepare
goto menu
