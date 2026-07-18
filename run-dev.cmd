@echo off
setlocal
cd /d "%~dp0"

title Domino Simulator

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed or not on your PATH.
  echo Install it from https://nodejs.org/ then run this launcher again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Installing dependencies...
  call npm.cmd install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

echo.
echo Starting Domino Simulator...
echo Leave this window open while you play. Press Ctrl+C to stop.
echo.

call npm.cmd run dev
if errorlevel 1 (
  echo.
  echo The dev server exited with an error.
  pause
  exit /b 1
)

endlocal
