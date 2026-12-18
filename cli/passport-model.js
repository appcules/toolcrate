// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Passport Photo model-pack backend (CLI/MCP only — the GUI has its own
// Cache Storage + worker path in tools/tools-image.js).
//
// The pack (ONNX Runtime Web WASM + MODNet + YuNet, ~26.8 MiB) is NOT
// bundled with ToolCrate. It is downloaded once, only when the user
// explicitly allows it (--allow-model-download), every file is
// SHA-256-verified against the manifest in the passport core before
// use, and it is cached under ~/.cache/toolcrate/ (or
// $TOOLCRATE_MODEL_DIR). Without the pack, --fix-background and
// --auto-position fail with instructions; the plain tool never touches
// the network. See docs/design-passport-photo.md §9.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

function cacheDir() {
  if (process.env.TOOLCRATE_MODEL_DIR) return process.env.TOOLCRATE_MODEL_DIR;
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  return path.join(base, "toolcrate", "passport-model-pack-v1");
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

async function download(url) {
  if (typeof fetch !== "function") {
    throw new Error("Model-pack download needs Node 18+ (global fetch). " +
      "Download the files listed in docs/design-passport-photo.md manually into " + cacheDir() + " instead.");
  }
  const res = await fetch(url, {
    headers: { "user-agent": "toolcrate-cli" },
    signal: AbortSignal.timeout(10 * 60 * 1000),
  });
  if (!res.ok) throw new Error("download failed (HTTP " + res.status + ") for " + url);
  return Buffer.from(await res.arrayBuffer());
}

// Verify (and optionally fetch) every pack file. Returns { dir, files }
// with absolute paths keyed by manifest id. Throws with plain-language
// instructions when the pack is absent and downloading was not allowed.
async function ensurePack(core, opts) {
  const pack = core.MODEL_PACK;
  const dir = cacheDir();
  const files = {};
  const missing = [];
  for (const f of pack.files) {
    const p = path.join(dir, f.name);
    files[f.id] = p;
    let ok = false;
    try {
      const bytes = fs.readFileSync(p);
      ok = bytes.length === f.bytes && sha256(bytes) === f.sha256;
    } catch (e) { ok = false; }
    if (!ok) missing.push(f);
  }
  if (!missing.length) return { dir, files, downloaded: false };
  const mib = (pack.totalBytes / 1048576).toFixed(1);
  if (!opts || !opts.allowDownload) {
    throw new Error(
      "The background-fix model pack (" + mib + " MiB: ONNX Runtime + MODNet + YuNet) " +
      "is not downloaded yet, and ToolCrate never downloads anything without your say-so. " +
      "Re-run with --allow-model-download to fetch it once from the pinned, " +
      "SHA-256-verified URLs in docs/design-passport-photo.md; it is cached in " + dir +
      " and works offline afterwards. Without it, drop --fix-background/--auto-position " +
      "and the tool works exactly as before.");
  }
  fs.mkdirSync(dir, { recursive: true });
  for (const f of missing) {
    const bytes = await download(f.url);
    if (bytes.length !== f.bytes || sha256(bytes) !== f.sha256) {
      throw new Error("Downloaded " + f.name + " failed SHA-256 verification — refusing to use it. " +
        "Expected " + f.sha256 + ", got " + sha256(bytes) + " (" + bytes.length + " bytes).");
    }
    const tmp = files[f.id] + ".tmp-" + process.pid;
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, files[f.id]);
  }
  return { dir, files, downloaded: true };
}

let ortPromise = null;
function loadOrt(dir, files) {
  if (!ortPromise) {
    ortPromise = (async () => {
      const ort = require(files["ort-js"]);
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = dir + path.sep;
      return ort;
    })();
  }
  return ortPromise;
}

const sessions = {};
async function session(core, opts, modelId) {
  if (!sessions[modelId]) {
    const { dir, files } = await ensurePack(core, opts);
    const ort = await loadOrt(dir, files);
    const model = fs.readFileSync(files[modelId]);
    sessions[modelId] = { ort, sess: await ort.InferenceSession.create(model, { executionProviders: ["wasm"] }) };
  }
  return sessions[modelId];
}

// Portrait matte for an RGBA image, alpha at the image's own size,
// refined (haze removed, edge feathered) ready for compositeBackground.
async function matte(core, img, opts) {
  const { ort, sess } = await session(core, opts, "modnet");
  const size = core.modnetInputSize(img.width, img.height);
  const data = core.rgbaToTensor(img, size.width, size.height, "modnet");
  const input = new ort.Tensor("float32", data, [1, 3, size.height, size.width]);
  const out = await sess.run({ [sess.inputNames[0]]: input });
  const alpha = out[sess.outputNames[0]].data;
  const full = core.resizeAlpha(alpha, size.width, size.height, img.width, img.height);
  return core.refineAlpha(full, img.width, img.height);
}

// Best face { box, landmarks, score } in source pixels, or null.
async function detectFace(core, img, opts) {
  const { ort, sess } = await session(core, opts, "yunet");
  const data = core.rgbaToTensor(img, 640, 640, "yunet");
  const input = new ort.Tensor("float32", data, [1, 3, 640, 640]);
  const out = await sess.run({ [sess.inputNames[0]]: input });
  const outputs = {};
  for (const name of sess.outputNames) outputs[name] = out[name].data;
  return core.decodeYuNet(outputs, img.width, img.height);
}

module.exports = { cacheDir, ensurePack, matte, detectFace };
