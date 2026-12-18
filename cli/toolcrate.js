#!/usr/bin/env node
// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// ToolCrate CLI (Issue #5) — the command-line front-end over the same
// tool cores the GUI uses. One registry drives everything: each tool's
// declarative `cli` descriptor (inputs class, options, examples) is what
// this file turns into an argument parser and --help text. There are no
// hand-written per-tool parsers or help pages — uniformity is structural
// (design-cli.md §5, the uniform-interface contract).
"use strict";
const fs = require("fs");
const path = require("path");

const EXIT = { OK: 0, PARTIAL: 1, USAGE: 2, TOTAL: 3 };

class UsageError extends Error {}

const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

// ---------- shared flags: the universal tier (every tool accepts) ------
const SHARED_FLAGS = [
  { name: "output", alias: "o", type: "string", metavar: "<file>", help: "Write output to <file> instead of the default name. '-o -' writes to stdout — the only route for binary output to stdout." },
  { name: "out-dir", type: "string", metavar: "<dir>", help: "Directory for output files (default: current directory)." },
  { name: "force", type: "boolean", help: "Overwrite existing output files. Without it, an existing name gets a -1, -2, … suffix — output is never silently overwritten." },
  { name: "recursive", type: "boolean", help: "Recurse into subdirectories of directory inputs." },
  { name: "json", type: "boolean", help: "Print a machine-readable JSON summary to stdout (progress goes to stderr)." },
  { name: "quiet", type: "boolean", help: "Suppress the per-input and tally summary lines." },
  { name: "verbose", type: "boolean", help: "Extra detail, including stack traces on errors." },
  { name: "help", alias: "h", type: "boolean", help: "Show this help." },
];

// ---------- shared concept flags: defined once, one name per concept ---
// A tool that has the concept declares { name, kind: "shared" } and gets
// this exact spec. Tool-specific flags cover unique concepts only.
const CONCEPT_FLAGS = {
  quality: { type: "number", metavar: "<1-100>", help: "Lossy output quality, 1–100." },
  dpi: { type: "number", metavar: "<n>", help: "Resolution in dots per inch." },
  mode: { type: "string", metavar: "<name>", help: "Which operation to perform." },
  encode: { type: "boolean", help: "Force encoding (default: auto-detect)." },
  decode: { type: "boolean", help: "Force decoding (default: auto-detect)." },
  count: { type: "number", metavar: "<n>", help: "How many to generate." },
  zip: { type: "boolean", help: "Also bundle the outputs into a ZIP archive." },
};

// Names a tool-specific flag may never use (they are shared concepts) and
// known synonyms the registry lint rejects (design §5: one name per concept).
const SHARED_NAMES = new Set([...SHARED_FLAGS.map((f) => f.name), ...Object.keys(CONCEPT_FLAGS), "version", "list"]);
const SYNONYMS = {
  qty: "quality", out: "output", outfile: "output", "output-file": "output",
  dest: "out-dir", destination: "out-dir", dir: "out-dir", folder: "out-dir",
  overwrite: "force", recurse: "recursive", silent: "quiet",
  fmt: "mode", operation: "mode", num: "count", number: "count",
  archive: "zip", bundle: "zip",
};

function resolveSpec(tool) {
  const spec = SHARED_FLAGS.map((f) => ({ ...f, kind: "shared" }));
  for (const o of (tool.cli && tool.cli.options) || []) {
    if (o.kind === "shared") {
      const base = CONCEPT_FLAGS[o.name];
      if (!base) throw new Error("tool " + tool.id + ": unknown shared concept flag --" + o.name);
      spec.push({ ...base, ...o, kind: "shared" });
    } else {
      spec.push({ ...o, kind: "tool" });
    }
  }
  return spec;
}

