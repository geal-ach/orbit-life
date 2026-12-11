# Orbit Life

[한국어 안내](README.ko.md)

Orbit Life is a small monochrome pixel-art desktop companion for Windows. A quiet retro window floats on the desktop: a pixel moon sits at the center, three tilted orbit rings carry the tools, and the clock stays fixed in the lower-left corner.

![Orbit Life screenshot](docs/screenshot.png)

## Features

- **Clock and mini calendar** with multiple D-days and one alarm
- **Timer** with presets and custom minutes/seconds
- **Stopwatch** with laps
- **Pomodoro timer** with configurable focus and break lengths
- **Notes** with folders, search, pinning, trash, rich-text editing, images, and export
- **To-do list** beside the notes
- **Tray residency** and configurable global shortcuts
  - `Ctrl+Space`: show or hide Orbit Life
  - `Ctrl+Shift+Space`: open a quick memo
- **Korean and English interface**
- Customizable pixel satellite icons, font size, orbit motion, shooting stars, sound, always-on-top, and launch-at-startup settings
- Local-only data with rotating backups and JSON backup export

Orbit Life does not require an account and does not send note data to a server. On Windows, both builds share the same local data file at `%APPDATA%\orbit-life\orbit-data.json`, with up to three rotating backup files beside it, so notes and settings carry over between the Electron and Tauri versions.

## Downloads: Electron and Tauri builds

GitHub Releases provide two Windows installers with the same features:

- **Tauri build** (`Orbit-Life-Tauri-...-x64-setup.exe`): the lightweight build. It uses the Windows WebView2 runtime instead of bundling a browser engine.
- **Electron build** (`Orbit-Life-Electron-...-x64-setup.exe`): the original build, with Chromium and Node bundled in.

Both builds read and write the same `%APPDATA%\orbit-life\orbit-data.json` file. Install only one for everyday use, or switch between them without moving your notes. The installers are unsigned, so Windows SmartScreen may ask for confirmation on first run.

## Development

Requirements:

- Node.js and npm
- Rust stable and the Tauri prerequisites for the Tauri build
- Windows for the packaged installers and full tray/global-shortcut behavior

Install frontend dependencies:

```powershell
npm ci
```

Run the Electron build during development:

```powershell
npm run dev:electron
```

Run the Tauri build during development:

```powershell
npm run dev:tauri
```

Build the shared renderer only:

```powershell
npm run build
```

Build the Windows installers:

```powershell
npm run dist:electron
npm run dist:tauri
```

The Electron installer is written to `release/`. The Tauri installer is written to `src-tauri/target/release/bundle/nsis/`. Pushing a `v*` tag also builds both installers on GitHub Actions and uploads them to the matching GitHub Release.

## Project structure

```text
electron/       Electron main process and preload bridge
src-tauri/      Tauri Rust backend and bundle configuration
src/            Shared renderer UI, styles, font loading, and Tauri bridge
public/assets/  Moon, gear, satellite icons, starfield, and bundled font
assets/         Windows application and tray icons
docs/           Repository images
licenses/       Third-party license texts
```

## Privacy and data safety

- No account, analytics, advertising, or network features are built into the app.
- Note images are stored inside the local data file as data URLs, so very large images can make that file grow quickly.
- Data writes use a temporary file followed by replacement, and the previous data files are rotated as `.bak1`, `.bak2`, and `.bak3`.

## License and credits

See [LICENSE](LICENSE) for the project license and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the bundled font and icon credits.
