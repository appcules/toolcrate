# ToolCrate CLI

Every ToolCrate tool, from the command line — the same code the desktop
app runs, with one uniform interface:

```
toolcrate <tool> [shared flags] [tool options] <inputs...>
toolcrate --list            # all tools
toolcrate --version         # the ToolCrate version this CLI matches
toolcrate <tool> --help     # generated help: usage, shared flags,
                            # tool options, examples
```

Requires **Node.js 18+**. No install, no dependencies to fetch, works
fully offline.

## Run it

Unzip anywhere, then:

```
./toolcrate --list          # macOS/Linux (chmod +x toolcrate if needed)
toolcrate.cmd --list        # Windows
node cli/toolcrate.js --list  # anywhere, no launcher needed
```

## The uniform interface

- Shared flags mean the same thing for every tool: `-o/--output`,
  `--out-dir`, `--force`, `--recursive`, `--json`, `--quiet`,
  `--verbose`, `--help`. Shared concepts have one name everywhere:
  `--quality`, `--dpi`, `--mode`, `--encode`/`--decode`, `--count`,
  `--zip`.
- `-` reads stdin / writes stdout. Binary output reaches stdout only
  via `-o -`, never by accident.
- Existing files are never overwritten (a `-1` suffix is added);
  `--force` overwrites.
- Exit codes: 0 success · 1 partial success (some inputs failed,
  successes are on disk) · 2 usage error (nothing ran) · 3 total
  failure.
- `--json` prints one result envelope for every tool:
  `{ tool, version, ok, results: [{ input, status, outputs, error }] }`.

## MCP server — let an AI agent use the tools locally

`toolcrate mcp` starts a Model Context Protocol server on stdio that
exposes ToolCrate's eligible tools to a local AI agent (Claude Code,
Claude Desktop, any MCP client). The agent passes file paths; the
processing happens here, on this machine — files are never uploaded
anywhere. Off unless you configure it; there is no network listener.

Point your MCP client at it:

```json
{
  "mcpServers": {
    "toolcrate": { "command": "/path/to/toolcrate", "args": ["mcp"] }
  }
}
```

Safety: the server only reads inputs and writes outputs inside your
allowed folders — by default `~/Documents` and `~/Downloads`. To
change them, create `~/.toolcrate/mcp.json`:

```json
{ "allowedRoots": ["/Users/you/Documents", "/Users/you/Work"] }
```

Outputs are never overwritten (the usual `-1` suffix rule applies),
and every agent-initiated call is logged — review it any time with
`toolcrate mcp --log`. Design: `docs/design-mcp-server.md`.

## Notes

- HEIC decoding uses libheif (LGPL-3.0), shipped unmodified as its own
  files under `vendor/libheif/` — see `vendor/NOTICE-cli-codecs.md`.
- WebP has no pure-JavaScript codec, so the CLI reports a precise
  per-file error for WebP input/output; the desktop app handles WebP
  as before.
