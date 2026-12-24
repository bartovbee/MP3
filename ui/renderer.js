// =========================================================
// MP3 Studio Studio Desktop App - Client Controller
// =========================================================

document.addEventListener('DOMContentLoaded', async () => {
  // DOM Elements
  const windowFrame = document.getElementById('app-window-frame');
  const btnMin = document.getElementById('btn-win-min');
  const btnMax = document.getElementById('btn-win-max');
  const btnClose = document.getElementById('btn-win-close');
  const liveClock = document.getElementById('live-clock');

  const btnOpenPortal = document.getElementById('btn-open-portal');
  const urlInput = document.getElementById('url-input');
  const urlCounter = document.getElementById('url-counter');
  const btnPasteClip = document.getElementById('btn-paste-clip');
  const btnImportTxt = document.getElementById('btn-import-txt');
  const btnClearUrls = document.getElementById('btn-clear-urls');

  const folderPathDisplay = document.getElementById('folder-path-display');
  const btnPickFolder = document.getElementById('btn-pick-folder');
  const btnOpenFolder = document.getElementById('btn-open-folder');

  const formatPillGroup = document.getElementById('format-pill-group');
  const selectBitrate = document.getElementById('select-bitrate');
  const bitrateSection = document.getElementById('bitrate-control-section');
  const selectWorkers = document.getElementById('select-workers');
  const checkSplit = document.getElementById('check-split');

  const selectCookieBrowser = document.getElementById('select-cookie-browser');
  const selectDelayMode = document.getElementById('select-delay-mode');
  const btnClearCache = document.getElementById('btn-clear-cache');

  const btnStartDownload = document.getElementById('btn-start-download');
  const btnCancelDownload = document.getElementById('btn-cancel-download');

  const progressStatus = document.getElementById('progress-status');
  const progressMetrics = document.getElementById('progress-metrics');
  const progressBarFill = document.getElementById('progress-bar-fill');

  const terminalScreen = document.getElementById('terminal-screen');
  const btnClearTerminal = document.getElementById('btn-clear-terminal');
  const btnExportTerminal = document.getElementById('btn-export-terminal');
  const footerUser = document.getElementById('footer-user');

  let currentDownloadFolder = '';
  let selectedFormat = 'mp3';
  let isDownloading = false;

  // 1. Live Clock
  function updateClock() {
    const now = new Date();
    liveClock.textContent = now.toLocaleTimeString();
  }
  setInterval(updateClock, 1000);
  updateClock();

  // 2. Window Controls
  btnMin.addEventListener('click', () => window.dotuAPI?.minimize());
  btnMax.addEventListener('click', () => window.dotuAPI?.maximize());
  btnClose.addEventListener('click', () => window.dotuAPI?.close());

  window.dotuAPI?.onWindowStateChange((state) => {
    if (state.isMaximized) {
      windowFrame.classList.add('maximized');
    } else {
      windowFrame.classList.remove('maximized');
    }
  });

  // 3. Load Initial State
  if (window.dotuAPI) {
    const state = await window.dotuAPI.getInitialState();
    currentDownloadFolder = state.settings.download_folder || state.defaultDownloadFolder;
    folderPathDisplay.textContent = currentDownloadFolder;
    footerUser.textContent = state.currentUser || 'Guest';

    if (state.settings.browser_cookie && state.settings.browser_cookie !== 'auto') {
      selectCookieBrowser.value = state.settings.browser_cookie;
    } else {
      selectCookieBrowser.value = 'none';
    }
    if (state.settings.delay_mode) {
      selectDelayMode.value = state.settings.delay_mode;
    }
    if (state.settings.format) {
      setFormat(state.settings.format);
    }
    if (state.settings.bitrate) {
      selectBitrate.value = state.settings.bitrate;
    }
  }

  // 4. URL Input & Counter
  function getUrls() {
    return urlInput.value
      .split('\n')
      .map(l => l.trim())
      .filter(l => l && !l.startsWith('#') && (l.includes('http') || l.includes('youtu')));
  }

  function updateUrlCounter() {
    const urls = getUrls();
    urlCounter.textContent = `${urls.length} Link Siap`;
    updateCtaText();
  }

  urlInput.addEventListener('input', updateUrlCounter);

  btnPasteClip.addEventListener('click', async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        appendLog('Clipboard kosong.', 'warn');
        return;
      }
      const existing = urlInput.value.trim();
      urlInput.value = existing ? existing + '\n' + clipText.trim() : clipText.trim();
      updateUrlCounter();
      appendLog('Link berhasil ditempel dari clipboard sat-set_!', 'success');
    } catch (err) {
      appendLog(`Gagal membaca clipboard: ${err.message}`, 'warn');
    }
  });

  btnImportTxt.addEventListener('click', async () => {
    const res = await window.dotuAPI?.pickTxtFile();
    if (res && res.success) {
      const existing = urlInput.value.trim();
      const newUrls = res.urls.join('\n');
      urlInput.value = existing ? existing + '\n' + newUrls : newUrls;
      updateUrlCounter();
      appendLog(`Memuat ${res.count} link dari file ${res.filename} sat-set_!`, 'success');
    } else if (res && res.error) {
      appendLog(`Gagal impor file: ${res.error}`, 'error');
    }
  });

  btnClearUrls.addEventListener('click', () => {
    urlInput.value = '';
    updateUrlCounter();
    appendLog('Antrean link dibersihkan.', 'info');
  });

  // 5. Folder Picker & Opener
  btnPickFolder.addEventListener('click', async () => {
    const chosen = await window.dotuAPI?.pickFolder(currentDownloadFolder);
    if (chosen) {
      currentDownloadFolder = chosen;
      folderPathDisplay.textContent = chosen;
      appendLog(`Lokasi unduhan diubah ke: ${chosen}`, 'info');
    }
  });

  btnOpenFolder.addEventListener('click', () => {
    window.dotuAPI?.openFolder(currentDownloadFolder);
  });

  // 6. Format Selection
  function setFormat(fmt) {
    selectedFormat = fmt;
    document.querySelectorAll('.format-pill-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.format === fmt);
    });

    if (fmt === 'mp4') {
      bitrateSection.style.opacity = '0.4';
      selectBitrate.disabled = true;
    } else {
      bitrateSection.style.opacity = '1';
      selectBitrate.disabled = false;
    }

    window.dotuAPI?.saveSettings({ format: fmt });
    updateCtaText();
  }

  formatPillGroup.addEventListener('click', (e) => {
    const target = e.target.closest('.format-pill-btn');
    if (target) {
      setFormat(target.dataset.format);
    }
  });

  selectBitrate.addEventListener('change', () => {
    window.dotuAPI?.saveSettings({ bitrate: selectBitrate.value });
    updateCtaText();
  });

  selectCookieBrowser.addEventListener('change', () => {
    window.dotuAPI?.saveSettings({ browser_cookie: selectCookieBrowser.value });
    appendLog(`Pengaturan Cookie browser disetel ke: ${selectCookieBrowser.value}`, 'info');
  });

  selectDelayMode.addEventListener('change', () => {
    window.dotuAPI?.saveSettings({ delay_mode: selectDelayMode.value });
    appendLog(`Jeda acak anti-limit diubah ke: ${selectDelayMode.value}`, 'info');
  });

  btnClearCache.addEventListener('click', async () => {
    appendLog('Membersihkan cache yt-dlp internal...', 'info');
    const ok = await window.dotuAPI?.clearCache();
    if (ok) {
      appendLog('Cache token yt-dlp berhasil dikosongkan tuntas_!', 'success');
    } else {
      appendLog('Gagal membersihkan cache token.', 'warn');
    }
  });

  btnOpenPortal.addEventListener('click', () => {
    window.dotuAPI?.openExternalUrl('https://rtrw.cloud');
  });

  btnExportTerminal.addEventListener('click', async () => {
    const logText = `MP3 Studio Diagnostic Log\r\nTanggal: ${new Date().toLocaleString()}\r\nVersi: 1.0.0\r\n${'='.repeat(56)}\r\n${terminalScreen.innerText}\r\n`;
    const result = await window.dotuAPI?.saveLog(logText);
    if (result?.success) appendLog(`Log berhasil disimpan: ${result.filePath}`, 'success');
    else if (result?.error) appendLog(`Gagal menyimpan log: ${result.error}`, 'error');
  });

  btnClearTerminal.addEventListener('click', () => {
    terminalScreen.innerHTML = '';
  });

  function updateCtaText() {
    const urls = getUrls();
    const count = urls.length;
    const fmt = selectedFormat.toUpperCase();
    const br = selectBitrate.value;
    if (fmt === 'MP4') {
      btnStartDownload.innerHTML = `<span>⚡ SEDOT ${count > 0 ? count + ' ' : ''}VIDEO MP4 — Sat-Set_</span>`;
    } else {
      btnStartDownload.innerHTML = `<span>⚡ SEDOT ${count > 0 ? count + ' ' : ''}AUDIO (${fmt} ${br}kbps) — Sat-Set_</span>`;
    }
  }

  // 7. Terminal Console Logger
  function appendLog(msg, level = 'info', timestamp = '') {
    const line = document.createElement('div');
    line.className = `terminal-line level-${level}`;
    const time = timestamp || new Date().toLocaleTimeString();
    line.textContent = `[${time}] ${msg}`;
    terminalScreen.appendChild(line);
    terminalScreen.scrollTop = terminalScreen.scrollHeight;
  }

  // 8. Start Download
  btnStartDownload.addEventListener('click', async () => {
    const urls = getUrls();
    if (urls.length === 0) {
      appendLog('Silakan masukkan setidaknya satu link YouTube valid!', 'warn');
      urlInput.focus();
      return;
    }

    isDownloading = true;
    btnStartDownload.disabled = true;
    btnCancelDownload.disabled = false;
    progressBarFill.style.width = '0%';
    progressStatus.textContent = 'Memulai proses unduhan...';
    progressMetrics.textContent = `0% • 0/${urls.length} selesai`;

    const config = {
      urls,
      download_folder: currentDownloadFolder,
      format: selectedFormat,
      bitrate: selectBitrate.value,
      workers: parseInt(selectWorkers.value, 10) || 3,
      split: checkSplit.checked,
      cookie_browser: selectCookieBrowser.value,
      delay_mode: selectDelayMode.value
    };

    appendLog(`Memulai antrean unduhan ${urls.length} link...`, 'info');
    const res = await window.dotuAPI?.startDownload(config);
    if (res && res.error) {
      appendLog(`Gagal: ${res.error}`, 'error');
      finishDownloadState(false);
    }
  });

  // 9. Cancel Download
  btnCancelDownload.addEventListener('click', async () => {
    appendLog('Mengirim perintah pembatalan unduhan...', 'warn');
    btnCancelDownload.disabled = true;
    await window.dotuAPI?.cancelDownload();
  });

  function finishDownloadState(isSuccess = true) {
    isDownloading = false;
    btnStartDownload.disabled = false;
    btnCancelDownload.disabled = true;
    if (isSuccess) {
      progressBarFill.style.width = '100%';
      progressStatus.textContent = 'Beres sat-set_!';
    } else {
      progressStatus.textContent = 'Dihentikan/Gagal.';
    }
  }

  // 10. Engine Event Stream
  window.dotuAPI?.onEngineEvent((data) => {
    if (data.event === 'log') {
      appendLog(data.message, data.level || 'info', data.timestamp);
    } else if (data.event === 'progress') {
      const overall = Math.min(1.0, Math.max(0.0, data.overall || 0.0));
      const overallPct = Math.round(overall * 100);
      progressBarFill.style.width = `${overallPct}%`;

      let detail = `${overallPct}%`;
      if (data.speed) detail += ` • Speed: ${data.speed}`;
      if (data.eta) detail += ` • ETA: ${data.eta}`;
      progressMetrics.textContent = detail;
      progressStatus.textContent = `Sedang menyedot item ${data.index}/${data.total}...`;
    } else if (data.event === 'item_done') {
      appendLog(`SUKSES: ${data.title} (${data.size_mb ? data.size_mb.toFixed(1) + ' MB' : ''})`, 'success');
    } else if (data.event === 'item_failed') {
      appendLog(`GAGAL: ${data.url} -- ${data.error}`, 'error');
    } else if (data.event === 'finished') {
      finishDownloadState(data.failed === 0);
      progressMetrics.textContent = `${data.success + data.failed}/${data.total} diproses • ${data.success} sukses • ${data.failed} gagal`;
      const summary = data.failed === 0
        ? `Semua unduhan berhasil! ${data.success}/${data.total}. Folder: ${data.folder}`
        : `Proses selesai dengan kegagalan: ${data.success} sukses, ${data.failed} gagal dari ${data.total}. Periksa pesan error. Folder: ${data.folder}`;
      appendLog(summary, data.failed === 0 ? 'success' : 'warn');
      progressStatus.textContent = data.failed === 0 ? 'Semua file berhasil dibuat.' : 'Selesai, tetapi ada file yang gagal.';
    } else if (data.event === 'engine_stopped') {
      if (isDownloading) {
        finishDownloadState(false);
      }
    }
  });
});
