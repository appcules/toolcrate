# Using the ToolCrate MCP server — let your AI agent do the file work, locally

The ToolCrate MCP server lets an AI agent that runs on your own computer —
Claude Code, Claude Desktop, or any other MCP client — use ToolCrate's
tools directly. You ask the agent in plain words; the agent hands the file
work to ToolCrate; ToolCrate does it on your machine. Your files are never
uploaded anywhere, and you never type a command-line flag.

This guide is for ToolCrate **v0.5.0 and later**, which is the first
release with the MCP server. The server is **off by default**: nothing
runs until you install the ToolCrate CLI and point your agent at it, as
described below.

## What it is

MCP (Model Context Protocol) is the standard way an AI agent talks to
outside tools. ToolCrate ships a small MCP server — started with
`toolcrate mcp` — that offers all 34 ToolCrate tools to a local agent.
When you ask the agent to convert photos, merge PDFs, or tidy a JSON
file, it can call the matching ToolCrate tool instead of trying to do
the work itself. The agent passes file paths; ToolCrate does the
processing on your device and hands back the result — usually just the
output file's location and a one-line summary.

One important limit, stated plainly: this works with **agents running
on your own computer**. An assistant running in the cloud cannot reach
a server on your machine, and ToolCrate does not build a bridge or
tunnel to make it do so — that would weaken the local-first promise
the feature exists to keep.

## Why it saves tokens (and what it doesn't claim)

