// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Node loader for ToolCrate's browser-oriented modules.
//
// The web build has no module system: config.js and tools/*.js are plain
// scripts that attach to window globals. Under Node we make window an
// alias of globalThis, pre-load the vendored UMD libraries the same way
// index.html's <script> tags do, then require the very same files. The
// tool files only touch `document` inside render()/handlers, never at
// load time — that rule is what keeps them loadable here.
"use strict";
const path = require("path");

const ROOT = path.join(__dirname, "..");

global.window = globalThis;
global.PDFLib = require(path.join(ROOT, "vendor", "pdf-lib.min.js"));
global.JSZip = require(path.join(ROOT, "vendor", "jszip.min.js"));
global.qrcode = require(path.join(ROOT, "vendor", "qrcode-generator.js"));
global.marked = require(path.join(ROOT, "vendor", "marked.min.js"));
// pdf.js is loaded LAZILY (first pdf-to-markdown call): it prints
// rendering-polyfill warnings to stdout at require time, which would
// corrupt the CLI's --json envelope and the MCP server's JSON-RPC
// stream. The getter swallows exactly those known-harmless warnings
// (ToolCrate never renders with pdf.js — it only extracts text).
let _pdfjsLib = null;
Object.defineProperty(global, "pdfjsLib", {
  configurable: true,
  get() {
    if (_pdfjsLib) return _pdfjsLib;
    const origLog = console.log, origWarn = console.warn;
    const swallowPolyfill = (orig) => (...a) => {
      if (String(a[0] || "").includes("Cannot polyfill")) return;
      orig(...a);
    };
    console.log = swallowPolyfill(origLog);
    console.warn = swallowPolyfill(origWarn);
    try { _pdfjsLib = require(path.join(ROOT, "vendor", "pdf.min.js")); }
    finally { console.log = origLog; console.warn = origWarn; }
    if (_pdfjsLib && _pdfjsLib.GlobalWorkerOptions) {
      _pdfjsLib.GlobalWorkerOptions.workerSrc = path.join(ROOT, "vendor", "pdf.worker.min.js");
    }
    return _pdfjsLib;
  },
});

require(path.join(ROOT, "config.js"));
require(path.join(ROOT, "tools", "registry.js"));
for (const f of ["tools-pdf.js", "tools-image.js", "tools-data.js", "tools-text.js", "tools-util.js"]) {
  require(path.join(ROOT, "tools", f));
}

// Node-only backends the CLI descriptors may use via ctx.backends (the
// GUI never sees them): a zlib PNG writer and the raster backend that
// stands in for the browser Canvas under Node.
const backends = {
  png: require("./png.js"),
  raster: require("./raster.js"),
  // passport-photo background fix / face auto-position: opt-in model
  // pack, downloaded only with --allow-model-download, SHA-256-verified
  // and cached (see cli/passport-model.js). Never fetched implicitly.
  passportModel: require("./passport-model.js"),
  // markdown-to-pdf image resolution (CLI/MCP only): a relative image
  // reference inside a .md file resolves against the file's folder.
  // Remote URLs are never fetched — ToolCrate makes no network calls.
  mdImage(baseDir, href) {
    const fs = require("fs");
    if (!baseDir || !href || /^(https?:|data:|\/)/i.test(href)) return null;
    const p = path.resolve(baseDir, href);
    if (!p.startsWith(path.resolve(baseDir) + path.sep)) return null;
    const ext = path.extname(p).toLowerCase();
    const format = ext === ".png" ? "png" : (ext === ".jpg" || ext === ".jpeg") ? "jpg" : null;
    if (!format || !fs.existsSync(p)) return null;
    return { bytes: new Uint8Array(fs.readFileSync(p)), format };
  },
};

module.exports = {
  ROOT,
  config: global.APP_CONFIG,
  registry: global.ToolRegistry,
  cores: global.ToolCores,
  PDFLib: global.PDFLib,
  JSZip: global.JSZip,
  backends,
};
