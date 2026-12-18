// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// CLI end-to-end tests: spawns the real `toolcrate` binary and asserts
// the shell-citizen behaviors — exit codes, stdout/stderr separation,
// --json parseability, collision suffixing, overwrite refusal, stdin
// piping, bulk failure semantics. (Contract-level checks live in
// tests/conformance.js; output parity with the GUI cores in
// tests/parity.js.)
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const JSZip = require("jszip");

const ROOT = path.join(__dirname, "..");
const CLI = path.join(ROOT, "cli", "toolcrate.js");
const DATA = path.join(__dirname, "data");
const { config } = require(path.join(ROOT, "cli", "load.js"));

const results = [];
async function t(name, fn) {
  try { await fn(); results.push(["PASS", name]); console.log("PASS  " + name); }
  catch (e) { results.push(["FAIL", name + " :: " + e.message]); console.log("FAIL  " + name + " :: " + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || "assertion failed"); }
function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), "tc-e2e-")); }
function run(args, { input, cwd } = {}) {
  return spawnSync(process.execPath, [CLI, ...args], { input, cwd: cwd || ROOT, encoding: "utf8", timeout: 120000 });
}
function runBin(args, { cwd } = {}) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: cwd || ROOT, timeout: 120000 });
}

(async () => {
  await t("--version prints the app version; --list names all 30 tools", async () => {
    assert(run(["--version"]).stdout.trim() === config.version);
    const list = run(["--list"]).stdout;
    assert((list.match(/^  \S/gm) || []).length >= 30, "list too short");
  });

  await t("text transform pipes stdin -> stdout byte-exactly, exit 0", async () => {
    const r = run(["json-formatter"], { input: '{"b":1,"a":[1,2]}' });
    assert(r.status === 0, "exit " + r.status);
    assert(r.stdout === JSON.stringify({ b: 1, a: [1, 2] }, null, 2), "stdout mismatch: " + JSON.stringify(r.stdout));
  });

  await t("'-' reads stdin explicitly; -o writes a file", async () => {
    const dir = tmp();
    const src = path.join(dir, "in.csv");
    fs.writeFileSync(src, "name,age\nAda,36\n");
    const r = run(["csv-to-json", "-", "-o", "out.json"], { input: fs.readFileSync(src, "utf8"), cwd: dir });
    assert(r.status === 0, "exit " + r.status + ": " + r.stderr);
    const rows = JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8"));
    assert(rows[0].name === "Ada" && rows[0].age === "36");
  });

  await t("existing outputs are suffixed, never overwritten, unless --force", async () => {
    const dir = tmp();
    const args = ["merge-pdf", path.join(DATA, "doc-a.pdf"), path.join(DATA, "doc-b.pdf")];
    assert(run(args, { cwd: dir }).status === 0);
    assert(run(args, { cwd: dir }).status === 0);
    assert(fs.existsSync(path.join(dir, "merged.pdf")) && fs.existsSync(path.join(dir, "merged-1.pdf")), "suffix rule broken: " + fs.readdirSync(dir));
    const before = fs.statSync(path.join(dir, "merged.pdf")).mtimeMs;
    await new Promise((r) => setTimeout(r, 20));
    assert(run([...args, "--force"], { cwd: dir }).status === 0);
    assert(fs.statSync(path.join(dir, "merged.pdf")).mtimeMs > before, "--force did not overwrite");
    assert(!fs.existsSync(path.join(dir, "merged-2.pdf")), "--force created a suffix anyway");
  });

  await t("usage errors exit 2: unknown tool/flag, missing input, bad value, -o on batch, missing --mode", async () => {
    assert(run(["nope"]).status === 2);
    assert(run(["json-formatter", "--nope"]).status === 2);
    assert(run(["merge-pdf"]).status === 2);
    assert(run(["image-resize", path.join(DATA, "photo1.png"), "--quality", "500"]).status === 2);
    assert(run(["heic-to-jpg", path.join(DATA, "photo.heic"), "-o", "x.jpg"]).status === 2);
    assert(run(["case-converter"], { input: "hello" }).status === 2);
    assert(run(["rotate-pdf", path.join(DATA, "doc-a.pdf"), "--angle", "45"]).status === 2);
  });

  await t("bad values in timestamp/color converters are usage errors (exit 2), standard voice, nothing written", async () => {
    const dir = tmp();
    const ts = run(["timestamp-converter", "notadate", "-o", "out.txt"], { cwd: dir });
    assert(ts.status === 2, "timestamp exit " + ts.status);
    assert(/^toolcrate: timestamp-converter: notadate: .+/m.test(ts.stderr), "timestamp error voice wrong: " + ts.stderr);
    assert(ts.stdout === "", "timestamp wrote to stdout: " + JSON.stringify(ts.stdout));
    const col = run(["color-converter", "ZZZZZZ", "-o", "out.txt"], { cwd: dir });
    assert(col.status === 2, "color exit " + col.status);
    assert(/^toolcrate: color-converter: ZZZZZZ: .+/m.test(col.stderr), "color error voice wrong: " + col.stderr);
    assert(col.stdout === "", "color wrote to stdout: " + JSON.stringify(col.stdout));
    assert(fs.readdirSync(dir).length === 0, "a usage error wrote files: " + fs.readdirSync(dir));
    // Usage errors emit no --json result envelope either (§5): exit 2, empty stdout.
    const tsJson = run(["timestamp-converter", "notadate", "--json"], { cwd: dir });
    assert(tsJson.status === 2 && tsJson.stdout === "", "timestamp --json: exit " + tsJson.status + ", stdout " + JSON.stringify(tsJson.stdout));
    const colJson = run(["color-converter", "ZZZZZZ", "--json"], { cwd: dir });
    assert(colJson.status === 2 && colJson.stdout === "", "color --json: exit " + colJson.status + ", stdout " + JSON.stringify(colJson.stdout));
  });

  await t("valid values in timestamp/color converters still exit 0 with correct output", async () => {
    const ts = run(["timestamp-converter", "1764800000"]);
    assert(ts.status === 0, "timestamp exit " + ts.status + ": " + ts.stderr);
    assert(ts.stdout.includes("Unix seconds: 1764800000"), "timestamp output wrong: " + ts.stdout);
    const col = run(["color-converter", "#D97757"]);
    assert(col.status === 0, "color exit " + col.status + ": " + col.stderr);
    assert(col.stdout.includes("RGB: rgb(217, 119, 87)"), "color output wrong: " + col.stdout);
  });

  await t("bulk partial failure exits 1, successes still written, --json stays parseable", async () => {
    const dir = tmp();
    const r = run(["heic-to-jpg", path.join(DATA, "photo.heic"), path.join(DATA, "corrupt.heic"), "--json"], { cwd: dir });
    assert(r.status === 1, "exit " + r.status);
    const env = JSON.parse(r.stdout); // throws if libheif chatter pollutes stdout
    assert(env.ok === false && env.results.length === 2);
    assert(env.results[0].status === "ok" && env.results[1].status === "failed");
    assert(typeof env.results[1].error === "string" && env.results[1].error.length > 0);
    assert(fs.existsSync(path.join(dir, "photo.jpg")), "good file not written");
    assert(r.stderr.includes("heic-to-jpg:") && r.stderr.includes("1 failed"), "stderr summary missing: " + r.stderr);
  });

  await t("total failure exits 3", async () => {
    const r = run(["heic-to-jpg", path.join(DATA, "corrupt.heic")], { cwd: tmp() });
    assert(r.status === 3, "exit " + r.status);
  });

  await t("binary output reaches stdout only via -o -", async () => {
    const r = runBin(["rotate-pdf", path.join(DATA, "doc-a.pdf"), "-o", "-"]);
    assert(r.status === 0, "exit " + r.status + ": " + r.stderr.toString());
    assert(r.stdout.subarray(0, 5).toString("latin1") === "%PDF-", "stdout is not a PDF");
  });

  await t("--zip adds the archive for heic; split-pdf --zip replaces per-page files", async () => {
    const dir = tmp();
    const r = run(["heic-to-jpg", path.join(DATA, "photo.heic"), path.join(DATA, "photo-rotated.heic"), "--zip"], { cwd: dir });
    assert(r.status === 0, "exit " + r.status + ": " + r.stderr);
    const zip = await JSZip.loadAsync(fs.readFileSync(path.join(dir, "heic-to-jpg.zip")));
    assert(Object.keys(zip.files).sort().join(",") === "photo-rotated.jpg,photo.jpg");
    assert(fs.existsSync(path.join(dir, "photo.jpg")), "individual files missing alongside zip");
    const dir2 = tmp();
    const r2 = run(["split-pdf", path.join(DATA, "doc-a.pdf"), "--zip"], { cwd: dir2 });
    assert(r2.status === 0, "split exit " + r2.status + ": " + r2.stderr);
    assert(fs.readdirSync(dir2).join(",") === "split-pages.zip", "split --zip should produce only the zip: " + fs.readdirSync(dir2));
  });

  await t("directory input expands (bulk HEIC set), --out-dir collects outputs", async () => {
    const dir = tmp();
    const out = path.join(dir, "out");
    const r = run(["heic-to-jpg", path.join(DATA, "bulk"), "--out-dir", out], { cwd: dir });
    assert(r.status === 0, "exit " + r.status + ": " + r.stderr.slice(0, 200));
    assert(fs.readdirSync(out).filter((f) => f.endsWith(".jpg")).length === 25, "want 25 jpgs");
  });

  await t("--quiet silences stderr; error voice is <tool>: <input>: <description>", async () => {
    const ok = run(["json-formatter", "--quiet"], { input: '{"a":1}' });
    assert(ok.status === 0 && ok.stderr === "", "stderr not empty: " + ok.stderr);
    const bad = run(["heic-to-jpg", path.join(DATA, "corrupt.heic")], { cwd: tmp() });
    assert(/^heic-to-jpg: .*corrupt\.heic: .+/m.test(bad.stderr), "error voice wrong: " + bad.stderr);
  });

  await t("generators honor --count and print one value per line", async () => {
    const r = run(["uuid-generator", "--count", "3"]);
    assert(r.status === 0);
    const lines = r.stdout.trim().split("\n");
    assert(lines.length === 3 && lines.every((l) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(l)), "bad uuids: " + r.stdout);
  });

  await t("compress-pdf: single scan shrinks, pages preserved, --json data reports the savings", async () => {
    const dir = tmp();
    const r = run(["compress-pdf", path.join(DATA, "scan.pdf"), "--json"], { cwd: dir });
    assert(r.status === 0, "exit " + r.status + ": " + r.stderr.slice(0, 200));
    const env = JSON.parse(r.stdout);
    assert(env.ok === true && env.results.length === 1 && env.results[0].status === "ok", "envelope: " + r.stdout.slice(0, 200));
    const d = env.results[0].data;
    const input = fs.statSync(path.join(DATA, "scan.pdf")).size;
    assert(d.before === input && d.after < input * 0.6, "data: " + JSON.stringify(d));
    const out = fs.readFileSync(path.join(dir, "scan-compressed.pdf"));
    assert(out.length === d.after, "file size != reported after");
    const { PDFDocument } = require("pdf-lib");
    const doc = await PDFDocument.load(out);
    assert(doc.getPageCount() === 3, "pages=" + doc.getPageCount());
  });

  await t("compress-pdf: batch with a corrupt file exits 1, success still written", async () => {
    const dir = tmp();
    const r = run(["compress-pdf", path.join(DATA, "scan.pdf"), path.join(DATA, "corrupt.pdf"), "--json"], { cwd: dir });
    assert(r.status === 1, "exit " + r.status);
    const env = JSON.parse(r.stdout);
    assert(env.ok === false && env.results.length === 2, "envelope: " + r.stdout.slice(0, 200));
    assert(env.results[0].status === "ok" && env.results[1].status === "failed", "statuses: " + JSON.stringify(env.results.map((x) => x.status)));
    assert(env.results[1].error.includes("Couldn't read this file"), "error: " + env.results[1].error);
    assert(fs.existsSync(path.join(dir, "scan-compressed.pdf")), "good file not written");
    assert(!fs.existsSync(path.join(dir, "corrupt-compressed.pdf")), "corrupt file produced output");
  });

  await t("compress-pdf: --mode smaller beats balanced; bad --mode is a usage error", async () => {
    const d1 = tmp(), d2 = tmp();
    assert(run(["compress-pdf", path.join(DATA, "photo-heavy.pdf")], { cwd: d1 }).status === 0);
    assert(run(["compress-pdf", path.join(DATA, "photo-heavy.pdf"), "--mode", "smaller"], { cwd: d2 }).status === 0);
    const b = fs.statSync(path.join(d1, "photo-heavy-compressed.pdf")).size;
    const s = fs.statSync(path.join(d2, "photo-heavy-compressed.pdf")).size;
    assert(s < b, "smaller=" + s + " balanced=" + b);
    assert(run(["compress-pdf", path.join(DATA, "photo-heavy.pdf"), "--mode", "huge"], { cwd: tmp() }).status === 2);
  });

  await t("compress-pdf: no-shrink file keeps its original name and bytes", async () => {
    const dir = tmp();
    const r = run(["compress-pdf", path.join(DATA, "text-heavy.pdf"), "--json"], { cwd: dir });
    assert(r.status === 0, "exit " + r.status + ": " + r.stderr.slice(0, 200));
    const env = JSON.parse(r.stdout);
    assert(env.results[0].data.keptOriginal === true, "data: " + JSON.stringify(env.results[0].data));
    const out = fs.readFileSync(path.join(dir, "text-heavy.pdf"));
    assert(out.equals(fs.readFileSync(path.join(DATA, "text-heavy.pdf"))), "kept file bytes differ from the original");
  });

  const failed = results.filter((r) => r[0] === "FAIL");
  console.log("\n==== CLI E2E SUMMARY: " + (results.length - failed.length) + "/" + results.length + " passed ====");
  process.exitCode = failed.length ? 1 : 0;
})();
