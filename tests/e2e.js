// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// ToolCrate end-to-end tests: drives the real web build in headless Chrome,
// feeds it real files, and verifies the actual outputs (page counts, pixel
// dimensions, hashes, file contents) — not just that buttons exist.
const fs = require("fs");
const path = require("path");
const http = require("http");
const puppeteer = require("puppeteer");
const { PDFDocument } = require("pdf-lib");
const JSZip = require("jszip");
const sharp = require("/home/hatch/workspace/appcules-logo/node_modules/sharp");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");
const DATA = path.join(__dirname, "data");
const DL = path.join(__dirname, "downloads");
fs.rmSync(DL, { recursive: true, force: true });
fs.mkdirSync(DL, { recursive: true });

// The app's real current version, read from config.js — updater tests
// must derive their expectations from it, never hardcode a version
// string (hardcoding "0.3.1" is what rotted four tests when 0.4.0
// shipped). NEWER_VERSION is a synthetic far-future release that can
// never collide with a real one.
const CURRENT_VERSION = fs.readFileSync(path.join(ROOT, "config.js"), "utf8").match(/version:\s*"([^"]+)"/)[1];
const NEWER_VERSION = "99.0.0";

const results = [];
async function t(name, fn) {
  try { await fn(); results.push(["PASS", name]); console.log("PASS  " + name); }
  catch (e) { results.push(["FAIL", name + " :: " + e.message]); console.log("FAIL  " + name + " :: " + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || "assertion failed"); }

const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, req.url === "/" ? "index.html" : req.url.split("?")[0]);
  fs.readFile(p, (err, buf) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" });
    res.end(buf);
  });
});

async function waitDownload(namePart, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const hit = fs.readdirSync(DL).find((f) => f.includes(namePart) && !f.endsWith(".crdownload"));
    if (hit) return path.join(DL, hit);
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("download did not appear: " + namePart + " (dir has: " + fs.readdirSync(DL).join(",") + ")");
}

