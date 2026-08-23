# Workday Check-in — Project Notes

## What this is

A small Electron app that pops up a native window at the end of the workday
(5:00 PM, weekdays, by default — configurable from the tray menu), asks "what
did you get done today / what's left for tomorrow," and logs the answer
locally. The long-term goal is to compile those daily entries into a
bi-monthly accomplishment report (cutoffs: 1–15 and 16–31) for a salary/work
requirement.

Built step-by-step as a learning exercise — every file below was written and
explained piece by piece rather than scaffolded all at once.

## Status

- [x] Electron project scaffolded (`npm init`, `electron` + `electron-builder` installed)
- [x] Main process, popup UI, preload/IPC bridge, local logger — all written and working
- [x] Self-registering scheduler code written (launchd for Mac, Task Scheduler for Windows)
- [x] Tray menu now has a "Set Schedule" submenu (time + days) that lets you
      change the schedule at any time, not just at first launch
- [x] Single-instance lock added: if the OS scheduler fires while the tray
      app is already running, it hands off to that running instance (shows
      the popup there) instead of spawning a second Electron process
- [x] Windows installer config added — build attempted in a Linux cloud sandbox; got
      partway through (wine has some quirks in that sandbox: 32-bit/wow64 issues, no
      X display) before we set it aside to prioritize Mac first. Should build cleanly
      on a real Windows machine, or a properly configured Linux CI runner with wine.
- [ ] **macOS build not yet done** — needs to happen on an actual Mac (Apple requires
      this; can't be cross-compiled from Linux). This is the next step.
- [ ] Not fully tested end-to-end — now run on a real Mac (not the headless
      cloud sandbox this was originally built in). Confirmed working there:
      tray icon appears, "Set Schedule" submenu updates the plist and stays
      loaded in launchd, and a simulated scheduled launch correctly hands off
      to the running tray instance instead of spawning a second process.
      Still needs: visually confirming the popup itself renders correctly and
      an entry lands in `entries.jsonl` after submitting.
- [ ] Google Sheets / Google Docs integration — intentionally deferred. Planned to
      come after the Mac app itself is confirmed working.

## Architecture

Electron apps have two process types:

- **Main process** (`main.js`) — Node.js context, full system access. Owns the tray
  icon and its menu (including the "Set Schedule" submenu), creates the popup
  window, handles IPC, and (on first normal launch) registers the OS-level
  daily schedule. Holds a single-instance lock so a scheduled launch while the
  tray is already running hands off via the `second-instance` event instead of
  starting a second process.
- **Renderer process** (`popup.html` + `popup.js`) — the actual popup window UI.
  Sandboxed Chromium context — no direct filesystem/Node access.
- **Preload script** (`preload.js`) — the only bridge between the two. Exposes
  exactly one function (`window.checkin.submit(text)`) to the renderer via
  `contextBridge`, keeping the renderer sandboxed while still letting it save data.

## Files

| File | Purpose |
|---|---|
| `main.js` | App entry point. Holds the single-instance lock, decides launch mode (see below), creates tray/popup, builds the tray's "Set Schedule" submenu (time + day toggles), wires up the `submit-checkin` IPC handler. |
| `preload.js` | Exposes `window.checkin.submit()` to the renderer via `contextBridge`. |
| `popup.html` / `popup.js` | The check-in popup UI — textarea, Save/Skip buttons, Cmd/Ctrl+Enter shortcut. |
| `logger.js` | Appends each answer to `~/Documents/WorkdayCheckins/entries.jsonl` (structured, for future Sheets sync) and `log.txt` (human-readable). |
| `scheduler.js` | Reads/writes the schedule config (`schedule-config.json` in `userData`, default 5 PM weekdays) and registers the app to auto-launch accordingly: writes a `launchd` plist on Mac (`launchctl load`), or a scheduled task on Windows (`schtasks`). `updateSchedule()` is called whenever the tray menu's time/day options change, re-registering immediately. A separate marker file in `userData` still gates the one-time auto-registration on first normal launch. |
| `package.json` | Scripts (`npm start`, `npm run build:mac`, `npm run build:win`) and `electron-builder` config (`build` key) for both platforms. |
| `assets/` | `icon.png`, `icon.ico`, `tray.png` — placeholder icons, swap for your own anytime. |

## How launch modes work

The app behaves differently depending on how it's started:

- **Normal launch** (double-clicking the app, or `npm start`): shows the tray icon,
  and if not already registered, silently registers the OS-level daily schedule.
- **Scheduled launch** (`--daily-checkin` flag, passed by launchd/Task Scheduler):
  skips the tray, shows the popup immediately, and quits once you submit/skip —
  so the app isn't resident in memory the rest of the day (kept for battery reasons).
  If the tray app happens to already be running when this fires, the single-instance
  lock hands it off to that instance instead — the popup opens there, and the
  tray keeps running afterward rather than quitting.

## Running locally

```bash
npm start                 # normal launch — tray icon appears
npm start -- --daily-checkin   # simulates the scheduled popup directly
```

Note: needs a real display. The cloud sandbox this was built in is headless, so
the UI itself has never actually been visually verified yet — that's the first
thing to check once this is opened on your Mac.

## Next steps (in order)

1. Open this project in VS Code / on your Mac.
2. `npm install` (or copy `node_modules` over — either works).
3. `npm start` to sanity-check the popup renders correctly and looks right.
4. `npm start -- --daily-checkin` to test the scheduled-launch path and confirm
   an entry gets written to `~/Documents/WorkdayCheckins/`.
5. Manually test `scheduler.js`'s registration once, then check
   `~/Library/LaunchAgents/com.stephen.workdaycheckin.plist` was created and
   `launchctl list | grep workdaycheckin` shows it loaded.
5a. Test the tray's "Set Schedule" submenu: change the time and toggle a day,
    then confirm the plist's `Hour`/`Minute`/`Weekday` values updated to match
    and `launchctl list | grep workdaycheckin` still shows it loaded.
6. `npm run build:mac` to produce the actual `.dmg` for real installs.
7. Once Mac is confirmed working end-to-end, revisit the Windows build (either
   on a real Windows machine, or fix the wine setup in a Linux CI environment).
8. Wire up Google Sheets (daily log) and Google Docs (bi-monthly compiled
   accomplishment report) — deferred from the original plan until the core app
   is solid.

## Known rough edges / things not yet handled

- No icon shown yet for the popup window itself (only tray + installer icons are set).
- No error handling in the UI if `logger.js` fails to write (e.g. disk full,
  permissions) — currently just logs to console.
- If you move the built app to a different path, the registered launch command
  still points at the old location — changing the schedule from the tray menu
  re-registers with the same (now-stale) path, since it doesn't re-derive
  `appDir`. Fix by deleting the marker file (`schedule-registered.json` in the
  app's userData folder) and relaunching normally.
- No uninstall/cleanup step that removes the `launchd`/Task Scheduler entry.
- The tray's time submenu only offers 3 PM–7 PM in hourly steps (native
  Electron menus can't do a free-text time input); if a time outside that
  range is ever needed, `schedule-config.json` can still be hand-edited.
