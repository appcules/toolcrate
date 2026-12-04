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