When an agent does file work by itself, the file's contents typically
have to travel through the agent: read into its context, worked on,
and written back out — every page of a PDF or photo's data passing
through the model. With the MCP server, that round trip doesn't
happen. The agent sends ToolCrate a short instruction ("compress
this PDF", plus the file's path) and gets back a short answer
("done — here is the output file"). ToolCrate does the heavy work
locally, so the model never sees the file contents at all.

That is the mechanism, and it is real. What we have **not** done is
measure it: no token-saving benchmark has been run, so there is no
percentage or token count to quote here. The saving depends on the
file — bigger files save more — and we will publish numbers only
once they are measured.

## Before you start

You need the ToolCrate CLI. It ships as `toolcrate-cli-0.5.0.zip`
(Node 18 or later, no install, no dependencies to fetch, works
fully offline) — download it from the
[ToolCrate releases page](https://github.com/appcules/toolcrate/releases),
unzip it anywhere, and note the folder you put it in. You will need
the full path to the `toolcrate` launcher in that folder:

- macOS / Linux: `/path/to/toolcrate` (run `chmod +x toolcrate` first
  if your system says it is not executable)
- Windows: `C:\path\to\toolcrate.cmd`
- Anywhere, without a launcher: `node cli/toolcrate.js` inside the
  unzipped folder

Check it works before going further:

```sh
./toolcrate --version   # should print 0.5.0
./toolcrate --list      # should list all 34 tools
```

## Setup

### Claude Code

The quickest way, in a terminal:

```sh
claude mcp add toolcrate -- /path/to/toolcrate mcp
```

Replace `/path/to/toolcrate` with the real path from above. On
Windows use the full path to `toolcrate.cmd`.

Or add it by hand. Open `~/.claude.json` (create it if it does not
exist) and add a `toolcrate` entry under `mcpServers`:

```json
{
  "mcpServers": {
    "toolcrate": {
      "command": "/path/to/toolcrate",
      "args": ["mcp"]
    }
  }
}
```

Restart Claude Code (or run `/mcp` inside it) and look for
`toolcrate` in the MCP server list. If you only want it for one
project, put the same JSON in a `.mcp.json` file in that project's
folder instead.

### Claude Desktop

Claude Desktop reads its MCP servers from a config file. Quit
Claude Desktop first, then open the file for your system:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

Create the file if it does not exist, and add the same entry:

```json
{
  "mcpServers": {
    "toolcrate": {
      "command": "/path/to/toolcrate",
      "args": ["mcp"]
    }
  }
}
```

Use the full path to `toolcrate` (macOS/Linux) or `toolcrate.cmd`
(Windows). Save, reopen Claude Desktop, and check Settings →
Developer (or the tools icon in a chat) for the ToolCrate tools.

### Any other MCP client

Any client that can launch a local MCP server over stdio works the
same way: command is the path to the `toolcrate` launcher, the only
argument is `mcp`. There is no port, no URL, and no password — the
server speaks to the client through pipes, and only to the client
that launched it.

## Choosing which folders the agent may touch

By default the server only reads inputs from, and writes outputs to,
your **Documents** and **Downloads** folders. If the agent asks it to
work on a file anywhere else, the server refuses with a plain error.

To allow more folders — say a `Work` folder — create a file called
`mcp.json` in the `.toolcrate` folder in your home directory
(`~/.toolcrate/mcp.json` on macOS/Linux,
`C:\Users\<you>\.toolcrate\mcp.json` on Windows):

```json
{
  "allowedRoots": [
    "/Users/you/Documents",
    "/Users/you/Downloads",
    "/Users/you/Work"
  ]
}
```

Use your real paths (on Windows, backslashes as `C:\\Users\\you\\Work`).
Restart the MCP server — that means restarting the agent, or
reconnecting the server in it — for the change to take effect.
Only list folders you are comfortable letting the agent work in.
There is no way to give the agent the whole disk "just this once"
through this file; that is deliberate.

## Using it

Once connected, you don't use ToolCrate at all — you talk to your
agent, in plain words. The agent picks the tool and its settings;
you never type a CLI flag. Some examples:

- "Convert all the HEIC photos in my Downloads folder to JPG."
- "Merge these two PDFs into one."
- "Convert this ARW photo to JPG at full quality."
- "Compress this PDF so I can email it."
- "Make a QR code for my website and save it in Documents."
- "What's the word count of this document?"

A few things worth knowing about how it behaves:

- **Outputs go next to the input** unless you ask otherwise
  ("put the JPGs in a folder called Converted"). You can also ask
  for a different output folder by name.
- **Existing files are never overwritten.** If an output name is
  already taken, ToolCrate adds a `-1`, `-2` suffix instead. The
  agent has to be explicitly told to overwrite, and it won't be
  unless you ask for it.
- **Big jobs run the same way as small ones.** Converting a folder
  of photos is one request from you; the agent calls the tool once
  per file (or once for the folder) and reports back when done.
- **Quality is a choice, not a default you can't see.** For
  example, RAW to JPG has four levels — Preview (the JPEG inside
  the file, fastest), Fast, Balanced, and Full (slowest, best
  quality). If you don't say, it uses Fast. Say "full quality"
  when it matters, "fast preview" when it doesn't.

## What it can and can't do

**All 34 tools are available through MCP** — the server's list is
generated from the same registry as the CLI, so a tool added to
ToolCrate appears here automatically. They fall into four groups:

- **PDF (7):** merge, split, rotate, images-to-PDF, compress,
  Markdown to PDF, PDF to Markdown.
- **Images (6):** convert between PNG/JPG/WebP, resize & compress,
  rotate & flip, filters, HEIC to JPG, RAW to JPG.
- **Text & data (10):** JSON formatter and minifier, CSV to JSON,
  JSON to CSV, Base64, URL codec, hash generator, diff checker,
  word counter, case converter.
- **Generators & utilities (10):** password generator, UUID
  generator, timestamp converter, colour converter, QR generator,
  unit converter, ZIP creator, age, BMI, and percentage calculators.

**It can:**

- Process files inside your allowed folders, and write outputs
  there.
- Work on text you paste in the chat (for the text tools), without
  any file at all.
- Be used by any local MCP client, not just Claude.

**It can't:**

- Reach files outside your allowed folders, or the internet — the
  server makes no network calls, ever.
- Delete, move, or edit files in place. ToolCrate tools only
  create new output files.
- Reach your machine from a cloud agent, as noted above.
- Run at all unless you configured your agent to launch it — it
  is off by default, and there is no background service to
  forget about.

## Checking what the agent did

Every call the agent makes is written to a local log file, one
line per call: time, tool, inputs, outputs, and whether it
worked. The file is:

- macOS/Linux: `~/.toolcrate/mcp-calls.log`
- Windows: `C:\Users\<you>\.toolcrate\mcp-calls.log`

To read it, run:

```sh
toolcrate mcp --log
```

(Use the full path to the launcher if `toolcrate` is not on your
system's PATH.) If the log file does not exist yet, that just means
no call has been made.

## Troubleshooting

**The server doesn't show up in your agent at all.**

- Check the path in the config: it must be the full, exact path
  to the `toolcrate` launcher (or `toolcrate.cmd` on Windows).
  A relative path, or a path with a typo, fails silently in
  most clients.
- Run `./toolcrate --version` in a terminal first. If that
  fails, the CLI itself isn't working — check Node is installed
  (`node --version` should print v18 or later) and the launcher
  is executable (`chmod +x toolcrate` on macOS/Linux).
- In Claude Code, run `/mcp` and look for an error next to
  `toolcrate`; in Claude Desktop, check Settings → Developer
  after restarting the app. A config file with a JSON error
  (a missing comma or bracket) stops the whole file loading,
  so paste your config into a JSON checker if in doubt.

**The server shows up, but a tool is missing from the list.**

- The list is generated from the installed CLI, so first check
  the version: `./toolcrate --version` should be 0.5.0 or later.
  An older CLI has fewer tools.
- `toolcrate --list` in a terminal shows what the server should
  offer. If a tool is there but not in the agent, restart the
  agent — most clients only read the tool list at launch.

**"Outside the allowed folders" error.**

- The file is not under Documents or Downloads (or whatever you
  listed in `~/.toolcrate/mcp.json`). Either move the file into
  an allowed folder, or add its folder to `allowedRoots` and
  restart the agent. Note that the server resolves shortcuts and
  symlinks, so a folder reached through a link still counts as
  its real location.

**"Unknown option" or "unknown tool" error.**

- The agent invented an option the tool doesn't have. This is an
  agent mistake, not yours: ask it to try again, or to check the
  tool's options first. If it keeps happening with one tool,
  tell the agent to use the plain defaults.

**Outputs went somewhere unexpected.**

- By default, outputs land next to the first input file. If you
  want them elsewhere, say so ("save them in Downloads/Converted")
  or set an output folder in your request.

**The server starts, then stops immediately.**

- Run it by hand to see the error: `./toolcrate mcp` in a
  terminal. It prints a line like `toolcrate mcp: serving 33
  tools on stdio (allowed folders: ...)` and waits for input.
  If it exits at once, the error on screen is the cause — most
  often a bad `mcp.json` (invalid JSON in
  `~/.toolcrate/mcp.json`). Delete or fix that file and try
  again.

**Still stuck?**

- The design doc (`docs/design-mcp-server.md`) describes the
  safety model and protocol in full. Or ask in
  [ToolCrate Discussions](https://github.com/appcules/toolcrate/discussions)
  — say which agent you use, paste the exact error, and say
  what you were trying to do.
