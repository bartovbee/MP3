# MP3 Studio

**MP3 Studio** is a Windows desktop application for downloading audio from YouTube links and converting it to MP3 with FFmpeg. It also supports batch URLs and optional audio splitting.

## Download

The Windows installer is published as a **GitHub Actions artifact** after a successful build. Open the repository's **Actions** tab, select the latest successful **Build MP3 Studio for Windows** run, then download **MP3-Studio-Windows** under Artifacts.

## Build locally (Windows 10/11)

Requirements: Node.js 20+, Python 3.12+, and FFmpeg.

```powershell
python -m pip install -r requirements.txt pyinstaller
pyinstaller --noconfirm --clean --onefile --console --name mp3-engine --distpath engine/dist --workpath build/pyinstaller --specpath build/pyinstaller --collect-all yt_dlp --collect-all certifi engine/dotu_engine.py
```

Place `ffmpeg.exe` and `ffprobe.exe` in `ffmpeg/`, then run:

```powershell
npm install
npm run dist
```

The installer bundles the standalone Python engine and FFmpeg, so end users do not need Python or Node.js installed.

## MP3 output checks

The engine only reports an item as successful when a non-empty output file with the selected extension is found. A failed FFmpeg conversion is reported as a failed download instead of a false success.
