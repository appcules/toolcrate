// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Passport Photo model-pack backend (CLI/MCP only — the GUI has its own
// local-load + worker path in tools/tools-image.js).
//
// Since v0.6.6 the pack (ONNX Runtime Web WASM + MODNet + YuNet,
// ~26.8 MiB) is BUNDLED with ToolCrate under vendor/passport-model/
// (fetched/verified at build time by scripts/fetch-model-pack.mjs).
// Background fix and auto-position work offline on first use; nothing
// is ever downloaded at runtime. $TOOLCRATE_MODEL_DIR still overrides
// the pack location (tests, custom layouts). Every file is size- and
// SHA-256-verified against the manifest before use.
// See docs/design-passport-photo.md §9.
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function packDir() {
  if (process.env.TOOLCRATE_MODEL_DIR) return process.env.TOOLCRATE_MODEL_DIR;
  return path.join(__dirname, "..", "vendor", "passport-model");
}
// Back-compat name (tests/tooling may import it).
function cacheDir() { return packDir(); }

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

// Verify every bundled pack file. Returns { dir, files } with absolute
// paths keyed by manifest id. Throws with plain-language instructions
// when the bundle is incomplete (e.g. a source checkout that has not
// run the build-time fetch yet).
async function ensurePack(core, opts) {
  const pack = core.MODEL_PACK;
  const dir = packDir();
  const files = {};
  const bad = [];
  for (const f of pack.files) {
    const p = path.join(dir, f.name);
    files[f.id] = p;
    let ok = false;
    try {
      const bytes = fs.readFileSync(p);
      ok = bytes.length === f.bytes && sha256(bytes) === f.sha256;
    } catch (e) { ok = false; }
    if (!ok) bad.push(f.name);
  }
  if (bad.length) {
    throw new Error(
      "The bundled background-fix model pack is incomplete in " + dir +
      " (missing or failed SHA-256 verification: " + bad.join(", ") + "). " +
      "In a release build this means the install is damaged — reinstall ToolCrate. " +
      "In a source checkout, run `node scripts/fetch-model-pack.mjs` once to fetch " +
      "and verify the pack at build time. ToolCrate never downloads it at runtime.");
  }
  return { dir, files, downloaded: false };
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

module.exports = { cacheDir, packDir, ensurePack, matte, detectFace };
