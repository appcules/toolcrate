# Design: Compress PDF for ToolCrate

Status: **Draft for approval — not yet approved, nothing built**
Requested: Dec 5, 2026, from the user group (Ranjith Maniyedath: compress
PDFs). ToolCrate's PDF tools today are Merge, Split, Rotate and Images to
PDF (`tools/tools-pdf.js`, all built on the vendored pdf-lib). The image
tools can shrink a photo, but **there is no PDF compression today** — and
every "free PDF compressor" website works by uploading your document to a
stranger's server. This is exactly the job ToolCrate exists for: local,
offline, no uploads.

A warning that shapes the whole design: **"compress PDF" is not one
operation.** Where a PDF's bytes actually live decides what can be saved,
and the honest tool says so. Section 3 is the substance of this design;
the presets in Section 5 are built on it.

---

## 1. The tool

| Field | Value |
|---|---|
| id | `compress-pdf` |
| Name | **Compress PDF** |
| Category | PDF |
| Icon | 🗜️ |
| Description | "Make a PDF smaller on your device — text stays text, nothing is uploaded." |
| Keywords | `pdf compress shrink smaller size reduce email scan` |

A **dedicated** tool, sibling to Merge/Split/Rotate in `tools-pdf.js`.
Tool count 29 → 30 on ship.

## 2. User flow

Mirrors HEIC to JPG's bulk pattern exactly — same row/progress/ZIP code
shape, same sequential one-file-at-a-time processing:

```
┌────────────────────────────────────────────────────┐
│ Drop .pdf files here, or click (multiple)          │
│ Preset: (•) Balanced  ( ) Smaller  ( ) Smallest    │
│ [ Compress all ]  [ Cancel ]                       │
│ Progress: compressing 2 of 5…                      │
│ ✓ contract.pdf   8.4 MB → 2.1 MB  (−75%) [Download]│
│ ✓ notes.pdf      310 KB → 298 KB  (−4%)  [Download]│
│ ○ report.pdf     1.2 MB → 1.25 MB — no smaller;    │
│                  original kept        [Download]   │
│ ✗ broken.pdf     Couldn't read this file           │
│ [ Download all as ZIP ]                            │
└────────────────────────────────────────────────────┘
```

- Output name = input name + `-compressed` (`contract.pdf` →
  `contract-compressed.pdf`); collisions get `-1`, `-2`, … (HEIC rule).
- **Download all as ZIP** reuses vendored JSZip, offered at ≥2 successes
  (HEIC rule). A file whose original was kept counts as a success — the
  ZIP contains the original bytes under the plain name, never a larger
  "compressed" file.
- Cancel stops after the current file; finished files stay downloadable.

## 3. The hard part: where PDF bytes live, and the four levers

A PDF is a container. Its size is some mix of: embedded **images**
(usually 80–99% of a big file), embedded **fonts**, the **content
streams** (text-drawing and vector commands, Flate-compressed), and
**structure** (object tables, duplicate/unreferenced objects, metadata).
Each lever below attacks a different slice. Savings figures are the
realistic ranges for each lever applied to the file type it suits —
they are expectations to validate in the spikes (Section 7), not
marketing numbers.

### Lever 1 — Embedded image recompression (the big one)

Extract each embedded image, downscale it to a target resolution, and
re-encode it as JPEG at a target quality, replacing the original image
data in place. Text, vectors, links and form fields are untouched —
only the pictures get smaller.

- **Scanned documents** (a big JPEG per page, often 300 DPI): **50–80%**
  smaller. This is the file type users mean by "compress my PDF".
- **Photo-heavy PDFs** (camera JPEGs embedded near full resolution):
  **40–70%**.
- **PDFs with uncompressed images** (raw FlateDecode/TIFF-style image
  data from older generators): **70–90%** — the first JPEG encode does
  all the work.
- **Text/vector-heavy PDFs**: ~0% from this lever (no images to speak
  of). **Already-downsampled images**: ~0%, and re-encoding would only
  cost quality — the per-image guard in Section 6 skips any image whose
  re-encode doesn't actually shrink it.

