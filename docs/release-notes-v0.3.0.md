# ToolCrate v0.3.0

## New: HEIC to JPG converter 📸

Your iPhone photos are HEIC — and every "free" online converter wants you to
upload them to a stranger's server to turn them into JPGs. ToolCrate now
converts them **entirely on your device**. No uploads, no account, no
tracking — your photos never leave your machine. Take your data back.

- **Bulk-first:** drop in hundreds of .heic/.heif files at once, convert
  them all, download them one by one or all together as a ZIP.
- **Photos come out right:** EXIF orientation is applied so portrait shots
  are upright, and "Keep photo details" (on by default) preserves the
  original date taken and camera metadata — turn it off for a clean,
  metadata-free JPG.
- **You control quality:** JPG quality setting, per-file progress with
  Cancel, and one bad file never stops the rest of the batch.
- Works on Windows, macOS, Linux and Android — including browsers and
  systems with no native HEIC support, thanks to a bundled decoder that
  loads only when you use this tool.

ToolCrate now has **29 tools**, all running 100% locally and offline.

## Notes

- The HEIC decoder adds about **1.35 MB** to the install size. It is
  loaded lazily — only when you open the HEIC tool — so startup and the
  other 28 tools are unaffected.
- The decoder is libheif (via heic2any), shipped as a separate,
  unmodified file under its LGPL-3.0 license — see
  `vendor/NOTICE-heic.md` in the source repo. ToolCrate itself remains
  MIT-licensed.
- **Upgrading:** if you're on v0.2.0 or later, ToolCrate will offer this
  update automatically on launch (one click, then restart). On v0.1.x,
  download v0.3.0 manually once — auto-update exists from v0.2.0 onward.

## Downloads

- **Windows** — `ToolCrate_0.3.0_x64-setup.exe` (or the `.msi`)
- **macOS** — `ToolCrate_0.3.0_universal.dmg` (Apple Silicon & Intel)
- **Linux** — `ToolCrate_0.3.0_amd64.deb`, `ToolCrate-0.3.0-1.x86_64.rpm`,
  `ToolCrate_0.3.0_amd64.AppImage`
- **Android** — `ToolCrate_0.3.0_android.apk` (Android 7.0+, sideload install)
- Updater artifacts — `latest.json` plus the signed `.sig` files for the
  desktop auto-updater

Full changelog and source: https://github.com/appcules/toolcrate
