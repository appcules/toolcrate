// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// ToolCrate MCP server (Issue #11) — `toolcrate mcp`
//
// Exposes ToolCrate's eligible tools to AI agents over the Model
// Context Protocol (stdio transport, JSON-RPC). The tool list and
// schemas are GENERATED from the same registry descriptors that
// generate the CLI's parsers and --help, and every call dispatches
// into the CLI's own runTool — one implementation, three front-ends
// (GUI, CLI, MCP). Design: docs/design-mcp-server.md.
//
// Safety model (design §6): stdio only (no listener, no network);
// inputs and outputs are confined to the user's allowed folders;
// the CLI's never-overwrite rule applies; every call is logged.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");
const { resolveSpec, runTool, UsageError } = require("./toolcrate");

const PROTOCOL_VERSION = "2024-11-05";

// ---------- config: allowed roots + call log ------------------------------
function mcpHome() {
  return process.env.TOOLCRATE_MCP_HOME || path.join(os.homedir(), ".toolcrate");
}
function loadConfig() {
  const home = mcpHome();
  let allowedRoots = null;
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(home, "mcp.json"), "utf8"));
    if (Array.isArray(cfg.allowedRoots) && cfg.allowedRoots.length) {
      allowedRoots = cfg.allowedRoots.map((r) => path.resolve(r));
    }
  } catch { /* no config file — defaults below */ }
  if (!allowedRoots) {
    allowedRoots = [path.join(os.homedir(), "Documents"), path.join(os.homedir(), "Downloads")];
  }
  return { home, allowedRoots };
}
function realpathLoose(p) {
  try { return fs.realpathSync(p); } catch { return path.resolve(p); }
}
function isAllowed(p, cfg) {
  const rp = realpathLoose(p);
  return cfg.allowedRoots.some((root) => {
    const rr = realpathLoose(root);
    return rp === rr || rp.startsWith(rr + path.sep);
  });
}
function logCall(cfg, entry) {
  try {
    fs.mkdirSync(cfg.home, { recursive: true });
    fs.appendFileSync(path.join(cfg.home, "mcp-calls.log"), JSON.stringify(entry) + "\n");
  } catch { /* logging must never break a call */ }
}
function showLog() {
  const f = path.join(mcpHome(), "mcp-calls.log");
  if (!fs.existsSync(f)) { process.stdout.write("No MCP calls logged yet (" + f + " does not exist).\n"); return 0; }
  process.stdout.write(fs.readFileSync(f, "utf8"));
  return 0;
}

// ---------- schema generation (from the same descriptors as --help) -------
const IO_FLAGS = new Set(["output", "out-dir", "force", "recursive", "json", "quiet", "verbose", "help"]);
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

function optionSchema(tool) {
  const props = {};
  for (const f of resolveSpec(tool)) {
    if (IO_FLAGS.has(f.name)) continue;
    const p = { type: f.type === "number" ? "number" : f.type === "boolean" ? "boolean" : "string" };
    if (f.values) p.enum = f.values;
    if (f.default !== undefined) p.default = f.default;
    if (f.help) p.description = f.help;
    props[f.name] = p;
  }
  return props;
}

function toolDef(tool) {
  const cli = tool.cli;
  const props = {};
  const required = [];
  if (cli.inputs === "text" && cli.take === "args") {
    const argProps = {};
    for (const a of cli.args || []) {
      argProps[a.name] = { type: "string", description: "The " + a.name + " argument (same as the CLI's positional)." };
      if (a.required !== false) required.push(a.name);
    }
    props.args = { type: "object", properties: argProps, required, additionalProperties: false, description: "Positional arguments, by name — the same values the CLI takes positionally." };
    required.length = 0; required.push("args");
  } else if (cli.inputs === "text") {
    props.text = { type: "string", description: "The text to process. Use this OR inputs (file paths)." };
    props.texts = { type: "array", items: { type: "string" }, description: "Multiple text inputs, for tools that take more than one (e.g. diff-checker takes two)." };
    props.inputs = { type: "array", items: { type: "string" }, description: "Absolute paths of text files to process (inside the allowed folders). Use this OR text/texts." };
  } else if (cli.inputs !== "none") {
    props.inputs = { type: "array", items: { type: "string" }, description: "Absolute paths of the input files (inside the allowed folders)." };
    required.push("inputs");
  }
  const opts = optionSchema(tool);
  if (Object.keys(opts).length) {
    props.options = { type: "object", properties: opts, additionalProperties: false, description: "The tool's options — the same names and meanings as its CLI flags." };
  }
  if (cli.outputKind === "files" || cli.inputs === "single" || cli.inputs === "batch" || cli.inputs === "combine") {
    props.outDir = { type: "string", description: "Folder for output files (inside the allowed folders). Default: alongside the first input." };
    props.force = { type: "boolean", default: false, description: "Overwrite existing outputs. Default false: a taken name gets a -1, -2 suffix instead." };
  }
  return {
    name: tool.id,
    description: tool.description + " (ToolCrate " + tool.id + " — runs locally on this machine; files never leave the device.)",
    inputSchema: { type: "object", properties: props, required, additionalProperties: false },
  };
}

