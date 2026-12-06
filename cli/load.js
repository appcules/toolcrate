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
