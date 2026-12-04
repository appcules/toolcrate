// Image tools — Canvas-based, fully client-side.
(function () {
  function canvasFor(img, w, h) {
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    return cv;
  }
  function showResult(c, H, cv, filename, type) {
    const out = H.resultArea();
    const prev = cv.cloneNode ? cv : cv;
    prev.className = "preview";
    cv.toBlob((blob) => { out.append(prev, H.el("div"), H.download(blob, filename)); }, type || "image/png");
    return out;
  }

  ToolRegistry.register({
    id: "image-convert", name: "Image Converter", category: "Images", icon: "🔁",
    description: "Convert an image between PNG, JPG and WebP.",
    keywords: "image convert png jpg webp format",
    render(c, H) {
      let img = null, fname = "image";
      const sel = document.createElement("select");
      sel.innerHTML = '<option value="image/png">PNG</option><option value="image/jpeg">JPG</option><option value="image/webp">WebP</option>';
      const out = H.resultArea();
      c.append(
        H.dropzone({ accept: "image/*", label: "Drop an image here or click to choose", onFiles: async (f) => { img = await H.readImage(f); fname = f.name.replace(/\.[^.]+$/, ""); } }),
        H.row(H.el("label", null, "Convert to:"), sel),
        H.row(H.button("Convert", () => {
          out.innerHTML = "";
          if (!img) return out.append(H.el("div", "error", "Choose an image first."));
          const cv = canvasFor(img, img.naturalWidth, img.naturalHeight);
          cv.getContext("2d").drawImage(img, 0, 0);
          const ext = sel.value === "image/png" ? "png" : sel.value === "image/webp" ? "webp" : "jpg";
          out.append(showResult(c, H, cv, fname + "." + ext, sel.value));
        })),
        out
      );
    },
  });

  ToolRegistry.register({
    id: "image-resize", name: "Resize & Compress Image", category: "Images", icon: "📐",
    description: "Shrink an image to a max width and quality — great for emailing photos.",
    keywords: "image resize compress shrink smaller photo",
    render(c, H) {
      let img = null, fname = "image";
      const width = document.createElement("input"); width.type = "number"; width.value = 1200; width.min = 16;
      const quality = document.createElement("input"); quality.type = "number"; quality.value = 82; quality.min = 5; quality.max = 100;
      const out = H.resultArea();
      c.append(
        H.dropzone({ accept: "image/*", label: "Drop an image here or click to choose", onFiles: async (f) => { img = await H.readImage(f); fname = f.name.replace(/\.[^.]+$/, ""); } }),
        H.row(H.el("label", null, "Max width (px):"), width, H.el("label", null, "JPG quality (%):"), quality),
        H.row(H.button("Resize & Compress", () => {
          out.innerHTML = "";
          if (!img) return out.append(H.el("div", "error", "Choose an image first."));
          const scale = Math.min(1, (+width.value || 1200) / img.naturalWidth);
          const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
          const cv = canvasFor(img, w, h);
          cv.getContext("2d").drawImage(img, 0, 0, w, h);
          out.append(showResult(c, H, cv, fname + "-small.jpg", "image/jpeg"));
          out.append(H.el("p", "note", "New size: " + w + " × " + h + " px (was " + img.naturalWidth + " × " + img.naturalHeight + ")"));
        })),
        out
      );
    },
  });

  ToolRegistry.register({
    id: "image-rotate", name: "Rotate & Flip Image", category: "Images", icon: "🔃",
    description: "Rotate an image 90° either way, or flip it horizontally/vertically.",
    keywords: "image rotate flip mirror turn photo",
    render(c, H) {
      let img = null, fname = "image";
      const out = H.resultArea();
      function doTransform(mode) {
        out.innerHTML = "";
        if (!img) return out.append(H.el("div", "error", "Choose an image first."));
        const W = img.naturalWidth, Hh = img.naturalHeight;
        const swap = mode === "cw" || mode === "ccw";
        const cv = canvasFor(img, swap ? Hh : W, swap ? W : Hh);
        const ctx = cv.getContext("2d");
        ctx.translate(cv.width / 2, cv.height / 2);
        if (mode === "cw") ctx.rotate(Math.PI / 2);
        if (mode === "ccw") ctx.rotate(-Math.PI / 2);
        if (mode === "fh") ctx.scale(-1, 1);
        if (mode === "fv") ctx.scale(1, -1);
        ctx.drawImage(img, -W / 2, -Hh / 2);
        out.append(showResult(c, H, cv, fname + "-edited.png", "image/png"));
      }
      c.append(
        H.dropzone({ accept: "image/*", label: "Drop an image here or click to choose", onFiles: async (f) => { img = await H.readImage(f); fname = f.name.replace(/\.[^.]+$/, ""); } }),
        H.row(
          H.button("↻ 90° right", () => doTransform("cw")),
          H.button("↺ 90° left", () => doTransform("ccw"), true),
          H.button("↔ Flip horizontal", () => doTransform("fh"), true),
          H.button("↕ Flip vertical", () => doTransform("fv"), true)
        ),
        out
      );
    },
  });

  ToolRegistry.register({
    id: "image-filter", name: "Image Filters", category: "Images", icon: "🎨",
    description: "Apply grayscale, sepia or invert to an image.",
    keywords: "image filter grayscale sepia invert black white photo",
    render(c, H) {
      let img = null, fname = "image";
      const sel = document.createElement("select");
      sel.innerHTML = '<option value="grayscale(100%)">Grayscale</option><option value="sepia(90%)">Sepia</option><option value="invert(100%)">Invert</option><option value="contrast(140%) saturate(140%)">Vivid</option>';
      const out = H.resultArea();
      c.append(
        H.dropzone({ accept: "image/*", label: "Drop an image here or click to choose", onFiles: async (f) => { img = await H.readImage(f); fname = f.name.replace(/\.[^.]+$/, ""); } }),
        H.row(H.el("label", null, "Filter:"), sel),
        H.row(H.button("Apply Filter", () => {
          out.innerHTML = "";
          if (!img) return out.append(H.el("div", "error", "Choose an image first."));
          const cv = canvasFor(img, img.naturalWidth, img.naturalHeight);
          const ctx = cv.getContext("2d");
          ctx.filter = sel.value;
          ctx.drawImage(img, 0, 0);
          out.append(showResult(c, H, cv, fname + "-filtered.png", "image/png"));
        })),
        out
      );
    },
  });
})();
