@echo off
chcp 65001 >nul
cd /d "%~dp0"
title MuYu Blog - Local Admin
call npm run admin:open
if errorlevel 1 (
  echo.
  echo Failed to start the local admin.
  echo Make sure Node.js is installed and port 4400 is free.
  pause
)
