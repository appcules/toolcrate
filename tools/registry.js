// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Tool registry — the heart of ToolCrate's extensibility.
//
// Every tool is a plain object registered with ToolRegistry.register():
//
//   ToolRegistry.register({
//     id: "merge-pdf",                 // unique, kebab-case
//     name: "Merge PDF",
//     category: "PDF",                 // sidebar category
//     icon: "📄",                      // one glyph
//     description: "Combine PDFs...", // one line
//     keywords: "pdf combine join",    // search fodder
//     render(container, H) { ... }     // builds the tool UI inside container
//   });
//
// render() gets a helpers object H (see app.js): dropzones, text areas,
// download buttons, result areas. Tools must work fully client-side and
// must not make network calls — that is the product's core promise.
//
// Part 2 (planned): an AI tool-builder generates new tool modules against
// this exact contract and drops them in tools/, no core changes needed.
//
// CLI (Issue #5): a tool may also carry a `cli` descriptor — declarative
// metadata (inputs class, options, examples) from which the command-line
// front-end generates its parser and help, plus a run() that drives the
// tool's core. The computation itself lives in window.ToolCores[id],
// shared verbatim between render() and the CLI: one core, two front-ends.
window.ToolCores = window.ToolCores || {};
window.ToolRegistry = {
  tools: [],
  _ids: new Set(),
  register(tool) {
    if (!tool.id || this._ids.has(tool.id)) throw new Error("Bad or duplicate tool id: " + tool.id);
    for (const k of ["name", "category", "render"]) if (!tool[k]) throw new Error("Tool " + tool.id + " missing " + k);
    this._ids.add(tool.id);
    this.tools.push(tool);
  },
  get(id) { return this.tools.find((t) => t.id === id); },
  categories() { return [...new Set(this.tools.map((t) => t.category))]; },
};

// Dual-export (the vendor/qrcode-generator.js pattern): under Node the CLI
// loader picks the registry up from here; in the browser this is a no-op.
if (typeof module !== "undefined" && module.exports) module.exports = window.ToolRegistry;
