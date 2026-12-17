# ToolCrate v0.6.1

## Take your passport selfie with the camera, plus Android fixes

- **Passport Photo: "Take selfie"** — if your device has a camera, capture your selfie right in the tool: live preview with the crown/chin/eye compliance guides for your chosen country, one tap to capture, then the same crop, background-fix and exact-size export as an uploaded photo. The preview is mirrored like a mirror; the captured photo is not. The camera stops the moment you capture, cancel, or leave the tool, and the photo never leaves your device. No camera, or permission denied? The file-upload path works exactly as before.
- **Android: footer no longer hides under the navigation bar** — the "Check for updates" button was overlapped by Android's system navigation icons on edge-to-edge devices. The footer (and top bar) now respect the safe-area insets, and the update button is a bigger tap target.
- **Android: "Check for updates" actually works now** — it was fetching the version record from GitHub, whose release downloads send no CORS header, so Android's WebView always blocked it. The check now reads a small CORS-enabled record from licenses.appcules.com and offers the APK download in your browser as before. Note: Android installs on v0.6.0 or earlier still have the broken check, so download this APK once manually — after that, in-app update checks work.

## Upgrading

- On v0.2.0 or later (desktop): you'll be offered this update automatically on launch — or click "Check for updates" in the footer any time.
- On v0.1.x: download v0.6.1 manually once — auto-update exists from v0.2.0 onward.
- On Android: download the v0.6.1 APK below and install it over your current version (the in-app check in ≤0.6.0 is the bug this release fixes). From v0.6.1 on, tap "Check for updates" in the footer and it will offer newer APKs right there.

## Downloads

- Windows — ToolCrate_0.6.1_x64-setup.exe (or the .msi)
- macOS — ToolCrate_0.6.1_universal.dmg (Apple Silicon & Intel)
- Linux — ToolCrate_0.6.1_amd64.deb, ToolCrate-0.6.1-1.x86_64.rpm, ToolCrate_0.6.1_amd64.AppImage
- Android — ToolCrate_0.6.1_android.apk (Android 7.0+, sideload install)
- CLI — toolcrate-cli-0.6.1.zip (Node 18+, no npm install)
- Updater artifacts — latest.json plus the signed .sig files for the desktop auto-updater

Full changelog and source: https://github.com/appcules/toolcrate
