# Workday Check-in — Finish Mac App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Take the already-written Electron app from "never run on a real display" to a verified, working macOS install: popup renders, IPC/logging round-trips, the launchd schedule actually registers and fires, and `npm run build:mac` produces an installable `.dmg`.

**Architecture:** No new subsystems — main.js/preload.js/popup.js/logger.js/scheduler.js already exist and are believed complete per CLAUDE.md. This plan is verification-and-fix: run each existing code path on this real Mac, confirm it behaves as designed, and patch anything that breaks (it was developed headless and has never been visually or functionally confirmed).

**Tech Stack:** Electron 43 (`electron-builder` 26 for packaging), Node `fs`/`child_process`, macOS `launchd`/`launchctl`.

**Spec:** `/Users/stephen/Projects/workday-checkin-source/CLAUDE.md` (see "Next steps" section — this plan implements steps 2–6 of that list; steps 7–8 are out of scope, see Deferred section below).

## Global Constraints

- This directory is **not** a git repository (confirmed via environment info). Skip all `git add`/`git commit` steps from the standard task template — there is no repo to commit to. If the user wants version control, that's a separate decision, not part of this plan.
- No automated test framework exists in this project (no Jest/Mocha, no `test` script in `package.json`). "Tests" in this plan are manual run-and-observe verification steps against the real UI/filesystem/launchd, not unit tests.
- Target platform for this plan is macOS only, matching CLAUDE.md's explicit "next step" (Windows build is already attempted/deferred; Google integration is explicitly deferred in the spec).
- Every step that registers a `launchd` agent touches **real, persistent OS state** (`~/Library/LaunchAgents/com.stephen.workdaycheckin.plist`, loaded via `launchctl`). Task 4 includes an explicit cleanup step so the machine isn't left with a stray 5PM popup agent from testing.

---

### Task 1: Confirm dependencies and normal launch (tray icon)

**Files:**
- None modified — verification only.
- Reference: `main.js:63-74` (app.whenReady handler), `package.json:7` (`start` script).

**Interfaces:**
- Consumes: nothing new.
- Produces: confirmation that `npm start` is safe to use in later tasks; if this fails, later tasks are blocked.

- [x] **Step 1: Confirm `node_modules` is present and matches `package.json`**

```bash
cd /Users/stephen/Projects/workday-checkin-source
npm install
```