// ---------- the generated parser ---------------------------------------
function parseArgs(tool, argv, spec) {
  const byName = new Map(), byAlias = new Map();
  for (const f of spec) { byName.set(f.name, f); if (f.alias) byAlias.set(f.alias, f); }
  const opts = {};
  for (const f of spec) if (f.default !== undefined) opts[camel(f.name)] = f.default;
  const positionals = [];
  let noMoreFlags = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (noMoreFlags || a === "-" || !a.startsWith("-")) { positionals.push(a); continue; }
    if (a === "--") { noMoreFlags = true; continue; }
    let name, inlineVal;
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      name = eq >= 0 ? a.slice(2, eq) : a.slice(2);
      inlineVal = eq >= 0 ? a.slice(eq + 1) : undefined;
    } else {
      name = a.slice(1);
      inlineVal = undefined;
    }
    let flag = byName.get(name) || byAlias.get(name);
    let negated = false;
    if (!flag && name.startsWith("no-")) {
      const base = byName.get(name.slice(3));
      if (base && base.type === "boolean") { flag = base; negated = true; }
    }
    if (!flag) throw new UsageError("unknown flag " + (a.startsWith("--") ? "--" + name : "-" + name) + " (try: toolcrate " + tool.id + " --help)");
    const key = camel(flag.name);
    if (flag.type === "boolean") {
      if (inlineVal !== undefined) throw new UsageError("--" + flag.name + " does not take a value");
      opts[key] = !negated;
      continue;
    }
    const raw = inlineVal !== undefined ? inlineVal : argv[++i];
    if (raw === undefined) throw new UsageError("--" + flag.name + " needs a value");
    if (flag.type === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n)) throw new UsageError("bad value for --" + flag.name + ": " + JSON.stringify(raw) + " (expected a number)");
      opts[key] = n;
    } else {
      opts[key] = raw;
    }
    if (flag.values && !flag.values.includes(opts[key])) {
      throw new UsageError("bad value for --" + flag.name + ": " + JSON.stringify(raw) + " (expected one of: " + flag.values.join(", ") + ")");
    }
    if (flag.name === "quality" && (opts[key] < 1 || opts[key] > 100)) {
      throw new UsageError("bad value for --quality: " + opts[key] + " (expected 1–100)");
    }
  }
  for (const f of spec) {
    if (f.required && !opts.help && opts[camel(f.name)] === undefined) {
      throw new UsageError("--" + f.name + " is required" + (f.values ? " (one of: " + f.values.join(", ") + ")" : "") + " — try: toolcrate " + tool.id + " --help");
    }
  }
  return { opts, positionals };
}

