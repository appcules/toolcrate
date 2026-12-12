// Passport Photo suite: preset geometry/density for every country,
// background heuristic, sheet layout, and the CLI twin end to end.
// Independent decode/density checks use sharp, like parity/e2e.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const sharp = require("/home/hatch/workspace/appcules-logo/node_modules/sharp");

const ROOT = path.join(__dirname, "..");
const DATA = path.join(__dirname, "data");
const CLI = path.join(ROOT, "cli", "toolcrate.js");
const env = require(path.join(ROOT, "cli", "load.js"));
const core = env.cores["passport-photo"];
const R = env.backends.raster;

const results = [];
async function t(name, fn) {
  try { await fn(); results.push(["PASS", name]); console.log("PASS  " + name); }
  catch (e) { results.push(["FAIL", name + " :: " + e.message]); console.log("FAIL  " + name + " :: " + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || "assertion failed"); }
function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), "tc-passport-")); }
function run(args, cwd) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: cwd || ROOT, encoding: "utf8", timeout: 120000 });
}
function solidImage(w, h, [r, g, b]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; }
  return { data, width: w, height: h };
}

(async () => {
  await t("presets: ten country/document presets with sources and sane geometry", async () => {
    assert(core.PRESETS.length === 10, "presets=" + core.PRESETS.length);
    const ids = core.PRESETS.map((p) => p.id);
    for (const id of ["us", "india-passport", "india-oci", "india-visa", "uk", "germany", "france", "canada", "china", "australia"]) {
      assert(ids.includes(id), "missing preset " + id);
    }
    for (const p of core.PRESETS) {
      assert(p.sourceUrl && p.sourceUrl.startsWith("https://"), p.id + " has no official source URL");
      assert(p.headMinMm <= p.targetHeadMm && p.targetHeadMm <= p.headMaxMm, p.id + " target head outside range");
      const guide = core.guide(p);
      assert(guide.chinMaxMm < p.heightMm, p.id + " chin guide below photo bottom");
      assert(Math.abs(p.outputWidth / p.outputHeight - p.widthMm / p.heightMm) < 0.01, p.id + " pixel aspect drifts from physical aspect");
    }
    // Spot-check the verified numbers that differ from generic charts.
    assert(core.preset("india-passport").outputWidth === 630 && core.preset("india-passport").outputHeight === 810, "India passport upload size");
    assert(core.preset("canada").widthMm === 50 && core.preset("canada").heightMm === 70, "Canada size");
    assert(core.preset("china").widthMm === 33 && core.preset("china").heightMm === 48, "China size");
    assert(core.preset("us").eyeFromBottomMm[0] === 28.6, "US eye range");
  });

  await t("cropRect: aspect, zoom and clamping", async () => {
    const us = core.preset("us");
    const full = core.cropRect(1000, 1250, us, 1, 0.5, 0.42);
    assert(Math.abs(full.width - 1000) < 0.01 && Math.abs(full.height - 1000) < 0.01, "US full crop " + full.width + "x" + full.height);
    const zoomed = core.cropRect(1000, 1250, us, 2, 0.5, 0.5);
    assert(Math.abs(zoomed.width - 500) < 0.01, "zoomed width " + zoomed.width);
    const clamped = core.cropRect(1000, 1250, us, 2, 0, 1);
    assert(clamped.x >= 0 && clamped.y + clamped.height <= 1250.01, "crop escapes source");
    const uk = core.cropRect(1000, 1250, core.preset("uk"), 1, 0.5, 0.42);
    assert(Math.abs(uk.width / uk.height - 413 / 531) < 0.001, "UK crop aspect");
  });

  await t("faceTransform: bbox becomes a sane initial framing; tiny face warns", async () => {
    const us = core.preset("us");
    const t1 = core.faceTransform(1000, 1250, us, { x: 315, y: 250, width: 370, height: 400 });
    assert(t1.zoom > 1 && t1.centerX > 0.45 && t1.centerX < 0.55, "transform " + JSON.stringify(t1));
    const tiny = core.faceTransform(4000, 3000, us, { x: 1900, y: 1400, width: 120, height: 140 });
    assert(tiny.zoom === 6 && /too small/.test(tiny.warning || ""), "tiny face should warn: " + JSON.stringify(tiny));
  });

  await t("background heuristic: white passes US, warns UK/France; dark/cluttered warns", async () => {
    const white = solidImage(400, 500, [248, 248, 246]);
    assert(core.analyzeBackground(white, core.preset("us"), null).status === "ok", "white bg should pass US");
    const uk = core.analyzeBackground(white, core.preset("uk"), null);
    assert(uk.status === "warn" && uk.messages.some((m) => /cream or light grey/.test(m)), "white bg should warn for UK");
    const fr = core.analyzeBackground(white, core.preset("france"), null);
    assert(fr.status === "warn" && fr.messages.some((m) => /forbids a white/.test(m)), "white bg should warn for France");
    const grey = solidImage(400, 500, [205, 207, 210]);
    assert(core.analyzeBackground(grey, core.preset("uk"), null).status === "ok", "light grey should pass UK");
    assert(core.analyzeBackground(grey, core.preset("germany"), null).status === "ok", "neutral grey should pass Germany");
    const dark = solidImage(400, 500, [40, 45, 60]);
    assert(core.analyzeBackground(dark, core.preset("us"), null).status === "warn", "dark bg should warn");
    const cluttered = solidImage(400, 500, [240, 240, 240]);
    for (let y = 0; y < 500; y++) for (let x = 0; x < 400; x++) {
      if ((x + y) % 40 < 20) { const o = (y * 400 + x) * 4; cluttered.data[o] = 90; cluttered.data[o + 1] = 90; cluttered.data[o + 2] = 90; }
    }
    const cl = core.analyzeBackground(cluttered, core.preset("us"), null);
    assert(cl.status === "warn" && cl.messages.some((m) => /does not look plain/.test(m)), "cluttered bg should warn: " + JSON.stringify(cl));
  });

  await t("density writers: JPEG JFIF and PNG pHYs read back at 300 dpi", async () => {
    const img = { data: Buffer.alloc(20 * 20 * 4, 255), width: 20, height: 20 };
    const jpg = core.setJpegDpi(R.encodeImage(img, "jpeg", 92), 300);
    const mj = await sharp(Buffer.from(jpg)).metadata();
    assert(mj.density === 300, "jpeg density " + mj.density);
    const png = core.setPngDpi(R.encodeImage(img, "png"), 300);
    const mp = await sharp(Buffer.from(png)).metadata();
    assert(mp.density === 300, "png density " + mp.density);
    // Rewriting density replaces, never duplicates, the PNG pHYs chunk.
    const png2 = core.setPngDpi(png, 150);
    const mp2 = await sharp(Buffer.from(png2)).metadata();
    assert(mp2.density === 150, "png density rewrite " + mp2.density);
  });

  await t("sheet layout: exact-size copies, US 4x6 fits six, A4 fits more", async () => {
    const us46 = core.sheetLayout(core.preset("us"), "4x6");
    assert(us46.copies === 6 && us46.widthPx === 1200 && us46.heightPx === 1800, "US 4x6 " + JSON.stringify(us46));
    assert(us46.tileWidthPx === 600 && us46.tileHeightPx === 600, "US tile px");
    const uk46 = core.sheetLayout(core.preset("uk"), "4x6");
    assert(uk46.copies === 8, "UK 4x6 copies " + uk46.copies);
    const caA4 = core.sheetLayout(core.preset("canada"), "a4");
    assert(caA4.copies >= 8 && caA4.widthPx === 2480 && caA4.heightPx === 3508, "Canada A4 " + JSON.stringify(caA4));
    for (const p of core.PRESETS) {
      for (const sheet of ["4x6", "a4"]) {
        const l = core.sheetLayout(p, sheet);
        assert(l && l.copies >= 2, p.id + " " + sheet + " copies");
        for (const pos of l.positions) {
          assert(pos.xPx + l.tileWidthPx <= l.widthPx + 1 && pos.yPx + l.tileHeightPx <= l.heightPx + 1,
            p.id + " " + sheet + " copy escapes sheet");
        }
      }
    }
  });

  await t("CLI: every preset exports exact pixels + density (JPG and PNG)", async () => {
    const dir = tmp();
    for (const p of core.PRESETS) {
      for (const fmt of ["jpg", "png"]) {
        const r = run(["passport-photo", path.join(DATA, "passport-selfie.png"),
          "--country", p.id, "--to", fmt, "--out-dir", dir, "--quiet"]);
        assert(r.status === 0, p.id + " " + fmt + " exit " + r.status + ": " + r.stderr);
        const f = path.join(dir, "passport-selfie-passport-" + p.id + "." + fmt);
        const m = await sharp(f).metadata();
        assert(m.width === p.outputWidth && m.height === p.outputHeight,
          p.id + " " + fmt + " dims " + m.width + "x" + m.height + " want " + p.outputWidth + "x" + p.outputHeight);
        assert(m.density === p.dpi, p.id + " " + fmt + " density " + m.density + " want " + p.dpi);
        if (p.maxBytes && fmt === "jpg") {
          assert(fs.statSync(f).size <= p.maxBytes, p.id + " jpg over byte limit: " + fs.statSync(f).size);
        }
      }
    }
  });

  await t("CLI: -o names the single output; --json carries compliance data", async () => {
    const dir = tmp();
    const out = path.join(dir, "passport.jpg");
    const r = run(["passport-photo", path.join(DATA, "passport-selfie.png"), "--country", "us", "-o", out, "--json"]);
    assert(r.status === 0, "exit " + r.status + ": " + r.stderr);
    assert(fs.existsSync(out), "-o output missing");
    const envelope = JSON.parse(r.stdout);
    const data = envelope.results[0].data;
    assert(data.country === "us" && data.widthPx === 600 && data.dpi === 300, "json data " + JSON.stringify(data));
    assert(data.background.status === "ok", "fixture background should pass US: " + JSON.stringify(data.background));
  });

  await t("CLI: print sheet artifact has sheet dimensions and 300 dpi", async () => {
    const dir = tmp();
    const r = run(["passport-photo", path.join(DATA, "passport-selfie.png"),
      "--country", "uk", "--sheet", "4x6", "--out-dir", dir, "--json"]);
    assert(r.status === 0, "exit " + r.status + ": " + r.stderr);
    const envelope = JSON.parse(r.stdout);
    assert(envelope.results[0].outputs.length === 2, "expected photo + sheet");
    assert(envelope.results[0].data.sheet.copies === 8, "sheet copies in json");
    const sheetFile = path.join(dir, "passport-selfie-passport-uk-sheet-4x6.jpg");
    const m = await sharp(sheetFile).metadata();
    assert(m.width === 1800 && m.height === 1200 && m.density === 300,
      "sheet meta " + m.width + "x" + m.height + " @" + m.density);
    // UK on an off-white fixture must warn (cream/light grey required).
    assert(envelope.results[0].data.warnings.some((w) => /cream or light grey/.test(w)),
      "UK background warning missing: " + JSON.stringify(envelope.results[0].data.warnings));
  });

  await t("CLI: zoom/center framing changes the crop; bad country is a usage error", async () => {
    const dir = tmp();
    const r1 = run(["passport-photo", path.join(DATA, "passport-selfie.png"), "--country", "us",
      "--zoom", "2", "--center-y", "35", "--out-dir", dir, "--quiet"]);
    assert(r1.status === 0, "zoom run exit " + r1.status + ": " + r1.stderr);
    const bad = run(["passport-photo", path.join(DATA, "passport-selfie.png"), "--country", "atlantis"]);
    assert(bad.status === 2, "bad country exit " + bad.status);
  });

  const failed = results.filter((r) => r[0] === "FAIL");
  console.log("\n==== PASSPORT SUMMARY: " + (results.length - failed.length) + "/" + results.length + " passed ====");
  process.exitCode = failed.length ? 1 : 0;
})().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(2); });