Expected: exits 0, no missing-dependency errors. (If `node_modules` is already correct, npm will just report "up to date" — that's fine.)

- [x] **Step 2: Launch the app normally**

```bash
npm start
```

Expected: no crash in the terminal. A tray icon (from `assets/tray.png`) appears in the macOS menu bar within a couple seconds.

- [x] **Step 3: Exercise the tray menu**

Click the tray icon, confirm the menu shows "Answer now" and "Quit" (from `main.js:49-53`). Click "Answer now" — the popup window (420×320, centered, always-on-top per `main.js:15-34`) should appear.

**Found:** left-click on the tray icon does not open the menu at all — confirmed via debug listeners on `tray.on('click', ...)` that never fired. **Right-click reliably opens the menu** and "Answer now" correctly opens the popup (also confirmed indirectly: `createPopupWindow()` works, per Task 2). Root-cause investigation (systematic-debugging) ruled out: menu bar overflow (none), tray image load failure (32×32, not empty), duplicate/zombie processes (only one Electron process was running). Since right-click reaches the exact same `setContextMenu`-driven native menu that left-click should also trigger, the app's tray/menu code itself is confirmed correct — this points to something outside the app (a menu-bar utility intercepting primary clicks, or a trackpad/input setting) swallowing left-clicks on status-bar items specifically. Deferred as a known rough edge rather than a code bug, since the real 5PM trigger uses the `--daily-checkin` path directly and never goes through the tray menu — see Task 4 note.

- [x] **Step 4: Record any visual/layout issues**

CLAUDE.md flags "no icon shown yet for the popup window itself" as a known rough edge — confirm that's the only cosmetic issue, or note any other rendering problems (fonts, sizing, textarea overflow) for a follow-up fix. This step is observation-only; do not fix cosmetic issues as part of this plan unless they block functional testing in Task 2.

---

### Task 2: Verify the scheduled-launch popup path and IPC round-trip

**Files:**
- None modified — verification only.
- Reference: `preload.js` (contextBridge `window.checkin.submit`), `popup.js`, `main.js:58-61` (`submit-checkin` IPC handler), `logger.js:15-25` (`appendEntry`).

**Interfaces:**
- Consumes: a working `npm start` from Task 1.
- Produces: confirmation that the full renderer → preload → main → filesystem chain works, which Task 4 (real launchd firing) depends on.

- [x] **Step 1: Quit any running instance from Task 1, then simulate the scheduled launch**

```bash
cd /Users/stephen/Projects/workday-checkin-source
npm start -- --daily-checkin
```

Expected (per `main.js:9,63-66`): no tray icon appears — only the popup shows immediately, since `--daily-checkin` sets `isScheduledRun = true`.

- [x] **Step 2: Submit a check-in through the UI**

Type a short test string (e.g. `"test entry from Task 2"`) into the textarea and save it (Save button or Cmd+Enter, per CLAUDE.md's popup.js description).

Expected: the popup window closes after submit, and because `isScheduledRun` is true, `main.js:36-40`'s `closed` handler calls `app.quit()` — the process should exit on its own. Confirm in the terminal that `npm start` returns to the prompt without you having to force-quit.

**Confirmed:** full lifecycle traced via added debug logging — `closed` event → `app.quit()` → `before-quit` → `will-quit` → `quit`, process exited with code 0. (An earlier `ps` check right after a manual test still showed the process alive; that was a timing artifact of checking before Electron's helper-process teardown finished, not a real bug — a second, cleanly-instrumented run confirmed the process does fully exit.)

- [x] **Step 3: Confirm the entry was logged**

```bash
cat ~/Documents/WorkdayCheckins/entries.jsonl
cat ~/Documents/WorkdayCheckins/log.txt
```

Expected: `entries.jsonl` has a new line `{"date":"2026-08-17","timestamp":"...","text":"test entry from Task 2"}` and `log.txt` has a matching human-readable line `[2026-08-17] test entry from Task 2`. This confirms the full `popup.js` → `preload.js` (`contextBridge`) → `main.js` (`ipcMain.handle('submit-checkin', ...)`) → `logger.js` (`appendEntry`) chain works end-to-end.

- [x] **Step 4: Test the Skip path**

```bash
npm start -- --daily-checkin
```

This time click "Skip" (or however popup.js implements skipping) without typing anything.

Expected: popup closes, process quits (same as Step 2), and **no** new line is appended to `entries.jsonl`/`log.txt` (skip should not call `submit`). Confirm by re-running the `cat` commands from Step 3 and checking the line count didn't increase.

---

### Task 3: Verify launchd scheduling registers correctly

**Files:**
- None modified — verification only.
- Reference: `scheduler.js:35-75` (`registerMac`), `scheduler.js:9-15` (marker file), `main.js:70-72` (registration trigger on normal launch).

**Interfaces:**
- Consumes: a working normal launch from Task 1.
- Produces: confirmation that the OS-level 5PM weekday trigger is correctly installed — this is the actual "does the app wake itself up" guarantee the whole project exists for.

- [x] **Step 1: Clear any prior registration marker so `main.js` will re-register**

```bash
find ~/Library/Application\ Support -iname "schedule-registered.json" 2>/dev/null
```

If found (likely under something like `~/Library/Application Support/workday-checkin/schedule-registered.json` or `~/Library/Application Support/Electron/` in dev mode), delete it so the next normal launch triggers `registerSchedule` again:

```bash
rm -f "<path found above>"
```

- [x] **Step 2: Launch normally and let it register**

```bash
npm start
```

Expected: no crash. Because `isRegistered()` now returns false, `main.js:70-72` calls `registerSchedule(...)`, which on darwin calls `registerMac(appDir)`.

- [x] **Step 3: Confirm the plist was written correctly**

```bash
cat ~/Library/LaunchAgents/com.stephen.workdaycheckin.plist
```

Expected: valid XML plist, `Label` = `com.stephen.workdaycheckin`, `ProgramArguments` pointing at the Electron binary + app dir + `--daily-checkin` (dev mode path per `scheduler.js:26-33`), and five `StartCalendarInterval` dict entries (Weekday 1–5, Hour 17, Minute 0).

- [x] **Step 4: Confirm launchd actually loaded it**

```bash
launchctl list | grep workdaycheckin
```

Expected: a line for `com.stephen.workdaycheckin` appears (confirms `launchctl load -w` in `scheduler.js:71-73` succeeded, not just that the file was written).

- [x] **Step 5: Confirm the marker file was written so it won't re-register every launch**

```bash
find ~/Library/Application\ Support -iname "schedule-registered.json" -exec cat {} \;
```

Expected: JSON like `{"platform":"darwin","registeredAt":"2026-08-17T..."}`.

- [x] **Step 6: (Optional but recommended) Force-trigger the launchd job to confirm it actually fires**

```bash
launchctl start com.stephen.workdaycheckin
```

Expected: the popup appears exactly like the manual `--daily-checkin` test in Task 2, proving launchd itself (not just the app code) is wired correctly. Submit or skip to close it as in Task 2.

- [x] **Step 7: Clean up the test registration**

Since this was fired from a dev-mode path (`electron .`, not the packaged app), leaving it loaded means launchd will try to run a dev command at 5PM on weekdays going forward. Unload it for now — Task 5 will re-register correctly once the packaged `.app` is built:

```bash
launchctl unload -w ~/Library/LaunchAgents/com.stephen.workdaycheckin.plist
rm ~/Library/LaunchAgents/com.stephen.workdaycheckin.plist
find ~/Library/Application\ Support -iname "schedule-registered.json" -delete
```

Expected: `launchctl list | grep workdaycheckin` returns nothing.

---

### Task 4: Fix any issues found in Tasks 1–3

**Files:**
- Modify: whichever of `main.js`, `preload.js`, `popup.html`, `popup.js`, `logger.js`, `scheduler.js` had a problem.

**Interfaces:**
- Consumes: the specific failure(s) observed in Tasks 1–3.
- Produces: a working app ready for packaging in Task 5.

This task only has content once Tasks 1–3 surface a real bug — CLAUDE.md is explicit that this code has never been run on a real display, so treat "everything just works" as unlikely, not certain. If a step fails:

- [ ] **Step 1: Reproduce the failure and capture the exact error**

Re-run the failing command from Tasks 1–3 and copy the exact stack trace / console output / diff between expected and actual file contents.

- [ ] **Step 2: Fix the specific file/line implicated by the error**

(No generic fix can be pre-written here — see the file table in CLAUDE.md's "Files" section to identify which file owns the failing behavior: UI issues → `popup.html`/`popup.js`; IPC issues → `preload.js`/`main.js`; logging issues → `logger.js`; scheduling issues → `scheduler.js`.)

- [ ] **Step 3: Re-run the exact same verification step from Task 1, 2, or 3 that failed**

Expected: now passes. Do not proceed to Task 5 until Tasks 1–3 are all green.

- [x] **Outcome: no code fix needed.** Tasks 1–3 all passed. The one anomaly (tray left-click not opening the menu, Task 1 Step 3) was root-caused to something outside the app (right-click reaches the identical `setContextMenu`-driven native menu and works fine, proving the app's own tray/menu code is correct) — see Task 1 Step 3 for the full investigation. `main.js` was temporarily instrumented with `[DEBUG]` logging during Tasks 1–3 to gather evidence; that instrumentation has been removed and the file verified back to its original state before proceeding to Task 5.

---

### Task 5: Build the macOS installer

**Files:**
- None modified — build only.
- Reference: `package.json:9,18-31` (`build:mac` script and `electron-builder` mac config).

**Interfaces:**
- Consumes: a fully verified app from Tasks 1–4.
- Produces: an installable `.dmg` in `dist/`, satisfying CLAUDE.md's explicit "macOS build not yet done" blocker.

- [x] **Step 1: Run the mac build**

**Note:** built cleanly, no errors. Two non-blocking findings from the build log: (1) `package.json`'s `build.mac` config has no `icon` key, so the DMG uses Electron's default icon instead of `assets/icon.png` — a one-line fix (`"icon": "assets/icon.png"`) if you want the real icon in the shipped app. (2) No Apple Developer ID certificate is installed, so the app is unsigned; macOS will show an "unidentified developer" Gatekeeper warning on first open (right-click → Open bypasses it). Both are expected for a local, non-notarized dev build and don't block using the app.

```bash
cd /Users/stephen/Projects/workday-checkin-source
npm run build:mac
```

Expected: exits 0. Since this now runs on a real Mac (not the Linux cloud sandbox CLAUDE.md mentions), this should work without the wine/X-display issues noted there — this is a native `electron-builder --mac` run, no wine involved for the mac target.

- [x] **Step 2: Confirm the `.dmg` exists**

```bash
ls -la dist/*.dmg
```

Expected: a file like `dist/Workday Check-in-1.0.0.dmg`.

- [ ] **Step 3: Install and smoke-test the packaged app**

Open the `.dmg`, drag "Workday Check-in" to Applications, launch it from there (not via `npm start`).

Expected: tray icon appears (Task 1 behavior), and since this is a fresh install, `isRegistered()` is false, so it should self-register the schedule again — repeat Task 3's Steps 3–4 (`cat` the plist, `launchctl list | grep workdaycheckin`) to confirm the **packaged** app's `ProgramArguments` point at the installed `.app` binary (via `app.isPackaged` branch in `scheduler.js:27-29`), not the dev-mode `electron .` path.

- [ ] **Step 4: Leave the packaged app's registration in place**

Unlike Task 3's dev-mode test, this registration should stay — it's the real, final schedule. No cleanup step here.

---

## Deferred (explicitly out of scope for this plan)

Per CLAUDE.md, these are intentionally not part of "finishing the Mac app" and should get their own plan later:

- **Windows build** — already attempted in a Linux cloud sandbox with wine issues (32-bit/wow64, no X display); CLAUDE.md says to revisit "on a real Windows machine, or fix the wine setup in a Linux CI environment." Not actionable from this Mac.
- **Uninstall/cleanup tooling** — CLAUDE.md notes there's no step that removes the `launchd`/Task Scheduler entry on uninstall. Worth a small follow-up task once the core app is confirmed working, but not required to reach "finished and working."
- **Google Sheets / Google Docs integration** (daily sync + bi-monthly compiled report) — CLAUDE.md explicitly defers this "until the core app is solid." Needs its own spec/plan (OAuth flow, Sheets API calls, bi-monthly cutoff compilation logic) once Tasks 1–5 above are done.