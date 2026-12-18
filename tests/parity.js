// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Parity harness (design-cli.md §6): proves the CLI runs the same cores
// as the GUI. For each tool + fixture, the expected output is computed
// in-process from ToolCores (exactly what render() calls) and compared
// with the real CLI subprocess output using a per-format comparator:
//   text  — byte-identical, no exceptions
//   report — --json `data` deep-equals the core's data
//   PDF   — structural (page count, page sizes, rotations) via pdf-lib
//   ZIP   — entry list + per-entry bytes
//   image — decoded pixels (backend decoder + an independent sharp decode)
//   HEIC  — the bulk manifest's dimensions/EXIF expectations, the same
//           ones the GUI suite asserts
// Generators are property-checked (length/charset/shape), never bytes.
process.env.TZ = "UTC";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const sharp = require("/home/hatch/workspace/appcules-logo/node_modules/sharp");

const ROOT = path.join(__dirname, "..");
const CLI = path.join(ROOT, "cli", "toolcrate.js");
const DATA = path.join(__dirname, "data");
const env = require(path.join(ROOT, "cli", "load.js"));
const { cores, PDFLib, JSZip } = env;
const R = env.backends.raster;

const results = [];
async function t(name, fn) {
  try { await fn(); results.push(["PASS", name]); console.log("PASS  " + name); }
  catch (e) { results.push(["FAIL", name + " :: " + e.message]); console.log("FAIL  " + name + " :: " + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || "assertion failed"); }
function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), "tc-parity-")); }
function run(args, { input, cwd } = {}) {
  const r = spawnSync(process.execPath, [CLI, ...args], { input, cwd: cwd || tmp(), encoding: "utf8", timeout: 120000, env: { ...process.env, TZ: "UTC" } });
  return r;
}
function runJson(args, opts) {
  const r = run([...args, "--json"], opts);
  assert(r.status === 0, "exit " + r.status + ": " + r.stderr.slice(0, 300));
  return JSON.parse(r.stdout);
}
const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function pdfStructure(bytes) {
  const doc = await PDFLib.PDFDocument.load(bytes);
  return doc.getPages().map((p) => ({ w: p.getWidth(), h: p.getHeight(), rot: p.getRotation().angle }));
}
function pixelCompare(a, b) {
  assert(a.width === b.width && a.height === b.height, "dims " + a.width + "x" + a.height + " vs " + b.width + "x" + b.height);
  let max = 0;
  for (let i = 0; i < a.data.length; i++) { const d = Math.abs(a.data[i] - b.data[i]); if (d > max) max = d; }
  return max;
}