Fidelity cost: image quality only, bounded by the preset's DPI/quality.
An image's *effective* DPI is its pixel width ÷ the width (in inches)
at which the page actually draws it; downscaling to the preset's DPI
ceiling discards only pixels no print/screen at that size would show.

Mechanics in our stack (details in Section 4): pdf-lib's low-level API
can enumerate every object in the file and find the image XObjects.
JPEG images (`DCTDecode`) come out as ready JPEG bytes — decode via
`createImageBitmap`, draw to canvas at the reduced size, `toBlob`
JPEG, swap the stream and update its dictionary (Width/Height/Filter).
Raw-sample images (`FlateDecode`, DeviceRGB/DeviceGray, 8 bits) can be
rebuilt into pixels via `ImageData`. Images in other encodings —
`JPXDecode` (JPEG 2000), `CCITTFaxDecode`, `JBIG2Decode`, palette/
indexed or 1-bit images — **cannot be decoded by Canvas and are left
untouched** in v1, and counted in the result line ("3 images couldn't
be recompressed"). One more real case: `images-to-pdf` with a PNG input
embeds PNG data in a form that can be reconstructed into a decodable
PNG (the spike S5 verifies this); if the reconstruction fails, that
image is left untouched too.

Placement parsing caveat, stated plainly: pdf-lib knows an image's
pixel size but not where it's drawn. Effective DPI needs the page
content stream walked for `Do` operators with the current transform
matrix tracked (`q`/`Q`/`cm`). That covers the overwhelmingly common
cases (scans, photos placed directly on a page). Images drawn through
nested Form XObjects, or whose placement can't be determined, fall back
to the preset's absolute pixel ceiling (Section 5) instead of a DPI
calculation.

### Lever 2 — Structural rebuild (small, free, always on)

Copy every page into a **fresh** pdf-lib document and save with object
streams on (`save({ useObjectStreams: true })` — already pdf-lib's
default). The copy carries over only objects the pages actually
reference, so orphaned objects, dead revision history from incremental
saves, and duplicated resources are dropped.

- **Bloated/edited-many-times PDFs**: 5–30%.
- **Normal modern PDFs**: 0–10%, often ~0–5%. Object streams are
  already on in anything a current generator produced, and pdf-lib
  cannot subset embedded fonts — a text PDF whose bulk is a full
  embedded font **will barely shrink, and the tool must not pretend
  otherwise**.
- Fidelity cost: none to content. Caveat: `copyPages` does not carry
  document-level structures — **outlines/bookmarks and the document
  info are not copied by pdf-lib's page copy** (links *within* pages
  and form fields need verification in spike S2b; pdf-lib form-field
  copying via copyPages is limited). This is a real fidelity trade of
  the rebuild path and must be measured, not assumed. If S2b shows form
  fields or page links break under copy, the fallback design is:
  rebuild = save-in-place (same document, object streams on) and accept
  the smaller structural win, keeping Lever 1 as the main event.

### Lever 3 — Metadata stripping (tiny savings, mostly privacy)

Remove the Info dictionary entries (Title/Author/Producer…) via
pdf-lib's info-dict API and delete the catalog's XMP `Metadata` stream
(`doc.catalog.delete(PDFName.of("Metadata"))`). Savings: typically a
few KB — **0–2%**, occasionally more when a generator embedded a large
XMP packet or thumbnail images (page thumbnails, `Thumb` entries, can
also be dropped — these are real bytes in some scanner PDFs).
Fidelity cost: document properties only; no page content. Included
from the *Smaller* preset up; *Balanced* keeps metadata (it can be
meaningful — e.g. Title is what some readers display).

### Lever 4 — Render-and-rebuild rasterization (the nuclear option)

Render every page to a canvas at a fixed DPI, encode each page as a
JPEG, and build a brand-new PDF of page-sized images — reusing the
exact `embedJpg` + `addPage` + `drawImage` machinery `images-to-pdf`
already runs.

