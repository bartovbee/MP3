@echo off
setlocal
title MP3 Studio - Build
cd /d "%~dp0"

echo [1/4] Checking Node.js...
where node >nul 2>nul || (echo Node.js 18+ is required.& pause & exit /b 1)
echo [2/4] Checking Python...
where python >nul 2>nul || (echo Python 3.10+ is required for this source build.& pause & exit /b 1)
echo [3/4] Installing dependencies...
python -m pip install -r requirements.txt || (pause & exit /b 1)
call npm install || (pause & exit /b 1)
echo [4/4] Building Windows installer...
call npm run dist || (pause & exit /b 1)
echo.
echo Build complete. Check the dist folder.
pause
