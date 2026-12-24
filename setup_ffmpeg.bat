@echo off
title "MP3 Studio : Setup FFmpeg Essentials"
cd /d "%~dp0"

echo =================================================================
echo   MP3 Studio Studio: Unduh & Pasang FFmpeg Essentials
echo =================================================================

if exist "ffmpeg\ffmpeg.exe" (
    echo [OK] FFmpeg sudah terpasang di folder ffmpeg/!
    pause
    exit /b 0
)

echo Mengunduh FFmpeg essentials otomatis...
powershell -Command "& { `$url = 'https://github.com/GyanD/codexffmpeg/releases/download/2024-06-21-git-d45e20c37b/ffmpeg-2024-06-21-git-d45e20c37b-essentials_build.zip'; `$zip = Join-Path `$env:TEMP 'ffmpeg_essentials.zip'; `$dest = Join-Path `$env:TEMP 'ffmpeg_extracted'; Write-Host 'Mengunduh arsip FFmpeg...'; Invoke-WebRequest -Uri `$url -OutFile `$zip; Write-Host 'Mengekstrak...'; Expand-Archive -Path `$zip -DestinationPath `$dest -Force; if (-not (Test-Path 'ffmpeg')) { New-Item -ItemType Directory -Path 'ffmpeg' }; Get-ChildItem -Path `$dest -Recurse -Filter '*.exe' | ForEach-Object { Copy-Item `$_.FullName -Destination 'ffmpeg' -Force }; Remove-Item `$zip -Force; Remove-Item `$dest -Recurse -Force; Write-Host 'FFmpeg berhasil dipasang di folder ffmpeg/!' -ForegroundColor Green }"

echo Selesai!
pause