- **Savings**: predictable and large on almost anything — **50–90%**,
  including files the other levers can't touch (vector-heavy CAD
  exports, pathological font embedding), because the output size is
  simply pages × JPEG-at-chosen-DPI.
- **Fidelity cost: total.** The text layer is *gone* (nothing to
  select, copy or search), vectors become pixels, links/bookmarks/form
  fields are destroyed, and print sharpness is capped at the render
  DPI. For many documents this is a bad trade dressed as a win.
- It also needs a PDF **renderer**, which ToolCrate does not have
  (Section 4).

**Design position:** Lever 4 is designed here for completeness but
recommended **out of v1** (Decision 2). If it ever ships, it is a
separately labelled mode — never a rung on the preset ladder — with UI
copy that states the trade in plain words before the user commits:
*"Extreme: rebuilds every page as a picture. Usually the smallest
result, but the text can no longer be selected or searched."*

### Expected results by file type (Balanced preset, Levers 1+2)

| PDF type | Expected saving | Why |
|---|---|---|
| Scanned document (JPEG pages) | **50–80%** | Lever 1 at 200 DPI |
| Photo-heavy (embedded camera JPEGs) | **40–70%** | Lever 1 |
| Uncompressed-image PDF (old generators) | **70–90%** | First JPEG encode |
| Office report (Word/Docs export, text + small images) | **0–15%** | Small images + structure only |
| Text-only / font-heavy (LaTeX, ebooks) | **0–5%, may not shrink** | No images; fonts can't be subset by pdf-lib |
| Already-optimized PDF (modern generator) | **~0%, may grow ~1–2%** | Nothing left to take — tool offers the original |

## 4. What the vendored stack already gives us

Verified against the tree (Dec 5, 2026):

- **`vendor/pdf-lib.min.js` — pdf-lib 1.17.1 (MIT)** is the only PDF
  library vendored, loaded globally in `index.html` before the tool
  files. Its low-level API — everything Levers 1–3 need — is present
  in the vendored build: `context.enumerateIndirectObjects()` (find
  every image XObject in the file), `PDFRawStream` +
  `decodePDFRawStream` (read/replace stream bytes), `PDFName` /
  `PDFDict` (edit image dictionaries, delete the catalog `Metadata`
  entry), `save({ useObjectStreams })`, and `embedJpg` (used today by
  `images-to-pdf`). `tools-pdf.js` already loads documents, copies
  pages and saves — the rebuild path is the Merge tool's loop with a
  different destination.
- **Canvas image machinery is already in the house**: `tools-image.js`'s
  Resize & Compress is exactly "draw to canvas at a reduced size,
  `toBlob("image/jpeg", q)`" — Lever 1's re-encode step is that code
  shape pointed at extracted images instead of an uploaded file. HEIC
  to JPG contributes the decode-with-fallback discipline
  (`createImageBitmap` first) and the bulk-row UX.
- **`vendor/jszip.min.js` (MIT)** — already used by Split PDF and HEIC
  for download-all.
- **No PDF renderer is vendored.** There is no pdf.js anywhere in
  `vendor/`, `index.html`, or `node_modules` — pdf-lib cannot render a
  page to pixels. Lever 4 is the only lever that needs new vendored
  code.

### New vendored code required

| Approach | New code | License | Size / notes |
|---|---|---|---|
| Levers 1–3 (recommended v1) | **None** | — | pdf-lib + Canvas + JSZip already ship |
| Lever 4 (rasterize, deferred) | pdfjs-dist (pdf.js) | **Apache-2.0** — permissive, compliant with the MIT/Apache/BSD vendoring rule; **no owner exception needed** | ~2.5–4 MB (build + worker), lazy-loaded on first use exactly like heic2any; pinned version chosen at build time, legacy build if old Android webviews need it |

No copyleft is involved anywhere in this design. The LGPL question
from HEIC does not recur.

## 5. Presets

Three presets, all content-preserving (Levers 1+2 always; Lever 3 from
Smaller up). **No preset rasterizes. Ever.** The default is Balanced.

