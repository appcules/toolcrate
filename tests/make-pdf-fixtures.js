// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Generates the Compress PDF fixtures in tests/data/ — a scanned-style
// PDF (full-page JPEGs), a photo-heavy PDF, a text-heavy PDF, and a
// corrupt (truncated) PDF. Run: node tests/make-pdf-fixtures.js
// The outputs are committed, like the HEIC fixtures; regenerate only if
// the generator changes.
const fs = require("fs");
const path = require("path");
const sharp = require("/home/hatch/workspace/appcules-logo/node_modules/sharp");
const { PDFDocument, StandardFonts } = require("pdf-lib");

const dir = path.join(__dirname, "data");
fs.mkdirSync(dir, { recursive: true });

function lcg(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
// Photo-like content (smooth gradient + deterministic noise) so JPEG
// sizes are realistic — a solid colour would compress to nothing and
// prove nothing.
async function photoJpeg(w, h, quality, seed, noiseAmp = 46) {
  const rnd = lcg(seed);
  const raw = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3;
      const gx = x / w, gy = y / h;
      const n = (rnd() - 0.5) * noiseAmp;
      raw[o] = Math.max(0, Math.min(255, 60 + 150 * gx + n));
      raw[o + 1] = Math.max(0, Math.min(255, 90 + 110 * gy + n));
      raw[o + 2] = Math.max(0, Math.min(255, 140 - 80 * gx + 60 * gy + n));
    }
  }
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality }).toBuffer();
}

const SENTENCE = "The quick brown fox jumps over the lazy dog 0123456789.";

(async () => {
  // scan.pdf — 3 letter pages sharing one full-page 240-DPI-style JPEG
  {
    const jpg = await photoJpeg(2040, 2640, 84, 42, 30);
    const doc = await PDFDocument.create();
    for (let i = 0; i < 3; i++) {
      const im = await doc.embedJpg(jpg);
      const p = doc.addPage([612, 792]);
      p.drawImage(im, { x: 0, y: 0, width: 612, height: 792 });
    }
    fs.writeFileSync(path.join(dir, "scan.pdf"), await doc.save());
  }
  // photo-heavy.pdf — 2 pages, each mostly a large photo
  {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < 2; i++) {
      const jpg = await photoJpeg(2000, 1500, 90, 100 + i);
      const im = await doc.embedJpg(jpg);
      const p = doc.addPage([612, 792]);
      p.drawText("Holiday photos " + (i + 1), { x: 36, y: 756, size: 16, font });
      p.drawImage(im, { x: 36, y: 180, width: 540, height: 405 });
    }
    fs.writeFileSync(path.join(dir, "photo-heavy.pdf"), await doc.save());
  }
  // text-heavy.pdf — 5 pages of text, no images (the honesty-path fixture)
  {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < 5; i++) {
      const p = doc.addPage([612, 792]);
      p.drawText(SENTENCE, { x: 40, y: 700, size: 14, font });
      p.drawText("Text heavy fixture, page " + (i + 1) + ".", { x: 40, y: 670, size: 12, font });
    }
    fs.writeFileSync(path.join(dir, "text-heavy.pdf"), await doc.save());
  }
  // corrupt.pdf — a real PDF, truncated mid-stream
  {
    const good = fs.readFileSync(path.join(dir, "scan.pdf"));
    fs.writeFileSync(path.join(dir, "corrupt.pdf"), good.subarray(0, Math.floor(good.length / 3)));
  }
  console.log("pdf fixtures:", ["scan.pdf", "photo-heavy.pdf", "text-heavy.pdf", "corrupt.pdf"]
    .map((f) => f + " (" + fs.statSync(path.join(dir, f)).size + " B)").join(", "));
})();
