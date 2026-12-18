# ToolCrate

An original, local-first toolbox: everyday file, PDF, image, data and text
tools that run **entirely on the user's device**. No uploads, no sign-up, no
server, works offline. Inspired by the architecture of viral browser-tool
sites — built from scratch, all code in this repo.

## Download

Grab the current release (v0.2.0) from
https://github.com/appcules/toolcrate/releases/tag/v0.2.0 — or via the
Appcules Store at https://appcules.com/#store

- **Windows** — `ToolCrate_0.2.0_x64-setup.exe` (or the `.msi`)
- **macOS** — `ToolCrate_0.2.0_universal.dmg` (Apple Silicon & Intel)
- **Linux** — `.deb`, `.rpm`, or AppImage
- **Android** — `ToolCrate_0.2.0_android.apk` (Android 7.0+, sideload install)
- **iOS** — 🔜 in progress: the same codebase builds for iPhone/iPad, pending
  Apple Developer Program approval.

Desktop builds **auto-update**: once you're on v0.2.0 or later, new versions
arrive in one click.

## Run it (web)

```sh
npm run serve        # python3 -m http.server 1420
# open http://localhost:1420
```

It's a static site — any static host works, or just the Tauri app below.

## Run / build it (Tauri desktop app)

Prerequisite: Rust toolchain (https://rustup.rs) — that's all; the frontend
is static files, no bundler.

```sh
npm install          # pulls @tauri-apps/cli
npm run tauri dev    # desktop app in dev mode
npm run tauri build  # installers in src-tauri/target/release/bundle/
```

The Tauri config (`src-tauri/tauri.conf.json`) points `frontendDist` at the
repo root and sets a restrictive CSP. The app has **no Rust commands and no
network surface** — the webview does everything.

### Mobile (Android today, iOS next)

The same codebase builds for mobile with Tauri:

```sh
npm run tauri android build   # signed APK (release keystore required)
npm run tauri ios build       # once Apple Developer enrollment is complete
```

The Android project lives in `src-tauri/gen/android/` and the shared entry
point is `src-tauri/src/lib.rs`.

## What's inside (34 tools)

- **PDF** — Merge, Split (range or per-page ZIP), Rotate, Images→PDF, Compress
- **Images** — Convert (PNG/JPG/WebP), Resize & Compress, Rotate & Flip, Filters,
  HEIC to JPG (bulk, keeps EXIF photo details), RAW to JPG (camera RAW —
  Sony ARW, Nikon NEF, Canon CR2/CR3, Fujifilm RAF, DNG and more — a
  speed/quality scale from embedded-preview to full RAW develop, keeps
  EXIF photo details; see docs/design-raw-support.md), Passport Photo
  (selfie → country-preset passport photo with compliance guides,
  exact print size and a printable sheet; optional on-device background
  fixing + face auto-position via the bundled on-device model pack —
  works offline on first use, nothing downloaded; see
  docs/design-passport-photo.md)
- **Data** — JSON Formatter, JSON Minifier, CSV→JSON, JSON→CSV, Base64,
  URL codec, Hash Generator (SHA-1/256/384/512), Diff Checker
- **Text** — Word Counter, Case Converter, Password Generator, UUID Generator,
  Timestamp Converter, Color Converter, QR Code Generator
- **Utilities** — Unit Converter, ZIP Creator, Age Calculator, BMI Calculator,
  Percentage Calculator

Libraries (all vendored in `vendor/`, no CDN): pdf-lib (MIT), JSZip (MIT),
qrcode-generator (MIT), and — loaded lazily, only by the HEIC to JPG tool —
heic2any (MIT) with its bundled libheif decoder (LGPL-3.0, shipped
unmodified as a separate file; see `vendor/NOTICE-heic.md` and
`vendor/LICENSE-libheif.txt`) — and, loaded lazily, only by the RAW to JPG
tool's full-develop mode, rawconvert-wasm (MIT) with its bundled LibRaw
decoder (LGPL-2.1 / CDDL-1.0, shipped unmodified as a separate WASM file;
see `vendor/NOTICE-raw.md` and `vendor/LICENSE-libraw-lgpl-2.1.txt`).
The RAW tool's fast preview mode needs no decoder at all.

## Community: bugs, feature requests, discussion

- **Found a bug?** Open an issue and pick the **Bug report** template:
  https://github.com/appcules/toolcrate/issues
- **Want a tool or improvement?** Same place, **Feature request** template.
- **Questions, ideas, tips?** Head to **Discussions**:
  https://github.com/appcules/toolcrate/discussions — and see the **Wiki**
  for guides and FAQs: https://github.com/appcules/toolcrate/wiki

A free GitHub account is all you need to participate. Please don't attach
private files to issues — ToolCrate never uploads your files, and issue
reports shouldn't either.

## Contributing

ToolCrate is source-available, not open source, and we don't accept
outside code contributions — please don't open pull requests; they will
be closed with thanks, to keep licensing and ownership clean (see
**CONTRIBUTING.md**). Bug reports, feature requests, and in-app
feedback are very welcome and do shape releases. Security reports:
support@appcules.com.

## Extending it

See **ADDING_TOOLS.md** — a tool is a single `ToolRegistry.register({...})`
call against a documented contract, designed so that Part 2's AI tool-builder
can generate new tools as drop-in modules.

## Roadmap

- **iOS release** on the App Store / TestFlight once Apple Developer
  enrollment is approved.
- Part 2: AI tool-builder ("describe a tool, get a tool") with a lint/sandbox
  pass that rejects network calls in generated code.
- More tools: PDF→images, OCR (tesseract.js WASM), audio trim (ffmpeg.wasm),
  background removal (local model).

## License

ToolCrate is source-available under the **Business Source License 1.1**
(see `LICENSE`): the source is public and the app is free to use for your
own purposes; it does not permit using ToolCrate, in whole or in part
(including any individual tool or feature), to provide third parties —
free or paid, standalone, bundled, hosted, or embedded — with a product
or service that competes with ToolCrate or any of its tools. Each
version converts to GPL-3.0 four years after its first public release.
It is not an Open Source license.

Versions v0.4.0 and earlier remain under the MIT License. Third-party
libraries vendored in `vendor/` keep their own licenses (see above).