// ---------- generated help ----------------------------------------------
function flagLine(f) {
  const left = (f.alias ? "-" + f.alias + ", " : "") + "--" + f.name + (f.metavar ? " " + f.metavar : "");
  let note = "";
  if (f.default !== undefined && f.type !== "boolean") note = " (default: " + f.default + ")";
  if (f.type === "boolean" && f.default === true) note = " (default: on — use --no-" + f.name + " to turn it off)";
  return "  " + left.padEnd(26) + (f.help || "") + note;
}
function argsPattern(tool) {
  const cli = tool.cli;
  switch (cli.inputs) {
    case "text": return cli.take === "args" ? (cli.args || []).map((a) => (a.required === false ? "[" + a.name + "]" : "<" + a.name + ">")).join(" ") : "[file]";
    case "single": return "<file>";
    case "batch": return "<file...>";
    case "combine": return "<file...>";
    default: return "";
  }
}
function toolHelp(tool, version) {
  const spec = resolveSpec(tool);
  const shared = spec.filter((f) => f.kind === "shared" && SHARED_FLAGS.some((s) => s.name === f.name));
  const concepts = spec.filter((f) => f.kind === "shared" && !SHARED_FLAGS.some((s) => s.name === f.name));
  const own = spec.filter((f) => f.kind === "tool");
  const lines = [];
  lines.push("toolcrate " + tool.id + " — " + tool.name + ": " + tool.description);
  lines.push("");
  lines.push("Usage");
  lines.push("  toolcrate " + tool.id + (argsPattern(tool) ? " " + argsPattern(tool) : "") + " [flags]");
  lines.push("");
  lines.push("Shared flags");
  for (const f of shared) lines.push(flagLine(f));
  for (const f of concepts) lines.push(flagLine(f));
  lines.push("");
  lines.push("Tool options");
  if (own.length) for (const f of own) lines.push(flagLine(f));
  else lines.push("  (none — this tool uses only the shared flags)");
  lines.push("");
  lines.push("Examples");
  for (const ex of tool.cli.examples || []) lines.push("  " + ex);
  lines.push("");
  lines.push("ToolCrate " + version + " — runs entirely on this machine; no uploads.");
  return lines.join("\n") + "\n";
}
function globalHelp(config) {
  return [
    config.name + " " + config.version + " — everyday tools that run entirely on your device, now on the command line.",
    "",
    "Usage",
    "  toolcrate <tool> [flags] [inputs...]",
    "  toolcrate --list          list every tool",
    "  toolcrate --version       print the version",
    "  toolcrate <tool> --help   help for one tool",
    "",
    "Every tool accepts the same shared flags (-o, --out-dir, --force,",
    "--recursive, --json, --quiet, --verbose) — learn them once, use them",
    "everywhere. Run 'toolcrate --list' to see the tools.",
    "",
  ].join("\n");
}
function listTools(registry, config) {
  const lines = [config.name + " " + config.version + " — " + registry.tools.length + " tools", ""];
  for (const cat of registry.categories()) {
    lines.push(cat);
    for (const t of registry.tools.filter((x) => x.category === cat)) {
      lines.push("  " + t.id.padEnd(24) + t.name + " — " + t.description + (t.cli ? "" : "  (GUI only)"));
    }
    lines.push("");
  }
  return lines.join("\n");
}

// ---------- input resolution --------------------------------------------
// fs.readFileSync returns pooled Buffers for small files (a shared 8 KB
// slab with a nonzero byteOffset) — several cores and vendored libs read
// .buffer directly and would see the slab, not the file. Normalize every
// input to a standalone Uint8Array copy at the border.
const u8copy = (buf) => new Uint8Array(buf);
function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on("data", (c) => chunks.push(c));
    process.stdin.on("end", () => resolve(Buffer.concat(chunks)));
    process.stdin.on("error", reject);
  });
}
function expandDir(dir, cli, recursive) {
  const out = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (recursive) out.push(...expandDir(p, cli, recursive)); }
    else if (!cli.acceptExts || cli.acceptExts.includes(path.extname(e.name).toLowerCase())) out.push(p);
  }
  return out;
}
async function resolveInputs(tool, positionals, opts) {
  const cli = tool.cli;
  const cls = cli.inputs;
  if (cls === "none") {
    if (positionals.length) throw new UsageError(tool.id + " takes no input files (got: " + positionals.join(" ") + ")");
    return [];
  }
  if (cls === "text" && cli.take === "args") {
    const spec = cli.args || [];
    const min = spec.filter((a) => a.required !== false).length;
    if (positionals.length < min || positionals.length > spec.length) {
      throw new UsageError("expected " + spec.map((a) => "<" + a.name + ">").join(" ") + " (got " + positionals.length + " value" + (positionals.length === 1 ? "" : "s") + ")");
    }
    return [{ name: spec.map((a, i) => positionals[i]).join(" "), args: positionals }];
  }
  if (cls === "text") {
    const want = cli.fileCount || 1;
    if (positionals.length > want) throw new UsageError(tool.id + " takes " + (want === 1 ? "one text input" : want + " text inputs") + " (got " + positionals.length + ")");
    if (want > 1 && positionals.length === 0) throw new UsageError(cli.missingInput || (tool.id + " needs " + want + " text inputs"));
    let stdinBuf = null;
    const entries = [];
    for (let i = 0; i < want; i++) {
      const p = positionals[i];
      if (p === undefined || p === "-") {
        if (stdinBuf === null) stdinBuf = await readStdin();
        entries.push({ name: "stdin", text: stdinBuf.toString("utf8") });
      } else {
        if (!fs.existsSync(p)) throw new UsageError("missing input: " + p + " (no such file)");
        entries.push({ name: p, text: fs.readFileSync(p, "utf8") });
      }
    }
    return entries;
  }
  // file classes: single | batch | combine
  if (!positionals.length) throw new UsageError("missing input: " + tool.id + " needs " + (cls === "single" ? "a file" : "at least one file"));
  if (cls === "single" && positionals.length > 1) throw new UsageError(tool.id + " takes exactly one file (got " + positionals.length + ")");
  const entries = [];
  for (const p of positionals) {
    if (p === "-") {
      if (cls === "combine") throw new UsageError(tool.id + " cannot read inputs from stdin (it combines named files)");
      const buf = await readStdin();
      entries.push({ name: "stdin", bytes: u8copy(buf) });
      continue;
    }
    let stat = null;
    try { stat = fs.statSync(p); } catch { /* handled below */ }
    if (stat && stat.isDirectory()) {
      if (cls === "single") throw new UsageError(tool.id + " takes one file, not a directory: " + p);
      for (const f of expandDir(p, cli, opts.recursive)) entries.push({ name: f, path: f, bytes: u8copy(fs.readFileSync(f)) });
      continue;
    }
    if (!stat && /[*?]/.test(p) && typeof fs.globSync === "function") {
      const hits = fs.globSync(p).sort();
      if (hits.length) { for (const f of hits) entries.push({ name: f, path: f, bytes: u8copy(fs.readFileSync(f)) }); continue; }
    }
    if (!stat) {
      if (cls === "batch") { entries.push({ name: p, missing: true }); continue; }
      throw new UsageError("missing input: " + p + " (no such file)");
    }
    entries.push({ name: p, path: p, bytes: u8copy(fs.readFileSync(p)) });
  }
  if (!entries.length) throw new UsageError("missing input: no files matched");
  return entries;
}

