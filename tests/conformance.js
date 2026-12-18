// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// CLI conformance suite (design-cli.md §5): mechanically checks EVERY
// tool that carries a `cli` descriptor against the uniform-interface
// contract — shared flags accepted, unknown flag → exit 2, --json schema,
// generated-help completeness, and a registry lint that rejects synonyms
// for shared concepts. A tool that breaks the contract fails here, not
// in code review. Tools without a cli descriptor must be on the explicit
// GUI-only allowlist below (it may only shrink).
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const CLI = path.join(ROOT, "cli", "toolcrate.js");
const DATA = path.join(__dirname, "data");
const env = require(path.join(ROOT, "cli", "load.js"));
const engine = require(path.join(ROOT, "cli", "toolcrate.js"));

// Tools legitimately without a CLI version. After Wave 3 (pure-JS raster
// backend), every tool has one — this set must stay empty.
const GUI_ONLY = new Set([]);

const results = [];
async function t(name, fn) {
  try { await fn(); results.push(["PASS", name]); console.log("PASS  " + name); }
  catch (e) { results.push(["FAIL", name + " :: " + e.message]); console.log("FAIL  " + name + " :: " + e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || "assertion failed"); }

function runCli(args, { input, cwd } = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    input, cwd: cwd || ROOT, encoding: "utf8", timeout: 60000,
  });
}
function validateEnvelope(out, toolId) {
  let envObj;
  try { envObj = JSON.parse(out); } catch { throw new Error("--json output is not JSON: " + out.slice(0, 200)); }
  assert(envObj.tool === toolId, "envelope.tool = " + envObj.tool);
  assert(typeof envObj.version === "string" && envObj.version.length > 0, "envelope.version missing");
  assert(typeof envObj.ok === "boolean", "envelope.ok not boolean");
  assert(Array.isArray(envObj.results) && envObj.results.length >= 1, "envelope.results missing/empty");
  for (const r of envObj.results) {
    assert("input" in r && "status" in r && Array.isArray(r.outputs), "result entry missing keys: " + JSON.stringify(r));
    assert(r.status === "ok" || r.status === "failed", "bad status " + r.status);
    for (const o of r.outputs) assert(typeof o.file === "string" && typeof o.bytes === "number", "output entry missing file/bytes");
    if (r.status === "failed") assert(typeof r.error === "string" && r.error.length > 0, "failed entry without error");
  }
  return envObj;
}

