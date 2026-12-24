"""
⚡ DoTu_ Engine Worker - YouTube Audio & Video Batch Slicer by rtrw_
Streaming JSON event protocol to Electron UI
"""

import os
import sys
import json
import re
import time
import random
import subprocess
import threading
import concurrent.futures
import yt_dlp

# Force UTF-8 stdout
if sys.stdout.encoding != 'utf-8':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass


def send_event(event_type, **kwargs):
    payload = {"event": event_type}
    payload.update(kwargs)
    try:
        sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
        sys.stdout.flush()
    except Exception:
        pass


LOG_FILE = os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "MP3Studio", "dotu_latest.log")
try:
    os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)
except Exception:
    pass

def write_persistent_log(line):
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except Exception:
        pass


def log(msg, level="info"):
    timestamp = time.strftime("%H:%M:%S")
    send_event("log", message=msg, level=level, timestamp=timestamp)
    write_persistent_log(f"[{timestamp}] [{level.upper()}] {msg}")


def find_best_browser_cookies(preferred="auto"):
    """
    Smart Auto-Discovery:
    Mendeteksi secara cerdas browser dan profile yang memiliki cookies YouTube
    dan tidak sedang terkunci oleh sistem operasi Windows.
    Mengembalikan tuple: (browser_name, profile_name, info_msg) atau None.
    """
    pref = (preferred or "auto").strip().lower()
    if pref == "none":
        return None

    local_app_data = os.environ.get("LOCALAPPDATA", "")
    app_data = os.environ.get("APPDATA", "")

    browser_configs = [
        ("chrome", os.path.join(local_app_data, "Google", "Chrome", "User Data")),
        ("edge", os.path.join(local_app_data, "Microsoft", "Edge", "User Data")),
        ("brave", os.path.join(local_app_data, "BraveSoftware", "Brave-Browser", "User Data")),
        ("opera", os.path.join(app_data, "Opera Software", "Opera Stable")),
    ]

    if pref != "auto":
        browser_configs = [b for b in browser_configs if b[0] == pref]
        if not browser_configs:
            return (pref, None, f"Mencoba browser {preferred}")

    for b_name, base_dir in browser_configs:
        if not os.path.isdir(base_dir):
            continue

        if b_name == "opera":
            candidate_profiles = [""]
        else:
            candidate_profiles = ["Default"] + [f"Profile {i}" for i in range(1, 25)]

        for prof in candidate_profiles:
            cookie_file = os.path.join(base_dir, prof, "Network", "Cookies") if prof else os.path.join(base_dir, "Network", "Cookies")
            if not os.path.isfile(cookie_file):
                continue

            # Cek apakah file tidak terkunci (accessible)
            try:
                with open(cookie_file, "rb") as f_test:
                    f_test.read(512)
            except Exception:
                continue

            # Cek apakah ada cookie domain YouTube
            has_yt = False
            try:
                import sqlite3
                import tempfile
                import shutil
                temp_ck = os.path.join(tempfile.gettempdir(), f"dotu_ck_probe_{os.getpid()}_{prof.replace(' ', '_')}.db")
                shutil.copyfile(cookie_file, temp_ck)
                conn = sqlite3.connect(temp_ck)
                cur = conn.cursor()
                cur.execute("SELECT count(*) FROM cookies WHERE host_key LIKE '%youtube%'")
                cnt = cur.fetchone()[0]
                conn.close()
                if os.path.exists(temp_ck):
                    os.remove(temp_ck)
                has_yt = (cnt > 0)
            except Exception:
                has_yt = True

            if has_yt:
                prof_arg = prof if prof else None
                desc = f"{b_name.capitalize()}" + (f" ({prof})" if prof else "")
                return (b_name, prof_arg, f"Cookie terdeteksi otomatis dari: {desc} dengan sesi aktif ✅")

    return None


def get_ffmpeg_bin():
    base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    local_ffmpeg = os.path.join(base, "ffmpeg", "ffmpeg.exe")
    if os.path.isfile(local_ffmpeg):
        return local_ffmpeg
    return "ffmpeg"


def get_ffprobe_bin():
    base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    local_ffprobe = os.path.join(base, "ffmpeg", "ffprobe.exe")
    if os.path.isfile(local_ffprobe):
        return local_ffprobe
    return "ffprobe"


