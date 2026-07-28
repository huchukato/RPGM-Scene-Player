# Release Notes

## v0.2.2

### Highlights

Adds support for the `DK_Video_Player` plugin used by non-NTL games such as *Celina's Calling*, extracting scenes from `LoadVideo` plugin commands and preserving the original `Play`/`Stop` flow.

### Downloads

| Platform | Artifact |
|----------|----------|
| macOS (Apple Silicon) | `RPGM Scene Player-0.2.2-arm64.dmg` |
| Linux (ARM64) | `rpgm-scene-player-0.2.2-arm64.tar.gz` |
| Windows (ARM64) | `RPGM Scene Player-0.2.2-arm64-win.zip` |

### ✨ Features

- Recognizes `DK_Video_Player::LoadVideo` commands and resolves the `src` movie file.
- Adds these scenes to the React scene grid with thumbnails and in-game playback.

### 🐛 Bug Fixes

- Fixes missing scene parsing for non-NTL games that do not use `Play Movie`, `YSP_VideoPlayer`, or `PKD_VPlayer`.

### 📝 Notes

- Game data is still copied to a temporary directory and never modified.
- Release binaries are built separately and uploaded to GitHub Releases.

## v0.2.1

### Highlights

Booty Call scenes from NTL Media games are now playable through **Play Scene in Game**, with correct map launch, character/outfit/action grouping, and a click/key-to-advance video loop.

### Downloads

| Platform | Artifact |
|----------|----------|
| macOS (Apple Silicon) | `RPGM Scene Player-0.2.1-arm64.dmg` |
| Linux (ARM64) | `rpgm-scene-player-0.2.1-arm64.tar.gz` |
| Windows (ARM64) | `RPGM Scene Player-0.2.1-arm64-win.zip` |

### ✨ Features

- Parses and groups NTL Booty Call videos (`BC-*`) by character, outfit, and action in the React UI.
- Adds an in-game continue arrow overlay for Booty Call video parts.

### 🐛 Bug Fixes

- Forces `.mp4` extension for native video playback in the temporary game copy.
- Disables the problematic Lovense plugin and stubs its network calls.
- Applies Electron `autoplay-policy` and `playsInline`/`muted` fallbacks so videos start without user gesture.
- Ensures Booty Call scenes start on the correct map and coordinates.

### 📝 Notes

- Game data is still copied to a temporary directory and never modified.
- Release binaries are built separately and uploaded to GitHub Releases.

## v0.2.0

### 🎉 Highlights

Modern RPG Maker MZ scene playback is now supported alongside the stable legacy MV path. The launcher handles MZ 1.7.0+ scenes that use PKD_VPlayer, with visible dialogue and speaker names during playback.

### 📥 Downloads

| Platform | Artifact |
|----------|----------|
| macOS (Apple Silicon) | `RPGM Scene Player-0.2.0-arm64.dmg` |
| Linux (ARM64) | `rpgm-scene-player-0.2.0-arm64.tar.gz` |
| Windows (ARM64) | `RPGM Scene Player-0.2.0-arm64-win.zip` |

### ✨ Features

- Adds a dedicated launcher path for modern RPG Maker MZ 1.7.0+ games.
- Supports PKD_VPlayer scene videos with Electron-compatible texture updates.
- Displays MZ dialogue and speaker names in a launcher overlay.
- Advances MZ dialogue with Enter, Space, or mouse click, with automatic fallback progression.
- Adds fullscreen controls and automatic progression for video parts in the built-in preview player.

### 🐛 Bug Fixes

- Fixes black-screen playback for modern MZ scenes caused by an uninitialized renderer size and incompatible video texture handling.
- Preserves the legacy MV launcher path while applying modern compatibility fixes only to eligible MZ games.
- Fixes macOS `.app` game selection, Electron zoom reset, and scene-grid card sizing.
- Excludes problematic scene commands that can interrupt standalone playback, without changing source game data.

### 📝 Notes

- Modern MZ support is selected for RPG Maker 1.7.0+ games; older MV/MZ behavior remains on the legacy launcher.
- Game data is copied to a temporary launch directory and is never modified.
- Release binaries (`release/`) are not included in the repository; they are uploaded separately to GitHub Releases.

## v0.1.0

### 🎉 Highlights

First release of **RPGM Scene Player**, a cross-platform Scene Player for **RPG Maker MV/MZ** games. It scans a game's `data/` JSON files and `movies/` folder, groups videos into scenes, and launches them through the original game engine so that loops, dialogues, and choices work exactly as in the in-game Scene Player.

### 📥 Downloads

| Platform | Artifact |
|----------|----------|
| macOS (Apple Silicon) | `RPGM Scene Player-0.1.0-arm64.dmg` |
| Linux (ARM64) | `rpgm-scene-player-0.1.0-arm64.tar.gz` |
| Windows (ARM64) | `RPGM Scene Player-0.1.0-arm64-win.zip` |

### 📋 Requirements

- Node.js 18+ (only for manual/development builds)
- npm 9+
- `ffmpeg` installed and available in `PATH` (used for thumbnail generation)

### ✨ Features

- Auto-detects games (macOS `.app`, `www/` or `app.nw` folders).
- Parses RPG Maker event commands (`Show Text`, `Show Picture`, `Play Movie`, `YSP_VideoPlayer` script calls).
- Catalogs scenes from `CommonEvents` named `SCN - *` when available.
- Generates thumbnails for each scene using `ffmpeg`.
- React UI with a searchable, categorized scene grid.
- Launches scenes in the original RPG Maker engine for authentic playback.
- Auto-closes the game window when the scene finishes.

### 🐛 Bug Fixes

- Fixed a bug where launching a scene a second time did nothing after the game window auto-closed at the end of the previous scene.

### 📝 Notes

- Game data is never modified by the tool.
- Release binaries (`release/`) are not included in the repository; they are uploaded separately to GitHub Releases.
- Replace the placeholder download links above with the actual GitHub Release URLs before publishing.
