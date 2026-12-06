# Design: ToolCrate CLI — every tool, from the command line

Status: **Draft for Anand's approval — design only, nothing built.**
Requested: Dec 5, 2026 (Anand): "Add a CLI to ToolCrate so that any
function that can be done by ToolCrate can be done by its CLI too.
Same process." Filed as a GitHub feature issue in parallel with this doc.

**Amendment — Dec 5, 2026 (Anand):** a second owner requirement —
"all the tools can be invoked using similar command line arguments,
so that it feels like just using one tool for everything" — is added
as the **uniform interface contract (§5)** and threaded through §§3–4
and §§7–8. It is a settled constraint on the design, not an open
decision (§9).

"Same process" is the load-bearing requirement: the CLI must run the
*same implementation* as the GUI — not a second, look-alike copy of each
tool that will drift. Every recommendation below is judged against that.

---

## 1. What exists today

- 29 tools in five category files (`tools/tools-data.js`,
  `tools-image.js`, `tools-pdf.js`, `tools-text.js`, `tools-util.js`),
  each registered via one `ToolRegistry.register({ id, name, category,
  …, render(container, H) })` call (`tools/registry.js`). `render()`
  builds DOM and wires events; the actual computation lives inside the
  click handlers and closures that `render()` creates.
- The web build has **no module system**: plain `<script>` tags in
  `index.html`, IIFEs attaching to `window` globals. The CLI design has
  to bridge that world and Node without forking the code.
- The heavy lifting is already done by vendored libraries, and — this
  matters — **all three are UMD builds that load under Node**:
  `vendor/pdf-lib.min.js` (525 KB), `vendor/jszip.min.js` (98 KB),
  `vendor/qrcode-generator.js` (57 KB, and it even has a
  `module.exports` guard). The existing Puppeteer suite
  (`tests/e2e.js`) already `require()`s the npm twins of pdf-lib and
  JSZip in Node to verify GUI outputs — Node-side parity checking is a
  proven pattern in this repo, not a new idea.
- The one browser-only engine: **Canvas / `HTMLImageElement`**. Every
  image tool decodes and encodes through the browser's image stack.
  Node has no equivalent built in. That single fact drives the whole
  phasing plan (§8).

## 2. Tool inventory & separability audit

Rating key — **clean**: the core already exists as a standalone pure
function, reusable today. **Moderate**: the logic is pure and
platform-free but trapped inside a `render()` closure or click handler;
extraction is mechanical. **Hard**: the core depends on the browser's
raster engine (Canvas/Image decode/encode), so a CLI version needs a
new backend decision, not just extraction.

### Data (tools-data.js) — 8 tools

| Tool | Core in → out | Rating | Why |
|---|---|---|---|
| `json-formatter` | text → pretty JSON | **clean** | `simpleTool`'s `run(v)` is already a pure function |
| `json-minify` | text → compact JSON | **clean** | same `simpleTool` pattern |
| `csv-to-json` | CSV text → JSON text | **clean** | same; the CSV parser is inside `run()` |
| `json-to-csv` | JSON text → CSV text | **clean** | same |
| `base64` | text → text | **clean** | same; note the GUI *auto-detects* encode vs decode (try decode, fall back to encode) — CLI keeps that default, adds explicit `--encode` / `--decode` |
| `url-codec` | text → text | **clean** | same auto-detect caveat as base64 |
| `hash-generator` | text → 4 hash lines | moderate | ~6 lines in an async handler using `crypto.subtle`; Node ≥ 19 exposes the same API globally |
| `diff-checker` | 2 texts → marked-up lines | moderate | the set-based line diff (~25 lines) is pure but inlined in the Compare handler |

### PDF (tools-pdf.js) — 4 tools, all moderate

pdf-lib is UMD and runs in Node unchanged; the handlers mix file
reading with 5–15 lines of pdf-lib calls. Extraction is lifting, not
rewriting.

