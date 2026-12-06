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
  function route() {
    const m = location.hash.match(/^#\/tool\/(.+)$/);
    if (m) showTool(decodeURIComponent(m[1])); else showHome();
  }
  $("search").addEventListener("input", () => { if ($("toolView").hidden) renderGrid(); else { location.hash = "#/"; } });
  $("backBtn").addEventListener("click", () => { location.hash = "#/"; });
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
  // updates" does it fetch the same latest.json the desktop updater reads,
  // compare versions, and — if newer — offer to open the release APK in the
  // system browser. The browser downloads it; the user taps the file and
  // the Android system installer does the rest. No silent installs.
  const LATEST_JSON_URL = "https://github.com/appcules/toolcrate/releases/latest/download/latest.json";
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
    let latest = null;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), UPDATE_FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(LATEST_JSON_URL, { signal: ctrl.signal });
        if (!res.ok) throw new Error("latest.json HTTP " + res.status);
        const data = await res.json();
        latest = data && data.version;
      } finally { clearTimeout(timer); }
      if (!latest) throw new Error("latest.json carried no version");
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
    const apkUrl = RELEASE_DOWNLOAD_BASE + cfg.name + "_" + latest + "_android.apk";
    try {
      if (T.opener && T.opener.openUrl) await T.opener.openUrl(apkUrl);
      else window.open(apkUrl, "_blank");
      showUpdateStatus("Download started in your browser — open the downloaded APK file to install the update.");
    } catch (e) {
      console.warn("Opening the APK download failed:", e);
      try {
        await T.dialog.message(
          "Couldn't open the download in your browser. You can get the update from the " + cfg.name + " page on GitHub instead.",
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
