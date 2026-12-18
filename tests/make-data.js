// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// Generates the test fixtures in tests/data/ — images, PDFs, CSV, JSON, text.
const fs = require("fs");
const path = require("path");
const sharp = require("/home/hatch/workspace/appcules-logo/node_modules/sharp");
const { PDFDocument, rgb } = require("pdf-lib");

const dir = path.join(__dirname, "data");
fs.mkdirSync(dir, { recursive: true });

(async () => {
  // images: known sizes and solid colors
  await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 217, g: 119, b: 87 } } })
    .png().toFile(path.join(dir, "photo1.png"));
  await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 30, g: 90, b: 160 } } })
    .jpeg().toFile(path.join(dir, "photo2.jpg"));
  await sharp({ create: { width: 200, height: 100, channels: 3, background: { r: 40, g: 160, b: 90 } } })
    .png().toFile(path.join(dir, "small.png"));

  // PDFs: doc-a has 3 pages, doc-b has 2 pages, each labelled
  async function makePdf(name, pages) {
    const doc = await PDFDocument.create();
    for (let i = 0; i < pages; i++) {
      const p = doc.addPage([400, 300]);
      p.drawText(name + " page " + (i + 1), { x: 40, y: 150, size: 20, color: rgb(0.1, 0.1, 0.1) });
    }
    fs.writeFileSync(path.join(dir, name + ".pdf"), await doc.save());
  }
  await makePdf("doc-a", 3);
  await makePdf("doc-b", 2);

  fs.writeFileSync(path.join(dir, "data.csv"), "name,age,city\nAda,36,London\nAlan,41,Manchester\nGrace,45,New York\n");
  fs.writeFileSync(path.join(dir, "data.json"), JSON.stringify([{ name: "Ada", age: 36 }, { name: "Alan", age: 41 }], null, 2));
  fs.writeFileSync(path.join(dir, "notes.txt"), "The quick brown fox.\nJumps over the lazy dog!\n");
  console.log("fixtures:", fs.readdirSync(dir).join(", "));
})();
