// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// PDF → Markdown tests (Issue #12 phase 2): round-trip through the
// phase-1 core (whose structure we control), a known fixture, and the
// honest scan case. Extraction quality on arbitrary real-world PDFs is
// best-effort by design; these tests pin the structural contract.
"use strict";
const fs = require("fs");
const path = require("path");

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("FAIL  " + name + (extra ? " — " + extra : "")); }
}

async function main() {
  const env = require("../cli/load");
  const cores = env.cores;
  const DATA = path.join(__dirname, "data");

  const md = [
    "# Quarterly Report", "",
    "A paragraph with **bold** and a [link](https://example.com) inside it, long enough to wrap across the page so the line joining gets exercised properly.", "",
    "## Items", "",
    "- First item with enough text to wrap onto a second line for the hanging indent reconstruction to matter here",
    "- Second item",
    "1. Numbered one",
    "2. Numbered two", "",
    "Closing paragraph after the list, separated by normal paragraph spacing.",
  ].join("\n");

  const pdf = await cores["markdown-to-pdf"](md, { pageSize: "letter", margin: "normal" }, {});
  check("phase-1 core produced a PDF", pdf.bytes && pdf.bytes.length > 500);

  const out = await cores["pdf-to-markdown"](pdf.bytes);
  check("round-trip: not empty", out.empty === false);
  check("round-trip: H1 recovered", out.markdown.includes("# Quarterly Report"), out.markdown.slice(0, 120));
  check("round-trip: H2 recovered", out.markdown.includes("## Items"));
  check("round-trip: paragraph text recovered and joined", out.markdown.includes("long enough to wrap across the page so the line joining gets exercised"));
  check("round-trip: list items recovered", out.markdown.includes("- First item") && out.markdown.includes("- Second item"));
  check("round-trip: numbered items recovered as list items", /- Numbered one/.test(out.markdown) && /- Numbered two/.test(out.markdown));
  check("round-trip: closing paragraph is its own block", out.markdown.includes("\n\nClosing paragraph after the list"));

  const docA = fs.readFileSync(path.join(DATA, "doc-a.pdf"));
  const a = await cores["pdf-to-markdown"](new Uint8Array(docA));
  check("doc-a: three pages of text", a.pages === 3 && a.markdown.includes("doc-a page 1") && a.markdown.includes("doc-a page 3"));

  // a PDF with no text layer (an image wrapped in a page) is a scan to us
  const png = fs.readFileSync(path.join(DATA, "photo1.png"));
  const imgPdf = await cores["images-to-pdf"]([{ bytes: new Uint8Array(png) }]);
  const scan = await cores["pdf-to-markdown"](imgPdf);
  check("scan: reported empty, honestly", scan.empty === true);

  console.log("\npdf-to-markdown: " + passed + " passed, " + failed + " failed");
  process.exitCode = failed ? 1 : 0;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
