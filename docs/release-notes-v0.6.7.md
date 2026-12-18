# ToolCrate v0.6.7

## Android update check fixed; Vietnam Passport Photo presets

- **Android "Check for updates" now opens the APK download** (#23).
  The app's opener permission had no URL scope, so Android rejected
  every download link and showed "Couldn't open the download in your
  browser." The permission is now scoped to ToolCrate release
  downloads on GitHub, with a fallback that shows the exact APK link.
- **Passport Photo: Vietnam passport and Vietnam e-visa presets.**
  Both 40×60 mm (4×6 cm), 472×709 px at 300 dpi, plain white
  background, no glasses. E-visa exports JPG under the 2 MB upload
  cap automatically. Vietnam publishes no official head-height
  figure, so the crown/chin guides are labelled ICAO-typical
  guidance, not an official rule. Edited photos are refused for
  Vietnam passport applications — the altered-photo warning applies.

## Upgrading — please read (Android)

- **Android on v0.6.6 or earlier cannot self-update** because of the
  bug above: download the v0.6.7 APK below manually once and install
  it. From v0.6.7 onward, in-app "Check for updates" works.
- Desktop on v0.2.0 or later: offered automatically, or click
  "Check for updates" in the footer.
- On v0.1.x: download manually once.

## Downloads

- Windows — ToolCrate_0.6.7_x64-setup.exe (or the .msi)
- macOS — ToolCrate_0.6.7_universal.dmg (Apple Silicon & Intel)
- Linux — .deb / .rpm / .AppImage
- Android — ToolCrate_0.6.7_android.apk
- CLI — toolcrate-cli-0.6.7.zip (Node 18+, includes the model pack)
