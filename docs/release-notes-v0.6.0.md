# ToolCrate v0.6.0

## Passport Photo, plus in-app feedback

ToolCrate now has 34 tools, all still running 100% locally and offline.

- **Passport Photo** — make a compliant passport-size photo from a selfie, entirely on your device. Pick your country/document: 10 presets verified against official guidance (US; India passport, OCI and visa as separate presets; UK; Germany; France; Canada; China; Australia). Drag and zoom with crown/chin/eye-line compliance overlays, or let face detection auto-position you. Export at the exact size, 300 DPI (JPG/PNG, with India's OCI/visa file-size limits handled), and optionally get a printable 4×6/A4 sheet with cut guides, plus a country-aware note on how to print it.
- **Optional background fixing** — if your selfie background is the wrong colour or cluttered, ToolCrate can replace it with the preset's required colour, on-device. This needs a one-time opt-in model download (26.8 MiB, SHA-256-verified, then fully offline); nothing is downloaded without your consent, and the installer size is unchanged. Note: some authorities reject photos with replaced backgrounds, so the tool warns you to check your preset's rules — Canada and France require a commercial photographer, and the tool says so.
- **In-app feedback** — a feedback form in the app (footer) for bug reports and ideas. You see the exact payload before anything is sent; it files a public GitHub issue on the ToolCrate repo (no email address is collected), and queues offline if you have no connection.

Passport Photo works in the GUI, the CLI (`toolcrate passport-photo selfie.jpg --country us -o passport.jpg`) and over MCP, like every other tool.

## Upgrading

- On v0.2.0 or later: you'll be offered this update automatically on launch — or click "Check for updates" in the footer any time.
- On v0.1.x: download v0.6.0 manually once — auto-update exists from v0.2.0 onward.
- On Android: open ToolCrate and tap "Check for updates" in the footer — if v0.6.0 is newer than what you have, it will offer the APK download right there.

## Downloads

- Windows — ToolCrate_0.6.0_x64-setup.exe (or the .msi)
- macOS — ToolCrate_0.6.0_universal.dmg (Apple Silicon & Intel)
- Linux — ToolCrate_0.6.0_amd64.deb, ToolCrate-0.6.0-1.x86_64.rpm, ToolCrate_0.6.0_amd64.AppImage
- Android — ToolCrate_0.6.0_android.apk (Android 7.0+, sideload install)
- CLI — toolcrate-cli-0.6.0.zip (Node 18+, no npm install)
- Updater artifacts — latest.json plus the signed .sig files for the desktop auto-updater

Full changelog and source: https://github.com/appcules/toolcrate