function eligibleTools(registry) {
  return registry.tools.filter((t) => t.cli && t.cli.mcp === true);
}

// ---------- call translation: MCP arguments -> the CLI's own argv ---------
class RpcError extends Error { constructor(code, message) { super(message); this.code = code; } }
const invalid = (msg) => new RpcError(-32602, msg);

async function callTool(env, cfg, name, args) {
  const tool = env.registry.get(name);
  if (!tool || !tool.cli || tool.cli.mcp !== true) throw invalid("unknown or ineligible tool: " + name);
  args = args || {};
  const cli = tool.cli;
  const argv = [];
  const tempFiles = [];
  const tempDir = path.join(cfg.home, "tmp");

  const checkAllowed = (p, what) => {
    if (typeof p !== "string" || !path.isAbsolute(p)) throw invalid(what + " must be an absolute path: " + p);
    if (!isAllowed(p, cfg)) throw invalid(what + " is outside the allowed folders (" + cfg.allowedRoots.join(", ") + "): " + p);
  };
  const tempTextFile = (text) => {
    fs.mkdirSync(tempDir, { recursive: true });
    const f = path.join(tempDir, "mcp-text-" + process.pid + "-" + tempFiles.length + ".txt");
    fs.writeFileSync(f, String(text), "utf8");
    tempFiles.push(f);
    return f;
  };

  try {
    // positionals
    if (cli.inputs === "text" && cli.take === "args") {
      const spec = cli.args || [];
      if (!args.args || typeof args.args !== "object") throw invalid(tool.id + " needs an 'args' object: " + spec.map((a) => a.name).join(", "));
      for (const a of spec) {
        const v = args.args[a.name];
        if (v === undefined) { if (a.required !== false) throw invalid("missing argument: " + a.name); else continue; }
        argv.push(String(v));
      }
    } else if (cli.inputs === "text") {
      if (Array.isArray(args.texts) && args.texts.length) {
        for (const t of args.texts) argv.push(tempTextFile(t));
      } else if (typeof args.text === "string") {
        argv.push(tempTextFile(args.text));
      } else if (Array.isArray(args.inputs) && args.inputs.length) {
        for (const p of args.inputs) { checkAllowed(p, "input"); argv.push(p); }
      } else {
        throw invalid(tool.id + " needs 'text' (or 'texts' / 'inputs')");
      }
    } else if (cli.inputs !== "none") {
      if (!Array.isArray(args.inputs) || !args.inputs.length) throw invalid(tool.id + " needs 'inputs': an array of absolute file paths");
      for (const p of args.inputs) { checkAllowed(p, "input"); argv.push(p); }
    }

    // options -> flags (names accepted in flag form or camelCase)
    if (args.options !== undefined) {
      if (typeof args.options !== "object" || args.options === null) throw invalid("'options' must be an object");
      const spec = resolveSpec(tool);
      for (const [key, value] of Object.entries(args.options)) {
        const flag = spec.find((f) => f.name === key || camel(f.name) === key);
        if (!flag || IO_FLAGS.has(flag.name)) throw invalid("unknown option for " + tool.id + ": " + key);
        if (flag.type === "boolean") { if (value) argv.push("--" + flag.name); }
        else argv.push("--" + flag.name, String(value));
      }
    }

    // text-producing tools: capture the text result to a file (under
    // --json the engine suppresses stdout text; the file is how the
    // agent receives the actual transformed text / report)
    let outCapture = null;
    if (cli.outputKind !== "files" && cli.inputs !== "batch") {
      fs.mkdirSync(tempDir, { recursive: true });
      outCapture = path.join(tempDir, "mcp-out-" + process.pid + "-" + tempFiles.length + ".txt");
      tempFiles.push(outCapture);
      argv.push("--output", outCapture);
    }

    // output placement
    let outDir = args.outDir;
    if (outDir === undefined && cli.outputKind === "files" && Array.isArray(args.inputs) && args.inputs.length) {
      outDir = path.dirname(args.inputs[0]);
    }
    if (outDir !== undefined) { checkAllowed(outDir, "outDir"); argv.push("--out-dir", outDir); }
    if (args.force) argv.push("--force");
    argv.push("--json", "--quiet");

    // run the CLI's own engine, capturing its stdout (the --json envelope
    // is the only thing the engine writes there under --json)
    const chunks = [];
    const origWrite = process.stdout.write.bind(process.stdout);
    process.stdout.write = (c, enc, cb) => { chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c))); if (typeof cb === "function") cb(); return true; };
    let code;
    try { code = await runTool(tool, argv, env); }
    finally { process.stdout.write = origWrite; }

    let envelope = null;
    const text = Buffer.concat(chunks).toString("utf8").trim();
    try { envelope = JSON.parse(text); } catch { /* fall through */ }
    if (!envelope) throw new RpcError(-32603, tool.id + " produced no result envelope (exit " + code + ")");

    const outputs = envelope.results.flatMap((r) => (r.outputs || []).map((o) => o.file)).filter((f) => !f.startsWith(tempDir));
    logCall(cfg, { ts: new Date().toISOString(), tool: tool.id, inputs: Array.isArray(args.inputs) ? args.inputs : [], outputs, ok: envelope.ok });
    const okN = envelope.results.filter((r) => r.status === "ok").length;
    const summary = tool.id + ": " + okN + " ok, " + (envelope.results.length - okN) + " failed" +
      (outputs.length ? " — outputs: " + outputs.join(", ") : "");
    if (code === 2) throw invalid(envelope.results.map((r) => r.error).filter(Boolean).join("; ") || (tool.id + ": usage error"));
    const content = [];
    if (outCapture && fs.existsSync(outCapture)) {
      const produced = fs.readFileSync(outCapture, "utf8");
      if (produced) content.push({ type: "text", text: produced });
    }
    content.push({ type: "text", text: summary });
    return { content, structuredContent: envelope, isError: code !== 0 };
  } finally {
    for (const f of tempFiles) { try { fs.unlinkSync(f); } catch { /* already gone */ } }
  }
}

