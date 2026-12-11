# Third-party notice — RAW decoding (RAW to JPG tool)

The `raw-to-jpg` tool decodes camera RAW files with **rawconvert-wasm**,
loaded lazily, on demand (the first time a file needs the full-decode
mode). It is never loaded at app start and no network is involved: the
WASM file is served from this repo, and photos never leave the device.

The fast "preview" mode needs no decoder at all — it extracts the JPEG
already embedded inside the RAW file with ToolCrate's own TIFF parser
(`ToolCores["raw-to-jpg"].extractEmbeddedPreview`).

## rawconvert-wasm 0.1.1

- Project: https://github.com/anthonygreco/rawconvert-wasm
- License: **MIT** — Copyright (c) 2026 Anthony Greco; full text in
  `vendor/rawconvert/LICENSE-rawconvert-wasm.txt`.
- Files shipped, **unmodified** from the npm package `rawconvert-wasm@0.1.1`:
  `vendor/rawconvert/rawconvert-core.js` (109,893 bytes) and
  `vendor/rawconvert/rawconvert-core.wasm` (1,052,545 bytes).
  The glue script exposes the global `window.createRawConvertCore`
  in the browser; the CLI loads the same file under Node.

## LibRaw (statically linked inside rawconvert-core.wasm)

- Project: https://www.libraw.org/ — LibRaw 0.22.1
- License: **LGPL-2.1 or CDDL-1.0, at the recipient's choice** (see
  https://github.com/LibRaw/LibRaw/blob/master/COPYRIGHT). ToolCrate
  elects the CDDL-1.0 for the WASM static link (file-level copyleft on
  LibRaw source modifications only, no relinking requirement), and
  ships the LGPL-2.1 text in `vendor/LICENSE-libraw-lgpl-2.1.txt`
  alongside it. The LibRaw source is unmodified except for build
  configuration (Emscripten flags), per the rawconvert-wasm build.
- LibRaw also statically links Little CMS 2 (MIT-licensed).
- Shipped unmodified as a separate WASM file, loaded dynamically at
  runtime. This is an approved exception to ToolCrate's
  MIT/Apache/BSD-only vendoring rule, in the same pattern as the
  libheif exception for the HEIC to JPG tool (Issue #3).
  **Approved by Anand Dec 12, 2026 — ToolCrate only (BSL 1.1).**
  The approval covers LibRaw 0.22.1 via rawconvert-wasm 0.1.1
  under the CDDL-1.0 election above. It does **not** extend to
  DocCrate: DocCrate is closed source, so no LGPL/CDDL code
  (no LibRaw, no rawconvert-wasm) goes into DocCrate — DocCrate
  gets the preview extractor only.
