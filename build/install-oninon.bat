@echo off
setlocal
rem Installs Oninon from the oninon-<version>-win-x64.rar that sits next to this file.
set "TARGET=%LOCALAPPDATA%\Programs\Oninon"
set "RAR="
for %%F in ("%~dp0oninon-*-win-x64.rar") do set "RAR=%%~fF"
if not defined RAR (
  echo No oninon-*-win-x64.rar file found next to this script.
  echo Keep the .bat and the .rar in the same folder.
  pause
  exit /b 1
)
echo Installing Oninon to %TARGET% ...
if not exist "%TARGET%" mkdir "%TARGET%"
tar -xf "%RAR%" -C "%TARGET%"
if errorlevel 1 (
  echo Could not unpack the archive. Keep the .bat and .rar in the same folder.
  pause
  exit /b 1
)
start "" "%TARGET%\oninon.exe"
echo Done. Oninon is starting.
exit /b 0
