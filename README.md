# MP3 Studio

A Windows desktop app for batch downloading YouTube audio/video and splitting long audio by chapters or detected silence.

## Development

Requirements: Windows 10/11, Node.js 18+, Python 3.10+ and FFmpeg.

```powershell
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
npm install
npm start
```

Place `ffmpeg.exe` and `ffprobe.exe` in `ffmpeg/`, or make both available on PATH.

## Build

```powershell
npm install
npm run dist
```

The installer bundles the FFmpeg folder when binaries are present. Python and yt-dlp must be available on the target PC in this initial build.

## MP3 output verification

A download is only reported as successful when the expected output file exists and is non-empty. FFmpeg errors are surfaced in the application log.
