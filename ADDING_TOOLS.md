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
  render(container, H) { /* build UI into container */ }
});
```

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
