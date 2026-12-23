<p align="center">
  <img src="docs/banner.png" alt="Socialite" width="100%">
</p>

> **Looking for the app?** Download it from **[Amariless/Socialite](https://github.com/Amariless/Socialite/releases/latest)**. This repository holds the source code.

<p>
  <img src="https://img.shields.io/badge/license-MIT-6c5ce7" alt="MIT license">
  <img src="https://img.shields.io/badge/Electron-45-3d444d" alt="Electron 45">
  <img src="https://img.shields.io/badge/React-18-3d444d" alt="React 18">
  <img src="https://img.shields.io/badge/TypeScript-5-3d444d" alt="TypeScript 5">
</p>

Socialite is a desktop app that puts messaging, social and mail services in one window, grouped into profiles with separate sessions. It is built with Electron, React and TypeScript and runs on Linux and Windows.

## How it works

Most of these sites refuse to load inside an `<iframe>`, so Socialite embeds each one in its own Electron view. Every network gets its own persistent session partition (`persist:<profile>__<network>`), which keeps sign-ins after a restart and keeps cookies and storage apart between networks and profiles.

```mermaid
flowchart LR
  R["Renderer<br/>React UI: sidebar, settings,<br/>Ctrl+K palette, browser tabs"]
  P["Preload<br/>contextBridge API"]
  M["Main process<br/>windows, tray, sessions,<br/>extensions, updates"]
  V["One view per network<br/>own session partition"]
  R <--> P <--> M
  M --> V
```

- **Main process** (`src/main`): creates windows and views, owns settings (`electron-store`), sessions, notifications, the tray, extensions, backups and updates (`electron-updater`).
- **Preload** (`src/preload`): the only bridge between the UI and the main process, plus small scripts injected into embedded sites (unread counts from the page title, notifications).
- **Renderer** (`src/renderer`): the React interface, with state in `zustand`.
- **Shared** (`src/shared`): types, the service catalog and the translations.

Windows, webviews and native views run sandboxed, and only the app's own interface can use its internal channels.

## Build it

You need **Node.js 18 or newer** and npm.

```bash
npm install
npm run dev          # run with hot reload; uses ~/.config/socialite-dev, never your real data
```

Checks:

```bash
npm run typecheck    # TypeScript for main and renderer
npm test             # unit tests (vitest)
```

Packages (written to `release/`):

```bash
npm run dist:linux   # AppImage, .deb, .rpm and a pacman package
npm run dist:win     # Windows installer (NSIS); needs Windows or Wine
```

## Project layout

```
src/
  main/       Electron main process
  preload/    contextBridge API and scripts injected into embedded sites
  renderer/   React interface
  shared/     types, service catalog (catalog.ts), translations (i18n/)
scripts/      icon generators and the static AppImage runtime step
build/        icons and packaging hooks for electron-builder
tests/        vitest suites
```

## Translations

Each language is one file in `src/shared/i18n/` (English, Spanish, Portuguese, French, German, Italian). English is the base: the compiler and the tests require every language to have the same keys and the same `{placeholders}`.

## Updates

The installed app reads releases from [Amariless/Socialite](https://github.com/Amariless/Socialite/releases) through `electron-updater` (`latest-linux.yml`, `latest.yml`). Versions are set in `package.json`.

## Known limits

- Unread counts come from the page title (`(3) WhatsApp`). Services that only change their favicon show no count, though their notifications still work.
- On Linux the app runs through XWayland by default; start it with `--ozone-platform=wayland` to try native Wayland.
- Google blocks sign-in inside embedded browsers, so Gmail is not in the catalog.

## License

MIT, see [LICENSE](LICENSE). You can use, change and share the code as long as the copyright notice stays.

Third-party libraries and their licenses (Electron, React, zustand, lucide, Simple Icons, Flat Color Icons, electron-store, electron-updater, adm-zip, nanoid and the AppImage runtime) are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Service names and logos belong to their owners.
