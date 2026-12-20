@echo off
chcp 65001 >nul
rem WorkBuddy terminal may inject ELECTRON_RUN_AS_NODE=1; clear it so Electron runs as a GUI app.
set "ELECTRON_RUN_AS_NODE="
set "APP_DIR=%~dp0"
cd /d "%APP_DIR%"
if not exist "%APP_DIR%node_modules\electron\dist\electron.exe" (
  echo [CueDeck] Electron runtime not found. Please copy the whole CueDeck folder including node_modules.
  pause
  exit /b 1
)
rem Do NOT pass "%~dp0" as the app path: its trailing backslash escapes the closing quote in cmd,
rem producing a bogus path like C:\...\CueDeck" and "Unable to find Electron app".
rem The working directory is already the app root, so "." is enough.
start "" "%APP_DIR%node_modules\electron\dist\electron.exe" .
