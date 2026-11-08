@echo off
rem SASU launcher: double-click this (or the desktop shortcut).
rem  - starts the relay server (5011) and the app server (4174) if they are not running
rem  - waits until they answer, then opens the installed app (or the browser)
rem  - the two minimized windows are the servers: close them to stop
rem Option: --no-open  start the servers only
cd /d "%~dp0"

curl -s -o NUL --max-time 2 http://127.0.0.1:5011/
if errorlevel 1 (
  echo [SASU] starting relay server 5011...
  start "SASU relay 5011" /min cmd /c npm run emulator
)

curl -s -o NUL --max-time 2 http://localhost:4174/
if errorlevel 1 (
  echo [SASU] building the latest version...
  call npm run build
  if errorlevel 1 (
    echo [SASU] build failed. Check the messages above.
    pause
    exit /b 1
  )
  echo [SASU] starting app server 4174...
  start "SASU app 4174" /min cmd /c npm run preview
)

echo [SASU] waiting for the servers...
set /a tries=0
:wait
set /a tries+=1
if %tries% gtr 90 goto failed
ping -n 2 127.0.0.1 >NUL
curl -s -o NUL --max-time 2 http://localhost:4174/
if errorlevel 1 goto wait
rem 401 = the relay answered (no key sent). 5xx = still starting.
for /f %%c in ('curl -s -o NUL -w "%%{http_code}" --max-time 3 -X POST -H "content-type: application/json" -d "{}" http://localhost:4174/api/chat') do set code=%%c
if not "%code%"=="401" goto wait

echo [SASU] ready: http://localhost:4174
if /i "%~1"=="--no-open" exit /b 0
set opened=
for %%f in ("%USERPROFILE%\Desktop\*SASU*.lnk") do (
  if not defined opened if /i not "%%~nf"=="SASU start" (
    start "" "%%~ff"
    set opened=1
  )
)
if not defined opened start "" http://localhost:4174
exit /b 0

:failed
echo [SASU] the servers did not answer in time. Check the two minimized windows.
pause
exit /b 1
