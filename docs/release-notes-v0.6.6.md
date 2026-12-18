# ToolCrate v0.6.6

## Passport Photo background fix now works offline on first use — model pack bundled

Until now, **Fix background** and **Auto-position** in Passport Photo
needed a one-time 26.8 MiB model-pack download from third-party hosts
(jsDelivr, Hugging Face, GitHub) before they would work. That made a
ToolCrate feature depend on three other companies' uptime, redirects
and CORS headers — and it bit us repeatedly (v0.6.2–v0.6.4 were each
fixing a different layer of that download path).

In v0.6.6 the model pack (ONNX Runtime + MODNet portrait matting +
YuNet face detector) **ships inside ToolCrate**:

- **Works offline on first use** — no download, no consent panel, no
  waiting. Tap "Fix background" and it runs, entirely on your device,
  exactly as before once the pack was cached.
- **Nothing is downloaded at runtime any more.** The app's Content
  Security Policy no longer even allows connections to the old
  download hosts. The pack files are fetched and SHA-256-verified at
  build time and verified again when loaded.
- **Installers are ~27 MiB larger** — that's the trade, and we think
  reliability is worth it. The CLI zip likewise includes the pack;
  `--allow-model-download` is now a deprecated no-op kept so existing
  scripts keep working.
- Third-party licences for the bundled components (MODNet Apache-2.0,
  YuNet MIT, ONNX Runtime MIT) ship in `vendor/passport-model/`
  alongside the models.

Everything else is unchanged: your photo never leaves your device,
and the altered-photo warning still appears when a background is
replaced digitally — some authorities reject altered photos, so
retaking against the specified plain background remains the safest
route where that applies.

## Upgrading

- On v0.2.0 or later (desktop): you'll be offered this update automatically on launch — or click "Check for updates" in the footer any time.
- On v0.1.x: download v0.6.6 manually once — auto-update exists from v0.2.0 onward.
- On Android: if you're on v0.6.1 or later, tap "Check for updates" in the footer and it will offer the APK; on v0.6.0 or earlier, download the APK below once manually.

## Downloads

- Windows — ToolCrate_0.6.6_x64-setup.exe (or the .msi)
- macOS — ToolCrate_0.6.6_universal.dmg (Apple Silicon & Intel)
- Linux — .deb / .rpm / .AppImage
- Android — ToolCrate_0.6.6_android.apk
- CLI — toolcrate-cli-0.6.6.zip (Node 18+, includes the model pack)
