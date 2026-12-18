// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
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
  // The TIFF magic at offset 2 is 42 for plain TIFF, but camera RAWs vary
  // it: Panasonic RW2 uses 85 (0x55), Olympus/OM ORF uses "RO"/"RS"
  // (0x4f52/0x5253). parseTiff accepts all of them; the scan in
  // extractExif only trusts a variant magic at offset 0 (the file's own
  // header), so a stray "IIRO" sequence inside a HEIC file is never
  // mistaken for a TIFF header.
  const TIFF_TYPE_SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4 };
  function parseTiff(u8, off) {
    try {
      const le = u8[off] === 0x49; // "II" little-endian, "MM" big-endian
      const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
      const u16 = (o) => dv.getUint16(o, le);
      const u32 = (o) => dv.getUint32(o, le);
      const magic = u16(off + 2);
      if (magic !== 42 && magic !== 0x55 && magic !== 0x4f52 && magic !== 0x5253) return null;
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
      // Variant TIFF magics (RW2 0x55, ORF "RO"/"RS") only at offset 0:
      // that is the file's own header, not a stray byte sequence inside
      // another container.
      const variant = i === 0 && u8[i] === 0x49 && u8[i + 1] === 0x49 &&
        ((u8[i + 2] === 0x55 && u8[i + 3] === 0x00) ||
          (u8[i + 2] === 0x52 && (u8[i + 3] === 0x4f || u8[i + 3] === 0x53)));
      if (!le && !be && !variant) continue;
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

  // ---------- RAW to JPG ----------
  // A speed/quality scale, all fully local. Default is Fast.
  //  * preview — extract the JPEG the camera already embedded in the RAW
  //    file (IFD0's JPEGInterchangeFormat). No decoder, no demosaicing:
  //    a 57 MB Sony ILCE-1 ARW yields its 1616x1080 / 117 KB preview in
  //    milliseconds. This is also the cheap path DocCrate can reuse for
  //    viewing a RAW inside a PDF — the preview is a plain valid JPEG.
  //    (Some RAWs embed a second, full-resolution JPEG in a later IFD;
  //    preview mode deliberately uses IFD0's, the camera's own preview.)
  //    When a file has no embedded JPEG at all (lossy DNGs), preview mode
  //    falls back to a half-resolution develop (see Balanced) — slower
  //    than extraction, still far cheaper than a full develop, and good
  //    enough for a preview. CR3 and RAF were in this sentence in the
  //    first draft; both turned out to embed JPEG previews (§3.1, §7.5).
  //    The row / CLI --json result says which path was actually used.
  //  * fast — half-resolution demosaic, downscaled to 1/4 linear size
  //    (1/16 of the pixels). Quick and light; good for sharing / web.
  //  * balanced — half-resolution demosaic (LibRaw half-size: 1/2 linear,
  //    1/4 of the pixels, no noise reduction or sharpening beyond
  //    LibRaw's defaults). The middle of the scale.
  //  * full — demosaic the actual sensor data at full resolution with
  //    LibRaw compiled to WASM (rawconvert-wasm, vendored in
  //    vendor/rawconvert/, loaded lazily — see vendor/NOTICE-raw.md).
  //    Camera white balance + sRGB, AHD interpolation. A 50 MP file
  //    takes seconds and ~1 GB of memory; files are processed one at a
  //    time and every buffer/canvas is released after each file.
  const RAW_EXTS = [".arw", ".nef", ".cr2", ".cr3", ".raf", ".orf", ".rw2", ".pef", ".dng"];
  const RAW_EXT_SET = new Set(RAW_EXTS);

  // TIFF-based RAWs (ARW/NEF/CR2/DNG/PEF/ORF/RW2) start with a TIFF header,
  // but the magic at offset 2 is not always 42: Panasonic RW2 uses 85
  // (0x55) and Olympus/OM ORF uses "RO" (0x4f52) or "RS" (0x5253).
  // The IFD layout after the header is standard TIFF in all three cases.
  function isTiffHeader(u8) {
    if (u8[0] === 0x49 && u8[1] === 0x49) {
      return (u8[2] === 0x2a && u8[3] === 0x00) ||
        (u8[2] === 0x55 && u8[3] === 0x00) ||
        (u8[2] === 0x52 && (u8[3] === 0x4f || u8[3] === 0x53));
    }
    return u8[0] === 0x4d && u8[1] === 0x4d && u8[2] === 0x00 && u8[3] === 0x2a;
  }

  // Sniff the container from magic bytes, not the extension: TIFF-based
  // RAWs (ARW/NEF/CR2/DNG/PEF/ORF/RW2) start with a TIFF header, CR3 is
  // an ISO-BMFF file whose brand is "crx", RAF starts with "FUJIFILM".
  // Returns { container: "tiff"|"cr3"|"raf"|null, format } where format
  // is the lower-case extension when it is a known RAW extension, else
  // the container-derived guess ("raw") — null when not a RAW at all.
  function detectRawFormat(buf, filename) {
    if (!buf || buf.byteLength < 16) return null;
    const u8 = new Uint8Array(buf, 0, Math.min(buf.byteLength, 32));
    const ascii = (o, n) => String.fromCharCode.apply(null, u8.subarray(o, o + n));
    const ext = (filename || "").split(/[\\/]/).pop().split(".").pop();
    const extLower = ext ? "." + ext.toLowerCase() : "";
    const knownExt = RAW_EXT_SET.has(extLower) ? extLower.slice(1) : null;
    if (isTiffHeader(u8)) return { container: "tiff", format: knownExt || "raw" };
    if (ascii(4, 4) === "ftyp" && ascii(8, 3) === "crx") return { container: "cr3", format: "cr3" }; // brand field is "crx " (4th byte is a space)
    if (ascii(0, 8) === "FUJIFILM") return { container: "raf", format: "raf" };
    return null;
  }

  // Walk one TIFF IFD, returning { entries: Map<tag, {type, count, valueOffset|value}>, next }.
  // All offsets are relative to the TIFF header at `base`.
  function readTiffIfd(u8, base, ifdOff) {
    const le = u8[base] === 0x49;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const u16 = (o) => dv.getUint16(o, le);
    const u32 = (o) => dv.getUint32(o, le);
    const p = base + ifdOff;
    if (p + 2 > u8.length) return null;
    const count = u16(p);
    if (count > 1024 || p + 2 + count * 12 + 4 > u8.length) return null;
    const entries = new Map();
    for (let i = 0; i < count; i++) {
      const e = p + 2 + i * 12;
      entries.set(u16(e), { type: u16(e + 2), count: u32(e + 4), valueOff: e + 8, raw32: u32(e + 8) });
    }
    return { entries, next: u32(p + 2 + count * 12) };
  }

  // Parse a JPEG's frame header (SOF0/1/2): { width, height, precision },
  // or null when the bytes are not a decodable JPEG. Segments are walked
  // by their declared lengths, so an EXIF thumbnail's own FFD8..FFD9
  // inside APP1 does not confuse it. The precision check is the guard
  // that separates a camera preview (8-bit) from sensor data stored as
  // lossless JPEG (Canon CR2's RAW strip is a 14-bit JPEG, a lossy DNG's
  // strip is 8-bit — the DNG case is excluded separately, see below).
  function jpegSofInfo(u8, off, len) {
    if (off == null || off < 0 || off + 2 > u8.length) return null;
    if (u8[off] !== 0xff || u8[off + 1] !== 0xd8) return null;
    const end = Math.min(u8.length, off + (len || u8.length - off));
    let i = off + 2;
    while (i + 9 <= end) {
      if (u8[i] !== 0xff) return null;
      const m = u8[i + 1];
      if (m === 0xd8) { i += 2; continue; }
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m === 0xd9 || m === 0xda) return null; // ended / scan data before any SOF
      const segLen = (u8[i + 2] << 8) | u8[i + 3];
      if (segLen < 2 || i + 2 + segLen > end) return null;
      if (m === 0xc0 || m === 0xc1 || m === 0xc2) {
        return { precision: u8[i + 4], height: (u8[i + 5] << 8) | u8[i + 6], width: (u8[i + 7] << 8) | u8[i + 8] };
      }
      i += 2 + segLen;
    }
    return null;
  }

  function isJpegBlob(u8, off, len) {
    if (!off || !len || off + len > u8.length || len < 64) return false;
    if (u8[off] !== 0xff || u8[off + 1] !== 0xd8) return false;
    // A well-formed JPEG ends FFD9; accept a blob whose last two bytes
    // are FFD9, or one that at least contains FFD9 in its last 16 bytes
    // (some writers pad the preview with trailing zeros).
    for (let i = len - 2; i >= Math.max(0, len - 16); i--) {
      if (u8[off + i] === 0xff && u8[off + i + 1] === 0xd9) {
        const sof = jpegSofInfo(u8, off, len);
        return !!sof && sof.precision === 8 && sof.width > 0 && sof.height > 0;
      }
    }
    return false;
  }

  // Values of one IFD entry as numbers (SHORT/LONG/BYTE, inline when the
  // whole value fits in the entry's 4-byte value field, otherwise read
  // from the offset the field points to). The old SubIFD code read the
  // value field itself as the offset for every element — a multi-offset
  // SubIFD array (Nikon NEF) was never followed.
  function tiffTagValues(u8, entry) {
    const size = TIFF_TYPE_SIZES[entry.type] || 4;
    const le = u8[0] === 0x49;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const out = [];
    const inline = size * entry.count <= 4;
    for (let i = 0; i < entry.count && i < 64; i++) {
      const o = inline ? entry.valueOff + i * size : entry.raw32 + i * size;
      if (o + size > u8.length) break;
      out.push(size === 2 ? dv.getUint16(o, le) : size === 4 ? dv.getUint32(o, le) : dv.getUint8(o));
    }
    return out;
  }

  // Extract the camera's embedded JPEG preview. Prefers IFD0's
  // JPEGInterchangeFormat (tag 513) / JPEGInterchangeFormatLength (514)
  // — that is the preview the camera meant for quick viewing (e.g.
  // Sony ILCE-1: 1616x1080, 117,354 bytes). Otherwise takes the largest
  // valid embedded JPEG found by any of these, in order:
  //   * a strip (tags 111/117) that is itself a valid 8-bit JPEG —
  //     Canon CR2 stores its full-size preview as IFD0's strip, not
  //     via tags 513/514. Never for DNGs: a lossy DNG's strip is the
  //     JPEG-compressed RAW data, not a preview (tag 0xC61A DNGVersion
  //     marks those files, and they are excluded here).
  //   * a JPEG in any later IFD (IFD1 thumbnails, SubIFDs — Nikon NEF
  //     keeps its previews in SubIFDs, e.g. D750: 6016x4016 + 1620x1080).
  //   * Panasonic RW2's IFD0 tag 0x002E, a byte blob holding the preview
  //     JPEG (G9: 1920x1440).
  //   * Fujifilm RAF's header fields: big-endian u32s at offset 84
  //     (preview offset) and 88 (preview length) — X-S10: 4416x2944.
  //   * a validated scan for standalone JPEG streams (Canon CR3's
  //     embedded JPEGs, Olympus/OM ORF's preview in the maker-note area):
  //     a candidate must start FFD8 + a real segment marker and carry
  //     an 8-bit frame header — raw sensor bytes that merely contain an
  //     FFD8 pair (RW2's 3.9 MB false run, RAF's compressed data) fail
  //     that check. The scan never runs for DNGs, for the same reason
  //     the strip rule excludes them.
  // Returns a Uint8Array copy, or null when no embedded JPEG exists
  // (e.g. lossy DNGs, which have no preview — preview mode then falls
  // back to a half-size develop instead of failing).
  function extractEmbeddedPreview(buf) {
    if (!buf || buf.byteLength < 16) return null;
    const u8 = new Uint8Array(buf);
    const candidates = [];
    const seenIfds = new Set();
    const isTiff = isTiffHeader(u8);
    const isRw2 = u8[0] === 0x49 && u8[1] === 0x49 && u8[2] === 0x55 && u8[3] === 0x00;
    const isOrf = u8[0] === 0x49 && u8[1] === 0x49 && u8[2] === 0x52 && (u8[3] === 0x4f || u8[3] === 0x53);
    const isRaf = u8[0] === 0x46 && u8[1] === 0x55 && u8[2] === 0x4a && u8[3] === 0x49;
    let isDng = false;
    if (isTiff) {
      const queue = [{ off: u32le(u8, 4), ifd0: true }];
      let guard = 0;
      while (queue.length && guard++ < 64) {
        const { off, ifd0 } = queue.shift();
        if (!off || off < 8 || seenIfds.has(off)) continue;
        seenIfds.add(off);
        const ifd = readTiffIfd(u8, 0, off);
        if (!ifd) continue;
        if (ifd.entries.has(0xc61a)) isDng = true; // DNGVersion: strips are RAW data, not previews
        const t513 = ifd.entries.get(0x0201), t514 = ifd.entries.get(0x0202);
        if (t513 && t514) {
          const joff = t513.raw32, jlen = t514.raw32;
          if (isJpegBlob(u8, joff, jlen)) {
            const blob = u8.slice(joff, joff + jlen);
            if (ifd0) return blob; // IFD0's preview wins outright
            candidates.push(blob);
          }
        }
        const t111 = ifd.entries.get(0x0111), t117 = ifd.entries.get(0x0117);
        if (!isDng && t111 && t117) {
          const offs = tiffTagValues(u8, t111), lens = tiffTagValues(u8, t117);
          for (let i = 0; i < Math.min(offs.length, lens.length); i++) {
            if (isJpegBlob(u8, offs[i], lens[i])) candidates.push(u8.slice(offs[i], offs[i] + lens[i]));
          }
        }
        if (isRw2) {
          const t2e = ifd.entries.get(0x002e);
          if (t2e && t2e.type === 7 && t2e.count >= 1024 && isJpegBlob(u8, t2e.raw32, t2e.count)) {
            candidates.push(u8.slice(t2e.raw32, t2e.raw32 + t2e.count));
          }
        }
        const sub = ifd.entries.get(0x014a); // SubIFD offsets
        if (sub) {
          for (const v of tiffTagValues(u8, sub)) {
            if (v) queue.push({ off: v, ifd0: false });
          }
        }
        if (ifd.next) queue.push({ off: ifd.next, ifd0: false });
      }
    }
    if (candidates.length) {
      candidates.sort((a, b) => b.length - a.length);
      return candidates[0];
    }
    if (isDng) return null; // DNGs have no preview: never scan for one
    if (isRaf) {
      const off = (((u8[84] << 24) | (u8[85] << 16) | (u8[86] << 8) | u8[87]) >>> 0);
      const len = (((u8[88] << 24) | (u8[89] << 16) | (u8[90] << 8) | u8[91]) >>> 0);
      if (off > 0 && len >= 1024 && off + len <= u8.length && isJpegBlob(u8, off, len)) {
        return u8.slice(off, off + len);
      }
    }
    if (isTiff && !isOrf && !isRw2) return null; // TIFF RAWs with no IFD preview have none:
    // a lossy DNG's JPEG-compressed RAW strip must NOT be mistaken
    // for a preview — full mode decodes that strip properly instead.
    // Scan for standalone JPEG streams (CR3, RAF fallback, ORF, RW2):
    // every FFD8 ... FFD9 run is a candidate; take the largest valid
    // 8-bit JPEG of at least 1 KB. Bounded scan: a 57 MB file has few
    // SOI markers. A run is only a candidate when it starts with a real
    // JPEG segment marker and parses to an 8-bit frame header — sensor
    // bytes that merely contain FFD8 fail here.
    let best = null;
    for (let i = 0; i + 2 < u8.length; i++) {
      if (u8[i] !== 0xff || u8[i + 1] !== 0xd8) continue;
      if (u8[i + 2] !== 0xff) continue;
      const m2 = u8[i + 3];
      const okMarker = m2 === 0xdb || m2 === 0xe0 || m2 === 0xe1 || m2 === 0xee || m2 === 0xfe ||
        (m2 >= 0xc0 && m2 <= 0xcf && m2 !== 0xc4 && m2 !== 0xc8 && m2 !== 0xcc);
      if (!okMarker) continue;
      let end = -1;
      for (let j = i + 2; j + 1 < u8.length && j < i + 64 * 1024 * 1024; j++) {
        if (u8[j] === 0xff && u8[j + 1] === 0xd9) { end = j + 2; break; }
      }
      if (end > 0 && end - i >= 1024 && isJpegBlob(u8, i, end - i) && (!best || end - i > best.length)) {
        best = u8.slice(i, end);
      }
      if (end > 0) i = end - 2;
    }
    return best;
  }
  function u32le(u8, o) {
    return (u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16) | (u8[o + 3] << 24)) >>> 0;
  }

  // Everything about RAW except the actual pixel decode/encode is pure
  // and platform-free — expose it as the tool's core for the CLI.
  ToolCores["raw-to-jpg"] = { RAW_EXTS, detectRawFormat, extractEmbeddedPreview, extractExif, insertExifSegment, effectiveOrientation };

  let rawConvertLoader = null;
  function loadRawConvert() {
    if (typeof window !== "undefined" && window.createRawConvertCore) {
      return Promise.resolve(window.createRawConvertCore);
    }
    if (!rawConvertLoader) {
      rawConvertLoader = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "vendor/rawconvert/rawconvert-core.js"; // lazy: only when a RAW needs full decode
        s.onload = () => (window.createRawConvertCore ? resolve(window.createRawConvertCore) : reject(new Error("RAW decoder unavailable")));
        s.onerror = () => reject(new Error("RAW decoder failed to load"));
        document.head.appendChild(s);
      });
    }
    return rawConvertLoader;
  }

  // Full decode in the browser: LibRaw via the vendored WASM core.
  // Returns { data: Uint8ClampedArray(RGBA), width, height, meta }.
  // The module is created once per page and reused; each file's WASM
  // processor is reset after use so a batch never holds two RAWs.
  let rawConvertModule = null;
  // halfSize: true = half-resolution demosaic (dcraw -h), used by the
  // preview mode's fallback when a file has no embedded JPEG preview.
  async function decodeRawFull(file, halfSize) {
    const factory = await loadRawConvert();
    if (!rawConvertModule) {
      rawConvertModule = await factory({
        locateFile: (p) => (p.endsWith(".wasm") ? "vendor/rawconvert/rawconvert-core.wasm" : p),
      });
    }
    const mod = rawConvertModule;
    const processor = new mod.RawProcessor();
    try {
      const buf = await file.arrayBuffer();
      const ext = (file.name.split(".").pop() || "raw").toLowerCase();
      mod.FS.writeFile("/tmp/input." + ext, new Uint8Array(buf));
      try {
        if (!processor.loadFromFile("/tmp/input." + ext)) {
          throw new Error(processor.getLastError() || "This RAW file could not be read.");
        }
        const meta = processor.getMetadata();
        if (!processor.process({ colorSpace: 1, interpolation: 3, outputBps: 8, halfSize: !!halfSize, autoWhiteBalance: false, cameraWhiteBalance: true, brightness: 1.0, highlightMode: 0, noiseReduction: 0, medianPasses: 0 })) {
          throw new Error(processor.getLastError() || "This RAW file could not be developed.");
        }
        const exported = processor.exportRawPixels("/tmp/pixels.bin");
        if (!exported) throw new Error(processor.getLastError() || "Could not read the developed pixels.");
        const rawData = mod.FS.readFile("/tmp/pixels.bin");
        const view = new DataView(rawData.buffer, rawData.byteOffset, rawData.byteLength);
        const width = view.getUint32(0, true), height = view.getUint32(4, true);
        const bps = view.getUint16(8, true), colors = view.getUint8(10);
        if (bps !== 8 || colors !== 3 || width < 1 || height < 1 || width > 20000 || height > 20000) {
          throw new Error("Unexpected developed image (" + width + "x" + height + ", " + bps + "bpp, " + colors + " channels).");
        }
        const rgb = rawData.subarray(11, 11 + width * height * 3);
        const rgba = new Uint8ClampedArray(width * height * 4);
        for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
          rgba[j] = rgb[i]; rgba[j + 1] = rgb[i + 1]; rgba[j + 2] = rgb[i + 2]; rgba[j + 3] = 255;
        }
        return { data: rgba, width, height, meta };
      } finally {
        try { mod.FS.unlink("/tmp/input." + ext); } catch (e) { /* ignore */ }
        try { mod.FS.unlink("/tmp/pixels.bin"); } catch (e) { /* ignore */ }
      }
    } finally {
      try { processor.reset(); } catch (e) { /* ignore */ }
      try { processor.delete(); } catch (e) { /* ignore */ }
    }
  }

  ToolRegistry.register({
    id: "raw-to-jpg", name: "RAW to JPG", category: "Images", icon: "📷",
    description: "Convert camera RAW photos (Sony ARW, Nikon NEF, Canon CR2/CR3, Fujifilm RAF, DNG…) to JPG — fast embedded preview or full RAW develop, right on your device.",
    keywords: "raw arw nef cr2 cr3 raf dng orf rw2 pef camera photo sony nikon canon fujifilm convert jpg",
    cli: {
      mcp: true,
      inputs: "batch", outputKind: "files",
      acceptExts: RAW_EXTS,
      zipName: "raw-to-jpg.zip",
      options: [
        { name: "mode", kind: "shared", values: ["preview", "fast", "balanced", "full"], default: "fast", help: "Speed/quality scale: preview = the JPEG embedded in the RAW file (fastest; falls back to a half-resolution develop when a file has no embedded preview); fast = half-resolution demosaic downscaled to 1/4 linear size; balanced = half-resolution demosaic (1/2 linear size); full = demosaic at full resolution (slowest, best quality)." },
        { name: "quality", kind: "shared", default: 92 },
        { name: "keep-details", kind: "tool", type: "boolean", default: true, help: "Keep the photo's EXIF details (date taken, camera, place) in the JPG." },
        { name: "zip", kind: "shared" },
      ],
      examples: ["toolcrate raw-to-jpg photo.arw", "toolcrate raw-to-jpg photo.nef --mode preview", "toolcrate raw-to-jpg photos/ --mode full --quality 90 --zip", "toolcrate raw-to-jpg photo.arw --mode balanced", "toolcrate raw-to-jpg photos/ --out-dir converted --mode fast"],
      smoke: { argv: ["{DATA}/lossy.dng"] },
      async run(ctx) {
        const R = ctx.backends.raster, core = ToolCores["raw-to-jpg"];
        const e = ctx.entry;
        const buf = e.bytes.buffer.slice(e.bytes.byteOffset, e.bytes.byteOffset + e.bytes.byteLength);
        const detected = core.detectRawFormat(buf, e.name);
        if (!detected) throw new Error("Not a camera RAW file.");
        const exif = core.extractExif(buf);
        const mode = ctx.opts.mode || "fast";
        let pixels, orientation, fallback = null;
        if (mode === "preview") {
          const preview = core.extractEmbeddedPreview(buf);
          if (preview) {
            const img = R.decodeImage(preview);
            orientation = core.effectiveOrientation(exif, null, img.width, img.height);
            pixels = R.applyOrientation(img, orientation);
          } else {
            // No embedded JPEG at all (lossy DNGs — CR3 and RAF do embed
            // JPEG previews, §3.1):
            // fall back to a half-resolution develop — a quarter of the
            // pixels of a full develop, still far cheaper, and good
            // enough for a preview. If that fails too, the error below
            // is the develop error, which names the real problem.
            const decoded = await R.decodeRaw(buf, e.name, { halfSize: true });
            const tw = Math.max(1, Math.round(decoded.meta.width / 2));
            const th = Math.max(1, Math.round(decoded.meta.height / 2));
            const img0 = (decoded.width !== tw || decoded.height !== th)
              ? R.resize(decoded, tw, th) : decoded;
            orientation = core.effectiveOrientation(exif, null, img0.width, img0.height);
            pixels = R.applyOrientation(img0, orientation);
            fallback = "half-size-develop";
          }
        } else if (mode === "fast" || mode === "balanced") {
          // Half-resolution demosaic (LibRaw half-size: a quarter of the
          // pixels, no noise reduction / sharpening beyond LibRaw's
          // defaults), then a bilinear downscale to the exact target
          // size (1/4 linear for fast, 1/2 for balanced). The resize
          // is unconditional: half-size is a Bayer-only shortcut — for
          // LinearRaw files (lossy DNG) it is a no-op and the decode
          // comes back full-size, so the target size is enforced here.
          const decoded = await R.decodeRaw(buf, e.name, { halfSize: true });
          const div = mode === "fast" ? 4 : 2;
          const tw = Math.max(1, Math.round(decoded.meta.width / div));
          const th = Math.max(1, Math.round(decoded.meta.height / div));
          const img = (decoded.width !== tw || decoded.height !== th)
            ? R.resize(decoded, tw, th) : decoded;
          orientation = core.effectiveOrientation(exif, null, img.width, img.height);
          pixels = R.applyOrientation(img, orientation);
        } else {
          const decoded = await R.decodeRaw(buf, e.name);
          orientation = core.effectiveOrientation(exif, null, decoded.width, decoded.height);
          pixels = R.applyOrientation(decoded, orientation);
        }
        let jpg = R.encodeImage(pixels, "jpeg", ctx.opts.quality);
        if (ctx.opts.keepDetails && exif) {
          const merged = core.insertExifSegment(new Uint8Array(jpg), exif.bytes);
          if (merged !== jpg) jpg = Buffer.from(merged);
        }
        const res = { artifacts: [{ name: stemOf(e.name) + ".jpg", bytes: jpg }] };
        if (fallback) res.data = { mode: "preview", fallback };
        return res;
      },
    },
    render(c, H) {
      let files = [];
      let running = false, cancelled = false;

      const modeSel = document.createElement("select");
      modeSel.innerHTML = '<option value="preview">Preview — the JPEG inside the file (fastest)</option><option value="fast" selected>Fast — develop at 1/4 size</option><option value="balanced">Balanced — develop at 1/2 size</option><option value="full">Full — develop at full resolution (slowest, best)</option>';
      const quality = document.createElement("input");
      quality.type = "number"; quality.value = 92; quality.min = 1; quality.max = 100; quality.className = "raw-quality";
      const keep = document.createElement("input");
      keep.type = "checkbox"; keep.checked = true; keep.className = "raw-keep";
      const keepLabel = H.el("label", null, " Keep photo details (date taken, camera, place)");
      keepLabel.prepend(keep);
      const progress = H.el("p", "note raw-progress", "");
      const listWrap = H.el("div", "raw-list");
      const out = H.resultArea();

      async function decodePreview(file, buf) {
        const preview = extractEmbeddedPreview(buf);
        if (!preview) throw new Error("No embedded JPEG preview in this file — try Full quality instead.");
        const blob = new Blob([preview], { type: "image/jpeg" });
        let bmp;
        if (window.createImageBitmap) bmp = await createImageBitmap(blob, { imageOrientation: "none" });
        else bmp = await H.readImage(blob);
        return bmp;
      }

      // Develop to a canvas: halfSize = LibRaw half-resolution demosaic.
      // Returns { canvas, w, h, meta } with meta.width/height the FULL
      // sensor size (for the Fast downscale target).
      async function developCanvas(file, halfSize) {
        const decoded = await decodeRawFull(file, halfSize);
        const cv0 = document.createElement("canvas");
        cv0.width = decoded.width; cv0.height = decoded.height;
        cv0.getContext("2d").putImageData(new ImageData(decoded.data, decoded.width, decoded.height), 0, 0);
        return { canvas: cv0, w: decoded.width, h: decoded.height, meta: decoded.meta };
      }
      function downscaleCanvas(src, tw, th) {
        const cv = document.createElement("canvas");
        cv.width = tw; cv.height = th;
        cv.getContext("2d").drawImage(src, 0, 0, tw, th);
        return cv;
      }

      async function convertOne(file, mode, keepDetails, q) {
        const buf = await file.arrayBuffer();
        const detected = detectRawFormat(buf, file.name);
        if (!detected) throw new Error("Not a camera RAW file.");
        const exif = extractExif(buf);
        let bmp = null, w, h, usedMode = mode;
        try {
          if (mode === "preview") {
            try {
              bmp = await decodePreview(file, buf);
            } catch (previewErr) {
              // No embedded JPEG (or an unreadable one): fall back to a
              // half-resolution develop — same pixels the CLI preview
              // mode falls back to — and say so in the row.
              const d = await developCanvas(file, true);
              const tw = Math.max(1, Math.round(d.meta.width / 2));
              const th = Math.max(1, Math.round(d.meta.height / 2));
              bmp = (d.w !== tw || d.h !== th) ? downscaleCanvas(d.canvas, tw, th) : d.canvas;
              w = tw; h = th;
              usedMode = "preview (half-size develop)";
            }
          } else if (mode === "fast" || mode === "balanced") {
            try {
              const d = await developCanvas(file, true);
              const div = mode === "fast" ? 4 : 2;
              const tw = Math.max(1, Math.round(d.meta.width / div));
              const th = Math.max(1, Math.round(d.meta.height / div));
              // Unconditional target size: half-size is a Bayer-only
              // shortcut — for LinearRaw files it is a no-op and the
              // develop comes back full-size (see the CLI twin above).
              bmp = (d.w !== tw || d.h !== th) ? downscaleCanvas(d.canvas, tw, th) : d.canvas;
              w = tw; h = th;
            } catch (developErr) {
              // Develop failed (unsupported camera/compression) — fall
              // back to the embedded preview rather than failing outright.
              bmp = await decodePreview(file, buf);
              usedMode = "preview (fallback)";
            }
          } else {
            try {
              const d = await developCanvas(file, false);
              bmp = d.canvas; w = d.w; h = d.h;
            } catch (fullErr) {
              // Full develop failed (unsupported camera/compression) —
              // fall back to the embedded preview rather than failing
              // the file outright, and say so in the row.
              bmp = await decodePreview(file, buf);
              usedMode = "preview (fallback)";
            }
          }
          if (!bmp) throw new Error("Couldn't read this file.");
          w = w || bmp.width || bmp.naturalWidth; h = h || bmp.height || bmp.naturalHeight;
          const orientation = effectiveOrientation(exif, null, w, h);
          const cv = orientedCanvas(bmp, w, h, orientation);
          if (bmp.close) bmp.close();
          const outW = cv.width, outH = cv.height;
          let blob = await new Promise((res) => cv.toBlob(res, "image/jpeg", q));
          cv.width = 0; cv.height = 0; // release the canvas promptly
          if (!blob) throw new Error("Couldn't encode the JPG.");
          if (keepDetails && exif) {
            const jb = new Uint8Array(await blob.arrayBuffer());
            const merged = insertExifSegment(jb, exif.bytes);
            if (merged !== jb) blob = new Blob([merged], { type: "image/jpeg" });
          }
          return { blob, usedMode, w: outW, h: outH };
        } finally {
          if (bmp && bmp.close) bmp.close();
        }
      }

      function friendlyErr(e) {
        const m = (e && e.message) || "";
        return m.indexOf("Not a camera RAW") === 0 || m.indexOf("No embedded JPEG") === 0 || m.indexOf("Couldn't") === 0
          ? m : "Couldn't read this file.";
      }

      async function run() {
        if (running) return;
        listWrap.innerHTML = "";
        out.innerHTML = "";
        if (!files.length) {
          listWrap.append(H.el("div", "error", "Choose at least one RAW file first."));
          return;
        }
        running = true; cancelled = false;
        convertBtn.disabled = true;
        const mode = modeSel.value;
        const q = Math.min(100, Math.max(1, +quality.value || 92)) / 100;
        const keepDetails = keep.checked;
        const usedNames = new Map();
        const successes = [];
        let done = 0, failed = 0;
        for (const file of files) { // sequential on purpose: one photo in memory at a time
          if (cancelled) break;
          progress.textContent = "Converting " + (done + failed + 1) + " of " + files.length + "…";
          const rowEl = H.el("div", "raw-row", "⏳ " + file.name);
          listWrap.append(rowEl);
          try {
            const { blob, usedMode, w, h } = await convertOne(file, mode, keepDetails, q);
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
              H.el("span", null, "✓ " + outName + " (" + w + " × " + h + ", " + usedMode + ", " + Math.max(1, Math.round(blob.size / 1024)) + " KB) "),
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
          const zipWrap = H.el("div", "raw-zip");
          zipWrap.append(H.download(zipBlob, "raw-to-jpg.zip"));
          out.append(zipWrap);
        }
        running = false;
        convertBtn.disabled = false;
      }

      const convertBtn = H.button("Convert all", () => run());
      const cancelBtn = H.button("Cancel", () => { cancelled = true; }, true);
      c.append(
        H.dropzone({ accept: ".arw,.nef,.cr2,.cr3,.raf,.orf,.rw2,.pef,.dng", multiple: true, label: "Drop RAW files (.arw .nef .cr2 .cr3 .raf .orf .rw2 .pef .dng) here or click to choose", onFiles: (arr) => { files = arr; } }),
        H.row(H.el("label", null, "Mode:"), modeSel, H.el("label", null, "JPG quality (%):"), quality, keepLabel),
        H.el("p", "note", "Speed / quality, fastest first: Preview uses the JPEG the camera embedded in the file — instant, but smaller (often ~1600 px); if a file has no embedded preview it falls back to a quick half-resolution develop. Fast develops the sensor data at 1/4 size, Balanced at 1/2 size, Full at full resolution — a 50 MP photo at Full takes seconds and ~1 GB of memory. If a develop fails for a file, the preview is used instead and the row says so."),
        H.el("p", "note", "Keeping photo details includes location when it's in the photo — untick for a clean copy. Canon CR3 and Fujifilm RAF (X-Trans) need Full quality; they have no TIFF preview to extract."),
        H.row(convertBtn, cancelBtn),
        progress,
        listWrap,
        out
      );
    },
  });
  // ---------- Passport Photo ----------
  // Country/document presets are data (design-passport-photo.md §2-3):
  // adding a country is adding a row. Geometry, background heuristic,
  // sheet layout/composition and density metadata are pure core code
  // shared by GUI, CLI and MCP; only decode/encode engines differ
  // (Canvas in the GUI, the raster backend in the CLI). Background
  // replacement + face auto-position use an opt-in model pack that is
  // downloaded once, SHA-256-verified and cached — never bundled.
  const PASSPORT_PRESETS = [
    { id: "us", label: "United States — passport", widthMm: 50.8, heightMm: 50.8, outputWidth: 600, outputHeight: 600, dpi: 300,
      headMinMm: 25, headMaxMm: 35, targetHeadMm: 30, crownTopMm: 5, eyeFromBottomMm: [28.6, 34.9],
      backgroundKind: "white", backgroundLabel: "white or off-white, without shadows, texture or lines",
      backgroundColor: [255, 255, 255], backgroundColorLabel: "white",
      sourceUrl: "https://travel.state.gov/content/travel/en/passports/how-apply/photos.html" },
    { id: "india-passport", label: "India — passport", widthMm: 35, heightMm: 45, outputWidth: 630, outputHeight: 810, dpi: 457,
      headMinMm: 36, headMaxMm: 38.3, targetHeadMm: 37.1, crownTopMm: 2.5,
      backgroundKind: "white", backgroundLabel: "white",
      backgroundColor: [255, 255, 255], backgroundColorLabel: "white",
      note: "Exports the official 630×810 px upload size; the print sheet places it at 35×45 mm.",
      sourceUrl: "https://www.cgiauckland.gov.in/page/specifications-for-the-passport-photos/" },
    { id: "india-oci", label: "India — OCI", widthMm: 51, heightMm: 51, outputWidth: 602, outputHeight: 602, dpi: 300,
      headMinMm: 40.8, headMaxMm: 40.8, targetHeadMm: 40.8, crownTopMm: 4, maxBytes: 200 * 1024,
      backgroundKind: "light-not-white", backgroundLabel: "plain light colour, not white, no border",
      backgroundColor: [219, 222, 226], backgroundColorLabel: "light grey (not white)",
      note: "JPEG must be 200×200 to 900×900 px and at most 200 KB; quality is reduced automatically to fit.",
      sourceUrl: "https://www.cgiedinburgh.gov.in/content/OCI-FAQ-1.pdf" },
    { id: "india-visa", label: "India — regular visa", widthMm: 50.8, heightMm: 50.8, outputWidth: 600, outputHeight: 600, dpi: 300,
      headMinMm: 25, headMaxMm: 35, targetHeadMm: 30, crownTopMm: 5, minBytes: 10 * 1024, maxBytes: 300 * 1024,
      backgroundKind: "white-or-light", backgroundLabel: "plain light-coloured or white, no shadows or border",
      backgroundColor: [255, 255, 255], backgroundColorLabel: "white",
      note: "JPEG must be 10–300 KB; quality is reduced automatically to fit the upper limit.",
      sourceUrl: "https://indianvisaonline.gov.in/visa/instruction.html" },
    { id: "uk", label: "United Kingdom — passport", widthMm: 35, heightMm: 45, outputWidth: 413, outputHeight: 531, dpi: 300,
      headMinMm: 29, headMaxMm: 34, targetHeadMm: 31.5, crownTopMm: 5,
      backgroundKind: "cream-grey", backgroundLabel: "plain cream or light grey, with clear contrast",
      backgroundColor: [232, 230, 224], backgroundColorLabel: "cream/light grey",
      sourceUrl: "https://www.gov.uk/photos-for-passports/print" },
    { id: "germany", label: "Germany — passport (Schengen)", widthMm: 35, heightMm: 45, outputWidth: 413, outputHeight: 531, dpi: 300,
      headMinMm: 32, headMaxMm: 36, targetHeadMm: 34, crownTopMm: 4,
      backgroundKind: "neutral-grey", backgroundLabel: "shadow-free single colour contrasting with face and hair; light, ideally neutral grey",
      backgroundColor: [211, 211, 211], backgroundColorLabel: "neutral light grey",
      note: "In Germany the photo is normally captured/transmitted electronically by the authority or a service provider.",
      sourceUrl: "https://www.gesetze-im-internet.de/passv_2007/__16.html" },
    { id: "france", label: "France — passport / ID (Schengen)", widthMm: 35, heightMm: 45, outputWidth: 413, outputHeight: 531, dpi: 300,
      headMinMm: 32, headMaxMm: 36, targetHeadMm: 34, crownTopMm: 4,
      backgroundKind: "light-not-white", backgroundLabel: "plain light colour — white background is forbidden",
      backgroundColor: [220, 225, 232], backgroundColorLabel: "light blue-grey (not white)",
      note: "Head height excludes hair. France requires a photo by an authorised photographer or approved booth.",
      sourceUrl: "https://www.justice.fr/fiche/photo-fournir-titre-identite-passeport-carte-identite" },
    { id: "canada", label: "Canada — passport", widthMm: 50, heightMm: 70, outputWidth: 591, outputHeight: 827, dpi: 300,
      headMinMm: 31, headMaxMm: 36, targetHeadMm: 33.5, crownTopMm: 8,
      backgroundKind: "white-or-light", backgroundLabel: "plain white or light-coloured",
      backgroundColor: [255, 255, 255], backgroundColorLabel: "white",
      note: "Canada requires a commercial photographer/studio; home prints are not accepted for the in-person/by-mail route.",
      sourceUrl: "https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html" },
    { id: "china", label: "China — passport", widthMm: 33, heightMm: 48, outputWidth: 390, outputHeight: 567, dpi: 300,
      headMinMm: 28, headMaxMm: 33, targetHeadMm: 30.5, crownTopMm: 4, headWidthMm: [15, 22],
      backgroundKind: "white", backgroundLabel: "white, no shadows",
      backgroundColor: [255, 255, 255], backgroundColorLabel: "white",
      note: "Crown must be 3–5 mm below the top edge, with at least 7 mm below the chin; head width 15–22 mm.",
      sourceUrl: "https://us.china-embassy.gov.cn/lsfw/zj/hzlxz/201903/t20190309_5098803.htm" },
    { id: "australia", label: "Australia — passport", widthMm: 35, heightMm: 45, outputWidth: 413, outputHeight: 531, dpi: 300,
      headMinMm: 32, headMaxMm: 36, targetHeadMm: 34, crownTopMm: 4,
      backgroundKind: "white-or-light", backgroundLabel: "plain white or light grey, contrasting with the face",
      backgroundColor: [255, 255, 255], backgroundColorLabel: "white",
      note: "Official size is a range (35–40 × 45–50 mm); this exports 35×45 mm. Prints must be dye-sublimation on heavy-weight glossy paper (minimum 200 gsm).",
      sourceUrl: "https://www.passports.gov.au/PhotoGuidelines" },
  ];
  const PASSPORT_SHEETS = {
    "4x6": { id: "4x6", label: "4×6 in", widthMm: 101.6, heightMm: 152.4 },
    a4: { id: "a4", label: "A4", widthMm: 210, heightMm: 297 },
  };
  const passportClamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function passportPreset(id) {
    return PASSPORT_PRESETS.find((p) => p.id === id) || null;
  }
  function passportGuide(preset) {
    const crownMm = preset.crownTopMm;
    const eye = preset.eyeFromBottomMm
      ? { official: true, minFromTopMm: preset.heightMm - preset.eyeFromBottomMm[1], maxFromTopMm: preset.heightMm - preset.eyeFromBottomMm[0] }
      : { official: false, minFromTopMm: crownMm + preset.targetHeadMm * 0.47, maxFromTopMm: crownMm + preset.targetHeadMm * 0.47 };
    return {
      crownMm,
      chinMinMm: crownMm + preset.headMinMm,
      chinMaxMm: crownMm + preset.headMaxMm,
      chinTargetMm: crownMm + preset.targetHeadMm,
      eye,
      headWidthMm: preset.headWidthMm || null,
    };
  }
  // Largest preset-aspect crop in the source, shrunk by zoom and centred
  // on (centerX, centerY) as fractions of the source, clamped inside.
  function passportCropRect(iw, ih, preset, zoom, centerX, centerY) {
    const aspect = preset.outputWidth / preset.outputHeight;
    let baseW = iw, baseH = iw / aspect;
    if (baseH > ih) { baseH = ih; baseW = ih * aspect; }
    const z = passportClamp(Number(zoom) || 1, 1, 6);
    const w = baseW / z, h = baseH / z;
    const cx = passportClamp((centerX == null ? 0.5 : centerX) * iw, w / 2, iw - w / 2);
    const cy = passportClamp((centerY == null ? 0.42 : centerY) * ih, h / 2, ih - h / 2);
    return { x: cx - w / 2, y: cy - h / 2, width: w, height: h, zoom: z, centerX: cx / iw, centerY: cy / ih };
  }
  // Initial framing from a face bounding box. The box usually excludes
  // some hair, so crown/head height are estimated (+18%) — a starting
  // guess for manual alignment, never a compliance verdict.
  function passportFaceTransform(iw, ih, preset, box) {
    const estHead = box.height * 1.18;
    const estCrownY = box.y - box.height * 0.18;
    const desiredCropH = estHead / (preset.targetHeadMm / preset.heightMm);
    const base = passportCropRect(iw, ih, preset, 1, 0.5, 0.5);
    let zoom = base.height / desiredCropH;
    let warning = null;
    if (zoom < 1) { zoom = 1; warning = "Face may be too large in this photo — move back and retake if the crown and chin cannot both fit the guides."; }
    if (zoom > 6) { zoom = 6; warning = "Face may be too small in this photo — move closer and retake if the chin cannot reach the guide band."; }
    const cropH = base.height / zoom;
    const cropTop = estCrownY - (preset.crownTopMm / preset.heightMm) * cropH;
    const rect = passportCropRect(iw, ih, preset, zoom, (box.x + box.width / 2) / iw, (cropTop + cropH / 2) / ih);
    return { zoom: rect.zoom, centerX: rect.centerX, centerY: rect.centerY, warning };
  }
  function passportMedian(values) {
    const s = [...values].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
  }
  function passportPercentile(values, q) {
    const s = [...values].sort((a, b) => a - b);
    return s.length ? s[passportClamp(Math.floor(q * s.length), 0, s.length - 1)] : 0;
  }
  // Border-sample heuristic: median colour + luminance spread across the
  // top and upper-side edges of the crop. A warning, not a verdict —
  // hair/shoulders touching the border can fool it.
  function analyzePassportBackground(img, preset, rect) {
    const rx = rect ? rect.x : 0, ry = rect ? rect.y : 0;
    const rw = rect ? rect.width : img.width, rh = rect ? rect.height : img.height;
    const step = Math.max(1, Math.floor(Math.min(rw, rh) / 180));
    const rs = [], gs = [], bs = [], lums = [];
    for (let y = 0; y < rh; y += step) {
      for (let x = 0; x < rw; x += step) {
        const inTop = y < rh * 0.06;
        const inSide = (x < rw * 0.05 || x > rw * 0.95) && y < rh * 0.65;
        if (!inTop && !inSide) continue;
        const sx = passportClamp(Math.round(rx + x), 0, img.width - 1);
        const sy = passportClamp(Math.round(ry + y), 0, img.height - 1);
        const o = (sy * img.width + sx) * 4;
        const a = img.data[o + 3] / 255;
        const r = img.data[o] * a + 255 * (1 - a);
        const g = img.data[o + 1] * a + 255 * (1 - a);
        const b = img.data[o + 2] * a + 255 * (1 - a);
        rs.push(r); gs.push(g); bs.push(b);
        lums.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
      }
    }
    const r = passportMedian(rs), g = passportMedian(gs), b = passportMedian(bs);
    const lum = passportMedian(lums);
    const spread = passportPercentile(lums, 0.9) - passportPercentile(lums, 0.1);
    const range = Math.max(r, g, b) - Math.min(r, g, b);
    const messages = [];
    if (spread > 34) messages.push("Background does not look plain (shadows, texture or clutter near the edges).");
    const kind = preset.backgroundKind;
    if (kind === "white" && (lum < 218 || range > 34)) messages.push("Background does not look white/off-white enough for " + preset.label + ".");
    if (kind === "white-or-light" && (lum < 185 || range > 48)) messages.push("Background does not look plain white/light-coloured enough for " + preset.label + ".");
    if (kind === "cream-grey" && (lum < 170 || range > 42)) messages.push("Background does not look plain cream/light grey for " + preset.label + ".");
    if (kind === "cream-grey" && lum > 245) messages.push("Background looks white; " + preset.label + " asks for cream or light grey.");
    if (kind === "neutral-grey" && (lum < 145 || range > 30)) messages.push("Background does not look like a plain, neutral light colour for " + preset.label + ".");
    if (kind === "neutral-grey" && lum > 240) messages.push("Background looks white; " + preset.label + " guidance prefers light neutral grey.");
    if (kind === "light-not-white" && lum < 180) messages.push("Background looks too dark for " + preset.label + " (plain light colour required).");
    if (kind === "light-not-white" && lum >= 244 && range <= 20) messages.push("Background looks white; " + preset.label + " forbids a white background.");
    if (kind === "light-not-white" && range > 45) messages.push("Background colour does not look plain/neutral for " + preset.label + ".");
    return {
      status: messages.length ? "warn" : "ok",
      messages,
      sample: { r: Math.round(r), g: Math.round(g), b: Math.round(b), luminance: Math.round(lum), spread: Math.round(spread) },
    };
  }
  // ---- Background fix: opt-in model pack (design-passport-photo.md §9) ----
  // Nothing here is bundled with the app. On explicit user consent the
  // pack is downloaded once from the pinned URLs below, every file is
  // SHA-256-verified before use, and it is cached locally (Cache Storage
  // in the GUI, a cache directory for the CLI). Without the pack the
  // tool is exactly the v1 manual flow. Licences verified Dec 12, 2026:
  // MODNet code+models Apache-2.0 (upstream README), Xenova ONNX
  // conversion card Apache-2.0, YuNet MIT (opencv_zoo model dir),
  // ONNX Runtime Web MIT.
  const PASSPORT_MODEL_PACK = {
    id: "passport-model-pack-v1",
    files: [
      { id: "ort-js", name: "ort.wasm.min.js", bytes: 53796,
        url: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.wasm.min.js",
        sha256: "b8a78c408c40da65fdc8ba0846f7b2948e92a4c6d6b23cc8e4165e428ad95443",
        license: "MIT", what: "ONNX Runtime Web 1.31.1 (WASM loader)" },
      { id: "ort-wasm", name: "ort-wasm-simd-threaded.wasm", bytes: 14848852,
        url: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.wasm",
        sha256: "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d",
        license: "MIT", what: "ONNX Runtime Web 1.31.1 (WASM engine)" },
      { id: "ort-glue", name: "ort-wasm-simd-threaded.mjs", bytes: 24738,
        url: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.mjs",
        sha256: "30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3",
        license: "MIT", what: "ONNX Runtime Web 1.31.1 (WASM glue)" },
      { id: "modnet", name: "modnet-fp16.onnx", bytes: 12984781,
        url: "https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model_fp16.onnx",
        // huggingface.co redirects resolve downloads to its CDN; the
        // Tauri CSP connect-src must allow both (issue #19 regression
        // test in tests/passport-photo.js enforces this).
        redirectHosts: ["*.cdn.hf.co"],
        sha256: "25f165da9bfd30830a575f1f0490f1acd995975cb349bc02f3d79332e1fe5cf6",
        license: "Apache-2.0", what: "MODNet portrait-matting model (fp16 ONNX)" },
      { id: "yunet", name: "yunet-2023mar.onnx", bytes: 232589,
        // Direct media URL, NOT github.com/.../raw/...: that 302
        // redirect carries no usable Access-Control-Allow-Origin, so
        // WebView fetch blocks it even though the final host is in the
        // CSP (issues #20/#21). raw.githubusercontent.com and jsDelivr
        // serve the Git LFS pointer for this file, not the model.
        url: "https://media.githubusercontent.com/media/opencv/opencv_zoo/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/face_detection_yunet/face_detection_yunet_2023mar.onnx",
        sha256: "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
        license: "MIT", what: "YuNet face detector (2023mar ONNX)" },
    ],
  };
  PASSPORT_MODEL_PACK.totalBytes = PASSPORT_MODEL_PACK.files.reduce((n, f) => n + f.bytes, 0);
  // MODNet input geometry: short side 512, both sides multiples of 32,
  // long side capped at 1024 so a tall selfie cannot blow up memory.
  function passportModnetInputSize(iw, ih) {
    let scale = 512 / Math.min(iw, ih);
    if (Math.max(iw, ih) * scale > 1024) scale = 1024 / Math.max(iw, ih);
    const snap = (v) => Math.max(32, Math.round(v / 32) * 32);
    return { width: snap(iw * scale), height: snap(ih * scale) };
  }
  // RGBA -> NCHW Float32 tensor data (bilinear resize).
  // mode "modnet": RGB, (v/255 - 0.5) / 0.5. mode "yunet": BGR, raw 0-255
  // (the channel order/values OpenCV Zoo's demo feeds the model).
  function passportRgbaToTensor(img, tw, th, mode) {
    const out = new Float32Array(3 * tw * th);
    const plane = tw * th;
    for (let y = 0; y < th; y++) {
      const sy = passportClamp((y + 0.5) * img.height / th - 0.5, 0, img.height - 1);
      const y0 = Math.floor(sy), y1 = Math.min(img.height - 1, y0 + 1), fy = sy - y0;
      for (let x = 0; x < tw; x++) {
        const sx = passportClamp((x + 0.5) * img.width / tw - 0.5, 0, img.width - 1);
        const x0 = Math.floor(sx), x1 = Math.min(img.width - 1, x0 + 1), fx = sx - x0;
        for (let c = 0; c < 3; c++) {
          const px = (xx, yy) => img.data[(yy * img.width + xx) * 4 + c];
          const v = (px(x0, y0) * (1 - fx) + px(x1, y0) * fx) * (1 - fy) +
                    (px(x0, y1) * (1 - fx) + px(x1, y1) * fx) * fy;
          const ch = mode === "yunet" ? 2 - c : c;
          out[ch * plane + y * tw + x] = mode === "yunet" ? v : (v / 255 - 0.5) / 0.5;
        }
      }
    }
    return out;
  }
  // Bilinear resize of a single-channel alpha matte (Float32, 0..1).
  function passportResizeAlpha(alpha, sw, sh, dw, dh) {
    const out = new Float32Array(dw * dh);
    for (let y = 0; y < dh; y++) {
      const sy = passportClamp((y + 0.5) * sh / dh - 0.5, 0, sh - 1);
      const y0 = Math.floor(sy), y1 = Math.min(sh - 1, y0 + 1), fy = sy - y0;
      for (let x = 0; x < dw; x++) {
        const sx = passportClamp((x + 0.5) * sw / dw - 0.5, 0, sw - 1);
        const x0 = Math.floor(sx), x1 = Math.min(sw - 1, x0 + 1), fx = sx - x0;
        out[y * dw + x] =
          (alpha[y0 * sw + x0] * (1 - fx) + alpha[y0 * sw + x1] * fx) * (1 - fy) +
          (alpha[y1 * sw + x0] * (1 - fx) + alpha[y1 * sw + x1] * fx) * fy;
      }
    }
    return out;
  }
  // Matte tidy-up: remap alpha so faint background haze goes fully
  // transparent and the solid foreground goes fully opaque (this also
  // shrinks the matte a touch, hiding colour fringe), then a small box
  // blur to feather the edge. No brush in this version — flyaway hair
  // and thin glasses frames remain the model's call.
  function passportRefineAlpha(alpha, w, h) {
    const remapped = new Float32Array(alpha.length);
    for (let i = 0; i < alpha.length; i++) {
      remapped[i] = passportClamp((alpha[i] - 0.12) / 0.76, 0, 1);
    }
    const r = Math.max(1, Math.round(Math.min(w, h) / 600));
    const tmp = new Float32Array(alpha.length);
    const out = new Float32Array(alpha.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0, n = 0;
        for (let dx = -r; dx <= r; dx++) {
          const xx = passportClamp(x + dx, 0, w - 1);
          sum += remapped[y * w + xx]; n++;
        }
        tmp[y * w + x] = sum / n;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0, n = 0;
        for (let dy = -r; dy <= r; dy++) {
          const yy = passportClamp(y + dy, 0, h - 1);
          sum += tmp[yy * w + x]; n++;
        }
        out[y * w + x] = sum / n;
      }
    }
    return out;
  }
  // Composite the person (alpha matte, same size as img) onto a solid
  // background colour. Returns a new RGBA image; the original is kept
  // by the caller for the before/after toggle.
  function passportCompositeBackground(img, alpha, color) {
    const out = new Uint8ClampedArray(img.width * img.height * 4);
    for (let i = 0, p = 0; p < img.width * img.height; i += 4, p++) {
      const a = passportClamp(alpha[p], 0, 1);
      out[i] = Math.round(img.data[i] * a + color[0] * (1 - a));
      out[i + 1] = Math.round(img.data[i + 1] * a + color[1] * (1 - a));
      out[i + 2] = Math.round(img.data[i + 2] * a + color[2] * (1 - a));
      out[i + 3] = 255;
    }
    return { data: out, width: img.width, height: img.height };
  }
  // Decode YuNet raw outputs (strides 8/16/32 on a 640x640 input) to the
  // best face in source-image pixels: box + 5 landmarks (eyes, nose,
  // mouth corners). Returns null below the score threshold.
  function passportDecodeYuNet(outputs, srcW, srcH, threshold) {
    const S = 640;
    const minScore = threshold == null ? 0.4 : threshold;
    let best = null;
    for (const stride of [8, 16, 32]) {
      const cls = outputs["cls_" + stride], obj = outputs["obj_" + stride];
      const bbox = outputs["bbox_" + stride], kps = outputs["kps_" + stride];
      if (!cls || !obj || !bbox || !kps) continue;
      const cols = S / stride;
      for (let i = 0; i < cls.length; i++) {
        const score = Math.sqrt(Math.max(0, cls[i]) * Math.max(0, obj[i]));
        if (score < minScore || (best && score <= best.score)) continue;
        const row = Math.floor(i / cols), col = i % cols;
        const cx = (col + bbox[i * 4]) * stride, cy = (row + bbox[i * 4 + 1]) * stride;
        const w = Math.exp(bbox[i * 4 + 2]) * stride, h = Math.exp(bbox[i * 4 + 3]) * stride;
        const landmarks = [];
        for (let k = 0; k < 5; k++) {
          landmarks.push({
            x: (col + kps[i * 10 + k * 2]) * stride / S * srcW,
            y: (row + kps[i * 10 + k * 2 + 1]) * stride / S * srcH,
          });
        }
        best = {
          score,
          box: { x: (cx - w / 2) / S * srcW, y: (cy - h / 2) / S * srcH, width: w / S * srcW, height: h / S * srcH },
          landmarks,
        };
      }
    }
    return best;
  }
  // The warning that must travel with a digitally replaced background.
  function passportAlteredWarning(preset) {
    return "Background was replaced digitally (" + preset.backgroundColorLabel + "). " +
      "Some authorities reject altered photos — check the rules for " + preset.label +
      " before submitting, and keep the original photo. Background fixing does not " +
      "repair shadows on the face, lighting, glasses glare or expression.";
  }
  // Bilinear crop+resize on RGBA, compositing transparency over white
  // (a passport background is never transparent).
  function passportCropResizeRGBA(img, rect, outW, outH) {
    const out = new Uint8ClampedArray(outW * outH * 4);
    for (let y = 0; y < outH; y++) {
      const sy = passportClamp(rect.y + (y + 0.5) * rect.height / outH - 0.5, 0, img.height - 1);
      const y0 = Math.floor(sy), y1 = Math.min(img.height - 1, y0 + 1), fy = sy - y0;
      for (let x = 0; x < outW; x++) {
        const sx = passportClamp(rect.x + (x + 0.5) * rect.width / outW - 0.5, 0, img.width - 1);
        const x0 = Math.floor(sx), x1 = Math.min(img.width - 1, x0 + 1), fx = sx - x0;
        const o = (y * outW + x) * 4;
        for (let c = 0; c < 3; c++) {
          const px = (xx, yy) => {
            const i = (yy * img.width + xx) * 4;
            const a = img.data[i + 3] / 255;
            return img.data[i + c] * a + 255 * (1 - a);
          };
          const top = px(x0, y0) * (1 - fx) + px(x1, y0) * fx;
          const bot = px(x0, y1) * (1 - fx) + px(x1, y1) * fx;
          out[o + c] = Math.round(top * (1 - fy) + bot * fy);
        }
        out[o + 3] = 255;
      }
    }
    return { data: out, width: outW, height: outH };
  }
  function passportSheetLayout(preset, sheetId) {
    const sheet = PASSPORT_SHEETS[sheetId];
    if (!sheet) return null;
    const orientations = [[sheet.widthMm, sheet.heightMm], [sheet.heightMm, sheet.widthMm]];
    let best = null;
    for (const [sw, sh] of orientations) {
      for (const margin of [6, 4, 2, 0]) {
        const gap = margin >= 4 ? 3 : margin === 2 ? 2 : 0;
        const cols = Math.floor((sw - 2 * margin + gap) / (preset.widthMm + gap));
        const rows = Math.floor((sh - 2 * margin + gap) / (preset.heightMm + gap));
        if (cols < 1 || rows < 1) continue;
        const copies = cols * rows;
        const portrait = sh >= sw ? 1 : 0;
        const score = copies * 1000 + margin * 10 + portrait;
        if (!best || score > best.score) {
          best = { score, sheetWidthMm: sw, sheetHeightMm: sh, marginMm: margin, gapMm: gap, cols, rows, copies, portrait: !!portrait };
        }
      }
    }
    if (!best) return null;
    const tileWidthPx = Math.round(preset.widthMm / 25.4 * 300);
    const tileHeightPx = Math.round(preset.heightMm / 25.4 * 300);
    const totalW = best.cols * preset.widthMm + (best.cols - 1) * best.gapMm;
    const totalH = best.rows * preset.heightMm + (best.rows - 1) * best.gapMm;
    const startX = (best.sheetWidthMm - totalW) / 2;
    const startY = (best.sheetHeightMm - totalH) / 2;
    const positions = [];
    for (let row = 0; row < best.rows; row++) {
      for (let col = 0; col < best.cols; col++) {
        positions.push({
          xMm: startX + col * (preset.widthMm + best.gapMm),
          yMm: startY + row * (preset.heightMm + best.gapMm),
          xPx: Math.round((startX + col * (preset.widthMm + best.gapMm)) / 25.4 * 300),
          yPx: Math.round((startY + row * (preset.heightMm + best.gapMm)) / 25.4 * 300),
        });
      }
    }
    return {
      sheetId, label: sheet.label, dpi: 300,
      sheetWidthMm: best.sheetWidthMm, sheetHeightMm: best.sheetHeightMm,
      widthPx: Math.round(best.sheetWidthMm / 25.4 * 300),
      heightPx: Math.round(best.sheetHeightMm / 25.4 * 300),
      marginMm: best.marginMm, gapMm: best.gapMm,
      cols: best.cols, rows: best.rows, copies: best.copies,
      tileWidthPx, tileHeightPx, positions,
    };
  }
  function composePassportSheet(photo, preset, sheetId) {
    const layout = passportSheetLayout(preset, sheetId);
    if (!layout) return null;
    const data = new Uint8ClampedArray(layout.widthPx * layout.heightPx * 4).fill(255);
    const tile = passportCropResizeRGBA(photo, { x: 0, y: 0, width: photo.width, height: photo.height }, layout.tileWidthPx, layout.tileHeightPx);
    for (const pos of layout.positions) {
      for (let y = 0; y < layout.tileHeightPx; y++) {
        const dy = pos.yPx + y;
        if (dy < 0 || dy >= layout.heightPx) continue;
        for (let x = 0; x < layout.tileWidthPx; x++) {
          const dx = pos.xPx + x;
          if (dx < 0 || dx >= layout.widthPx) continue;
          const si = (y * layout.tileWidthPx + x) * 4;
          const di = (dy * layout.widthPx + dx) * 4;
          data[di] = tile.data[si]; data[di + 1] = tile.data[si + 1]; data[di + 2] = tile.data[si + 2]; data[di + 3] = 255;
        }
      }
      // Light cut guide around the copy.
      const guide = [170, 170, 170];
      const x0 = Math.max(0, pos.xPx - 1), x1 = Math.min(layout.widthPx - 1, pos.xPx + layout.tileWidthPx);
      const y0 = Math.max(0, pos.yPx - 1), y1 = Math.min(layout.heightPx - 1, pos.yPx + layout.tileHeightPx);
      for (let x = x0; x <= x1; x++) {
        for (const yy of [y0, y1]) { const di = (yy * layout.widthPx + x) * 4; data[di] = guide[0]; data[di + 1] = guide[1]; data[di + 2] = guide[2]; }
      }
      for (let y = y0; y <= y1; y++) {
        for (const xx of [x0, x1]) { const di = (y * layout.widthPx + xx) * 4; data[di] = guide[0]; data[di + 1] = guide[1]; data[di + 2] = guide[2]; }
      }
    }
    return { image: { data, width: layout.widthPx, height: layout.heightPx }, layout };
  }
  const PASSPORT_CRC_TABLE = (() => {
    const table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    return table;
  })();
  function passportCrc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = PASSPORT_CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  // JFIF density: patch the APP0 segment if present, insert one if not.
  function setPassportJpegDpi(bytes, dpi) {
    const u8 = new Uint8Array(bytes);
    if (u8.length < 4 || u8[0] !== 0xff || u8[1] !== 0xd8) return u8;
    const d = passportClamp(Math.round(dpi) || 300, 1, 65535);
    let i = 2;
    while (i + 4 <= u8.length) {
      if (u8[i] !== 0xff) break;
      const marker = u8[i + 1];
      if (marker === 0xda || marker === 0xd9) break;
      const segLen = (u8[i + 2] << 8) | u8[i + 3];
      if (segLen < 2 || i + 2 + segLen > u8.length) break;
      if (marker === 0xe0 && segLen >= 16 &&
          u8[i + 4] === 0x4a && u8[i + 5] === 0x46 && u8[i + 6] === 0x49 && u8[i + 7] === 0x46 && u8[i + 8] === 0) {
        const out = new Uint8Array(u8);
        out[i + 11] = 1; // density unit: dots per inch
        out[i + 12] = (d >> 8) & 0xff; out[i + 13] = d & 0xff;
        out[i + 14] = (d >> 8) & 0xff; out[i + 15] = d & 0xff;
        return out;
      }
      i += 2 + segLen;
    }
    const app0 = new Uint8Array([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01,
      (d >> 8) & 0xff, d & 0xff, (d >> 8) & 0xff, d & 0xff, 0x00, 0x00]);
    const out = new Uint8Array(u8.length + app0.length);
    out.set(u8.subarray(0, 2), 0);
    out.set(app0, 2);
    out.set(u8.subarray(2), 2 + app0.length);
    return out;
  }
  // PNG pHYs chunk (pixels per metre), replacing any existing one.
  function setPassportPngDpi(bytes, dpi) {
    const u8 = new Uint8Array(bytes);
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (u8.length < 8 || sig.some((v, i) => u8[i] !== v)) return u8;
    const ppm = Math.round((Number(dpi) || 300) / 0.0254);
    const physData = new Uint8Array(9);
    const dv = new DataView(physData.buffer);
    dv.setUint32(0, ppm); dv.setUint32(4, ppm); physData[8] = 1; // unit: metre
    const typeAndData = new Uint8Array(4 + 9);
    typeAndData.set([0x70, 0x48, 0x59, 0x73], 0); // "pHYs"
    typeAndData.set(physData, 4);
    const chunk = new Uint8Array(4 + typeAndData.length + 4);
    new DataView(chunk.buffer).setUint32(0, 9);
    chunk.set(typeAndData, 4);
    new DataView(chunk.buffer).setUint32(4 + typeAndData.length, passportCrc32(typeAndData));
    const parts = [u8.subarray(0, 8)];
    let i = 8, inserted = false;
    while (i + 8 <= u8.length) {
      const len = new DataView(u8.buffer, u8.byteOffset + i, 4).getUint32(0);
      const type = String.fromCharCode(u8[i + 4], u8[i + 5], u8[i + 6], u8[i + 7]);
      const total = 12 + len;
      if (i + total > u8.length) break;
      if (type !== "pHYs") parts.push(u8.subarray(i, i + total));
      if (type === "IHDR" && !inserted) { parts.push(chunk); inserted = true; }
      i += total;
      if (type === "IEND") break;
    }
    if (!inserted) return u8;
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let off = 0;
    for (const p of parts) { out.set(p, off); off += p.length; }
    return out;
  }
  function setPassportImageDpi(bytes, format, dpi) {
    return format === "png" ? setPassportPngDpi(bytes, dpi) : setPassportJpegDpi(bytes, dpi);
  }
  function passportWarnings(preset, rect, background) {
    const warnings = [];
    if (rect && (rect.width < preset.outputWidth || rect.height < preset.outputHeight)) {
      warnings.push("Selected crop is " + Math.round(rect.width) + "×" + Math.round(rect.height) +
        " source pixels for a " + preset.outputWidth + "×" + preset.outputHeight +
        " px photo — export will upscale and may look soft. Use a closer/higher-resolution photo if you can.");
    }
    if (background) warnings.push(...background.messages);
    return warnings;
  }
  ToolCores["passport-photo"] = {
    PRESETS: PASSPORT_PRESETS, SHEETS: PASSPORT_SHEETS,
    preset: passportPreset, guide: passportGuide, cropRect: passportCropRect,
    faceTransform: passportFaceTransform, analyzeBackground: analyzePassportBackground,
    cropResizeRGBA: passportCropResizeRGBA, sheetLayout: passportSheetLayout,
    composeSheet: composePassportSheet, setJpegDpi: setPassportJpegDpi,
    setPngDpi: setPassportPngDpi, setImageDpi: setPassportImageDpi,
    warnings: passportWarnings,
    MODEL_PACK: PASSPORT_MODEL_PACK, modnetInputSize: passportModnetInputSize,
    rgbaToTensor: passportRgbaToTensor, resizeAlpha: passportResizeAlpha,
    refineAlpha: passportRefineAlpha, compositeBackground: passportCompositeBackground,
    decodeYuNet: passportDecodeYuNet, alteredWarning: passportAlteredWarning,
  };

  ToolRegistry.register({
    id: "passport-photo", name: "Passport Photo", category: "Images", icon: "🪪",
    description: "Turn a selfie into a passport-size photo for the country you choose — guides, print size and a printable sheet, all on your device.",
    keywords: "passport photo selfie visa oci id photo country print sheet",
    cli: {
      mcp: true,
      inputs: "single", outputKind: "files", acceptExts: [".jpg", ".jpeg", ".png", ".webp"],
      options: [
        { name: "country", kind: "tool", type: "string", values: PASSPORT_PRESETS.map((p) => p.id), default: "us",
          help: "Country/document preset: " + PASSPORT_PRESETS.map((p) => p.id + " (" + p.label + ")").join(", ") + "." },
        { name: "to", kind: "tool", type: "string", values: ["jpg", "png"], default: "jpg", help: "Output format." },
        { name: "sheet", kind: "tool", type: "string", values: ["none", "4x6", "a4"], default: "none",
          help: "Also produce a printable sheet (4x6 in or A4 at 300 dpi) with exact-size copies and cut guides." },
        { name: "quality", kind: "shared", default: 92 },
        { name: "zoom", kind: "tool", type: "number", default: 1, metavar: "<1-6>", help: "Crop zoom relative to the largest preset-shaped crop (1 = whole frame)." },
        { name: "center-x", kind: "tool", type: "number", default: 50, metavar: "<0-100>", help: "Crop centre, percent of image width." },
        { name: "center-y", kind: "tool", type: "number", default: 42, metavar: "<0-100>", help: "Crop centre, percent of image height." },
        { name: "fix-background", kind: "tool", type: "boolean", default: false,
          help: "Replace the background with the preset's required colour (MODNet portrait matting, on-device). Needs the opt-in model pack — see --allow-model-download. Some authorities reject altered photos; a warning is included in the result." },
        { name: "auto-position", kind: "tool", type: "boolean", default: false,
          help: "Detect the face (YuNet, on-device) and frame the crop to the preset's head/eye guides automatically, overriding --zoom/--center-x/--center-y. Needs the opt-in model pack." },
        { name: "allow-model-download", kind: "tool", type: "boolean", default: false,
          help: "Allow the one-time download of the background-fix model pack (26.8 MiB: ONNX Runtime + MODNet + YuNet) from pinned, SHA-256-verified URLs. Cached locally; offline afterwards. Without this flag nothing is ever downloaded." },
      ],
      examples: [
        "toolcrate passport-photo selfie.jpg --country us -o passport.jpg",
        "toolcrate passport-photo selfie.jpg --country uk --sheet 4x6",
        "toolcrate passport-photo selfie.jpg --country india-oci --out-dir out",
        "toolcrate passport-photo selfie.png --country china --to png --zoom 1.4 --center-y 42",
        "toolcrate passport-photo selfie.jpg --country france --fix-background --auto-position --allow-model-download",
      ],
      smoke: { argv: ["{DATA}/passport-selfie.png", "--country", "us"] },
      async run(ctx) {
        const R = ctx.backends.raster, core = ToolCores["passport-photo"];
        const e = ctx.entries[0];
        const preset = core.preset(ctx.opts.country);
        if (!preset) throw new Error("Unknown country preset: " + ctx.opts.country);
        const decoded = R.decodeImage(e.bytes);
        const buf = e.bytes.buffer.slice(e.bytes.byteOffset, e.bytes.byteOffset + e.bytes.byteLength);
        const exif = extractExif(buf);
        const stored = jpegSofInfo(new Uint8Array(buf), 0, buf.byteLength);
        const orientation = effectiveOrientation(exif, stored, decoded.width, decoded.height);
        let img = R.applyOrientation(decoded, orientation);
        let zoom = ctx.opts.zoom, centerX = ctx.opts.centerX, centerY = ctx.opts.centerY;
        let face = null;
        const modelOpts = { allowDownload: !!ctx.opts.allowModelDownload };
        if (ctx.opts.autoPosition) {
          if (!ctx.backends.passportModel) throw new Error("Auto-position is not available in this build.");
          face = await ctx.backends.passportModel.detectFace(core, img, modelOpts);
          if (!face) throw new Error("No face detected — frame the photo manually with --zoom/--center-x/--center-y.");
          const t = core.faceTransform(img.width, img.height, preset, face.box);
          zoom = t.zoom; centerX = t.centerX * 100; centerY = t.centerY * 100;
          face = { score: Math.round(face.score * 1000) / 1000, box: face.box, warning: t.warning };
        }
        let backgroundFixed = null;
        if (ctx.opts.fixBackground) {
          if (!ctx.backends.passportModel) throw new Error("Background fixing is not available in this build.");
          const alpha = await ctx.backends.passportModel.matte(core, img, modelOpts);
          img = core.compositeBackground(img, alpha, preset.backgroundColor);
          backgroundFixed = { applied: true, color: preset.backgroundColor, colorLabel: preset.backgroundColorLabel };
        }
        const rect = core.cropRect(img.width, img.height, preset, zoom,
          passportClamp(centerX, 0, 100) / 100, passportClamp(centerY, 0, 100) / 100);
        const background = core.analyzeBackground(img, preset, rect);
        const photo = core.cropResizeRGBA(img, rect, preset.outputWidth, preset.outputHeight);
        const format = ctx.opts.to;
        const encode = (pixels, dpi, maxBytes) => {
          if (format === "png") {
            const bytes = core.setImageDpi(R.encodeImage(pixels, "png"), "png", dpi);
            if (maxBytes && bytes.length > maxBytes) {
              throw new Error("PNG is " + Math.round(bytes.length / 1024) + " KB, over the " +
                Math.round(maxBytes / 1024) + " KB limit for " + preset.label + " — use --to jpg.");
            }
            return bytes;
          }
          const qualities = [...new Set([ctx.opts.quality, 88, 84, 80, 75, 70, 65, 60, 55, 50]
            .filter((q) => q <= ctx.opts.quality))];
          let bytes = null;
          for (const q of qualities) {
            bytes = core.setImageDpi(R.encodeImage(pixels, "jpeg", q), "jpg", dpi);
            if (!maxBytes || bytes.length <= maxBytes) return bytes;
          }
          throw new Error("Could not fit the photo under the " + Math.round(maxBytes / 1024) +
            " KB limit for " + preset.label + " (smallest attempt " + Math.round(bytes.length / 1024) + " KB).");
        };
        const stem = stemOf(e.name) + "-passport-" + preset.id;
        const artifacts = [{ name: stem + "." + format, bytes: encode(photo, preset.dpi, preset.maxBytes) }];
        const warnings = core.warnings(preset, rect, background);
        if (backgroundFixed) warnings.push(core.alteredWarning(preset));
        if (face && face.warning) warnings.push(face.warning);
        if (preset.minBytes && artifacts[0].bytes.length < preset.minBytes) {
          warnings.push("File is " + Math.round(artifacts[0].bytes.length / 1024) + " KB, under the " +
            Math.round(preset.minBytes / 1024) + " KB minimum for " + preset.label + ".");
        }
        let sheet = null;
        if (ctx.opts.sheet && ctx.opts.sheet !== "none") {
          const composed = core.composeSheet(photo, preset, ctx.opts.sheet);
          sheet = composed.layout;
          artifacts.push({
            name: stem + "-sheet-" + ctx.opts.sheet + "." + format,
            bytes: encode(composed.image, 300, null),
          });
        }
        return {
          artifacts,
          data: {
            country: preset.id, label: preset.label,
            widthMm: preset.widthMm, heightMm: preset.heightMm,
            widthPx: preset.outputWidth, heightPx: preset.outputHeight, dpi: preset.dpi,
            headHeightMm: [preset.headMinMm, preset.headMaxMm],
            background: { status: background.status, sample: background.sample },
            backgroundFixed,
            face,
            warnings,
            note: preset.note || null,
            sheet: sheet ? { size: sheet.sheetId, copies: sheet.copies, widthPx: sheet.widthPx, heightPx: sheet.heightPx, dpi: 300 } : null,
          },
        };
      },
    },
    render(c, H) {
      const core = ToolCores["passport-photo"];
      let preset = core.preset("us");
      let imgCanvas = null, fname = "selfie";
      let zoom = 1, centerX = 0.5, centerY = 0.42;
      let bgCacheKey = "", bgResult = null;

      const countrySel = document.createElement("select");
      countrySel.className = "passport-country";
      const groups = [
        ["United States", ["us"]],
        ["India", ["india-passport", "india-oci", "india-visa"]],
        ["United Kingdom", ["uk"]],
        ["Schengen / EU", ["germany", "france"]],
        ["Canada", ["canada"]],
        ["China", ["china"]],
        ["Australia", ["australia"]],
      ];
      for (const [label, ids] of groups) {
        const group = document.createElement("optgroup");
        group.label = label;
        for (const id of ids) {
          const p = core.preset(id);
          const opt = document.createElement("option");
          opt.value = id;
          opt.textContent = p.label + " — " + p.widthMm + "×" + p.heightMm + " mm";
          group.append(opt);
        }
        countrySel.append(group);
      }
      const specNote = H.el("p", "note passport-spec", "");
      const canvas = document.createElement("canvas");
      canvas.className = "passport-preview";
      const legend = H.el("p", "note passport-legend",
        "Drag the photo (or use the sliders) and zoom until the top of the head is on the crown line and the chin is inside the shaded chin band. The dashed eye line is official only where the spec says so; elsewhere it is guidance.");
      const printNote = H.el("p", "note passport-print-note", "");
      const status = H.el("div", "passport-status", "");
      const out = H.resultArea();

      const zoomSlider = document.createElement("input");
      zoomSlider.type = "range"; zoomSlider.min = 100; zoomSlider.max = 600; zoomSlider.value = 100;
      zoomSlider.className = "passport-zoom";
      const xSlider = document.createElement("input");
      xSlider.type = "range"; xSlider.min = 0; xSlider.max = 100; xSlider.value = 50;
      xSlider.className = "passport-center-x";
      const ySlider = document.createElement("input");
      ySlider.type = "range"; ySlider.min = 0; ySlider.max = 100; ySlider.value = 42;
      ySlider.className = "passport-center-y";

      const formatSel = document.createElement("select");
      formatSel.className = "passport-format";
      formatSel.innerHTML = '<option value="jpg">JPG</option><option value="png">PNG</option>';
      const sheetSel = document.createElement("select");
      sheetSel.className = "passport-sheet";
      sheetSel.innerHTML = '<option value="none">No print sheet</option><option value="4x6">Print sheet: 4×6 in</option><option value="a4">Print sheet: A4</option>';
      const quality = document.createElement("input");
      quality.type = "number"; quality.value = 92; quality.min = 1; quality.max = 100;
      quality.className = "passport-quality";

      function currentRect() {
        return imgCanvas ? core.cropRect(imgCanvas.width, imgCanvas.height, preset, zoom, centerX, centerY) : null;
      }
      function syncSliders(rect) {
        zoomSlider.value = Math.round(zoom * 100);
        if (rect) {
          xSlider.value = Math.round(rect.centerX * 100);
          ySlider.value = Math.round(rect.centerY * 100);
        }
      }
      function backgroundFor(rect) {
        if (!imgCanvas || !rect) return null;
        const key = [preset.id, fname, useFixed && fixedCanvas ? "fixed" : "orig", Math.round(rect.x), Math.round(rect.y), Math.round(rect.width), Math.round(rect.height)].join("|");
        if (key === bgCacheKey) return bgResult;
        const sample = document.createElement("canvas");
        sample.width = 240;
        sample.height = Math.max(1, Math.round(240 * rect.height / rect.width));
        const sctx = sample.getContext("2d");
        sctx.fillStyle = "#fff";
        sctx.fillRect(0, 0, sample.width, sample.height);
        sctx.drawImage(activeCanvas(), rect.x, rect.y, rect.width, rect.height, 0, 0, sample.width, sample.height);
        const pixels = sctx.getImageData(0, 0, sample.width, sample.height);
        bgResult = core.analyzeBackground(
          { data: pixels.data, width: sample.width, height: sample.height }, preset, null);
        bgCacheKey = key;
        return bgResult;
      }
      function draw() {
        const guide = core.guide(preset);
        canvas.width = 720;
        canvas.height = Math.round(720 * preset.outputHeight / preset.outputWidth);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#f4f4f4";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const rect = currentRect();
        if (imgCanvas && rect) {
          ctx.drawImage(activeCanvas(), rect.x, rect.y, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
        } else {
          ctx.fillStyle = "#667";
          ctx.font = "28px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("Choose a selfie to begin", canvas.width / 2, canvas.height / 2);
        }
        const yFor = (mm) => mm / preset.heightMm * canvas.height;
        const xFor = (mm) => mm / preset.widthMm * canvas.width;
        // Chin band (acceptable head-height range).
        ctx.fillStyle = "rgba(217,119,87,0.28)";
        ctx.fillRect(0, yFor(guide.chinMinMm), canvas.width, Math.max(2, yFor(guide.chinMaxMm) - yFor(guide.chinMinMm)));
        const line = (y, color, dashed, label) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.setLineDash(dashed ? [10, 8] : []);
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
          ctx.setLineDash([]);
          if (label) {
            ctx.font = "bold 22px sans-serif";
            ctx.textAlign = "left";
            ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,0.65)";
            ctx.strokeText(label, 10, y - 8);
            ctx.fillStyle = "#fff";
            ctx.fillText(label, 10, y - 8);
          }
        };
        line(yFor(guide.crownMm), "#d97757", false, "crown");
        line(yFor(guide.chinTargetMm), "#d97757", true, "chin");
        if (guide.eye.official) {
          ctx.fillStyle = "rgba(70,140,220,0.22)";
          ctx.fillRect(0, yFor(guide.eye.minFromTopMm), canvas.width,
            Math.max(2, yFor(guide.eye.maxFromTopMm) - yFor(guide.eye.minFromTopMm)));
          line(yFor((guide.eye.minFromTopMm + guide.eye.maxFromTopMm) / 2), "#468cdC", true, "eyes");
        } else {
          line(yFor(guide.eye.minFromTopMm), "rgba(70,140,220,0.85)", true, "eyes (guide)");
        }
        // Centre line and China's head-width band.
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 8]);
        ctx.beginPath(); ctx.moveTo(canvas.width / 2, 0); ctx.lineTo(canvas.width / 2, canvas.height); ctx.stroke();
        if (guide.headWidthMm) {
          for (const wMm of guide.headWidthMm) {
            for (const side of [-1, 1]) {
              const x = canvas.width / 2 + side * xFor(wMm / 2);
              ctx.beginPath(); ctx.moveTo(x, yFor(guide.crownMm)); ctx.lineTo(x, yFor(guide.chinMaxMm)); ctx.stroke();
            }
          }
        }
        ctx.setLineDash([]);
        specNote.textContent = preset.label + ": " + preset.widthMm + "×" + preset.heightMm + " mm, head " +
          (preset.headMinMm === preset.headMaxMm ? preset.headMinMm : preset.headMinMm + "–" + preset.headMaxMm) +
          " mm, background " + preset.backgroundLabel + ". Export " + preset.outputWidth + "×" + preset.outputHeight +
          " px at " + preset.dpi + " dpi." + (preset.note ? " " + preset.note : "");
        printNote.textContent = "How to print: " + (
          preset.id.startsWith("india-")
            ? "digital upload is the main route — Passport Seva / OCI accept the exported photo file as-is. For physical prints, a local photo studio or print shop will print the 4×6 sheet for roughly ₹20–50 and cut it to size, or order prints online (Zoomin, Printo, Photojaanic). "
            : preset.id === "us"
              ? "take the 4×6 sheet to a photo counter (CVS, Walgreens, Walmart — about 30–50 cents) or print it at home on glossy photo paper. "
              : "take the print sheet to a photo counter or print it at home on glossy photo paper. ") +
          "Always print at 100% / “actual size”, never “fit to page” — scaling changes the photo's dimensions and can get it rejected. At a kiosk, turn off auto-enhance and auto-crop. Then cut along the light guides.";
        status.innerHTML = "";
        if (imgCanvas && rect) {
          const bg = backgroundFor(rect);
          const warnings = core.warnings(preset, rect, bg);
          if (useFixed && fixedCanvas) warnings.push(core.alteredWarning(preset));
          if (!warnings.length) {
            status.append(H.el("p", "note passport-ok", "✓ Background looks plain and light enough in the sampled edges. Still check expression, gaze, glasses glare and shadows yourself — the tool cannot verify those."));
          } else {
            for (const w of warnings) status.append(H.el("p", "error passport-warning", "⚠ " + w));
          }
        }
        syncSliders(rect);
      }
      async function decodeSelfie(file) {
        const buf = await file.arrayBuffer();
        const exif = extractExif(buf);
        const stored = jpegSofInfo(new Uint8Array(buf), 0, buf.byteLength);
        let bmp = null;
        if (window.createImageBitmap) {
          try { bmp = await createImageBitmap(file, { imageOrientation: "none" }); } catch (e) { /* retry plain */ }
          if (!bmp) { try { bmp = await createImageBitmap(file); } catch (e) { /* fall through */ } }
        }
        if (!bmp) bmp = await H.readImage(file);
        const iw = bmp.width || bmp.naturalWidth, ih = bmp.height || bmp.naturalHeight;
        const orientation = effectiveOrientation(exif, stored, iw, ih);
        const oriented = orientedCanvas(bmp, iw, ih, orientation);
        if (bmp.close) bmp.close();
        return oriented;
      }
      const autoBtn = H.button("Auto-position", async () => {
        if (!imgCanvas) return;
        const applyBox = (box) => {
          const t = core.faceTransform(imgCanvas.width, imgCanvas.height, preset, box);
          zoom = t.zoom; centerX = t.centerX; centerY = t.centerY;
          draw();
          if (t.warning) status.append(H.el("p", "error passport-warning", "⚠ " + t.warning));
        };
        try {
          // YuNet from the model pack when it is already cached; the
          // platform FaceDetector when it exists (no download); else
          // the consent panel for the pack. Manual framing always works.
          if (await cachedPackFiles()) {
            packStatus.textContent = "Detecting face on this device…";
            const sample = pixelsOf(imgCanvas, 640, 640);
            const tensor = core.rgbaToTensor(
              { data: sample.data, width: 640, height: 640 }, 640, 640, "yunet");
            const outputs = await runModel("yunet", tensor, [1, 3, 640, 640]);
            packStatus.textContent = "";
            const face = outputs && core.decodeYuNet(outputs, imgCanvas.width, imgCanvas.height);
            if (!face) {
              status.innerHTML = "";
              status.append(H.el("p", "error", "No face detected — position the photo manually with the guides."));
              return;
            }
            applyBox(face.box);
            return;
          }
          if (window.FaceDetector) {
            const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
            const faces = await detector.detect(imgCanvas);
            if (!faces || !faces.length) {
              status.innerHTML = "";
              status.append(H.el("p", "error", "No face detected — position the photo manually with the guides."));
              return;
            }
            const box = faces[0].boundingBox;
            applyBox({ x: box.x, y: box.y, width: box.width, height: box.height });
            return;
          }
          packStatus.textContent = "Detecting face on this device…";
          const sample = pixelsOf(imgCanvas, 640, 640);
          const tensor = core.rgbaToTensor(
            { data: sample.data, width: 640, height: 640 }, 640, 640, "yunet");
          const outputs = await runModel("yunet", tensor, [1, 3, 640, 640]);
          packStatus.textContent = "";
          if (!outputs) return; // declined download
          const face = core.decodeYuNet(outputs, imgCanvas.width, imgCanvas.height);
          if (!face) {
            status.innerHTML = "";
            status.append(H.el("p", "error", "No face detected — position the photo manually with the guides."));
            return;
          }
          applyBox(face.box);
        } catch (e) {
          packStatus.textContent = "";
          status.innerHTML = "";
          status.append(H.el("p", "error", "Auto-position failed: " + (e.message || e) +
            " — position the photo manually with the guides."));
        }
      }, true);
      const resetBtn = H.button("Reset framing", () => { zoom = 1; centerX = 0.5; centerY = 0.42; draw(); }, true);

      // ---- Background fix + face auto-position (opt-in model pack) ----
      // The pack (ONNX Runtime WASM + MODNet + YuNet) is downloaded once
      // with explicit consent, SHA-256-verified, cached in Cache
      // Storage, and run in a worker. Declining leaves the v1 manual
      // flow untouched. See design-passport-photo.md §9.
      let alphaMatte = null, fixedCanvas = null, origPixels = null, useFixed = false;
      let packFiles = null, modelWorker = null, modelBusy = false, workerSeq = 0;
      const workerPending = new Map();

      const packStatus = H.el("p", "note passport-pack-status", "");
      const consentPanel = H.el("div", "passport-consent", "");
      consentPanel.style.display = "none";
      const fixToggleLabel = H.el("label", "passport-fix-toggle", "");
      const fixToggle = document.createElement("input");
      fixToggle.type = "checkbox";
      fixToggle.className = "passport-use-fixed";
      fixToggleLabel.append(fixToggle, document.createTextNode(" Use fixed background"));
      fixToggleLabel.style.display = "none";
      fixToggle.addEventListener("change", () => { useFixed = fixToggle.checked; bgCacheKey = ""; draw(); });

      function activeCanvas() {
        return useFixed && fixedCanvas ? fixedCanvas : imgCanvas;
      }
      async function sha256Hex(buf) {
        const digest = await crypto.subtle.digest("SHA-256", buf);
        return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
      }
      // One cached pack file, SHA-256-verified, or null. Files are
      // cached individually as they download, so an interrupted pack
      // download resumes instead of starting over (issues #20/#21:
      // ~26.5 MiB had downloaded before the last file failed).
      async function cachedPackFile(cache, f) {
        if (!cache) return null;
        try {
          const hit = await cache.match(f.url);
          if (!hit) return null;
          const buf = await hit.arrayBuffer();
          if (buf.byteLength !== f.bytes || (await sha256Hex(buf)) !== f.sha256) {
            await cache.delete(f.url);
            return null;
          }
          return buf;
        } catch (e) { return null; }
      }
      async function openPackCache() {
        try { return window.caches ? await caches.open(core.MODEL_PACK.id) : null; }
        catch (e) { return null; }
      }
      // Whatever verified files are already cached (possibly partial).
      async function partialCachedPack() {
        const cache = await openPackCache();
        const found = {};
        let bytes = 0;
        for (const f of core.MODEL_PACK.files) {
          const buf = await cachedPackFile(cache, f);
          if (buf) { found[f.id] = buf; bytes += f.bytes; }
        }
        return { files: found, bytes };
      }
      async function cachedPackFiles() {
        if (packFiles) return packFiles;
        const partial = await partialCachedPack();
        if (Object.keys(partial.files).length !== core.MODEL_PACK.files.length) return null;
        packFiles = partial.files;
        return packFiles;
      }
      function askPackConsent(remainingBytes) {
        return new Promise((resolve) => {
          const mib = ((remainingBytes == null ? core.MODEL_PACK.totalBytes : remainingBytes) / 1048576).toFixed(1);
          consentPanel.innerHTML = "";
          consentPanel.append(
            H.el("p", "note", "Background fixing runs a portrait-matting model (MODNet) and a face detector (YuNet) " +
              "entirely on this device. They are not bundled with ToolCrate: a " + mib + " MiB download " +
              (remainingBytes != null && remainingBytes < core.MODEL_PACK.totalBytes
                ? "(the rest of the pack — the rest is already downloaded) " : "(one-time) ") +
              "(ONNX Runtime + models, MIT / Apache-2.0) from pinned, SHA-256-verified URLs, then cached for " +
              "offline use. Your photo is never uploaded. Without the download, position the photo manually " +
              "and retake against the specified plain background."),
          );
          const yes = H.button("Download " + mib + " MiB & continue", () => {
            consentPanel.style.display = "none"; resolve(true);
          });
          const no = H.button("Not now", () => {
            consentPanel.style.display = "none"; resolve(false);
          }, true);
          consentPanel.append(H.row(yes, no));
          consentPanel.style.display = "";
        });
      }
      async function downloadPack() {
        const files = {};
        let done = 0;
        const total = core.MODEL_PACK.totalBytes;
        const cache = await openPackCache();
        for (const f of core.MODEL_PACK.files) {
          // Resume: reuse an already-cached, verified file instead of
          // re-downloading it after an earlier failure.
          const cachedBuf = await cachedPackFile(cache, f);
          if (cachedBuf) {
            files[f.id] = cachedBuf;
            done += f.bytes;
            packStatus.textContent = "Model pack: " + f.name + " already downloaded — " +
              (done / 1048576).toFixed(1) + " / " + (total / 1048576).toFixed(1) + " MiB";
            continue;
          }
          const host = new URL(f.url).host;
          packStatus.textContent = "Downloading model pack: " + f.name + " from " + host + "…";
          let res;
          try {
            res = await fetch(f.url);
          } catch (e) {
            // A TypeError here means the request never completed:
            // offline, DNS, or the app's CSP/firewall blocked the host
            // (issue #19 was exactly this, silently). Name the file
            // and host so the failure is diagnosable from a screenshot.
            throw new Error("Could not download " + f.name + " from " + host +
              " — the connection was blocked or failed (" + (e.message || e) +
              "). Check your internet connection and try again.");
          }
          if (!res.ok) throw new Error("Download failed (HTTP " + res.status + ") for " + f.name + " from " + host + ".");
          const chunks = [];
          const reader = res.body && res.body.getReader ? res.body.getReader() : null;
          try {
            if (reader) {
              for (;;) {
                const { done: finished, value } = await reader.read();
                if (finished) break;
                chunks.push(value);
                done += value.byteLength;
                packStatus.textContent = "Downloading model pack… " +
                  (done / 1048576).toFixed(1) + " / " + (total / 1048576).toFixed(1) + " MiB";
              }
            } else {
              const buf = await res.arrayBuffer();
              chunks.push(new Uint8Array(buf));
              done += buf.byteLength;
            }
          } catch (e) {
            throw new Error("Download of " + f.name + " from " + host +
              " was interrupted (" + (e.message || e) + "). Check your internet connection and try again.");
          }
          const buf = await new Blob(chunks).arrayBuffer();
          if (buf.byteLength !== f.bytes || (await sha256Hex(buf)) !== f.sha256) {
            throw new Error("Downloaded " + f.name + " failed SHA-256 verification — refusing to use it.");
          }
          files[f.id] = buf;
          if (cache) { try { await cache.put(f.url, new Response(buf)); } catch (e) { /* memory-only */ } }
        }
        packStatus.textContent = cache
          ? "Model pack downloaded, verified and cached for offline use."
          : "Model pack downloaded and verified (kept in memory for this session only).";
        packFiles = files;
        return files;
      }
      // Returns pack files, or null when the user declines the download.
      async function ensurePack() {
        const cached = await cachedPackFiles();
        if (cached) return cached;
        const partial = await partialCachedPack();
        const remaining = core.MODEL_PACK.totalBytes - partial.bytes;
        if (!(await askPackConsent(remaining))) return null;
        return downloadPack();
      }
      function passportWorkerMain() {
        let sessions = {};
        self.onmessage = async (e) => {
          const msg = e.data;
          try {
            if (msg.type === "init") {
              self.ort.env.wasm.numThreads = 1;
              self.ort.env.wasm.proxy = false;
              self.ort.env.wasm.wasmPaths = msg.wasmPaths;
              self.postMessage({ type: "ready" });
              return;
            }
            if (!sessions[msg.model]) {
              sessions[msg.model] = await self.ort.InferenceSession.create(
                new Uint8Array(msg.modelBytes), { executionProviders: ["wasm"] });
            }
            const sess = sessions[msg.model];
            const input = new self.ort.Tensor("float32", new Float32Array(msg.data), msg.dims);
            const out = await sess.run({ [sess.inputNames[0]]: input });
            const outputs = {}, transfer = [];
            for (const name of sess.outputNames) {
              outputs[name] = out[name].data.buffer;
              transfer.push(out[name].data.buffer);
            }
            self.postMessage({ type: "result", id: msg.id, outputs }, transfer);
          } catch (err) {
            self.postMessage({ type: "error", id: msg.id, message: String((err && err.message) || err) });
          }
        };
      }
      async function startModelWorker(files) {
        const ortText = new TextDecoder().decode(files["ort-js"]);
        const wasmPaths = {
          wasm: URL.createObjectURL(new Blob([files["ort-wasm"]], { type: "application/wasm" })),
          mjs: URL.createObjectURL(new Blob([files["ort-glue"]], { type: "text/javascript" })),
        };
        const src = ortText + "\n(" + passportWorkerMain.toString() + ")();";
        const worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
        worker.onmessage = (e) => {
          const msg = e.data;
          if (msg.type === "ready") {
            const p = workerPending.get("init");
            if (p) { workerPending.delete("init"); p.resolve(); }
          } else if (msg.type === "result" || msg.type === "error") {
            const p = workerPending.get(msg.id);
            if (!p) return;
            workerPending.delete(msg.id);
            if (msg.type === "error") p.reject(new Error(msg.message));
            else {
              const outputs = {};
              for (const name of Object.keys(msg.outputs)) outputs[name] = new Float32Array(msg.outputs[name]);
              p.resolve(outputs);
            }
          }
        };
        worker.onerror = (e) => {
          for (const p of workerPending.values()) p.reject(new Error("Model worker failed: " + (e.message || "unknown error")));
          workerPending.clear();
          modelWorker = null;
        };
        await new Promise((resolve, reject) => {
          workerPending.set("init", { resolve, reject });
          worker.postMessage({ type: "init", wasmPaths });
        });
        return worker;
      }
      // Run one model ("modnet" | "yunet") on a prepared tensor.
      // Returns { outputName: Float32Array }.
      async function runModel(model, tensorData, dims) {
        const files = await ensurePack();
        if (!files) return null;
        if (!modelWorker) modelWorker = await startModelWorker(files);
        const id = ++workerSeq;
        const dataCopy = tensorData.slice();
        return new Promise((resolve, reject) => {
          workerPending.set(id, { resolve, reject });
          modelWorker.postMessage(
            { type: "run", id, model, modelBytes: files[model].slice(0), data: dataCopy.buffer, dims },
            [dataCopy.buffer]);
        });
      }
      function pixelsOf(cv, w, h) {
        const sample = document.createElement("canvas");
        sample.width = w; sample.height = h;
        const sctx = sample.getContext("2d");
        sctx.drawImage(cv, 0, 0, cv.width, cv.height, 0, 0, w, h);
        return sctx.getImageData(0, 0, w, h);
      }
      function recomposite() {
        if (!alphaMatte || !origPixels) return;
        const composed = core.compositeBackground(origPixels, alphaMatte, preset.backgroundColor);
        fixedCanvas = document.createElement("canvas");
        fixedCanvas.width = composed.width;
        fixedCanvas.height = composed.height;
        fixedCanvas.getContext("2d").putImageData(
          new ImageData(composed.data, composed.width, composed.height), 0, 0);
        bgCacheKey = "";
      }
      async function fixBackground() {
        if (!imgCanvas || modelBusy) {
          if (!imgCanvas) { status.innerHTML = ""; status.append(H.el("p", "error", "Choose a selfie first.")); }
          return;
        }
        modelBusy = true;
        fixBtn.disabled = true;
        try {
          const size = core.modnetInputSize(imgCanvas.width, imgCanvas.height);
          const sample = pixelsOf(imgCanvas, size.width, size.height);
          const tensor = core.rgbaToTensor(
            { data: sample.data, width: size.width, height: size.height }, size.width, size.height, "modnet");
          packStatus.textContent = "Fixing background on this device…";
          const outputs = await runModel("modnet", tensor, [1, 3, size.height, size.width]);
          if (!outputs) { packStatus.textContent = ""; return; } // declined download
          const alpha = outputs[Object.keys(outputs)[0]];
          alphaMatte = core.refineAlpha(
            core.resizeAlpha(alpha, size.width, size.height, imgCanvas.width, imgCanvas.height),
            imgCanvas.width, imgCanvas.height);
          origPixels = pixelsOf(imgCanvas, imgCanvas.width, imgCanvas.height);
          recomposite();
          useFixed = true;
          fixToggle.checked = true;
          fixToggleLabel.style.display = "";
          packStatus.textContent = "Background fixed to " + preset.backgroundColorLabel +
            " for " + preset.label + ". Untick “Use fixed background” to compare with the original.";
          draw();
        } catch (e) {
          packStatus.textContent = "";
          status.innerHTML = "";
          status.append(H.el("p", "error", "Background fixing failed: " + (e.message || e) +
            " The manual flow still works — retake against the specified plain background."));
        } finally {
          modelBusy = false;
          fixBtn.disabled = false;
        }
      }
      const fixBtn = H.button("Fix background", () => fixBackground(), true);
      fixBtn.classList.add("passport-fix-background");


      // ---- Camera selfie (issue #18) ----
      // "Take selfie" opens the device camera with the preset's
      // compliance guides overlaid; capture feeds the exact same
      // crop/export pipeline as an uploaded photo. The stream is
      // stopped on capture, cancel, or leaving the tool — the camera
      // is never left running. Nothing leaves the device. Where the
      // camera API is unavailable or permission is denied (some
      // Android WebViews), the file-upload path remains.
      const cameraStatus = H.el("p", "note passport-camera-status", "");
      const cameraPanel = H.el("div", "passport-camera", "");
      cameraPanel.style.display = "none";
      const cameraFrame = H.el("div", "passport-camera-frame", "");
      const cameraVideo = document.createElement("video");
      cameraVideo.className = "passport-camera-video";
      cameraVideo.autoplay = true;
      cameraVideo.playsInline = true;
      cameraVideo.muted = true;
      const cameraGuides = document.createElement("canvas");
      cameraGuides.className = "passport-camera-guides";
      cameraFrame.append(cameraVideo, cameraGuides);
      let cameraStream = null;

      function drawCameraGuides() {
        const guide = core.guide(preset);
        cameraFrame.style.aspectRatio = preset.outputWidth + " / " + preset.outputHeight;
        cameraGuides.width = 720;
        cameraGuides.height = Math.round(720 * preset.outputHeight / preset.outputWidth);
        const ctx = cameraGuides.getContext("2d");
        ctx.clearRect(0, 0, cameraGuides.width, cameraGuides.height);
        const yFor = (mm) => mm / preset.heightMm * cameraGuides.height;
        ctx.fillStyle = "rgba(217,119,87,0.28)";
        ctx.fillRect(0, yFor(guide.chinMinMm), cameraGuides.width,
          Math.max(2, yFor(guide.chinMaxMm) - yFor(guide.chinMinMm)));
        const line = (y, color, dashed, label) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.setLineDash(dashed ? [10, 8] : []);
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cameraGuides.width, y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = "bold 22px sans-serif";
          ctx.textAlign = "left";
          ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,0.65)";
          ctx.strokeText(label, 10, y - 8);
          ctx.fillStyle = "#fff";
          ctx.fillText(label, 10, y - 8);
        };
        line(yFor(guide.crownMm), "#d97757", false, "crown");
        line(yFor(guide.chinTargetMm), "#d97757", true, "chin");
        line(yFor(guide.eye.official
          ? (guide.eye.minFromTopMm + guide.eye.maxFromTopMm) / 2
          : guide.eye.minFromTopMm), "rgba(70,140,220,0.9)", true, "eyes");
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(cameraGuides.width / 2, 0);
        ctx.lineTo(cameraGuides.width / 2, cameraGuides.height);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      function stopCamera() {
        if (cameraStream) {
          for (const track of cameraStream.getTracks()) track.stop();
          cameraStream = null;
        }
        cameraVideo.srcObject = null;
        cameraPanel.style.display = "none";
        window.removeEventListener("hashchange", stopCamera);
        window.removeEventListener("pagehide", stopCamera);
      }
      function setSelfie(cv, name) {
        imgCanvas = cv;
        fname = name;
        zoom = 1; centerX = 0.5; centerY = 0.42; bgCacheKey = "";
        alphaMatte = null; fixedCanvas = null; origPixels = null; useFixed = false;
        fixToggle.checked = false; fixToggleLabel.style.display = "none";
        packStatus.textContent = "";
        out.innerHTML = "";
        draw();
      }
      async function startCamera() {
        cameraStatus.textContent = "";
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          cameraStatus.textContent = "No camera is available in this app/browser — " +
            "choose a selfie file above instead.";
          return;
        }
        try {
          cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "user", width: { ideal: 1920 }, height: { ideal: 1080 } },
            audio: false,
          });
        } catch (e) {
          cameraStream = null;
          cameraStatus.textContent = (e && (e.name === "NotAllowedError" || e.name === "SecurityError"))
            ? "Camera permission was denied — allow camera access for ToolCrate, or choose a selfie file above instead."
            : "Couldn't open the camera" + (e && e.name === "NotFoundError" ? " (none found)" : "") +
              " — choose a selfie file above instead.";
          return;
        }
        cameraVideo.srcObject = cameraStream;
        cameraPanel.style.display = "";
        drawCameraGuides();
        cameraStatus.textContent = "Line the top of your head up with the crown line and your chin " +
          "inside the shaded band, look straight at the camera, then capture. The preview is " +
          "mirrored like a mirror; the captured photo is not.";
        window.addEventListener("hashchange", stopCamera);
        window.addEventListener("pagehide", stopCamera);
        try { await cameraVideo.play(); } catch (e) { /* autoplay attr covers most webviews */ }
      }
      function captureSelfie() {
        const vw = cameraVideo.videoWidth, vh = cameraVideo.videoHeight;
        if (!cameraStream || !vw || !vh) {
          cameraStatus.textContent = "The camera isn't ready yet — wait a moment and capture again.";
          return;
        }
        // Capture exactly the region the guides frame: the largest
        // preset-shaped centre crop of the camera frame (what the
        // cover-fit preview shows).
        const targetAspect = preset.outputWidth / preset.outputHeight;
        let sw = vw, sh = Math.round(vw / targetAspect);
        if (sh > vh) { sh = vh; sw = Math.round(vh * targetAspect); }
        const sx = Math.round((vw - sw) / 2), sy = Math.round((vh - sh) / 2);
        const cv = document.createElement("canvas");
        cv.width = sw; cv.height = sh;
        cv.getContext("2d").drawImage(cameraVideo, sx, sy, sw, sh, 0, 0, sw, sh);
        stopCamera();
        cameraStatus.textContent = "";
        setSelfie(cv, "selfie");
      }
      const cameraBtn = H.button("📷 Take selfie", () => startCamera(), true);
      cameraBtn.classList.add("passport-camera-btn");
      const captureBtn = H.button("Capture photo", () => captureSelfie());
      captureBtn.classList.add("passport-capture-btn");
      const cameraCancelBtn = H.button("Cancel", () => {
        stopCamera();
        cameraStatus.textContent = "";
      }, true);
      cameraPanel.append(cameraFrame, H.row(captureBtn, cameraCancelBtn));

      // Drag / wheel / pinch on the preview.
      const pointers = new Map();
      let lastPinch = 0;
      canvas.addEventListener("pointerdown", (e) => {
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      });
      canvas.addEventListener("pointermove", (e) => {
        if (!pointers.has(e.pointerId) || !imgCanvas) return;
        const prev = pointers.get(e.pointerId);
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const rect = currentRect();
        if (pointers.size === 1 && rect) {
          const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
          centerX -= dx * rect.width / canvas.clientWidth / imgCanvas.width;
          centerY -= dy * rect.height / canvas.clientHeight / imgCanvas.height;
          draw();
        } else if (pointers.size === 2) {
          const pts = [...pointers.values()];
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (lastPinch > 0) zoom = passportClamp(zoom * dist / lastPinch, 1, 6);
          lastPinch = dist;
          draw();
        }
      });
      const endPointer = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) lastPinch = 0; };
      canvas.addEventListener("pointerup", endPointer);
      canvas.addEventListener("pointercancel", endPointer);
      canvas.addEventListener("wheel", (e) => {
        if (!imgCanvas) return;
        e.preventDefault();
        zoom = passportClamp(zoom * Math.exp(-e.deltaY * 0.001), 1, 6);
        draw();
      }, { passive: false });

      countrySel.addEventListener("change", () => {
        preset = core.preset(countrySel.value);
        bgCacheKey = "";
        if (alphaMatte) recomposite(); // same matte, new country's colour
        if (cameraStream) drawCameraGuides();
        draw();
      });
      zoomSlider.addEventListener("input", () => { zoom = (+zoomSlider.value || 100) / 100; draw(); });
      xSlider.addEventListener("input", () => { centerX = (+xSlider.value || 50) / 100; draw(); });
      ySlider.addEventListener("input", () => { centerY = (+ySlider.value || 42) / 100; draw(); });

      function canvasBlob(cv, type, q) {
        return new Promise((res) => cv.toBlob(res, type, q));
      }
      async function encodeCanvas(cv, format, q, dpi, maxBytes) {
        const type = format === "png" ? "image/png" : "image/jpeg";
        if (format === "png") {
          const blob = await canvasBlob(cv, type);
          if (!blob) throw new Error("Couldn't encode the PNG.");
          const bytes = core.setImageDpi(new Uint8Array(await blob.arrayBuffer()), "png", dpi);
          if (maxBytes && bytes.length > maxBytes) {
            throw new Error("PNG is " + Math.round(bytes.length / 1024) + " KB, over the " +
              Math.round(maxBytes / 1024) + " KB limit for " + preset.label + " — choose JPG.");
          }
          return new Blob([bytes], { type });
        }
        const qualities = [...new Set([q, 88, 84, 80, 75, 70, 65, 60, 55, 50].filter((v) => v <= q))];
        let bytes = null;
        for (const v of qualities) {
          const blob = await canvasBlob(cv, type, v / 100);
          if (!blob) throw new Error("Couldn't encode the JPG.");
          bytes = core.setImageDpi(new Uint8Array(await blob.arrayBuffer()), "jpg", dpi);
          if (!maxBytes || bytes.length <= maxBytes) return new Blob([bytes], { type });
        }
        throw new Error("Could not fit the photo under the " + Math.round(maxBytes / 1024) +
          " KB limit for " + preset.label + " (smallest attempt " + Math.round(bytes.length / 1024) + " KB).");
      }
      function photoCanvas() {
        const rect = currentRect();
        const cv = document.createElement("canvas");
        cv.width = preset.outputWidth; cv.height = preset.outputHeight;
        const ctx = cv.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(activeCanvas(), rect.x, rect.y, rect.width, rect.height, 0, 0, cv.width, cv.height);
        return cv;
      }
      async function makeDownloads() {
        out.innerHTML = "";
        if (!imgCanvas) { out.append(H.el("div", "error", "Choose a selfie first.")); return; }
        const format = formatSel.value;
        const q = passportClamp(+quality.value || 92, 1, 100);
        const stem = fname + "-passport-" + preset.id;
        try {
          const photoBlob = await encodeCanvas(photoCanvas(), format, q, preset.dpi, preset.maxBytes);
          out.append(H.download(photoBlob, stem + "." + format));
          if (preset.minBytes && photoBlob.size < preset.minBytes) {
            out.append(H.el("p", "error", "⚠ File is " + Math.round(photoBlob.size / 1024) + " KB, under the " +
              Math.round(preset.minBytes / 1024) + " KB minimum for " + preset.label + "."));
          }
          if (sheetSel.value !== "none") {
            const pc = photoCanvas();
            const pixels = pc.getContext("2d").getImageData(0, 0, pc.width, pc.height);
            const composed = core.composeSheet(
              { data: pixels.data, width: pc.width, height: pc.height }, preset, sheetSel.value);
            const sheetCanvas = document.createElement("canvas");
            sheetCanvas.width = composed.image.width;
            sheetCanvas.height = composed.image.height;
            sheetCanvas.getContext("2d").putImageData(
              new ImageData(composed.image.data, composed.image.width, composed.image.height), 0, 0);
            const sheetBlob = await encodeCanvas(sheetCanvas, format, q, 300, null);
            out.append(H.el("div"), H.download(sheetBlob, stem + "-sheet-" + sheetSel.value + "." + format));
            out.append(H.el("p", "note", "Sheet: " + composed.layout.copies + " copies at exact " +
              preset.widthMm + "×" + preset.heightMm + " mm. Print at 100% / actual size — not “fit to page” — then cut on the light guides."));
          }
        } catch (e) {
          out.append(H.el("div", "error", e.message || "Couldn't make the photo."));
        }
      }
      const makeBtn = H.button("Make passport photo", () => makeDownloads());

      c.append(
        H.row(H.el("label", null, "Country / document:"), countrySel),
        specNote,
        H.dropzone({ accept: "image/*", label: "Drop a selfie here or click to choose", onFiles: async (f) => {
          try {
            setSelfie(await decodeSelfie(f), f.name.replace(/\.[^.]+$/, ""));
          } catch (e) {
            status.innerHTML = "";
            status.append(H.el("p", "error", "Couldn't read this image. JPG or PNG works best; for HEIC, convert it first with HEIC to JPG."));
          }
        } }),
        H.row(cameraBtn),
        cameraStatus,
        cameraPanel,
        canvas,
        legend,
        H.row(H.el("label", null, "Zoom:"), zoomSlider, H.el("label", null, "Left–right:"), xSlider, H.el("label", null, "Up–down:"), ySlider),
        H.row(autoBtn, fixBtn, fixToggleLabel, resetBtn),
        consentPanel,
        packStatus,
        status,
        H.row(H.el("label", null, "Format:"), formatSel, H.el("label", null, "JPG quality (%):"), quality, sheetSel),
        printNote,
        H.row(makeBtn),
        H.el("p", "note", "Honest limits: “Fix background” replaces the background with your preset's required colour using an on-device model (one-time opt-in download, then offline) — but some authorities reject altered photos, and it cannot fix shadows on the face, lighting, glasses glare or expression, or verify gaze and recency. Hair edges and thin glasses frames are the model's call; compare with the original before submitting. Some countries require a professional photographer/booth or a specific print process (see the note for your preset)."),
        out
      );
      draw();
    },
  });

})();
