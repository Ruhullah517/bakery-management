const { app, BrowserWindow } = require('electron');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const isDev = process.env.NODE_ENV === 'development';
const DEV_SERVER_URL = 'http://localhost:5173';
const API_PORT = 3001;
const API_URL = `http://localhost:${API_PORT}`;

let mainWindow = null;
let backendProcess = null;

function getBackendPath() {
  if (isDev) {
    return path.join(__dirname, 'backend');
  }
  return path.join(process.resourcesPath, 'backend');
}

function startBackend() {
  const backendPath = getBackendPath();
  const serverPath = path.join(backendPath, 'src', 'server.js');
  const userDataPath = app.getPath('userData');
  const dbPath = path.join(userDataPath, 'bakery.db');
  const nodeExe = path.join(process.resourcesPath, 'node.exe');

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    DATABASE_PATH: dbPath,
    PORT: String(API_PORT)
  };

  backendProcess = spawn(nodeExe, [serverPath], {
    cwd: backendPath,
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  backendProcess.stdout.on('data', (data) => process.stdout.write(data));
  backendProcess.stderr.on('data', (data) => process.stderr.write(data));
  backendProcess.on('error', (err) => console.error('Backend spawn error:', err));
  backendProcess.on('exit', (code, signal) => {
    if (code !== null && code !== 0) console.error('Backend exited:', code, signal);
  });
}

function stopBackend() {
  if (backendProcess && !backendProcess.killed) {
    backendProcess.kill();
    backendProcess = null;
  }
}

function waitForServer(url, maxAttempts = 60, intervalMs = 500) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    function tryConnect() {
      attempts++;
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode === 200 || res.statusCode === 401) return resolve();
        if (attempts >= maxAttempts) return reject(new Error('Server not ready'));
        setTimeout(tryConnect, intervalMs);
      });
      req.on('error', () => {
        if (attempts >= maxAttempts) return reject(new Error('Server not ready'));
        setTimeout(tryConnect, intervalMs);
      });
    }
    tryConnect();
  });
}

async function createWindow() {
  if (isDev) {
    try {
      await waitForServer(DEV_SERVER_URL);
      mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        webPreferences: { contextIsolation: true, nodeIntegration: false }
      });
      await mainWindow.loadURL(DEV_SERVER_URL);
      mainWindow.webContents.openDevTools();
    } catch (err) {
      console.error('Could not connect to dev server at', DEV_SERVER_URL, err.message);
    }
    return;
  }

  startBackend();
  try {
    await waitForServer(`${API_URL}/api/dashboard`);
  } catch (err) {
    console.error('Backend did not start:', err.message);
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });

  await mainWindow.loadFile(path.join(__dirname, 'frontend', 'dist', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  stopBackend();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('before-quit', () => {
  stopBackend();
});
