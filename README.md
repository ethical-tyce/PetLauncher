# Pet Launcher

A standalone Tauri launcher for Codex-style desktop pets. The app starts with only the pet visible. The pet rests between activities, occasionally jumps or studies on its laptop, and reacts when the cursor comes near.

## Run in development

```powershell
npm.cmd install
npm.cmd run tauri:dev
```

The first native build can take about a minute while Rust compiles the Tauri dependencies. Later launches are much faster.

## Build the Windows app

```powershell
npm.cmd run tauri:build
```

Tauri writes the executable and installer bundles under `src-tauri\target\release`.

## Controls

- Drag the pet to move it.
- Resize it from any corner, down to 30%.
- Click it to wave.
- After hiding the launcher, use the Pet Launcher system-tray icon to reopen or quit the app.
- Use **Make pet work** to trigger a 5-6 minute laptop study cycle immediately.
- Choose how often automatic focus moments happen in the launcher.
