const { app, Tray, Menu, BrowserWindow, ipcMain, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { registerSchedule, isRegistered, loadScheduleConfig, updateSchedule } = require('./scheduler');
const { appendEntry } = require('./logger');

// If the OS scheduler launched us, it passes this flag.
// That's the ONLY case where we show the popup automatically.
const isScheduledRun = process.argv.includes('--daily-checkin');

let tray = null;
let popupWindow = null;

const TIME_OPTIONS = [
  { label: '3:00 PM', hour: 15, minute: 0 },
  { label: '4:00 PM', hour: 16, minute: 0 },
  { label: '5:00 PM', hour: 17, minute: 0 },
  { label: '6:00 PM', hour: 18, minute: 0 },
  { label: '7:00 PM', hour: 19, minute: 0 }
];

const DAY_OPTIONS = [
  { label: 'Monday', value: 'MON' },
  { label: 'Tuesday', value: 'TUE' },
  { label: 'Wednesday', value: 'WED' },
  { label: 'Thursday', value: 'THU' },
  { label: 'Friday', value: 'FRI' },
  { label: 'Saturday', value: 'SAT' },
  { label: 'Sunday', value: 'SUN' }
];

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

// Rebuilt on every open so the radio/checkbox checked-state always reflects
// the config that was just saved (Electron menus don't support live binding).
function buildTrayMenu() {
  const config = loadScheduleConfig();

  const timeItems = TIME_OPTIONS.map((opt) => ({
    label: opt.label,
    type: 'radio',
    checked: config.hour === opt.hour && config.minute === opt.minute,
    click: () => handleTimeSelect(opt.hour, opt.minute)
  }));

  const dayItems = DAY_OPTIONS.map((opt) => ({
    label: opt.label,
    type: 'checkbox',
    checked: config.days.includes(opt.value),
    click: () => handleDayToggle(opt.value, config)
  }));

  return Menu.buildFromTemplate([
    { label: 'Answer now', click: () => createPopupWindow() },
    { type: 'separator' },
    {
      label: 'Set Schedule',
      submenu: [...timeItems, { type: 'separator' }, ...dayItems]
    },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() }
  ]);
}

function refreshTrayMenu() {
  if (tray) tray.setContextMenu(buildTrayMenu());
}

async function handleTimeSelect(hour, minute) {
  await updateSchedule(path.join(__dirname), { hour, minute });
  refreshTrayMenu();
}

async function handleDayToggle(day, config) {
  const days = config.days.includes(day)
    ? config.days.filter((d) => d !== day)
    : [...config.days, day];
  // updateSchedule() itself refuses to save/register an empty day list;
  // refreshing here just puts the checkbox back to its prior state.
  await updateSchedule(path.join(__dirname), { days });
  refreshTrayMenu();
}

function createTray() {
  const trayIconPath = path.join(__dirname, 'assets', 'tray.png');
  const trayIcon = nativeImage.createFromPath(trayIconPath);
  tray = new Tray(trayIcon);
  tray.setToolTip('Workday Check-in');
  refreshTrayMenu();
}

// Only one instance of this app should run at a time. Without this, a
// scheduled launch that fires while the tray app is already running would
// spawn a second, independent Electron process instead of just asking the
// running one to show the popup.
const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  // The tray instance is already running and will handle this launch via
  // the 'second-instance' event below — nothing for this process to do.
  app.quit();
} else {
  // Fired in the already-running (tray) instance when a second launch
  // happens — e.g. the OS scheduler firing while the tray app is open.
  app.on('second-instance', (_event, argv) => {
    if (argv.includes('--daily-checkin')) {
      if (popupWindow) {
        popupWindow.focus();
      } else {
        createPopupWindow();
      }
    }
  });

  // IPC: renderer sends the typed answer here to be saved
  ipcMain.handle('submit-checkin', async (_event, answerText) => {
    appendEntry(answerText);
    return { ok: true };
  });

  app.whenReady().then(async () => {
    if (isScheduledRun) {
      // Launched by launchd / Task Scheduler, and the tray wasn't already
      // running to catch this via 'second-instance': show the popup, no tray.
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
}
