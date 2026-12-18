// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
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
  await t("presets: twelve country/document presets with sources and sane geometry", async () => {
    assert(core.PRESETS.length === 12, "presets=" + core.PRESETS.length);
    const ids = core.PRESETS.map((p) => p.id);
    for (const id of ["us", "india-passport", "india-oci", "india-visa", "uk", "germany", "france", "canada", "china", "australia", "vietnam-passport", "vietnam-evisa"]) {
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
    for (const id of ["vietnam-passport", "vietnam-evisa"]) {
      const vn = core.preset(id);
      assert(vn.widthMm === 40 && vn.heightMm === 60, id + " 4x6cm size");
      assert(vn.outputWidth === 472 && vn.outputHeight === 709 && vn.dpi === 300, id + " 300dpi pixels");
      assert(vn.backgroundKind === "white", id + " white background");
    }
    assert(core.preset("vietnam-evisa").maxBytes === 2 * 1024 * 1024, "Vietnam e-visa 2MB cap");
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

  await t("background fix core: every preset colour passes its own background check", async () => {
    for (const p of core.PRESETS) {
      assert(Array.isArray(p.backgroundColor) && p.backgroundColor.length === 3, p.id + " backgroundColor");
      const img = solidImage(400, 500, p.backgroundColor);
      const res = core.analyzeBackground(img, p, null);
      assert(res.status === "ok", p.id + " colour " + p.backgroundColor + " warns: " + res.messages.join("; "));
    }
    // The not-white presets must not composite onto white.
    for (const id of ["india-oci", "france", "uk", "germany"]) {
      const c = core.preset(id).backgroundColor;
      assert(!(c[0] >= 244 && c[1] >= 244 && c[2] >= 244), id + " composites onto near-white " + c);
    }
  });

  await t("background fix core: composite math, alpha resize/refine, tensor modes", async () => {
    const img = solidImage(4, 2, [100, 150, 200]);
    const alpha = new Float32Array([1, 0, 0.5, 0.25, 1, 0, 0.5, 0.25]);
    const out = core.compositeBackground(img, alpha, [220, 225, 232]);
    assert(out.data[0] === 100 && out.data[4] === 220, "opaque/transparent composite");
    assert(out.data[8] === 160 && out.data[9] === 188, "half composite " + out.data[8] + "," + out.data[9]);
    assert(out.data[3] === 255, "composite alpha");
    const resized = core.resizeAlpha(new Float32Array([0, 1, 1, 0]), 2, 2, 4, 4);
    assert(resized.length === 16 && resized[0] < 0.2 && resized[15] < 0.2, "alpha resize corners");
    const refined = core.refineAlpha(new Float32Array(100).fill(0.05), 10, 10);
    assert(refined.every((v) => v === 0), "haze removed");
    const solid = core.refineAlpha(new Float32Array(100).fill(1), 10, 10);
    assert(solid.every((v) => v === 1), "solid foreground kept");
    const size = core.modnetInputSize(1000, 1250);
    assert(size.width === 512 && size.height === 640, "modnet size " + JSON.stringify(size));
    assert(core.modnetInputSize(600, 4000).height <= 1024, "modnet long side capped");
    const one = { data: new Uint8ClampedArray([255, 0, 128, 255]), width: 1, height: 1 };
    const mt = core.rgbaToTensor(one, 1, 1, "modnet");
    assert(Math.abs(mt[0] - 1) < 1e-6 && Math.abs(mt[1] + 1) < 1e-6, "modnet norm " + mt[0] + "," + mt[1]);
    const yt = core.rgbaToTensor(one, 1, 1, "yunet");
    assert(yt[0] === 128 && yt[2] === 255, "yunet BGR order " + yt[0] + "," + yt[2]);
  });

  await t("model pack manifest: pinned build-time URLs, SHA-256, sizes add up", async () => {
    const pack = core.MODEL_PACK;
    assert(pack.files.length === 5, "pack files " + pack.files.length);
    let sum = 0;
    for (const f of pack.files) {
      assert(f.url.startsWith("https://"), f.id + " url");
      assert(/^[0-9a-f]{64}$/.test(f.sha256), f.id + " sha256");
      assert(f.bytes > 0 && f.license, f.id + " bytes/license");
      sum += f.bytes;
    }
    assert(pack.totalBytes === sum, "totalBytes");
    assert(pack.totalBytes > 26 * 1048576 && pack.totalBytes < 28 * 1048576,
      "pack size MiB " + (pack.totalBytes / 1048576).toFixed(1));
    const ids = pack.files.map((f) => f.id);
    for (const id of ["ort-js", "ort-wasm", "ort-glue", "modnet", "yunet"]) assert(ids.includes(id), "missing " + id);
  });

  await t("CSP connect-src excludes every model-pack host (bundled since v0.6.6)", async () => {
    // The pack ships inside the app; runtime must never fetch it from
    // jsDelivr/Hugging Face/GitHub media. The CSP is the enforcement:
    // none of the manifest's build-time provenance hosts may appear in
    // connect-src, so even a regression to runtime download is blocked.
    const conf = JSON.parse(fs.readFileSync(path.join(ROOT, "src-tauri", "tauri.conf.json"), "utf8"));
    const connect = conf.app.security.csp.split(";").map((x) => x.trim())
      .find((x) => x.startsWith("connect-src"));
    assert(connect, "no connect-src in CSP");
    for (const f of core.MODEL_PACK.files) {
      const host = new URL(f.url).host;
      assert(!connect.includes(host), f.id + " host " + host + " must not be in CSP connect-src: " + connect);
    }
    for (const host of ["cdn.jsdelivr.net", "huggingface.co", "cdn.hf.co", "media.githubusercontent.com"]) {
      assert(!connect.includes(host), host + " must not be in CSP connect-src: " + connect);
    }
  });

  await t("bundled pack files on disk verify against manifest (when fetched)", async () => {
    // vendor/passport-model/ is populated at build time by
    // scripts/fetch-model-pack.mjs (binaries not in git). When present,
    // every file must match the manifest exactly; when absent, say so
    // plainly instead of silently passing a bundle check.
    const crypto = require("crypto");
    const dir = path.join(ROOT, "vendor", "passport-model");
    const present = core.MODEL_PACK.files.filter((f) => fs.existsSync(path.join(dir, f.name)));
    if (!present.length) {
      console.log("     (skipped: run node scripts/fetch-model-pack.mjs to populate vendor/passport-model/)");
      return;
    }
    assert(present.length === core.MODEL_PACK.files.length,
      "partial bundle: " + present.map((f) => f.id).join(","));
    for (const f of core.MODEL_PACK.files) {
      const bytes = fs.readFileSync(path.join(dir, f.name));
      assert(bytes.length === f.bytes, f.id + " bytes " + bytes.length);
      assert(crypto.createHash("sha256").update(bytes).digest("hex") === f.sha256, f.id + " sha256");
    }
    for (const notice of ["NOTICE.md", "LICENSE-modnet.txt", "LICENSE-yunet.txt", "LICENSE-onnxruntime.txt"]) {
      assert(fs.existsSync(path.join(dir, notice)), "missing " + notice);
    }
  });

  await t("CSP allows blob: worker + module + wasm loading (issue #22)", async () => {
    // The model worker is a blob: Worker; ORT dynamic-imports its
    // glue .mjs from a blob: URL (script-src) and fetches the .wasm
    // from a blob: URL via XHR (connect-src). Missing either blob:
    // gives "no available backend found" after a successful download.
    const conf = JSON.parse(fs.readFileSync(path.join(ROOT, "src-tauri", "tauri.conf.json"), "utf8"));
    const dirs = {};
    for (const part of conf.app.security.csp.split(";")) {
      const toks = part.trim().split(/\s+/);
      if (toks[0]) dirs[toks[0]] = toks.slice(1);
    }
    for (const d of ["worker-src", "script-src", "connect-src"]) {
      assert((dirs[d] || []).includes("blob:"), d + " must allow blob: — CSP: " + conf.app.security.csp);
    }
    assert((dirs["script-src"] || []).includes("'wasm-unsafe-eval'"),
      "script-src must allow wasm compilation");
  });

  await t("CSP e2e: Fix Background bundled under exact app CSP, zero external fetch (opt-in)", async () => {
    // Serves the real app with the exact tauri.conf.json CSP header and
    // runs Fix Background end-to-end in headless Chrome using ONLY the
    // bundled vendor/passport-model/ files. Every non-localhost request
    // is aborted and recorded; the test fails if any occurs — proving
    // no third-party download happens at runtime (v0.6.6 bundling).
    //   TOOLCRATE_CSP_E2E=1 node tests/passport-photo.js
    // (pack must be fetched first: node scripts/fetch-model-pack.mjs)
    const packDir = path.join(ROOT, "vendor", "passport-model");
    const seeded = core.MODEL_PACK.files.every((f) => fs.existsSync(path.join(packDir, f.name)));
    if (!process.env.TOOLCRATE_CSP_E2E || !seeded) {
      console.log("     (skipped: set TOOLCRATE_CSP_E2E=1 and fetch the pack into vendor/passport-model/)");
      return;
    }
    const http = require("http");
    const puppeteer = require("puppeteer");
    const conf = JSON.parse(fs.readFileSync(path.join(ROOT, "src-tauri", "tauri.conf.json"), "utf8"));
    const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".wasm": "application/wasm", ".onnx": "application/octet-stream" };
    const served = [];
    const server = http.createServer((req, res) => {
      const rel = req.url === "/" ? "index.html" : decodeURIComponent(req.url.split("?")[0]).replace(/^\//, "");
      const p = path.join(ROOT, rel);
      fs.readFile(p, (err, buf) => {
        if (err) { res.writeHead(404); return res.end(); }
        served.push(rel);
        res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream",
          "Content-Security-Policy": conf.app.security.csp });
        res.end(buf);
      });
    });
    await new Promise((r) => server.listen(0, r));
    const port = server.address().port;
    const browser = await puppeteer.launch({ args: ["--no-sandbox"] });
    const external = [];
    try {
      const page = await browser.newPage();
      await page.setRequestInterception(true);
      page.on("request", (req) => {
        const u = req.url();
        if (u.startsWith("http://localhost") || u.startsWith("blob:") || u.startsWith("data:")) req.continue();
        else { external.push(u); req.abort(); }
      });
      await page.goto("http://localhost:" + port + "/#/tool/passport-photo", { waitUntil: "networkidle0" });
      await page.waitForSelector("#toolBody > *");
      const input = await page.waitForSelector('#toolBody input[type="file"]');
      await input.uploadFile(path.join(DATA, "passport-selfie.png"));
      await new Promise((r) => setTimeout(r, 800));
      const clickBtn = async (text) => {
        for (const b of await page.$$("#toolBody button")) {
          const l = await b.evaluate((e) => e.textContent);
          if (l.includes(text)) { await b.click(); return; }
        }
        throw new Error("button not found: " + text);
      };
      await clickBtn("Fix background");
      const deadline = Date.now() + 90000;
      let outcome = "timeout";
      while (Date.now() < deadline) {
        const txt = await page.evaluate(() => document.querySelector("#toolBody").innerText);
        if (/Background fixed/.test(txt)) { outcome = "ok"; break; }
        const m = txt.match(/Background fixing failed[^\n]*/);
        if (m) { outcome = m[0]; break; }
        await new Promise((r) => setTimeout(r, 1000));
      }
      assert(outcome === "ok", "Fix Background under app CSP: " + outcome);
      assert(external.length === 0, "external requests attempted: " + external.join(", "));
      for (const f of core.MODEL_PACK.files) {
        if (f.id === "yunet") continue; // fix-background loads modnet+runtime; yunet is auto-position
        assert(served.includes("vendor/passport-model/" + f.name),
          f.id + " not served from bundle; served: " + served.join(", "));
      }
      console.log("     (external requests: 0; pack served locally: " +
        served.filter((x) => x.startsWith("vendor/passport-model/")).join(", ") + ")");
    } finally {
      await browser.close();
      server.close();
    }
  });

  await t("model-pack network audit: redirect+final CORS, size, SHA-256 (opt-in)", async () => {
    // Network test, env-gated so normal CI stays offline/deterministic:
    //   TOOLCRATE_PACK_NETWORK_TEST=1 node tests/passport-photo.js
    // Walks each pack URL's redirect chain with a browser-like Origin
    // and asserts EVERY response (redirects included) carries an
    // Access-Control-Allow-Origin a WebView accepts — the exact check
    // whose absence let issues #19/#20/#21 ship — then verifies the
    // final body's size and SHA-256 against the manifest.
    if (!process.env.TOOLCRATE_PACK_NETWORK_TEST) {
      console.log("     (skipped: set TOOLCRATE_PACK_NETWORK_TEST=1 to run)");
      return;
    }
    const crypto = require("crypto");
    const origin = "https://tauri.localhost";
    const usable = (acao) => acao === "*" || acao === origin;
    for (const f of core.MODEL_PACK.files) {
      let url = f.url;
      let body = null;
      for (let hop = 0; hop < 10; hop++) {
        const res = await fetch(url, { redirect: "manual", headers: { Origin: origin } });
        const acao = res.headers.get("access-control-allow-origin");
        assert(usable(acao), f.id + " hop " + hop + " " + url + " HTTP " + res.status +
          " ACAO=" + JSON.stringify(acao));
        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers.get("location");
          assert(loc, f.id + " redirect without Location");
          await res.arrayBuffer().catch(() => {});
          url = new URL(loc, url).href;
          continue;
        }
        assert(res.status === 200, f.id + " final HTTP " + res.status);
        body = Buffer.from(await res.arrayBuffer());
        break;
      }
      assert(body, f.id + " too many redirects");
      assert(body.length === f.bytes, f.id + " bytes " + body.length + " != " + f.bytes);
      const hash = crypto.createHash("sha256").update(body).digest("hex");
      assert(hash === f.sha256, f.id + " sha256 " + hash);
      console.log("     " + f.id + ": OK (" + body.length + " bytes, final " + new URL(url).host + ")");
    }
  });

  await t("YuNet decode: synthetic outputs give box + landmarks in source pixels", async () => {
    const outputs = {};
    for (const s of [8, 16, 32]) {
      const n = (640 / s) * (640 / s);
      outputs["cls_" + s] = new Float32Array(n);
      outputs["obj_" + s] = new Float32Array(n);
      outputs["bbox_" + s] = new Float32Array(n * 4);
      outputs["kps_" + s] = new Float32Array(n * 10);
    }
    // One strong detection at stride 16, cell (row 20, col 20) = centre 328,328.
    const i = 20 * 40 + 20;
    outputs.cls_16[i] = 0.9; outputs.obj_16[i] = 0.9;
    outputs.bbox_16.set([0.5, 0.5, Math.log(10), Math.log(12)], i * 4);
    outputs.kps_16.set([-2, -1, 2, -1, 0, 1, -1.5, 3, 1.5, 3], i * 10);
    const face = core.decodeYuNet(outputs, 1000, 1250);
    assert(face && Math.abs(face.score - 0.9) < 1e-6, "score " + (face && face.score));
    assert(Math.abs(face.box.width - 250) < 1 && Math.abs(face.box.height - 375) < 1,
      "box " + JSON.stringify(face.box));
    assert(face.landmarks.length === 5 && face.landmarks[0].x < face.landmarks[1].x, "landmarks");
    assert(core.decodeYuNet(outputs, 1000, 1250, 0.95) === null, "threshold respected");
  });

  await t("CLI: --fix-background with incomplete bundle fails clearly, downloads nothing", async () => {
    const dir = tmp();
    const emptyCache = tmp();
    const r = spawnSync(process.execPath,
      [CLI, "passport-photo", path.join(DATA, "passport-selfie.png"),
       "--country", "france", "--fix-background", "--out-dir", dir],
      { cwd: ROOT, encoding: "utf8", timeout: 120000,
        env: { ...process.env, TOOLCRATE_MODEL_DIR: emptyCache } });
    assert(r.status !== 0, "should fail without pack, exit " + r.status);
    assert(/bundled background-fix model pack is incomplete/.test(r.stderr), "error should explain bundle: " + r.stderr);
    assert(/never downloads it at runtime/.test(r.stderr), "error should state no runtime download: " + r.stderr);
    assert(fs.readdirSync(emptyCache).length === 0, "nothing downloaded");
    assert(!fs.existsSync(path.join(dir, "passport-selfie-passport-france.jpg")), "no output written");
  });

  await t("CLI: real background fix + auto-position from bundled pack (no flag, no env)", async () => {
    const packDir = path.join(ROOT, "vendor", "passport-model");
    const seeded = core.MODEL_PACK.files.every((f) => fs.existsSync(path.join(packDir, f.name)));
    if (!seeded) { console.log("     (skipped: run node scripts/fetch-model-pack.mjs to populate the bundle)"); return; }
    const dir = tmp();
    const r = spawnSync(process.execPath,
      [CLI, "passport-photo", path.join(DATA, "passport-selfie.png"),
       "--country", "france", "--fix-background", "--auto-position", "--out-dir", dir, "--json"],
      { cwd: ROOT, encoding: "utf8", timeout: 180000,
        env: { ...process.env, TOOLCRATE_MODEL_DIR: "" } });
    assert(r.status === 0, "exit " + r.status + ": " + r.stderr);
    const data = JSON.parse(r.stdout).results[0].data;
    assert(data.backgroundFixed && data.backgroundFixed.applied, "backgroundFixed in json");
    assert(data.background.sample.r === 220 && data.background.sample.g === 225 &&
      data.background.sample.b === 232 && data.background.sample.spread === 0,
      "france colour exact: " + JSON.stringify(data.background));
    assert(data.face && data.face.score > 0.4, "face detected: " + JSON.stringify(data.face));
    assert(data.warnings.some((w) => /replaced digitally/.test(w)), "altered warning present");
    const m = await sharp(path.join(dir, "passport-selfie-passport-france.jpg")).metadata();
    assert(m.width === 413 && m.height === 531 && m.density === 300, "france meta");
  });

  const failed = results.filter((r) => r[0] === "FAIL");
  console.log("\n==== PASSPORT SUMMARY: " + (results.length - failed.length) + "/" + results.length + " passed ====");
  process.exitCode = failed.length ? 1 : 0;
})().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(2); });
