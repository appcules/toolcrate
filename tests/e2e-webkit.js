// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// ToolCrate HEIC → JPG tests in Playwright's WebKit — the closest stand-in
// for Safari available off macOS. NOT part of the default Puppeteer suite
// (tests/e2e.js, Chromium). WebKit here proves engine-level compatibility
// (JS/DOM/canvas + whichever HEIC decode tier this WebKit build takes);
// it cannot prove Apple's OS-level HEIC codec behaviour in real Safari on
// macOS/iOS, because that codec lives in Apple's OS frameworks, which a
// Linux WebKit build does not have.
//
// Run it with a Playwright install that has the WebKit browser downloaded:
//   npm i playwright            (in a scratch dir is fine)
//   npx playwright install --with-deps webkit
//   NODE_PATH=<that dir>/node_modules TOOLCRATE_ROOT=<repo> node e2e-webkit.js
// (TOOLCRATE_ROOT defaults to this file's parent dir's parent, i.e. the
// repo root when this file lives in tests/.)
const fs = require("fs");
const path = require("path");
const http = require("http");
const { webkit } = require("playwright");
const sharp = require("/home/hatch/workspace/appcules-logo/node_modules/sharp");

const ROOT = process.env.TOOLCRATE_ROOT || path.join(__dirname, "..");
const DATA = path.join(ROOT, "tests", "data");
const DL = fs.mkdtempSync(path.join(require("os").tmpdir(), "tc-webkit-dl-"));

const results = [];
async function t(name, fn) {
  try { await fn(); results.push(["PASS", name]); console.log("PASS  " + name); }
  catch (e) { results.push(["FAIL", name + " :: " + e.message]); console.log("FAIL  " + name + " :: " + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || "assertion failed"); }
function hasExifSegment(buf) {
  for (let i = 0; i + 6 <= buf.length; i++) {
    if (buf[i] === 0x45 && buf[i + 1] === 0x78 && buf[i + 2] === 0x69 && buf[i + 3] === 0x66 && buf[i + 4] === 0 && buf[i + 5] === 0) return true;
  }
  return false;
}

const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, req.url === "/" ? "index.html" : decodeURIComponent(req.url.split("?")[0]));
  fs.readFile(p, (err, buf) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" });
    res.end(buf);
  });
});

