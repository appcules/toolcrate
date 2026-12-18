// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// The CLI's raster backend (Issue #5, Wave 3) — Node's stand-in for the
// browser Canvas the GUI image tools use. Pure-JS codecs (vendored pngjs
// + jpeg-js) plus hand-rolled pixel math that mirrors the GUI's canvas
// operations; HEIC decoding via the vendored libheif build (the same
// library the GUI's tier-2 decoder uses). Chosen by the Wave-3 spike:
// pixel parity with the browser is exact for PNG paths and transforms,
// and within ±1 per channel wherever a JPEG codec is involved. WebP has
// no pure-JS codec and is rejected with a precise message — the GUI is
// unaffected. See vendor/NOTICE-cli-codecs.md.
"use strict";
const path = require("path");

const ROOT = path.join(__dirname, "..");
const { PNG } = require(path.join(ROOT, "vendor", "pngjs"));
const jpeg = require(path.join(ROOT, "vendor", "jpeg-js"));

function sniffFormat(bytes) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "jpeg";
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45) return "webp"; // RIFF....WE
  return null;
}

// bytes → { data: Buffer(RGBA), width, height, format }
function decodeImage(bytes) {
  const format = sniffFormat(bytes);
  if (format === "png") {
    const png = PNG.sync.read(Buffer.from(bytes));
    return { data: Buffer.from(png.data), width: png.width, height: png.height, format };
  }
  if (format === "jpeg") {
    const d = jpeg.decode(Buffer.from(bytes), { useTArray: true, formatAsRGBA: true });
    if (!d) throw new Error("Couldn't decode this JPEG.");
    return { data: Buffer.from(d.data), width: d.width, height: d.height, format };
  }
  if (format === "webp") throw new Error("WebP is not supported by the CLI yet — convert this file in the ToolCrate app instead.");
  throw new Error("Unsupported image format (the CLI reads PNG and JPG).");
}

// { data, width, height } + format ("png"|"jpeg") + quality 1..100 → Buffer
function encodeImage(img, format, quality) {
  if (format === "png") {
    const png = new PNG({ width: img.width, height: img.height });
    png.data = Buffer.from(img.data);
    return PNG.sync.write(png);
  }
  if (format === "jpeg") {
    const enc = jpeg.encode({ data: Buffer.from(img.data), width: img.width, height: img.height }, quality == null ? 92 : quality);
    return Buffer.from(enc.data);
  }
  if (format === "webp") throw new Error("WebP output is not supported by the CLI yet — the app can write WebP.");
  throw new Error("Unsupported output format: " + format);
}

// Bilinear resample — what canvas drawImage scaling does on these
// fixtures (verified pixel-identical in the spike at strong downscales).
function resize(img, dw, dh) {
  const { data: src, width: sw, height: sh } = img;
  const out = Buffer.alloc(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    const sy = (y + 0.5) * sh / dh - 0.5;
    const y0 = Math.max(0, Math.floor(sy)), y1 = Math.min(sh - 1, y0 + 1), fy = Math.min(1, Math.max(0, sy - y0));
    for (let x = 0; x < dw; x++) {
      const sx = (x + 0.5) * sw / dw - 0.5;
      const x0 = Math.max(0, Math.floor(sx)), x1 = Math.min(sw - 1, x0 + 1), fx = Math.min(1, Math.max(0, sx - x0));
      const o = (y * dw + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top = src[(y0 * sw + x0) * 4 + c] * (1 - fx) + src[(y0 * sw + x1) * 4 + c] * fx;
        const bot = src[(y1 * sw + x0) * 4 + c] * (1 - fx) + src[(y1 * sw + x1) * 4 + c] * fx;
        out[o + c] = Math.round(top * (1 - fy) + bot * fy);
      }
    }
  }
  return { data: out, width: dw, height: dh };
}

// Exact pixel remaps for the GUI's rotate/flip modes.
function transform(img, mode) {
  const { data: src, width: w, height: h } = img;
  const swap = mode === "cw" || mode === "ccw";
  const dw = swap ? h : w, dh = swap ? w : h;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let dx, dy;
      if (mode === "cw") { dx = h - 1 - y; dy = x; }
      else if (mode === "ccw") { dx = y; dy = w - 1 - x; }
      else if (mode === "fh") { dx = w - 1 - x; dy = y; }
      else if (mode === "fv") { dx = x; dy = h - 1 - y; }
      else throw new Error("Unknown transform: " + mode);
      const si = (y * w + x) * 4, di = (dy * dw + dx) * 4;
      src.copy(out, di, si, si + 4);
    }
  }
  return { data: out, width: dw, height: dh };
}

