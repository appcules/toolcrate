# ToolCrate v0.5.0

## Camera RAW photos, an MCP server, and Markdown in both directions 📸

Three big additions since v0.4.0 — ToolCrate now has **33 tools**, all still
running 100% locally and offline.

- **RAW to JPG — camera photos finally work.** Drop in a RAW file from
  your camera — Sony ARW, Nikon NEF, Canon CR2/CR3, Fujifilm RAF,
  Olympus/OM ORF, Panasonic RW2, Pentax PEF, or Adobe DNG — and get a
  JPG back. Four speeds to choose from: **Preview** pulls the JPEG your
  camera already embedded in the file (near-instant), **Fast** develops
  at quarter size, **Balanced** at half size, and **Full** develops every
  sensor pixel. Preview is instant because it never demosaics anything;
  Full is the one to pick when quality matters most. Batch mode, ZIP
  output, and `--out-dir` work the same as the HEIC tool.
- **MCP server — give your AI agent local hands.** `toolcrate mcp`
  exposes all 33 tools over stdio JSON-RPC, so a Claude Code or other
  MCP client can ask ToolCrate to do the file work — still entirely on
  your device, in folders you allow. Off by default; nothing phones
  home.
- **Markdown to PDF and PDF to Markdown.** Write Markdown, get a clean
  PDF; or drop in a PDF and get its text back as Markdown, layout
  reconstructed.

Also in this release: the updater's end-to-end tests no longer hardcode
versions, so they can't silently rot the way they did at v0.4.0.

## A note on the license

From v0.5.0 onward, ToolCrate is source-available under the **Business
Source License 1.1** (Licensor: XonaDallas Inc. / Appcules) — free for
your own use, including commercial use of the app itself, but not for
building a competing file-toolbox product or service. Each release
converts to GPL-3.0 four years after its release date. **v0.4.0 and
earlier remain MIT, irrevocably.** The RAW decoder (LibRaw, via
rawconvert-wasm) ships as a separate, unmodified WASM file under its
own license, as noted in `vendor/NOTICE-raw.md`.

## Upgrading

- **On v0.2.0 or later:** you'll be offered this update automatically
  on launch — or click "Check for updates" in the footer any time.
- **On v0.1.x:** download v0.5.0 manually once — auto-update exists
  from v0.2.0 onward.
- **On Android:** open ToolCrate and tap "Check for updates" in the
  footer — if v0.5.0 is newer than what you have, it will offer the APK
  download right there.

## Downloads

- **Windows** — `ToolCrate_0.5.0_x64-setup.exe` (or the `.msi`)
- **macOS** — `ToolCrate_0.5.0_universal.dmg` (Apple Silicon & Intel)
- **Linux** — `ToolCrate_0.5.0_amd64.deb`, `ToolCrate-0.5.0-1.x86_64.rpm`,
  `ToolCrate_0.5.0_amd64.AppImage`
- **Android** — `ToolCrate_0.5.0_android.apk` (Android 7.0+, sideload install)
- **CLI** — `toolcrate-cli-0.5.0.zip` (Node 18+, no npm install)
- Updater artifacts — `latest.json` plus the signed `.sig` files for the
  desktop auto-updater

Full changelog and source: https://github.com/appcules/toolcrate
