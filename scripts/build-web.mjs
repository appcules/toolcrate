// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Cross-platform replacement for the old shell one-liner:
//   rm -rf dist && mkdir -p dist && cp index.html styles.css config.js app.js dist/ && cp -r tools vendor dist/
// Uses only Node APIs so `npm run build:web` works on Windows, macOS and Linux.
import { rmSync, mkdirSync, cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

for (const f of ["index.html", "styles.css", "config.js", "app.js"]) {
  cpSync(join(root, f), join(dist, f));
}
for (const d of ["tools", "vendor", "core"]) {
  cpSync(join(root, d), join(dist, d), { recursive: true });
}

console.log("build:web -> dist/ ready");