| | **Balanced** (default) | **Smaller** | **Smallest** |
|---|---|---|---|
| Image DPI ceiling (effective) | 200 DPI | 150 DPI | 100 DPI |
| JPEG quality on re-encode | 82% | 72% | 60% |
| Pixel ceiling fallback (placement unknown) | 2400 px long edge | 1800 px | 1200 px |
| Metadata (Info + XMP + thumbnails) | Keep | Strip | Strip |
| Structural rebuild | Yes | Yes | Yes |
| Text / vectors / links / forms | Preserved* | Preserved* | Preserved* |

\* Subject to the copyPages caveat in Lever 2 — spike S2b verifies
links and form fields survive; the fallback (save-in-place) preserves
them by construction. What "preserved" never covers: image pixels
above the DPI ceiling are gone by design — that *is* the compression.

Rationale for the numbers: 200 DPI at q82 is visually indistinct from a
300 DPI scan on screen and in office printing, and it's where scanner
PDFs give up most of their bulk. 150/q72 is the classic "email it"
point. 100/q60 is visibly softer — offered because users ask for it,
labelled honestly. Presets are radio buttons, not a slider: three
understood choices beat forty mysterious ones (house style — cf. HEIC's
single quality number, which this tool deliberately does *not* copy,
because PDF inputs vary far more than photos do).

**Extreme (rasterize) mode:** not in the preset row. If Decision 2
approves it for a later version: a separate checkbox below the presets,
off by default, labelled with its trade-off copy (Section 3, Lever 4),
rendering at 130 DPI / JPEG q70.

## 6. Honesty rules (the tool's contract with the user)

1. **Per-image guard:** an image is replaced only if its re-encode is
   actually smaller. Otherwise the original image bytes stay.
2. **Per-file guard:** if the finished file is not smaller than the
   input, the row says so — `○ name.pdf  1.2 MB → 1.25 MB — no
   smaller; original kept` — and the download is the **original file**,
   byte for byte. The tool never hands back a bigger file wearing a
   "compressed" name.
3. **Untouched-content note:** if some images couldn't be recompressed
   (unsupported encoding, Section 3), the row notes it:
   `… (2 images left as-is)`.
4. **Intro copy states the limit up front**, in the tool's description
   area: *"Works best on scans and photo-heavy PDFs. A text-only PDF
   may not get smaller — if it doesn't, you'll get your original file
   back."* No preset is named "High quality lossless compression" or
   any other phrase the tech can't back.
5. Encrypted/password-protected PDFs: pdf-lib can't open them without
   the password — the row fails with *"This PDF is password-protected
   and can't be opened."* (Not a silent generic error.)

## 7. Feasibility spikes (to run after approval, before the build)

