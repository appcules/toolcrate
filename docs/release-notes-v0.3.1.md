# ToolCrate v0.3.1

## The updater is visible now 🔄

You told us the updater was invisible — no version number on screen, no way
to check for updates yourself, and if the automatic check hiccuped it failed
in silence. Fair criticism. Now it isn't invisible:

- **Your version is on screen:** the footer at the bottom of the app now
  shows the version you're running (e.g. "ToolCrate v0.3.1").
- **"Check for updates" button:** right there in the footer, any time you
  want it — no more waiting and hoping the app checks on its own.
- **It always answers:** a manual check now tells you the outcome every
  time — an update is available, you're up to date, or the check couldn't
  go through (with a plain-language nudge to check your connection and try
  again). The automatic launch check still stays quiet unless there's
  actually something to install.
- **Android gets a check too:** the Android app has no built-in updater,
  so its "Check for updates" button now looks up the latest release
  itself. If there's a newer version, it offers to download the new APK
  in your browser — you tap the downloaded file and the Android installer
  updates ToolCrate in place. True to the local-first promise, this is
  **manual only**: the Android app never checks on launch and never
  makes a network request in the background — the one and only call
  happens when you tap the button.

No new tools in this one — ToolCrate still has **29 tools**, all running
100% locally and offline.

## Upgrading

- **On v0.2.0 or later (including v0.3.0):** you'll be offered this update
  automatically on launch — and from now on you can also just click
  "Check for updates" in the footer.
- **On v0.1.x:** download v0.3.1 manually once — auto-update exists from
  v0.2.0 onward, so this is the last manual download you'll need.
- **On Android:** open ToolCrate and tap "Check for updates" in the
  footer — if v0.3.1 is newer than what you have, it will offer the APK
  download right there. (On v0.3.0 the button can't check yet, so this
  one is a manual download from the link below — the last one.)

## Downloads

- **Windows** — `ToolCrate_0.3.1_x64-setup.exe` (or the `.msi`)
- **macOS** — `ToolCrate_0.3.1_universal.dmg` (Apple Silicon & Intel)
- **Linux** — `ToolCrate_0.3.1_amd64.deb`, `ToolCrate-0.3.1-1.x86_64.rpm`,
  `ToolCrate_0.3.1_amd64.AppImage`
- **Android** — `ToolCrate_0.3.1_android.apk` (Android 7.0+, sideload install)
- Updater artifacts — `latest.json` plus the signed `.sig` files for the
  desktop auto-updater

Full changelog and source: https://github.com/appcules/toolcrate
