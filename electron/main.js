const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

let mainWindow = null;
let currentEngineProcess = null;

const APP_DATA_BASE = process.env.LOCALAPPDATA || app.getPath('appData');
const APP_DATA_DIR = path.join(APP_DATA_BASE, 'BartovBee_MP3Studio');
if (!fs.existsSync(APP_DATA_DIR)) {
  fs.mkdirSync(APP_DATA_DIR, { recursive: true });
}
const SETTINGS_FILE = path.join(APP_DATA_DIR, 'settings.json');

function loadSettings() {
  if (fs.existsSync(SETTINGS_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
    } catch (_) {}
  }
  return {};
}

function saveSettings(data) {
  try {
    const current = loadSettings();
    Object.assign(current, data);
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(current, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error('Failed to save settings:', err);
    return false;
  }
}

function getPythonExecutable() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(process.resourcesPath || '', 'python', 'python.exe'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'python', 'python.exe'),
    path.join(localAppData, 'Programs', 'Python', 'Python314', 'python.exe'),
    path.join(localAppData, 'Programs', 'Python', 'Python313', 'python.exe'),
    path.join(localAppData, 'Programs', 'Python', 'Python312', 'python.exe'),
    path.join(localAppData, 'Programs', 'Python', 'Python311', 'python.exe')
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return 'python';
}

function getAppRoot() {
  return app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
}

function getEngineCommand() {
  if (app.isPackaged) {
    return {
      executable: path.join(process.resourcesPath, 'engine', 'mp3-engine.exe'),
      argsPrefix: []
    };
  }
  return {
    executable: getPythonExecutable(),
    argsPrefix: [path.join(__dirname, '..', 'engine', 'dotu_engine.py')]
  };
}

function getFfmpegPath() {
  const candidate = path.join(getAppRoot(), 'ffmpeg');
  return fs.existsSync(path.join(candidate, 'ffmpeg.exe')) ? candidate : null;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    title: 'MP3 Studio by rtrw_ : YouTube Audio & Video Slicer Studio',
    width: 1220,
    height: 880,
    minWidth: 1040,
    minHeight: 700,
    center: true,
    frame: false,
    transparent: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    show: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  });

  const uiPath = path.resolve(__dirname, '..', 'ui', 'index.html');
  mainWindow.loadFile(uiPath);

  mainWindow.on('maximize', () => {
    if (mainWindow) mainWindow.webContents.send('window-state-changed', { isMaximized: true });
  });

  mainWindow.on('unmaximize', () => {
    if (mainWindow) mainWindow.webContents.send('window-state-changed', { isMaximized: false });
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  // Enable F5 / Ctrl+R reload
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if ((input.control && input.key.toLowerCase() === 'r') || input.key === 'F5') {
      mainWindow.reload();
      event.preventDefault();
    }
    if ((input.control && input.shift && input.key.toLowerCase() === 'i') || input.key === 'F12') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });
}

// Window control handlers
ipcMain.on('window-control', (_event, action) => {
  if (!mainWindow) return;
  if (action === 'minimize') mainWindow.minimize();
  else if (action === 'maximize') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  } else if (action === 'close') {
    mainWindow.close();
  }
});

// App state & settings handlers
ipcMain.handle('get-initial-state', () => {
  const settings = loadSettings();
  const defaultDownloadFolder = path.join(app.getPath('downloads'), 'MP3 StudioDownloads');
  if (!settings.download_folder) {
    settings.download_folder = defaultDownloadFolder;
  }
  return {
    settings,
    currentUser: settings.remember_user || 'Guest',
    defaultDownloadFolder
  };
});

ipcMain.handle('save-settings', (_e, settings) => {
  return saveSettings(settings);
});

// File picker handlers
ipcMain.handle('pick-folder', async (_e, defaultPath) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih Folder Penyimpanan MP3 Studio',
    defaultPath: defaultPath || app.getPath('downloads'),
    properties: ['openDirectory', 'createDirectory']
  });
  if (!result.canceled && result.filePaths.length > 0) {
    const selected = result.filePaths[0];
    saveSettings({ download_folder: selected });
    return selected;
  }
  return null;
});

