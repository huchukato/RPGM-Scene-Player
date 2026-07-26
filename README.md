# RPGM Scene Player

<p align="center">
  <img src="img/logo_512.png" width="128" alt="RPGM Scene Player logo" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.1.0-blue" alt="Version" />
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License" />
  <img src="https://img.shields.io/badge/platforms-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey" alt="Platforms" />
</p>

A cross-platform **Scene Player** for **RPG Maker MV/MZ** games.

It scans a game's `data/` JSON files and `movies/` folder, groups videos into scenes, and launches them through the original game engine so that loops, dialogues, and choices work exactly as in the in-game Scene Player.

## ✨ Features

- Auto-detects games (macOS `.app`, `www/` or `app.nw` folders).
- Parses RPG Maker event commands (`Show Text`, `Show Picture`, `Play Movie`, `YSP_VideoPlayer` script calls).
- Catalogs scenes from `CommonEvents` named `SCN - *` when available.
- Generates thumbnails for each scene using `ffmpeg`.
- React UI with a searchable, categorized scene grid.
- Launches scenes in the original RPG Maker engine for authentic playback.
- Auto-closes the game window when the scene finishes.

## 📋 Requirements

- Node.js 18+
- npm 9+
- `ffmpeg` (for thumbnail generation)

## 🚀 Install

```bash
npm install
```

## 🛠️ Development

```bash
npm run dev
```

## 🔨 Build

### macOS

```bash
npm run dist -- --mac
```

The `.dmg` is created in `release/`.

### Linux

```bash
npm run dist -- --linux
```

The portable archive is created in `release/`.

### Windows

```bash
npm run dist -- --win
```

The `.zip` installer is created in `release/`.

## 🎮 Usage

1. Launch the app.
2. Click **.app** (macOS) or **Folder** and select the game:
   - the macOS `.app` bundle;
   - the folder containing the `.app`;
   - or the `www`/`app.nw` folder.
3. Pick a scene from the grid and click **Play Scene in Game**.
4. The game window opens, plays the scene, and closes automatically when it ends.

## 📝 Notes

- Game data is never modified.
- Release binaries (`release/`) are not included in the repository; they are uploaded separately to GitHub Releases.

## 📁 Project structure

- `src/main/` – Electron main process, dialogs, game parser.
- `src/preload/` – Secure bridge between UI and main.
- `src/renderer/` – React user interface.
- `public/scene-launcher.js` – RPG Maker plugin that replays scene commands in the game engine.