(async () => {
  await new Promise((r) => server.listen(8902, r));
  const browser = await webkit.launch();
  console.log("WebKit browser.version():", browser.version());
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  console.log("UA:", await page.evaluate(() => navigator.userAgent));

  const consoleErrors = [];
  page.on("pageerror", (e) => { consoleErrors.push("pageerror: " + e.message); console.log("  [pageerror]", e.message); });
  page.on("console", (m) => { if (m.type() === "error") { consoleErrors.push(m.text()); console.log("  [console.error]", m.text()); } });

  // --- instrumentation: did the page ever request the Tier-2 decoder? ---
  let heic2anyRequests = [];
  page.on("request", (req) => { if (req.url().includes("heic2any")) heic2anyRequests.push(req.url()); });

  async function gotoTool(id) {
    await page.goto("http://localhost:8902/#/tool/" + id, { waitUntil: "networkidle" });
    await page.waitForSelector("#toolBody > *");
  }
  async function upload(files) {
    await page.setInputFiles('#toolBody input[type="file"]', files);
    await page.waitForTimeout(300);
  }
  async function clickConvert() {
    await page.locator("#toolBody .btn", { hasText: "Convert all" }).first().click();
  }
  async function waitBatchDone() {
    await page.waitForFunction(() => {
      const el = document.querySelector("#toolBody .heic-progress");
      return el && (el.textContent.startsWith("Done") || el.textContent.startsWith("Cancelled"));
    }, null, { timeout: 90000 });
  }
  async function downloadFirst() {
    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.locator("#toolBody a.dl").first().click(),
    ]);
    const p = await dl.path();
    return fs.readFileSync(p);
  }
  async function heic2anyState() {
    return page.evaluate(() => typeof window.heic2any);
  }

  // ---------- direct native-decode probe (separate from the tool) ----------
  await page.goto("http://localhost:8902/", { waitUntil: "networkidle" });
  const probe = await page.evaluate(async () => {
    const out = { hasCreateImageBitmap: typeof createImageBitmap === "function" };
    const blob = await (await fetch("tests/data/photo.heic")).blob();
    out.fixtureBytes = blob.size;
    try { const b = await createImageBitmap(blob, { imageOrientation: "none" }); out.withNone = b.width + "x" + b.height; b.close(); }
    catch (e) { out.withNone = "FAIL: " + (e && e.message); }
    try { const b = await createImageBitmap(blob); out.plain = b.width + "x" + b.height; b.close(); }
    catch (e) { out.plain = "FAIL: " + (e && e.message); }
    try {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("img error")); img.src = url; });
      out.imgElement = img.naturalWidth + "x" + img.naturalHeight;
      URL.revokeObjectURL(url);
    } catch (e) { out.imgElement = "FAIL: " + (e && e.message); }
    return out;
  });
  console.log("PROBE createImageBitmap(photo.heic):", JSON.stringify(probe));

  // ---------- (a) single conversion ----------
  heic2anyRequests = [];
  await gotoTool("heic-to-jpg");
  let jpgA = null;
  await t("WebKit HEIC→JPG: single HEIC converts to a 320x240 JPEG", async () => {
    await upload([path.join(DATA, "photo.heic")]);
    await clickConvert();
    await waitBatchDone();
    jpgA = await downloadFirst();
    assert(jpgA[0] === 0xff && jpgA[1] === 0xd8, "not a JPEG (magic bytes)");
    const meta = await sharp(jpgA).metadata();
    assert(meta.format === "jpeg" && meta.width === 320 && meta.height === 240, "dims=" + meta.width + "x" + meta.height + " fmt=" + meta.format);
  });
  const tierAfterA = { requests: heic2anyRequests.slice(), windowHeic2any: await heic2anyState() };
  console.log("TIER after case (a):", JSON.stringify(tierAfterA));
  console.log(tierAfterA.requests.length || tierAfterA.windowHeic2any === "function"
    ? "=> Tier-2 WASM fallback (heic2any) was used in this WebKit build"
    : "=> Tier-1 NATIVE decode was used (heic2any never loaded)");

  // ---------- (b) EXIF on / off ----------
  await t("WebKit HEIC→JPG: Keep-details ON preserves EXIF (DateTimeOriginal survives)", async () => {
    assert(jpgA, "needs output of case (a)");
    assert(hasExifSegment(jpgA), "no Exif APP1 segment in output");
    assert(jpgA.includes(Buffer.from("2024:03:15 10:30:00", "ascii")), "DateTimeOriginal not in output EXIF");
  });
  await t("WebKit HEIC→JPG: Keep-details OFF strips EXIF", async () => {
    await page.$eval("#toolBody .heic-keep", (e) => { e.checked = false; });
    await clickConvert();
    await waitBatchDone();
    const buf = await downloadFirst();
    assert(buf[0] === 0xff && buf[1] === 0xd8, "not a JPEG");
    assert(!hasExifSegment(buf), "Exif segment present despite Keep-details OFF");
    assert(!buf.includes(Buffer.from("2024:03:15 10:30:00", "ascii")), "EXIF datetime leaked despite Keep-details OFF");
  });

  // ---------- (c) orientation ----------
  heic2anyRequests = [];
  await gotoTool("heic-to-jpg");
  await t("WebKit HEIC→JPG: EXIF Orientation=6 photo comes out upright (240x320)", async () => {
    await upload([path.join(DATA, "photo-rotated.heic")]);
    await clickConvert();
    await waitBatchDone();
    const buf = await downloadFirst();
    const meta = await sharp(buf).metadata();
    assert(meta.width === 240 && meta.height === 320, "dims=" + meta.width + "x" + meta.height + " (expected swapped)");
  });
  console.log("TIER during case (c): requests=", JSON.stringify(heic2anyRequests), "window.heic2any=", await heic2anyState());

  // ---------- (d) corrupt file ----------
  await gotoTool("heic-to-jpg");
  await t("WebKit HEIC→JPG: corrupt file errors per-file and does not abort the batch", async () => {
    await upload([path.join(DATA, "corrupt.heic"), path.join(DATA, "photo.heic")]);
    await clickConvert();
    await waitBatchDone();
    const body = await page.$eval("#toolBody", (e) => e.textContent);
    assert(body.includes("1 converted") && body.includes("1 failed"), "summary missing: " + body.replace(/\s+/g, " ").slice(0, 300));
    assert(body.includes("corrupt.heic"), "corrupt file not named in results");
    const links = await page.$$eval("#toolBody a.dl", (els) => els.map((e) => e.textContent));
    assert(links.some((x) => x.includes("photo.jpg")), "good file produced no download: " + links);
  });

  console.log("CONSOLE/PAGE ERRORS (" + consoleErrors.length + "):", JSON.stringify(consoleErrors));
  await browser.close();
  server.close();
  const fails = results.filter(([s]) => s === "FAIL");
  console.log("\n=== WebKit HEIC: " + (results.length - fails.length) + "/" + results.length + " passed ===");
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error("HARNESS ERROR:", e); server.close(); process.exit(2); });
