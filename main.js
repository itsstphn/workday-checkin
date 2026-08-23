const { app, Tray, Menu, BrowserWindow, ipcMain, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { registerSchedule, isRegistered } = require('./scheduler');
const { appendEntry } = require('./logger');

// If the OS scheduler launched us, it passes this flag.
// That's the ONLY case where we show the popup automatically.
const isScheduledRun = process.argv.includes('--daily-checkin');

let tray = null;
let popupWindow = null;

function createPopupWindow() {
  popupWindow = new BrowserWindow({
    width: 420,
    height: 320,
    resizable: false,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    center: true,
    title: 'Workday Check-in',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  popupWindow.loadFile('popup.html');
  popupWindow.setAlwaysOnTop(true, 'screen-saver'); // forces it in front of everything
  popupWindow.show();
  popupWindow.focus();

  popupWindow.on('closed', () => {
    popupWindow = null;
    // If we were launched just for the scheduled popup, quit once it's done.
    if (isScheduledRun) app.quit();
  });
}

function createTray() {
  const trayIconPath = path.join(__dirname, 'assets', 'tray.png');
  const trayIcon = nativeImage.createFromPath(trayIconPath);
  tray = new Tray(trayIcon);
  tray.setToolTip('Workday Check-in');

  const menu = Menu.buildFromTemplate([
    { label: 'Answer now', click: () => createPopupWindow() },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() }
  ]);
  tray.setContextMenu(menu);
}

// IPC: renderer sends the typed answer here to be saved
ipcMain.handle('submit-checkin', async (_event, answerText) => {
  appendEntry(answerText);
  return { ok: true };
});

app.whenReady().then(async () => {
  if (isScheduledRun) {
    // Launched by launchd / Task Scheduler at 5PM: just show the popup, no tray.
    createPopupWindow();
  } else {
    // Launched normally by the user (first install, or manually opening the app).
    createTray();
    if (!isRegistered()) {
      await registerSchedule(app.getPath('exe'), path.join(__dirname));
    }
  }
});

app.on('window-all-closed', () => {
  // Don't quit when the tray-only session has no windows open.
  // (isScheduledRun already quits itself in the 'closed' handler above.)
});