| Tool | Core in → out |
|---|---|
| `merge-pdf` | PDF files… → `merged.pdf` |
| `split-pdf` | PDF + optional range → `pages-A-B.pdf`, or no range → per-page ZIP |
| `rotate-pdf` | PDF + angle (90/180/270) → `rotated.pdf` |
| `images-to-pdf` | JPG/PNG files… → `images.pdf` — the easiest of the four: pdf-lib *embeds* the image bytes, nothing is ever decoded |

### Text (tools-text.js) — 7 tools, all moderate

| Tool | Core in → out | Note |
|---|---|---|
| `word-counter` | text → counts table | pure function of the text; the GUI's live-update is presentation only |
| `case-converter` | text + mode → text | the `modes` object is already seven pure functions, defined inside `render()` |
| `password-generator` | length → password | `crypto.getRandomValues` exists in Node; non-deterministic by design (parity = length/charset properties, §7) |
| `uuid-generator` | count → UUIDs | `crypto.randomUUID()` exists in Node |
| `timestamp-converter` | seconds/ms/ISO → date table | pure `Date` math; CLI prints Local + UTC + ISO rows like the GUI (local row follows the machine's TZ, same as the GUI) |
| `color-converter` | hex → HEX/RGB/HSL rows | pure math; the live swatch is garnish with no CLI meaning — the table *is* the tool |
| `qr-generator` | text → PNG file | `qrcode-generator` gives the module matrix in Node (UMD); turning the matrix into a PNG needs an encoder — the npm `qrcode` package is *already* a dependency in `package.json`, or a ~40-line pure-JS PNG writer. Parity standard: same matrix/content, not byte-identical PNG (§7) |

### Utilities (tools-util.js) — 5 tools

| Tool | Core in → out | Rating / note |
|---|---|---|
| `unit-converter` | value + from + to → value | moderate — factor tables + temperature formulas sit inside `render()` |
| `zip-creator` | files… → `archive.zip` | moderate — JSZip is Node-ready; only the File-object glue differs |
| `age-calculator` | DOB → age table | moderate — pure date math; CLI adds `--today` so results are reproducible (GUI always uses today) |
| `bmi-calculator` | ft/in + lb → BMI + category | moderate — one formula |
| `percentage-calculator` | X, Y + mode → result | moderate — three one-line formulas behind three buttons → three `--mode` values |

### Images (tools-image.js) — 5 tools, all hard

| Tool | Blocker |
|---|---|
| `image-convert` | decode + re-encode (PNG/JPG/WebP) is the browser's codec stack |
| `image-resize` | canvas resampling (`drawImage` scaling) |
| `image-rotate` | canvas transforms — the pixel remap math is simple *once decoded*; decode/encode is the blocker |
| `image-filter` | `ctx.filter` strings (grayscale/sepia/invert/contrast/saturate) |
| `heic-to-jpg` | split personality: everything except decode is **already pure and DOM-free** — `isHeicBuffer`, `storedSize`, `extractExif`/`parseTiff`, `insertExifSegment`, the orientation matrix in `orientedCanvas`. The browser-bound parts are `createImageBitmap` + heic2any (Blob/Web-Worker based) for decode and `canvas.toBlob` for JPEG encode |

### Tally and the honest headline

- **Clean: 6** · **Moderate: 18** · **Hard: 5** · Total: 29
- **No tool is inherently interactive or visual.** Previews, the color
  swatch, live word counts — all garnish. Every one of the 29 has a
  sensible CLI equivalent. What separates the waves is not
  interactivity; it's one platform dependency (the browser raster
  engine) affecting exactly the five image tools.
- 24 of 29 tools need **extraction, not invention** — their logic is
  already written, already pure, and already tested through the GUI.

## 3. Architecture options

### A. Extract-core refactor ⭐ recommended

Each tool's computation moves into a named **core function** living in
the same category file (e.g. `ToolCores["csv-to-json"] = function
(input, opts) → output`). `render()` shrinks to wiring: gather UI
inputs → call core → display. The registry entry gains a
`cli` descriptor pointing at the same core:

