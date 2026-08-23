const { app } = require("electron");
const path = require("path");
const fs = require("fs");
const { execFile } = require("child_process");

const AGENT_LABEL = "com.stephen.workdaycheckin";
const TASK_NAME = "WorkdayCheckin";

// launchd's StartCalendarInterval Weekday: 0 (or 7) = Sunday, 1 = Monday, ... 6 = Saturday.
const WEEKDAY_NUMBERS = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };

const DEFAULT_SCHEDULE = {
  hour: 17,
  minute: 0,
  days: ["MON", "TUE", "WED", "THU", "FRI"],
};

function markerPath() {
  return path.join(app.getPath("userData"), "schedule-registered.json");
}

function scheduleConfigPath() {
  return path.join(app.getPath("userData"), "schedule-config.json");
}

function isRegistered() {
  return fs.existsSync(markerPath());
}

function markRegistered() {
  fs.writeFileSync(
    markerPath(),
    JSON.stringify({
      platform: process.platform,
      registeredAt: new Date().toISOString(),
    }),
  );
}

function loadScheduleConfig() {
  try {
    const raw = fs.readFileSync(scheduleConfigPath(), "utf8");
    return { ...DEFAULT_SCHEDULE, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SCHEDULE };
  }
}

function saveScheduleConfig(config) {
  fs.writeFileSync(scheduleConfigPath(), JSON.stringify(config));
}

// Figures out how to re-launch THIS app with the --daily-checkin flag,
// whether we're running as a packaged .app/.exe or from `npm start` in dev.
function getLaunchCommand(appDir) {
  if (app.isPackaged) {
    return { command: process.execPath, args: ["--daily-checkin"] };
  }
  // Dev mode: process.execPath is the raw Electron binary, so we need to
  // tell it which app to load, same as `electron . --daily-checkin`.
  return { command: process.execPath, args: [appDir, "--daily-checkin"] };
}

function registerMac(appDir, config) {
  const { command, args } = getLaunchCommand(appDir);
  const programArgs = [command, ...args]
    .map((a) => `<string>${a}</string>`)
    .join("\n        ");

  // One dict per weekday (launchd doesn't support weekday ranges directly).
  const weekdayBlocks = config.days
    .map((day) => WEEKDAY_NUMBERS[day])
    .map(
      (weekday) => `
    <dict>
      <key>Hour</key><integer>${config.hour}</integer>
      <key>Minute</key><integer>${config.minute}</integer>
      <key>Weekday</key><integer>${weekday}</integer>
    </dict>`,
    )
    .join("");

  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${AGENT_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
        ${programArgs}
  </array>
  <key>StartCalendarInterval</key>
  <array>${weekdayBlocks}
  </array>
  <key>RunAtLoad</key><false/>
</dict>
</plist>`;

  const launchAgentsDir = path.join(
    app.getPath("home"),
    "Library",
    "LaunchAgents",
  );
  if (!fs.existsSync(launchAgentsDir))
    fs.mkdirSync(launchAgentsDir, { recursive: true });
  const plistPath = path.join(launchAgentsDir, `${AGENT_LABEL}.plist`);
  fs.writeFileSync(plistPath, plist);

  return new Promise((resolve, reject) => {
    execFile("launchctl", ["load", "-w", plistPath], (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function registerWindows(appDir, config) {
  const { command, args } = getLaunchCommand(appDir);
  const fullCommand = `"${command}" ${args.map((a) => `"${a}"`).join(" ")}`;
  const timeStr = `${String(config.hour).padStart(2, "0")}:${String(config.minute).padStart(2, "0")}`;

  return new Promise((resolve, reject) => {
    execFile(
      "schtasks",
      [
        "/create",
        "/tn",
        TASK_NAME,
        "/tr",
        fullCommand,
        "/sc",
        "weekly",
        "/d",
        config.days.join(","),
        "/st",
        timeStr,
        "/f", // overwrite if it already exists
      ],
      (err) => {
        if (err) reject(err);
        else resolve();
      },
    );
  });
}

async function registerSchedule(_exePath, appDir, config) {
  const scheduleConfig = config || loadScheduleConfig();
  try {
    if (process.platform === "darwin") {
      await registerMac(appDir, scheduleConfig);
    } else if (process.platform === "win32") {
      await registerWindows(appDir, scheduleConfig);
    } else {
      console.warn(
        "Unsupported platform for auto-scheduling:",
        process.platform,
      );
      return;
    }
    markRegistered();
  } catch (err) {
    console.error("Failed to register daily schedule:", err);
  }
}

// Called when the user changes the schedule from the tray menu. Merges the
// change into the saved config, re-registers the OS scheduler with it, and
// refuses to leave zero days selected.
async function updateSchedule(appDir, partialConfig) {
  const current = loadScheduleConfig();
  const next = { ...current, ...partialConfig };
  if (next.days.length === 0) {
    return current;
  }
  saveScheduleConfig(next);
  await registerSchedule(null, appDir, next);
  return next;
}

module.exports = {
  registerSchedule,
  isRegistered,
  loadScheduleConfig,
  updateSchedule,
};