Each spike is a throwaway script against generated fixtures, in the
pattern of `tests/make-heic-fixtures.py` / `tests/make-data.js`
(Node + pdf-lib + sharp, all already in the tree's test setup).
**None of these have been run; the savings table in Section 3 is
expectation, and these spikes are how it gets verified.**

- **S1 — Lever 1 measurement.** Generate `scan.pdf`: 3 pages, each a
  full-page 3300×2550 JPEG (300 DPI letter, sharp-generated photo-like
  content — gradient + noise, not a solid colour, so JPEG sizes are
  realistic) embedded via pdf-lib `embedJpg`. Run the extraction →
  downscale → re-encode → replace pipeline at Balanced numbers.
  *Pass:* ≥40% total reduction, page count preserved, replaced image
  dictionaries report the new dimensions.
- **S2 — Text fixture expectation.** Generate `text.pdf`: 5 pages of
  pdf-lib `drawText` with a known sentence, standard Helvetica.
  *Pass:* Balanced output's saving is small (expect ≤10%) and the
  decoded content streams still contain the sentence (see Testing) —
  i.e. the honesty path, not the compression path, is what this file
  exercises.
- **S2b — copyPages fidelity.** Fixture with an internal link
  annotation and an AcroForm text field (pdf-lib can create both).
  Run the Lever 2 rebuild. *Pass/fail decides the design fork in
  Lever 2:* if links/fields survive copyPages, rebuild stays; if not,
  v1 switches to save-in-place and the doc's structural expectations
  drop to the 0–10% band.
- **S3 — Placement parsing.** One image drawn at two different sizes
  on one page (small thumbnail + full width). *Pass:* the effective-
  DPI calculation uses the *larger* placement (never downscale for the
  thumbnail and ruin the big rendering).
- **S4 — Memory ceiling.** Generate a 200-page scan-style PDF
  (~100–150 MB) and one single-page 600-DPI monster; run the pipeline
  in a phone-class webview (Android WebView via the Tauri app, or
  throttled Chrome). *Output:* the file-size/page-count point where
  processing dies or the webview is killed — that number becomes the
  tool's soft warning threshold ("This file is very large…"), not a
  guess. Sequential per-file processing is already the design; this
  spike tests the *within-file* peak (whole document + one decoded
  image at a time — images are processed and released one by one,
  never all decoded at once).
- **S5 — PNG-embedded images.** Take an `images-to-pdf` output made
  from a PNG (pdf-lib embeds PNG data in a reconstructable form).
  *Pass:* the image is extracted, decoded and recompressed like a
  JPEG-sourced one; *fail* (acceptable): it's counted as "left as-is"
  and Lever 1 still works on DCTDecode/FlateDecode images.

## 8. Implementation plan (once approved)

Contract-conformant — one `ToolRegistry.register({...})` call in the
existing category file, no core changes (per `ADDING_TOOLS.md`):

| File | Change |
|---|---|
| `tools/tools-pdf.js` | New `compress-pdf` register block; compression core (Section 10) + bulk UI in the same IIFE, mirroring `heic-to-jpg`'s row/progress/cancel/ZIP structure |
| `index.html` | No change (pdf-lib and JSZip already loaded; no new vendor files for v1) |
| `vendor/` | No change for v1 |
| `styles.css` | Row/progress styles — follow the `heic-*` class pattern with a `compress-*` prefix (or generalize later; don't refactor HEIC's classes in this change) |
| `tests/make-data.js` (or a sibling generator) | New fixtures: `scan.pdf`, `photo-heavy.pdf`, `text.pdf`, `corrupt.pdf` (truncated real PDF), per Section 7 |
| `tests/e2e.js` | New cases per Section 9; home-card count 29 → 30 |
| `README.md` | Tool count 29 → 30, tool list |

## 9. Testing plan (Puppeteer suite, house style)

The suite drives the real web build and verifies actual output files
with Node-side pdf-lib — the new cases follow that pattern:

1. **Scan fixture shrinks:** `scan.pdf` at Balanced → output loads in
   pdf-lib, **page count preserved (3)**, output size ≤ 60% of input
   (S1 sets the real threshold), output filename is
   `scan-compressed.pdf`.
2. **Text survives Balanced:** `text.pdf` → output page count
   preserved; decode the output's page content streams (Node pdf-lib:
   `decodePDFRawStream` over the page content refs, the same low-level
   API the tool itself uses) and assert the fixture's known sentence
   is still present as text — i.e. the text layer was not rasterized
   or dropped. (No text-extraction library exists in the tree today;
   this content-stream assertion is the honest in-stack check. Adding
   pdfjs-dist as a *test-only* devDependency for true text extraction
   is an option if Anand wants the stronger assertion — it would not
   ship in the app.)
3. **Photo-heavy fixture shrinks** at Smaller, more than at Balanced
   (preset ordering is real, not cosmetic).
4. **No-shrink honesty:** a tiny already-optimal PDF (the existing
   `doc-a.pdf` fixture is a good candidate) → row shows the
   "no smaller; original kept" state and the download is byte-identical
   to the input.
5. **Corrupt file:** `corrupt.pdf` in a batch of two → that row fails
   with a plain error, the other file still compresses (HEIC batch
   rule: one bad file never aborts the batch).