```js
ToolRegistry.register({
  id: "csv-to-json", name: "CSV to JSON", /* …existing fields… */
  render(c, H) { /* unchanged shape, but calls ToolCores["csv-to-json"] */ },
  cli: {
    inputs: "text",   // semantics class (§5.1): text | single | batch | combine
    options: [],      // declarative option metadata — parser and --help are generated from it (§5.5)
    examples: ["cat data.csv | toolcrate csv-to-json",
               "toolcrate csv-to-json data.csv -o data.json"],
    run(core, args, io) { /* read inputs → call the same core → write outputs */ },
  },
});
```

The `cli` descriptor is **declarative metadata, not a hand-written
parser**: inputs class, option declarations, examples. The argument
parser and every `--help` page are *generated* from it (§5.5) — that
generation is what makes the uniform interface contract (§5)
structural rather than aspirational.

Bridging the script-tag world and Node: core files follow the pattern
`vendor/qrcode-generator.js` *already uses in this repo* — attach to
`window` in the browser, `module.exports` under Node. The CLI loads
`config.js` + the tool files with a minimal `window` shim (a plain
object — cores are forbidden from touching `document` at load time;
that's the rule that keeps them loadable). Vendored UMD libs load via
plain `require()`.

- *Same process:* **yes, literally** — one core, two thin front-ends.
- Cost: a mechanical refactor of 24 tools (the 6 `simpleTool` tools are
  already done — `run()` *is* the core); render functions get shorter.
- Bonus: `ADDING_TOOLS.md`'s contract grows a `cli` descriptor, so
  every future tool — including ones from the planned Part 2 AI
  tool-builder — is born with a CLI twin, and the conformance suite
  (§7) iterates the same registry, so a new tool that breaks the
  uniform interface contract fails CI the moment it registers.
  Parity becomes structural, not aspirational.

### B. Headless DOM (jsdom / happy-dom) — rejected

Load the real GUI code under a DOM shim and drive the widgets:
set textarea values, click buttons, intercept `H.download`.

- jsdom has **no Canvas 2D** (needs the native `node-canvas` package),
  no `createImageBitmap`, no image decoding — so the five image tools
  fail anyway, and HEIC's heic2any Web Worker won't run at all.
- Worse, the "driver script" per tool (which textarea, which button,
  which download link) becomes a **second hidden implementation** of
  every tool's flow — the exact divergence "same process" forbids, just
  wearing a harness. Every GUI layout tweak silently breaks the CLI.
- Verdict: maximal fragility, minimal refactor saved. The only piece
  worth borrowing is the load-only `window` shim, which Option A uses
  without driving any DOM.

### C. CLI-first registry reusing the vendor libs — rejected as the main plan

A separate CLI registry whose handlers call pdf-lib / JSZip /
qrcode-generator directly and re-implement each tool's glue.

- For the 6 clean tools and the PDF/ZIP tools this coincides with A
  (the shared library does the work). But for the 18 moderates, the
  logic lives in `render()` closures — a CLI handler can't call it, so
  it must be **copied out and re-written**. Two implementations of
  case-conversion rules, CSV parsing, age math… parity by hope and by
  test, forever. That is precisely the divergent-copy outcome Anand
  ruled out.
- Verdict: acceptable only as a fallback for a tool whose core proves
  un-extractable. The audit found no such tool among the 24
  non-image tools.

**Recommendation: Option A.** The audit is why: the codebase is already
80% of the way there (pure `run()` functions, UMD libs, logic in small
handlers), so extraction is cheap — and it's the only option where
"the CLI does what the GUI does" is true by construction.

## 4. CLI surface design

**Binary name:** `toolcrate` ⭐ (the app's name, the npm package name,
and the GUI's own identity — `toolcrate heic-to-jpg *.heic` reads the
same as the GUI route `#/tool/heic-to-jpg`). Rejected: `tc` (collides
with Linux's traffic-control `tc` and is undiscoverable), `toolcrate-cli`
(redundant once installed).

**Grammar** — tool ids are the command names, identical to the GUI's:

```
toolcrate <tool-id> [flags] [inputs…]      # run a tool
toolcrate --list                           # all 29, grouped by category (generated from the registry)
toolcrate <tool-id> --help                 # usage, generated from the registry entry
toolcrate --version                        # prints config.js version
```

**I/O conventions, by tool shape:**

| Shape | Tools | Behaviour |
|---|---|---|
| Text transform | json-*, csv-to-json, json-to-csv, base64, url-codec, case-converter | with no input — or an explicit `-` — read stdin, else read the file args; write stdout; `-o file` to write a file instead. Pipe-friendly: `cat data.csv \| toolcrate csv-to-json` |
| Report | word-counter, hash-generator, diff-checker, timestamp-converter, color-converter, unit/age/bmi/percentage | human-readable table on stdout by default (same rows/labels as the GUI); `--json` for the structured form |
| Generator | password-generator, uuid-generator | values on stdout, one per line; `--count`, `--length` flags mirror the GUI inputs |
| File producer | merge/split/rotate-pdf, images-to-pdf, zip-creator, qr-generator, all image tools | files in → files out; **stdout carries nothing but the optional `--json` summary**; progress and per-file lines go to **stderr** |

**Exit codes** are one contract table for every tool (§5.4): `0`
success · `1` partial success (a bulk run where some files failed —
successes are still written, failures listed) · `2` usage error ·
`3` total failure (the run produced nothing). A script can rely on
these.

**`--json`:** one JSON object on stdout at the end of the run, in the
single result schema every tool shares (§5.4) — tool id, a per-input
`results` array (status, output paths, sizes, error), nothing else.
Human progress never pollutes it (stderr only).

**Bulk & naming — mirror the GUI exactly:**
- Output names are the GUI's names: `merged.pdf`, `pages-1-3.pdf`,
  `photo-small.jpg`, `photo-edited.png`, HEIC's `IMG_1042.jpg`, etc.
- Multiple outputs go to `--out-dir <dir>` (default: current dir);
  HEIC keeps its GUI behaviour — ≥2 successes also produce
  `heic-to-jpg.zip` when `--zip` is passed (GUI offers the ZIP as an
  extra; CLI makes it opt-in so scripts aren't surprised).
- One bad file never aborts a batch (GUI rule); the run finishes and
  exits `1` (partial success) with the failure listed — or `3` if
  *every* file failed (§5.4).
- **Overwrite:** never silent. If a target exists, the CLI applies the
  product's existing suffix rule (`name-1.ext`, `name-2.ext` — the same
  rule HEIC uses in-batch) unless `--force` is given.
- Globs are the shell's job (`*.heic` expands before we see it); the
  CLI also accepts a directory argument for the bulk file tools and
  processes its matching files, since Windows shells don't glob.

**Per-tool flags** mirror the GUI controls 1:1 — `--quality 92
--keep-details` (HEIC), `--max-width 1200 --quality 82` (resize),
`--range 1-3` (split), `--angle 90` (rotate-pdf), `--mode of|what-percent|change`
(percentage), `--today 2026-12-05` (age, for reproducibility). If the
GUI has the knob, the CLI has the flag; if it doesn't, it doesn't.
Flag *names*, however, are governed by the uniform interface contract
(§5.2): a concept shared by two or more tools has exactly one flag
(`--quality`, `--mode`, `--encode`/`--decode`, `--count`, …), and a
tool-specific flag may never redefine a shared concept.

## 5. Uniform interface contract

Owner requirement (Anand, Dec 5, 2026): *"With CLI I want to make
sure that all the tools can be invoked using similar command line
arguments. So that it feels like just using one tool for everything."*

This section is a **contract, not a guideline**. Learn one tool's
invocation and you have learned all 29: same grammar, same flag
names, same output rules, same result format, same exit codes. The
contract is enforced structurally — parsers and help are *generated*
from the registry (§5.5), and a conformance suite (§5.6, §7) fails CI
for any tool that drifts. It binds every wave and every future tool,
including `compress-pdf` when it lands.

### 5.1 One grammar

```
toolcrate <tool> [shared flags] [tool options] <inputs…>
```

- The shape is identical whether the tool transforms text, converts
  one file, or batches a folder. Flags and inputs may be intermixed;
  `--` ends flag parsing. Generators (password, uuid) are the same
  shape with no inputs.
- Every tool declares an **inputs class** in its registry entry —
  `text` (stream in → stream out), `single` (exactly one input file),
  `batch` (each input → its own output), `combine` (many inputs →
  one output: `merge-pdf`, `images-to-pdf`, `zip-creator`). The
  grammar never changes; only the declared cardinality does. Extra
  inputs to a `single` tool are a usage error (exit `2`), not a
  surprise.
- `-` as an input means **stdin**, in every tool that can read a
  stream; for `text` tools, no input at all also means stdin (§4).
- A **directory** input, or shell-expanded **globs**, mean bulk in
  every file tool: the directory expands to the tool's accepted file
  types (declared in its registry entry); `--recursive` descends
  below the top level. (Globs are the shell's job where the shell
  does them; the directory rule keeps Windows at parity.)

### 5.2 Shared flags — one name per concept, everywhere

**Universal flags** — the generated parser accepts these for *every*
tool, with the same meaning; one with no work to do in a given tool
(e.g. `--out-dir` for a stdout text transform) is accepted and
harmless, never an error:

| Flag | Meaning, everywhere |
|---|---|
| `-o, --output <file>` | write the result to this file; `-o -` is the only way binary output may go to stdout |
| `--out-dir <dir>` | directory for multiple outputs (default: current directory) |
| `--force` | overwrite existing output files (default: **never overwrite** — §5.3) |
| `--recursive` | descend into directory inputs |
| `--json` | emit the standard result object (§5.4) on stdout; human lines stay on stderr |
| `--quiet` | suppress per-input progress lines (errors still print) |
| `--verbose` | add diagnostics to error output (the only mode that shows them) |
| `--help` | this tool's generated help (§5.5) |

Global, with no tool named: `--list`, `--version`, `--help`.

**Shared concept flags** — a concept that exists in more than one
tool has exactly one flag, defined here once; any tool with that
concept uses this name, this type, this meaning:

| Flag | The one meaning | Tools that have the concept |
|---|---|---|
| `--quality <1–100>` | lossy output quality | `heic-to-jpg`, `image-convert`, `image-resize`, `compress-pdf` (future) |
| `--dpi <n>` | target resolution when resampling/rasterizing | image tools, `compress-pdf` (future) |
| `--mode <name>` | the GUI's mode selector for that tool | `case-converter`, `percentage-calculator` |
| `--encode` / `--decode` | direction (overrides the GUI's auto-detect) | `base64`, `url-codec` |
| `--count <n>` | how many values to generate | `password-generator`, `uuid-generator` |
| `--zip` | also bundle multiple outputs into one ZIP, named after the tool (GUI rule, §4) | every `batch` file tool |

**Tool-specific flags** are allowed only for concepts unique to one
tool — `--angle` (rotate), `--range` (split), `--max-width` (resize),
`--keep-details` (HEIC), `--today` (age), `--length` (password). A
tool flag may never reuse a shared name with a different meaning, nor
coin a synonym for a shared concept (`--qual`, `--out`, `--dir`):
the registry lint in the conformance suite (§7) rejects both.

### 5.3 Uniform input/output semantics

- **Output names are the GUI's names** (§4): `merged.pdf`,
  `pages-1-3.pdf`, `photo-small.jpg`, HEIC's `IMG_1042.jpg`. A user
  who knows the GUI's download names already knows the CLI's.
- **Collisions, one rule everywhere** (the GUI's, from HEIC): a name
  that is taken — by a sibling output in the same run or by a file
  already on disk — gets the next suffix (`name-1.ext`,
  `name-2.ext`, …). The CLI **never overwrites** an existing file
  unless `--force` is given; with `--force`, it overwrites in place.
- `-o` names *the* output: giving it to a `batch` run that produces
  several files is a usage error whose message points at `--out-dir`.
  `--out-dir` with a single output simply places that file there.
- **Binary never lands on a terminal by accident.** File-producer
  tools write files, period — their stdout carries only the optional
  `--json` object. A stream-shaped tool whose result is binary
  (`qr-generator`'s PNG) writes to a file by default and emits bytes
  to stdout only on an explicit `-o -`; if stdout is a TTY and binary
  output would go there without `-o -`, the tool refuses (exit `2`)
  and names the fix.

### 5.4 Uniform results and errors

**Human summary — one format.** Per-input lines (stderr for file
tools, so stdout stays machine-clean), then one tally line whenever
more than one input ran or any input failed:

```
ok      IMG_1042.heic → IMG_1042.jpg (2.4 MB → 812 KB)
FAILED  corrupt.heic: not a HEIC file (no ftyp box)
heic-to-jpg: 1 ok, 1 failed of 2
```

Errors speak in one voice — `<tool>: <input>: <plain description>` —
and never show a stack trace unless `--verbose` is set.

**`--json` — one schema for all 29 tools:**

```json
{
  "tool": "heic-to-jpg",
  "version": "0.4.0",
  "ok": false,
  "results": [
    { "input": "IMG_1042.heic", "status": "ok",
      "outputs": [{ "file": "IMG_1042.jpg", "bytes": 812345 }],
      "error": null },
    { "input": "corrupt.heic", "status": "failed",
      "outputs": [], "error": "not a HEIC file (no ftyp box)" }
  ]
}
```

`ok` is true iff every result is `ok`. Report and generator tools
put their structured payload in a `data` field on their single
result entry — the envelope never changes shape, so one parser reads
every tool's output. Usage errors (exit `2`) emit no result object;
scripts branch on the exit code first.

**Exit codes — one table for every tool:**

| Code | Meaning |
|---|---|
| `0` | success — every input processed, every output written |
| `1` | partial success — at least one input failed and at least one succeeded; the successes are on disk, the failures are listed |
| `2` | usage error — unknown tool or flag, bad flag value, missing required input, `-o` misuse, binary-to-TTY refusal; nothing ran |
| `3` | total failure — the run executed but produced no output at all (the single input failed, or every input in a batch failed) |

(This refines the earlier draft of §4, which lumped partial and
total failure into `1`; the four-way split is what a script actually
needs — retry-the-failures vs. give-up are different reactions.)

### 5.5 Uniform help — generated, not written

- `toolcrate --list` lists every tool from the registry, grouped by
  category. `toolcrate <tool> --help` prints that tool's page. Every
  page has the same four sections, in this order: **Usage** ·
  **Shared flags** · **Tool options** · **Examples**.
- This is a **registry requirement**, not a writing style: the `cli`
  descriptor in each registry entry (§3) declaratively carries the
  inputs class, the accepted file types, every option (name, kind
  `shared`|`tool`, type, default, one-line help) and the examples.
  The argument-parser configuration *and* the help text are generated
  from that single declaration; the shared-flags section is generated
  from §5.2's tables, identical in every tool's help. Hand-written
  per-tool parsers or help strings are forbidden — uniformity that
  depends on authors remembering is uniformity that drifts.

### 5.6 Conformance is tested, not reviewed

The conformance suite (§7) mechanically checks every registered tool
against §§5.1–5.5: shared flags accepted, `--json` schema valid,
exit codes honoured, generated help complete. A tool that breaks the
contract fails CI and does not ship — in any wave, and for any future
tool the moment it registers.

## 6. Runtime & packaging

- **Runtime: Node ≥ 18, plain script.** The repo is already Node-shaped
  (`scripts/build-web.mjs`, the Puppeteer suite, npm twins of every
  vendored lib). The CLI entry is `cli/toolcrate.mjs`; it loads the
  same `tools/` cores and `vendor/` UMD files the web build ships.
  No build step, no transpiler, no new dependency for waves 1–2.
- **Distribution (v1): a release asset, not an installer.** Each GitHub
  release gains `toolcrate-cli-<version>.zip` (~0.7 MB — pdf-lib +
  JSZip + qrcode-generator + cores; +1.35 MB when heic2any joins in
  wave 3) containing the script, cores, vendor files and launchers
  (`toolcrate` shell script, `toolcrate.cmd` for Windows). Unzip, put
  on PATH, `toolcrate --list`. Requires Node 18+ on the machine — stated
  plainly on the download. This matches the audience for a CLI.
- **Later, if demand shows:** Node SEA (single-executable) builds per
  OS remove the Node prerequisite but cost ~50–90 MB per platform —
  ten times the desktop app's installer. Not worth it until someone
  asks. (Tracked as an open decision, §9.)
- **Version parity is structural:** CLI and app share `config.js` /
  `package.json` version (already kept in lockstep — both read 0.3.1
  today), ship from the same tag, in the same GitHub release, built by
  a new `cli` job in the existing `.github/workflows/release.yml`.
  `toolcrate --version` can never disagree with the app's footer.
- **Not in the Tauri bundle.** The CLI is a sibling artifact, not a
  sidecar — terminal users shouldn't install a GUI to get it, and GUI
  users shouldn't pay its bytes. Android: no CLI (no terminal story);
  the CLI targets Windows/macOS/Linux desktops.
- **Licensing:** unchanged posture — MIT/Apache/BSD vendored libs only,
  plus the already-approved LGPL libheif exception arriving in wave 3
  exactly as it ships in the app (separate unmodified file + license).

## 7. Testing & parity

The claim "same process" is only worth making if it's *proven* per tool:

- **Golden fixtures already exist** in `tests/data/`: `data.csv`,
  `data.json`, `notes.txt`, `doc-a.pdf` / `doc-b.pdf`, `photo1.png`,
  `photo2.jpg`, `small.png`, and the HEIC set — `photo.heic`,
  `photo-rotated.heic`, `corrupt.heic`, plus the 25-file
  `tests/data/bulk/` set with its `manifest.json` of expected
  dimensions/orientations/EXIF. The parity suite reuses all of it.
- **Parity harness (`tests/parity.js`):** for each tool + fixture, run
  the GUI path (existing Puppeteer machinery) and the CLI path
  (child process), then compare with a per-format comparator:
  - *Text outputs:* byte-identical, no exceptions.
  - *PDF:* structural — page count, page sizes, extracted content
    (pdf-lib embeds run timestamps, so raw bytes legitimately differ;
    the existing e2e already compares PDFs this way).
  - *ZIP:* entry list + per-entry bytes (archive bytes embed dates).
  - *Images:* dimensions + pixel comparison via `sharp` (already the
    e2e suite's method), with a small tolerance for encoder differences;
    HEIC additionally asserts the manifest's EXIF/orientation outcomes.
  - *Generators (password/UUID):* property checks only — length,
    charset, count, UUID shape. Randomness can't and shouldn't match.
- **CLI e2e (`tests/cli-e2e.js`):** spawns the real CLI and asserts
  exit codes, stdout/stderr separation, `--json` parseability, bulk
  collision suffixing, overwrite refusal, and stdin piping — the things
  that make it a citizen of shell pipelines, not just a port.
- Both suites join the release checklist next to the existing 48-case
  Puppeteer suite; a tool doesn't count as "CLI-done" until its parity
  case passes.

**Conformance suite (`tests/cli-conformance.js`)** — the §5 contract,
enforced mechanically. It iterates the registry (the same one the GUI
and CLI load) and, for *every* registered tool, asserts:

- `toolcrate <tool> --help` renders with the four contract sections
  (§5.5), and its shared-flags section is identical to the text
  generated from §5.2 — byte for byte, in every tool;
- the generated parser accepts every universal flag and every shared
  concept flag the tool declares, and rejects an unknown flag with
  exit `2`;
- a fixture run under `--json` validates against the §5.4 result
  schema (envelope keys; per-result `status` / `outputs` / `error`);
- the exit-code table holds: clean fixture run → `0`; batch with one
  corrupt input → `1`; batch where every input fails → `3`; unknown
  flag → `2`;
- a registry lint: no option declaration coins a synonym for a shared
  concept, and no shared name is declared with a different type or
  meaning (§5.2).

Because the suite iterates the registry, any future tool — hand-written
or from the Part 2 AI tool-builder — is conformance-tested the moment
it registers. Conformance joins the release checklist alongside the
parity and CLI e2e suites; a tool that breaks the contract fails CI
and does not ship.

## 8. Phasing plan

| Wave | Scope | Size | Notes |
|---|---|---|---|
| **0 — Skeleton** | dual-export core pattern, `cli/toolcrate.mjs`, **generated** arg parsing and `--help` from registry descriptors (§5.5), `--list` / `--version`, the §5 exit-code table and `--json` schema, parity-harness + conformance-suite scaffolding, `ADDING_TOOLS.md` contract update | **M** | proves the bridge end-to-end on `json-formatter` before scaling |
| **1 — Text, data & calculators (18)** | the 6 clean transforms + hash, diff, word-counter, case-converter, password, uuid, timestamp, color + unit, age, bmi, percentage | **M** | every core is already pure; per-tool work is S once the skeleton exists. First shippable CLI |
| **2 — Files on Node-ready libs (6)** | merge/split/rotate-pdf, images-to-pdf, zip-creator, qr-generator | **M** | pdf-lib/JSZip run in Node today; QR needs the PNG-encoder call (§2) |
| **3 — Images & HEIC (5)** | image-convert, resize, rotate, filter, heic-to-jpg | **L** | gated on a **raster-backend spike** (below); HEIC's metadata core is ready and waiting |

**The wave-3 spike** decides the raster backend, with three candidates:
(a) *pure-JS codecs* — `pngjs` + `jpeg-js` (both MIT) cover PNG/JPG
decode+encode, resize/rotate/filter become hand-rolled pixel math
(the transforms themselves are simple); WebP has no good pure-JS codec
and would degrade to "unsupported in CLI v1" or a WASM libwebp;
(b) *@napi-rs/canvas* (Skia, prebuilt per-OS binaries) — closest to
real Canvas semantics including filters, at the cost of native binaries
per platform; (c) *sharp* (libvips) — the e2e suite already uses it,
but it's a testing dependency today, and shipping it changes the size
and licensing picture. The spike measures output parity against the
browser on the existing image fixtures and recommends; Anand picks.

**"Done" (full parity)** = all 29 tools have CLI equivalents, the
parity suite passes on every deterministic tool, the conformance
suite (§7) passes on all 29 — every tool honouring the §5 contract —
and `toolcrate --list` shows the same 29 the GUI's sidebar does.
Each wave ships only when conformance is green for its tools.

## 9. Decisions needed from Anand

*Not* on this list: the uniform interface contract (§5). Anand
settled it on Dec 5, 2026 — it constrains every decision below
rather than competing with them.

1. **Architecture:** Option A, extract-core ⭐ / Option C fallback /
   Option B (not recommended — §3).
2. **Binary name:** `toolcrate` ⭐ / `toolcrate-cli`.
3. **Packaging:** release-asset ZIP requiring Node 18+ ⭐ / Node SEA
   standalone binaries now (bigger downloads, more build work) /
   npm-only.
4. **First CLI release scope:** waves 0+1 (18 text/data tools) ⭐ /
   waves 0+1+2 (24 tools, adds PDF/ZIP/QR).
5. **Release train:** CLI gets its **own release line** — first CLI
   release as **v0.4.0** alongside the app ⭐ — rather than folding
   into the v0.3.1 bundle (which is a finished update-UX fix set,
   already tested at 48/48; the CLI is a feature program, not a fix).
   Either way, app and CLI version numbers stay locked together.
6. **Wave-3 raster backend:** defer to the spike ⭐ / pick now
   (pure-JS / napi-canvas / sharp).

On approval, build proceeds wave by wave on a branch — skeleton first,
parity suite green at each wave — and each release is proposed, not
shipped, for your go-ahead, same as previous ToolCrate releases.
