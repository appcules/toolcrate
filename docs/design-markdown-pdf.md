# Design: Markdown → PDF and PDF → Markdown — the two-way bridge

Status: **Approved Dec 6, 2026 (Anand) — phases 1–2 built on
`feature/markdown-pdf` per the §7 recommendations (pdf.js vendored,
markdown-to-pdf first, standard fonts in v1, both under PDF).
Tool count is now 32. Phase 3 (emphasis spans, table reconstruction,
embedded Unicode font) remains future work. Known v1 extraction
limits, by design: content indented after a list can be absorbed
into the last list item, and table regions come out as plain lines.**
Requested: Dec 6, 2026 (Anand): "file a feature request for markdown
to pdf, and pdf to markdown capability" — and then: "give me design
for this feature." Filed as GitHub Issue #12 in parallel with this doc.

Two companion tools:

- **`markdown-to-pdf`** — Markdown text (pasted or a `.md` file) in,
  a clean, typeset PDF out.
- **`pdf-to-markdown`** — a PDF in, its text reconstructed as
  Markdown (`.md` file / text result).

Markdown is where notes, docs and AI output live now; PDF is where
the world reads them. The pair also completes a loop with the MCP
server (Issue #11, `docs/design-mcp-server.md`): agents produce
Markdown constantly — a local `markdown-to-pdf` lets an agent hand
the user a finished PDF without any file leaving the machine, and
`pdf-to-markdown` lets an agent *read* a local PDF as clean text
without an upload.

---

## 1. What exists today

- **pdf-lib 1.17.1 is vendored** and already builds PDFs in three
  tools (merge/split/rotate, images-to-pdf, compress-pdf). It can
  draw text with the 14 standard PDF fonts (Helvetica, Times,
  Courier families) and measure string widths — enough for a real
  layout engine, with real limits (§2).
- **Compress PDF already parses PDF internals** (content streams,
  image XObjects) under Node and the browser. But nothing in the
  repo *extracts positioned text* — no tool reads a PDF's words
  back out with their font sizes and coordinates. That capability
  is the crux of `pdf-to-markdown` (§3).
- House rules both tools inherit: one registry entry each with
  GUI + `cli` descriptor + declared MCP eligibility, generated
  parsers/help, the uniform flag contract, parity + conformance
  tests, zero network.

## 2. Markdown → PDF: a small layout engine on pdf-lib

### Options

**A. Markdown AST → hand-rolled layout on pdf-lib ⭐ recommended**

Parse Markdown to a token stream, then lay out block by block with
pdf-lib: measure, wrap, paginate. The same core runs in the GUI,
the CLI and MCP — identical output everywhere, fully offline,
no new heavy dependency.

- Parser: vendor **marked** (MIT, ~40 KB, the de-facto standard)
  for its lexer only; layout is ours. (Hand-rolling a Markdown
  parser instead is how subtle spec deviations are born.)
- v1 block set: headings (H1–H6), paragraphs, bold/italic/inline
  code, ordered/unordered lists (nested), blockquotes, fenced
  code blocks, horizontal rules, links (clickable annotations),
  simple pipe tables, images (embedded JPG/PNG from local files).
- Layout: one clean built-in style — Helvetica body, sized
  headings, sane margins, page numbers in the footer. Options:
  `--page-size letter|a4`, `--margin` preset. Themes are a
  phase-3 nicety, not v1.

**B. Markdown → HTML → the webview's print-to-PDF — rejected**

The desktop app could render HTML and print it, but the CLI has
no browser engine (and the zip's promise is dependency-free
Node). Output would differ per front-end — a direct violation of
the same-process rule every other tool obeys.

**C. Markdown → HTML → a headless-Chromium PDF library — rejected**

Adds a browser download (~150 MB) to a product whose installers
are 3–7 MB. Not a serious option for ToolCrate.

### The honest limits of A

- **Fonts are the standard 14.** Helvetica/Times/Courier cover
  Latin text well. **WinAnsi encoding means no emoji, no CJK, no
  Devanagari** in v1 — such characters are dropped with a warning
  in the result, never silently. Embedding an open-licensed TTF
  with full Unicode coverage (e.g. Noto Sans, ~200 KB subset to
  several MB full) is a real phase-2 decision (Decision 3), not
  a detail to sneak in.
- **Tables are simple**: pipe tables with column widths fitted to
  content; no merged cells, no nested blocks inside cells.
- **No raw HTML**: HTML embedded in Markdown is rendered as
  literal text in v1 (also the safe choice for agent-supplied
  Markdown via MCP).

## 3. PDF → Markdown: the extraction engine is the decision

A PDF stores *glyphs at coordinates*, not paragraphs. Extraction
quality is decided entirely by the engine that reads them back:

**A. Vendor pdf.js (Mozilla, Apache-2.0) ⭐ recommended**

`getTextContent()` returns positioned text items with font names
and sizes — exactly the raw material the reconstruction
heuristics (§4) need. It runs in the browser and under Node,
handles the font-encoding zoo (ToUnicode CMaps, subset fonts,
ligatures) that real-world PDFs contain, and Apache-2.0 fits the
repo's licensing posture (MIT/Apache/BSD + the one documented
LGPL exception).

