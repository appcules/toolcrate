# Design: ToolCrate MCP server — AI agents delegate, ToolCrate processes, files stay home

Status: **Approved Dec 6, 2026 — all §9 recommendations accepted
(Anand). Phases 0–1 built on `feature/mcp-server`: `toolcrate mcp`
(stdio), all 30 tools eligible and declared, allowed-folders config,
call log; tests/mcp.js 15/15, conformance 124/124, parity 36/36,
CLI e2e 18/18.**
Requested: Dec 6, 2026 (Anand): "built in toolcrate mcp server so
that your ai agent can pass eligible requests for local processing."
Filed as GitHub Issue #11 in parallel with this doc.

The one-sentence version: ToolCrate grows an MCP (Model Context
Protocol) server that exposes its 30 tools to AI agents, so when a
user asks an agent to compress a PDF or convert a folder of HEIC
photos, the agent can hand the job to ToolCrate on the user's own
machine instead of uploading the files to a cloud service.

---

## 1. What exists today

- **30 tools**, each registered once in the ToolRegistry with a
  declarative `cli` descriptor (inputs class, options, examples —
  see `docs/design-cli.md` §3/§5.5). Help text and argument parsing
  are *generated* from those descriptors, never hand-written.
- **The CLI (v0.4.0)** runs every tool's core under Node from the
  same registry, behind one uniform flag grammar, one `--json`
  result envelope (`{tool, version, ok, results[]}`), and one
  exit-code table (0/1/2/3). It ships as a dependency-free zip
  (`toolcrate-cli-<version>.zip`, Node 18+, no npm install).
- **Every current tool is local and deterministic.** No tool in the
  registry needs the network. That is what makes "eligible
  requests" a meaningful category: eligibility is a property a tool
  either has by construction or doesn't have at all.
- The desktop app is Tauri (webview front-end, thin Rust shell);
  the CLI is plain Node. The MCP server is a Node-side feature —
  it belongs with the CLI, not inside the webview.

## 2. The honest headline: which agents can reach it?

An MCP server in ToolCrate listens where ToolCrate runs — **on the
user's machine**. That splits the agent world in two:

