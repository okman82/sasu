@echo off
rem SASU local servers: build the latest app, then start
rem   - relay server  (Firebase emulator, port 5011)
rem   - app server    (vite preview, port 4174)  <- the installed Chrome app uses this address
rem Double-click this file. Close the two black windows to stop.
chcp 65001 >nul
cd /d "%~dp0"

echo.
echo [SASU] building the latest version...
call npm run build
if errorlevel 1 (
  echo [SASU] build failed. Check the messages above.
  pause
  exit /b 1
)

start "SASU relay 5011" cmd /k npm run emulator
start "SASU app 4174" cmd /k npm run preview -- --port 4174 --strictPort

echo.
echo [SASU] started. Wait about 10 seconds, then open the installed app
echo        or http://localhost:4174
echo.
timeout /t 5 >nul