// ---------- output writing ----------------------------------------------
function splitName(name) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
}
class OutputWriter {
  constructor(opts) {
    this.opts = opts;
    this.used = new Set();
    this.outDir = opts.outDir || process.cwd();
  }
  // The product's collision rule (same as the GUI's in-batch suffixing):
  // never overwrite without --force; otherwise name-1.ext, name-2.ext, …
  uniquePath(target) {
    if (this.opts.force) return target;
    if (!fs.existsSync(target) && !this.used.has(target)) { this.used.add(target); return target; }
    const [stem, ext] = splitName(path.basename(target));
    const dir = path.dirname(target);
    for (let i = 1; ; i++) {
      const cand = path.join(dir, stem + "-" + i + ext);
      if (!fs.existsSync(cand) && !this.used.has(cand)) { this.used.add(cand); return cand; }
    }
  }
  write(artifact) {
    const bytes = Buffer.isBuffer(artifact.bytes) ? artifact.bytes : Buffer.from(artifact.bytes);
    if (this.opts.output === "-") {
      process.stdout.write(bytes);
      return { file: "stdout", bytes: bytes.length };
    }
    if (this.opts.output) {
      const target = this.uniquePath(path.resolve(this.opts.output));
      fs.writeFileSync(target, bytes);
      return { file: target, bytes: bytes.length };
    }
    fs.mkdirSync(this.outDir, { recursive: true });
    const target = this.uniquePath(path.join(this.outDir, artifact.name));
    fs.writeFileSync(target, bytes);
    return { file: target, bytes: bytes.length };
  }
  writeText(text) {
    const bytes = Buffer.from(text, "utf8");
    if (this.opts.output && this.opts.output !== "-") {
      const target = this.uniquePath(path.resolve(this.opts.output));
      fs.writeFileSync(target, bytes);
      return { file: target, bytes: bytes.length };
    }
    process.stdout.write(text);
    return null;
  }
}

