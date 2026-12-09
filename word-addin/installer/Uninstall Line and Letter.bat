@echo off
setlocal
set "LL_REMOVE_SCRIPT=%LOCALAPPDATA%\LineAndLetterOffline\Install-LineAndLetter.ps1"
if not exist "%LL_REMOVE_SCRIPT%" exit /b 0
cd /d "%TEMP%"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%LL_REMOVE_SCRIPT%" -Remove
set "LL_REMOVE_EXIT=%ERRORLEVEL%"
if not "%LL_REMOVE_EXIT%"=="0" pause
exit /b %LL_REMOVE_EXIT%