def get_deno_bin():
    # In packaged builds, the engine lives in resources/engine and Deno in resources/deno.
    candidates = [
        os.path.join(os.path.dirname(os.path.abspath(sys.executable)), "..", "deno", "deno.exe"),
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "deno", "deno.exe"),
    ]
    for candidate in candidates:
        candidate = os.path.abspath(candidate)
        if os.path.isfile(candidate):
            return candidate
    import shutil
    return shutil.which("deno")


def get_node_bin():
    paths = [
        r"C:\Program Files\nodejs\node.exe",
        r"C:\Program Files (x86)\nodejs\node.exe",
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "node", "node.exe"),
    ]
    for p in paths:
        if os.path.isfile(p):
            return p
    import shutil
    return shutil.which("node")


def sanitize_filename(name):
    name = re.sub(r'[<>:"/\\|?*]', "", name)
    name = name.strip(". ")
    return name[:200] if name else "audio"


def find_downloaded_file(folder, title, ext="mp3", created_after=None):
    safe = sanitize_filename(title).casefold()
    wanted = f".{ext}".casefold()
    candidates = []
    try:
        names = os.listdir(folder)
    except OSError:
        return None
    for name in names:
        if not name.casefold().endswith(wanted):
            continue
        full = os.path.join(folder, name)
        try:
            if not os.path.isfile(full) or os.path.getsize(full) <= 0:
                continue
            if created_after is not None and os.path.getmtime(full) < created_after:
                continue
            candidates.append(full)
        except OSError:
            continue
    if not candidates:
        return None
    exact = os.path.join(folder, f"{safe}.{ext}")
    for full in candidates:
        if os.path.basename(full).casefold() == os.path.basename(exact).casefold():
            return full
    for full in candidates:
        if safe and safe[:24] in os.path.basename(full).casefold():
            return full
    # If yt-dlp produced exactly one matching output in this job, use it.
    return candidates[0] if len(candidates) == 1 else None


