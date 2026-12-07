# Design: HEIC → JPG bulk converter for ToolCrate

Status: **Approved Dec 5, 2026 — all three recommendations approved by Anand**
(1. LGPL libheif exception, 2. EXIF preservation default ON, 3. JPG only in v1).
Implementation note: EXIF is extracted directly from the HEIC container by a
small built-in TIFF parser instead of piexifjs, which can only read JPEG —
the design intent (preserve the original EXIF, Orientation patched to 1) is
unchanged.
Requested: Dec 5, 2026, from the WhatsApp thread (Hanmantha Reddy: "Bulk
conversion .heic to .jpg would be a great app to have"). The workarounds
shared in that thread are macOS-only Terminal commands (`sips`) — useless
on Windows/Android and intimidating for non-technical users. ToolCrate
already promises exactly this kind of tool: local, offline, no uploads.

---

## 1. The tool

| Field | Value |
|---|---|
| id | `heic-to-jpg` |
| Name | **HEIC to JPG** |
| Category | Images |
| Icon | 📸 |
| Description | "Convert iPhone HEIC photos to JPG in bulk — right on your device." |
| Keywords | `heic heif jpg jpeg convert iphone photo bulk` |

A **dedicated** tool, not an extension of Image Converter: the input
format needs a special decoder (below), and the UX is batch-first, while
Image Converter is single-file. Image Converter gets a one-line pointer
("Have HEIC files? Use HEIC to JPG") — no other change to it.

## 2. User flow

```
┌────────────────────────────────────────────────┐
│ Drop .heic / .heif files here, or click        │
│ (multiple files, hundreds is fine)             │
│ • IMG_1042.heic (2.1 MB)                       │
│ • IMG_1043.heic (1.8 MB)                       │
│                                                │
│ Quality [ 92 ] %   ☑ Keep photo details        │
│                    (date taken, camera, place) │
│ [ Convert all ]  [ Cancel ]                   │
│                                                │
│ Progress: converting 3 of 120…                 │
│ ✓ IMG_1042.jpg   1.9 MB   [Download]           │
│ ✓ IMG_1043.jpg   1.6 MB   [Download]           │
│ ✗ IMG_1044.heic  Couldn't read this file       │
│ [ Download all as ZIP ]                        │
└────────────────────────────────────────────────┘
```

- Files are processed **one at a time, sequentially** — a 300-photo batch
  must not blow up memory on a phone. Each canvas / object URL is released
  as soon as its file is done.
- One bad file never aborts the batch; it is marked ✗ with a plain reason
  and the rest continue.
- **Cancel** stops after the file currently converting; finished files
  stay downloadable.
- Output name = input name with `.jpg` (`IMG_1042.heic` → `IMG_1042.jpg`);
  name collisions get `-1`, `-2`, …
- **Download all as ZIP** reuses the already-vendored JSZip — the same
  pattern Split PDF and ZIP Creator already use.

## 3. The hard part: decoding HEIC

HEIC is not a normal web format. Chrome, Edge and Firefox — on Windows,
Linux and Android — **cannot decode it at all**: no `<img>`, no Canvas.
Only Safari (via macOS/iOS itself) can. That is why the existing Canvas
image tools silently fail on HEIC for most users.

Two-tier strategy, both fully offline:

1. **Native first.** Try `createImageBitmap(file)`. Where the OS/browser
   can decode HEIC (Safari), this is free, fast and perfect.
2. **Vendored WASM fallback.** If native decoding fails, lazy-load a
   locally bundled libheif WASM decoder (the heic2any / heic-decode
   family), decode to pixels, draw to Canvas, encode
   `canvas.toBlob("image/jpeg", quality)`.
   - Loaded **only** when a HEIC file actually needs it — never at app
     start, never for other tools. No CDN, no network, ever.
   - Cost: roughly +1.5–2 MB in the install package (desktop installers
     are ~3 MB today; the Android APK is 17.8 MB). Lazy loading means
     zero cost to startup or to the other 28 tools.

### ⚠️ Licensing decision (needs your explicit OK)

ToolCrate's own rule (`ADDING_TOOLS.md`) is vendored libraries must be
MIT/Apache/BSD. **libheif is LGPL-3.0** — there is no permissively
licensed HEIC decoder in existence (HEIC is patent-encumbered; libheif
is the one everyone ships). Practical position:

- libheif ships as a **separate, unmodified** `.js`/`.wasm` file in
  `vendor/`, loaded dynamically at runtime — it is not linked into or
  mixed with ToolCrate's BSL-licensed code, and its license + notice ship in
  `vendor/LICENSE-libheif.txt`. This is the standard LGPL posture for a
  web bundle and does not change ToolCrate's own BSL 1.1 license (MIT before v0.5.0).
- Alternatives considered and rejected for v1:
  - *Native-only* — the tool would simply not work for Windows/Android
    users, who are most of the people asking.
  - *Per-OS native decoding in the Tauri/Rust shell* (`sips` on macOS,
    Windows codecs, Android `ImageDecoder`) — three implementations,
    and the plain-web build gets nothing.
  - *Any server* — violates ToolCrate's core promise.

**Decision 1: approve the LGPL libheif exception (as a separate
vendored file), or ship native-only?** Recommendation: approve.

## 4. Orientation & metadata

- **Orientation is always baked into the pixels** (an iPhone portrait
  photo must come out upright everywhere), using the EXIF orientation
  value before any metadata handling.
- Canvas re-encoding otherwise **strips all EXIF**. The `sips` command
  in the thread preserves it, and people converting family photos expect
  "date taken" to survive in their photo library. Design: copy the
  original EXIF into the JPG with **piexifjs (MIT)**, with Orientation
  rewritten to 1 (it's already applied). Controlled by the
  "Keep photo details" checkbox — **default ON**, with a note that
  location is included when it's on, so turning it off is the privacy
  path.
- Honest limitation: a downloaded file's *filesystem* date is the
  download date — browsers cannot set it. Only the embedded EXIF date
  is preserved.

**Decision 2: EXIF copy default ON (piexifjs, MIT), as above?**
Recommendation: yes.

## 5. Scope

**In v1:** `.heic` / `.heif` input (detected by extension *and* by the
file's `ftyp` brand bytes — Windows often reports no useful MIME type);
JPG output; multi-image HEIC files convert their primary image only;
quality setting (default 92%).

**Decision 3: JPG only, or offer PNG too?** The request is explicitly
JPG; PNG from a photo is huge. Recommendation: JPG only in v1.

**Out of scope v1:** JPG → HEIC encoding (no viable local encoder);
folder-tree recursion / preserving folder structure in the ZIP; Live
Photo `.mov` sidecars (ignored); any editing.

## 6. Implementation plan (once approved)

Contract-conformant — one `ToolRegistry.register({...})` call, no core
changes:

| File | Change |
|---|---|
| `tools/tools-image.js` | New `heic-to-jpg` register block; decoder loader + batch logic live inside the same IIFE |
| `vendor/libheif/` | New: decoder js/wasm + `LICENSE-libheif.txt`; **no** `<script>` tag in `index.html` — injected on demand by the tool |
| `vendor/piexif.min.js` | New (only if Decision 2 = yes); also lazy-loaded |
| `tests/data/` | One small real `.heic` fixture (committed binary — a HEIC file can't be generated by the existing canvas-based fixture script) |
| `tests/e2e.js` | New cases: single conversion (dimensions + non-blank pixels), batch of 3, ZIP contents, EXIF-orientation photo comes out upright, corrupt file errors without aborting the batch, forced-WASM path (flag to skip native so CI exercises the fallback) |
| `README.md` | Tool count 28 → 29, tool list |

## 7. Risks

- **Very large batches on low-end Android** — mitigated by sequential
  processing + per-file release; progress + cancel keep it usable.
- **Decoder size regression on the APK** — noted above; lazy file, but
  it does ship in the package.
- **Odd HEIC variants** (10-bit HDR, gain maps) — v1 outputs a normal
  8-bit JPG of the primary image; HDR tone mapping is not attempted.

---

### Decisions needed from Anand

1. **LGPL libheif** vendored WASM exception — approve / native-only?
2. **EXIF preservation** default ON via piexifjs — approve / strip all?
3. **JPG only** in v1 — approve / add PNG option?

On approval of all three, build proceeds on a branch, e2e suite must
pass (existing 31 + new cases), and the release is proposed — not
shipped — for your go-ahead, same as previous ToolCrate releases.