// EXIF orientation (1–8) as a pixel remap — the discrete form of the
// canvas matrices in the GUI's orientedCanvas().
function applyOrientation(img, orientation) {
  const { data: src, width: w, height: h } = img;
  if (!orientation || orientation === 1) return img;
  const swap = orientation >= 5 && orientation <= 8;
  const dw = swap ? h : w, dh = swap ? w : h;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let dx, dy;
      switch (orientation) {
        case 2: dx = w - 1 - x; dy = y; break;
        case 3: dx = w - 1 - x; dy = h - 1 - y; break;
        case 4: dx = x; dy = h - 1 - y; break;
        case 5: dx = y; dy = x; break;
        case 6: dx = h - 1 - y; dy = x; break;
        case 7: dx = h - 1 - y; dy = w - 1 - x; break;
        case 8: dx = y; dy = w - 1 - x; break;
        default: dx = x; dy = y;
      }
      const si = (y * w + x) * 4, di = (dy * dw + dx) * 4;
      src.copy(out, di, si, si + 4);
    }
  }
  return { data: out, width: dw, height: dh };
}

// CSS filter functions, implemented with the spec's own matrices — the
// same math ctx.filter applies in the GUI. filterFor: the mode table the
// GUI's select and the CLI share (key → CSS filter string).
function applyFilter(img, cssFilter) {
  const out = Buffer.from(img.data);
  const steps = cssFilter.match(/[a-z-]+\([0-9.]+%\)/g) || [];
  for (const step of steps) {
    const m = step.match(/([a-z-]+)\(([0-9.]+)%\)/);
    const fn = m[1], amt = parseFloat(m[2]) / 100;
    for (let i = 0; i < out.length; i += 4) {
      let r = out[i], g = out[i + 1], b = out[i + 2];
      if (fn === "grayscale") {
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r += (lum - r) * amt; g += (lum - g) * amt; b += (lum - b) * amt;
      } else if (fn === "sepia") {
        const sr = 0.393 * r + 0.769 * g + 0.189 * b, sg = 0.349 * r + 0.686 * g + 0.168 * b, sb = 0.272 * r + 0.534 * g + 0.131 * b;
        r += (sr - r) * amt; g += (sg - g) * amt; b += (sb - b) * amt;
      } else if (fn === "invert") {
        r += (255 - 2 * r) * amt; g += (255 - 2 * g) * amt; b += (255 - 2 * b) * amt;
      } else if (fn === "contrast") {
        r = ((r / 255 - 0.5) * amt + 0.5) * 255; g = ((g / 255 - 0.5) * amt + 0.5) * 255; b = ((b / 255 - 0.5) * amt + 0.5) * 255;
      } else if (fn === "saturate") {
        const nr = (0.213 + 0.787 * amt) * r + (0.715 - 0.715 * amt) * g + (0.072 - 0.072 * amt) * b;
        const ng = (0.213 - 0.213 * amt) * r + (0.715 + 0.285 * amt) * g + (0.072 - 0.072 * amt) * b;
        const nb = (0.213 - 0.213 * amt) * r + (0.715 - 0.715 * amt) * g + (0.072 + 0.928 * amt) * b;
        r = nr; g = ng; b = nb;
      }
      out[i] = Math.max(0, Math.min(255, Math.round(r)));
      out[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
      out[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
    }
  }
  return { data: out, width: img.width, height: img.height };
}

// HEIC decode via vendored libheif (LGPL — see vendor/NOTICE-cli-codecs.md).
// Returns pixels in STORED orientation; orientation is the core's job,
// exactly as in the GUI's convertOne().
let heif = null;
async function decodeHeic(bytes) {
  if (!heif) {
    // Instantiate the Emscripten factory directly (rather than via the
    // package index) so its print/printErr chatter — libheif writes
    // parse errors to stdout — can be silenced: stdout belongs to the
    // CLI's contract (--json envelope, piped output), never to a codec.
    const factory = require(path.join(ROOT, "vendor", "libheif", "libheif", "libheif.js"));
    heif = factory({ print: () => {}, printErr: () => {} });
    if (heif && typeof heif.then === "function") heif = await heif;
  }
  // libheif's glue prints parse errors through console.log regardless of
  // the Module print override — mute the console for the decode window so
  // stdout stays under the CLI's control.
  const origLog = console.log, origErr = console.error;
  console.log = () => {}; console.error = () => {};
  try {
    const decoder = new heif.HeifDecoder();
    const images = decoder.decode(Buffer.from(bytes));
    if (!images || !images.length) throw new Error("Couldn't read this file.");
    const img = images[0];
    const w = img.get_width(), h = img.get_height();
    const pixels = await new Promise((resolve, reject) => {
      img.display({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h },
        (d) => (d ? resolve(d) : reject(new Error("Couldn't read this file."))));
    });
    return { data: Buffer.from(pixels.data), width: w, height: h };
  } finally {
    console.log = origLog; console.error = origErr;
  }
}

// RAW full decode via vendored rawconvert-wasm (LibRaw 0.22.1 — see
// vendor/NOTICE-raw.md). Returns pixels in STORED orientation plus the
// LibRaw metadata (camera, dimensions, exposure); orientation is the
// core's job, exactly as in decodeHeic. The WASM module is created once
// per CLI process and reused across batch entries; each file's processor
// is reset/deleted after use so a batch never holds two RAWs at once.
// A 50 MP file needs ~1 GB of memory while developing — that is the
// price of full-resolution demosaicing, and the reason the tool also
// offers the embedded-preview mode, which needs no decoder at all.
let rawModule = null;
// opts.halfSize — half-resolution demosaic (dcraw -h): a quarter of the
// pixels, roughly a quarter of the time and memory of a full develop.
// The tool's preview mode uses it as the fallback when a RAW file has
// no embedded JPEG preview at all.
async function decodeRaw(bytes, filename, opts) {
  if (!rawModule) {
    const factory = require(path.join(ROOT, "vendor", "rawconvert", "rawconvert-core.js"));
    const wasmPath = path.join(ROOT, "vendor", "rawconvert", "rawconvert-core.wasm");
    rawModule = await factory({ locateFile: (p) => (p.endsWith(".wasm") ? wasmPath : p) });
  }
  const mod = rawModule;
  const origLog = console.log, origErr = console.error;
  console.log = () => {}; console.error = () => {};
  const processor = new mod.RawProcessor();
  try {
    const ext = (String(filename || "raw").split(".").pop() || "raw").toLowerCase();
    mod.FS.writeFile("/tmp/input." + ext, Buffer.from(bytes));
    try {
      if (!processor.loadFromFile("/tmp/input." + ext)) {
        throw new Error(processor.getLastError() || "This RAW file could not be read.");
      }
      const meta = processor.getMetadata();
      const ok = processor.process({ colorSpace: 1, interpolation: 3, outputBps: 8, halfSize: !!(opts && opts.halfSize), autoWhiteBalance: false, cameraWhiteBalance: true, brightness: 1.0, highlightMode: 0, noiseReduction: 0, medianPasses: 0 });
      if (!ok) throw new Error(processor.getLastError() || "This RAW file could not be developed.");
      if (!processor.exportRawPixels("/tmp/pixels.bin")) throw new Error(processor.getLastError() || "Could not read the developed pixels.");
      const rawData = mod.FS.readFile("/tmp/pixels.bin");
      const view = new DataView(rawData.buffer, rawData.byteOffset, rawData.byteLength);
      const width = view.getUint32(0, true), height = view.getUint32(4, true);
      const bps = view.getUint16(8, true), colors = view.getUint8(10);
      if (bps !== 8 || colors !== 3 || width < 1 || height < 1 || width > 20000 || height > 20000) {
        throw new Error("Unexpected developed image (" + width + "x" + height + ", " + bps + "bpp, " + colors + " channels).");
      }
      const rgb = rawData.subarray(11, 11 + width * height * 3);
      const rgba = Buffer.alloc(width * height * 4);
      for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
        rgba[j] = rgb[i]; rgba[j + 1] = rgb[i + 1]; rgba[j + 2] = rgb[i + 2]; rgba[j + 3] = 255;
      }
      return { data: rgba, width, height, meta };
    } finally {
      try { mod.FS.unlink("/tmp/input." + ext); } catch (e) { /* ignore */ }
      try { mod.FS.unlink("/tmp/pixels.bin"); } catch (e) { /* ignore */ }
    }
  } finally {
    try { processor.reset(); } catch (e) { /* ignore */ }
    try { processor.delete(); } catch (e) { /* ignore */ }
    console.log = origLog; console.error = origErr;
  }
}

module.exports = { sniffFormat, decodeImage, encodeImage, resize, transform, applyOrientation, applyFilter, decodeHeic, decodeRaw };