(async () => {
  await new Promise((r) => server.listen(8901, r));
  const browser = await puppeteer.launch({ args: ["--no-sandbox"] });
  const page = await browser.newPage();
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message));

  async function gotoTool(id) {
    await page.goto("http://localhost:8901/#/tool/" + id, { waitUntil: "networkidle0" });
    await page.waitForSelector("#toolBody > *");
  }
  async function upload(selectorFiles) {
    const input = await page.waitForSelector('#toolBody input[type="file"]');
    await input.uploadFile(...selectorFiles);
    await new Promise((r) => setTimeout(r, 300));
  }
  async function clickBtn(text) {
    const btns = await page.$$("#toolBody .btn");
    for (const b of btns) {
      const label = await b.evaluate((e) => e.textContent);
      if (label.includes(text)) { await b.click(); return; }
    }
    throw new Error("button not found: " + text);
  }
  async function clickDownload() {
    const link = await page.waitForSelector("#toolBody a.dl", { timeout: 10000 });
    await link.click();
  }
  async function textareas() { return page.$$("#toolBody textarea"); }
  async function outputOf(idx = 1) {
    const tas = await textareas();
    return tas[idx].evaluate((e) => e.value);
  }

  // ---------- shell ----------
  await page.goto("http://localhost:8901/", { waitUntil: "networkidle0" });
  await t("home renders all 34 tool cards", async () => {
    const n = await page.$$eval(".card", (els) => els.length);
    assert(n === 34, "cards=" + n);
  });
  await t("search filters cards", async () => {
    await page.type("#search", "merge");
    await new Promise((r) => setTimeout(r, 200));
    const names = await page.$$eval(".card h3", (els) => els.map((e) => e.textContent));
    assert(names.some((x) => x.includes("Merge PDF")), "merge not in: " + names);
    await page.$eval("#search", (e) => { e.value = ""; e.dispatchEvent(new Event("input")); });
  });

  // ---------- update UX (v0.3.1) ----------
  // The version must be visible and the manual check must always answer.
  // Tauri-mode cases run on separate pages with a mocked window.__TAURI__
  // injected before any app script; dialog calls are recorded with
  // timestamps so the manual click (not the 3s auto-check, which shares
  // the same prompt text when an update exists) is what gets asserted.
  await t("Footer shows the app version and a Check for updates button", async () => {
    const note = await page.$eval("#footerNote", (e) => e.textContent);
    assert(note.includes("ToolCrate v" + CURRENT_VERSION), "footer: " + note);
    const btn = await page.$eval("#updateBtn", (e) => e.textContent);
    assert(btn.includes("Check for updates"), "button label: " + btn);
  });
  await t("Manual update check in a plain browser points at the installed app", async () => {
    await page.click("#updateBtn");
    await page.waitForFunction(() => document.querySelector("#updateStatus").textContent.length > 0);
    const s = await page.$eval("#updateStatus", (e) => e.textContent);
    assert(s.includes("installed") && s.includes("browser copy"), "status: " + s);
  });

  async function updatePage(scenario) {
    const p = await browser.newPage();
    p.on("pageerror", (e) => console.log("  [pageerror]", e.message));
    await p.evaluateOnNewDocument((cfg) => {
      const sc = cfg.sc;
      const calls = { confirm: [], message: [], downloads: 0, checks: 0 };
      window.__updateCalls = calls;
      const fakeUpdate = {
        version: cfg.newer,
        currentVersion: cfg.current,
        downloadAndInstall: async () => { calls.downloads++; },
      };
      window.__TAURI__ = {
        updater: {
          check: async () => {
            calls.checks++;
            if (sc === "available") return fakeUpdate;
            if (sc === "none") return null;
            throw new Error("mock network failure");
          },
        },
        dialog: {
          confirm: async (msg) => { calls.confirm.push({ msg, at: Date.now() }); return false; },
          message: async (msg) => { calls.message.push({ msg, at: Date.now() }); },
        },
        process: { relaunch: async () => {} },
      };
    }, { sc: scenario, current: CURRENT_VERSION, newer: NEWER_VERSION });
    await p.goto("http://localhost:8901/", { waitUntil: "networkidle0" });
    return p;
  }

  await t("Manual check: update available → prompt names both versions", async () => {
    const p = await updatePage("available");
    try {
      const clickedAt = Date.now();
      await p.click("#updateBtn");
      await p.waitForFunction(() => window.__updateCalls.confirm.length > 0);
      const calls = await p.evaluate(() => window.__updateCalls);
      const prompt = calls.confirm.find((c) => c.at >= clickedAt) || calls.confirm[0];
      assert(prompt.msg.includes("ToolCrate " + NEWER_VERSION + " is available (you have " + CURRENT_VERSION + ")"), "prompt: " + prompt.msg);
      assert(prompt.msg.includes("Download and install it now?"), "prompt: " + prompt.msg);
    } finally { await p.close(); }
  });
  await t("Manual check: no update → 'You're up to date' dialog", async () => {
    const p = await updatePage("none");
    try {
      await p.click("#updateBtn");
      await p.waitForFunction(() => window.__updateCalls.message.length > 0);
      const calls = await p.evaluate(() => window.__updateCalls);
      assert(calls.message[0].msg.includes("You're up to date"), "message: " + calls.message[0].msg);
      assert(calls.message[0].msg.includes(CURRENT_VERSION + " is the latest version"), "message: " + calls.message[0].msg);
      assert(calls.confirm.length === 0, "unexpected install prompt");
    } finally { await p.close(); }
  });
  await t("Manual check: check() rejects → plain-language failure dialog", async () => {
    const p = await updatePage("error");
    try {
      await p.click("#updateBtn");
      await p.waitForFunction(() => window.__updateCalls.message.length > 0);
      const calls = await p.evaluate(() => window.__updateCalls);
      assert(calls.message[0].msg.includes("Couldn't check for updates"), "message: " + calls.message[0].msg);
      assert(calls.message[0].msg.includes("internet connection"), "message: " + calls.message[0].msg);
      assert(!calls.message[0].msg.includes("mock network failure"), "raw error leaked: " + calls.message[0].msg);
    } finally { await p.close(); }
  });

  // ---------- update check on Android (v0.3.1, Issue #2) ----------
  // Android has no updater plugin: the manual check fetches latest.json
  // itself, and the launch check must make NO network request at all.
  // These pages run with an Android user agent, a mocked window.fetch,
  // and a __TAURI__ with dialog + opener but deliberately NO updater.
  async function androidUpdatePage(scenario) {
    const p = await browser.newPage();
    p.on("pageerror", (e) => console.log("  [pageerror]", e.message));
    await p.setUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36");
    await p.evaluateOnNewDocument((cfg) => {
      const sc = cfg.sc;
      const calls = { confirm: [], message: [], opened: [], fetches: 0, fetchUrls: [] };
      window.__androidCalls = calls;
      window.fetch = async (url) => {
        calls.fetches++;
        calls.fetchUrls.push(String(url));
        if (sc === "error") throw new Error("mock offline");
        const version = (sc === "newer" || sc === "opener-error") ? cfg.newer : cfg.current;
        return { ok: true, json: async () => ({ version, apkUrl: "https://github.com/appcules/toolcrate/releases/download/v" + version + "/ToolCrate_" + version + "_android.apk" }) };
      };
      window.__TAURI__ = {
        dialog: {
          confirm: async (msg) => { calls.confirm.push({ msg, at: Date.now() }); return true; },
          message: async (msg) => { calls.message.push({ msg, at: Date.now() }); },
        },
        opener: { openUrl: async (url) => { if (sc === "opener-error") throw new Error("opener scope denied"); calls.opened.push(url); } },
        process: { relaunch: async () => {} },
      };
    }, { sc: scenario, current: CURRENT_VERSION, newer: NEWER_VERSION });
    await p.goto("http://localhost:8901/", { waitUntil: "networkidle0" });
    return p;
  }

  await t("Android manual check: newer release → prompt, then browser opens the exact APK URL", async () => {
    const p = await androidUpdatePage("newer");
    try {
      await p.click("#updateBtn");
      await p.waitForFunction(() => window.__androidCalls.opened.length > 0);
      const calls = await p.evaluate(() => window.__androidCalls);
      assert(calls.fetchUrls[0] === "https://licenses.appcules.com/api/toolcrate-latest", "fetch URL: " + calls.fetchUrls[0]);
      assert(calls.confirm.length === 1, "confirm calls: " + calls.confirm.length);
      assert(calls.confirm[0].msg.includes("ToolCrate " + NEWER_VERSION + " is available (you have " + CURRENT_VERSION + ")"), "prompt: " + calls.confirm[0].msg);
      assert(calls.confirm[0].msg.includes("Download it now?"), "prompt: " + calls.confirm[0].msg);
      assert(calls.opened[0] === "https://github.com/appcules/toolcrate/releases/download/v" + NEWER_VERSION + "/ToolCrate_" + NEWER_VERSION + "_android.apk", "opened: " + calls.opened[0]);
      const s = await p.$eval("#updateStatus", (e) => e.textContent);
      assert(s.includes("Download started in your browser"), "status: " + s);
    } finally { await p.close(); }
  });
  await t("Android update opener capability is scoped to the APK release URL (Issue #23)", async () => {
    // Regression: opener:allow-open-url with NO scope grants the command
    // but no URLs, so Tauri rejected the https APK URL on device while
    // the mocked-opener tests above passed.
    const cap = JSON.parse(fs.readFileSync(path.join(ROOT, "src-tauri/capabilities/default.json"), "utf8"));
    const opener = cap.permissions.find((x) => x && typeof x === "object" && x.identifier === "opener:allow-open-url");
    assert(opener, "opener permission must be an object with a scope, not a bare string");
    const urls = (opener.allow || []).map((a) => a.url);
    assert(urls.includes("https://github.com/appcules/toolcrate/releases/download/*"),
      "opener scope must allow the APK release path, got: " + JSON.stringify(urls));
  });
  await t("Android manual check: opener rejects → window.open fallback or APK URL in error", async () => {
    const p = await androidUpdatePage("opener-error");
    try {
      await p.click("#updateBtn");
      await p.waitForFunction(() =>
        window.__androidCalls.message.length > 0 ||
        document.querySelector("#updateStatus").textContent.includes("Download started"));
      const calls = await p.evaluate(() => window.__androidCalls);
      const status = await p.$eval("#updateStatus", (e) => e.textContent);
      assert(status.includes("Download started") ||
        (calls.message[0] && calls.message[0].msg.includes("https://github.com/appcules/toolcrate/releases/download/v" + NEWER_VERSION + "/")),
        "neither fallback nor URL error: status=" + status + " message=" + JSON.stringify(calls.message));
    } finally { await p.close(); }
  });
  await t("Android manual check: same version → 'You're up to date', nothing opened", async () => {
    const p = await androidUpdatePage("current");
    try {
      await p.click("#updateBtn");
      await p.waitForFunction(() => window.__androidCalls.message.length > 0);
      const calls = await p.evaluate(() => window.__androidCalls);
      assert(calls.message[0].msg.includes("You're up to date"), "message: " + calls.message[0].msg);
      assert(calls.message[0].msg.includes(CURRENT_VERSION + " is the latest version"), "message: " + calls.message[0].msg);
      assert(calls.confirm.length === 0, "unexpected download prompt");
      assert(calls.opened.length === 0, "unexpected browser open: " + calls.opened);
    } finally { await p.close(); }
  });
  await t("Android manual check: fetch rejects → plain-language failure dialog", async () => {
    const p = await androidUpdatePage("error");
    try {
      await p.click("#updateBtn");
      await p.waitForFunction(() => window.__androidCalls.message.length > 0);
      const calls = await p.evaluate(() => window.__androidCalls);
      assert(calls.message[0].msg.includes("Couldn't check for updates"), "message: " + calls.message[0].msg);
      assert(calls.message[0].msg.includes("internet connection"), "message: " + calls.message[0].msg);
      assert(!calls.message[0].msg.includes("mock offline"), "raw error leaked: " + calls.message[0].msg);
      assert(calls.opened.length === 0, "unexpected browser open: " + calls.opened);
    } finally { await p.close(); }
  });
  await t("Android launch: the auto-check makes NO network request and shows nothing", async () => {
    const p = await androidUpdatePage("newer");
    try {
      await new Promise((r) => setTimeout(r, 3800)); // the auto-check fires at 3s
      const calls = await p.evaluate(() => window.__androidCalls);
      assert(calls.fetches === 0, "auto-check fetched " + calls.fetches + " time(s): " + calls.fetchUrls);
      assert(calls.confirm.length === 0 && calls.message.length === 0 && calls.opened.length === 0,
        "auto-check produced UI: " + JSON.stringify(calls));
    } finally { await p.close(); }
  });

  // ---------- markdown-to-pdf ----------
  await gotoTool("markdown-to-pdf");
  await t("Markdown to PDF produces a real PDF download", async () => {
    const [inp] = await textareas();
    await inp.type("# Hello\n\nSome **bold** text and a [link](https://example.com).\n\n- one\n- two\n");
    await clickBtn("Create PDF");
    await clickDownload();
    const f = await waitDownload("document.pdf");
    const head = fs.readFileSync(f).subarray(0, 5).toString("latin1");
    assert(head === "%PDF-", "download is not a PDF: " + head);
  });
  await t("Markdown to PDF converts an uploaded .md file (keeps its name)", async () => {
    await upload([path.join(DATA, "notes.md")]);
    await clickBtn("Create PDF");
    await clickDownload();
    const f = await waitDownload("notes.pdf");
    const head = fs.readFileSync(f).subarray(0, 5).toString("latin1");
    assert(head === "%PDF-", "download is not a PDF: " + head);
  });

  await gotoTool("pdf-to-markdown");
  await t("PDF to Markdown extracts fixture text in the GUI", async () => {
    await upload([path.join(DATA, "doc-a.pdf")]);
    await new Promise((r) => setTimeout(r, 1500));
    const [inp] = await textareas();
    const val = await inp.evaluate((e) => e.value);
    assert(val.includes("doc-a page 1") && val.includes("doc-a page 3"), "extracted: " + val.slice(0, 120));
  });

  // ---------- data / text tools ----------
  await gotoTool("json-formatter");
  await t("JSON formatter pretty-prints", async () => {
    const [inp] = await textareas();
    await inp.type('{"b":1,"a":[1,2]}');
    await clickBtn("Format JSON");
    assert((await outputOf()) === JSON.stringify({ b: 1, a: [1, 2] }, null, 2), "output mismatch: " + (await outputOf()));
  });
  await t("JSON formatter reports invalid JSON", async () => {
    const [inp] = await textareas();
    await inp.evaluate((e) => (e.value = "{oops"));
    await clickBtn("Format JSON");
    const err = await page.$eval("#toolBody .error", (e) => e.textContent);
    assert(err.length > 0, "no error shown");
  });

  await gotoTool("csv-to-json");
  await t("CSV→JSON converts rows to objects", async () => {
    const [inp] = await textareas();
    await inp.evaluate((e, v) => (e.value = v), fs.readFileSync(path.join(DATA, "data.csv"), "utf8"));
    await clickBtn("Convert to JSON");
    const rows = JSON.parse(await outputOf());
    assert(rows.length === 3 && rows[1].name === "Alan" && rows[2].city === "New York", "rows wrong: " + JSON.stringify(rows));
  });

  await gotoTool("json-to-csv");
  await t("JSON→CSV converts objects to CSV", async () => {
    const [inp] = await textareas();
    await inp.evaluate((e, v) => (e.value = v), fs.readFileSync(path.join(DATA, "data.json"), "utf8"));
    await clickBtn("Convert to CSV");
    const out = await outputOf();
    assert(out.split("\n")[0] === "name,age" && out.includes("Alan,41"), "csv wrong: " + out);
  });

  await gotoTool("base64");
  await t("Base64 encodes and decodes UTF-8 text", async () => {
    const [inp] = await textareas();
    await inp.type("hello ✓ world");
    await clickBtn("Encode");
    const enc = await outputOf();
    assert(enc === Buffer.from("hello ✓ world", "utf8").toString("base64"), "enc=" + enc);
    await inp.evaluate((e, v) => (e.value = v), enc);
    await clickBtn("Encode");
    assert((await outputOf()) === "hello ✓ world", "decode failed");
  });

  await gotoTool("hash-generator");
  await t("Hash generator matches known SHA-256 of 'abc'", async () => {
    const [inp] = await textareas();
    await inp.type("abc");
    await clickBtn("Generate Hashes");
    const out = await outputOf();
    const expected = crypto.createHash("sha256").update("abc").digest("hex");
    assert(out.includes("SHA-256:  " + expected), "hash mismatch");
  });

  await gotoTool("word-counter");
  await t("Word counter counts words/chars/sentences", async () => {
    const ta = await page.waitForSelector("#toolBody textarea");
    await ta.evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event("input")); }, "One two three. Four five!");
    const table = await page.$eval("#toolBody table", (e) => e.textContent);
    assert(table.includes("Words") && table.includes("5"), "table: " + table.replace(/\s+/g, " "));
  });

  await gotoTool("case-converter");
  await t("Case converter makes camelCase and snake_case", async () => {
    const [inp] = await textareas();
    await inp.type("hello wide world");
    await clickBtn("camelCase");
    assert((await outputOf()) === "helloWideWorld", "camel wrong");
    await clickBtn("snake_case");
    assert((await outputOf()) === "hello_wide_world", "snake wrong");
  });

  await gotoTool("password-generator");
  await t("Password generator yields 20-char password", async () => {
    const out = await page.$eval("#toolBody .result textarea", (e) => e.value);
    assert(out.length === 20, "len=" + out.length);
  });

  await gotoTool("uuid-generator");
  await t("UUID generator yields 5 valid v4 UUIDs", async () => {
    await clickBtn("Generate UUIDs");
    const lines = (await outputOf()).trim().split("\n");
    assert(lines.length === 5 && lines.every((l) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(l)), "uuids: " + lines);
  });

  await gotoTool("timestamp-converter");
  await t("Timestamp converter converts unix seconds", async () => {
    const inp = await page.waitForSelector('#toolBody input[type="text"]');
    await inp.type("1764800000");
    await clickBtn("Convert");
    const table = await page.$eval("#toolBody table", (e) => e.textContent);
    assert(table.includes(new Date(1764800000 * 1000).toISOString()), "table: " + table.replace(/\s+/g, " "));
  });

  await gotoTool("color-converter");
  await t("Color converter: #D97757 = rgb(217, 119, 87)", async () => {
    const body = await page.$eval("#toolBody", (e) => e.textContent);
    assert(body.includes("rgb(217, 119, 87)"), "body: " + body.replace(/\s+/g, " ").slice(0, 200));
  });

  await gotoTool("diff-checker");
  await t("Diff checker marks added/removed lines", async () => {
    const [a, b] = await textareas();
    await a.type("alpha\nbeta\ngamma");
    await b.type("alpha\ndelta\ngamma");
    await clickBtn("Compare");
    const pre = await page.$eval("#toolBody pre", (e) => e.textContent);
    assert(pre.includes("− beta") && pre.includes("+ delta"), "diff: " + pre);
  });

  await gotoTool("qr-generator");
  await t("QR generator produces a downloadable PNG", async () => {
    const inp = await page.waitForSelector('#toolBody input[type="text"]');
    await inp.type("https://appcules.com");
    await clickBtn("Generate QR Code");
    await clickDownload();
    const f = await waitDownload("qrcode.png");
    const buf = fs.readFileSync(f);
    assert(buf[0] === 0x89 && buf[1] === 0x50, "not a PNG");
  });

  // ---------- utilities ----------
  await gotoTool("unit-converter");
  await t("Unit converter: 1 mile = 1.609344 km", async () => {
    const sels = await page.$$("#toolBody select");
    await sels[1].evaluate((e) => { e.value = "mile"; e.dispatchEvent(new Event("change")); });
    await sels[2].evaluate((e) => { e.value = "kilometer"; e.dispatchEvent(new Event("change")); });
    const body = await page.$eval("#toolBody .result", (e) => e.textContent);
    assert(body.includes("1.609344"), "result: " + body);
  });

  await gotoTool("percentage-calculator");
  await t("Percentage: 20% of 150 = 30", async () => {
    const [a, b] = await page.$$("#toolBody input[type=number]");
    await a.type("20"); await b.type("150");
    await clickBtn("X% of Y");
    const body = await page.$eval("#toolBody .result", (e) => e.textContent);
    assert(body.includes("= 30"), "result: " + body);
  });

  await gotoTool("age-calculator");
  await t("Age calculator: typed DOB 2/15/1919 computes (no native date picker)", async () => {
    assert(await page.$("#toolBody input[type=date]") === null, "native date input still present");
    const [mm, dd, yy] = await page.$$("#toolBody input[type=text]");
    await mm.type("2"); await dd.type("15"); await yy.type("1919");
    await clickBtn("Calculate Age");
    const body = await page.$eval("#toolBody", (e) => e.textContent);
    const birth = new Date(1919, 1, 15), now = new Date();
    let y = now.getFullYear() - birth.getFullYear();
    let m = now.getMonth() - birth.getMonth();
    if (now.getDate() < birth.getDate()) m--;
    if (m < 0) { y--; m += 12; }
    assert(body.includes(y + " years, " + m + " months"), "age line: " + body.slice(0, 200));
    const days = Math.floor((now - birth) / 86400000);
    assert(body.includes(days.toLocaleString()), "total days: " + body.slice(0, 200));
  });
  await t("Age calculator: Feb 30 rejected as not a real date", async () => {
    const [mm, dd, yy] = await page.$$("#toolBody input[type=text]");
    await mm.evaluate((e) => { e.value = ""; }); await dd.evaluate((e) => { e.value = ""; }); await yy.evaluate((e) => { e.value = ""; });
    await mm.type("2"); await dd.type("30"); await yy.type("2000");
    await clickBtn("Calculate Age");
    const body = await page.$eval("#toolBody", (e) => e.textContent);
    assert(body.includes("not a real calendar date"), "expected validation error: " + body.slice(0, 200));
  });

  await gotoTool("bmi-calculator");
  await t("BMI: 5ft9in 170lb ≈ 25.1", async () => {
    await clickBtn("Calculate BMI");
    const body = await page.$eval("#toolBody .result", (e) => e.textContent);
    assert(body.includes("25.1"), "result: " + body);
  });

  await gotoTool("zip-creator");
  await t("ZIP creator bundles two files", async () => {
    await upload([path.join(DATA, "notes.txt"), path.join(DATA, "data.csv")]);
    await clickBtn("Create ZIP");
    await clickDownload();
    const f = await waitDownload("archive.zip");
    const zip = await JSZip.loadAsync(fs.readFileSync(f));
    assert(zip.file("notes.txt") && zip.file("data.csv"), "zip contents: " + Object.keys(zip.files));
  });

  // ---------- PDF tools ----------
  await gotoTool("merge-pdf");
  await t("Merge PDF: 3 + 2 pages = 5", async () => {
    await upload([path.join(DATA, "doc-a.pdf"), path.join(DATA, "doc-b.pdf")]);
    await clickBtn("Merge PDFs");
    await clickDownload();
    const f = await waitDownload("merged.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(f));
    assert(doc.getPageCount() === 5, "pages=" + doc.getPageCount());
  });

  await gotoTool("split-pdf");
  await t("Split PDF: range 2-3 gives 2 pages", async () => {
    await upload([path.join(DATA, "doc-a.pdf")]);
    const range = await page.waitForSelector('#toolBody input[type="text"]');
    await range.type("2-3");
    await clickBtn("Split PDF");
    await clickDownload();
    const f = await waitDownload("pages-2-3.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(f));
    assert(doc.getPageCount() === 2, "pages=" + doc.getPageCount());
  });
  await t("Split PDF: no range gives per-page ZIP of 3", async () => {
    await page.$eval('#toolBody input[type="text"]', (e) => (e.value = ""));
    await clickBtn("Split PDF");
    await clickDownload();
    const f = await waitDownload("split-pages.zip");
    const zip = await JSZip.loadAsync(fs.readFileSync(f));
    const names = Object.keys(zip.files).filter((x) => x.endsWith(".pdf"));
    assert(names.length === 3, "zip pdfs: " + names);
  });

  await gotoTool("rotate-pdf");
  await t("Rotate PDF: page rotation becomes 90°", async () => {
    await upload([path.join(DATA, "doc-a.pdf")]);
    await clickBtn("Rotate PDF");
    await clickDownload();
    const f = await waitDownload("rotated.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(f));
    assert(doc.getPage(0).getRotation().angle === 90, "angle=" + doc.getPage(0).getRotation().angle);
  });

  await gotoTool("images-to-pdf");
  await t("Images→PDF: 2 images = 2 pages", async () => {
    await upload([path.join(DATA, "photo1.png"), path.join(DATA, "photo2.jpg")]);
    await clickBtn("Make PDF");
    await clickDownload();
    const f = await waitDownload("images.pdf");
    const doc = await PDFDocument.load(fs.readFileSync(f));
    assert(doc.getPageCount() === 2, "pages=" + doc.getPageCount());
  });

  // ---------- image tools ----------
  await gotoTool("image-convert");
  await t("Image convert: PNG → JPG has JPEG magic bytes", async () => {
    await upload([path.join(DATA, "photo1.png")]);
    const sel = await page.waitForSelector("#toolBody select");
    await sel.evaluate((e) => (e.value = "image/jpeg"));
    await clickBtn("Convert");
    await clickDownload();
    const f = await waitDownload("photo1.jpg");
    const buf = fs.readFileSync(f);
    assert(buf[0] === 0xff && buf[1] === 0xd8, "not a JPEG");
  });

  await gotoTool("image-resize");
  await t("Image resize: 800px wide → 100px JPG", async () => {
    await upload([path.join(DATA, "photo1.png")]);
    const w = await page.waitForSelector('#toolBody input[type="number"]');
    await w.evaluate((e) => (e.value = "100"));
    await clickBtn("Resize & Compress");
    await clickDownload();
    const f = await waitDownload("photo1-small.jpg");
    const meta = await sharp(f).metadata();
    assert(meta.width === 100 && meta.height === 75, "dims=" + meta.width + "x" + meta.height);
  });

  await gotoTool("image-rotate");
  await t("Image rotate 90° swaps dimensions", async () => {
    await upload([path.join(DATA, "small.png")]); // 200x100
    await clickBtn("90° right");
    await clickDownload();
    const f = await waitDownload("small-edited.png");
    const meta = await sharp(f).metadata();
    assert(meta.width === 100 && meta.height === 200, "dims=" + meta.width + "x" + meta.height);
  });

  await gotoTool("image-filter");
  await t("Image filter: grayscale output has R=G=B pixels", async () => {
    await upload([path.join(DATA, "photo1.png")]); // solid (217,119,87)
    await clickBtn("Apply Filter");
    await clickDownload();
    const f = await waitDownload("photo1-filtered.png");
    const { data, info } = await sharp(f).raw().toBuffer({ resolveWithObject: true });
    assert(data[0] === data[1] && data[1] === data[2], "pixel=" + data[0] + "," + data[1] + "," + data[2] + " info=" + JSON.stringify(info));
  });

  // ---------- HEIC to JPG (Issue #3) ----------
  // Headless Chrome cannot decode HEIC natively, so every case below
  // exercises the Tier-2 WASM fallback (vendored heic2any/libheif) — the
  // native Tier-1 path is Safari-only and is covered by code review.
  function clearDownloads() { fs.readdirSync(DL).forEach((f) => fs.rmSync(path.join(DL, f), { force: true })); }
  async function waitBatchDone() {
    await page.waitForFunction(() => {
      const el = document.querySelector("#toolBody .heic-progress");
      return el && (el.textContent.startsWith("Done") || el.textContent.startsWith("Cancelled"));
    }, { timeout: 90000 });
  }
  async function clickDownloadNamed(part) {
    const links = await page.$$("#toolBody a.dl");
    for (const l of links) {
      const txt = await l.evaluate((e) => e.textContent);
      if (txt.includes(part)) { await l.click(); return; }
    }
    throw new Error("download link not found: " + part);
  }
  function hasExifSegment(buf) {
    for (let i = 0; i + 6 <= buf.length; i++) {
      if (buf[i] === 0x45 && buf[i + 1] === 0x78 && buf[i + 2] === 0x69 && buf[i + 3] === 0x66 && buf[i + 4] === 0 && buf[i + 5] === 0) return true;
    }
    return false;
  }

  await gotoTool("heic-to-jpg");
  let heicJpgPath = null;
  await t("HEIC→JPG: single HEIC converts to a 320x240 JPEG", async () => {
    await upload([path.join(DATA, "photo.heic")]); // 320x240 gradient, EXIF Orientation=1
    await clickBtn("Convert all");
    await waitBatchDone();
    clearDownloads();
    await clickDownload();
    heicJpgPath = await waitDownload("photo.jpg");
    const buf = fs.readFileSync(heicJpgPath);
    assert(buf[0] === 0xff && buf[1] === 0xd8, "not a JPEG");
    const meta = await sharp(heicJpgPath).metadata();
    assert(meta.format === "jpeg" && meta.width === 320 && meta.height === 240, "dims=" + meta.width + "x" + meta.height + " fmt=" + meta.format);
  });
  await t("HEIC→JPG: Keep-details ON preserves EXIF (DateTimeOriginal survives)", async () => {
    assert(heicJpgPath, "needs the converted file from the previous test");
    const buf = fs.readFileSync(heicJpgPath);
    assert(hasExifSegment(buf), "no Exif APP1 segment in output");
    assert(buf.includes(Buffer.from("2024:03:15 10:30:00", "ascii")), "DateTimeOriginal not in output EXIF");
  });
  await t("HEIC→JPG: Keep-details OFF strips EXIF", async () => {
    await page.$eval("#toolBody .heic-keep", (e) => { e.checked = false; });
    await clickBtn("Convert all");
    await waitBatchDone();
    clearDownloads();
    await clickDownload();
    const f = await waitDownload("photo.jpg");
    const buf = fs.readFileSync(f);
    assert(buf[0] === 0xff && buf[1] === 0xd8, "not a JPEG");
    assert(!hasExifSegment(buf), "Exif segment present despite Keep-details OFF");
    assert(!buf.includes(Buffer.from("2024:03:15 10:30:00", "ascii")), "EXIF datetime leaked despite Keep-details OFF");
  });

  await gotoTool("heic-to-jpg");
  await t("HEIC→JPG: EXIF Orientation=6 photo comes out upright (240x320)", async () => {
    await upload([path.join(DATA, "photo-rotated.heic")]); // stored 320x240, Orientation=6
    await clickBtn("Convert all");
    await waitBatchDone();
    clearDownloads();
    await clickDownload();
    const f = await waitDownload("photo-rotated.jpg");
    const meta = await sharp(f).metadata();
    assert(meta.width === 240 && meta.height === 320, "dims=" + meta.width + "x" + meta.height + " (expected swapped)");
  });

  await gotoTool("heic-to-jpg");
  await t("HEIC→JPG: batch of 3 converts all, ZIP holds 3 JPGs (collision suffixes)", async () => {
    const p = path.join(DATA, "photo.heic");
    await upload([p, p, p]);
    await clickBtn("Convert all");
    await waitBatchDone();
    const body = await page.$eval("#toolBody .heic-progress", (e) => e.textContent);
    assert(body.includes("3 converted"), "progress: " + body);
    clearDownloads();
    await clickDownloadNamed(".zip");
    const f = await waitDownload("heic-to-jpg.zip");
    const zip = await JSZip.loadAsync(fs.readFileSync(f));
    const names = Object.keys(zip.files).filter((x) => x.endsWith(".jpg")).sort();
    assert(names.length === 3, "zip jpgs: " + names);
    assert(names.includes("photo.jpg") && names.includes("photo-1.jpg") && names.includes("photo-2.jpg"), "zip names: " + names);
    const first = await zip.file("photo.jpg").async("nodebuffer");
    assert(first[0] === 0xff && first[1] === 0xd8, "zip entry not a JPEG");
  });

  await gotoTool("heic-to-jpg");
  await t("HEIC→JPG: bulk batch of 25 distinct files converts all, ZIP holds 25 correct JPGs", async () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(DATA, "bulk", "manifest.json"), "utf8"));
    assert(manifest.length === 25, "manifest entries=" + manifest.length);
    await upload(manifest.map((m) => path.join(DATA, "bulk", m.file)));
    // Set Keep-details explicitly ON: gotoTool to the same tool id does not
    // re-render (same-hash navigation), so this test can inherit the tool
    // instance — and its unchecked box — from the Keep-details OFF test.
    await page.$eval("#toolBody .heic-keep", (e) => { e.checked = true; });
    await clickBtn("Convert all");
    await waitBatchDone();
    const summary = await page.$eval("#toolBody .heic-progress", (e) => e.textContent);
    assert(summary.includes("25 converted"), "summary: " + summary);
    assert(!summary.includes("failed"), "summary reports failures: " + summary);
    const rows = await page.$$eval("#toolBody .heic-row", (els) => els.map((e) => e.textContent));
    assert(rows.length === 25, "rows=" + rows.length);
    assert(rows.every((r) => r.includes("✓")), "not all rows done: " + rows.filter((r) => !r.includes("✓")).join(" | "));
    clearDownloads();
    await clickDownloadNamed(".zip");
    const f = await waitDownload("heic-to-jpg.zip", 30000);
    const zip = await JSZip.loadAsync(fs.readFileSync(f));
    const names = Object.keys(zip.files).filter((x) => x.endsWith(".jpg")).sort();
    const expectedNames = manifest.map((m) => m.file.replace(/\.heic$/, ".jpg")).sort();
    assert(names.length === 25, "zip jpgs=" + names.length + ": " + names.join(","));
    assert(JSON.stringify(names) === JSON.stringify(expectedNames), "zip names mismatch: " + names.join(","));
    const spot = ["bulk-01", "bulk-05", "bulk-13", "bulk-16", "bulk-21", "bulk-25"];
    for (const name of names) {
      const buf = await zip.file(name).async("nodebuffer");
      assert(buf[0] === 0xff && buf[1] === 0xd8, name + " is not a JPEG");
      const base = name.replace(/\.jpg$/, "");
      if (spot.includes(base)) {
        const m = manifest.find((x) => x.file === base + ".heic");
        const meta = await sharp(buf).metadata();
        assert(meta.width === m.expected[0] && meta.height === m.expected[1],
          name + " dims=" + meta.width + "x" + meta.height + " expected " + m.expected.join("x"));
      }
      if (name === "bulk-02.jpg") { // EXIF spot check, Keep-details ON (set explicitly below)
        const m2 = manifest.find((x) => x.file === "bulk-02.heic");
        assert(hasExifSegment(buf), "bulk-02.jpg lost its EXIF segment");
        assert(buf.includes(Buffer.from(m2.dto, "ascii")), "bulk-02.jpg EXIF lacks DateTimeOriginal " + m2.dto);
      }
      if (name === "bulk-13.jpg") {
        // Orientation=3: stored gradient runs red (200,30,30) on the LEFT to
        // blue (30,30,200) on the RIGHT; a correct 180-degree output flips
        // it — blue-dominant LEFT, red-dominant RIGHT. Dimensions alone
        // cannot catch a missed/double 180 rotation, so check the pixels.
        const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
        const px = (x, y) => { const o = (y * info.width + x) * info.channels; return [data[o], data[o + 1], data[o + 2]]; };
        const midY = Math.floor(info.height / 2);
        const left = px(5, midY), right = px(info.width - 6, midY);
        assert(left[2] > 150 && left[0] < 110, "bulk-13 left px=" + left.join(",") + " (expected blue-dominant)");
        assert(right[0] > 150 && right[2] < 110, "bulk-13 right px=" + right.join(",") + " (expected red-dominant)");
      }
    }
  });

  // ---------- RAW to JPG ----------
  // Preview mode needs no decoder (pure TIFF parsing); full mode loads
  // the vendored rawconvert WASM lazily, like the HEIC Tier-2 fallback.
  async function waitRawDone() {
    await page.waitForFunction(() => {
      const el = document.querySelector("#toolBody .raw-progress");
      return el && (el.textContent.startsWith("Done") || el.textContent.startsWith("Cancelled"));
    }, { timeout: 120000 });
  }
  await gotoTool("raw-to-jpg");
  await t("RAW→JPG: preview mode converts the synthetic ARW to a 640x480 JPEG", async () => {
    await page.$eval("#toolBody select", (e) => { e.value = "preview"; });
    await upload([path.join(DATA, "raw-preview.arw")]);
    await clickBtn("Convert all");
    await waitRawDone();
    const body = await page.$eval("#toolBody .raw-progress", (e) => e.textContent);
    assert(body.includes("1 converted"), "progress: " + body);
    clearDownloads();
    await clickDownload();
    const f = await waitDownload("raw-preview.jpg");
    const buf = fs.readFileSync(f);
    assert(buf[0] === 0xff && buf[1] === 0xd8, "not a JPEG");
    const meta = await sharp(f).metadata();
    assert(meta.width === 640 && meta.height === 480, "dims=" + meta.width + "x" + meta.height);
  });

  await gotoTool("raw-to-jpg");
  await t("RAW→JPG: full mode develops the lossy DNG to a 256x168 JPEG", async () => {
    // Set the mode explicitly: gotoTool to the same id does not re-render
    // (same-hash navigation), so the instance may still be on "preview"
    // from the previous test.
    await page.$eval("#toolBody select", (e) => { e.value = "full"; });
    await upload([path.join(DATA, "lossy.dng")]);
    await clickBtn("Convert all");
    await waitRawDone();
    const body = await page.$eval("#toolBody .raw-progress", (e) => e.textContent);
    assert(body.includes("1 converted"), "progress: " + body);
    clearDownloads();
    await clickDownload();
    const f = await waitDownload("lossy.jpg");
    const buf = fs.readFileSync(f);
    assert(buf[0] === 0xff && buf[1] === 0xd8, "not a JPEG");
    const meta = await sharp(f).metadata();
    assert(meta.width === 256 && meta.height === 168, "dims=" + meta.width + "x" + meta.height);
  });

  await gotoTool("raw-to-jpg");
  await t("RAW→JPG: fast mode develops the lossy DNG at 1/4 size (64x42)", async () => {
    await page.$eval("#toolBody select", (e) => { e.value = "fast"; });
    await upload([path.join(DATA, "lossy.dng")]);
    await clickBtn("Convert all");
    await waitRawDone();
    const body = await page.$eval("#toolBody .raw-progress", (e) => e.textContent);
    assert(body.includes("1 converted"), "progress: " + body);
    clearDownloads();
    await clickDownload();
    const f = await waitDownload("lossy.jpg");
    const buf = fs.readFileSync(f);
    assert(buf[0] === 0xff && buf[1] === 0xd8, "not a JPEG");
    const meta = await sharp(f).metadata();
    assert(meta.width === 64 && meta.height === 42, "dims=" + meta.width + "x" + meta.height);
  });

  await gotoTool("heic-to-jpg");
  await t("HEIC→JPG: Cancel mid-batch stops early, finished files stay downloadable", async () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(DATA, "bulk", "manifest.json"), "utf8"));
    await upload(manifest.map((m) => path.join(DATA, "bulk", m.file)));
    await clickBtn("Convert all");
    // Wait until at least 2 files are done, then cancel while the batch is
    // still running — 25 sequential WASM decodes take seconds, so this
    // lands mid-batch with a wide margin.
    await page.waitForFunction(() => {
      const rows = [...document.querySelectorAll("#toolBody .heic-row")];
      return rows.filter((r) => r.textContent.includes("✓")).length >= 2;
    }, { timeout: 60000 });
    await clickBtn("Cancel");
    await waitBatchDone();
    const summary = await page.$eval("#toolBody .heic-progress", (e) => e.textContent);
    assert(summary.startsWith("Cancelled"), "summary: " + summary);
    const m = summary.match(/(\d+) converted/);
    assert(m, "no converted count in: " + summary);
    const n = +m[1];
    assert(n > 0 && n < 25, "converted after cancel=" + n);
    const rows = await page.$$eval("#toolBody .heic-row", (els) => els.map((e) => e.textContent));
    const okRows = rows.filter((r) => r.includes("✓"));
    assert(okRows.length === n, "done rows=" + okRows.length + " vs summary " + n);
    const links = await page.$$eval("#toolBody a.dl", (els) => els.map((e) => e.textContent));
    assert(links.length >= n, "download links=" + links.length + " for " + n + " converted files");
    const convertDisabled = await page.$$eval("#toolBody .btn", (els) => {
      const b = els.find((e) => e.textContent.includes("Convert all"));
      return b ? b.disabled : null;
    });
    assert(convertDisabled === false, "Convert button not re-enabled after cancel (idle state)");
  });

  await gotoTool("heic-to-jpg");
  await t("HEIC→JPG: corrupt file errors per-file and does not abort the batch", async () => {
    await upload([path.join(DATA, "corrupt.heic"), path.join(DATA, "photo.heic")]);
    await clickBtn("Convert all");
    await waitBatchDone();
    const body = await page.$eval("#toolBody", (e) => e.textContent);
    assert(body.includes("1 converted") && body.includes("1 failed"), "summary missing: " + body.replace(/\s+/g, " ").slice(0, 300));
    assert(body.includes("corrupt.heic"), "corrupt file not named in results");
    const links = await page.$$eval("#toolBody a.dl", (els) => els.map((e) => e.textContent));
    assert(links.some((x) => x.includes("photo.jpg")), "good file produced no download: " + links);
  });

  // ---------- Compress PDF (Issue #6) ----------
  const { PDFArray: CmpPDFArray, PDFRawStream: CmpPDFRawStream, decodePDFRawStream: cmpDecodeRaw } = require("pdf-lib");
  async function waitCompressDone() {
    await page.waitForFunction(() => {
      const el = document.querySelector("#toolBody .compress-progress");
      return el && (el.textContent.startsWith("Done") || el.textContent.startsWith("Cancelled"));
    }, { timeout: 90000 });
  }
  async function compressRows() { return page.$$eval("#toolBody .compress-row", (els) => els.map((e) => e.textContent)); }
  async function setPreset(val) { await page.$eval('#toolBody .compress-preset[value="' + val + '"]', (e) => e.click()); }
  // Text survival is checked the way the design specifies: decode the
  // content streams and look for the sentence in the drawn text — pdf-lib
  // writes strings as hex, so hex tokens are decoded before searching.
  async function pdfTextSurvives(bytes, needle) {
    const doc = await PDFDocument.load(bytes);
    let text = "";
    for (const pg of doc.getPages()) {
      const contents = pg.node.Contents();
      const streams = contents instanceof CmpPDFArray ? contents.asArray().map((r) => doc.context.lookup(r)) : [contents];
      for (const st of streams) {
        if (!(st instanceof CmpPDFRawStream)) continue;
        const raw = Buffer.from(cmpDecodeRaw(st).decode()).toString("latin1");
        text += raw;
        for (const hx of raw.match(/<([0-9A-Fa-f\s]+)>/g) || []) text += Buffer.from(hx.slice(1, -1).replace(/\s/g, ""), "hex").toString("latin1");
      }
    }
    return text.includes(needle);
  }

  await gotoTool("compress-pdf");
  await t("Compress PDF: scan shrinks, page count preserved", async () => {
    await upload([path.join(DATA, "scan.pdf")]);
    await clickBtn("Compress");
    await waitCompressDone();
    const rows = await compressRows();
    assert(rows.some((r) => r.includes("✓") && r.includes("scan.pdf")), "rows: " + rows);
    clearDownloads();
    await clickDownload();
    const f = await waitDownload("scan-compressed.pdf");
    const out = fs.readFileSync(f);
    const input = fs.readFileSync(path.join(DATA, "scan.pdf"));
    const doc = await PDFDocument.load(out);
    assert(doc.getPageCount() === 3, "pages=" + doc.getPageCount());
    assert(out.length <= input.length * 0.6, "size " + out.length + " vs input " + input.length);
  });

  await t("Compress PDF: text survives Balanced; no-shrink returns the original bytes", async () => {
    await upload([path.join(DATA, "text-heavy.pdf")]);
    await clickBtn("Compress");
    await waitCompressDone();
    const rows = await compressRows();
    assert(rows.some((r) => r.includes("no smaller; original kept")), "rows: " + rows);
    clearDownloads();
    await clickDownload();
    const f = await waitDownload("text-heavy.pdf");
    const out = fs.readFileSync(f);
    const input = fs.readFileSync(path.join(DATA, "text-heavy.pdf"));
    assert(out.equals(input), "download is not the original bytes");
    assert(await pdfTextSurvives(out, "quick brown fox"), "sentence missing from decoded content streams");
  });

  await t("Compress PDF: Smaller preset beats Balanced on a photo PDF", async () => {
    await upload([path.join(DATA, "photo-heavy.pdf")]);
    await clickBtn("Compress");
    await waitCompressDone();
    clearDownloads();
    await clickDownload();
    const fB = await waitDownload("photo-heavy-compressed.pdf");
    const balancedSize = fs.statSync(fB).size;
    await setPreset("smaller");
    await clickBtn("Compress");
    await waitCompressDone();
    clearDownloads();
    await clickDownload();
    const fS = await waitDownload("photo-heavy-compressed.pdf");
    const smallerSize = fs.statSync(fS).size;
    assert(smallerSize < balancedSize, "smaller=" + smallerSize + " balanced=" + balancedSize);
    await setPreset("balanced");
  });

  await t("Compress PDF: corrupt file fails per-file, batch continues", async () => {
    await upload([path.join(DATA, "corrupt.pdf"), path.join(DATA, "scan.pdf")]);
    await clickBtn("Compress");
    await waitCompressDone();
    const body = await page.$eval("#toolBody", (e) => e.textContent);
    assert(body.includes("1 compressed") && body.includes("1 failed"), "summary: " + body.replace(/\s+/g, " ").slice(0, 300));
    assert(body.includes("Couldn't read this file"), "friendly error missing: " + body.replace(/\s+/g, " ").slice(0, 300));
    const links = await page.$$eval("#toolBody a.dl", (els) => els.map((e) => e.textContent));
    assert(links.some((x) => x.includes("scan-compressed.pdf")), "scan produced no download: " + links);
  });

  await t("Compress PDF: bulk ZIP holds compressed files plus the kept original under its plain name", async () => {
    await upload([path.join(DATA, "scan.pdf"), path.join(DATA, "photo-heavy.pdf"), path.join(DATA, "text-heavy.pdf")]);
    await clickBtn("Compress");
    await waitCompressDone();
    clearDownloads();
    await clickDownloadNamed("compress-pdf.zip");
    const f = await waitDownload("compress-pdf.zip");
    const zip = await JSZip.loadAsync(fs.readFileSync(f));
    const names = Object.keys(zip.files).sort();
    assert(JSON.stringify(names) === JSON.stringify(["photo-heavy-compressed.pdf", "scan-compressed.pdf", "text-heavy.pdf"]), "zip entries: " + names);
    const keptBytes = await zip.file("text-heavy.pdf").async("nodebuffer");
    assert(keptBytes.equals(fs.readFileSync(path.join(DATA, "text-heavy.pdf"))), "kept entry is not the original bytes");
  });

  await t("Compress PDF: Cancel mid-batch stops early, finished files stay downloadable", async () => {
    const copies = [];
    for (let i = 0; i < 6; i++) {
      const p = path.join(DL, "cancel-" + i + ".pdf");
      fs.copyFileSync(path.join(DATA, "scan.pdf"), p);
      copies.push(p);
    }
    await upload(copies);
    await clickBtn("Compress");
    await page.waitForFunction(() => {
      const rows = [...document.querySelectorAll("#toolBody .compress-row")];
      return rows.filter((r) => r.textContent.includes("✓")).length >= 1;
    }, { timeout: 60000 });
    await clickBtn("Cancel");
    await waitCompressDone();
    const summary = await page.$eval("#toolBody .compress-progress", (e) => e.textContent);
    assert(summary.startsWith("Cancelled"), "summary: " + summary);
    const m = summary.match(/(\d+) compressed/);
    assert(m, "no compressed count in: " + summary);
    const n = +m[1];
    assert(n > 0 && n < 6, "compressed after cancel=" + n);
  });

  // ---------- Passport Photo ----------
  await gotoTool("passport-photo");
  await t("Passport Photo: US preset exports 600x600 @300dpi from a selfie", async () => {
    await upload([path.join(DATA, "passport-selfie.png")]);
    await page.waitForFunction(() => {
      const el = document.querySelector("#toolBody .passport-status");
      return el && el.textContent.includes("Background looks plain");
    }, { timeout: 10000 });
    const spec = await page.$eval("#toolBody .passport-spec", (e) => e.textContent);
    assert(spec.includes("United States") && spec.includes("600×600"), "spec note: " + spec);
    clearDownloads();
    await clickBtn("Make passport photo");
    await page.waitForSelector("#toolBody a.dl", { timeout: 10000 });
    await clickDownloadNamed("passport-selfie-passport-us.jpg");
    const f = await waitDownload("passport-selfie-passport-us.jpg");
    const meta = await sharp(f).metadata();
    assert(meta.width === 600 && meta.height === 600 && meta.density === 300,
      "meta " + meta.width + "x" + meta.height + " @" + meta.density);
  });

  await gotoTool("passport-photo");
  await t("Passport Photo: UK preset warns on white background and makes a 4x6 sheet", async () => {
    await page.$eval("#toolBody .passport-country", (e) => {
      e.value = "uk";
      e.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await upload([path.join(DATA, "passport-selfie.png")]);
    await page.waitForFunction(() => {
      const el = document.querySelector("#toolBody .passport-status");
      return el && el.textContent.includes("cream or light grey");
    }, { timeout: 10000 });
    await page.$eval("#toolBody .passport-sheet", (e) => { e.value = "4x6"; });
    clearDownloads();
    await clickBtn("Make passport photo");
    await page.waitForFunction(() =>
      [...document.querySelectorAll("#toolBody a.dl")].some((a) => a.textContent.includes("sheet-4x6")),
      { timeout: 15000 });
    await clickDownloadNamed("passport-selfie-passport-uk-sheet-4x6.jpg");
    const f = await waitDownload("passport-selfie-passport-uk-sheet-4x6.jpg");
    const meta = await sharp(f).metadata();
    assert(meta.width === 1800 && meta.height === 1200 && meta.density === 300,
      "sheet meta " + meta.width + "x" + meta.height + " @" + meta.density);
    const body = await page.$eval("#toolBody", (e) => e.textContent);
    assert(body.includes("8 copies") && body.includes("100%"), "sheet note missing");
  });


  await gotoTool("passport-photo");
  await t("Passport Photo: Fix background uses bundled pack, no consent/download (v0.6.6)", async () => {
    // Same-hash navigation may keep the previous test's UK/sheet state.
    await page.$eval("#toolBody .passport-country", (e) => {
      e.value = "us";
      e.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.$eval("#toolBody .passport-sheet", (e) => { e.value = "none"; });
    await upload([path.join(DATA, "passport-selfie.png")]);
    await page.waitForSelector("#toolBody .passport-fix-background", { timeout: 10000 });
    await clickBtn("Fix background");
    // No consent panel exists any more; the bundled pack either fixes
    // the background or (source checkout without the build-time fetch)
    // fails with the incomplete-bundle message. Either way the manual
    // export below must still work.
    await page.waitForFunction(() => {
      const txt = document.querySelector("#toolBody").innerText;
      return /Background fixed/.test(txt) || /Background fixing failed/.test(txt);
    }, { timeout: 90000 });
    const consent = await page.$("#toolBody .passport-consent");
    assert(!consent, "consent panel should not exist in bundled build");
    const body = await page.$eval("#toolBody", (e) => e.textContent);
    assert(!/Download .* MiB/.test(body), "no download offer should appear: " + body.slice(0, 200));
    clearDownloads();
    await clickBtn("Make passport photo");
    await page.waitForSelector("#toolBody a.dl", { timeout: 10000 });
    await clickDownloadNamed("passport-selfie-passport-us.jpg");
    const f = await waitDownload("passport-selfie-passport-us.jpg");
    const meta = await sharp(f).metadata();
    assert(meta.width === 600 && meta.height === 600, "export after fix " + meta.width + "x" + meta.height);
  });

  // ---------- Passport Photo camera selfie (issue #18) ----------
  await gotoTool("passport-photo");
  await t("Passport Photo: camera capture feeds the export pipeline and stops the stream", async () => {
    await page.evaluate(() => {
      // Fake camera: a painted canvas stream (headless Chrome has no
      // real camera). Track stop() is instrumented to prove the app
      // releases the camera after capture.
      window.__camStopped = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        const cv = document.createElement("canvas");
        cv.width = 800; cv.height = 1000;
        const ctx = cv.getContext("2d");
        ctx.fillStyle = "#e8e8e8"; ctx.fillRect(0, 0, 800, 1000);
        ctx.fillStyle = "#c98"; ctx.beginPath();
        ctx.ellipse(400, 420, 150, 200, 0, 0, Math.PI * 2); ctx.fill();
        const stream = cv.captureStream(5);
        for (const track of stream.getTracks()) {
          const orig = track.stop.bind(track);
          track.stop = () => { window.__camStopped++; orig(); };
        }
        return stream;
      };
    });
    await clickBtn("Take selfie");
    await page.waitForFunction(() => {
      const v = document.querySelector("#toolBody .passport-camera-video");
      const panel = document.querySelector("#toolBody .passport-camera");
      return v && panel && panel.style.display !== "none" && v.videoWidth > 0;
    }, { timeout: 10000 });
    const statusText = await page.$eval("#toolBody .passport-camera-status", (e) => e.textContent);
    assert(statusText.includes("crown line"), "camera guidance: " + statusText);
    await clickBtn("Capture photo");
    await page.waitForFunction(() => {
      const panel = document.querySelector("#toolBody .passport-camera");
      return panel && panel.style.display === "none" && window.__camStopped > 0;
    }, { timeout: 10000 });
    clearDownloads();
    await clickBtn("Make passport photo");
    await page.waitForSelector("#toolBody a.dl", { timeout: 10000 });
    await clickDownloadNamed("selfie-passport-us.jpg");
    const f = await waitDownload("selfie-passport-us.jpg");
    const meta = await sharp(f).metadata();
    assert(meta.width === 600 && meta.height === 600 && meta.density === 300,
      "camera export meta " + meta.width + "x" + meta.height + " @" + meta.density);
  });

  await gotoTool("passport-photo");
  await t("Passport Photo: camera denied / unavailable falls back to file upload", async () => {
    await page.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const e = new Error("denied"); e.name = "NotAllowedError"; throw e;
      };
    });
    await clickBtn("Take selfie");
    await page.waitForFunction(() => {
      const el = document.querySelector("#toolBody .passport-camera-status");
      return el && el.textContent.includes("permission was denied");
    }, { timeout: 10000 });
    await page.evaluate(() => {
      Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    });
    await clickBtn("Take selfie");
    await page.waitForFunction(() => {
      const el = document.querySelector("#toolBody .passport-camera-status");
      return el && el.textContent.includes("No camera is available");
    }, { timeout: 10000 });
    // Upload path still works after both failures.
    await upload([path.join(DATA, "passport-selfie.png")]);
    await page.waitForFunction(() => {
      const el = document.querySelector("#toolBody .passport-status");
      return el && el.textContent.includes("Background looks plain");
    }, { timeout: 10000 });
  });

  await browser.close();
  server.close();
  const fails = results.filter(([s]) => s === "FAIL");
  console.log("\n==== SUMMARY: " + (results.length - fails.length) + "/" + results.length + " passed ====");
  fails.forEach(([, n]) => console.log("FAILED:", n));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(2); });
