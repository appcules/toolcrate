// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// ToolCrate shell: routing, search, categories, and the helpers object H
// that every tool's render(container, H) receives.
(function () {
  const $ = (id) => document.getElementById(id);
  const cfg = window.APP_CONFIG || { name: "ToolCrate", tagline: "" };
  document.title = cfg.name;
  $("brandName").textContent = cfg.name;
  $("heroTagline").textContent = cfg.tagline;
  $("footerNote").textContent =
    cfg.name + " v" + (cfg.version || "") + " — every tool runs locally in this app. Your files never leave your device.";

  // ---------- helpers for tools ----------
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function download(blob, filename) {
    // Inside the Tauri app, webviews ignore blob-URL anchor downloads, so use
    // the native Save dialog + direct file write instead. In a plain browser
    // tab, a normal download link works fine.
    const T = window.__TAURI__;
    if (T && T.dialog && T.fs) {
      const b = el("button", "btn", "💾 Save " + filename);
      b.addEventListener("click", async () => {
        b.disabled = true;
        try {
          const path = await T.dialog.save({ defaultPath: filename });
          if (path) {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            await T.fs.writeFile(path, bytes);
            b.textContent = "✓ Saved " + filename;
          } else {
            b.disabled = false;
          }
        } catch (e) {
          b.textContent = "⚠ Save failed — click to retry";
          b.disabled = false;
        }
      });
      const wrap = el("span");
      wrap.append(b);
      return wrap;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.className = "dl";
    a.textContent = "⬇ Download " + filename;
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return a;
  }
  function dropzone(opts) {
    const { accept = "", multiple = false, label = "Drop files here or click to choose", onFiles } = opts || {};
    const wrap = el("div");
    const dz = el("div", "dropzone", label);
    const input = document.createElement("input");
    input.type = "file"; input.accept = accept; input.multiple = multiple; input.hidden = true;
    const list = el("div", "filelist");
    dz.addEventListener("click", () => input.click());
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("over"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("over"));
    dz.addEventListener("drop", (e) => { e.preventDefault(); dz.classList.remove("over"); handle(e.dataTransfer.files); });
    input.addEventListener("change", () => handle(input.files));
    function handle(files) {
      const arr = [...files];
      list.textContent = arr.map((f) => "• " + f.name + " (" + Math.max(1, Math.round(f.size / 1024)) + " KB)").join("\n");
      list.style.whiteSpace = "pre-line";
      if (arr.length) onFiles(multiple ? arr : arr[0]);
    }
    wrap.append(dz, input, list);
    return wrap;
  }
  function textIO(opts) {
    const { inputPlaceholder = "Paste or type here…", outputPlaceholder = "Result…", rows = 7 } = opts || {};
    const wrap = el("div");
    const input = document.createElement("textarea");
    input.placeholder = inputPlaceholder; input.rows = rows;
    const output = document.createElement("textarea");
    output.placeholder = outputPlaceholder; output.rows = rows; output.readOnly = true;
    const err = el("div", "error");
    wrap.append(input, output, err);
    return { wrap, input, output, err };
  }
  function button(label, onClick, secondary) {
    const b = el("button", "btn" + (secondary ? " secondary" : ""), label);
    b.addEventListener("click", () => onClick && onClick(b));
    return b;
  }
  function row(...children) { const r = el("div", "row"); children.forEach((c) => r.append(c)); return r; }
  function resultArea() { const d = el("div", "result"); return d; }
  async function readImage(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    return img;
  }
  const H = { el, download, dropzone, textIO, button, row, resultArea, readImage };

  // ---------- shell: sidebar, grid, routing ----------
  let activeCategory = "All";
  const sidebar = $("sidebar");
  function renderSidebar() {
    sidebar.innerHTML = "";
    const cats = ["All", ...ToolRegistry.categories()];
    for (const c of cats) {
      const n = c === "All" ? ToolRegistry.tools.length : ToolRegistry.tools.filter((t) => t.category === c).length;
      const b = el("button", c === activeCategory ? "active" : "", "");
      b.innerHTML = "";
      b.append(document.createTextNode(c));
      const s = el("span", "count", String(n)); b.append(s);
      b.addEventListener("click", () => { activeCategory = c; renderSidebar(); renderGrid(); });
      sidebar.append(b);
    }
  }
  function renderGrid() {
    const q = $("search").value.trim().toLowerCase();
    const grid = $("toolGrid");
    grid.innerHTML = "";
    const matches = ToolRegistry.tools.filter((t) => {
      if (activeCategory !== "All" && t.category !== activeCategory) return false;
      if (!q) return true;
      return (t.name + " " + t.description + " " + (t.keywords || "") + " " + t.category).toLowerCase().includes(q);
    });
    $("emptyMsg").hidden = matches.length > 0;
    for (const t of matches) {
      const card = el("div", "card");
      card.append(el("div", "icon", t.icon || "🛠"), el("h3", null, t.name), el("p", null, t.description));
      const cat = el("span", "cat", t.category); card.append(cat);
      card.addEventListener("click", () => { location.hash = "#/tool/" + t.id; });
      grid.append(card);
    }
  }
  function showHome() {
    $("toolView").hidden = true; $("homeView").hidden = false; renderGrid();
  }
  function showTool(id) {
    const t = ToolRegistry.get(id);
    if (!t) return showHome();
    $("homeView").hidden = true; $("toolView").hidden = false;
    $("toolTitle").textContent = (t.icon ? t.icon + " " : "") + t.name;
    $("toolDesc").textContent = t.description;
    const body = $("toolBody");
    body.innerHTML = "";
    try { t.render(body, H); } catch (e) { body.append(el("div", "error", "This tool failed to start: " + e.message)); }
  }

  // ---------- in-app feedback -------------------------------------------
  // Bug reports / feature requests without any user account: POST to
  // the Appcules feedback endpoint, which files a private GitLab
  // issue server-side. User-initiated only; the exact payload is
  // previewable; no file content; offline reports queue locally and
  // flush on next launch. (Android: same rule as updates — no network
  // on launch, so the queue flushes only after a user-initiated send
  // succeeds, never automatically at startup.)
  const FEEDBACK_QUEUE_KEY = "toolcrate-feedback-queue";
  const FEEDBACK_INSTALL_KEY = "toolcrate-install-id";
  function feedbackEndpoint() {
    return (cfg.feedbackEndpoint ||
      "https://licenses.appcules.com/api/feedback").replace(/\/$/, "");
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function lsRemove(k) { try { localStorage.removeItem(k); } catch (e) {} }
  async function feedbackDeviceHash() {
    let id = lsGet(FEEDBACK_INSTALL_KEY);
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID()
        : "inst-" + Date.now().toString(36) + "-" +
          Math.random().toString(36).slice(2, 12));
      lsSet(FEEDBACK_INSTALL_KEY, id);
    }
    try {
      const digest = await crypto.subtle.digest("SHA-256",
        new TextEncoder().encode("toolcrate|" + id));
      return [...new Uint8Array(digest)]
        .map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch (e) { return null; }
  }
  async function sendFeedbackPayload(payload) {
    const res = await fetch(feedbackEndpoint(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    let body = null;
    try { body = await res.json(); } catch (e) { /* non-JSON */ }
    if (!res.ok || !body || !body.ok) {
      throw new Error((body && body.message) ||
        "Could not send feedback (server said " + res.status + ").");
    }
    return body;
  }
  async function flushFeedbackQueue() {
    const core = window.ToolCrateFeedback;
    const queue = core.parseQueue(lsGet(FEEDBACK_QUEUE_KEY));
    if (!queue.length) return;
    const remaining = [];
    for (const payload of queue) {
      try { await sendFeedbackPayload(payload); }
      catch (e) { remaining.push(payload); }
    }
    if (remaining.length) lsSet(FEEDBACK_QUEUE_KEY, JSON.stringify(remaining));
    else lsRemove(FEEDBACK_QUEUE_KEY);
  }
  function detectPlatform() {
    const ua = navigator.userAgent || "";
    if (/Android/i.test(ua)) return "android";
    if (/iPhone|iPad/i.test(ua)) return "ios";
    if (/Windows/i.test(ua)) return "windows";
    if (/Mac/i.test(ua)) return "macos";
    if (/Linux/i.test(ua)) return "linux";
    return "web";
  }
  function showFeedback() {
    $("homeView").hidden = true;
    $("toolView").hidden = false;
    $("toolTitle").textContent = "✉ Feedback";
    $("toolDesc").textContent =
      "Bug reports and feature requests — no account needed.";
    const body = $("toolBody");
    body.innerHTML = "";
    const core = window.ToolCrateFeedback;
    const note = el("div", "note-box");
    note.append(
      el("p", null, "Report a bug or request a feature. No account " +
        "needed — your report becomes a public issue in the ToolCrate " +
        "GitHub repository, where you can follow its progress."),
      el("p", null, "Because the issue is public, do not include " +
        "personal information. Nothing is sent until you press Send, " +
        "you can preview exactly what will be sent, and your files " +
        "are never included."));
    body.append(note);

    const kindWrap = el("fieldset", "field wide");
    kindWrap.append(el("legend", null, "Type"));
    const kindRow = el("div", "radio-row");
    const kindInputs = {};
    [["bug", "Bug report"], ["feature", "Feature request"],
     ["question", "Question"]].forEach(([value, label]) => {
      const pill = el("label", "radio-pill");
      const r = document.createElement("input");
      r.type = "radio"; r.name = "feedback-kind"; r.value = value;
      if (value === "bug") r.checked = true;
      kindInputs[value] = r;
      pill.append(r, document.createTextNode(label));
      kindRow.append(pill);
    });
    kindWrap.append(kindRow);
    body.append(kindWrap);

    function field(labelText, control, hint) {
      const wrap = el("div", "field");
      const lab = el("label", null, labelText);
      if (!control.id) control.id = "fb-" + Math.random().toString(36).slice(2, 8);
      lab.htmlFor = control.id;
      wrap.append(lab, control);
      if (hint) wrap.append(el("span", "hint", hint));
      return wrap;
    }
    const title = document.createElement("input");
    title.type = "text"; title.placeholder = "Short summary";
    body.append(field("Title", title));
    const detail = document.createElement("textarea");
    detail.rows = 7;
    detail.placeholder = "What happened? What did you expect? " +
      "Steps to reproduce help a lot.";
    body.append(field("Details", detail));
    const diagWrap = el("label", "field");
    const diag = document.createElement("input");
    diag.type = "checkbox";
    diagWrap.append(diag, document.createTextNode(
      " Include diagnostics (app version, platform — never file content)"));
    body.append(diagWrap);
    const preview = el("pre", "feedback-preview");
    preview.hidden = true;
    body.append(preview);
    const status = el("div", "status");
    status.setAttribute("aria-live", "polite");
    const setStatus = (text, isError) => {
      status.textContent = text;
      status.className = "status" + (isError ? " error" : "");
    };
    async function buildPayload() {
      const kind = Object.keys(kindInputs)
        .find((k) => kindInputs[k].checked) || "bug";
      return core.buildPayload({
        product: "toolcrate",
        kind,
        title: title.value,
        body: detail.value,
        appVersion: cfg.version,
        platform: detectPlatform(),
        deviceHash: await feedbackDeviceHash(),
        includeDiagnostics: diag.checked,
        diagnostics: diag.checked
          ? "userAgent: " + (navigator.userAgent || "") : null,
        submittedAt: new Date().toISOString(),
      });
    }
    const previewBtn = button("Preview what will be sent", async () => {
      try {
        preview.textContent =
          JSON.stringify(await buildPayload(), null, 2);
        preview.hidden = false;
        setStatus("", false);
      } catch (e) { setStatus(e.message, true); }
    }, true);
    const sendBtn = button("Send feedback", async (btn) => {
      btn.disabled = true;
      try {
        const payload = await buildPayload();
        try {
          const result = await sendFeedbackPayload(payload);
          setStatus("Thank you — your report was sent" +
            (result.ticket ? " (ticket " + result.ticket + ")" : "") + ".", false);
          title.value = ""; detail.value = ""; preview.hidden = true;
          flushFeedbackQueue().catch(() => {});
        } catch (sendErr) {
          const queue = core.enqueue(
            core.parseQueue(lsGet(FEEDBACK_QUEUE_KEY)), payload);
          lsSet(FEEDBACK_QUEUE_KEY, JSON.stringify(queue));
          setStatus("You appear to be offline — your report is saved " +
            "on this device and will be sent automatically next time " +
            "ToolCrate can reach the server.", false);
          title.value = ""; detail.value = ""; preview.hidden = true;
        }
      } catch (e) {
        setStatus(e.message, true);
      } finally {
        btn.disabled = false;
      }
    });
    body.append(row(previewBtn, sendBtn), status);
  }

  function route() {
    const m = location.hash.match(/^#\/tool\/(.+)$/);
    if (m) showTool(decodeURIComponent(m[1]));
    else if (location.hash === "#/feedback") showFeedback();
    else showHome();
  }
  $("search").addEventListener("input", () => { if ($("toolView").hidden) renderGrid(); else { location.hash = "#/"; } });
  $("backBtn").addEventListener("click", () => { location.hash = "#/"; });
  $("feedbackBtn").addEventListener("click", () => { location.hash = "#/feedback"; });
  window.addEventListener("hashchange", route);
  renderSidebar();
  route();

  // ---------- updates ---------------------------------------------------
  // One check, two modes. Auto (once, shortly after launch): prompt only
  // when a newer signed build exists; failures stay silent so an offline
  // launch is never nagged. Manual (footer "Check for updates" button):
  // ALWAYS report the outcome — update available, up to date, or the check
  // failed. In a plain browser there is no updater; the manual check says
  // so next to the button instead of failing quietly.
  //
  // Android has no updater plugin (it is desktop-only), so its flow is
  // different — and strictly manual: the app makes NO network request on
  // launch or in the background, ever. Only when the user taps "Check for
  // updates" does it fetch the latest-version record, compare versions,
  // and — if newer — offer to open the release APK in the system
  // browser. The browser downloads it; the user taps the file and
  // the Android system installer does the rest. No silent installs.
  //
  // The version record comes from licenses.appcules.com, NOT GitHub:
  // GitHub release assets send no CORS header, so a WebView fetch of
  // latest.json is always blocked on Android (the v0.3.1–v0.6.0 bug).
  // The licenses endpoint returns { version, apkUrl } with
  // Access-Control-Allow-Origin: *; its version is bumped per release
  // server-side (pdfquay server/lib/toolcrate-latest.mjs).
  const ANDROID_LATEST_URL = "https://licenses.appcules.com/api/toolcrate-latest";
  const RELEASE_DOWNLOAD_BASE = "https://github.com/appcules/toolcrate/releases/latest/download/";
  const UPDATE_FETCH_TIMEOUT_MS = 15000;
  function showUpdateStatus(text) { $("updateStatus").textContent = text; }
  // The Android System WebView user agent always contains "Android"; the
  // desktop webviews (Windows/macOS/Linux) never do. Platform is checked
  // BEFORE the updater API on purpose: the updater namespace's presence on
  // Android is not a reliable signal, and touching it there could trigger
  // a network call — the Android auto-check must stay offline.
  function runningOnAndroid() { return /Android/i.test(navigator.userAgent || ""); }
  function isNewerVersion(latest, current) {
    const a = String(latest || "").split(".").map((n) => parseInt(n, 10) || 0);
    const b = String(current || "").split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
    }
    return false;
  }
  async function checkForUpdatesAndroid(T, manual) {
    if (!manual) return; // Android: no on-launch network check, ever.
    let latest = null, apkUrl = null;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), UPDATE_FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(ANDROID_LATEST_URL, { signal: ctrl.signal });
        if (!res.ok) throw new Error("toolcrate-latest HTTP " + res.status);
        const data = await res.json();
        latest = data && data.version;
        // Only trust an APK URL on our own GitHub release path;
        // anything else falls back to the constructed latest URL.
        if (data && typeof data.apkUrl === "string" &&
            data.apkUrl.startsWith("https://github.com/appcules/toolcrate/releases/download/")) {
          apkUrl = data.apkUrl;
        }
      } finally { clearTimeout(timer); }
      if (!latest) throw new Error("toolcrate-latest carried no version");
    } catch (e) {
      console.warn("Update check failed:", e);
      try {
        await T.dialog.message(
          "Couldn't check for updates. Check your internet connection and try again.",
          { title: "Check for updates", kind: "error" }
        );
      } catch (e2) { /* the dialog itself is unavailable — nothing more to show */ }
      return;
    }
    const current = cfg.version || "";
    if (!isNewerVersion(latest, current)) {
      await T.dialog.message(
        "You're up to date — " + cfg.name + " " + current + " is the latest version.",
        { title: "Check for updates", kind: "info" }
      );
      return;
    }
    const ok = await T.dialog.confirm(
      cfg.name + " " + latest + " is available (you have " + current + "). Download it now?",
      { title: "Update available", kind: "info" }
    );
    if (!ok) return;
    // Hand off to the system browser: it downloads the APK, the user taps
    // the downloaded file, and the Android installer takes over.
    if (!apkUrl) apkUrl = RELEASE_DOWNLOAD_BASE + cfg.name + "_" + latest + "_android.apk";
    try {
      // NOTE: openUrl also needs a URL scope in capabilities/default.json
      // (opener:allow-open-url alone grants the command but no URLs, so
      // Tauri rejects every https URL — Issue #23).
      if (T.opener && T.opener.openUrl) await T.opener.openUrl(apkUrl);
      else if (!window.open(apkUrl, "_blank")) throw new Error("window.open blocked");
      showUpdateStatus("Download started in your browser — open the downloaded APK file to install the update.");
    } catch (e) {
      console.warn("Opening the APK download failed:", e);
      // Last resort before giving up: a plain window.open (works in some
      // WebViews even when the opener plugin rejects).
      let fallback = null;
      try { fallback = window.open(apkUrl, "_blank"); } catch (e3) { /* ignore */ }
      if (fallback) {
        showUpdateStatus("Download started in your browser — open the downloaded APK file to install the update.");
        return;
      }
      try {
        await T.dialog.message(
          "Couldn't open the download in your browser. Download the update manually from:\n" + apkUrl,
          { title: "Update available", kind: "error" }
        );
      } catch (e2) { /* the dialog itself is unavailable — nothing more to show */ }
    }
  }
  async function checkForUpdates(manual) {
    const T = window.__TAURI__;
    if (!T || !T.dialog) {
      if (manual) {
        showUpdateStatus("Updates are managed in the installed " + cfg.name +
          " app — this browser copy can't check for updates.");
      }
      return;
    }
    if (runningOnAndroid()) return checkForUpdatesAndroid(T, manual);
    if (!T.updater) {
      if (manual) {
        showUpdateStatus("Updates are managed in the installed " + cfg.name +
          " app — this browser copy can't check for updates.");
      }
      return;
    }
    try {
      const update = await T.updater.check();
      if (!update) {
        if (manual) {
          await T.dialog.message(
            "You're up to date — " + cfg.name + " " + (cfg.version || "") + " is the latest version.",
            { title: "Check for updates", kind: "info" }
          );
        }
        return;
      }
      const ok = await T.dialog.confirm(
        cfg.name + " " + update.version + " is available (you have " + update.currentVersion + "). Download and install it now?",
        { title: "Update available", kind: "info" }
      );
      if (!ok) return;
      await update.downloadAndInstall();
      const restart = await T.dialog.confirm(
        "Update installed. Restart " + cfg.name + " now to use the new version?",
        { title: "Update ready", kind: "info" }
      );
      if (restart && T.process) await T.process.relaunch();
    } catch (e) {
      console.warn("Update check failed:", e);
      if (manual) {
        try {
          await T.dialog.message(
            "Couldn't check for updates. Check your internet connection and try again.",
            { title: "Check for updates", kind: "error" }
          );
        } catch (e2) { /* the dialog itself is unavailable — nothing more to show */ }
      }
    }
  }
  $("updateBtn").addEventListener("click", () => checkForUpdates(true));
  setTimeout(() => checkForUpdates(false), 3000);
})();