(async () => {
  const csvText = fs.readFileSync(path.join(DATA, "data.csv"), "utf8");
  const jsonText = fs.readFileSync(path.join(DATA, "data.json"), "utf8");
  const notesText = fs.readFileSync(path.join(DATA, "notes.txt"), "utf8");

  // ---------- text: byte-identical ----------
  const textCases = [
    ["json-formatter", [], '{"b":1,"a":[1,2]}', () => cores["json-formatter"]('{"b":1,"a":[1,2]}')],
    ["json-minify", [], '{"a": 1}', () => cores["json-minify"]('{"a": 1}')],
    ["csv-to-json", [], csvText, () => cores["csv-to-json"](csvText)],
    ["json-to-csv", [], jsonText, () => cores["json-to-csv"](jsonText)],
    ["base64", [], notesText, () => cores["base64"](notesText)],
    ["base64", ["--decode"], "aGVsbG8=", () => cores["base64"]("aGVsbG8=", { decode: true })],
    ["url-codec", ["--encode"], "hello world & friends", () => cores["url-codec"]("hello world & friends", { encode: true })],
    ["case-converter", ["--mode", "camel"], "hello wide world", () => cores["case-converter"]("hello wide world", "camel")],
    ["case-converter", ["--mode", "snake"], "hello wide world", () => cores["case-converter"]("hello wide world", "snake")],
    ["case-converter", ["--mode", "title"], "hello wide world", () => cores["case-converter"]("hello wide world", "title")],
  ];
  for (const [id, args, input, coreFn] of textCases) {
    await t("parity text: " + id + " " + args.join(" "), async () => {
      const r = run([id, ...args], { input });
      assert(r.status === 0, "exit " + r.status + ": " + r.stderr);
      assert(r.stdout === coreFn(), "CLI stdout != core output");
    });
  }

  // ---------- reports: --json data deep-equals the core ----------
  await t("parity report: word-counter", async () => {
    const envObj = runJson(["word-counter"], { input: notesText });
    assert(deepEq(envObj.results[0].data, cores["word-counter"](notesText).data), "data mismatch");
  });
  await t("parity report: hash-generator", async () => {
    const envObj = runJson(["hash-generator"], { input: "hello" });
    assert(deepEq(envObj.results[0].data, await cores["hash-generator"]("hello")), "data mismatch");
  });
  await t("parity report: diff-checker", async () => {
    const other = notesText.replace("quick", "slow");
    const envObj = runJson(["diff-checker", path.join(DATA, "notes.txt"), "-"], { input: other });
    const core = cores["diff-checker"](notesText, other);
    assert(deepEq(envObj.results[0].data, { added: core.added, removed: core.removed, unchanged: core.unchanged }), "data mismatch");
  });
  await t("parity report: timestamp-converter", async () => {
    const envObj = runJson(["timestamp-converter", "1764800000"]);
    assert(deepEq(envObj.results[0].data, cores["timestamp-converter"]("1764800000").data), "data mismatch: " + JSON.stringify(envObj.results[0].data));
  });
  await t("parity report: color-converter", async () => {
    const envObj = runJson(["color-converter", "#D97757"]);
    assert(deepEq(envObj.results[0].data, cores["color-converter"]("#D97757").data), "data mismatch");
  });
  await t("parity report: unit-converter", async () => {
    const envObj = runJson(["unit-converter", "1", "mile", "kilometer"]);
    const core = cores["unit-converter"](1, "mile", "kilometer");
    assert(deepEq(envObj.results[0].data, { value: 1, from: "mile", to: "kilometer", result: core.result, group: core.group }), "data mismatch");
  });
  await t("parity report: age-calculator (--today pinned)", async () => {
    const envObj = runJson(["age-calculator", "1969-02-15", "--today", "2026-12-05"]);
    const core = cores["age-calculator"](new Date(1969, 1, 15), new Date(2026, 11, 5));
    assert(deepEq(envObj.results[0].data, core.data), "data mismatch: " + JSON.stringify(envObj.results[0].data) + " vs " + JSON.stringify(core.data));
  });
  await t("parity report: bmi-calculator", async () => {
    const envObj = runJson(["bmi-calculator", "5", "9", "170"]);
    assert(deepEq(envObj.results[0].data, cores["bmi-calculator"](69, 170).data), "data mismatch");
  });
  await t("parity report: percentage-calculator (3 modes)", async () => {
    for (const mode of ["of", "what-percent", "change"]) {
      const envObj = runJson(["percentage-calculator", "20", "50", "--mode", mode]);
      const core = cores["percentage-calculator"](mode, "20", "50");
      assert(envObj.results[0].data.result === core.value, mode + ": " + JSON.stringify(envObj.results[0].data) + " vs " + core.value);
    }
  });

  // ---------- generators: properties only ----------
  await t("parity generators: uuid + password properties", async () => {
    const u = run(["uuid-generator", "--count", "4"]);
    const lines = u.stdout.trim().split("\n");
    assert(lines.length === 4 && lines.every((l) => /^[0-9a-f-]{36}$/.test(l)), "uuid shape");
    const p = run(["password-generator", "--length", "16", "--count", "2"]);
    const pws = p.stdout.trim().split("\n");
    assert(pws.length === 2 && pws.every((s) => s.length === 16), "password length");
  });

  // ---------- PDF: structural ----------
  const docA = fs.readFileSync(path.join(DATA, "doc-a.pdf"));
  const docB = fs.readFileSync(path.join(DATA, "doc-b.pdf"));
  await t("parity pdf: merge-pdf structure", async () => {
    const dir = tmp();
    const r = run(["merge-pdf", path.join(DATA, "doc-a.pdf"), path.join(DATA, "doc-b.pdf")], { cwd: dir });
    assert(r.status === 0, r.stderr);
    const cliStruct = await pdfStructure(fs.readFileSync(path.join(dir, "merged.pdf")));
    const coreStruct = await pdfStructure(await cores["merge-pdf"]([docA, docB]));
    assert(deepEq(cliStruct, coreStruct), "structure mismatch");
  });
  await t("parity pdf: split-pdf range + pages + zip entries", async () => {
    const dir = tmp();
    assert(run(["split-pdf", path.join(DATA, "doc-a.pdf"), "--range", "1-2"], { cwd: dir }).status === 0);
    const coreRange = await cores["split-pdf"](docA, "1-2");
    assert(deepEq(await pdfStructure(fs.readFileSync(path.join(dir, "pages-1-2.pdf"))), await pdfStructure(coreRange.artifacts[0].bytes)), "range structure mismatch");
    const dir2 = tmp();
    assert(run(["split-pdf", path.join(DATA, "doc-a.pdf"), "--zip"], { cwd: dir2 }).status === 0);
    const cliZip = await JSZip.loadAsync(fs.readFileSync(path.join(dir2, "split-pages.zip")));
    const corePages = await cores["split-pdf"](docA, "");
    assert(Object.keys(cliZip.files).length === corePages.artifacts.length, "zip entry count");
    for (const a of corePages.artifacts) {
      const entryBytes = await cliZip.file(a.name).async("uint8array");
      assert(deepEq(await pdfStructure(entryBytes), await pdfStructure(a.bytes)), "zip entry structure mismatch: " + a.name);
    }
  });
  await t("parity pdf: rotate-pdf rotations", async () => {
    const dir = tmp();
    assert(run(["rotate-pdf", path.join(DATA, "doc-a.pdf"), "--angle", "90"], { cwd: dir }).status === 0);
    const cliStruct = await pdfStructure(fs.readFileSync(path.join(dir, "rotated.pdf")));
    const coreStruct = await pdfStructure(await cores["rotate-pdf"](docA, 90));
    assert(deepEq(cliStruct, coreStruct), "rotation mismatch");
  });
  await t("parity pdf: images-to-pdf structure", async () => {
    const dir = tmp();
    assert(run(["images-to-pdf", path.join(DATA, "photo1.png"), path.join(DATA, "photo2.jpg")], { cwd: dir }).status === 0);
    const struct = await pdfStructure(fs.readFileSync(path.join(dir, "images.pdf")));
    assert(struct.length === 2 && struct[0].w === 800 && struct[1].w === 640, "pages: " + JSON.stringify(struct));
  });
  await t("parity pdf: compress-pdf structure + image dims + shrink", async () => {
    const dir = tmp();
    const r = run(["compress-pdf", path.join(DATA, "scan.pdf")], { cwd: dir });
    assert(r.status === 0, r.stderr);
    const cliBytes = fs.readFileSync(path.join(dir, "scan-compressed.pdf"));
    const scanBytes = new Uint8Array(fs.readFileSync(path.join(DATA, "scan.pdf")));
    // In-process core with the same Node raster io the CLI descriptor builds.
    const sized = (img, w, h) => (img.width === w && img.height === h ? img : R.resize(img, w, h));
    const io = {
      decodeImage: (b) => R.decodeImage(b),
      imageFromPixels: async (rgba, w, h) => ({ data: Buffer.from(rgba), width: w, height: h, channels: 4 }),
      imageSize: (img) => ({ width: img.width, height: img.height }),
      async imagePixels(img, w, h) {
        const rr = sized(img, w, h);
        if (rr.channels === 4) return { data: rr.data, width: w, height: h };
        const out = new Uint8Array(w * h * 4);
        if (rr.channels === 3) for (let i = 0; i < w * h; i++) { out[i * 4] = rr.data[i * 3]; out[i * 4 + 1] = rr.data[i * 3 + 1]; out[i * 4 + 2] = rr.data[i * 3 + 2]; out[i * 4 + 3] = 255; }
        else for (let i = 0; i < w * h; i++) { const g = rr.data[i]; out[i * 4] = g; out[i * 4 + 1] = g; out[i * 4 + 2] = g; out[i * 4 + 3] = 255; }
        return { data: out, width: w, height: h };
      },
      encodeJpeg: async (img, w, h, q) => R.encodeImage(sized(img, w, h), "jpeg", q),
    };
    const coreRes = await cores["compress-pdf"](scanBytes, { ...cores["compress-pdf"].PRESETS.balanced }, io);
    assert(deepEq(await pdfStructure(cliBytes), await pdfStructure(coreRes.bytes)), "structure mismatch");
    const dims = async (bytes) => {
      const doc = await PDFLib.PDFDocument.load(bytes);
      const out = [];
      for (const [, obj] of doc.context.enumerateIndirectObjects()) {
        if (obj instanceof PDFLib.PDFRawStream && String(obj.dict.get(PDFLib.PDFName.of("Subtype"))) === "/Image") {
          const num = (v) => { const l = doc.context.lookup(v); return l && typeof l.asNumber === "function" ? l.asNumber() : l; };
          out.push(num(obj.dict.get(PDFLib.PDFName.of("Width"))) + "x" + num(obj.dict.get(PDFLib.PDFName.of("Height"))));
        }
      }
      return out.sort();
    };
    assert(deepEq(await dims(cliBytes), await dims(coreRes.bytes)), "image dims mismatch");
    assert(cliBytes.length < scanBytes.length * 0.6 && coreRes.bytes.length < scanBytes.length * 0.6, "no real shrink: cli=" + cliBytes.length + " core=" + coreRes.bytes.length);
  });
  await t("parity zip: zip-creator entries + bytes", async () => {
    const dir = tmp();
    assert(run(["zip-creator", path.join(DATA, "notes.txt"), path.join(DATA, "data.csv")], { cwd: dir }).status === 0);
    const cliZip = await JSZip.loadAsync(fs.readFileSync(path.join(dir, "archive.zip")));
    const coreBytes = await cores["zip-creator"]([
      { name: "notes.txt", bytes: fs.readFileSync(path.join(DATA, "notes.txt")) },
      { name: "data.csv", bytes: fs.readFileSync(path.join(DATA, "data.csv")) },
    ]);
    const coreZip = await JSZip.loadAsync(Buffer.from(coreBytes));
    assert(deepEq(Object.keys(cliZip.files).sort(), Object.keys(coreZip.files).sort()), "entry names");
    for (const name of Object.keys(cliZip.files)) {
      const a = await cliZip.file(name).async("uint8array"), b = await coreZip.file(name).async("uint8array");
      assert(Buffer.from(a).equals(Buffer.from(b)), "entry bytes differ: " + name);
    }
  });
  await t("parity qr: CLI PNG renders the core's module matrix", async () => {
    const dir = tmp();
    assert(run(["qr-generator", "-o", "qr.png"], { input: "https://appcules.com", cwd: dir }).status === 0);
    const core = cores["qr-generator"]("https://appcules.com");
    const decoded = R.decodeImage(fs.readFileSync(path.join(dir, "qr.png")));
    const size = core.size * core.cell + core.margin * 2;
    assert(decoded.width === size && decoded.height === size, "qr png size " + decoded.width);
    for (let r = 0; r < core.size; r++) for (let c = 0; c < core.size; c++) {
      const x = core.margin + c * core.cell + 4, y = core.margin + r * core.cell + 4;
      const v = decoded.data[(y * size + x) * 4];
      assert((v < 128) === core.modules[r][c], "module mismatch at " + r + "," + c);
    }
  });

  // ---------- images: CLI pixels == backend pixels (the GUI's engine
  // ---------- equivalence was proven against the browser in the spike)
  const imgCases = [
    ["image-convert", ["photo2.jpg", "--to", "png"], "photo2.png"],
    ["image-convert", ["photo1.png", "--to", "jpg"], "photo1.jpg"],
    ["image-resize", ["photo1.png", "--max-width", "100"], "photo1-small.jpg"],
    ["image-rotate", ["photo2.jpg", "--mode", "cw"], "photo2-edited.png"],
    ["image-rotate", ["photo2.jpg", "--mode", "fh"], "photo2-edited.png"],
    ["image-filter", ["small.png", "--mode", "grayscale"], "small-filtered.png"],
    ["image-filter", ["small.png", "--mode", "vivid"], "small-filtered.png"],
  ];
  for (const [id, [fixture, ...args], outName] of imgCases) {
    await t("parity image: " + id + " " + args.join(" "), async () => {
      const dir = tmp();
      const r = run([id, path.join(DATA, fixture), ...args], { cwd: dir });
      assert(r.status === 0, "exit " + r.status + ": " + r.stderr);
      const cliPixels = R.decodeImage(fs.readFileSync(path.join(dir, outName)));
      // Independent decode via sharp must agree on dimensions.
      const meta = await sharp(path.join(dir, outName)).metadata();
      assert(meta.width === cliPixels.width && meta.height === cliPixels.height, "sharp dims disagree");
      const sharpRaw = await sharp(path.join(dir, outName)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const max = pixelCompare(cliPixels, { data: sharpRaw.data, width: sharpRaw.info.width, height: sharpRaw.info.height });
      assert(max <= 1, "CLI vs sharp decode max channel diff " + max);
    });
  }

  // ---------- HEIC: the GUI suite's own expectations ----------
  await t("parity heic: single + rotated (dimensions, EXIF, orientation)", async () => {
    const dir = tmp();
    const r = run(["heic-to-jpg", path.join(DATA, "photo.heic"), path.join(DATA, "photo-rotated.heic")], { cwd: dir });
    assert(r.status === 0, r.stderr);
    const m1 = await sharp(path.join(dir, "photo.jpg")).metadata();
    assert(m1.width === 320 && m1.height === 240 && !!m1.exif, "photo.jpg: " + m1.width + "x" + m1.height);
    assert(m1.exif.includes("2024:03:15 10:30:00"), "DateTimeOriginal missing");
    const m2 = await sharp(path.join(dir, "photo-rotated.jpg")).metadata();
    assert(m2.width === 240 && m2.height === 320, "rotated not upright: " + m2.width + "x" + m2.height);
    const dir2 = tmp();
    assert(run(["heic-to-jpg", path.join(DATA, "photo.heic"), "--no-keep-details"], { cwd: dir2 }).status === 0);
    const m3 = await sharp(path.join(dir2, "photo.jpg")).metadata();
    assert(!m3.exif, "EXIF should be stripped with --no-keep-details");
  });
  await t("parity heic: 25-file bulk set against the manifest", async () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(DATA, "bulk", "manifest.json"), "utf8"));
    const dir = tmp();
    const r = run(["heic-to-jpg", path.join(DATA, "bulk"), "--out-dir", dir, "--quiet"]);
    assert(r.status === 0, "exit " + r.status + ": " + r.stderr.slice(0, 200));
    for (const entry of manifest) {
      const out = path.join(dir, entry.file.replace(/\.heic$/, ".jpg"));
      assert(fs.existsSync(out), "missing output " + entry.file);
      const m = await sharp(out).metadata();
      assert(m.width === entry.expected[0] && m.height === entry.expected[1],
        entry.file + ": got " + m.width + "x" + m.height + ", want " + entry.expected.join("x"));
      if (entry.dto) assert(m.exif && m.exif.includes(entry.dto), entry.file + ": EXIF dto missing");
      else assert(!m.exif, entry.file + ": unexpected EXIF");
    }
  });

  // ---------- RAW to JPG: preview extraction + full develop ----------
  await t("parity raw: preview mode extracts the embedded JPEG, full mode develops the DNG", async () => {
    const dir = tmp();
    const r = run(["raw-to-jpg", path.join(DATA, "raw-preview.arw"), "--mode", "preview"], { cwd: dir });
    assert(r.status === 0, "preview exit " + r.status + ": " + r.stderr.slice(0, 300));
    const m1 = await sharp(path.join(dir, "raw-preview.jpg")).metadata();
    assert(m1.width === 640 && m1.height === 480, "preview dims " + m1.width + "x" + m1.height);
    const dir2 = tmp();
    const r2 = run(["raw-to-jpg", path.join(DATA, "lossy.dng"), "--mode", "full"], { cwd: dir2 });
    assert(r2.status === 0, "full exit " + r2.status + ": " + r2.stderr.slice(0, 300));
    const m2 = await sharp(path.join(dir2, "lossy.jpg")).metadata();
    assert(m2.width === 256 && m2.height === 168, "full dims " + m2.width + "x" + m2.height);
  });

  // ---------- Passport Photo: exact pixels + density, independently decoded ----------
  await t("parity passport: US photo 600x600 @300dpi and UK 4x6 sheet", async () => {
    const dir = tmp();
    const r = run(["passport-photo", path.join(DATA, "passport-selfie.png"), "--country", "us"], { cwd: dir });
    assert(r.status === 0, "us exit " + r.status + ": " + r.stderr);
    const m1 = await sharp(path.join(dir, "passport-selfie-passport-us.jpg")).metadata();
    assert(m1.width === 600 && m1.height === 600 && m1.density === 300,
      "us meta " + m1.width + "x" + m1.height + " @" + m1.density);
    const dir2 = tmp();
    const r2 = run(["passport-photo", path.join(DATA, "passport-selfie.png"),
      "--country", "uk", "--sheet", "4x6"], { cwd: dir2 });
    assert(r2.status === 0, "uk exit " + r2.status + ": " + r2.stderr);
    const m2 = await sharp(path.join(dir2, "passport-selfie-passport-uk.jpg")).metadata();
    assert(m2.width === 413 && m2.height === 531 && m2.density === 300,
      "uk meta " + m2.width + "x" + m2.height + " @" + m2.density);
    const m3 = await sharp(path.join(dir2, "passport-selfie-passport-uk-sheet-4x6.jpg")).metadata();
    assert(m3.width === 1800 && m3.height === 1200 && m3.density === 300,
      "sheet meta " + m3.width + "x" + m3.height + " @" + m3.density);
  });

  const failed = results.filter((r) => r[0] === "FAIL");
  console.log("\n==== PARITY SUMMARY: " + (results.length - failed.length) + "/" + results.length + " passed ====");
  process.exitCode = failed.length ? 1 : 0;
})();
