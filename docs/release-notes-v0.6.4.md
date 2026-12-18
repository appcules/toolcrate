# ToolCrate v0.6.4

## Passport Photo background fix: model actually runs now

- **Fix background: ONNX Runtime unblocked** — in v0.6.3 the model pack finally downloaded completely, but background fixing then failed with "no available backend found": the app's Content Security Policy didn't allow the runtime to load its glue module and WASM engine from the in-memory (blob:) URLs it creates. `blob:` is now allowed in `script-src` (glue module) and `connect-src` (WASM fetch), matching the existing `worker-src` allowance.
- **Verified under the real CSP** — a new end-to-end test serves the app with the exact shipped Content Security Policy and runs Fix Background with the real model pack, so this whole class of failure (download hosts, redirect CORS, blob module/WASM loading) is caught before release.

Once the pack is downloaded it is cached for offline use, and Fix background replaces the background — chair, wall, everything that isn't you — with your preset's required colour, entirely on-device.

## Upgrading

- On v0.2.0 or later (desktop): you'll be offered this update automatically on launch — or click "Check for updates" in the footer any time.
- On v0.1.x: download v0.6.4 manually once — auto-update exists from v0.2.0 onward.
- On Android: if you're on v0.6.1 or later, tap "Check for updates" in the footer and it will offer the APK; on v0.6.0 or earlier, download the APK below once manually.

## Downloads

- Windows — ToolCrate_0.6.4_x64-setup.exe (or the .msi)
- macOS — ToolCrate_0.6.4_universal.dmg (Apple Silicon & Intel)
- Linux — ToolCrate_0.6.4_amd64.deb, ToolCrate-0.6.4-1.x86_64.rpm, ToolCrate_0.6.4_amd64.AppImage
- Android — ToolCrate_0.6.4_android.apk (Android 7.0+, sideload install)
- CLI — toolcrate-cli-0.6.4.zip (Node 18+, no npm install)
- Updater artifacts — latest.json plus the signed .sig files for the desktop auto-updater

Full changelog and source: https://github.com/appcules/toolcrate