- **Local agents** (Claude Code, Claude Desktop, and any MCP client
  running on the user's own computer) can spawn or reach a local
  server directly. This works today, with no new infrastructure.
- **Cloud agents** (an assistant running on a remote VM, like Muse
  in the cloud) **cannot reach the user's localhost** — not without
  a bridge or tunnel, which would punch a hole in exactly the
  local-first guarantee this feature exists to protect.

**Recommendation: v1 serves local agents.** The design keeps the
door open for a future, user-initiated, outbound-only bridge
(§8, Decision 1), but v1 does not build one, and the feature is
never described as working with cloud agents until it actually
does. ToolCrate's whole pitch is that the honest version of the
claim is the product.

## 3. Architecture options

### A. MCP mode inside the CLI ⭐ recommended

A new mode of the existing CLI: `toolcrate mcp` starts a server on
**stdio** speaking JSON-RPC (the MCP base protocol). An MCP client
launches it as a subprocess, exactly as MCP servers are normally
launched:

```json
{
  "mcpServers": {
    "toolcrate": { "command": "toolcrate", "args": ["mcp"] }
  }
}
```

- `tools/list` is **generated from the registry**, the same way
  `--help` and `--list` already are: each tool's `cli` descriptor
  (inputs class + option declarations) becomes an MCP tool
  definition — name, description, JSON Schema for inputs. A tool
  that registers tomorrow appears in the server the moment it is
  marked eligible (§4); nobody maintains a second list.
- `tools/call` dispatches into the **same run path the CLI uses**
  and returns the CLI's existing `--json` result object as the
  structured result, plus a one-line human summary as text content.
  One implementation, three front-ends (GUI, CLI, MCP) — the
  "same process" rule from the CLI design, extended.
- Zero new runtime surface: stdio is pipes, not sockets. Nothing
  listens on any port; nothing is reachable from the network, or
  from anything except the process that launched the server.
- Ships in the existing CLI zip. No new artifact, no installer
  change; `toolcrate --version` parity already exists.

### B. Server inside the desktop (Tauri) app — phase 2, not v1

The app hosts an HTTP MCP endpoint on 127.0.0.1 with a per-install
token, plus the enable toggle and activity-log UI (§6).

- Pros: a visible home for consent and the activity log; agents
  that cannot spawn subprocesses could connect.
- Cons: the app must be running for the server to exist; an HTTP
  listener — even loopback-only — is a larger attack and support
  surface than stdio pipes; the Rust shell grows real networking
  code it has never needed.
- Verdict: worth doing **after** A proves demand, as the consent/
  visibility layer — not as the first transport.

### C. Separate standalone `toolcrate-mcp` package — rejected

A third artifact to version, sign, document and support, whose
entire job duplicates A's. The CLI zip already contains every
core and already solved distribution. Rejected on the same
grounds the CLI design rejected a divergent registry: two homes
for one capability will drift.

**Recommendation: Option A**, with B as a planned phase 2.

## 4. Eligibility — a per-tool, declared property

"Eligible" is decided per tool, in the open, in the registry:

- The `cli` descriptor gains one field: `mcp: true | false`.
  The registry lint (conformance suite, §7) **requires the field
  to be present** on every tool — eligibility is always a
  deliberate decision, never a default nobody chose. A future
  tool that needs the network, an account, or a cloud model is
  marked `false` at birth and simply never appears in
  `tools/list`.
- All 30 current tools are local and deterministic, so all 30
  are proposed `mcp: true` for v1 — including the image tools and
  HEIC, whose cores the CLI already runs under Node.
- Tools take **file paths, not file bytes**, as inputs (paths
  must be absolute). The agent learns what the user tells it;
  ToolCrate never receives file contents through the
  conversation, and results come back as output paths + the
  standard result envelope. Large results are never inlined.
- Generators (`password-generator`, `uuid-generator`) return
  their values as data, like the CLI's `--json` payloads.

## 5. The tool-call contract

Generated from the same descriptors as the CLI, so an agent that
knows one tool's shape knows all thirty:

```jsonc
// tools/call  →  name: "compress-pdf"
// arguments:
{
  "inputs": ["/Users/anand/Documents/tax-return.pdf"],
  "options": { "quality": 72 },          // the CLI's flags, as an object
  "outDir": "/Users/anand/Documents/out", // optional; CLI rules apply
  "force": false                          // CLI collision rules apply (§5.3 of the CLI design)
}
// result: the CLI --json envelope, verbatim, as structured content
{
  "tool": "compress-pdf", "version": "0.4.0", "ok": true,
  "results": [{ "input": "…/tax-return.pdf", "status": "ok",
    "outputs": [{ "file": "…/out/tax-return-compressed.pdf", "bytes": 812345 }],
    "error": null }]
}
```

- Option names, types and defaults are the CLI's — the JSON
  Schema in `tools/list` is generated from the same declarations
  that generate `--help`. An agent reading the schema and a human
  reading the help page are reading one source of truth.
- Errors map onto MCP errors with the CLI's plain-language
  message (`<tool>: <input>: <what went wrong>`); usage errors
  (bad option, missing input) are protocol-level errors, run
  failures are result-level (`ok: false`), mirroring the
  exit-code table's distinction between 2 and 1/3.
- Long jobs (bulk HEIC) report progress through MCP progress
  notifications when the client supports them; the final result
  is the same envelope either way.

## 6. Safety & consent model

The server runs with the user's own filesystem permissions, at
an agent's request. That is the feature — and the risk. The
bounds, in order of importance:

1. **Off by default, and stdio-only in v1.** Nothing runs unless
   the user installed the CLI and configured their agent to
   launch it. There is no listener to attack; the only caller
   is the process the user themselves connected.
2. **Allowed folders.** The server only reads inputs under, and
   only writes outputs under, folders the user lists in a small
   config (`~/.toolcrate/mcp.json`: `allowedRoots`, defaulting
   to the user's Documents and Downloads). A call naming a path
   outside every allowed root is refused with a plain error the
   agent can relay. This is the control that turns "the agent
   can process files" into "the agent can process files *here*".
3. **ToolCrate tools only create outputs.** No tool deletes,
   moves, or edits in place; the CLI's never-overwrite-without-
   `--force` rule applies unchanged, and `force` defaults off
   in every MCP call. The worst case of a confused call is a
   new file in an allowed folder.
4. **A log of every call.** Each `tools/call` appends one line
   (time, tool, inputs, outputs, status) to a local log file
   the user can open from the CLI (`toolcrate mcp --log`) —
   and, in phase 2, in the app's activity view. What the agent
   did is never invisible.
5. **No network, ever.** The server makes no outbound calls —
   same promise as the app, enforceable by the same lint the
   AI tool-builder design already specifies (no `fetch`/XHR in
   shipped cores).

Phase 2 (desktop app) adds the visible layer: an enable toggle,
the activity log in-app, and optional per-call approval prompts
for users who want a human in the loop.

## 7. Implementation & testing

- **Protocol layer:** a minimal hand-rolled JSON-RPC/MCP subset
  (`initialize`, `tools/list`, `tools/call`, `ping`) in
  `cli/mcp.js` — a few hundred lines, **zero new dependencies**,
  preserving the CLI zip's no-install property. The official MCP
  SDK is the alternative (Decision 2); the subset ToolCrate
  needs is small and stable, and the protocol surface is pinned
  by tests either way.
- **Dispatch:** `tools/call` reuses the CLI's own runner — the
  same code path that produces `--json` output — so MCP results
  and CLI results cannot diverge. Parity is inherited, not
  re-tested into existence.
- **Tests:**
  - *Protocol tests:* spawn `toolcrate mcp`, run the handshake,
    assert `tools/list` returns exactly the eligible set with
    schemas that validate; malformed requests get protocol
    errors, not crashes.
  - *Parity:* for a fixture set per tool category, `tools/call`
    output equals the CLI's `--json` output (same comparator
    approach as the existing parity suite).
  - *Safety tests:* a path outside the allowed roots is refused;
    an existing output without `force` is refused/suffixed per
    the CLI rule; a tool marked `mcp: false` never appears.
  - *Real-client smoke test:* connect one real MCP client
    (Claude Code or the MCP inspector) and run three tools
    end-to-end before release.
- **Conformance:** the registry lint grows one rule — every
  tool declares `mcp:` — joining the existing CLI conformance
  suite, so a future tool cannot silently become agent-visible.

## 8. Phasing

| Phase | Scope | Size |
|---|---|---|
| **0 — Spike** | stdio handshake + `tools/list` generation + 3 tools (`json-formatter`, `merge-pdf`, `compress-pdf`) end-to-end with a real MCP client | **S** |
| **1 — v1** | all eligible tools, allowed-folders config, call log, protocol + parity + safety tests, README/docs with client setup snippets (Claude Code, Claude Desktop) | **M** |
| **2 — App layer** | desktop app: enable toggle, activity-log view, optional per-call approval; loopback HTTP transport with per-install token for clients that can't spawn processes | **M–L** |
| **3 — maybe never** | a user-initiated, outbound-only bridge for cloud agents | **L** — only on demonstrated demand, and only if it can be built without weakening §6 |

## 9. Decisions needed from Anand

1. **Audience for v1:** local agents only ⭐ / design the
   cloud-agent bridge now (bigger, riskier, §2).
2. **Protocol layer:** hand-rolled minimal subset, zero new
   dependencies ⭐ / adopt the official MCP SDK as a shipped
   dependency.
3. **Eligibility:** explicit `mcp:` flag required per tool in
   the registry ⭐ / default-eligible unless a tool opts out.
4. **Allowed folders:** restrict to a user-configured list,
   defaulting to Documents + Downloads ⭐ / allow any path the
   user can access.
5. **Ship vehicle:** inside the CLI zip as `toolcrate mcp` ⭐ /
   separate download.

On approval, the build proceeds phase by phase on a branch —
spike first, tests green at each phase — and each release is
proposed, not shipped, for your go-ahead, same as previous
ToolCrate releases.
