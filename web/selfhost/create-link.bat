@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title M Projects - create login link

rem This file is ASCII only on purpose. All Chinese text lives in messages\*.txt
rem and is shown with "type": cmd.exe parses UTF-8 batch files unreliably.

docker info >nul 2>&1
if errorlevel 1 (
  type "%~dp0messages\docker-down.txt"
  pause
  exit /b 1
)

type "%~dp0messages\link-intro.txt"
set /p EMAIL=Email: 
if "%EMAIL%"=="" (
  type "%~dp0messages\link-no-email.txt"
  pause
  exit /b 1
)

set "LINKFILE=%TEMP%\m-projects-link.txt"
docker compose exec -T --user node app node scripts/create-link.mjs "%EMAIL%" > "%LINKFILE%"
if errorlevel 1 (
  type "%~dp0messages\link-failed.txt"
  del "%LINKFILE%" >nul 2>&1
  pause
  exit /b 1
)

type "%LINKFILE%" | clip
type "%~dp0messages\link-done-1.txt"
type "%LINKFILE%"
type "%~dp0messages\link-done-2.txt"
del "%LINKFILE%" >nul 2>&1
pause
