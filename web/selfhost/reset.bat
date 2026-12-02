@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title M Projects - RESET (delete all data)

rem This file is ASCII only on purpose. All Chinese text lives in messages\*.txt
rem and is shown with "type": cmd.exe parses UTF-8 batch files unreliably.
rem
rem Deletes ALL data (accounts, projects, attachments) after making a backup first.
rem selfhost.env is kept.

docker info >nul 2>&1
if errorlevel 1 (
  type "%~dp0messages\docker-down.txt"
  pause
  exit /b 1
)

type "%~dp0messages\reset-warning.txt"
set /p CONFIRM=Type RESET and press Enter: 
if not "%CONFIRM%"=="RESET" (
  type "%~dp0messages\reset-cancelled.txt"
  pause
  exit /b 1
)

type "%~dp0messages\reset-backup.txt"
call "%~dp0backup.bat" nopause
if errorlevel 1 (
  type "%~dp0messages\reset-backup-failed.txt"
  pause
  exit /b 1
)

docker compose down -v
if errorlevel 1 (
  type "%~dp0messages\reset-failed.txt"
  pause
  exit /b 1
)

type "%~dp0messages\reset-done.txt"
pause
