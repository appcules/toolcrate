# ToolCrate v0.6.2

## Passport Photo background fix actually downloads its model now

- **Fix background: model-pack download unblocked** — in v0.6.0/v0.6.1, tapping "Download & continue" for the 26.8 MiB background-fix model pack did nothing and then failed: the app's Content Security Policy didn't allow connections to the download hosts (jsDelivr, Hugging Face, GitHub media), so the WebView blocked the very first fetch. Those hosts (including the redirect targets) are now allowed, and a regression test asserts every model-pack host stays in the CSP. Once downloaded and verified, the pack is cached for offline use as before, and the background — chair, wall, everything that isn't you — is replaced with your preset's required colour on-device.
- **Clearer download errors** — if a model-pack download ever fails, the message now names the file and the host it couldn't reach, instead of a generic failure.

## Upgrading

- On v0.2.0 or later (desktop): you'll be offered this update automatically on launch — or click "Check for updates" in the footer any time.
- On v0.1.x: download v0.6.2 manually once — auto-update exists from v0.2.0 onward.
- On Android: if you're on v0.6.1, tap "Check for updates" in the footer and it will offer the APK; on v0.6.0 or earlier, download the APK below once manually.

## Downloads

- Windows — ToolCrate_0.6.2_x64-setup.exe (or the .msi)
- macOS — ToolCrate_0.6.2_universal.dmg (Apple Silicon & Intel)
- Linux — ToolCrate_0.6.2_amd64.deb, ToolCrate-0.6.2-1.x86_64.rpm, ToolCrate_0.6.2_amd64.AppImage
- Android — ToolCrate_0.6.2_android.apk (Android 7.0+, sideload install)
- CLI — toolcrate-cli-0.6.2.zip (Node 18+, no npm install)
- Updater artifacts — latest.json plus the signed .sig files for the desktop auto-updater

Full changelog and source: https://github.com/appcules/toolcrate