// ---------- the run engine ----------------------------------------------
async function runTool(tool, argv, env) {
  const { config, JSZip } = env;
  const spec = resolveSpec(tool);
  const { opts, positionals } = parseArgs(tool, argv, spec);
  if (opts.help) { process.stdout.write(toolHelp(tool, config.version)); return EXIT.OK; }

  // Usage errors that must be caught before anything runs (§5).
  if (opts.output && tool.cli.inputs === "batch") {
    throw new UsageError("-o names a single output file, but " + tool.id + " processes a batch — use --out-dir instead");
  }
  if (opts.output === "-" && tool.cli.outputKind === "files" && process.stdout.isTTY) {
    throw new UsageError("refusing to write binary output to a terminal — pipe stdout somewhere or use -o <file>");
  }
  const entries = await resolveInputs(tool, positionals, opts);
  const writer = new OutputWriter(opts);
  const results = [];
  const say = (line) => { if (!opts.quiet) process.stderr.write(line + "\n"); };
  const failLine = (input, e) => {
    say(tool.id + ": " + input + ": " + (e && e.message ? e.message : String(e)));
    if (opts.verbose && e && e.stack) process.stderr.write(e.stack + "\n");
  };

  async function deliver(entryName, res, doZip = true) {
    const entry = { input: entryName, status: "ok", outputs: [] };
    if (res && res.error) { entry.status = "failed"; entry.error = res.error; return entry; }
    let artifacts = (res && res.artifacts) || [];
    if (doZip && opts.zip && tool.cli.zipName && artifacts.length) {
      const zip = new JSZip();
      for (const a of artifacts) zip.file(a.name, a.bytes);
      const zipBytes = await zip.generateAsync({ type: "uint8array" });
      const zipArtifact = { name: tool.cli.zipName, bytes: zipBytes };
      const replaces = res && res.zipReplaces !== undefined ? res.zipReplaces : tool.cli.zipReplaces;
      if (replaces) artifacts = [zipArtifact];
      else artifacts = [...artifacts, zipArtifact];
    }
    if (opts.output && artifacts.length > 1) {
      throw new UsageError("-o names a single output file, but this run produced " + artifacts.length + " outputs — use --out-dir instead");
    }
    for (const a of artifacts) entry.outputs.push(writer.write(a));
    if (res && res.text !== undefined) {
      // --json keeps stdout for the envelope, so text is not written
      // there — but an explicit -o <file> is a deliberate destination
      // and still receives the text (the MCP server relies on this).
      const wantsTextFile = opts.output && opts.output !== "-";
      const written = (opts.json && !wantsTextFile) ? null : writer.writeText(res.text);
      if (written) entry.outputs.push(written);
    }
    if (res && res.data !== undefined && entry.data === undefined) entry.data = res.data;
    if (res && res.values !== undefined) {
      if (opts.json) entry.data = { values: res.values };
      else writer.writeText(res.values.join("\n") + "\n");
    }
    return entry;
  }

  const ctx = { tool, opts, entries, cores: env.cores, config, backends: env.backends };
  if (tool.cli.inputs === "batch") {
    // A batch gets ONE zip for the whole run (the GUI's behavior), built
    // after the per-input loop from every successful artifact.
    const batchArtifacts = [];
    for (const entry of entries) {
      if (entry.missing) {
        results.push({ input: entry.name, status: "failed", outputs: [], error: "no such file" });
        failLine(entry.name, new Error("no such file"));
        continue;
      }
      try {
        const res = await tool.cli.run({ ...ctx, entry, entries: [entry] });
        if (res && res.usageError) throw new UsageError(res.usageError);
        const out = await deliver(entry.name, res, false);
        results.push(out);
        if (out.status === "ok") {
          for (const o of out.outputs) say("ok " + entry.name + " -> " + o.file + " (" + o.bytes + " bytes)");
          batchArtifacts.push(...((res && res.artifacts) || []));
        } else failLine(entry.name, new Error(out.error));
      } catch (e) {
        if (e instanceof UsageError) throw e;
        results.push({ input: entry.name, status: "failed", outputs: [], error: e.message });
        failLine(entry.name, e);
      }
    }
    if (opts.zip && tool.cli.zipName && batchArtifacts.length) {
      const zip = new JSZip();
      for (const a of batchArtifacts) zip.file(a.name, a.bytes);
      const zipBytes = await zip.generateAsync({ type: "uint8array" });
      const written = writer.write({ name: tool.cli.zipName, bytes: zipBytes });
      const lastOk = [...results].reverse().find((r) => r.status === "ok");
      if (lastOk) lastOk.outputs.push(written);
      say("ok " + tool.cli.zipName + " -> " + written.file + " (" + written.bytes + " bytes)");
    }
  } else {
    const name = entries.length === 1 ? entries[0].name : entries.map((e) => e.name).join(", ");
    try {
      const res = await tool.cli.run(ctx);
      if (res && res.usageError) throw new UsageError(res.usageError);
      const out = await deliver(name, res);
      results.push(out);
      if (out.status === "ok") {
        for (const o of out.outputs) say("ok " + name + " -> " + o.file + " (" + o.bytes + " bytes)");
        if (!out.outputs.length) say("ok " + name);
      } else failLine(name, new Error(out.error));
    } catch (e) {
      if (e instanceof UsageError) throw e;
      results.push({ input: name, status: "failed", outputs: [], error: e.message });
      failLine(name, e);
    }
  }

  const okCount = results.filter((r) => r.status === "ok").length;
  const failCount = results.length - okCount;
  if (results.length > 1 || failCount > 0) {
    say(tool.id + ": " + okCount + " ok, " + failCount + " failed");
  }
  if (opts.json) {
    const envelope = { tool: tool.id, version: config.version, ok: failCount === 0, results };
    process.stdout.write(JSON.stringify(envelope, null, 2) + "\n");
  }
  if (failCount === 0) return EXIT.OK;
  return okCount > 0 ? EXIT.PARTIAL : EXIT.TOTAL;
}

