// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Fetch the Passport Photo model pack into vendor/passport-model/ at
// BUILD time (v0.6.6: the pack is bundled with the app, so shipped
// builds work offline on first use and never download from third
// parties at runtime).
//
// The binaries (~26.8 MiB) are deliberately not committed to git.
// This script downloads any missing/stale file from the pinned URLs
// in the PASSPORT_MODEL_PACK manifest (tools/tools-image.js, read via
// cli/load.js so there is exactly one source of truth) and verifies
// size + SHA-256 before accepting it. Already-verified files are
// reused, so repeat builds (and CI cache hits) need no network.
//
//   node scripts/fetch-model-pack.mjs   -> ensure vendor/passport-model/
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PACK_DIR = path.join(ROOT, "vendor", "passport-model");

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

export async function ensureModelPack() {
  const env = require(path.join(ROOT, "cli", "load.js"));
  const pack = env.cores["passport-photo"].MODEL_PACK;
  fs.mkdirSync(PACK_DIR, { recursive: true });
  for (const f of pack.files) {
    const dest = path.join(PACK_DIR, f.name);
    try {
      const bytes = fs.readFileSync(dest);
      if (bytes.length === f.bytes && sha256(bytes) === f.sha256) continue;
      console.log("model pack: " + f.name + " present but failed verification — refetching");
    } catch (e) { /* missing: fetch below */ }
    console.log("model pack: fetching " + f.name + " from " + new URL(f.url).host + " (build time only)");
    const res = await fetch(f.url, { headers: { "user-agent": "toolcrate-build" } });
    if (!res.ok) throw new Error("model pack fetch failed (HTTP " + res.status + ") for " + f.url);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length !== f.bytes || sha256(bytes) !== f.sha256) {
      throw new Error("model pack file " + f.name + " failed SHA-256 verification — refusing to bundle it. " +
        "Expected " + f.sha256 + ", got " + sha256(bytes) + " (" + bytes.length + " bytes).");
    }
    const tmp = dest + ".tmp-" + process.pid;
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, dest);
  }
  return PACK_DIR;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  ensureModelPack()
    .then((dir) => console.log("model pack ready in " + dir))
    .catch((e) => { console.error(e.message || e); process.exit(1); });
}
