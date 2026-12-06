# Third-party notice — CLI image codecs (Issue #5, Wave 3)

The command-line front-end has no browser Canvas, so its raster backend
(`cli/raster.js`) uses the pure-JS codecs below. They ship **only in the
CLI package** — the GUI keeps using the browser's own image stack — and
each is vendored unmodified from its npm package, license included.

## pngjs 7.0.0 — `vendor/pngjs/`

- Project: https://github.com/pngjs/pngjs
- License: **MIT** — see `vendor/pngjs/LICENSE`.
- Role: PNG decode/encode for the CLI image tools.

## jpeg-js 0.4.4 — `vendor/jpeg-js/`

- Project: https://github.com/jpeg-js/jpeg-js
- License: **BSD-3-Clause** — see `vendor/jpeg-js/LICENSE`.
- Role: JPEG decode/encode for the CLI image tools.
- Note: its encoder's quality scale is not Chrome's — at the same nominal
  quality a CLI-encoded JPEG is typically larger than the browser's,
  though the pixels agree to within ±1 per channel on the test fixtures.

## libheif-js 1.23.5 — `vendor/libheif/`

- Project: https://github.com/catdad-experiments/libheif-js (packaging of
  strukturag/libheif for JavaScript/WebAssembly)
- License: **LGPL-3.0** — see `vendor/libheif/LICENSE`.
- Role: HEIC decoding for the CLI's `heic-to-jpg`, the same role libheif
  plays inside the GUI's heic2any decoder. Shipped unmodified, as a
  separate directory, loaded only when a HEIC file is converted. This is
  the same approved exception to ToolCrate's MIT/Apache/BSD-only
  vendoring rule as the GUI's libheif (Issue #3, approved Dec 5, 2026);
  see `vendor/NOTICE-heic.md`.

## Not used, and why

- **sharp** (libvips): libvips is LGPL and not covered by the exception
  above; also its grayscale weighting differs from the CSS filter math
  the GUI implements (measured in the Wave-3 spike).
- **@napi-rs/canvas** (Skia): pixel-identical to the browser in the
  spike, but ~35 MB of per-platform native binaries — it would break the
  CLI's single small cross-platform package. Revisit if byte-identical
  JPEG encoding ever becomes a requirement.