// ---------- main ----------------------------------------------------------
async function main() {
  const env = require("./load");
  const { registry, config } = env;
  const argv = process.argv.slice(2);
  const verbose = argv.includes("--verbose");
  try {
    if (!argv.length) { process.stdout.write(globalHelp(config)); return EXIT.OK; }
    const first = argv[0];
    if (first === "mcp") {
      const mcp = require("./mcp");
      if (argv.includes("--log")) return mcp.showLog();
      return mcp.startServer(env);
    }
    if (first === "--version" || first === "-V") { process.stdout.write(config.version + "\n"); return EXIT.OK; }
    if (first === "--list") { process.stdout.write(listTools(registry, config)); return EXIT.OK; }
    if (first === "--help" || first === "-h") { process.stdout.write(globalHelp(config)); return EXIT.OK; }
    if (first.startsWith("-")) throw new UsageError("unknown flag " + first + " (try: toolcrate --help)");
    const tool = registry.get(first);
    if (!tool) throw new UsageError("unknown tool " + JSON.stringify(first) + " (try: toolcrate --list)");
    if (!tool.cli) throw new UsageError(tool.id + " has no command-line version yet — it is GUI only for now");
    return await runTool(tool, argv.slice(1), env);
  } catch (e) {
    if (e instanceof UsageError) {
      process.stderr.write("toolcrate: " + e.message + "\n");
      return EXIT.USAGE;
    }
    process.stderr.write("toolcrate: " + (e && e.message ? e.message : String(e)) + "\n");
    if (verbose && e && e.stack) process.stderr.write(e.stack + "\n");
    return EXIT.TOTAL;
  }
}

module.exports = { EXIT, UsageError, SHARED_FLAGS, CONCEPT_FLAGS, SHARED_NAMES, SYNONYMS, resolveSpec, parseArgs, toolHelp, listTools, runTool };

if (require.main === module) {
  main().then((code) => { process.exitCode = code; });
}
