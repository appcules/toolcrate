# Adding a tool to ToolCrate

A tool is one `ToolRegistry.register({...})` call. Nothing else in the core
needs to change — this contract is what Part 2's AI tool-builder will target.

## The contract

```js
ToolRegistry.register({
  id: "kebab-case-unique-id",
  name: "Human Name",
  category: "PDF" | "Images" | "Data" | "Text" | "Utilities" | (new category ok),
  icon: "🧰",                    // one emoji glyph
  description: "One line, shown on the card.",
  keywords: "search words users might type",
  render(container, H) { /* build UI into container */ },
  cli: { /* see "The CLI twin" below */ }
});
```

## The CLI twin (Issue #5)

Every tool is born with a command-line twin. The computation lives in
**one core** — `ToolCores[id]`, a plain function in the same category
file — and both `render()` and the CLI call it. Never write a second,
CLI-only copy of a tool's logic.

The `cli` descriptor is declarative; the CLI engine (`cli/toolcrate.js`)
generates the argument parser and the `--help` text from it. Hand-written
per-tool parsers or help are not allowed — that is what keeps every
tool's command line shaped the same (design-cli.md §5):

```js
cli: {
  mcp: true,   // REQUIRED: is an AI agent allowed to run this tool via the MCP server (design-mcp-server.md §4)? true only if the tool is fully local and deterministic; a tool needing the network/account/cloud is false. The conformance suite rejects a missing declaration.
  inputs: "text" | "single" | "batch" | "combine" | "none",
  // text tools: take: "text" (read a file/stdin) or "args" (positional values)
  options: [
    { name: "quality", kind: "shared" },              // a shared concept: one name, everywhere
    { name: "angle", kind: "tool", type: "number", values: [90, 180, 270], default: 90, help: "…" },
  ],
  examples: ["toolcrate my-tool in.txt -o out.txt"],
  smoke: { stdin: "…" },                              // minimal run the conformance suite executes
  run(ctx) { /* call ToolCores[id]; return { text } | { data } | { values } | { artifacts } */ },
}
```

Rules:

- **Shared flags are not yours to redefine.** Every tool automatically
  accepts `-o/--output`, `--out-dir`, `--force`, `--recursive`, `--json`,
  `--quiet`, `--verbose`, `--help`. Shared *concepts* (`--quality`,
  `--dpi`, `--mode`, `--encode`/`--decode`, `--count`, `--zip`) are
  declared with `kind: "shared"` and mean the same thing in every tool.
  A tool-specific flag covers a concept unique to that tool, and may
  never be a synonym for a shared one (`--qty` is rejected by the
  conformance lint).
- **Cores are loadable under Node:** no `document`, no DOM, no network at
  load time or inside the core. Browser-only engines (Canvas) stay in
  `render()` or behind a backend the core receives.
- `tests/conformance.js` mechanically checks every descriptor against
  the contract; `tests/parity.js` proves CLI output matches the core
  (which is what the GUI runs). A tool isn't done until both pass.

## Helpers (the `H` object)

- `H.el(tag, className, text)` — create an element.
- `H.dropzone({accept, multiple, label, onFiles})` — drag/drop + click file
  picker with a file list; `onFiles` gets a File or File[].
- `H.textIO({inputPlaceholder, outputPlaceholder})` — returns
  `{wrap, input, output, err}`: two textareas and an error line.
- `H.button(label, onClick, secondary?)`, `H.row(...children)`,
  `H.resultArea()`, `H.download(blob, filename)` (returns a download link
  element), `H.readImage(file)` → Promise<HTMLImageElement>.

## Rules every tool must follow

1. **Fully client-side.** No network calls, no external CDNs, no analytics.
   Files are processed in memory and offered back as downloads.
2. **Vendored libraries only**, loaded in `index.html` before the tool files:
   `PDFLib` (pdf-lib), `JSZip`, `qrcode` (qrcode-generator). New libraries go
   in `vendor/` and must be MIT/Apache/BSD-style licensed.
3. **Handle errors gracefully** — show a message in an `.error` element or the
   textIO `err` line; never throw past `render` (the shell catches, but the
   user experience is worse).
4. **One file per category** in `tools/` (e.g. `tools-pdf.js`), wrapped in an
   IIFE. New category files must be added as a `<script>` tag in `index.html`
   after `tools/registry.js`.

## Part 2 (planned): AI tool-builder

A "＋ New tool" flow where the user describes a tool in plain words; an AI
(coding model, user's own key or local model) generates a module against this
contract, it is syntax-checked and registered live, then saved into `tools/`
so it persists. Generated tools run in the same page sandbox as built-ins, so
rule 1 is enforced by review + a lint pass that rejects `fetch(`, `XMLHttpRequest`,
`WebSocket`, and external URLs in generated code.
