# ToolCrate Quick Start

Get productive in ten minutes. For the full manual, see
[User Guide](user-guide.md).

## 1. Install (2 minutes)

Download the current release from
<https://github.com/appcules/toolcrate/releases> (or the Appcules Store
at <https://appcules.com/#store>).

- **Windows** — run `ToolCrate_<version>_x64-setup.exe` (or the `.msi`).
- **macOS** — open `ToolCrate_<version>_universal.dmg` and drag
  ToolCrate to Applications.
- **Linux** — install the `.deb` / `.rpm`, or run the AppImage.
- **Android** — open `ToolCrate_<version>_android.apk` and allow
  installing from that source when asked (Android 7.0+).
- **Command line only** — unzip `toolcrate-cli-<version>.zip` (needs
  Node 18+, nothing else to install) and run `./toolcrate`.

No account, no licence key, no internet needed. Your files never leave
your device.

## 2. Your first three tasks

### Convert an image

1. Open ToolCrate, pick **Image Converter** in the Images group.
2. Drop `photo.jpg` on it (or click to choose).
3. Choose **JPG**, **PNG** or **WebP** and press **Convert**.
4. Download the result. Done — the original is untouched.

Command line: `toolcrate image-convert photo.jpg --to png`

### Merge two PDFs

1. Pick **Merge PDF**.
2. Drop `a.pdf` and `b.pdf` on it, in the order you want them.
3. Press **Merge** and download the combined PDF.

Command line: `toolcrate merge-pdf a.pdf b.pdf`

### Convert iPhone photos to JPG

1. Pick **HEIC to JPG**.
2. Drop in a whole batch of `.heic` files at once.
3. Press **Convert all**. With two or more files you also get a ZIP
   of all the results.

Command line: `toolcrate heic-to-jpg *.heic`

Camera RAW files work the same way with **RAW to JPG** — start with
**Preview** (near-instant) and use **Full** only when quality matters
most.

## 3. Where do files go?

Results are offered as downloads — you choose where to save them.
ToolCrate never writes into your folders unasked, never modifies your
originals, and never overwrites a file silently (a clash gets a `-1`,
`-2`, … suffix instead). On the command line, outputs go to the
current directory unless you pass `--out-dir <folder>`.

## 4. Getting help

- **This guide's big sibling:** [User Guide](user-guide.md) — every
  tool, the CLI, batch mode, the MCP server, updates, troubleshooting.
- **Use ToolCrate with an AI agent:** [Using the MCP
  Server](using-mcp-server.md) — hook it up to Claude Code or Claude
  Desktop and ask for file work in plain language.
- **Questions, ideas, tips:** GitHub Discussions —
  <https://github.com/appcules/toolcrate/discussions>
- **Bugs and feature requests:** GitHub Issues —
  <https://github.com/appcules/toolcrate/issues>

## 5. Next steps

- **Updates:** the desktop app offers new versions on launch, or use
  **Check for updates** in the footer any time.
- **Power users:** the CLI ships the same tools — run
  `toolcrate --list` to see all 33, and `toolcrate <tool> --help`
  for any tool's options.
