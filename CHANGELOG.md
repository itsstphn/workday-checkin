# Changelog

All notable changes to this project are documented here. Versioning follows
[Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`).

## [1.1.2] - 2026-08-24

### Fixed
- The 1.1.1 icon (`assets/preview_transparent_checker.png`) turned out to be
  a flattened preview render, not a real transparent asset — its "checker"
  background was baked into opaque pixels (alpha 255 throughout). Replaced
  app icon and tray icon with `assets/true transparent icon.png`, which has
  genuine alpha transparency (verified: background pixels are alpha 0). Note
  this is a different, white/light line-art style than the previous red
  icon — it may read as nearly invisible against a light Dock/Finder
  background, though it should work well as a macOS menu-bar icon.

## [1.1.1] - 2026-08-24

### Changed
- Replaced the placeholder app icon and tray icon with the calendar-checkmark
  icon (`assets/preview_transparent_checker.png`), preserving transparency.
  `package.json`'s `build.mac.icon`/`build.win.icon` now point at a single
  1024x1024 `assets/icon.png` source, which electron-builder auto-converts
  to `.icns`/`.ico` at build time — the old hand-built, mismatched
  `assets/icon.ico` was removed as unused.

## [1.1.0] - 2026-08-23

### Added
- Tray menu "Set Schedule" submenu: pick the daily check-in time (3 PM–7 PM,
  hourly) and toggle which days it fires, right from the tray icon. Every
  change re-registers the OS scheduler (launchd plist / `schtasks`)
  immediately.
- Single-instance lock: if the OS scheduler fires while the tray app is
  already running, the popup now opens in that running instance instead of
  a second Electron process spawning alongside it.

### Fixed
- Mac and Windows daily-schedule registration previously used different
  hardcoded times (5 PM vs 4 PM); both now derive from the same schedule
  config, so they stay in sync.

## [1.0.0] - 2026-08-17

### Added
- Initial Electron scaffold: tray icon, sandboxed check-in popup with
  preload/`contextBridge` IPC, local JSONL + human-readable logging.
- Self-registering daily scheduler (launchd on Mac, Task Scheduler on
  Windows), hardcoded to 5 PM weekdays.
- Windows installer (`electron-builder`) configuration.
