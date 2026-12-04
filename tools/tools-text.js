// Text & generator tools — fully client-side.
(function () {
  ToolRegistry.register({
    id: "word-counter", name: "Word Counter", category: "Text", icon: "🔢",
    description: "Count words, characters, sentences, paragraphs and reading time.",
    keywords: "word count characters sentences reading time writing",
    render(c, H) {
      const ta = document.createElement("textarea"); ta.placeholder = "Type or paste your text…"; ta.rows = 9;
      const out = H.resultArea();
      function update() {
        const v = ta.value;
        const words = (v.match(/\S+/g) || []).length;
        const sentences = (v.match(/[^.!?]+[.!?]+/g) || []).length;
        const paras = v.split(/\n\s*\n/).filter((p) => p.trim()).length;
        const t = H.el("table", "kv");
        t.innerHTML = "";
        const rows = [["Words", words], ["Characters", v.length], ["Characters (no spaces)", v.replace(/\s/g, "").length], ["Sentences", sentences], ["Paragraphs", paras], ["Reading time", Math.max(1, Math.round(words / 200)) + " min"]];
        rows.forEach(([k, val]) => { const tr = document.createElement("tr"); tr.append(H.el("td", null, k), H.el("td", null, String(val))); t.append(tr); });
        out.innerHTML = ""; out.append(t);
      }
      ta.addEventListener("input", update);
      c.append(ta, out); update();
    },
  });

  ToolRegistry.register({
    id: "case-converter", name: "Case Converter", category: "Text", icon: "🔤",
    description: "UPPERCASE, lowercase, Title Case, camelCase, snake_case and more.",
    keywords: "case convert uppercase lowercase title camel snake kebab text",
    render(c, H) {
      const io = H.textIO({});
      const words = () => io.input.value.trim().split(/[\s_\-]+/).filter(Boolean);
      const modes = {
        "UPPERCASE": (v) => v.toUpperCase(),
        "lowercase": (v) => v.toLowerCase(),
        "Title Case": (v) => v.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()),
        "Sentence case": (v) => v.toLowerCase().replace(/(^\s*\w|[.!?]\s*\w)/g, (ch) => ch.toUpperCase()),
        "camelCase": () => { const w = words(); return w.map((x, i) => (i === 0 ? x.toLowerCase() : x[0].toUpperCase() + x.slice(1).toLowerCase())).join(""); },
        "snake_case": () => words().map((x) => x.toLowerCase()).join("_"),
        "kebab-case": () => words().map((x) => x.toLowerCase()).join("-"),
      };
      const btns = Object.entries(modes).map(([label, fn], i) => H.button(label, () => { io.output.value = fn(io.input.value); }, i > 0));
      c.append(io.wrap, H.row(...btns));
    },
  });

  ToolRegistry.register({
    id: "password-generator", name: "Password Generator", category: "Text", icon: "🔑",
    description: "Strong random passwords, generated locally with crypto-grade randomness.",
    keywords: "password generator random strong security",
    render(c, H) {
      const len = document.createElement("input"); len.type = "number"; len.value = 20; len.min = 6; len.max = 128;
      const out = H.resultArea();
      function gen() {
        const sets = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*()-_=+";
        const n = Math.min(128, Math.max(6, +len.value || 20));
        const buf = new Uint32Array(n); crypto.getRandomValues(buf);
        const pw = [...buf].map((x) => sets[x % sets.length]).join("");
        out.innerHTML = "";
        const t = document.createElement("textarea"); t.rows = 2; t.readOnly = true; t.value = pw; t.style.fontSize = "17px";
        out.append(t, H.button("Copy", () => { t.select(); document.execCommand("copy"); }, true));
      }
      c.append(H.row(H.el("label", null, "Length:"), len), H.row(H.button("Generate Password", gen)), out);
      gen();
    },
  });

  ToolRegistry.register({
    id: "uuid-generator", name: "UUID Generator", category: "Text", icon: "🆔",
    description: "Generate random UUID v4 values, one or in bulk.",
    keywords: "uuid guid generator random developer id",
    render(c, H) {
      const count = document.createElement("input"); count.type = "number"; count.value = 5; count.min = 1; count.max = 500;
      const io = H.textIO({ inputPlaceholder: "(not used — set a count and generate)", outputPlaceholder: "UUIDs appear here…" });
      io.input.style.display = "none";
      c.append(H.row(H.el("label", null, "How many:"), count), io.wrap, H.row(H.button("Generate UUIDs", () => {
        const n = Math.min(500, Math.max(1, +count.value || 1));
        io.output.value = Array.from({ length: n }, () => crypto.randomUUID()).join("\n");
      })));
    },
  });

  ToolRegistry.register({
    id: "timestamp-converter", name: "Timestamp Converter", category: "Text", icon: "⏱️",
    description: "Convert Unix timestamps to dates, and dates back to timestamps.",
    keywords: "timestamp unix epoch date time convert developer",
    render(c, H) {
      const input = document.createElement("input"); input.type = "text"; input.placeholder = "Unix seconds (e.g. 1764800000) or an ISO date (2026-12-03)";
      const out = H.resultArea();
      c.append(input, H.row(H.button("Convert", () => {
        out.innerHTML = "";
        const v = input.value.trim();
        let d;
        if (/^\d+$/.test(v)) d = new Date((v.length > 10 ? +v : +v * 1000));
        else d = new Date(v);
        if (isNaN(d)) return out.append(H.el("div", "error", "Could not parse that as a timestamp or date."));
        const t = H.el("table", "kv"); t.innerHTML = "";
        [["Local time", d.toString()], ["UTC", d.toUTCString()], ["ISO 8601", d.toISOString()], ["Unix seconds", Math.floor(d.getTime() / 1000)], ["Unix milliseconds", d.getTime()]]
          .forEach(([k, val]) => { const tr = document.createElement("tr"); tr.append(H.el("td", null, k), H.el("td", null, String(val))); t.append(tr); });
        out.append(t);
      }), H.button("Now", () => { input.value = String(Math.floor(Date.now() / 1000)); }, true)), out);
    },
  });

  ToolRegistry.register({
    id: "color-converter", name: "Color Converter", category: "Text", icon: "🌈",
    description: "Convert colors between HEX, RGB and HSL, with a live swatch.",
    keywords: "color hex rgb hsl convert picker design",
    render(c, H) {
      const input = document.createElement("input"); input.type = "text"; input.value = "#D97757";
      const picker = document.createElement("input"); picker.type = "color"; picker.value = "#D97757"; picker.style.height = "42px";
      const out = H.resultArea();
      function show(hex) {
        out.innerHTML = "";
        const m = hex.replace("#", "");
        if (!/^[0-9a-fA-F]{6}$/.test(m)) return out.append(H.el("div", "error", "Enter a 6-digit hex color like #D97757."));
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
        const sw = H.el("div"); sw.style.cssText = "height:64px;border-radius:9px;background:#" + m + ";margin-bottom:12px";
        const t = H.el("table", "kv"); t.innerHTML = "";
        [["HEX", "#" + m.toUpperCase()], ["RGB", "rgb(" + r + ", " + g + ", " + b + ")"], ["HSL", "hsl(" + Math.round(h) + ", " + Math.round(s * 100) + "%, " + Math.round(l * 100) + "%)"]]
          .forEach(([k, val]) => { const tr = document.createElement("tr"); tr.append(H.el("td", null, k), H.el("td", null, val)); t.append(tr); });
        out.append(sw, t);
      }
      input.addEventListener("input", () => { show(input.value); if (/^#[0-9a-fA-F]{6}$/.test(input.value)) picker.value = input.value; });
      picker.addEventListener("input", () => { input.value = picker.value.toUpperCase(); show(input.value); });
      c.append(H.row(input, picker), out);
      show("#D97757");
    },
  });

  ToolRegistry.register({
    id: "qr-generator", name: "QR Code Generator", category: "Text", icon: "🔳",
    description: "Make a QR code for any text or link, and download it as PNG.",
    keywords: "qr code generator link url",
    render(c, H) {
      const input = document.createElement("input"); input.type = "text"; input.placeholder = "Text or https://link…";
      const out = H.resultArea();
      c.append(input, H.row(H.button("Generate QR Code", () => {
        out.innerHTML = "";
        const v = input.value.trim();
        if (!v) return out.append(H.el("div", "error", "Enter some text or a link first."));
        try {
          const qr = qrcode(0, "M"); qr.addData(v); qr.make();
          const cell = 8, margin = 16, n = qr.getModuleCount(), size = n * cell + margin * 2;
          const cv = document.createElement("canvas"); cv.width = cv.height = size; cv.className = "preview";
          const ctx = cv.getContext("2d");
          ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, size, size);
          ctx.fillStyle = "#000000";
          for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (qr.isDark(r, col)) ctx.fillRect(margin + col * cell, margin + r * cell, cell, cell);
          cv.toBlob((blob) => out.append(cv, H.el("div"), H.download(blob, "qrcode.png")));
        } catch (e) { out.append(H.el("div", "error", "Text too long for a QR code.")); }
      })), out);
    },
  });
})();
