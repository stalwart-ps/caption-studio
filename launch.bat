@echo off
title Caption Studio
cd /d "%~dp0"

if exist "venv\Scripts\activate.bat" (
    call "venv\Scripts\activate.bat"
)

echo Starting Caption Studio...
npm run tauri dev

if errorlevel 1 (
    echo.
    echo Caption Studio exited with an error.
    pause
)
