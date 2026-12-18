# ToolCrate User Guide

For ToolCrate v0.6.4 — 34 tools.

ToolCrate is a local-first toolbox: everyday file, PDF, image, data and text
tools that run **entirely on your device**. No uploads, no sign-up, no
server, works offline. If a tool needs a file, the file stays on your
machine; if a tool makes a result, the result is saved on your machine.

This guide is the full manual. If you just want to get going, read
[Quick Start](quick-start.md) first — it gets you productive in ten
minutes — and come back here when you need the details.

> **Keeping this guide current.** The per-tool reference at the end of this
> guide is generated from the tool registry by
> `scripts/generate-user-guide.mjs`. When a new tool ships, the release
> checklist runs the generator and the reference updates itself — a tool
> cannot ship without appearing here. See
> [Release Checklist](release-checklist.md). The prose chapters in this
> file are hand-written and are never overwritten by the generator.

## Contents

- [1. What ToolCrate is](#1-what-toolcrate-is)
- [2. Installing ToolCrate](#2-installing-toolcrate)
- [3. The desktop app](#3-the-desktop-app)
- [4. The command line (CLI)](#4-the-command-line-cli)
- [5. Batch mode](#5-batch-mode)
- [6. Using ToolCrate with an AI agent (MCP server)](#6-using-toolcrate-with-an-ai-agent-mcp-server)
- [7. The Android app](#7-the-android-app)
- [8. Updates](#8-updates)
- [9. Privacy and local-first principles](#9-privacy-and-local-first-principles)
- [10. Troubleshooting](#10-troubleshooting)
- [11. FAQ](#11-faq)
- [Tool reference](#tool-reference) (generated from the registry)

## 1. What ToolCrate is

ToolCrate collects the small file jobs people otherwise do on random
websites — merge a PDF, convert a photo, tidy up JSON, make a QR code —
and does them all locally. There are 34 tools in five groups: **PDF**,
**Images**, **Data**, **Text** and **Utilities**. Every tool has three
front-ends that share one implementation: the desktop/web app, the
command line, and the MCP server for AI agents. Learn a tool once, use
it any of the three ways.

Three promises hold for every tool:

1. **Your files never leave your device.** Tools run in the app on your
   machine. There is no server to upload to, and the app makes no
   network calls while working.
2. **Nothing is overwritten silently.** A result that would clash with
   an existing file gets a `-1`, `-2`, … suffix instead — unless you
   explicitly pass `--force` on the command line.
3. **The original is never modified.** Tools read your files and write
   new ones. If a result is wrong, the original is still there.

## 2. Installing ToolCrate

Download the current release from
<https://github.com/appcules/toolcrate/releases> (or the Appcules Store
at <https://appcules.com/#store>).

- **Windows** — `ToolCrate_<version>_x64-setup.exe` (or the `.msi`).
  Run the installer; ToolCrate appears in the Start menu.
- **macOS** — `ToolCrate_<version>_universal.dmg` (Apple Silicon and
  Intel). Open the disk image and drag ToolCrate to Applications.
- **Linux** — `.deb`, `.rpm`, or AppImage. Install with your package
  manager, or make the AppImage executable and run it.
- **Android** — `ToolCrate_<version>_android.apk` (Android 7.0+).
  Sideload it: download the APK, open it, and allow installing from
  that source when asked. See [§7](#7-the-android-app).
- **iOS** — in progress, pending Apple Developer Program approval.
- **Command line only** — `toolcrate-cli-<version>.zip` needs Node 18+
  and no `npm install`. Unzip it and run `./toolcrate` (see
  [§4](#4-the-command-line-cli)).
- **Web** — ToolCrate is a static site. Developers can run
  `npm run serve` and open <http://localhost:1420>. The web copy has
  no auto-updater; use the desktop app for that.

You do not need an account, a licence key, or an internet connection
to use any tool. The only time ToolCrate goes online is to check for
updates, and only when you ask it to (see [§8](#8-updates)).

## 3. The desktop app

Open ToolCrate and you see the tool list on the left, grouped by
category, and the tool itself on the right.

- **Find a tool** — browse the sidebar, or search by name or keyword
  (try "pdf", "photo", or "json").
- **Give it a file** — drag a file onto the tool, or click to choose
  one. Most file tools accept several files at once; the tool tells
  you when it wants one file, several, or pasted text instead.
- **Run it** — press the tool's button (Convert, Merge, Generate…).
  The result appears below, with a download link. Nothing is saved
  anywhere until you download it, except where the tool says otherwise.
- **Text tools** work the same way with pasted text: paste, press the
  button, copy the result out.

Tips that apply everywhere in the app:

- Results are offered as downloads; your browser or the app asks where
  to save them. The app never writes into your folders unasked.
- If a download would overwrite a file, it gets a numbered suffix.
- The footer has a **Check for updates** button (see
  [§8](#8-updates)).

## 4. The command line (CLI)

The CLI is the same tools, scriptable. It is for people who prefer a
terminal, and for scripts and AI agents that call tools directly.

**Install.** Unzip `toolcrate-cli-<version>.zip` anywhere and run
`./toolcrate` from that folder (Node 18+ required, nothing else to
install). `toolcrate --version` prints the version;
`toolcrate --list` lists all 34 tools.

**The shape of every command.**

```sh
toolcrate <tool> [flags] [inputs...]
```

For example: `toolcrate merge-pdf a.pdf b.pdf`, or
`toolcrate image-resize photo.jpg --max-width 800`. Run
`toolcrate <tool> --help` for any tool's own options — the help is
generated from the same registry as this guide, so it always matches.

### Shared CLI flags

Every tool accepts the same shared flags. Learn them once, use them
everywhere.

| Flag | What it does |
| --- | --- |
| `-o, --output <file>` | Write the output to this file instead of the default name. `-o -` writes binary output to stdout (the only way to get binary on stdout). Not allowed for batch tools — use `--out-dir` instead. |
| `--out-dir <dir>` | Directory for output files (default: the current directory). Created if it does not exist. The right choice for batch tools. |
| `--force` | Overwrite existing output files. Without it, a clashing name gets a `-1`, `-2`, … suffix — output is never silently overwritten. |
| `--recursive` | Recurse into subdirectories of directory inputs. |
| `--json` | Print a machine-readable JSON summary to stdout (progress goes to stderr). For scripts. |
| `--quiet` | Suppress the per-input and tally summary lines. |
| `--verbose` | Extra detail, including stack traces on errors. |
| `-h, --help` | Show help for the tool. |

Boolean flags can be negated with `--no-`: `--no-keep-details`,
`--no-zip`. A `--zip` flag means "also bundle the outputs into a ZIP
archive" and is opt-in — leaving it off writes loose files.

**How input works.** Most tools take file paths, a folder (which is
expanded to the files inside it), or `-` for standard input. Text
tools read from a file if you give one, or from stdin if you pipe to
them: `echo hello | toolcrate hash-generator`. Tools that take
arguments instead of files (unit converter, calculators) take them
positionally: `toolcrate unit-converter 1 mile kilometer`.

**Exit codes.** `0` means everything succeeded; `1` means some inputs
failed; `2` is a usage error (unknown flag, bad value); `3` means
every input failed. Scripts can branch on these.

**Where outputs go.** By default, next to where you ran the command,
under the tool's default output name. `--out-dir` sends them to a
folder of your choice, and `-o` renames a single output. Batch tools
reject `-o` (one name cannot cover many outputs) and tell you to use
`--out-dir`.

## 5. Batch mode

Several tools process many files in one run: HEIC to JPG, RAW to JPG,
Compress PDF, and any tool you hand a folder or a wildcard (`*.pdf`).
Batch runs are sequential, one file at a time, so memory stays bounded
even for large photos — a 50 MP RAW file is developed alone, not
alongside nine others.

In the app, batch tools show progress ("Converting 3 of 12…") and one
row per file, so a failure in one file does not hide the rest. When
two or more files succeed, the app also offers a ZIP of all the
results. On the CLI the same applies: each file reports `ok <input>
-> <output>`, failures are listed per file, and `--zip` adds one ZIP
for the whole run.

## 6. Using ToolCrate with an AI agent (MCP server)

`toolcrate mcp` exposes all 34 tools to an AI agent — Claude Code,
Claude Desktop, or any MCP client — over stdio JSON-RPC. The agent
asks ToolCrate to do the file work, still entirely on your device, in
folders you allow. It is off by default; nothing starts it unless you
configure your agent to. The point is twofold: you can ask for file
work in plain language ("convert all the HEIC photos in Downloads to
JPG") instead of typing command-line flags, and the work happens
locally, so files are not uploaded and the agent does not have to pull
file contents into its context to process them.

The full setup guide — Claude Code and Claude Desktop configuration,
example prompts, the allowed-folders safety boundary, the call log, and
troubleshooting — is in [Using the MCP Server](using-mcp-server.md).
That guide is written and verified separately; this section is only the
summary. In short: allowed folders default to Documents and Downloads
(configurable in `~/.toolcrate/mcp.json`), every call is logged to
`~/.toolcrate/mcp-calls.log` (view it with `toolcrate mcp --log`), and
the CLI's never-overwrite rule applies to agent calls too.

## 7. The Android app

The Android app is the same toolbox, built for a phone. Install the
APK from the release page (Android 7.0+; sideloading — open the APK
and allow installing from that source when asked). Tools work the same
way: pick a tool, choose files, download the result.

Two differences from desktop: there is no auto-updater plugin on
Android, so updates are checked from the footer — tap **Check for
updates** and, if a newer version exists, the app offers the APK
download right there. And heavy jobs (a full-resolution RAW develop)
use more memory on a phone, so prefer Preview or Fast mode for quick
looks and reserve Full for when quality matters.

## 8. Updates

- **Desktop (v0.2.0 or later):** the app checks for updates on launch
  and offers a one-click update — or click **Check for updates** in the
  footer any time. The check reads `latest.json` from the GitHub
  releases page and compares versions; if the check fails (for
  example, no internet), it says so instead of silently doing nothing.
  On v0.1.x, download the new version manually once; auto-update
  exists from v0.2.0 onward.
- **Android:** footer **Check for updates** offers the new APK when
  one exists (see [§7](#7-the-android-app)).
- **CLI:** no auto-update. Download the new CLI zip from the release
  page and replace the old folder.
- **Web:** there is no updater in a plain browser copy.

## 9. Privacy and local-first principles

- **No uploads.** Tools run on your device. ToolCrate makes no network
  calls while working; the only network use is the update check, which
  you trigger.
- **No account, no tracking.** There is nothing to sign up for and no
  analytics. The MCP call log lives on your machine
  (`~/.toolcrate/mcp-calls.log`) and is never sent anywhere.
- **Your files stay yours.** Tools read inputs and write new outputs;
  originals are never modified, and outputs are never silently
  overwritten.
- **Decoders are vendored, not downloaded.** The HEIC decoder
  (libheif, LGPL-3.0) and the RAW decoder (LibRaw via rawconvert-wasm,
  LGPL-2.1 / CDDL-1.0) ship inside the app as separate, unmodified
  files and are loaded only when the tool that needs them runs — the
  RAW preview mode needs no decoder at all. See `vendor/NOTICE-heic.md`
  and `vendor/NOTICE-raw.md`.
- **Licence.** ToolCrate is source-available under the Business Source
  License 1.1 (see `LICENSE`): free for your own use, including
  commercial use of the app itself, but not for providing third
  parties — free or paid, standalone, bundled, hosted, or embedded —
  with a product or service that competes with ToolCrate or any
  individual tool or feature in it. Each release converts to GPL-3.0
  four years after its release date. v0.4.0 and earlier remain MIT,
  irrevocably. Third-party libraries in `vendor/` keep their own
  licences.

## 10. Troubleshooting

- **"Choose a file first" / a tool does nothing.** The tool needs an
  input before its button works. Drop a file on the tool or click to
  choose one; for text tools, paste text first.
- **A file is rejected.** Check the tool's accepted formats in the
  reference below (for example, Images to PDF takes JPG and PNG only —
  convert other formats first). Camera RAW files go to RAW to JPG, not
  to Image Converter.
- **The result is not where you expected (CLI).** Outputs go to the
  current directory unless you pass `--out-dir`; `-o` is rejected for
  batch tools — use `--out-dir`.
- **A file got a `-1` suffix.** That is the never-overwrite rule: a
  file with that name already existed. Pass `--force` to overwrite, or
  move the old file away.
- **A CLI command exits with code 2.** That is a usage error: an
  unknown flag, a bad value, or `-o` on a batch tool. Run
  `toolcrate <tool> --help` and check the flag name.
- **A PDF has no text to extract.** Scanned PDFs contain images, not
  text. PDF to Markdown cannot invent text from them; OCR is on the
  roadmap.
- **RAW to JPG is slow or the app feels heavy.** Use Preview (instant)
  or Fast for quick looks. Full develop on a 50 MP file is the
  slowest, most memory-hungry mode by design — on a phone, avoid it.
- **"Couldn't check for updates."** The update check needs internet.
  Check the connection and try again; or download the new version
  manually from the releases page.
- **MCP server not showing up in your agent.** See the troubleshooting
  section of [Using the MCP Server](using-mcp-server.md).
- **Something else is wrong.** Open an issue at
  <https://github.com/appcules/toolcrate/issues> with the tool name,
  what you tried, and the error message. Please do not attach private
  files — ToolCrate never uploads your files, and issue reports
  should not either.

## 11. FAQ

**Is ToolCrate free?** Yes — free for your own use, including
commercial use of the app itself. See the licence note in
[§9](#9-privacy-and-local-first-principles).

**Does it work offline?** Yes. Every tool runs locally; only the
update check needs internet, and only when you ask for it.

**Do I need an account?** No. There is no sign-up anywhere.

**Where do my files go?** Nowhere. They stay on your device; results
are saved where you choose.

**Can I use it from the command line?** Yes — the CLI zip ships the
same 34 tools; see [§4](#4-the-command-line-cli).

**Can my AI agent use it?** Yes, via the MCP server; see
[§6](#6-using-toolcrate-with-an-ai-agent-mcp-server).

**Which platforms?** Windows, macOS, Linux, Android. iOS is in
progress, pending Apple Developer Program approval.

**How do I request a feature or report a bug?** GitHub Issues for bugs
and feature requests, GitHub Discussions for questions and ideas:
<https://github.com/appcules/toolcrate/discussions>. A free GitHub
account is all you need.

---

<!-- BEGIN GENERATED REFERENCE - do not edit by hand -->

_Generated from the tool registry by `scripts/generate-user-guide.mjs` — do not edit this section by hand. ToolCrate v0.6.4, 34 tools._

## PDF

### Merge PDF (`merge-pdf`)

Combine several PDFs into one, in the order you add them.

**When to use it:** Joining several PDFs into one document — for example, combining scanned chapters, or bundling forms before sending them.
**Tips:** Files are merged in the order you add them (in the CLI, the order on the command line). Reorder in the app by removing and re-adding.

**Accepts:** .pdf
**Input:** Several files, combined into one result
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate merge-pdf a.pdf b.pdf
toolcrate merge-pdf *.pdf --out-dir combined
```

### Split PDF (`split-pdf`)

Extract a page range into a new PDF, or split every page into its own file (ZIP).

**When to use it:** Pulling a few pages out of a long PDF, or breaking a PDF into one file per page.
**Tips:** Give a range like 1-3 to extract just those pages. Without a range, every page becomes its own PDF — use --zip on the CLI (or the ZIP option in the app) to get them as one download.

**Accepts:** .pdf
**Input:** One file
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--zip** — Write the per-page PDFs as one ZIP (split-pages.zip) instead of separate files.
- **--range** — Page range to extract, e.g. 1-3. Without it, every page becomes its own PDF.

**CLI examples:**

```sh
toolcrate split-pdf doc.pdf --range 1-3
toolcrate split-pdf doc.pdf --zip
```

### Rotate PDF (`rotate-pdf`)

Rotate every page of a PDF by 90°, 180° or 270°.

**When to use it:** Fixing a PDF where every page is sideways or upside down, typically after scanning.
**Tips:** Every page is rotated by the same angle. If only some pages are wrong, split those pages out, rotate them, and merge again.

**Accepts:** .pdf
**Input:** One file
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--angle** (90 / 180 / 270) — default: `90` — Rotation in degrees, clockwise.

**CLI examples:**

```sh
toolcrate rotate-pdf scan.pdf
toolcrate rotate-pdf scan.pdf --angle 180 -o fixed.pdf
```

### Images to PDF (`images-to-pdf`)

Turn a set of images (JPG/PNG) into one PDF, one image per page.

**When to use it:** Turning a set of photos or scans into a single PDF — for example, a form photographed page by page.
**Tips:** One image per page, in the order you add them. JPG and PNG are accepted; other formats need converting first (Image Converter).

**Accepts:** .jpg, .jpeg, .png
**Input:** Several files, combined into one result
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate images-to-pdf page1.png page2.jpg
toolcrate images-to-pdf scans/ -o scans.pdf
```

### Compress PDF (`compress-pdf`)

Make a PDF smaller on your device — text stays text, nothing is uploaded.

**When to use it:** Making a PDF small enough to email or upload — scanned documents are the usual case.
**Tips:** Text stays text; only embedded images are re-encoded. Start with Balanced; step to Smaller or Smallest only if the file is still too big. On the CLI this tool is a batch tool, so use --out-dir, not -o.

**Accepts:** .pdf
**Input:** One or more files, processed one at a time
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--mode** (balanced / smaller / smallest) — default: `balanced` — Compression preset — the app's preset selector (balanced 200 DPI/q82, smaller 150/q72, smallest 100/q60).
- **--quality** — Override the preset's JPEG quality for re-encoded images (1-100).
- **--dpi** — Override the preset's image DPI ceiling (positive number).
- **--zip**

**CLI examples:**

```sh
toolcrate compress-pdf scan.pdf
toolcrate compress-pdf *.pdf --mode smaller
toolcrate compress-pdf docs/ --zip
```

### Markdown to PDF (`markdown-to-pdf`)

Turn Markdown into a clean, typeset PDF — headings, lists, tables and code, all on your device.

**When to use it:** Turning notes or a README written in Markdown into a clean, printable PDF.
**Tips:** Headings, lists, tables and code blocks are typeset for you. Page size (letter/A4) and margins are options, not defaults you have to fight.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--page-size** (letter / a4) — default: `letter` — Page size.
- **--margin** (narrow / normal / wide) — default: `normal` — Margin preset.

**CLI examples:**

```sh
toolcrate markdown-to-pdf notes.md
cat README.md | toolcrate markdown-to-pdf --page-size a4 -o readme.pdf
```

### PDF to Markdown (`pdf-to-markdown`)

Extract a PDF's text as Markdown — headings, paragraphs and lists rebuilt from the layout, on your device. Best-effort: a PDF doesn't store structure, and scanned PDFs have no text to extract.

**When to use it:** Getting the text out of a PDF so you can edit it as Markdown.
**Tips:** Best-effort: a PDF does not store structure, so headings and lists are rebuilt from the layout and may need a tidy-up. Scanned PDFs contain no text at all, so there is nothing to extract — OCR is on the roadmap, not in this release.

**Accepts:** .pdf
**Input:** One file
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate pdf-to-markdown report.pdf
toolcrate pdf-to-markdown report.pdf -o report.md
```

## Images

### Image Converter (`image-convert`)

Convert an image between PNG, JPG and WebP.

**When to use it:** Changing an image's format — PNG to JPG for a smaller file, JPG to PNG when you need lossless, or anything to WebP for the web.
**Tips:** The quality slider only affects JPG and WebP output; PNG is always lossless. Converting JPG to PNG will not restore quality already lost.

**Accepts:** .png, .jpg, .jpeg, .webp
**Input:** One file
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--to** (png / jpg / webp) — default: `png` — Format to convert to.
- **--quality**

**CLI examples:**

```sh
toolcrate image-convert photo.jpg --to png
toolcrate image-convert photo.png --to jpg --quality 85
```

### Resize & Compress Image (`image-resize`)

Shrink an image to a max width and quality — great for emailing photos.

**When to use it:** Shrinking a photo to email it, or to fit a website's size limit.
**Tips:** Give a maximum width; the height follows to keep the shape. Images are never enlarged — a small image stays small.

**Accepts:** .png, .jpg, .jpeg, .webp
**Input:** One file
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--max-width** — default: `1200` — Maximum width in pixels (never upscales).
- **--quality** — default: `82`

**CLI examples:**

```sh
toolcrate image-resize photo.jpg --max-width 800
toolcrate image-resize photo.png --quality 70
```

### Rotate & Flip Image (`image-rotate`)

Rotate an image 90° either way, or flip it horizontally/vertically.

**When to use it:** Fixing a photo that came out sideways, or mirroring one.
**Tips:** Clockwise and counter-clockwise turn 90 degrees; the two flip options mirror horizontally or vertically.

**Accepts:** .png, .jpg, .jpeg, .webp
**Input:** One file
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--mode** (cw / ccw / fh / fv) — cw = 90° right, ccw = 90° left, fh = flip horizontal, fv = flip vertical.

**CLI examples:**

```sh
toolcrate image-rotate photo.jpg --mode cw
toolcrate image-rotate photo.png --mode fh
```

### Image Filters (`image-filter`)

Apply grayscale, sepia or invert to an image.

**When to use it:** A quick look change — black-and-white, sepia, inverted colours, or a punchier vivid version.
**Tips:** The result is a new image; your original is untouched. For a stronger edit, use a photo editor — this tool is one-tap filters only.

**Accepts:** .png, .jpg, .jpeg, .webp
**Input:** One file
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--mode** (grayscale / sepia / invert / vivid) — default: `grayscale` — Which filter to apply (vivid = contrast + saturation, as in the app).

**CLI examples:**

```sh
toolcrate image-filter photo.jpg --mode grayscale
toolcrate image-filter photo.png --mode vivid
```

### HEIC to JPG (`heic-to-jpg`)

Convert iPhone HEIC photos to JPG in bulk — right on your device.

**When to use it:** Converting iPhone photos (HEIC) to JPG so they open anywhere — for sharing, uploading, or printing.
**Tips:** Drop in a whole batch at once. Keeping photo details preserves the date, camera and place in the JPG — untick it if you are sharing publicly and do not want the location attached.

**Accepts:** .heic, .heif
**Input:** One or more files, processed one at a time
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--quality** — default: `92`
- **--keep-details** — default: `true` — Keep the photo's EXIF details (date taken, camera, place) in the JPG.
- **--zip**

**CLI examples:**

```sh
toolcrate heic-to-jpg *.heic
toolcrate heic-to-jpg IMG_1042.heic --quality 85 --no-keep-details
toolcrate heic-to-jpg photos/ --zip
```

### RAW to JPG (`raw-to-jpg`)

Convert camera RAW photos (Sony ARW, Nikon NEF, Canon CR2/CR3, Fujifilm RAF, DNG…) to JPG — fast embedded preview or full RAW develop, right on your device.

**When to use it:** Converting camera RAW files (Sony, Nikon, Canon, Fujifilm, DNG and more) to JPG.
**Tips:** Preview is near-instant because it reuses the JPEG your camera already embedded. Full develops every sensor pixel and is the best quality — but on a 50 MP file it is slow and uses a lot of memory, so use Fast or Balanced for quick looks. If a file has no embedded preview, Preview falls back to a half-size develop and says so.

**Accepts:** .arw, .nef, .cr2, .cr3, .raf, .orf, .rw2, .pef, .dng
**Input:** One or more files, processed one at a time
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--mode** (preview / fast / balanced / full) — default: `fast` — Speed/quality scale: preview = the JPEG embedded in the RAW file (fastest; falls back to a half-resolution develop when a file has no embedded preview); fast = half-resolution demosaic downscaled to 1/4 linear size; balanced = half-resolution demosaic (1/2 linear size); full = demosaic at full resolution (slowest, best quality).
- **--quality** — default: `92`
- **--keep-details** — default: `true` — Keep the photo's EXIF details (date taken, camera, place) in the JPG.
- **--zip**

**CLI examples:**

```sh
toolcrate raw-to-jpg photo.arw
toolcrate raw-to-jpg photo.nef --mode preview
toolcrate raw-to-jpg photos/ --mode full --quality 90 --zip
toolcrate raw-to-jpg photo.arw --mode balanced
toolcrate raw-to-jpg photos/ --out-dir converted --mode fast
```

### Passport Photo (`passport-photo`)

Turn a selfie into a passport-size photo for the country you choose — guides, print size and a printable sheet, all on your device.

**When to use it:** Making a passport-size photo from a selfie for a chosen country/document (US, India passport/OCI/visa, UK, Germany, France, Canada, China, Australia), with crown/chin guides, optional background fixing, and an optional printable sheet.
**Tips:** Use “Take selfie” to capture with your device camera (compliance guides overlaid; the photo never leaves your device) or drop in an existing selfie. Drag and zoom until the crown is on the crown line and the chin is inside the shaded band, or use Auto-position. Fix background replaces the background with the preset's required colour on-device after a one-time opt-in model download (26.8 MiB, then offline) — but some authorities reject altered photos, so check your preset's rules and compare with the original. To print: in India, digital upload is the main route (Passport Seva / OCI accept the exported file); for physical prints a local studio prints the 4×6 sheet for roughly ₹20–50 and cuts it, or order online (Zoomin, Printo, Photojaanic). In the US, a CVS/Walgreens/Walmart photo counter prints a 4×6 for about 30–50 cents; elsewhere use a photo counter or glossy photo paper at home. Always print at 100% / actual size, never “fit to page” (scaling changes the dimensions and can cause rejection); at a kiosk turn off auto-enhance and auto-crop, then cut along the light guides.

**Accepts:** .jpg, .jpeg, .png, .webp
**Input:** One file
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--country** (us / india-passport / india-oci / india-visa / uk / germany / france / canada / china / australia) — default: `us` — Country/document preset: us (United States — passport), india-passport (India — passport), india-oci (India — OCI), india-visa (India — regular visa), uk (United Kingdom — passport), germany (Germany — passport (Schengen)), france (France — passport / ID (Schengen)), canada (Canada — passport), china (China — passport), australia (Australia — passport).
- **--to** (jpg / png) — default: `jpg` — Output format.
- **--sheet** (none / 4x6 / a4) — default: `none` — Also produce a printable sheet (4x6 in or A4 at 300 dpi) with exact-size copies and cut guides.
- **--quality** — default: `92`
- **--zoom** — default: `1` — Crop zoom relative to the largest preset-shaped crop (1 = whole frame).
- **--center-x** — default: `50` — Crop centre, percent of image width.
- **--center-y** — default: `42` — Crop centre, percent of image height.
- **--fix-background** — default: `false` — Replace the background with the preset's required colour (MODNet portrait matting, on-device). Needs the opt-in model pack — see --allow-model-download. Some authorities reject altered photos; a warning is included in the result.
- **--auto-position** — default: `false` — Detect the face (YuNet, on-device) and frame the crop to the preset's head/eye guides automatically, overriding --zoom/--center-x/--center-y. Needs the opt-in model pack.
- **--allow-model-download** — default: `false` — Allow the one-time download of the background-fix model pack (26.8 MiB: ONNX Runtime + MODNet + YuNet) from pinned, SHA-256-verified URLs. Cached locally; offline afterwards. Without this flag nothing is ever downloaded.

**CLI examples:**

```sh
toolcrate passport-photo selfie.jpg --country us -o passport.jpg
toolcrate passport-photo selfie.jpg --country uk --sheet 4x6
toolcrate passport-photo selfie.jpg --country india-oci --out-dir out
toolcrate passport-photo selfie.png --country china --to png --zoom 1.4 --center-y 42
toolcrate passport-photo selfie.jpg --country france --fix-background --auto-position --allow-model-download
```

## Data

### JSON Formatter (`json-formatter`)

Pretty-print, validate and minify JSON.

**When to use it:** Making minified or messy JSON readable, or checking that a JSON file is valid at all.
**Tips:** Paste JSON or drop in a file. Invalid JSON is reported with the position of the problem instead of silently failing.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate json-formatter data.json
cat data.json | toolcrate json-formatter
```

### JSON Minifier (`json-minify`)

Collapse JSON to a single compact line.

**When to use it:** Shrinking JSON to a single compact line for storage or transmission.
**Tips:** The result is still valid JSON — just without the whitespace. Use the Formatter to go back.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate json-minify data.json
```

### CSV to JSON (`csv-to-json`)

Convert CSV (first row = headers) into a JSON array of objects.

**When to use it:** Turning a spreadsheet export (CSV) into JSON for an app or a script.
**Tips:** The first row must be the column headers; each row after it becomes one JSON object.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate csv-to-json data.csv -o data.json
cat data.csv | toolcrate csv-to-json
```

### JSON to CSV (`json-to-csv`)

Convert a JSON array of flat objects into CSV.

**When to use it:** Turning JSON data into a CSV you can open in a spreadsheet.
**Tips:** Works on a JSON array of flat objects (no nested objects or arrays inside). Nested data needs flattening first.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate json-to-csv data.json -o data.csv
```

### Base64 Encode / Decode (`base64`)

Encode text to Base64, or decode Base64 back to text (UTF-8 safe).

**When to use it:** Encoding text so it survives places that only accept plain characters, or decoding Base64 back to readable text.
**Tips:** Choose Encode or Decode first — the tool will not guess. It is UTF-8 safe, so non-English text round-trips correctly.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--encode**
- **--decode**

**CLI examples:**

```sh
toolcrate base64 --encode notes.txt
echo aGVsbG8= | toolcrate base64 --decode
```

### URL Encode / Decode (`url-codec`)

Percent-encode text for URLs, or decode a percent-encoded string.

**When to use it:** Making text safe to put in a web address, or reading back a percent-encoded URL.
**Tips:** Encoding turns spaces and special characters into %XX codes; decoding reverses it. A URL that is already encoded should not be encoded twice.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--encode**
- **--decode**

**CLI examples:**

```sh
toolcrate url-codec --encode page.txt
echo 'hello%20world' | toolcrate url-codec --decode
```

### Hash Generator (`hash-generator`)

SHA-1 / SHA-256 / SHA-384 / SHA-512 hashes of any text.

**When to use it:** Fingerprinting a piece of text — for example, checking a file's contents against a published checksum.
**Tips:** All four hashes (SHA-1, SHA-256, SHA-384, SHA-512) are shown at once. Even one changed character produces a completely different hash.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate hash-generator notes.txt
echo hello | toolcrate hash-generator
```

### Diff Checker (`diff-checker`)

Compare two texts line by line — see what was added and removed.

**When to use it:** Seeing exactly what changed between two versions of a text.
**Tips:** Comparison is line by line: added lines and removed lines are marked. For whole-file comparison, give two files; on the CLI the second input can be stdin.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate diff-checker old.txt new.txt
toolcrate diff-checker old.txt - < new.txt
```

## Text

### Word Counter (`word-counter`)

Count words, characters, sentences, paragraphs and reading time.

**When to use it:** Counting words and characters in an essay, article or document — and seeing the estimated reading time.
**Tips:** Counts words, characters (with and without spaces), sentences, paragraphs and reading time in one go.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate word-counter notes.txt
echo 'Hello world. Another sentence here.' | toolcrate word-counter
```

### Case Converter (`case-converter`)

UPPERCASE, lowercase, Title Case, camelCase, snake_case and more.

**When to use it:** Changing the capitalisation of text — a heading to Title Case, a label to snake_case, or a sentence to camelCase for code.
**Tips:** Pick the target case first. Sentence case capitalises the first word only; Title Case capitalises each word.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--mode** (uppercase / lowercase / title / sentence / camel / snake / kebab) — Which case to convert to.

**CLI examples:**

```sh
toolcrate case-converter --mode uppercase notes.txt
echo 'hello world' | toolcrate case-converter --mode camel
```

### Password Generator (`password-generator`)

Strong random passwords, generated locally with crypto-grade randomness.

**When to use it:** Creating a strong random password for a new account.
**Tips:** Passwords are generated on your device with crypto-grade randomness and are never stored or sent anywhere. Make it longer for important accounts; generate several and pick one you can store in a password manager.

**Input:** No input — generates its own output
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--length** — default: `20` — Password length, 6–128.
- **--count** — default: `1`

**CLI examples:**

```sh
toolcrate password-generator
toolcrate password-generator --length 24 --count 3
```

### UUID Generator (`uuid-generator`)

Generate random UUID v4 values, one or in bulk.

**When to use it:** Getting random unique IDs — for database rows, file names, or test data.
**Tips:** Generates UUID v4 values. Ask for more than one at a time with the count option.

**Input:** No input — generates its own output
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--count** — default: `5`

**CLI examples:**

```sh
toolcrate uuid-generator
toolcrate uuid-generator --count 10
```

### Timestamp Converter (`timestamp-converter`)

Convert Unix timestamps to dates, and dates back to timestamps.

**When to use it:** Reading a Unix timestamp as a date, or turning a date into a Unix timestamp for code or logs.
**Tips:** Give a timestamp in seconds (10 digits) or a date like 2026-12-03. The result shows local time, UTC and ISO 8601 together.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate timestamp-converter 1764800000
toolcrate timestamp-converter 2026-12-03
```

### Color Converter (`color-converter`)

Convert colors between HEX, RGB and HSL, with a live swatch.

**When to use it:** Translating a colour between HEX, RGB and HSL — for design work or CSS.
**Tips:** Type a HEX code with or without the leading #. The app shows a live swatch so you can see the colour as you convert it.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate color-converter '#D97757'
toolcrate color-converter D97757
```

### QR Code Generator (`qr-generator`)

Make a QR code for any text or link, and download it as PNG.

**When to use it:** Making a QR code for a link, a Wi-Fi password, or any short text — to print or share.
**Tips:** The result downloads as a PNG. Longer text makes a denser code that is harder to scan, so keep the content short.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate qr-generator page.txt -o qrcode.png
echo https://appcules.com | toolcrate qr-generator
```

## Utilities

### Unit Converter (`unit-converter`)

Length, weight, temperature and data-size conversions.

**When to use it:** Converting between units — miles to kilometres, pounds to kilograms, Fahrenheit to Celsius, GB to MB.
**Tips:** Pick a group first (Length, Weight, Data, Temperature). The two units must be in the same group — you cannot convert miles to kilograms.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate unit-converter 1 mile kilometer
```

### ZIP Creator (`zip-creator`)

Bundle any files into a single ZIP archive.

**When to use it:** Bundling several files into one ZIP to send or store together.
**Tips:** Add files or a whole folder. The ZIP is named archive.zip unless you rename it with -o on the CLI.

**Input:** Several files, combined into one result
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate zip-creator report.pdf photo.jpg notes.txt
toolcrate zip-creator docs/ -o docs.zip
```

### Age Calculator (`age-calculator`)

Exact age from a date of birth — years, months, days, and total days lived.

**When to use it:** Working out an exact age from a date of birth — years, months and days.
**Tips:** Enter the birth date as YYYY-MM-DD. The --today option (CLI) pins 'today' to a date, which is useful for reproducible results.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--today** — Override 'today' (YYYY-MM-DD) — for reproducible results

**CLI examples:**

```sh
toolcrate age-calculator 1969-02-15
toolcrate age-calculator 1969-02-15 --today 2026-12-05
```

### BMI Calculator (`bmi-calculator`)

Body Mass Index from height and weight (metric or US units).

**When to use it:** Working out Body Mass Index from height and weight.
**Tips:** The app accepts metric or US units; the CLI takes feet, inches and pounds. The result is general information only, not medical advice.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).

**CLI examples:**

```sh
toolcrate bmi-calculator 5 9 170
```

### Percentage Calculator (`percentage-calculator`)

What is X% of Y? X is what % of Y? Percentage change between two numbers.

**When to use it:** Percentage sums — what is 20% of 50, what percent 10 is of 50, or the percentage change between two numbers.
**Tips:** Pick the operation first: 'of', 'what percent', or 'change'. On the CLI that is the --mode option.

**Input:** Text — a file, pasted text, or piped input
**MCP:** yes — available to AI agents via `toolcrate mcp`

**Options:**

- **--mode** (of / what-percent / change) — Which operation to perform.

**CLI examples:**

```sh
toolcrate percentage-calculator 20 50 --mode of
```

<!-- END GENERATED REFERENCE -->