(async () => {
  const cliTools = env.registry.tools.filter((x) => x.cli);

  await t("every registered tool has a CLI descriptor or is allowlisted GUI-only", async () => {
    for (const tool of env.registry.tools) {
      assert(tool.cli || GUI_ONLY.has(tool.id), tool.id + " has no cli descriptor and is not on the GUI-only allowlist");
    }
  });

  await t("registry lint: no synonyms, shared concepts declared as shared, help metadata complete", async () => {
    for (const tool of cliTools) {
      const cli = tool.cli;
      assert(["text", "single", "batch", "combine", "none"].includes(cli.inputs), tool.id + ": bad inputs class " + cli.inputs);
      assert(Array.isArray(cli.examples) && cli.examples.length >= 1, tool.id + ": examples missing");
      assert(typeof cli.run === "function", tool.id + ": cli.run missing");
      const seen = new Set();
      for (const o of cli.options || []) {
        assert(!seen.has(o.name), tool.id + ": duplicate option --" + o.name);
        seen.add(o.name);
        if (o.kind === "shared") {
          assert(engine.CONCEPT_FLAGS[o.name], tool.id + ": --" + o.name + " declared shared but is not a shared concept");
        } else {
          assert(!engine.SHARED_NAMES.has(o.name), tool.id + ": --" + o.name + " is a shared concept name but declared as a tool flag");
          assert(!engine.SYNONYMS[o.name], tool.id + ": --" + o.name + " is a synonym for --" + engine.SYNONYMS[o.name] + " (one name per concept)");
          if (o.alias) assert(!["o", "h"].includes(o.alias) && !engine.SHARED_NAMES.has(o.alias), tool.id + ": alias -" + o.alias + " collides with a shared flag");
        }
      }
      // The generated parser must build without error.
      engine.resolveSpec(tool);
    }
  });

  await t("--list names every tool and --version matches config", async () => {
    const list = runCli(["--list"]);
    assert(list.status === 0, "--list exit " + list.status);
    for (const tool of env.registry.tools) assert(list.stdout.includes(tool.id), "--list missing " + tool.id);
    const ver = runCli(["--version"]);
    assert(ver.status === 0 && ver.stdout.trim() === env.config.version, "--version = " + ver.stdout);
  });

  await t("unknown tool and unknown global flag are usage errors (exit 2)", async () => {
    assert(runCli(["no-such-tool"]).status === 2, "unknown tool exit != 2");
    assert(runCli(["--no-such-flag"]).status === 2, "unknown flag exit != 2");
  });

  for (const tool of cliTools) {
    await t(tool.id + ": generated --help has the four contract sections", async () => {
      const h = runCli([tool.id, "--help"]);
      assert(h.status === 0, "help exit " + h.status + ": " + h.stderr);
      for (const section of ["\nUsage\n", "\nShared flags\n", "\nTool options\n", "\nExamples\n"]) {
        assert(h.stdout.includes(section), "help missing section " + JSON.stringify(section));
      }
      for (const f of ["--output", "--out-dir", "--force", "--recursive", "--json", "--quiet", "--verbose"]) {
        assert(h.stdout.includes(f), "help missing shared flag " + f);
      }
    });
    await t(tool.id + ": MCP eligibility is declared (design-mcp-server §4)", async () => {
      assert(tool.cli.mcp === true || tool.cli.mcp === false, "cli.mcp must be explicitly true or false, got " + tool.cli.mcp);
    });
    await t(tool.id + ": unknown flag is a usage error (exit 2)", async () => {
      const r = runCli([tool.id, "--definitely-bogus"]);
      assert(r.status === 2, "exit " + r.status);
    });
    if (tool.cli.smoke) {
      await t(tool.id + ": smoke run honors --json schema, shared flags, exit code", async () => {
        const smoke = tool.cli.smoke;
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tc-conf-"));
        const argv = (smoke.argv || []).map((a) => a.replaceAll("{DATA}", DATA).replaceAll("{TMP}", tmp));
        const r = runCli([tool.id, ...argv, "--json"], { input: smoke.stdin, cwd: tmp });
        const expected = smoke.exit !== undefined ? smoke.exit : 0;
        assert(r.status === expected, "exit " + r.status + " (want " + expected + "): " + r.stderr.slice(0, 300));
        const envObj = validateEnvelope(r.stdout, tool.id);
        assert(envObj.ok === (expected === 0), "envelope.ok disagrees with exit code");
        // Universal boolean shared flags must be accepted by every tool.
        const r2 = runCli([tool.id, ...argv, "--json", "--force", "--recursive", "--verbose", "--out-dir", tmp], { input: smoke.stdin, cwd: tmp });
        assert(r2.status === expected, "with shared flags: exit " + r2.status + ": " + r2.stderr.slice(0, 300));
        validateEnvelope(r2.stdout, tool.id);
        // --quiet silences the stderr summary but never the JSON envelope.
        const r3 = runCli([tool.id, ...argv, "--json", "--quiet"], { input: smoke.stdin, cwd: tmp });
        assert(r3.status === expected && r3.stderr === "", "--quiet run: exit " + r3.status + ", stderr not empty: " + r3.stderr.slice(0, 200));
        validateEnvelope(r3.stdout, tool.id);
      });
    }
  }

  const failed = results.filter((r) => r[0] === "FAIL");
  console.log("\n==== CONFORMANCE SUMMARY: " + (results.length - failed.length) + "/" + results.length + " passed ====");
  process.exitCode = failed.length ? 1 : 0;
})();
