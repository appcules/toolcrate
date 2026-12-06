# Third-party notice — HEIC decoding (HEIC to JPG tool)

The `heic-to-jpg` tool loads `vendor/heic2any.min.js` **lazily, on demand**
(injected as a `<script>` tag the first time a HEIC file needs the software
decoder). It is never loaded at app start and no network is involved.

## heic2any 0.0.4

- Project: https://github.com/alexcorvi/heic2any
- License: **MIT** — Copyright (c) 2020 Alex Corvi
- File shipped: `dist/heic2any.min.js` from the npm package `heic2any@0.0.4`,
  **unmodified** (1,351,840 bytes). Exposes the global `window.heic2any`.
- heic2any also contains code Copyright (c) 2017 Yahoo Inc. (MIT), noted in
  the upstream `LICENSE.md`.

## libheif (bundled inside heic2any)

- Project: https://github.com/strukturag/libheif — HEIF/HEIC decoder by
  struktur AG (Dirk Farin et al.)
- License: **LGPL-3.0** — full text and attribution in
  `vendor/LICENSE-libheif.txt` (same directory as this file).
- Shipped unmodified, as part of the separate heic2any file above, and
  loaded dynamically at runtime. This is an approved exception to
  ToolCrate's MIT/Apache/BSD-only vendoring rule (Issue #3, approved
  Dec 5, 2026).
