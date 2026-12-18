// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Build the standalone CLI release asset: toolcrate-cli-<version>.zip
//
// The zip is self-contained (Node 18+, no npm install): the CLI engine,
// the shared tool cores, config.js, and only the vendored libraries the
// CLI loads (the GUI-only heic2any bundle is excluded), and the bundled
// Passport Photo model pack. Launchers for
// POSIX shells and Windows sit at the zip root.
//
//   node scripts/build-cli.mjs   ->   dist/toolcrate-cli-<version>.zip
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { ensureModelPack } from "./fetch-model-pack.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = /version:\s*"([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, "config.js"), "utf8"))[1];

const FILES = [
  "config.js",
  "cli/toolcrate.js",
  "cli/mcp.js",
  "cli/load.js",
  "cli/png.js",
  "cli/raster.js",
  "cli/passport-model.js",
  "cli/README.md",
  "tools/registry.js",
  "tools/tools-data.js",
  "tools/tools-text.js",
  "tools/tools-util.js",
  "tools/tools-pdf.js",
  "tools/tools-image.js",
  "vendor/pdf-lib.min.js",
  "vendor/jszip.min.js",
  "vendor/qrcode-generator.js",
  "vendor/marked.min.js",
  "vendor/LICENSE-marked.txt",
  "vendor/pdf.min.js",
  "vendor/pdf.worker.min.js",
  "vendor/LICENSE-pdfjs.txt",
  "vendor/NOTICE-cli-codecs.md",
  "vendor/LICENSE-libheif.txt",
];
const DIRS = ["vendor/pngjs", "vendor/jpeg-js", "vendor/libheif", "vendor/passport-model"];

const LAUNCHER_SH = `#!/bin/sh
# ToolCrate CLI launcher — requires Node.js 18+.
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec node "$DIR/cli/toolcrate.js" "$@"
`;
const LAUNCHER_CMD = `@echo off
rem ToolCrate CLI launcher - requires Node.js 18+.
node "%~dp0cli\\toolcrate.js" %*
`;

function addDir(zip, rel) {
  const abs = path.join(ROOT, rel);
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const child = rel + "/" + entry.name;
    if (entry.isDirectory()) addDir(zip, child);
    else zip.file(child, fs.readFileSync(path.join(ROOT, child)));
  }
}

// Bundled model pack (v0.6.6): fetch/verify at build time, ship in zip.
await ensureModelPack();

const zip = new JSZip();
for (const f of FILES) zip.file(f, fs.readFileSync(path.join(ROOT, f)));
for (const d of DIRS) addDir(zip, d);
zip.file("toolcrate", LAUNCHER_SH, { unixPermissions: 0o100755 });
zip.file("toolcrate.cmd", LAUNCHER_CMD);

const outDir = path.join(ROOT, "dist");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, "toolcrate-cli-" + version + ".zip");
const bytes = await zip.generateAsync({ type: "nodebuffer", platform: "UNIX", compression: "DEFLATE", compressionOptions: { level: 9 } });
fs.writeFileSync(out, bytes);
console.log(out + "  (" + bytes.length + " bytes, " + Object.keys(zip.files).length + " entries)");
