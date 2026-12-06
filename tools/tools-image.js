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

  // ----- CLI cores/metadata for the image tools -----
  // The pixel engines differ by platform (browser Canvas in the GUI, the
  // pure-JS raster backend in the CLI), but the tools' decisions — output
  // names, sizes, modes, quality defaults — are shared from here.
  const stemOf = (name) => name.split(/[\\/]/).pop().replace(/\.[^.]+$/, "");
  ToolCores["image-resize"] = {
    targetSize(iw, ih, maxWidth) {
      const scale = Math.min(1, (maxWidth || 1200) / iw);
      return { w: Math.round(iw * scale), h: Math.round(ih * scale) };
    },
  };
  ToolCores["image-filter"] = {
    // Mirrors the GUI select's option values exactly (key → CSS filter).
    modes: {
      grayscale: "grayscale(100%)",
      sepia: "sepia(90%)",
      invert: "invert(100%)",
      vivid: "contrast(140%) saturate(140%)",
    },
  };

  ToolRegistry.register({
    id: "image-convert", name: "Image Converter", category: "Images", icon: "🔁",
    description: "Convert an image between PNG, JPG and WebP.",
    keywords: "image convert png jpg webp format",
    cli: {
      mcp: true,
      inputs: "single", outputKind: "files", acceptExts: [".png", ".jpg", ".jpeg", ".webp"],
      options: [
        { name: "to", kind: "tool", type: "string", values: ["png", "jpg", "webp"], default: "png", help: "Format to convert to." },
        { name: "quality", kind: "shared" },
      ],
      examples: ["toolcrate image-convert photo.jpg --to png", "toolcrate image-convert photo.png --to jpg --quality 85"],
      smoke: { argv: ["{DATA}/photo2.jpg", "--to", "png"] },
      run(ctx) {
        const R = ctx.backends.raster;
        const img = R.decodeImage(ctx.entries[0].bytes);
        const bytes = R.encodeImage(img, ctx.opts.to === "jpg" ? "jpeg" : ctx.opts.to, ctx.opts.quality == null ? 92 : ctx.opts.quality);
        return { artifacts: [{ name: stemOf(ctx.entries[0].name) + "." + ctx.opts.to, bytes }] };
      },
    },
    render(c, H) {
      let img = null, fname = "image";
      const sel = document.createElement("select");
      sel.innerHTML = '<option value="image/png">PNG</option><option value="image/jpeg">JPG</option><option value="image/webp">WebP</option>';
      const out = H.resultArea();
      c.append(
        H.dropzone({ accept: "image/*", label: "Drop an image here or click to choose", onFiles: async (f) => { img = await H.readImage(f); fname = f.name.replace(/\.[^.]+$/, ""); } }),
        H.el("p", "note", "Have HEIC files (iPhone photos)? Use the HEIC to JPG tool instead."),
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
    cli: {
      mcp: true,
      inputs: "single", outputKind: "files", acceptExts: [".png", ".jpg", ".jpeg", ".webp"],
      options: [
        { name: "max-width", kind: "tool", type: "number", default: 1200, metavar: "<px>", help: "Maximum width in pixels (never upscales)." },
        { name: "quality", kind: "shared", default: 82 },
      ],
      examples: ["toolcrate image-resize photo.jpg --max-width 800", "toolcrate image-resize photo.png --quality 70"],
      smoke: { argv: ["{DATA}/photo1.png", "--max-width", "100"] },
      run(ctx) {
        const R = ctx.backends.raster;
        const img = R.decodeImage(ctx.entries[0].bytes);
        const { w, h } = ToolCores["image-resize"].targetSize(img.width, img.height, ctx.opts.maxWidth);
        const bytes = R.encodeImage(R.resize(img, w, h), "jpeg", ctx.opts.quality);
        return { artifacts: [{ name: stemOf(ctx.entries[0].name) + "-small.jpg", bytes }] };
      },
    },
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
          const { w, h } = ToolCores["image-resize"].targetSize(img.naturalWidth, img.naturalHeight, +width.value || 1200);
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
    cli: {
      mcp: true,
      inputs: "single", outputKind: "files", acceptExts: [".png", ".jpg", ".jpeg", ".webp"],
      options: [
        { name: "mode", kind: "shared", values: ["cw", "ccw", "fh", "fv"], required: true, help: "cw = 90° right, ccw = 90° left, fh = flip horizontal, fv = flip vertical." },
      ],
      examples: ["toolcrate image-rotate photo.jpg --mode cw", "toolcrate image-rotate photo.png --mode fh"],
      smoke: { argv: ["{DATA}/photo2.jpg", "--mode", "cw"] },
      run(ctx) {
        const R = ctx.backends.raster;
        const img = R.decodeImage(ctx.entries[0].bytes);
        const bytes = R.encodeImage(R.transform(img, ctx.opts.mode), "png");
        return { artifacts: [{ name: stemOf(ctx.entries[0].name) + "-edited.png", bytes }] };
      },
    },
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

  // ---------- HEIC to JPG (Issue #3) ----------
  // Fully offline, two-tier decoding: native codec first (Safari), then a
  // lazily loaded vendored libheif build (heic2any — see vendor/NOTICE-heic.md).
  const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "mif2", "msf1"]);

  function isHeicBuffer(buf) {
    if (!buf || buf.byteLength < 12) return false;
    const u8 = new Uint8Array(buf, 0, Math.min(buf.byteLength, 128));
    const ascii = (o, n) => String.fromCharCode.apply(null, u8.subarray(o, o + n));
    if (ascii(4, 4) !== "ftyp") return false;
    if (HEIC_BRANDS.has(ascii(8, 4))) return true; // major brand
    const boxSize = new DataView(buf).getUint32(0);
    const end = Math.min(boxSize || 16, u8.length);
    for (let o = 16; o + 4 <= end; o += 4) if (HEIC_BRANDS.has(ascii(o, 4))) return true; // compatible brands
    return false;
  }

  // Stored (encoded) pixel size of the primary image, from its ispe box.
  function storedSize(buf) {
    const u8 = new Uint8Array(buf);
    for (let i = 0; i + 12 <= u8.length; i++) {
      if (u8[i] === 0x69 && u8[i + 1] === 0x73 && u8[i + 2] === 0x70 && u8[i + 3] === 0x65) { // "ispe"
        const dv = new DataView(buf, i + 8);
        const w = dv.getUint32(0), h = dv.getUint32(4);
        if (w > 0 && h > 0 && w < 100000 && h < 100000) return { w, h };
      }
    }
    return null;
  }

  // --- EXIF extraction straight out of the HEIC container ---
  // piexifjs can't help here (it only reads JPEG), so: scan the file for the
  // TIFF header that starts the Exif item's data, then walk the TIFF's IFD
  // chain to find its exact length (all TIFF offsets are self-relative, so
  // the structure is self-describing). Returns {bytes, orientation} where
  // bytes is a private copy with Orientation already patched to 1, or null.
  const TIFF_TYPE_SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4 };
  function parseTiff(u8, off) {
    try {
      const le = u8[off] === 0x49; // "II" little-endian, "MM" big-endian
      const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
      const u16 = (o) => dv.getUint16(o, le);
      const u32 = (o) => dv.getUint32(o, le);
      if (u16(off + 2) !== 42) return null;
      let end = off + 8, orientation = 1, orientValOff = -1;
      const visited = new Set();
      const queue = [u32(off + 4)];
      let isIFD0 = true, guard = 0;
      while (queue.length && guard++ < 32) {
        const rel = queue.shift();
        if (!rel || rel < 8 || visited.has(rel)) continue;
        visited.add(rel);
        const p = off + rel;
        if (p + 2 > u8.length) return null;
        const count = u16(p);
        const entriesEnd = p + 2 + count * 12;
        if (count > 512 || entriesEnd + 4 > u8.length) return null;
        end = Math.max(end, entriesEnd + 4);
        let thumbOff = 0, thumbLen = 0;
        for (let i = 0; i < count; i++) {
          const e = p + 2 + i * 12;
          const tag = u16(e), type = u16(e + 2), cnt = u32(e + 4);
          const size = (TIFF_TYPE_SIZES[type] || 1) * cnt;
          if (size > 4) end = Math.max(end, off + u32(e + 8) + size);
          if (isIFD0 && tag === 0x0112 && type === 3 && cnt === 1) { orientation = u16(e + 8); orientValOff = e + 8; }
          if (tag === 0x8769 || tag === 0x8825 || tag === 0xa005) queue.push(u32(e + 8)); // Exif / GPS / Interop IFD
          if (tag === 0x0201) thumbOff = u32(e + 8);
          if (tag === 0x0202) thumbLen = u32(e + 8);
        }
        if (thumbOff && thumbLen) end = Math.max(end, off + thumbOff + thumbLen);
        const next = u32(entriesEnd);
        if (next) queue.push(next);
        isIFD0 = false;
      }
      if (end > u8.length || end - off < 16) return null;
      const bytes = u8.slice(off, end);
      if (orientValOff >= 0) new DataView(bytes.buffer).setUint16(orientValOff - off, 1, le); // rotation is baked into pixels
      return { bytes, orientation };
    } catch (e) { return null; }
  }
  function extractExif(buf) {
    const u8 = new Uint8Array(buf);
    for (let i = 0; i + 4 <= u8.length; i++) {
      const le = u8[i] === 0x49 && u8[i + 1] === 0x49 && u8[i + 2] === 0x2a && u8[i + 3] === 0x00;
      const be = u8[i] === 0x4d && u8[i + 1] === 0x4d && u8[i + 2] === 0x00 && u8[i + 3] === 0x2a;
      if (!le && !be) continue;
      const parsed = parseTiff(u8, i);
      if (parsed) return parsed; // first candidate that parses cleanly wins
    }
    return null;
  }

  // The orientation the pixels still need, given what the decoder did:
  // if the decoder already applied a 90°/270° rotation (decoded size is
  // the stored size swapped), don't rotate a second time.
  function effectiveOrientation(exif, stored, iw, ih) {
    let orientation = exif ? exif.orientation : 1;
    if (stored && orientation >= 5 && orientation <= 8 && iw === stored.h && ih === stored.w && stored.w !== stored.h) orientation = 1;
    return orientation;
  }

  // Everything about HEIC except the actual pixel decode/encode is pure
  // and platform-free — expose it as the tool's core for the CLI.
  ToolCores["heic-to-jpg"] = { isHeicBuffer, storedSize, extractExif, insertExifSegment, effectiveOrientation };

  // Insert the TIFF as a JPEG APP1 ("Exif\0\0" + TIFF) right after the SOI.
  function insertExifSegment(jpegBytes, tiffBytes) {
    const segLen = 2 + 6 + tiffBytes.length; // length field counts itself + payload
    if (segLen > 0xffff) return jpegBytes;
    const out = new Uint8Array(12 + tiffBytes.length + (jpegBytes.length - 2));
    out[0] = 0xff; out[1] = 0xd8; // SOI
    out[2] = 0xff; out[3] = 0xe1; // APP1
    out[4] = (segLen >> 8) & 0xff; out[5] = segLen & 0xff;
    out.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6); // "Exif\0\0"
    out.set(tiffBytes, 12);
    out.set(jpegBytes.subarray(2), 12 + tiffBytes.length);
    return out;
  }

  function orientedCanvas(src, iw, ih, orientation) {
    const swap = orientation >= 5 && orientation <= 8;
    const cv = document.createElement("canvas");
    cv.width = swap ? ih : iw;
    cv.height = swap ? iw : ih;
    const ctx = cv.getContext("2d");
    const M = {
      1: [1, 0, 0, 1, 0, 0], 2: [-1, 0, 0, 1, iw, 0], 3: [-1, 0, 0, -1, iw, ih], 4: [1, 0, 0, -1, 0, ih],
      5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, ih, 0], 7: [0, -1, -1, 0, ih, iw], 8: [0, -1, 1, 0, 0, iw],
    }[orientation] || [1, 0, 0, 1, 0, 0];
    ctx.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
    ctx.drawImage(src, 0, 0);
    return cv;
  }

  let heic2anyLoader = null;
  function loadHeic2any() {
    if (window.heic2any) return Promise.resolve(window.heic2any);
    if (!heic2anyLoader) {
      heic2anyLoader = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "vendor/heic2any.min.js"; // lazy: only when a HEIC file needs it
        s.onload = () => (window.heic2any ? resolve(window.heic2any) : reject(new Error("decoder unavailable")));
        s.onerror = () => reject(new Error("decoder failed to load"));
        document.head.appendChild(s);
      });
    }
    return heic2anyLoader;
  }

  ToolRegistry.register({
    id: "image-filter", name: "Image Filters", category: "Images", icon: "🎨",
    description: "Apply grayscale, sepia or invert to an image.",
    keywords: "image filter grayscale sepia invert black white photo",
    cli: {
      mcp: true,
      inputs: "single", outputKind: "files", acceptExts: [".png", ".jpg", ".jpeg", ".webp"],
      options: [
        { name: "mode", kind: "shared", values: ["grayscale", "sepia", "invert", "vivid"], default: "grayscale", help: "Which filter to apply (vivid = contrast + saturation, as in the app)." },
      ],
      examples: ["toolcrate image-filter photo.jpg --mode grayscale", "toolcrate image-filter photo.png --mode vivid"],
      smoke: { argv: ["{DATA}/small.png", "--mode", "grayscale"] },
      run(ctx) {
        const R = ctx.backends.raster;
        const img = R.decodeImage(ctx.entries[0].bytes);
        const bytes = R.encodeImage(R.applyFilter(img, ToolCores["image-filter"].modes[ctx.opts.mode]), "png");
        return { artifacts: [{ name: stemOf(ctx.entries[0].name) + "-filtered.png", bytes }] };
      },
    },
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

  ToolRegistry.register({
    id: "heic-to-jpg", name: "HEIC to JPG", category: "Images", icon: "📸",
    description: "Convert iPhone HEIC photos to JPG in bulk — right on your device.",
    keywords: "heic heif jpg jpeg convert iphone photo bulk",
    cli: {
      mcp: true,
      inputs: "batch", outputKind: "files", acceptExts: [".heic", ".heif"],
      zipName: "heic-to-jpg.zip",
      options: [
        { name: "quality", kind: "shared", default: 92 },
        { name: "keep-details", kind: "tool", type: "boolean", default: true, help: "Keep the photo's EXIF details (date taken, camera, place) in the JPG." },
        { name: "zip", kind: "shared" },
      ],
      examples: ["toolcrate heic-to-jpg *.heic", "toolcrate heic-to-jpg IMG_1042.heic --quality 85 --no-keep-details", "toolcrate heic-to-jpg photos/ --zip"],
      smoke: { argv: ["{DATA}/photo.heic"] },
      async run(ctx) {
        const R = ctx.backends.raster, core = ToolCores["heic-to-jpg"];
        // The pure core functions expect a real ArrayBuffer (the GUI hands
        // them File.arrayBuffer()); detach the entry's bytes from any
        // Buffer pool before passing them over.
        const e = ctx.entry;
        const buf = e.bytes.buffer.slice(e.bytes.byteOffset, e.bytes.byteOffset + e.bytes.byteLength);
        if (!core.isHeicBuffer(buf)) throw new Error("Not a HEIC/HEIF file.");
        const exif = core.extractExif(buf);
        const stored = core.storedSize(buf);
        const decoded = await R.decodeHeic(buf);
        const orientation = core.effectiveOrientation(exif, stored, decoded.width, decoded.height);
        const oriented = R.applyOrientation(decoded, orientation);
        let jpg = R.encodeImage(oriented, "jpeg", ctx.opts.quality);
        if (ctx.opts.keepDetails && exif) {
          const merged = core.insertExifSegment(new Uint8Array(jpg), exif.bytes);
          if (merged !== jpg) jpg = Buffer.from(merged);
        }
        return { artifacts: [{ name: stemOf(e.name) + ".jpg", bytes: jpg }] };
      },
    },
    render(c, H) {
      let files = [];
      let running = false, cancelled = false;

      const quality = document.createElement("input");
      quality.type = "number"; quality.value = 92; quality.min = 1; quality.max = 100; quality.className = "heic-quality";
      const keep = document.createElement("input");
      keep.type = "checkbox"; keep.checked = true; keep.className = "heic-keep";
      const keepLabel = H.el("label", null, " Keep photo details (date taken, camera, place)");
      keepLabel.prepend(keep);
      const progress = H.el("p", "note heic-progress", "");
      const listWrap = H.el("div", "heic-list");
      const out = H.resultArea();

      async function decodeHeic(file) {
        // Tier 1: native decode — Safari / OS codec. Ask for raw pixels so
        // EXIF orientation is applied exactly once, by us, below.
        if (window.createImageBitmap) {
          try { return await createImageBitmap(file, { imageOrientation: "none" }); } catch (e) { /* retry plain */ }
          try { return await createImageBitmap(file); } catch (e) { /* no native HEIC — fall through */ }
        } else {
          try { return await H.readImage(file); } catch (e) { /* fall through */ }
        }
        // Tier 2: vendored libheif (heic2any), loaded on demand. Decodes to
        // a lossless PNG intermediate so the JPG is encoded exactly once,
        // at the user's chosen quality, after orientation is applied.
        const heic2any = await loadHeic2any();
        // heic2any never settles its promise if its worker/WASM is blocked
        // (e.g. by a CSP that refuses WebAssembly) — race it against a
        // timeout so the file fails with an error instead of hanging.
        const decoded = await Promise.race([
          heic2any({ blob: file, toType: "image/png" }),
          new Promise((_, reject) => setTimeout(() => reject(new Error("HEIC decoder timed out.")), 90000)),
        ]);
        const pngBlob = Array.isArray(decoded) ? decoded[0] : decoded;
        if (window.createImageBitmap) return await createImageBitmap(pngBlob);
        return await H.readImage(pngBlob);
      }

      async function convertOne(file, keepDetails, q) {
        const buf = await file.arrayBuffer();
        if (!isHeicBuffer(buf)) throw new Error("Not a HEIC/HEIF file.");
        const exif = extractExif(buf); // needed for orientation even when not embedding
        const stored = storedSize(buf);
        const bmp = await decodeHeic(file);
        try {
          const iw = bmp.width || bmp.naturalWidth, ih = bmp.height || bmp.naturalHeight;
          const orientation = effectiveOrientation(exif, stored, iw, ih);
          const cv = orientedCanvas(bmp, iw, ih, orientation);
          let blob = await new Promise((res) => cv.toBlob(res, "image/jpeg", q));
          cv.width = 0; cv.height = 0; // release the canvas promptly
          if (!blob) throw new Error("Couldn't encode the JPG.");
          if (keepDetails && exif) {
            const jb = new Uint8Array(await blob.arrayBuffer());
            const merged = insertExifSegment(jb, exif.bytes);
            if (merged !== jb) blob = new Blob([merged], { type: "image/jpeg" });
          }
          return blob;
        } finally {
          if (bmp && bmp.close) bmp.close();
        }
      }

      function friendlyErr(e) {
        const m = (e && e.message) || "";
        return m.indexOf("Not a HEIC") === 0 || m.indexOf("Couldn't encode") === 0 ? m : "Couldn't read this file.";
      }

      async function run() {
        if (running) return;
        listWrap.innerHTML = "";
        out.innerHTML = "";
        if (!files.length) {
          listWrap.append(H.el("div", "error", "Choose at least one HEIC file first."));
          return;
        }
        running = true; cancelled = false;
        convertBtn.disabled = true;
        const q = Math.min(100, Math.max(1, +quality.value || 92)) / 100;
        const keepDetails = keep.checked;
        const usedNames = new Map();
        const successes = [];
        let done = 0, failed = 0;
        for (const file of files) { // sequential on purpose: one photo in memory at a time
          if (cancelled) break;
          progress.textContent = "Converting " + (done + failed + 1) + " of " + files.length + "…";
          const rowEl = H.el("div", "heic-row", "⏳ " + file.name);
          listWrap.append(rowEl);
          try {
            const blob = await convertOne(file, keepDetails, q);
            const base = file.name.replace(/\.[^.]+$/, "");
            let outName = base + ".jpg";
            if (usedNames.has(outName)) {
              const n = usedNames.get(outName) + 1;
              usedNames.set(outName, n);
              outName = base + "-" + n + ".jpg";
            } else usedNames.set(outName, 0);
            successes.push({ name: outName, blob });
            rowEl.textContent = "";
            rowEl.append(
              H.el("span", null, "✓ " + outName + " (" + Math.max(1, Math.round(blob.size / 1024)) + " KB) "),
              H.download(blob, outName)
            );
            done++;
          } catch (e) {
            rowEl.textContent = "";
            rowEl.append(H.el("span", "error", "✗ " + file.name + " — " + friendlyErr(e)));
            failed++;
          }
        }
        progress.textContent = (cancelled ? "Cancelled. " : "Done: ") + done + " converted" + (failed ? ", " + failed + " failed" : "") + ".";
        if (successes.length >= 2) {
          const zip = new JSZip();
          successes.forEach((s) => zip.file(s.name, s.blob));
          const zipBlob = await zip.generateAsync({ type: "blob" });
          const zipWrap = H.el("div", "heic-zip");
          zipWrap.append(H.download(zipBlob, "heic-to-jpg.zip"));
          out.append(zipWrap);
        }
        running = false;
        convertBtn.disabled = false;
      }

      const convertBtn = H.button("Convert all", () => run());
      const cancelBtn = H.button("Cancel", () => { cancelled = true; }, true);
      c.append(
        H.dropzone({ accept: ".heic,.heif,image/heic,image/heif", multiple: true, label: "Drop .heic / .heif files here or click to choose", onFiles: (arr) => { files = arr; } }),
        H.row(H.el("label", null, "JPG quality (%):"), quality, keepLabel),
        H.el("p", "note", "Keeping photo details includes location when it's in the photo — untick for a clean copy."),
        H.row(convertBtn, cancelBtn),
        progress,
        listWrap,
        out
      );
    },
  });
})();
