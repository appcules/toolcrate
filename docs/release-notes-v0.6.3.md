# ToolCrate v0.6.3

## Passport Photo background fix: last model file downloads now

- **Fix background: YuNet download unblocked** — v0.6.2 fixed the model-pack download for ONNX Runtime and MODNet, but the last file (the YuNet face detector) still failed with "Failed to fetch" on Windows and Android: its github.com raw URL redirects without the CORS header browsers require, so the WebView blocked it. YuNet now downloads from the direct media URL (same pinned file, SHA-256 verified as before).
- **Download resumes** — pack files already downloaded and verified are reused, so if you tried in v0.6.2 you only fetch the small remaining file, not the whole 26.8 MiB again. The consent prompt shows the remaining size.
- A network audit test now checks every pack URL's redirect chain for browser-usable CORS headers, plus size and SHA-256, so this class of failure is caught before release.

Once the pack is complete it is cached for offline use, and Fix background replaces the background — chair, wall, everything that isn't you — with your preset's required colour, entirely on-device.

## Upgrading

- On v0.2.0 or later (desktop): you'll be offered this update automatically on launch — or click "Check for updates" in the footer any time.
- On v0.1.x: download v0.6.3 manually once — auto-update exists from v0.2.0 onward.
- On Android: if you're on v0.6.1 or later, tap "Check for updates" in the footer and it will offer the APK; on v0.6.0 or earlier, download the APK below once manually.

## Downloads

- Windows — ToolCrate_0.6.3_x64-setup.exe (or the .msi)
- macOS — ToolCrate_0.6.3_universal.dmg (Apple Silicon & Intel)
- Linux — ToolCrate_0.6.3_amd64.deb, ToolCrate-0.6.3-1.x86_64.rpm, ToolCrate_0.6.3_amd64.AppImage
- Android — ToolCrate_0.6.3_android.apk (Android 7.0+, sideload install)
- CLI — toolcrate-cli-0.6.3.zip (Node 18+, no npm install)
- Updater artifacts — latest.json plus the signed .sig files for the desktop auto-updater

Full changelog and source: https://github.com/appcules/toolcrate
