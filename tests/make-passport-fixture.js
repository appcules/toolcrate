// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Generates tests/data/passport-selfie.png — a synthetic portrait (no real
// person) with a plain off-white background, used by the Passport Photo
// suites. Flat shapes on purpose: the tests assert geometry, dimensions,
// density metadata and background heuristics, not photographic realism.
"use strict";
const fs = require("fs");
const path = require("path");
const { PNG } = require(path.join(__dirname, "..", "vendor", "pngjs"));

const W = 1000, H = 1250;
const png = new PNG({ width: W, height: H });
const data = png.data;

function setPx(x, y, [r, g, b]) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const o = (y * W + x) * 4;
  data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
}
function fillEllipse(cx, cy, rx, ry, color, yMax) {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
    if (yMax !== undefined && y > yMax) continue;
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) setPx(x, y, color);
    }
  }
}
function fillRect(x0, y0, x1, y1, color) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) setPx(x, y, color);
}

const BG = [247, 247, 245];
const SKIN = [198, 145, 112];
const HAIR = [42, 32, 28];
const SHIRT = [52, 84, 128];
const DARK = [35, 28, 25];
const LIPS = [150, 84, 78];

fillRect(0, 0, W, H, BG);
// Shoulders / shirt: a wide ellipse clipped by the bottom edge.
fillEllipse(500, 1330, 430, 360, SHIRT);
// Neck.
fillRect(445, 590, 555, 760, SKIN);
// Face: crown at y=190, chin at y=650 (460 px head height).
fillEllipse(500, 420, 185, 230, SKIN);
// Hair cap over the top of the head.
fillEllipse(500, 330, 198, 165, HAIR, 360);
// Ears.
fillEllipse(312, 455, 28, 48, SKIN);
fillEllipse(688, 455, 28, 48, SKIN);
// Eyes, brows, nose, mouth.
fillEllipse(425, 455, 26, 13, DARK);
fillEllipse(575, 455, 26, 13, DARK);
fillRect(392, 420, 458, 432, HAIR);
fillRect(542, 420, 608, 432, HAIR);
fillRect(494, 480, 506, 545, [176, 124, 94]);
fillEllipse(500, 590, 52, 16, LIPS);

const out = path.join(__dirname, "data", "passport-selfie.png");
fs.writeFileSync(out, PNG.sync.write(png));
console.log("wrote", out, W + "x" + H);