ipcMain.handle('save-log', async (_e, content) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Simpan Log MP3 Studio',
    defaultPath: `MP3-Studio-Log-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`,
    filters: [{ name: 'Text Log', extensions: ['txt'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  try {
    fs.writeFileSync(result.filePath, String(content || ''), 'utf-8');
    return { success: true, filePath: result.filePath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('pick-txt-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih File Daftar URL YouTube',
    filters: [{ name: 'Text files', extensions: ['txt'] }, { name: 'All files', extensions: ['*'] }],
    properties: ['openFile']
  });
  if (!result.canceled && result.filePaths.length > 0) {
    try {
      const content = fs.readFileSync(result.filePaths[0], 'utf-8');
      const urls = content
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => l && !l.startsWith('#') && (l.includes('http') || l.includes('youtu')));
      return { success: true, urls, count: urls.length, filename: path.basename(result.filePaths[0]) };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }
  return { canceled: true };
});

ipcMain.handle('open-folder', (_e, targetPath) => {
  if (targetPath && fs.existsSync(targetPath)) {
    shell.openPath(targetPath);
    return true;
  }
  return false;
});

ipcMain.handle('open-external-url', (_e, url) => {
  if (url) {
    shell.openExternal(url);
    return true;
  }
  return false;
});

// Clear cache handler
ipcMain.handle('clear-cache', async () => {
  const command = getEngineCommand();
  return new Promise((resolve) => {
    const proc = spawn(command.executable, [...command.argsPrefix, '--clear-cache'], {
      windowsHide: true,
      env: process.env
    });
    proc.on('close', (code) => resolve(code === 0));
    proc.on('error', () => resolve(false));
  });
});

// Download execution handler
ipcMain.handle('start-download', async (_e, config) => {
  if (currentEngineProcess) {
    return { error: 'Unduhan sedang berjalan.' };
  }

  const command = getEngineCommand();
  const tempConfigFile = path.join(APP_DATA_DIR, `job_${Date.now()}.json`);

  try {
    fs.writeFileSync(tempConfigFile, JSON.stringify(config), 'utf-8');
  } catch (err) {
    return { error: `Gagal menyiapkan antrean: ${err.message}` };
  }

  const env = { ...process.env };
  const bundledFfmpeg = getFfmpegPath();
  if (bundledFfmpeg) env.PATH = bundledFfmpeg + path.delimiter + (env.PATH || '');
  const bundledDeno = path.join(getAppRoot(), 'deno');
  if (fs.existsSync(path.join(bundledDeno, 'deno.exe'))) env.PATH = bundledDeno + path.delimiter + (env.PATH || '');
  currentEngineProcess = spawn(command.executable, [...command.argsPrefix, tempConfigFile], {
    cwd: getAppRoot(),
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let lineBuffer = '';

  currentEngineProcess.stdout.on('data', (chunk) => {
    lineBuffer += chunk.toString('utf-8');
    const lines = lineBuffer.split('\n');
    lineBuffer = lines.pop(); // keep remainder

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const eventData = JSON.parse(trimmed);
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('engine-event', eventData);
        }
      } catch (_) {
        // Raw text fallback
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('engine-event', {
            event: 'log',
            level: 'info',
            message: trimmed,
            timestamp: new Date().toLocaleTimeString()
          });
        }
      }
    }
  });

  currentEngineProcess.stderr.on('data', (chunk) => {
    const errText = chunk.toString('utf-8').trim();
    if (errText && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('engine-event', {
        event: 'log',
        level: 'warn',
        message: errText,
        timestamp: new Date().toLocaleTimeString()
      });
    }
  });

  currentEngineProcess.on('close', (code) => {
    currentEngineProcess = null;
    try {
      if (fs.existsSync(tempConfigFile)) fs.unlinkSync(tempConfigFile);
    } catch (_) {}

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('engine-event', {
        event: 'engine_stopped',
        exitCode: code
      });
    }
  });

  return { success: true };
});

ipcMain.handle('cancel-download', () => {
  if (currentEngineProcess) {
    try {
      currentEngineProcess.kill();
      currentEngineProcess = null;
      return { success: true };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }
  return { success: false };
});

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (currentEngineProcess) {
    try { currentEngineProcess.kill(); } catch (_) {}
  }
  if (process.platform !== 'darwin') app.quit();
});
