// PDF tools — powered by pdf-lib, fully client-side.
(function () {
  const { PDFDocument, degrees } = window.PDFLib;

  // ----- cores (shared verbatim with the CLI) -----
  ToolCores["merge-pdf"] = async function (buffers) {
    if (buffers.length < 2) throw new Error("Choose at least two PDFs.");
    const merged = await PDFDocument.create();
    for (const buf of buffers) {
      const src = await PDFDocument.load(buf);
      const pages = await merged.copyPages(src, src.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
    }
    return merged.save();
  };

  ToolCores["split-pdf"] = async function (buf, rangeSpec) {
    const src = await PDFDocument.load(buf);
    const total = src.getPageCount();
    if (rangeSpec) {
      const m = rangeSpec.match(/^(\d+)\s*-\s*(\d+)$/);
      if (!m) throw new Error("Range must look like 1-3.");
      const from = Math.max(1, +m[1]), to = Math.min(total, +m[2]);
      if (to < from) throw new Error("That range is outside the document (it has " + total + " pages).");
      const doc = await PDFDocument.create();
      const idx = []; for (let i = from - 1; i < to; i++) idx.push(i);
      (await doc.copyPages(src, idx)).forEach((p) => doc.addPage(p));
      return { mode: "range", artifacts: [{ name: "pages-" + from + "-" + to + ".pdf", bytes: await doc.save() }] };
    }
    const artifacts = [];
    for (let i = 0; i < total; i++) {
      const doc = await PDFDocument.create();
      const [p] = await doc.copyPages(src, [i]);
      doc.addPage(p);
      artifacts.push({ name: "page-" + (i + 1) + ".pdf", bytes: await doc.save() });
    }
    return { mode: "pages", artifacts };
  };

  ToolCores["rotate-pdf"] = async function (buf, angle) {
    const doc = await PDFDocument.load(buf);
    doc.getPages().forEach((p) => p.setRotation(degrees((p.getRotation().angle + angle) % 360)));
    return doc.save();
  };

  ToolCores["images-to-pdf"] = async function (items) {
    if (!items.length) throw new Error("Choose at least one image.");
    const doc = await PDFDocument.create();
    for (const it of items) {
      const u8 = it.bytes instanceof Uint8Array ? it.bytes : new Uint8Array(it.bytes);
      const isPng = u8[0] === 0x89 && u8[1] === 0x50; // \x89P — else assume JPEG, as the GUI's accept filter does
      const img = isPng ? await doc.embedPng(u8) : await doc.embedJpg(u8);
      const page = doc.addPage([img.width, img.height]);
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    }
    return doc.save();
  };

  ToolRegistry.register({
    id: "merge-pdf", name: "Merge PDF", category: "PDF", icon: "📑",
    description: "Combine several PDFs into one, in the order you add them.",
    keywords: "pdf combine join merge",
    cli: {
      inputs: "combine", outputKind: "files", acceptExts: [".pdf"],
      examples: ["toolcrate merge-pdf a.pdf b.pdf", "toolcrate merge-pdf *.pdf --out-dir combined"],
      smoke: { argv: ["{DATA}/doc-a.pdf", "{DATA}/doc-b.pdf"] },
      async run(ctx) {
        const bytes = await ToolCores["merge-pdf"](ctx.entries.map((e) => e.bytes));
        return { artifacts: [{ name: "merged.pdf", bytes }] };
      },
    },
    render(c, H) {
      let files = [];
      const out = H.resultArea();
      c.append(
        H.dropzone({ accept: "application/pdf", multiple: true, label: "Drop PDFs here or click to choose (multiple)", onFiles: (f) => { files = f; } }),
        H.row(H.button("Merge PDFs", async (b) => {
          b.disabled = true; out.innerHTML = "";
          try {
            if (files.length < 2) throw new Error("Choose at least two PDFs.");
            const bytes = await ToolCores["merge-pdf"](await Promise.all(files.map((f) => f.arrayBuffer())));
            out.append(H.download(new Blob([bytes], { type: "application/pdf" }), "merged.pdf"));
          } catch (e) { out.append(H.el("div", "error", e.message)); }
          b.disabled = false;
        })),
        out
      );
    },
  });

  ToolRegistry.register({
    id: "split-pdf", name: "Split PDF", category: "PDF", icon: "✂️",
    description: "Extract a page range into a new PDF, or split every page into its own file (ZIP).",
    keywords: "pdf split extract pages separate",
    cli: {
      inputs: "single", outputKind: "files", acceptExts: [".pdf"],
      zipName: "split-pages.zip",
      options: [
        { name: "zip", kind: "shared", help: "Write the per-page PDFs as one ZIP (split-pages.zip) instead of separate files." },
        { name: "range", kind: "tool", type: "string", metavar: "<a-b>", help: "Page range to extract, e.g. 1-3. Without it, every page becomes its own PDF." },
      ],
      examples: ["toolcrate split-pdf doc.pdf --range 1-3", "toolcrate split-pdf doc.pdf --zip"],
      smoke: { argv: ["{DATA}/doc-a.pdf", "--range", "1-2"] },
      async run(ctx) {
        const spec = ctx.opts.range;
        if (spec !== undefined && !/^(\d+)\s*-\s*(\d+)$/.test(spec)) {
          return { usageError: "Range must look like 1-3." };
        }
        const { artifacts } = await ToolCores["split-pdf"](ctx.entries[0].bytes, spec || "");
        // With --zip the product is the ZIP alone (as in the GUI, whose
        // per-page output is split-pages.zip and nothing else).
        return { artifacts, zipReplaces: true };
      },
    },
    render(c, H) {
      let file = null;
      const range = document.createElement("input");
      range.type = "text"; range.placeholder = "Page range, e.g. 1-3 (leave empty = every page separately)";
      const out = H.resultArea();
      c.append(
        H.dropzone({ accept: "application/pdf", label: "Drop a PDF here or click to choose", onFiles: (f) => { file = f; } }),
        range,
        H.row(H.button("Split PDF", async (b) => {
          b.disabled = true; out.innerHTML = "";
          try {
            if (!file) throw new Error("Choose a PDF first.");
            const { mode, artifacts } = await ToolCores["split-pdf"](await file.arrayBuffer(), range.value.trim());
            if (mode === "range") {
              out.append(H.download(new Blob([artifacts[0].bytes], { type: "application/pdf" }), artifacts[0].name));
            } else {
              const zip = new JSZip();
              artifacts.forEach((a) => zip.file(a.name, a.bytes));
              out.append(H.download(await zip.generateAsync({ type: "blob" }), "split-pages.zip"));
            }
          } catch (e) { out.append(H.el("div", "error", e.message)); }
          b.disabled = false;
        })),
        out
      );
    },
  });

  ToolRegistry.register({
    id: "rotate-pdf", name: "Rotate PDF", category: "PDF", icon: "🔄",
    description: "Rotate every page of a PDF by 90°, 180° or 270°.",
    keywords: "pdf rotate turn pages",
    cli: {
      inputs: "single", outputKind: "files", acceptExts: [".pdf"],
      options: [
        { name: "angle", kind: "tool", type: "number", values: [90, 180, 270], default: 90, help: "Rotation in degrees, clockwise." },
      ],
      examples: ["toolcrate rotate-pdf scan.pdf", "toolcrate rotate-pdf scan.pdf --angle 180 -o fixed.pdf"],
      smoke: { argv: ["{DATA}/doc-a.pdf", "--angle", "90"] },
      async run(ctx) {
        const bytes = await ToolCores["rotate-pdf"](ctx.entries[0].bytes, ctx.opts.angle);
        return { artifacts: [{ name: "rotated.pdf", bytes }] };
      },
    },
    render(c, H) {
      let file = null;
      const sel = document.createElement("select");
      sel.innerHTML = '<option value="90">90° clockwise</option><option value="180">180°</option><option value="270">90° counter-clockwise</option>';
      const out = H.resultArea();
      c.append(
        H.dropzone({ accept: "application/pdf", label: "Drop a PDF here or click to choose", onFiles: (f) => { file = f; } }),
        H.row(H.el("label", null, "Rotation:"), sel),
        H.row(H.button("Rotate PDF", async (b) => {
          b.disabled = true; out.innerHTML = "";
          try {
            if (!file) throw new Error("Choose a PDF first.");
            const bytes = await ToolCores["rotate-pdf"](await file.arrayBuffer(), +sel.value);
            out.append(H.download(new Blob([bytes], { type: "application/pdf" }), "rotated.pdf"));
          } catch (e) { out.append(H.el("div", "error", e.message)); }
          b.disabled = false;
        })),
        out
      );
    },
  });

  ToolRegistry.register({
    id: "images-to-pdf", name: "Images to PDF", category: "PDF", icon: "🖼️",
    description: "Turn a set of images (JPG/PNG) into one PDF, one image per page.",
    keywords: "images pictures jpg png to pdf convert",
    cli: {
      inputs: "combine", outputKind: "files", acceptExts: [".jpg", ".jpeg", ".png"],
      examples: ["toolcrate images-to-pdf page1.png page2.jpg", "toolcrate images-to-pdf scans/ -o scans.pdf"],
      smoke: { argv: ["{DATA}/photo1.png", "{DATA}/photo2.jpg"] },
      async run(ctx) {
        const bytes = await ToolCores["images-to-pdf"](ctx.entries.map((e) => ({ bytes: e.bytes })));
        return { artifacts: [{ name: "images.pdf", bytes }] };
      },
    },
    render(c, H) {
      let files = [];
      const out = H.resultArea();
      c.append(
        H.dropzone({ accept: "image/jpeg,image/png", multiple: true, label: "Drop JPG/PNG images here or click to choose (multiple)", onFiles: (f) => { files = f; } }),
        H.row(H.button("Make PDF", async (b) => {
          b.disabled = true; out.innerHTML = "";
          try {
            if (!files.length) throw new Error("Choose at least one image.");
            const items = await Promise.all(files.map(async (f) => ({ bytes: await f.arrayBuffer() })));
            const bytes = await ToolCores["images-to-pdf"](items);
            out.append(H.download(new Blob([bytes], { type: "application/pdf" }), "images.pdf"));
          } catch (e) { out.append(H.el("div", "error", e.message)); }
          b.disabled = false;
        })),
        out
      );
    },
  });
})();
