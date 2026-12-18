// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Data & developer tools — text transforms, fully client-side.
(function () {
  function simpleTool(cfg) {
    // The core is cfg.run itself — the GUI button and the CLI both call it.
    ToolCores[cfg.id] = cfg.run;
    ToolRegistry.register({
      id: cfg.id, name: cfg.name, category: cfg.category || "Data", icon: cfg.icon,
      description: cfg.description, keywords: cfg.keywords,
      cli: {
        mcp: true,
        inputs: "text",
        options: cfg.cliOptions || [],
        examples: cfg.examples,
        smoke: cfg.smoke,
        run(ctx) { return { text: ToolCores[cfg.id](ctx.entries[0].text, ctx.opts) }; },
      },
      render(c, H) {
        const io = H.textIO({ inputPlaceholder: cfg.inputPlaceholder || "Input…", outputPlaceholder: "Result…" });
        c.append(io.wrap, H.row(H.button(cfg.button || "Run", () => {
          io.err.textContent = "";
          try { io.output.value = cfg.run(io.input.value); }
          catch (e) { io.err.textContent = e.message; }
        }), H.button("Copy result", () => { io.output.select(); document.execCommand("copy"); }, true)));
      },
    });
  }

  simpleTool({
    id: "json-formatter", name: "JSON Formatter", icon: "🧾",
    description: "Pretty-print, validate and minify JSON.",
    keywords: "json format validate pretty minify developer",
    inputPlaceholder: 'Paste JSON, e.g. {"a":1}',
    button: "Format JSON",
    examples: ["toolcrate json-formatter data.json", "cat data.json | toolcrate json-formatter"],
    smoke: { stdin: '{"b":1,"a":[1,2]}' },
    run(v) { return JSON.stringify(JSON.parse(v), null, 2); },
  });

  simpleTool({
    id: "json-minify", name: "JSON Minifier", icon: "🤏",
    description: "Collapse JSON to a single compact line.",
    keywords: "json minify compact developer",
    button: "Minify JSON",
    examples: ["toolcrate json-minify data.json"],
    smoke: { stdin: '{"a": 1, "b": [1, 2]}' },
    run(v) { return JSON.stringify(JSON.parse(v)); },
  });

  simpleTool({
    id: "csv-to-json", name: "CSV to JSON", icon: "🔀",
    description: "Convert CSV (first row = headers) into a JSON array of objects.",
    keywords: "csv json convert spreadsheet data",
    inputPlaceholder: "name,age\nAda,36\nAlan,41",
    button: "Convert to JSON",
    examples: ["toolcrate csv-to-json data.csv -o data.json", "cat data.csv | toolcrate csv-to-json"],
    smoke: { stdin: "name,age\nAda,36" },
    run(v) {
      const lines = v.replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim() !== "");
      if (lines.length < 2) throw new Error("Need a header row plus at least one data row.");
      const split = (line) => {
        const cells = []; let cur = "", q = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
          else if (ch === '"') q = true;
          else if (ch === ",") { cells.push(cur); cur = ""; }
          else cur += ch;
        }
        cells.push(cur); return cells;
      };
      const headers = split(lines[0]);
      const rows = lines.slice(1).map((l) => { const cells = split(l); const o = {}; headers.forEach((h, i) => (o[h] = cells[i] ?? "")); return o; });
      return JSON.stringify(rows, null, 2);
    },
  });

  simpleTool({
    id: "json-to-csv", name: "JSON to CSV", icon: "🔁",
    description: "Convert a JSON array of flat objects into CSV.",
    keywords: "json csv convert export spreadsheet data",
    inputPlaceholder: '[{"name":"Ada","age":36}]',
    button: "Convert to CSV",
    examples: ["toolcrate json-to-csv data.json -o data.csv"],
    smoke: { stdin: '[{"name":"Ada","age":36}]' },
    run(v) {
      const arr = JSON.parse(v);
      if (!Array.isArray(arr) || !arr.length) throw new Error("Input must be a non-empty JSON array.");
      const keys = [...new Set(arr.flatMap((o) => Object.keys(o)))];
      const esc = (x) => { const s = x == null ? "" : String(x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      return [keys.join(","), ...arr.map((o) => keys.map((k) => esc(o[k])).join(","))].join("\n");
    },
  });

  simpleTool({
    id: "base64", name: "Base64 Encode / Decode", icon: "🔐",
    description: "Encode text to Base64, or decode Base64 back to text (UTF-8 safe).",
    keywords: "base64 encode decode developer",
    button: "Encode ↓ / Decode ↑",
    cliOptions: [
      { name: "encode", kind: "shared" },
      { name: "decode", kind: "shared" },
    ],
    examples: ["toolcrate base64 --encode notes.txt", "echo aGVsbG8= | toolcrate base64 --decode"],
    smoke: { stdin: "hello" },
    run(v, opts) {
      if (opts && opts.encode) return btoa(unescape(encodeURIComponent(v)));
      if (opts && opts.decode) {
        try { return decodeURIComponent(escape(atob(v.trim()))); }
        catch { throw new Error("Input is not valid Base64 — use --encode to encode instead."); }
      }
      try { return decodeURIComponent(escape(atob(v.trim()))); }
      catch { return btoa(unescape(encodeURIComponent(v))); }
    },
  });

  simpleTool({
    id: "url-codec", name: "URL Encode / Decode", icon: "🔗",
    description: "Percent-encode text for URLs, or decode a percent-encoded string.",
    keywords: "url encode decode percent developer",
    button: "Encode ↓ / Decode ↑",
    cliOptions: [
      { name: "encode", kind: "shared" },
      { name: "decode", kind: "shared" },
    ],
    examples: ["toolcrate url-codec --encode page.txt", "echo 'hello%20world' | toolcrate url-codec --decode"],
    smoke: { stdin: "hello world" },
    run(v, opts) {
      if (opts && opts.encode) return encodeURIComponent(v);
      if (opts && opts.decode) {
        try { return decodeURIComponent(v.trim()); }
        catch { throw new Error("Input is not valid percent-encoded text — use --encode to encode instead."); }
      }
      const t = v.trim();
      try { const d = decodeURIComponent(t); if (encodeURIComponent(d) === t.replace(/\+/g, "%20")) return d; } catch {}
      return encodeURIComponent(v);
    },
  });

  ToolCores["hash-generator"] = async function (text) {
    const data = new TextEncoder().encode(text);
    const hashes = {};
    for (const algo of ["SHA-1", "SHA-256", "SHA-384", "SHA-512"]) {
      const buf = await crypto.subtle.digest(algo, data);
      hashes[algo] = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    return hashes;
  };

  ToolRegistry.register({
    id: "hash-generator", name: "Hash Generator", category: "Data", icon: "#️⃣",
    description: "SHA-1 / SHA-256 / SHA-384 / SHA-512 hashes of any text.",
    keywords: "hash sha256 sha512 checksum developer security",
    cli: {
      mcp: true,
      inputs: "text",
      examples: ["toolcrate hash-generator notes.txt", "echo hello | toolcrate hash-generator"],
      smoke: { stdin: "hello" },
      async run(ctx) {
        const hashes = await ToolCores["hash-generator"](ctx.entries[0].text);
        return {
          text: Object.entries(hashes).map(([a, h]) => a + ":  " + h).join("\n"),
          data: hashes,
        };
      },
    },
    render(c, H) {
      const io = H.textIO({ inputPlaceholder: "Text to hash…", outputPlaceholder: "Hashes appear here…" });
      c.append(io.wrap, H.row(H.button("Generate Hashes", async () => {
        io.err.textContent = "";
        const hashes = await ToolCores["hash-generator"](io.input.value);
        io.output.value = Object.entries(hashes).map(([a, h]) => a + ":  " + h).join("\n");
      })));
    },
  });

  ToolCores["diff-checker"] = function (textA, textB) {
    const A = textA.split("\n"), B = textB.split("\n");
    const setA = new Map(); A.forEach((l) => setA.set(l, (setA.get(l) || 0) + 1));
    const setB = new Map(); B.forEach((l) => setB.set(l, (setB.get(l) || 0) + 1));
    const lines = [], added = [], removed = [];
    let unchanged = 0;
    const usedB = new Map();
    for (const l of A) {
      const avail = (setB.get(l) || 0) - (usedB.get(l) || 0);
      if (avail > 0) { usedB.set(l, (usedB.get(l) || 0) + 1); lines.push("  " + l); unchanged++; }
      else { lines.push("− " + l); removed.push(l); }
    }
    const usedA = new Map();
    for (const l of B) {
      const avail = (setA.get(l) || 0) - (usedA.get(l) || 0);
      if (avail > 0) usedA.set(l, (usedA.get(l) || 0) + 1);
      else { lines.push("+ " + l); added.push(l); }
    }
    return { lines, added, removed, unchanged };
  };

  ToolRegistry.register({
    id: "diff-checker", name: "Diff Checker", category: "Data", icon: "🔍",
    description: "Compare two texts line by line — see what was added and removed.",
    keywords: "diff compare text difference changes developer",
    cli: {
      mcp: true,
      inputs: "text", fileCount: 2,
      missingInput: "diff-checker needs two texts (two files, or one file plus stdin)",
      examples: ["toolcrate diff-checker old.txt new.txt", "toolcrate diff-checker old.txt - < new.txt"],
      smoke: { argv: ["{DATA}/notes.txt", "{DATA}/notes.txt"] },
      run(ctx) {
        const r = ToolCores["diff-checker"](ctx.entries[0].text, ctx.entries[1].text);
        return { text: r.lines.join("\n"), data: { added: r.added, removed: r.removed, unchanged: r.unchanged } };
      },
    },
    render(c, H) {
      const a = document.createElement("textarea"); a.placeholder = "Original text…";
      const b = document.createElement("textarea"); b.placeholder = "Changed text…";
      const out = H.resultArea();
      c.append(a, b, H.row(H.button("Compare", () => {
        out.innerHTML = "";
        const { lines } = ToolCores["diff-checker"](a.value, b.value);
        const pre = H.el("pre");
        pre.style.whiteSpace = "pre-wrap"; pre.style.fontSize = "13.5px";
        pre.textContent = lines.join("\n") || "(no lines)";
        out.append(pre, H.el("p", "note", "− removed from original · + added in changed · unchanged lines shown plain. (Set-based line diff, order-insensitive.)"));
      })), out);
    },
  });
})();
