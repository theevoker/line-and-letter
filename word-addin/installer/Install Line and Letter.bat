@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-LineAndLetter.ps1"
set "LL_SETUP_EXIT=%ERRORLEVEL%"
if not "%LL_SETUP_EXIT%"=="0" pause
exit /b %LL_SETUP_EXIT%