- **Cost, stated plainly:** pdf-dist is ~1–2 MB minified — it
  would roughly double the CLI zip and add meaningful weight to
  every app bundle. That is the price of extraction that works
  on real PDFs rather than demo PDFs.

**B. Hand-rolled extractor on pdf-lib — the fallback**

Parse content streams (`Tj`/`TJ` operators), map glyphs through
ToUnicode CMaps, take font sizes from the text state. Doable —
compress-pdf already walks content streams — but it breaks
exactly where real PDFs get hairy: subset fonts without
ToUnicode, custom encodings, Type3 fonts. The result is a tool
that works on PDFs ToolCrate made and fails on the ones users
actually receive. Recommended only if the size cost of A is
judged unacceptable (Decision 1).

**C. OCR for scanned PDFs — out of scope, explicitly**

A scanned PDF has no text layer at all. OCR means a model
(tesseract.js is ~10 MB+ with language data and mediocre
accuracy). `pdf-to-markdown` on a text-less PDF returns a clear
"no extractable text — this looks like a scan" result, the same
honesty rule compress-pdf applies to its limits.

## 4. Reconstruction heuristics (engine-agnostic)

Given positioned text items (page, x, y, size, font, string):

1. **Lines**: group items by baseline y (tolerance ~2pt), order
   by x; join with spaces where the x-gap says a space belongs.
2. **Paragraphs**: split lines where the vertical gap exceeds
   ~1.4× the line height; join a paragraph's lines with spaces —
   except lines ending in a hyphen at a wrap point, which join
   without the hyphen when the next line starts lowercase
   (best-effort; a wrong guess here is cosmetic, not fatal).
3. **Headings**: lines whose font size is ≥1.3× the document's
   modal body size map to `#` levels by size rank (largest = H1,
   next = H2, …). Bold body-size lines are NOT promoted to
   headings in v1 (too many false positives from bolded lead-ins).
4. **Lists**: lines starting with `•`, `-`, `*` or `N.`/`N)`
   become Markdown list items; continuation lines indent-join.
5. **Emphasis**: font names containing Bold/Italic map to
   `**`/`*` spans within a line (phase 2 — v1 ships plain text
   structure first; misplaced asterisks are worse than none).
6. **Tables (phase 2)**: cluster line items into columns by
   repeated x positions across rows; emit a pipe table. v1
   renders table-ish regions as aligned plain lines — readable,
   honestly not a table.
7. **Links**: PDF link annotations become `[text](url)` where
   the annotation exists; bare URLs in text stay as-is.

Output: the Markdown text (GUI shows it with copy/download; CLI
writes stdout or `-o file.md`; MCP returns it as the text
result). The tool's GUI description and help state the deal in
one line: *"Best-effort reconstruction — a PDF doesn't store
paragraphs, so ToolCrate rebuilds them from layout."*

## 5. Tool shapes (registry descriptors)

| | `markdown-to-pdf` | `pdf-to-markdown` |
|---|---|---|
| Category | PDF | PDF |
| Inputs | `text` (paste, or one `.md` file) | `single` (one `.pdf`) |
| Output | file (`<name>.pdf`) | text → `.md` file / stdout |
| Options | `--page-size letter\|a4`, `--margin narrow\|normal\|wide` | (none in v1) |
| MCP | `mcp: true` — agents emit Markdown constantly | `mcp: true` — lets an agent read a local PDF as text |

## 6. Phasing

| Phase | Scope | Size |
|---|---|---|
| **1** | `markdown-to-pdf` core: marked lexer + layout engine (blocks in §2A), GUI + CLI + MCP, fixtures incl. a torture-test `.md` | **M–L** |
| **2** | `pdf-to-markdown`: pdf.js vendored (extraction behind a Node/browser-shared core), heuristics §4.1–4.4, GUI + CLI + MCP, golden fixtures from known-structure PDFs (incl. ToolCrate's own outputs, whose structure we control) | **L** |
| **3** | Polish: emphasis spans (§4.5), tables (§4.6), an embedded Unicode font for `markdown-to-pdf`, a second style theme | **M** |

## 7. Decisions needed from Anand

1. **Extraction engine:** pdf.js vendored ⭐ (works on real
   PDFs; +1–2 MB) / hand-rolled on pdf-lib (small; fragile on
   real-world PDFs).
2. **Order:** `markdown-to-pdf` first ⭐ (self-contained, no new
   engine) / `pdf-to-markdown` first / both in one program.
3. **Unicode font for Markdown → PDF:** standard fonts in v1,
   embedding decision in phase 3 ⭐ / embed an open TTF from
   day one (bigger artifact, wider coverage).
4. **Category:** both under PDF ⭐ / `markdown-to-pdf` under Text.

On approval, the build proceeds phase by phase on a branch,
tests green at each phase, releases proposed for your go-ahead —
same as the CLI and MCP work.
