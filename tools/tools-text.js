// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Text & generator tools — fully client-side.
(function () {
  ToolCores["word-counter"] = function (text) {
    const v = text;
    const words = (v.match(/\S+/g) || []).length;
    const sentences = (v.match(/[^.!?]+[.!?]+/g) || []).length;
    const paras = v.split(/\n\s*\n/).filter((p) => p.trim()).length;
    const readingTimeMinutes = Math.max(1, Math.round(words / 200));
    const rows = [["Words", words], ["Characters", v.length], ["Characters (no spaces)", v.replace(/\s/g, "").length], ["Sentences", sentences], ["Paragraphs", paras], ["Reading time", Math.max(1, Math.round(words / 200)) + " min"]];
    const data = { words, characters: v.length, charactersNoSpaces: v.replace(/\s/g, "").length, sentences, paragraphs: paras, readingTimeMinutes };
    return { rows, data };
  };

  ToolRegistry.register({
    id: "word-counter", name: "Word Counter", category: "Text", icon: "🔢",
    description: "Count words, characters, sentences, paragraphs and reading time.",
    keywords: "word count characters sentences reading time writing",
    cli: {
      mcp: true,
      inputs: "text",
      options: [],
      examples: ["toolcrate word-counter notes.txt", "echo 'Hello world. Another sentence here.' | toolcrate word-counter"],
      smoke: { stdin: "Hello world. Another sentence here." },
      run(ctx) {
        const r = ToolCores["word-counter"](ctx.entries[0].text);
        return { text: r.rows.map(([k, val]) => k + ": " + val).join("\n"), data: r.data };
      },
    },
    render(c, H) {
      const ta = document.createElement("textarea"); ta.placeholder = "Type or paste your text…"; ta.rows = 9;
      const out = H.resultArea();
      function update() {
        const { rows } = ToolCores["word-counter"](ta.value);
        const t = H.el("table", "kv");
        t.innerHTML = "";
        rows.forEach(([k, val]) => { const tr = document.createElement("tr"); tr.append(H.el("td", null, k), H.el("td", null, String(val))); t.append(tr); });
        out.innerHTML = ""; out.append(t);
      }
      ta.addEventListener("input", update);
      c.append(ta, out); update();
    },
  });

  ToolCores["case-converter"] = function (text, modeKey) {
    const words = () => text.trim().split(/[\s_\-]+/).filter(Boolean);
    const modes = {
      uppercase: (v) => v.toUpperCase(),
      lowercase: (v) => v.toLowerCase(),
      title: (v) => v.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()),
      sentence: (v) => v.toLowerCase().replace(/(^\s*\w|[.!?]\s*\w)/g, (ch) => ch.toUpperCase()),
      camel: () => { const w = words(); return w.map((x, i) => (i === 0 ? x.toLowerCase() : x[0].toUpperCase() + x.slice(1).toLowerCase())).join(""); },
      snake: () => words().map((x) => x.toLowerCase()).join("_"),
      kebab: () => words().map((x) => x.toLowerCase()).join("-"),
    };
    return modes[modeKey](text);
  };

  ToolRegistry.register({
    id: "case-converter", name: "Case Converter", category: "Text", icon: "🔤",
    description: "UPPERCASE, lowercase, Title Case, camelCase, snake_case and more.",
    keywords: "case convert uppercase lowercase title camel snake kebab text",
    cli: {
      mcp: true,
      inputs: "text",
      options: [
        { name: "mode", kind: "shared", values: ["uppercase", "lowercase", "title", "sentence", "camel", "snake", "kebab"], required: true, help: "Which case to convert to." },
      ],
      examples: ["toolcrate case-converter --mode uppercase notes.txt", "echo 'hello world' | toolcrate case-converter --mode camel"],
      smoke: { stdin: "hello world", argv: ["--mode", "uppercase"] },
      run(ctx) { return { text: ToolCores["case-converter"](ctx.entries[0].text, ctx.opts.mode) }; },
    },
    render(c, H) {
      const io = H.textIO({});
      const modes = [
        ["UPPERCASE", "uppercase"],
        ["lowercase", "lowercase"],
        ["Title Case", "title"],
        ["Sentence case", "sentence"],
        ["camelCase", "camel"],
        ["snake_case", "snake"],
        ["kebab-case", "kebab"],
      ];
      const btns = modes.map(([label, key], i) => H.button(label, () => { io.output.value = ToolCores["case-converter"](io.input.value, key); }, i > 0));
      c.append(io.wrap, H.row(...btns));
    },
  });

  ToolCores["password-generator"] = function (length) {
    const sets = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*()-_=+";
    const n = Math.min(128, Math.max(6, +length || 20));
    const buf = new Uint32Array(n); crypto.getRandomValues(buf);
    const pw = [...buf].map((x) => sets[x % sets.length]).join("");
    return pw;
  };

  ToolRegistry.register({
    id: "password-generator", name: "Password Generator", category: "Text", icon: "🔑",
    description: "Strong random passwords, generated locally with crypto-grade randomness.",
    keywords: "password generator random strong security",
    cli: {
      mcp: true,
      inputs: "none",
      options: [
        { name: "length", kind: "tool", type: "number", default: 20, help: "Password length, 6–128." },
        { name: "count", kind: "shared", default: 1 },
      ],
      examples: ["toolcrate password-generator", "toolcrate password-generator --length 24 --count 3"],
      smoke: { argv: ["--length", "12", "--count", "2"] },
      run(ctx) {
        const n = Math.min(100, Math.max(1, +ctx.opts.count || 1));
        return { values: Array.from({ length: n }, () => ToolCores["password-generator"](ctx.opts.length)) };
      },
    },
    render(c, H) {
      const len = document.createElement("input"); len.type = "number"; len.value = 20; len.min = 6; len.max = 128;
      const out = H.resultArea();
      function gen() {
        const pw = ToolCores["password-generator"](len.value);
        out.innerHTML = "";
        const t = document.createElement("textarea"); t.rows = 2; t.readOnly = true; t.value = pw; t.style.fontSize = "17px";
        out.append(t, H.button("Copy", () => { t.select(); document.execCommand("copy"); }, true));
      }
      c.append(H.row(H.el("label", null, "Length:"), len), H.row(H.button("Generate Password", gen)), out);
      gen();
    },
  });

  ToolCores["uuid-generator"] = function (count) {
    const n = Math.min(500, Math.max(1, +count || 1));
    return Array.from({ length: n }, () => crypto.randomUUID());
  };

  ToolRegistry.register({
    id: "uuid-generator", name: "UUID Generator", category: "Text", icon: "🆔",
    description: "Generate random UUID v4 values, one or in bulk.",
    keywords: "uuid guid generator random developer id",
    cli: {
      mcp: true,
      inputs: "none",
      options: [
        { name: "count", kind: "shared", default: 5 },
      ],
      examples: ["toolcrate uuid-generator", "toolcrate uuid-generator --count 10"],
      smoke: { argv: ["--count", "3"] },
      run(ctx) { return { values: ToolCores["uuid-generator"](ctx.opts.count) }; },
    },
    render(c, H) {
      const count = document.createElement("input"); count.type = "number"; count.value = 5; count.min = 1; count.max = 500;
      const io = H.textIO({ inputPlaceholder: "(not used — set a count and generate)", outputPlaceholder: "UUIDs appear here…" });
      io.input.style.display = "none";
      c.append(H.row(H.el("label", null, "How many:"), count), io.wrap, H.row(H.button("Generate UUIDs", () => {
        io.output.value = ToolCores["uuid-generator"](count.value).join("\n");
      })));
    },
  });

  ToolCores["timestamp-converter"] = function (inputString) {
    const v = inputString.trim();
    let d;
    if (/^\d+$/.test(v)) d = new Date((v.length > 10 ? +v : +v * 1000));
    else d = new Date(v);
    if (isNaN(d)) throw new Error("Could not parse that as a timestamp or date.");
    const rows = [["Local time", d.toString()], ["UTC", d.toUTCString()], ["ISO 8601", d.toISOString()], ["Unix seconds", Math.floor(d.getTime() / 1000)], ["Unix milliseconds", d.getTime()]];
    const data = { local: d.toString(), utc: d.toUTCString(), iso: d.toISOString(), unixSeconds: Math.floor(d.getTime() / 1000), unixMilliseconds: d.getTime() };
    return { rows, data };
  };

  ToolRegistry.register({
    id: "timestamp-converter", name: "Timestamp Converter", category: "Text", icon: "⏱️",
    description: "Convert Unix timestamps to dates, and dates back to timestamps.",
    keywords: "timestamp unix epoch date time convert developer",
    cli: {
      mcp: true,
      inputs: "text",
      take: "args",
      args: [{ name: "timestamp" }],
      options: [],
      examples: ["toolcrate timestamp-converter 1764800000", "toolcrate timestamp-converter 2026-12-03"],
      smoke: { argv: ["1764800000"] },
      run(ctx) {
        const arg = ctx.entries[0].args[0];
        let r;
        // A bad value is a usage error (exit 2), per design §5 — the
        // core's parse failure is caught at validation and returned as a
        // usageError in the standard voice, like unit-converter's
        // pre-checks. (Owner decision, Dec 6, 2026.)
        try { r = ToolCores["timestamp-converter"](arg); }
        catch (e) { return { usageError: ctx.tool.id + ": " + arg + ": " + e.message }; }
        return { text: r.rows.map(([k, val]) => k + ": " + val).join("\n"), data: r.data };
      },
    },
    render(c, H) {
      const input = document.createElement("input"); input.type = "text"; input.placeholder = "Unix seconds (e.g. 1764800000) or an ISO date (2026-12-03)";
      const out = H.resultArea();
      c.append(input, H.row(H.button("Convert", () => {
        out.innerHTML = "";
        let r;
        try { r = ToolCores["timestamp-converter"](input.value); }
        catch (e) { return out.append(H.el("div", "error", e.message)); }
        const t = H.el("table", "kv"); t.innerHTML = "";
        r.rows.forEach(([k, val]) => { const tr = document.createElement("tr"); tr.append(H.el("td", null, k), H.el("td", null, String(val))); t.append(tr); });
        out.append(t);
      }), H.button("Now", () => { input.value = String(Math.floor(Date.now() / 1000)); }, true)), out);
    },
  });

  ToolCores["color-converter"] = function (hex) {
    const m = hex.replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(m)) throw new Error("Enter a 6-digit hex color like #D97757.");
    const r = parseInt(m.slice(0, 2), 16), g = parseInt(m.slice(2, 4), 16), b = parseInt(m.slice(4, 6), 16);
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), l = (max + min) / 2;
    let h = 0, s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
      else if (max === gn) h = ((bn - rn) / d + 2) * 60;
      else h = ((rn - gn) / d + 4) * 60;
    }
    const rows = [["HEX", "#" + m.toUpperCase()], ["RGB", "rgb(" + r + ", " + g + ", " + b + ")"], ["HSL", "hsl(" + Math.round(h) + ", " + Math.round(s * 100) + "%, " + Math.round(l * 100) + "%)"]];
    const data = { hex: "#" + m.toUpperCase(), rgb: { r, g, b }, hsl: { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) } };
    return { rows, data };
  };

  ToolRegistry.register({
    id: "color-converter", name: "Color Converter", category: "Text", icon: "🌈",
    description: "Convert colors between HEX, RGB and HSL, with a live swatch.",
    keywords: "color hex rgb hsl convert picker design",
    cli: {
      mcp: true,
      inputs: "text",
      take: "args",
      args: [{ name: "hex" }],
      options: [],
      examples: ["toolcrate color-converter '#D97757'", "toolcrate color-converter D97757"],
      smoke: { argv: ["#D97757"] },
      run(ctx) {
        const arg = ctx.entries[0].args[0];
        let r;
        // A bad value is a usage error (exit 2), per design §5 — the
        // core's validation failure is caught at validation and returned
        // as a usageError in the standard voice, like unit-converter's
        // pre-checks. (Owner decision, Dec 6, 2026.)
        try { r = ToolCores["color-converter"](arg); }
        catch (e) { return { usageError: ctx.tool.id + ": " + arg + ": " + e.message }; }
        return { text: r.rows.map(([k, val]) => k + ": " + val).join("\n"), data: r.data };
      },
    },
    render(c, H) {
      const input = document.createElement("input"); input.type = "text"; input.value = "#D97757";
      const picker = document.createElement("input"); picker.type = "color"; picker.value = "#D97757"; picker.style.height = "42px";
      const out = H.resultArea();
      function show(hex) {
        out.innerHTML = "";
        let r;
        try { r = ToolCores["color-converter"](hex); }
        catch (e) { return out.append(H.el("div", "error", e.message)); }
        const sw = H.el("div"); sw.style.cssText = "height:64px;border-radius:9px;background:" + r.data.hex + ";margin-bottom:12px";
        const t = H.el("table", "kv"); t.innerHTML = "";
        r.rows.forEach(([k, val]) => { const tr = document.createElement("tr"); tr.append(H.el("td", null, k), H.el("td", null, val)); t.append(tr); });
        out.append(sw, t);
      }
      input.addEventListener("input", () => { show(input.value); if (/^#[0-9a-fA-F]{6}$/.test(input.value)) picker.value = input.value; });
      picker.addEventListener("input", () => { input.value = picker.value.toUpperCase(); show(input.value); });
      c.append(H.row(input, picker), out);
      show("#D97757");
    },
  });

  // The core is the QR module matrix (vendored qrcode-generator, UMD —
  // the same in browser and Node). Rasterizing it is a backend job:
  // canvas in the GUI, the zlib PNG writer in the CLI.
  ToolCores["qr-generator"] = function (text) {
    const qr = qrcode(0, "M"); qr.addData(text); qr.make();
    const n = qr.getModuleCount();
    const modules = [];
    for (let r = 0; r < n; r++) {
      const row = [];
      for (let col = 0; col < n; col++) row.push(qr.isDark(r, col));
      modules.push(row);
    }
    return { size: n, modules, cell: 8, margin: 16 };
  };

  ToolRegistry.register({
    id: "qr-generator", name: "QR Code Generator", category: "Text", icon: "🔳",
    description: "Make a QR code for any text or link, and download it as PNG.",
    keywords: "qr code generator link url",
    cli: {
      mcp: true,
      inputs: "text", outputKind: "files",
      examples: ["toolcrate qr-generator page.txt -o qrcode.png", "echo https://appcules.com | toolcrate qr-generator"],
      smoke: { stdin: "https://appcules.com" },
      run(ctx) {
        const v = ctx.entries[0].text.trim();
        if (!v) return { usageError: "Enter some text or a link first." };
        let qr;
        try { qr = ToolCores["qr-generator"](v); }
        catch (e) { throw new Error("Text too long for a QR code."); }
        const { size: n, modules, cell, margin } = qr;
        const size = n * cell + margin * 2;
        const rgba = Buffer.alloc(size * size * 4, 0xff); // white
        for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) {
          if (!modules[r][col]) continue;
          for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
            const o = ((margin + r * cell + y) * size + (margin + col * cell + x)) * 4;
            rgba[o] = rgba[o + 1] = rgba[o + 2] = 0;
          }
        }
        return { artifacts: [{ name: "qrcode.png", bytes: ctx.backends.png.encodePNG(size, size, rgba) }] };
      },
    },
    render(c, H) {
      const input = document.createElement("input"); input.type = "text"; input.placeholder = "Text or https://link…";
      const out = H.resultArea();
      c.append(input, H.row(H.button("Generate QR Code", () => {
        out.innerHTML = "";
        const v = input.value.trim();
        if (!v) return out.append(H.el("div", "error", "Enter some text or a link first."));
        try {
          const { size: n, modules, cell, margin } = ToolCores["qr-generator"](v);
          const size = n * cell + margin * 2;
          const cv = document.createElement("canvas"); cv.width = cv.height = size; cv.className = "preview";
          const ctx = cv.getContext("2d");
          ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, size, size);
          ctx.fillStyle = "#000000";
          for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (modules[r][col]) ctx.fillRect(margin + col * cell, margin + r * cell, cell, cell);
          cv.toBlob((blob) => out.append(cv, H.el("div"), H.download(blob, "qrcode.png")));
        } catch (e) { out.append(H.el("div", "error", "Text too long for a QR code.")); }
      })), out);
    },
  });
})();
