// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Generates the per-tool reference section of the User Guide from the tool
// registry — so the guide stays current with every release.
//
// Usage:
//   node scripts/generate-user-guide.mjs           # regenerate in place
//   node scripts/generate-user-guide.mjs --check   # exit 1 if the guide is stale
//
// How it works:
//   - Loads the registry exactly the way the CLI does (cli/load.js), so the
//     tool list, names, descriptions, options and examples are the same
//     ones the app and the CLI use. A tool added to the registry appears
//     in the guide on the next run; a removed tool disappears.
//   - Hand-written prose lives in docs/user-guide.md OUTSIDE the generated
//     region, and per-tool "when to use it" notes live in
//     docs/guide-source/tool-notes.json. The generator only rewrites the
//     text between the markers:
//       <!-- BEGIN GENERATED REFERENCE - do not edit by hand -->
//       <!-- END GENERATED REFERENCE -->
//     Everything else in the file is left untouched.
//   - The header line ("For ToolCrate vX.Y.Z — N tools") is refreshed from
//     config.js and the registry count.
//   - --check compares the regenerated reference with what is in the file
//     and fails if they differ, so the release checklist (and CI, if wired
//     in) can catch a guide that was not regenerated after a tool change.
//
// A tool with no entry in tool-notes.json falls back to its registry
// description and is reported at the end of the run — add a note rather
// than letting the fallback stand.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { registry } = require(join(root, "cli", "load.js"));
const config = globalThis.APP_CONFIG || require(join(root, "config.js")).APP_CONFIG || { version: "?" };

const GUIDE = join(root, "docs", "user-guide.md");
const NOTES = join(root, "docs", "guide-source", "tool-notes.json");
const BEGIN = "<!-- BEGIN GENERATED REFERENCE - do not edit by hand -->";
const END = "<!-- END GENERATED REFERENCE -->";

const notes = existsSync(NOTES) ? JSON.parse(readFileSync(NOTES, "utf8")) : {};
const tools = registry.tools;
const categories = [...new Set(tools.map((t) => t.category))];

function fmtOption(o) {
  const values = o.values ? ` (${o.values.join(" / ")})` : "";
  const def = o.default !== undefined ? ` — default: \`${o.default}\`` : "";
  const help = o.help ? ` — ${o.help}` : "";
  return `- **--${o.name}**${values}${def}${help}`;
}

function toolSection(t) {
  const c = t.cli || {};
  const n = notes[t.id] || {};
  const lines = [];
  lines.push(`### ${t.name} (\`${t.id}\`)`);
  lines.push("");
  lines.push(t.description);
  lines.push("");
  if (n.use) lines.push(`**When to use it:** ${n.use}`);
  if (n.tips) lines.push(`**Tips:** ${n.tips}`);
  if (n.use || n.tips) lines.push("");
  if (c.acceptExts?.length) lines.push(`**Accepts:** ${c.acceptExts.join(", ")}`);
  // Registry input classes are jargon ("combine", "text") — say what they
  // mean in plain language instead of printing the class name.
  const INPUT_WORDS = {
    combine: "Several files, combined into one result",
    single: "One file",
    batch: "One or more files, processed one at a time",
    text: "Text — a file, pasted text, or piped input",
    none: "No input — generates its own output",
  };
  if (c.inputs) lines.push(`**Input:** ${INPUT_WORDS[c.inputs] || c.inputs}`);
  lines.push(`**MCP:** ${c.mcp ? "yes — available to AI agents via `toolcrate mcp`" : "no — GUI and CLI only"}`);
  lines.push("");
  const opts = c.options || [];
  if (opts.length) {
    lines.push("**Options:**");
    lines.push("");
    for (const o of opts) lines.push(fmtOption(o));
    lines.push("");
  } else {
    lines.push("**Options:** none beyond the shared CLI flags (see [Shared CLI flags](#shared-cli-flags)).");
    lines.push("");
  }
  const examples = c.examples || [];
  if (examples.length) {
    lines.push("**CLI examples:**");
    lines.push("");
    lines.push("```sh");
    for (const e of examples) lines.push(e);
    lines.push("```");
    lines.push("");
  }
  return lines.join("\n");
}

function generate() {
  const out = [];
  out.push("_Generated from the tool registry by `scripts/generate-user-guide.mjs` — do not edit this section by hand. " + `ToolCrate v${config.version}, ${tools.length} tools._`);
  out.push("");
  for (const cat of categories) {
    out.push(`## ${cat}`);
    out.push("");
    for (const t of tools.filter((x) => x.category === cat)) out.push(toolSection(t));
  }
  return out.join("\n").trimEnd() + "\n";
}

const current = readFileSync(GUIDE, "utf8");
const b = current.indexOf(BEGIN);
const e = current.indexOf(END);
if (b === -1 || e === -1 || e < b) {
  console.error(`error: ${GUIDE} is missing the generated-reference markers.`);
  process.exit(2);
}
const generated = generate();
const next = current.slice(0, b + BEGIN.length) + "\n\n" + generated + "\n" + current.slice(e);

// Refresh the version/tool-count line near the top of the guide.
const refreshed = next.replace(
  /For ToolCrate v[0-9.]+ — \d+ tools\./,
  `For ToolCrate v${config.version} — ${tools.length} tools.`,
);

const missing = tools.filter((t) => !notes[t.id]).map((t) => t.id);
const check = process.argv.includes("--check");
if (check) {
  if (refreshed !== current) {
    console.error("user guide is stale: run `node scripts/generate-user-guide.mjs` and commit the result.");
    process.exit(1);
  }
} else {
  writeFileSync(GUIDE, refreshed);
  console.log(`user-guide.md regenerated: ${tools.length} tools in ${categories.length} categories (v${config.version}).`);
}
if (missing.length) {
  console.log(`note: ${missing.length} tool(s) have no entry in docs/guide-source/tool-notes.json (using registry description as fallback): ${missing.join(", ")}`);
} else {
  console.log("note: every tool has a hand-written note in docs/guide-source/tool-notes.json.");
}
