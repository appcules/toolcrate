// PDF tools — powered by pdf-lib, fully client-side.
(function () {
  const { PDFDocument, degrees } = window.PDFLib;

  ToolRegistry.register({
    id: "merge-pdf", name: "Merge PDF", category: "PDF", icon: "📑",
    description: "Combine several PDFs into one, in the order you add them.",
    keywords: "pdf combine join merge",
    render(c, H) {
      let files = [];
      const out = H.resultArea();
      c.append(
        H.dropzone({ accept: "application/pdf", multiple: true, label: "Drop PDFs here or click to choose (multiple)", onFiles: (f) => { files = f; } }),
        H.row(H.button("Merge PDFs", async (b) => {
          b.disabled = true; out.innerHTML = "";
          try {
            if (files.length < 2) throw new Error("Choose at least two PDFs.");
            const merged = await PDFDocument.create();
            for (const f of files) {
              const src = await PDFDocument.load(await f.arrayBuffer());
              const pages = await merged.copyPages(src, src.getPageIndices());
              pages.forEach((p) => merged.addPage(p));
            }
            const bytes = await merged.save();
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
            const src = await PDFDocument.load(await file.arrayBuffer());
            const total = src.getPageCount();
            const spec = range.value.trim();
            if (spec) {
              const m = spec.match(/^(\d+)\s*-\s*(\d+)$/);
              if (!m) throw new Error("Range must look like 1-3.");
              const from = Math.max(1, +m[1]), to = Math.min(total, +m[2]);
              if (to < from) throw new Error("That range is outside the document (it has " + total + " pages).");
              const doc = await PDFDocument.create();
              const idx = []; for (let i = from - 1; i < to; i++) idx.push(i);
              (await doc.copyPages(src, idx)).forEach((p) => doc.addPage(p));
              out.append(H.download(new Blob([await doc.save()], { type: "application/pdf" }), "pages-" + from + "-" + to + ".pdf"));
            } else {
              const zip = new JSZip();
              for (let i = 0; i < total; i++) {
                const doc = await PDFDocument.create();
                const [p] = await doc.copyPages(src, [i]);
                doc.addPage(p);
                zip.file("page-" + (i + 1) + ".pdf", await doc.save());
              }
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
            const doc = await PDFDocument.load(await file.arrayBuffer());
            const angle = +sel.value;
            doc.getPages().forEach((p) => p.setRotation(degrees((p.getRotation().angle + angle) % 360)));
            out.append(H.download(new Blob([await doc.save()], { type: "application/pdf" }), "rotated.pdf"));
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
    render(c, H) {
      let files = [];
      const out = H.resultArea();
      c.append(
        H.dropzone({ accept: "image/jpeg,image/png", multiple: true, label: "Drop JPG/PNG images here or click to choose (multiple)", onFiles: (f) => { files = f; } }),
        H.row(H.button("Make PDF", async (b) => {
          b.disabled = true; out.innerHTML = "";
          try {
            if (!files.length) throw new Error("Choose at least one image.");
            const doc = await PDFDocument.create();
            for (const f of files) {
              const buf = await f.arrayBuffer();
              const img = f.type === "image/png" ? await doc.embedPng(buf) : await doc.embedJpg(buf);
              const page = doc.addPage([img.width, img.height]);
              page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
            }
            out.append(H.download(new Blob([await doc.save()], { type: "application/pdf" }), "images.pdf"));
          } catch (e) { out.append(H.el("div", "error", e.message)); }
          b.disabled = false;
        })),
        out
      );
    },
  });
})();
