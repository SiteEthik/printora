
@echo off
setlocal
cd /d "%~dp0"

title Printora Connect 3.5

echo =====================================
echo       PRINTORA CONNECT 3.5.4
echo =====================================
echo.

if not exist "config.json" (
    echo ERROR: config.json not found!
    echo Copy your private config.json into this folder.
    goto stop
)

if exist "node.exe" goto ready
where node >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js is not installed.
    echo Install Node.js LTS from https://nodejs.org
    goto stop
)

:ready
if not exist "index.js" (
    echo ERROR: index.js is missing!
    goto stop
)

if not exist "node_modules\@hyzyla\pdfium\dist\pdfium.wasm" (
    echo Installing printing libraries...
    call npm.cmd ci --ignore-scripts --no-fund --no-audit
    if errorlevel 1 goto stop
)

echo Starting Printora Connect...
echo Keep this window open.
echo.

if exist "node.exe" (
    "%~dp0node.exe" index.js
) else (
    node index.js
)

echo.
echo Printora has stopped.
:stop
pause
