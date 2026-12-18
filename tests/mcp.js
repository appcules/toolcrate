// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// MCP server tests (Issue #11): spawn `toolcrate mcp` as a subprocess
// and speak real JSON-RPC to it — handshake, generated tool list,
// end-to-end calls through the CLI's own engine, and the safety model
// (allowed folders, unknown options/tools, call log).
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");

const ROOT = path.join(__dirname, "..");
const DATA = path.join(__dirname, "data");
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("FAIL  " + name + (extra ? " — " + extra : "")); }
}

async function main() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "tc-mcp-home-"));
  const docs = path.join(home, "Documents");
  fs.mkdirSync(docs, { recursive: true });
  fs.mkdirSync(path.join(home, "Downloads"), { recursive: true });
  for (const f of ["doc-a.pdf", "doc-b.pdf", "scan.pdf", "passport-selfie.png"]) fs.copyFileSync(path.join(DATA, f), path.join(docs, f));
  const outside = path.join(home, "outside.pdf");
  fs.copyFileSync(path.join(DATA, "doc-a.pdf"), outside); // in home, but NOT under an allowed root

  const child = spawn(process.execPath, [path.join(ROOT, "cli", "toolcrate.js"), "mcp"], {
    env: { ...process.env, HOME: home, TOOLCRATE_MCP_HOME: path.join(home, ".toolcrate") },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const pending = new Map();
  let nextId = 1;
  const rl = readline.createInterface({ input: child.stdout });
  rl.on("line", (line) => {
    let msg; try { msg = JSON.parse(line); } catch { return; }
    if (msg.id !== undefined && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  const rpc = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    setTimeout(() => reject(new Error("timeout waiting for " + method)), 60000);
  });
  const notify = (method, params) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");

  try {
    const init = await rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "mcp-test", version: "0" } });
    check("initialize: serverInfo is toolcrate", init.result && init.result.serverInfo && init.result.serverInfo.name === "toolcrate");
    check("initialize: protocolVersion returned", !!(init.result && init.result.protocolVersion));
    notify("notifications/initialized", {});

    const pong = await rpc("ping", {});
    check("ping answers", !!pong.result);

    const list = await rpc("tools/list", {});
    const tools = (list.result && list.result.tools) || [];
    const expected = require("../cli/load").registry.tools.filter((t) => t.cli && t.cli.mcp === true).length;
    check("tools/list: exactly the eligible tools (" + expected + ")", tools.length === expected, "got " + tools.length);
    check("tools/list: every tool has an object inputSchema", tools.every((t) => t.inputSchema && t.inputSchema.type === "object"));
    const compress = tools.find((t) => t.name === "compress-pdf");
    check("tools/list: compress-pdf schema carries its options", !!(compress && compress.inputSchema.properties.options && compress.inputSchema.properties.options.properties.mode));

    const fmt = await rpc("tools/call", { name: "json-formatter", arguments: { text: "{\"b\":1,\"a\":[1,2]}" } });
    check("json-formatter: not an error", fmt.result && fmt.result.isError === false);
    check("json-formatter: agent receives the formatted text", !!(fmt.result && fmt.result.content && fmt.result.content[0] && fmt.result.content[0].text.includes("\"a\": [")),
      fmt.result ? JSON.stringify(fmt.result.content) : "no result");

    const unit = await rpc("tools/call", { name: "unit-converter", arguments: { args: { value: "1", from: "mile", to: "kilometer" } } });
    const uData = unit.result && unit.result.structuredContent && unit.result.structuredContent.results[0].data;
    check("unit-converter: args-object call returns data", !!(uData && Math.abs(uData.result - 1.60934) < 0.001), JSON.stringify(uData));

    const merged = path.join(docs, "merged.pdf");
    const mg = await rpc("tools/call", { name: "merge-pdf", arguments: { inputs: [path.join(docs, "doc-a.pdf"), path.join(docs, "doc-b.pdf")] } });
    check("merge-pdf: ok and merged.pdf written alongside inputs", !!(mg.result && mg.result.isError === false && fs.existsSync(merged)));

    const cp = await rpc("tools/call", { name: "compress-pdf", arguments: { inputs: [path.join(docs, "scan.pdf")], options: { mode: "smaller" } } });
    check("compress-pdf: ok via MCP options", !!(cp.result && cp.result.isError === false), JSON.stringify(cp.result && cp.result.structuredContent));


    const passport = tools.find((t) => t.name === "passport-photo");
    check("tools/list: passport-photo schema carries country options",
      !!(passport && passport.inputSchema.properties.options &&
         passport.inputSchema.properties.options.properties.country &&
         passport.inputSchema.properties.options.properties.country.enum.includes("india-oci")));
    const pp = await rpc("tools/call", { name: "passport-photo",
      arguments: { inputs: [path.join(docs, "passport-selfie.png")], options: { country: "us" } } });
    check("passport-photo: ok via MCP and output written alongside input",
      !!(pp.result && pp.result.isError === false &&
         fs.existsSync(path.join(docs, "passport-selfie-passport-us.jpg"))),
      JSON.stringify(pp.result && pp.result.structuredContent));

    const denied = await rpc("tools/call", { name: "merge-pdf", arguments: { inputs: [outside] } });
    check("safety: input outside allowed folders refused (-32602)", !!(denied.error && denied.error.code === -32602 && /outside the allowed folders/.test(denied.error.message)), JSON.stringify(denied));

    const badOpt = await rpc("tools/call", { name: "compress-pdf", arguments: { inputs: [path.join(docs, "scan.pdf")], options: { nope: 1 } } });
    check("safety: unknown option refused (-32602)", !!(badOpt.error && badOpt.error.code === -32602), JSON.stringify(badOpt));

    const badTool = await rpc("tools/call", { name: "no-such-tool", arguments: {} });
    check("safety: unknown tool refused (-32602)", !!(badTool.error && badTool.error.code === -32602));

    const logFile = path.join(home, ".toolcrate", "mcp-calls.log");
    const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8") : "";
    check("call log: successful calls recorded", log.includes("\"merge-pdf\"") && log.includes("\"compress-pdf\"") && log.includes("\"passport-photo\""));
  } finally {
    child.stdin.end();
    child.kill();
    fs.rmSync(home, { recursive: true, force: true });
  }

  console.log("\nmcp: " + passed + " passed, " + failed + " failed");
  process.exitCode = failed ? 1 : 0;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