// ---------- the server ------------------------------------------------------
function startServer(env) {
  const cfg = loadConfig();
  const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let req;
    try { req = JSON.parse(trimmed); } catch { return; }
    if (!req || typeof req !== "object" || Array.isArray(req)) return;
    const isNotification = req.id === undefined || req.id === null;
    const reply = (result) => { if (!isNotification) send({ jsonrpc: "2.0", id: req.id, result }); };
    const replyError = (code, message) => { if (!isNotification) send({ jsonrpc: "2.0", id: req.id, error: { code, message } }); };
    try {
      switch (req.method) {
        case "initialize":
          reply({
            protocolVersion: PROTOCOL_VERSION,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: "toolcrate", version: env.config.version },
          });
          break;
        case "ping": reply({}); break;
        case "tools/list":
          reply({ tools: eligibleTools(env.registry).map(toolDef) });
          break;
        case "tools/call": {
          const params = req.params || {};
          reply(await callTool(env, cfg, params.name, params.arguments));
          break;
        }
        default:
          if (!isNotification) replyError(-32601, "method not found: " + req.method);
      }
    } catch (e) {
      if (e instanceof RpcError) replyError(e.code, e.message);
      else if (e instanceof UsageError) replyError(-32602, e.message);
      else replyError(-32603, e && e.message ? e.message : String(e));
    }
  });
  process.stderr.write("toolcrate mcp: serving " + eligibleTools(env.registry).length + " tools on stdio (allowed folders: " + cfg.allowedRoots.join(", ") + ")\n");
  return 0;
}

module.exports = { startServer, showLog, loadConfig, isAllowed, toolDef, eligibleTools };