6. **Bulk + ZIP:** 3 files (scan + photo + text) → 3 rows with
   before/after sizes and % saved; ZIP contains exactly the 3 output
   names; mixed batch where one file keeps its original includes the
   original bytes in the ZIP.
7. **Encrypted PDF** (if a fixture can be generated — pdf-lib cannot
   encrypt; a pre-generated fixture binary may need committing, as was
   done for HEIC) → the password message from Section 6.5. If no
   fixture is practical, this case is cut rather than faked.
8. **Cancel mid-batch** on a multi-file batch leaves completed rows
   downloadable (HEIC parity case).

## 10. CLI parity (Issue #5)

The CLI design is in flight in parallel; this tool must not paint it
into a corner. Structural rule for the build: **the compression core
is a DOM-free async function** living in `tools-pdf.js`,

```js
async function compressPdfBytes(bytes, preset, io) -> { bytes, stats }
```

where `io` injects the platform image codec (`decodeImage(bytes) ->
bitmap`, `encodeJpeg(bitmap, w, h, q) -> bytes`): the browser supplies
Canvas/`createImageBitmap`, a future Node CLI supplies its own codec —
the pdf-lib manipulation, placement parsing, guards and stats
(`{ before, after, imagesRecompressed, imagesSkipped }`) are shared
verbatim. `render()` is a thin shell that collects files, calls the
core once per file, and paints rows. If the CLI design adopts a
per-tool handler registry, this core is what the `compress-pdf`
handler calls. No CLI code is written under this design.

## 11. Risks

- **pdf-lib low-level surgery is the fiddliest code in the app.**
  Image-dictionary replacement touches shared objects; a bug corrupts
  output files. Mitigations: per-image and per-file guards (a failed
  image leaves the original in place; a failed file fails its row,
  not the batch), output re-load validation before offering the
  download (the core re-opens its own output with `PDFDocument.load`
  and checks the page count — cheap insurance, and the download is
  only offered if it passes).
- **Placement parsing is heuristic.** Weird content streams (images
  under nested forms, pattern fills) hit the pixel-ceiling fallback —
  safe (never upscales, guard still applies) but occasionally less
  effective. S3 bounds this risk before build.
- **Large-file memory on phones** — bounded by S4; the warning
  threshold ships from data, and worst case a too-large file fails
  its row with a plain message rather than killing the app.
- **Expectation risk is the product risk.** Users arriving from
  websites that promise "compress any PDF by 90%" will feed it a text
  PDF and call it broken. Section 6's copy is the mitigation; it is
  part of the feature, not an afterthought.

---

### Decisions needed from Anand

1. **Preset set and default:** Balanced (200 DPI / q82, metadata kept)
   / Smaller (150 / q72, metadata stripped) / Smallest (100 / q60,
   stripped), **Balanced default** — approve, or adjust the numbers?
   Recommendation: approve as proposed.
2. **Rasterize "Extreme" mode in v1?** Recommendation: **no** — it
   needs ~2.5–4 MB of new vendored pdf.js (Apache-2.0, license-clean)
   and destroys the text layer; Levers 1–3 cover the files users
   actually mean (scans, photos). Design is ready above if wanted
   later.
3. **Bulk in v1, or single-file first?** Recommendation: **bulk in
   v1** — the HEIC bulk machinery is proven and the per-file core is
   identical either way; single-file-only would be a visible step back
   from house style.
4. **Release target:** fold into the open **v0.3.1 bundle** branch, or
   its **own release**? Recommendation: **own release, v0.4.0** — a
   new tool has meant a minor bump (HEIC took 0.2.0 → 0.3.0), the
   v0.3.1 bundle is a finished fixes-only package, and Compress PDF
   deserves its own announcement (it's a user-group request, like
   HEIC was). Branch from main once v0.3.1 ships.

On approval, the spikes (Section 7) run first and their numbers come
back before the build starts — if S1 or S2b contradicts this design,
the design gets revised and re-approved, not quietly worked around.
The build then proceeds on a branch, the e2e suite must pass (existing
cases + Section 9's), and the release is proposed — not shipped — for
your go-ahead, same as previous ToolCrate releases.