def get_audio_duration(filepath):
    try:
        ffprobe_bin = get_ffprobe_bin()
        cmd = [
            ffprobe_bin, "-v", "quiet", "-print_format", "json",
            "-show_format", filepath,
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30, creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        if result.returncode == 0:
            info = json.loads(result.stdout)
            return float(info.get("format", {}).get("duration", 0))
    except Exception:
        pass
    return 0


def detect_silence(filepath, silence_thresh=-38, min_silence=1.0):
    try:
        ffmpeg_bin = get_ffmpeg_bin()
        cmd = [
            ffmpeg_bin, "-i", filepath,
            "-af", f"silencedetect=noise={silence_thresh}dB:d={min_silence}",
            "-f", "null", "-",
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=300, creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        starts = []
        ends = []
        for line in result.stderr.splitlines():
            if "silence_start" in line:
                m = re.search(r"silence_start:\s*([\d.]+)", line)
                if m:
                    starts.append(float(m.group(1)))
            if "silence_end" in line:
                m = re.search(r"silence_end:\s*([\d.]+)", line)
                if m:
                    ends.append(float(m.group(1)))

        boundaries = []
        for s in starts:
            matching_ends = [e for e in ends if e > s and e < s + 10]
            if matching_ends:
                mid = (s + matching_ends[0]) / 2.0
                boundaries.append(mid)
            else:
                boundaries.append(s)

        return boundaries
    except Exception:
        return []


def split_audio_file(filepath, chapters, output_dir, title_prefix, codec="mp3", bitrate="320k"):
    ffmpeg_bin = get_ffmpeg_bin()
    total_duration = get_audio_duration(filepath)
    results = []
    ext = "mp3" if codec in ("libmp3lame", "mp3") else codec

    for i, ch in enumerate(chapters):
        start = ch["start"]
        end = ch["end"]
        track_title = ch.get("title", f"Track {i+1:02d}")
        safe_name = sanitize_filename(f"{title_prefix} - {track_title}")
        out_path = os.path.join(output_dir, f"{safe_name}.{ext}")

        if i == len(chapters) - 1 and total_duration > 0:
            end = total_duration

        duration = end - start
        if duration < 0.5:
            continue

        cmd = [
            ffmpeg_bin, "-y",
            "-ss", f"{start:.3f}",
            "-i", filepath,
            "-t", f"{duration:.3f}",
            "-codec:a", "libmp3lame" if ext == "mp3" else "copy",
            "-b:a", bitrate,
            "-ar", "44100",
            "-ac", "2",
            "-threads", "0",
            "-map_metadata", "-1",
            "-avoid_negative_ts", "make_zero",
            out_path,
        ]
        try:
            subprocess.run(cmd, capture_output=True, timeout=180, creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
            if os.path.isfile(out_path):
                actual_dur = get_audio_duration(out_path)
                size_mb = os.path.getsize(out_path) / (1024 * 1024)
                results.append((track_title, out_path, size_mb, actual_dur))
        except Exception:
            pass

    return results


def clear_ytdlp_cache():
    try:
        with yt_dlp.YoutubeDL({"quiet": True}) as ydl:
            ydl.cache.remove()
        return True
    except Exception:
        return False


class BatchDownloader:
    def __init__(self, config):
        self.urls = config.get("urls", [])
        self.download_folder = config.get("download_folder", os.path.join(os.path.expanduser("~"), "Downloads"))
        self.format_choice = config.get("format", "mp3").lower()
        self.bitrate = str(config.get("bitrate", "320"))
        self.workers = int(config.get("workers", 3))
        self.split_enabled = bool(config.get("split", False))
        self.cookie_choice = config.get("cookie_browser", "none").strip().lower()
        self.cookie_browser = None
        self.cookie_profile = None
        self.delay_mode = config.get("delay_mode", "2 - 4s (Aman)")
        self.completed_count = 0
        self.failed_count = 0
        self.total_count = len(self.urls)
        self.cancel_flag = False
        self.lock = threading.Lock()

        os.makedirs(self.download_folder, exist_ok=True)

        # Smart Auto-Discovery of Cookies
        best_cookie = find_best_browser_cookies(self.cookie_choice)
        if best_cookie:
            self.cookie_browser, self.cookie_profile, info_msg = best_cookie
            log(info_msg, "success")
        else:
            if self.cookie_choice not in ["none", ""]:
                log("Sesi cookie browser tidak ditemukan/terkunci. Menggunakan mode Klien Android Aman sat-set_ ✅", "info")
            self.cookie_browser = "none"

    def get_delay_seconds(self):
        if "Super Aman" in self.delay_mode:
            return random.uniform(4.0, 7.5)
        elif "Aman" in self.delay_mode:
            return random.uniform(2.0, 4.2)
        elif "Cepat" in self.delay_mode:
            return random.uniform(1.0, 2.0)
        return 0.0

    def build_ydl_opts(self, idx, total):
        ffmpeg_bin = get_ffmpeg_bin()
        ffmpeg_dir = os.path.dirname(ffmpeg_bin) if os.path.dirname(ffmpeg_bin) else None

        deno_bin = get_deno_bin()
        node_bin = get_node_bin()
        opts = {
            "no_playlist": True,
            "noplaylist": True,
            "no_overwrites": True,
            "quiet": False,
            "no_warnings": False,
            "noprogress": True,
            "extractor_retries": 5,
            "retries": 10,
            "fragment_retries": 10,
            "file_access_retries": 5,
            "socket_timeout": 30,
        }

        if deno_bin:
            opts["js_runtimes"] = {"deno": {"path": deno_bin}}
            opts["remote_components"] = ["ejs:github"]
        elif node_bin:
            opts["js_runtimes"] = {"node": {"path": node_bin}}
            opts["remote_components"] = ["ejs:github"]

        if self.cookie_browser and self.cookie_browser != "none":
            try:
                opts["cookiesfrombrowser"] = (self.cookie_browser, self.cookie_profile, None, None)
            except Exception:
                pass

        if self.format_choice == "mp4":
            opts.update({
                "format": "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best",
                "merge_output_format": "mp4",
                "outtmpl": os.path.join(self.download_folder, "%(title)s.%(ext)s"),
            })
        else:
            opts.update({
                "format": "bestaudio/best",
                "postprocessors": [
                    {
                        "key": "FFmpegExtractAudio",
                        "preferredcodec": self.format_choice,
                        "preferredquality": self.bitrate,
                        "when": "post_process",
                    }
                ],
                "postprocessor_args": [
                    "-b:a", f"{self.bitrate}k",
                    "-ar", "44100",
                    "-ac", "2",
                    "-threads", "0",
                    "-map_metadata", "-1"
                ],
                "outtmpl": os.path.join(self.download_folder, "%(title)s.%(ext)s"),
                "prefer_free_formats": False,
                "keepvideo": False,
            })

        if ffmpeg_dir and os.path.isfile(ffmpeg_bin):
            opts["ffmpeg_location"] = ffmpeg_dir
        return opts

    def progress_hook(self, d, idx, total):
        if self.cancel_flag:
            raise Exception("Dibatalkan oleh pengguna")

        if d.get("status") == "downloading":
            pct = d.get("_percent_str", "").strip()
            spd = d.get("_speed_str", "").strip()
            eta = d.get("_eta_str", "").strip()

            num_pct = 0.0
            try:
                num_pct = float(re.sub(r"[^\d.]", "", pct))
            except Exception:
                pass

            overall = ((self.completed_count + (num_pct / 100.0)) / max(1, total))
            send_event("progress", index=idx, total=total, percent=num_pct, speed=spd, eta=eta, overall=overall)

    def download_one(self, idx, total, url):
        if self.cancel_flag:
            return None

        max_attempts = 3
        backoff_delays = [5.0, 12.0, 25.0]

        for attempt in range(1, max_attempts + 1):
            if self.cancel_flag:
                return None

            try:
                ydl_opts = self.build_ydl_opts(idx, total)
                ydl_opts["progress_hooks"] = [lambda d: self.progress_hook(d, idx, total)]

                started_at = time.time() - 1.0
                with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                    info = ydl.extract_info(url, download=False)
                    title = info.get("title", f"audio_{idx}")
                    ext = info.get("ext", "?")
                    abr = info.get("abr", "?")

                    log(f"[{idx}/{total}] Menyedot: {title} ({ext} ~{abr}kbps)", "info")
                    ydl.download([url])

                safe_title = sanitize_filename(title)
                output_path = find_downloaded_file(self.download_folder, title, self.format_choice, created_after=started_at)
                if not output_path or not os.path.isfile(output_path) or os.path.getsize(output_path) <= 0:
                    raise RuntimeError(
                        f"Konversi {self.format_choice.upper()} tidak menghasilkan file. "
                        "Periksa FFmpeg/FFprobe dan pesan post-processing di log."
                    )

                size_mb = os.path.getsize(output_path) / (1024 * 1024)
                log(f"[{idx}/{total}] [OK] File terverifikasi: {os.path.basename(output_path)} ({size_mb:.1f} MB)", "success")
                with self.lock:
                    self.completed_count += 1
                    overall = self.completed_count / max(1, total)
                    send_event("progress", index=idx, total=total, percent=100.0, speed="", eta="", overall=overall)

                send_event("item_done", index=idx, total=total, title=title, size_mb=size_mb, file=output_path)

                # Split handler if audio
                if self.split_enabled and output_path and os.path.isfile(output_path) and self.format_choice != "mp4":
                    self.handle_split(idx, total, output_path, safe_title, info)

                return True

            except Exception as e:
                err_str = str(e)
                # Auto-Fallback jika file cookie terkunci oleh browser atau format signature terkendala
                # Windows DPAPI may prevent yt-dlp from decrypting browser cookies.
                # Retry once without browser cookies; do not keep retrying a broken profile.
                low_err = err_str.lower()
                if any(k in low_err for k in ["dpapi", "failed to decrypt", "cookie", "database", "sharing violation"]):
                    if self.cookie_browser and self.cookie_browser != "none":
                        log(f"[{idx}/{total}] Gagal membaca cookie browser (termasuk DPAPI). Mencoba ulang tanpa cookie browser...", "warn")
                        self.cookie_browser = "none"
                        self.cookie_profile = None
                        time.sleep(0.5)
                        continue

                is_rate_limit = any(keyword in low_err for keyword in ["429", "403", "too many", "sign in", "bot", "confirm"])

                if is_rate_limit and attempt < max_attempts:
                    cooldown = backoff_delays[attempt - 1]
                    log(f"[{idx}/{total}] Radar anti-bot YouTube terdeteksi. Cooling down {cooldown:.0f}s sebelum coba lagi ({attempt}/{max_attempts})...", "warn")
                    time.sleep(cooldown)
                elif attempt < max_attempts:
                    log(f"[{idx}/{total}] Terjadi kendala: {err_str[:120]}... Coba lagi dalam 3s ({attempt}/{max_attempts})", "warn")
                    time.sleep(3)
                else:
                    with self.lock:
                        self.failed_count += 1
                    log(f"[{idx}/{total}] GAGAL setelah {max_attempts}x: {url} -- {err_str[:180]}", "error")
                    send_event("item_failed", index=idx, total=total, url=url, error=err_str[:180])
                    return False

        return False

    def handle_split(self, idx, total, filepath, title_prefix, info):
        log(f"[{idx}/{total}] Memeriksa metadata chapter kompilasi...", "info")
        chapters = info.get("chapters", [])
        ch_list = []
        if chapters:
            for ch in chapters:
                ch_list.append({
                    "start": ch.get("start_time", 0),
                    "end": ch.get("end_time", 0),
                    "title": ch.get("title", ""),
                })
            log(f"[{idx}/{total}] Ditemukan {len(ch_list)} YouTube chapters", "success")
        else:
            log(f"[{idx}/{total}] Mendeteksi jeda keheningan audio via FFmpeg...", "info")
            ch_list = self.detect_chapters_from_silence(filepath)

        if len(ch_list) < 2:
            log(f"[{idx}/{total}] Hanya 1 track terdeteksi, pemotongan dilewati.", "info")
            return

        log(f"[{idx}/{total}] Memotong audio menjadi {len(ch_list)} lagu terpisah...", "info")
        split_dir = os.path.join(self.download_folder, sanitize_filename(title_prefix))
        os.makedirs(split_dir, exist_ok=True)

        results = split_audio_file(filepath, ch_list, split_dir, title_prefix, codec=self.format_choice, bitrate=f"{self.bitrate}k")
        if results:
            log(f"[{idx}/{total}] Auto-Split tuntas: {len(results)} lagu tersimpan di folder {os.path.basename(split_dir)}", "success")
            try:
                os.remove(filepath)
                log(f"[{idx}/{total}] File kompilasi induk dibersihkan otomatis_", "info")
            except Exception:
                pass

    def detect_chapters_from_silence(self, filepath):
        duration = get_audio_duration(filepath)
        if duration <= 0:
            return []
        silences = detect_silence(filepath, silence_thresh=-38, min_silence=1.0)
        if len(silences) < 2:
            silences = detect_silence(filepath, silence_thresh=-32, min_silence=0.8)
        if len(silences) < 2:
            return []

        boundaries = [0.0] + [s for s in silences if 2.0 < s < duration - 2.0] + [duration]
        chapters = []
        for i in range(len(boundaries) - 1):
            s = boundaries[i]
            e = boundaries[i + 1]
            if e - s > 3:
                chapters.append({"start": s, "end": e, "title": f"Track {i+1:02d}"})
        return chapters

    def run(self):
        log(f"Memulai unduhan: {self.total_count} link [{self.format_choice.upper()} {self.bitrate}kbps]", "info")
        log(f"Konfigurasi Anti-Blokir: Cookie [{self.cookie_browser}] | Jeda [{self.delay_mode}]", "info")

        clear_ytdlp_cache()
        log("Cache token yt-dlp internal dibersihkan secara otomatis.", "info")

        if self.workers > 1 and self.total_count > 1:
            active_workers = min(self.workers, self.total_count)
            log(f"Mode Paralel Aktif: {active_workers} unduhan simultan sat-set_", "info")
            with concurrent.futures.ThreadPoolExecutor(max_workers=active_workers) as executor:
                futures = {}
                for idx, url in enumerate(self.urls, 1):
                    if self.cancel_flag:
                        break
                    future = executor.submit(self.download_one, idx, self.total_count, url)
                    futures[future] = idx

                    delay = self.get_delay_seconds()
                    if delay > 0 and idx < self.total_count:
                        time.sleep(delay * 0.4)

                concurrent.futures.wait(futures)
        else:
            for idx, url in enumerate(self.urls, 1):
                if self.cancel_flag:
                    log("Unduhan dihentikan oleh pengguna.", "warn")
                    break
                self.download_one(idx, self.total_count, url)

                delay = self.get_delay_seconds()
                if delay > 0 and idx < self.total_count and not self.cancel_flag:
                    log(f"Jeda anti-limit {delay:.1f}s sebelum link berikutnya...", "info")
                    time.sleep(delay)

        send_event("finished", success=self.completed_count, failed=self.failed_count, total=self.total_count, folder=self.download_folder)
        log(f"Selesai tuntas_! {self.completed_count}/{self.total_count} sukses, {self.failed_count} gagal.", "success" if self.failed_count == 0 else "warn")


def main():
    if "--clear-cache" in sys.argv:
        sys.exit(0 if clear_ytdlp_cache() else 1)
    if len(sys.argv) < 2:
        # Read from stdin
        try:
            raw = sys.stdin.read()
            config = json.loads(raw)
        except Exception as e:
            send_event("error", error=f"Invalid JSON input: {e}")
            sys.exit(1)
    else:
        # Read from config file path
        config_path = sys.argv[1]
        try:
            with open(config_path, "r", encoding="utf-8") as f:
                config = json.load(f)
        except Exception as e:
            send_event("error", error=f"Failed to read config file: {e}")
            sys.exit(1)

    runner = BatchDownloader(config)
    runner.run()


if __name__ == "__main__":
    main()
