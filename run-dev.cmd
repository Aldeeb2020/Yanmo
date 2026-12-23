@echo off
setlocal
cd /d "%~dp0"
set "TEMP=%CD%\Temp\Development"
set "TMP=%TEMP%"
cd Application\Development
node scripts\launch.mjs %*
if errorlevel 1 pause
