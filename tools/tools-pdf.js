// Copyright (c) 2026 XonaDallas Inc. (Appcules). Licensed under the Business Source License 1.1; see LICENSE.
// PDF tools — powered by pdf-lib, fully client-side.
(function () {
  const { PDFDocument, degrees, PDFName, PDFArray, PDFDict, PDFRawStream, PDFRef, decodePDFRawStream } = window.PDFLib;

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
      mcp: true,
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
      mcp: true,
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
      mcp: true,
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
      mcp: true,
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

  /* ---------------- Compress PDF (design: docs/design-compress-pdf.md) ----------------
     One DOM-free core (ToolCores["compress-pdf"]) with injected image codecs:
     the browser passes Canvas/createImageBitmap codecs, the CLI passes the
     Node raster backend. Strategy is pdf-lib save-in-place — spike S2b showed
     copyPages rebuilds lose AcroForm fields, so pages are never rebuilt and
     text, vectors, links and form fields survive by construction. */

  const COMPRESS_PRESETS = {
    balanced: { dpi: 200, quality: 82, pixelCeiling: 2400, stripMetadata: false },
    smaller: { dpi: 150, quality: 72, pixelCeiling: 1800, stripMetadata: true },
    smallest: { dpi: 100, quality: 60, pixelCeiling: 1200, stripMetadata: true },
  };
  // Soft "very large file" warning threshold (design S4): files above this
  // still process, the GUI just warns they may take a while.
  const COMPRESS_LARGE_FILE_BYTES = 50 * 1024 * 1024;

  function fmtBytes(n) {
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " MB";
    if (n >= 1024) return Math.round(n / 1024) + " KB";
    return n + " B";
  }
  function uniqueOutName(name, used) {
    if (!used.has(name)) { used.add(name); return name; }
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    for (let i = 1; ; i++) {
      const cand = stem + "-" + i + ext;
      if (!used.has(cand)) { used.add(cand); return cand; }
    }
  }
  function bytesToLatin1(bytes) {
    if (typeof TextDecoder !== "undefined") return new TextDecoder("iso-8859-1").decode(bytes);
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return s;
  }
  function indexOfBytes(hay, needleStr, from) {
    const n = [];
    for (let i = 0; i < needleStr.length; i++) n.push(needleStr.charCodeAt(i));
    outer: for (let i = from; i + n.length <= hay.length; i++) {
      for (let j = 0; j < n.length; j++) if (hay[i + j] !== n[j]) continue outer;
      return i;
    }
    return -1;
  }

  // Low-level dict readers (values may be indirect refs).
  function makeDictReaders(ctx) {
    const nameOf = (v) => (v == null ? null : String(v).replace(/^\//, ""));
    const dGet = (dict, key) => { const v = dict.get(PDFName.of(key)); return v === undefined ? undefined : ctx.lookup(v); };
    const dNum = (dict, key) => { const v = dGet(dict, key); return v && typeof v.asNumber === "function" ? v.asNumber() : undefined; };
    const dName = (dict, key) => nameOf(dGet(dict, key));
    const dRef = (dict, key) => { const v = dict.get(PDFName.of(key)); return v instanceof PDFRef ? v : null; };
    return { nameOf, dGet, dNum, dName, dRef };
  }
  function streamBytesOf(obj) {
    if (obj instanceof PDFRawStream) { try { return decodePDFRawStream(obj).decode(); } catch (e) { return null; } }
    return null;
  }
  // The encoded payload of an image stream. pdf-lib cannot decode DCT
  // (JPEG) streams — decodePDFRawStream throws on them — but for a JPEG
  // the raw stream contents ARE the encoded image. Flate streams decode
  // to raw samples. Anything else (JPX, CCITT, JBIG2, multi-filter
  // chains) is unsupported and reported as left as-is.
  function streamPayload(obj, R) {
    if (!(obj instanceof PDFRawStream)) return null;
    const filters = filterNames(obj.dict, R);
    if (filters.length === 1 && filters[0] === "DCTDecode") return { kind: "jpeg", bytes: obj.contents };
    if (filters.length === 0) return { kind: "raw", bytes: obj.contents };
    if (filters.length === 1 && filters[0] === "FlateDecode") {
      const dec = streamBytesOf(obj);
      return dec ? { kind: "raw", bytes: dec } : null;
    }
    return null;
  }
  function filterNames(dict, R) {
    const f = R.dGet(dict, "Filter");
    if (!f) return [];
    if (f instanceof PDFArray) {
      const out = [];
      for (let i = 0; i < f.size(); i++) out.push(R.nameOf(f.get(i)));
      return out;
    }
    return [R.nameOf(f)];
  }
  function colorSpaceInfo(dict, R, ctx) {
    const cs = R.dGet(dict, "ColorSpace");
    if (cs instanceof PDFArray) {
      const base = R.nameOf(cs.get(0));
      if (base === "ICCBased") {
        const stream = ctx.lookup(cs.get(1));
        const n = stream && stream.dict ? R.dNum(stream.dict, "N") : undefined;
        return { name: base, components: n || 0 };
      }
      return { name: base, components: 0 }; // Indexed / Separation / Pattern… → unsupported
    }
    const name = R.nameOf(cs);
    if (name === "DeviceRGB") return { name, components: 3 };
    if (name === "DeviceGray") return { name, components: 1 };
    if (name === "DeviceCMYK") return { name, components: 4 };
    return { name, components: 0 };
  }

  // Parse content streams: track the current transformation matrix and record
  // each image XObject's drawn size (points). The largest placement wins.
  function parseImagePlacements(doc, R) {
    const placements = new Map(); // refKey -> {wPt, hPt}
    const key = (ref) => ref.objectNumber + ":" + ref.generationNumber;
    for (const page of doc.getPages()) {
      let resources = null;
      let node = page.node;
      while (node && !resources) {
        const r = node.get(PDFName.of("Resources"));
        const looked = r ? doc.context.lookup(r) : null;
        if (looked instanceof PDFDict) resources = looked;
        else { const p = node.get(PDFName.of("Parent")); node = p ? doc.context.lookup(p) : null; }
      }
      if (!resources) continue;
      const xobjects = resources.get(PDFName.of("XObject"));
      const xoDict = xobjects ? doc.context.lookup(xobjects) : null;
      if (!(xoDict instanceof PDFDict)) continue;
      let content = "";
      const contents = page.node.Contents();
      const streams = contents instanceof PDFArray ? contents.asArray().map((r) => doc.context.lookup(r)) : [contents];
      for (const st of streams) { const b = streamBytesOf(st); if (b) content += bytesToLatin1(b) + "\n"; }
      const tokens = content.match(/-?\d*\.?\d+|\/[A-Za-z0-9_.+-]+|[A-Za-z'"*]+/g) || [];
      let ctm = [1, 0, 0, 1, 0, 0];
      const stack = [];
      const nums = [];
      let lastName = null;
      const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
      for (const tok of tokens) {
        if (/^-?\d/.test(tok)) { nums.push(parseFloat(tok)); continue; }
        if (tok === "q") stack.push(ctm.slice());
        else if (tok === "Q") { if (stack.length) ctm = stack.pop(); }
        else if (tok === "cm" && nums.length >= 6) { ctm = mul(nums.slice(-6), ctm); nums.length = 0; continue; }
        if (tok.charAt(0) === "/") lastName = tok.slice(1);
        if (tok === "Do" && lastName) {
          const ref = xoDict.get(PDFName.of(lastName));
          if (ref instanceof PDFRef) {
            const wPt = Math.hypot(ctm[0], ctm[1]);
            const hPt = Math.hypot(ctm[2], ctm[3]);
            const k = key(ref);
            const prev = placements.get(k);
            if (!prev || wPt * hPt > prev.wPt * prev.hPt) placements.set(k, { wPt, hPt });
          }
          lastName = null;
        }
        if (!/^-?\d/.test(tok) && tok.charAt(0) !== "/") nums.length = 0;
      }
    }
    return placements;
  }

  function stripPdfMetadata(doc, R) {
    const ctx = doc.context;
    try { if (doc.catalog.get(PDFName.of("Metadata"))) doc.catalog.delete(PDFName.of("Metadata")); } catch (e) {}
    const infoRef = ctx.trailerInfo && ctx.trailerInfo.Info;
    if (infoRef) {
      const info = ctx.lookup(infoRef);
      if (info instanceof PDFDict) for (const k of ["Title", "Author", "Subject", "Keywords", "Creator", "Producer"]) info.delete(PDFName.of(k));
    }
    for (const page of doc.getPages()) { try { page.node.delete(PDFName.of("Thumb")); } catch (e) {} }
  }

  function releaseImg(img) { try { if (img && typeof img.close === "function") img.close(); } catch (e) {} }

  // Core: (bytes, presetOpts, io) -> { bytes, stats }
  // io = { decodeImage, imageFromPixels, imageSize, imagePixels, encodeJpeg }
  ToolCores["compress-pdf"] = async function compressPdfCore(inputBytes, opts, io) {
    const bytes = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes);
    const stats = { before: bytes.length, after: bytes.length, attemptedAfter: bytes.length, imagesRecompressed: 0, imagesSkipped: 0, keptOriginal: false };
    // Encrypted files carry /Encrypt in the trailer (plaintext even when encrypted).
    if (indexOfBytes(bytes, "/Encrypt", Math.max(0, bytes.length - 8192)) >= 0) {
      throw new Error("This PDF is password-protected and can't be opened.");
    }
    let doc;
    try { doc = await PDFDocument.load(bytes); }
    catch (e) {
      if (indexOfBytes(bytes, "/Encrypt", 0) >= 0) throw new Error("This PDF is password-protected and can't be opened.");
      throw new Error("Couldn't read this file.");
    }
    const ctx = doc.context;
    const R = makeDictReaders(ctx);
    const pageCount = doc.getPageCount();
    const placements = parseImagePlacements(doc, R);
    const key = (ref) => ref.objectNumber + ":" + ref.generationNumber;

    async function replaceSMask(dict, tw, th) {
      const smRef = R.dRef(dict, "SMask");
      if (!smRef) return;
      const smObj = ctx.lookup(smRef);
      if (!(smObj instanceof PDFRawStream)) throw new Error("unsupported smask");
      const smDict = smObj.dict;
      const sw = R.dNum(smDict, "Width"), sh = R.dNum(smDict, "Height");
      const payload = streamPayload(smObj, R);
      if (!payload) throw new Error("unsupported smask");
      let gray; // Uint8Array sw*sh, one byte per pixel
      if (payload.kind === "jpeg") {
        const img = await io.decodeImage(payload.bytes);
        try { const px = await io.imagePixels(img, sw, sh); gray = new Uint8Array(sw * sh); for (let i = 0; i < sw * sh; i++) gray[i] = px.data[i * 4]; }
        finally { releaseImg(img); }
      } else {
        if (payload.bytes.length !== sw * sh) throw new Error("unsupported smask");
        gray = payload.bytes;
      }
      let outGray = gray, ow = sw, oh = sh;
      if (tw !== sw || th !== sh) {
        // Nearest-neighbour resample of the gray plane to the base image's new size.
        outGray = new Uint8Array(tw * th);
        for (let y = 0; y < th; y++) {
          const sy = Math.min(sh - 1, Math.floor((y * sh) / th));
          for (let x = 0; x < tw; x++) outGray[y * tw + x] = gray[sy * sw + Math.min(sw - 1, Math.floor((x * sw) / tw))];
        }
        ow = tw; oh = th;
      }
      const stream = ctx.flateStream(outGray, { Type: "XObject", Subtype: "Image", Width: ow, Height: oh, ColorSpace: "DeviceGray", BitsPerComponent: 8 });
      ctx.assign(smRef, stream);
    }

    async function processImage(ref, dict, streamObj) {
      if (R.dName(dict, "Subtype") !== "Image") return "keep";
      if (String(R.dGet(dict, "ImageMask")) === "true") return "keep"; // 1-bit masks are not photo candidates
      const w = R.dNum(dict, "Width"), h = R.dNum(dict, "Height");
      if (!w || !h) return "keep";
      const place = placements.get(key(ref));
      let targetW, targetH;
      if (place) {
        const effDpi = Math.max((w / place.wPt) * 72, (h / place.hPt) * 72);
        if (effDpi <= opts.dpi) { targetW = w; targetH = h; }
        else { targetW = Math.max(1, Math.round((place.wPt / 72) * opts.dpi)); targetH = Math.max(1, Math.round(targetW * (h / w))); }
      } else {
        const scale = Math.min(1, opts.pixelCeiling / Math.max(w, h));
        targetW = Math.max(1, Math.round(w * scale)); targetH = Math.max(1, Math.round(h * scale));
      }
      const payload = streamPayload(streamObj, R);
      if (!payload) return "skip";
      const decodedBytes = payload.bytes;
      const isJpeg = payload.kind === "jpeg";

      if (isJpeg) {
        if (targetW >= w && targetH >= h) return "keep"; // already compressed at/below ceiling
        let decoded;
        try {
          decoded = await io.decodeImage(decodedBytes);
          const enc = await io.encodeJpeg(decoded, targetW, targetH, opts.quality);
          if (enc.length >= decodedBytes.length) return "keep"; // per-image guard
          await replaceSMask(dict, targetW, targetH);
          const stream = ctx.stream(enc, { Type: "XObject", Subtype: "Image", Width: targetW, Height: targetH, ColorSpace: "DeviceRGB", BitsPerComponent: 8, Filter: "DCTDecode" });
          const smRef = R.dRef(dict, "SMask");
          if (smRef) stream.dict.set(PDFName.of("SMask"), smRef);
          ctx.assign(ref, stream);
          return "done";
        } catch (e) { return "skip"; }
        finally { releaseImg(decoded); }
      }

      // Raw-sample images (pdf-lib's own embeds, most generators' PNG path).
      // streamPayload already restricted these to unfiltered/Flate streams.
      const cs = colorSpaceInfo(dict, R, ctx);
      const bpc = R.dNum(dict, "BitsPerComponent") || 8;
      const rawOk = bpc === 8 && (cs.components === 3 || cs.components === 1);
      if (!rawOk) return "skip"; // palettes / 16-bit / CMYK samples…
      if (decodedBytes.length !== w * h * cs.components) return "skip";
      try {
        const rgba = new Uint8Array(w * h * 4);
        if (cs.components === 3) { for (let i = 0; i < w * h; i++) { rgba[i * 4] = decodedBytes[i * 3]; rgba[i * 4 + 1] = decodedBytes[i * 3 + 1]; rgba[i * 4 + 2] = decodedBytes[i * 3 + 2]; rgba[i * 4 + 3] = 255; } }
        else { for (let i = 0; i < w * h; i++) { const g = decodedBytes[i]; rgba[i * 4] = g; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = g; rgba[i * 4 + 3] = 255; } }
        const img = await io.imageFromPixels(rgba, w, h);
        const enc = await io.encodeJpeg(img, targetW, targetH, opts.quality);
        if (enc.length >= decodedBytes.length) return "keep"; // per-image guard
        await replaceSMask(dict, targetW, targetH);
        const stream = ctx.stream(enc, { Type: "XObject", Subtype: "Image", Width: targetW, Height: targetH, ColorSpace: "DeviceRGB", BitsPerComponent: 8, Filter: "DCTDecode" });
        const smRef = R.dRef(dict, "SMask");
        if (smRef) stream.dict.set(PDFName.of("SMask"), smRef);
        ctx.assign(ref, stream);
        return "done";
      } catch (e) { return "skip"; }
    }

    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFRawStream)) continue;
      const r = await processImage(ref, obj.dict, obj);
      if (r === "done") stats.imagesRecompressed++;
      else if (r === "skip") stats.imagesSkipped++;
    }
    if (opts.stripMetadata) stripPdfMetadata(doc, R);
    const outBytes = await doc.save({ useObjectStreams: true });
    stats.attemptedAfter = outBytes.length;
    // Self-check before anything is offered for download (design §10).
    const check = await PDFDocument.load(outBytes);
    if (check.getPageCount() !== pageCount) throw new Error("Something went wrong while compressing this file.");
    if (outBytes.length >= bytes.length) { stats.keptOriginal = true; stats.after = bytes.length; return { bytes, stats }; }
    stats.after = outBytes.length;
    return { bytes: outBytes, stats };
  };
  ToolCores["compress-pdf"].PRESETS = COMPRESS_PRESETS;
  ToolCores["compress-pdf"].LARGE_FILE_BYTES = COMPRESS_LARGE_FILE_BYTES;

  // Browser codec io (Canvas / createImageBitmap), mirroring the image tools'
  // decode discipline.
  function makeBrowserPdfImageIO() {
    function toCanvas(img, w, h) {
      const cv = document.createElement("canvas");
      cv.width = w; cv.height = h;
      cv.getContext("2d").drawImage(img, 0, 0, w, h);
      return cv;
    }
    return {
      async decodeImage(bytes) {
        const blob = new Blob([bytes]);
        if (window.createImageBitmap) {
          try { return await createImageBitmap(blob, { imageOrientation: "none" }); } catch (e) { /* fall through */ }
          try { return await createImageBitmap(blob); } catch (e) { /* fall through */ }
        }
        const url = URL.createObjectURL(blob);
        try {
          const img = new Image();
          await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
          return img;
        } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
      },
      async imageFromPixels(rgba, w, h) {
        const cv = document.createElement("canvas");
        cv.width = w; cv.height = h;
        cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
        return cv;
      },
      imageSize(img) { return { width: img.width || img.naturalWidth, height: img.height || img.naturalHeight }; },
      async imagePixels(img, w, h) {
        const cv = toCanvas(img, w, h);
        const data = cv.getContext("2d").getImageData(0, 0, w, h).data;
        return { data: new Uint8Array(data.buffer.slice(0)), width: w, height: h };
      },
      async encodeJpeg(img, w, h, q) {
        const cv = toCanvas(img, w, h);
        const blob = await new Promise((res) => cv.toBlob(res, "image/jpeg", q / 100));
        if (!blob) throw new Error("Couldn't encode the JPG.");
        return new Uint8Array(await blob.arrayBuffer());
      },
    };
  }

  // Node codec io over the CLI raster backend (pure-JS pngjs/jpeg-js codecs).
  function pdfNodeImageIO(RB) {
    const sized = (img, w, h) => (img.width === w && img.height === h ? img : RB.resize(img, w, h));
    return {
      decodeImage: (bytes) => RB.decodeImage(bytes),
      imageFromPixels: async (rgba, w, h) => ({ data: Buffer.from(rgba), width: w, height: h, channels: 4 }),
      imageSize: (img) => ({ width: img.width, height: img.height }),
      async imagePixels(img, w, h) {
        const r = sized(img, w, h);
        if (r.channels === 4) return { data: r.data, width: w, height: h };
        const out = new Uint8Array(w * h * 4);
        if (r.channels === 3) { for (let i = 0; i < w * h; i++) { out[i * 4] = r.data[i * 3]; out[i * 4 + 1] = r.data[i * 3 + 1]; out[i * 4 + 2] = r.data[i * 3 + 2]; out[i * 4 + 3] = 255; } }
        else { for (let i = 0; i < w * h; i++) { const g = r.data[i]; out[i * 4] = g; out[i * 4 + 1] = g; out[i * 4 + 2] = g; out[i * 4 + 3] = 255; } }
        return { data: out, width: w, height: h };
      },
      encodeJpeg: async (img, w, h, q) => RB.encodeImage(sized(img, w, h), "jpeg", q),
    };
  }

  function friendlyCompressErr(e) {
    if (e && /password-protected/.test(e.message)) return e.message;
    return "Couldn't read this file.";
  }

  ToolRegistry.register({
    id: "compress-pdf", name: "Compress PDF", icon: "🗜️", category: "PDF",
    description: "Make a PDF smaller on your device — text stays text, nothing is uploaded.",
    keywords: "pdf compress shrink smaller size reduce email scan",
    cli: {
      mcp: true,
      inputs: "batch", outputKind: "files", acceptExts: [".pdf"],
      zipName: "compress-pdf.zip",
      options: [
        { name: "mode", kind: "shared", values: ["balanced", "smaller", "smallest"], default: "balanced", help: "Compression preset — the app's preset selector (balanced 200 DPI/q82, smaller 150/q72, smallest 100/q60)." },
        { name: "quality", kind: "shared", help: "Override the preset's JPEG quality for re-encoded images (1-100)." },
        { name: "dpi", kind: "shared", help: "Override the preset's image DPI ceiling (positive number)." },
        { name: "zip", kind: "shared" },
      ],
      examples: ["toolcrate compress-pdf scan.pdf", "toolcrate compress-pdf *.pdf --mode smaller", "toolcrate compress-pdf docs/ --zip"],
      smoke: { argv: ["{DATA}/scan.pdf"] },
      async run(ctx) {
        const base = COMPRESS_PRESETS[ctx.opts.mode || "balanced"];
        const opts = {
          dpi: ctx.opts.dpi != null ? ctx.opts.dpi : base.dpi,
          quality: ctx.opts.quality != null ? ctx.opts.quality : base.quality,
          pixelCeiling: base.pixelCeiling,
          stripMetadata: base.stripMetadata,
        };
        const res = await ToolCores["compress-pdf"](ctx.entry.bytes, opts, pdfNodeImageIO(ctx.backends.raster));
        const kept = res.stats.keptOriginal;
        const baseName = ctx.entry.name.split(/[\\/]/).pop();
        return {
          artifacts: [{ name: kept ? baseName : baseName.replace(/\.pdf$/i, "") + "-compressed.pdf", bytes: kept ? ctx.entry.bytes : res.bytes }],
          data: { preset: ctx.opts.mode || "balanced", before: res.stats.before, after: res.stats.after, keptOriginal: kept, imagesRecompressed: res.stats.imagesRecompressed, imagesSkipped: res.stats.imagesSkipped },
        };
      },
    },
    render(c, H) {
      let files = [];
      let cancelled = false;
      const listWrap = H.el("div", "compress-list");
      const progress = H.el("div", "compress-progress");
      const zipWrap = H.el("div", "compress-zip");
      const bigNote = H.el("p", "note");
      const presetRow = H.el("div", "row compress-presets");
      for (const [val, label] of [["balanced", "Balanced"], ["smaller", "Smaller"], ["smallest", "Smallest"]]) {
        const radio = document.createElement("input");
        radio.type = "radio"; radio.name = "compress-preset"; radio.value = val; radio.className = "compress-preset";
        if (val === "balanced") radio.checked = true;
        const lab = H.el("label", null, " " + label);
        lab.prepend(radio);
        presetRow.append(lab);
      }
      const cancelBtn = H.button("Cancel", () => { cancelled = true; });
      cancelBtn.style.display = "none";
      const runBtn = H.button("Compress", async () => {
        cancelled = false;
        listWrap.innerHTML = ""; zipWrap.innerHTML = ""; progress.textContent = "";
        if (!files.length) { progress.innerHTML = '<span class="error">Choose at least one PDF file.</span>'; return; }
        runBtn.disabled = true; cancelBtn.style.display = "";
        const checked = presetRow.querySelector("input[name='compress-preset']:checked");
        const preset = COMPRESS_PRESETS[checked ? checked.value : "balanced"];
        const io = makeBrowserPdfImageIO();
        const usedNames = new Set();
        const successes = [];
        let done = 0, failed = 0;
        for (const file of files) {
          if (cancelled) break;
          const row = H.el("div", "compress-row", "⏳ " + file.name + " …");
          listWrap.append(row);
          try {
            const inBytes = new Uint8Array(await file.arrayBuffer());
            const res = await ToolCores["compress-pdf"](inBytes, preset, io);
            let outName, outBytes;
            if (res.stats.keptOriginal) { outBytes = inBytes; outName = uniqueOutName(file.name, usedNames); }
            else { outBytes = res.bytes; outName = uniqueOutName(file.name.replace(/\.pdf$/i, "") + "-compressed.pdf", usedNames); }
            const blob = new Blob([outBytes], { type: "application/pdf" });
            successes.push({ name: outName, blob });
            done++;
            let text;
            if (res.stats.keptOriginal) text = "○ " + file.name + "  " + fmtBytes(res.stats.before) + " → " + fmtBytes(res.stats.attemptedAfter) + " — no smaller; original kept";
            else text = "✓ " + file.name + "  " + fmtBytes(res.stats.before) + " → " + fmtBytes(res.stats.after) + " (−" + Math.round((1 - res.stats.after / res.stats.before) * 100) + "%)";
            if (res.stats.imagesSkipped > 0) text += " (" + res.stats.imagesSkipped + " image" + (res.stats.imagesSkipped === 1 ? "" : "s") + " left as-is)";
            row.textContent = text + "  ";
            row.append(H.download(blob, outName));
          } catch (e) {
            failed++;
            row.textContent = "";
            row.append(H.el("span", "error", "✗ " + file.name + " — " + friendlyCompressErr(e)));
          }
          progress.textContent = "Compressing " + (done + failed) + " of " + files.length + "…";
        }
        cancelBtn.style.display = "none"; runBtn.disabled = false;
        if (successes.length >= 2 && window.JSZip) {
          try {
            const zip = new window.JSZip();
            for (const s of successes) zip.file(s.name, s.blob);
            const blob = await zip.generateAsync({ type: "blob" });
            zipWrap.append(H.download(blob, "compress-pdf.zip"));
          } catch (e) { progress.innerHTML = '<span class="error">' + e.message + "</span>"; }
        }
        progress.textContent = (cancelled ? "Cancelled. " : "Done: ") + done + " compressed" + (failed ? ", " + failed + " failed" : "") + ".";
      });
      c.append(
        H.el("p", "note", "Works best on scans and photo-heavy PDFs. A text-only PDF may not get smaller — if it doesn't, you'll get your original file back."),
        H.dropzone({
          accept: ".pdf,application/pdf", multiple: true,
          label: "Drop PDF files here or click to choose (multiple)",
          onFiles: (f) => {
            files = f;
            const big = files.filter((x) => x.size > COMPRESS_LARGE_FILE_BYTES).length;
            bigNote.textContent = big ? "Note: " + big + " file(s) are very large (over " + fmtBytes(COMPRESS_LARGE_FILE_BYTES) + ") — compressing them may take a while on this device." : "";
          },
        }),
        presetRow,
        H.row(runBtn, cancelBtn),
        bigNote, progress, listWrap, zipWrap
      );
    },
  });

  // ----- Markdown → PDF (Issue #12, docs/design-markdown-pdf.md §2) -----
  // marked (vendored, MIT) supplies the lexer; the layout engine below is
  // ours, on pdf-lib's standard fonts — the same core produces identical
  // output in the GUI, the CLI and over MCP. Standard fonts are WinAnsi:
  // characters they cannot represent are dropped and COUNTED in the
  // result, never silently (design §2, honest limits).
  const MD_ENCODABLE_EXTRA = new Set([0x2018, 0x2019, 0x201C, 0x201D, 0x2013, 0x2014, 0x2026, 0x2022, 0x20AC, 0x2122, 0x2039, 0x203A, 0x00A0]);
  function mdSanitize(text, state) {
    let out = "";
    for (const ch of String(text)) {
      const cp = ch.codePointAt(0);
      if (cp <= 0xFF || MD_ENCODABLE_EXTRA.has(cp)) out += ch;
      else if (cp === 0x2192) out += "->";
      else if (cp === 0x2190) out += "<-";
      else { state.dropped++; }
    }
    return out;
  }

  ToolCores["markdown-to-pdf"] = async function (markdown, opts, io) {
    opts = opts || {};
    io = io || {};
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const marked = window.marked;
    if (!marked || !marked.lexer) throw new Error("The Markdown engine failed to load.");
    const state = { dropped: 0 };
    const doc = await PDFDocument.create();
    const F = {
      reg: await doc.embedFont(StandardFonts.Helvetica),
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
      ital: await doc.embedFont(StandardFonts.HelveticaOblique),
      boldItal: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
      code: await doc.embedFont(StandardFonts.Courier),
      codeBold: await doc.embedFont(StandardFonts.CourierBold),
    };
    const pageSize = (opts.pageSize || "letter") === "a4" ? [595.28, 841.89] : [612, 792];
    const margin = { narrow: 36, normal: 54, wide: 72 }[opts.margin || "normal"] || 54;
    const [pageW, pageH] = pageSize;
    const contentW = pageW - margin * 2;
    const contentH = pageH - margin * 2;
    const INK = rgb(0.13, 0.13, 0.13), GRAY = rgb(0.45, 0.45, 0.45), LINK = rgb(0.05, 0.3, 0.8), CODEBG = rgb(0.95, 0.95, 0.96), RULE = rgb(0.8, 0.8, 0.8);

    let page = null, y = 0; // y = distance from the TOP edge to the next line's top
    const pageLinks = new Map(); // page -> [{rect, href}]
    function newPage() {
      page = doc.addPage(pageSize);
      pageLinks.set(page, []);
      y = margin;
    }
    newPage();
    const baseline = (topY, size) => pageH - topY - size;
    function ensureSpace(h) { if (y + h > pageH - margin) newPage(); }

    function fontFor(run) {
      if (run.code) return run.bold ? F.codeBold : F.code;
      if (run.bold && run.italic) return F.boldItal;
      if (run.bold) return F.bold;
      if (run.italic) return F.ital;
      return F.reg;
    }
    // Flatten marked inline tokens into styled runs.
    function flattenInline(tokens, style, runs) {
      runs = runs || [];
      for (const tok of tokens || []) {
        switch (tok.type) {
          case "text": case "escape":
            if (tok.tokens) flattenInline(tok.tokens, style, runs);
            else runs.push({ ...style, text: mdSanitize(tok.text || "", state) });
            break;
          case "strong": flattenInline(tok.tokens, { ...style, bold: true }, runs); break;
          case "em": flattenInline(tok.tokens, { ...style, italic: true }, runs); break;
          case "del": flattenInline(tok.tokens, style, runs); break;
          case "codespan": runs.push({ ...style, code: true, text: mdSanitize(tok.text || "", state) }); break;
          case "link": flattenInline(tok.tokens, { ...style, link: tok.href }, runs); break;
          case "image": runs.push({ ...style, italic: true, text: mdSanitize("[image: " + (tok.text || tok.href || "") + "]", state) }); break;
          case "br": runs.push({ br: true }); break;
          default: if (tok.text) runs.push({ ...style, text: mdSanitize(tok.text, state) });
        }
      }
      return runs;
    }
    // Split runs into words, then greedily wrap into lines of {words:[{text,font,size,color,link}], width}.
    function wrapRuns(runs, size, maxW) {
      const words = [];
      for (const run of runs) {
        if (run.br) { words.push({ br: true }); continue; }
        const font = fontFor(run);
        const parts = String(run.text).split(/(\s+)/);
        for (const part of parts) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { if (words.length && !words[words.length - 1].br) words[words.length - 1].spaceAfter = true; continue; }
          words.push({ text: part, font, size, link: run.link || null, color: run.link ? LINK : INK, spaceAfter: false });
        }
      }
      const spaceW = F.reg.widthOfTextAtSize(" ", size);
      const lines = [];
      let line = [], lineW = 0;
      const flush = () => { lines.push(line); line = []; lineW = 0; };
      for (const w of words) {
        if (w.br) { flush(); continue; }
        const ww = w.font.widthOfTextAtSize(w.text, size);
        const add = (line.length ? spaceW : 0) + ww;
        if (line.length && lineW + add > maxW) flush();
        if (line.length) lineW += spaceW;
        line.push({ ...w, width: ww });
        lineW += ww;
      }
      if (line.length || !lines.length) flush();
      return lines;
    }
    function drawLines(lines, x, size, leading, extra) {
      extra = extra || {};
      for (const line of lines) {
        ensureSpace(leading);
        if (extra.bar) page.drawRectangle({ x: extra.barX, y: baseline(y, size) - 3, width: 2, height: leading, color: rgb(0.75, 0.78, 0.85) });
        let cx = x;
        line.forEach((w, i) => {
          if (i > 0) cx += F.reg.widthOfTextAtSize(" ", size);
          page.drawText(w.text, { x: cx, y: baseline(y, size), size, font: w.font, color: w.color });
          if (w.link) {
            page.drawLine({ start: { x: cx, y: baseline(y, size) - 1.5 }, end: { x: cx + w.width, y: baseline(y, size) - 1.5 }, thickness: 0.6, color: LINK });
            pageLinks.get(page).push({ rect: [cx, baseline(y, size) - 2.5, cx + w.width, baseline(y, size) + size], href: w.link });
          }
          cx += w.width;
        });
        y += leading;
      }
    }
    function renderParagraph(tokens, o) {
      o = o || {};
      const size = o.size || 11, leading = size * 1.45;
      const indent = o.indent || 0;
      const style = o.italic ? { italic: true } : {};
      const lines = wrapRuns(flattenInline(tokens, style), size, contentW - indent);
      drawLines(lines, margin + indent, size, leading, o.quote ? { bar: true, barX: margin + indent - 9 } : null);
      y += o.spaceAfter !== undefined ? o.spaceAfter : 7;
    }
    function renderCodeBlock(text) {
      const size = 9, leading = 12.5;
      const charW = F.code.widthOfTextAtSize("M", size);
      const maxChars = Math.max(10, Math.floor((contentW - 14) / charW));
      const rawLines = mdSanitize(text.replace(/\n$/, ""), state).split("\n");
      const lines = [];
      for (const raw of rawLines) {
        if (raw.length <= maxChars) lines.push(raw);
        else for (let i = 0; i < raw.length; i += maxChars) lines.push(raw.slice(i, i + maxChars));
      }
      for (const line of lines) {
        ensureSpace(leading);
        page.drawRectangle({ x: margin, y: baseline(y, size) - 3, width: contentW, height: leading, color: CODEBG });
        if (line) page.drawText(line, { x: margin + 7, y: baseline(y, size), size, font: F.code, color: INK });
        y += leading;
      }
      y += 8;
    }
    function renderList(token, depth) {
      const indent = depth * 20;
      token.items.forEach((item, idx) => {
        const marker = token.ordered ? String((token.start || 1) + idx) + "." : "•";
        let markerDrawn = false;
        for (const sub of item.tokens || []) {
          if (sub.type === "list") { renderList(sub, depth + 1); continue; }
          if (sub.type === "code") { renderCodeBlock(sub.text); continue; }
          const toks = sub.tokens || (sub.type === "text" ? [{ type: "text", text: sub.text }] : []);
          const size = 11, leading = size * 1.45;
          const lines = wrapRuns(flattenInline(toks, {}), size, contentW - indent - 20);
          for (const line of lines) {
            ensureSpace(leading);
            if (!markerDrawn) {
              page.drawText(marker, { x: margin + indent, y: baseline(y, size), size, font: F.reg, color: INK });
              markerDrawn = true;
            }
            let cx = margin + indent + 20;
            line.forEach((w, i) => {
              if (i > 0) cx += F.reg.widthOfTextAtSize(" ", size);
              page.drawText(w.text, { x: cx, y: baseline(y, size), size, font: w.font, color: w.color });
              cx += w.width;
            });
            y += leading;
          }
          y += 2;
        }
      });
      if (depth === 0) y += 5;
    }
    function renderTable(token) {
      const size = 10, leading = 13.5, padX = 6, padY = 4;
      const cols = token.header.length;
      const cellText = (cell) => flattenInline(cell.tokens, {}).map((r) => r.text || "").join("");
      const widths = [];
      for (let c = 0; c < cols; c++) {
        let w = F.bold.widthOfTextAtSize(cellText(token.header[c]), size);
        for (const row of token.rows) w = Math.max(w, F.reg.widthOfTextAtSize(cellText(row[c]), size));
        widths.push(w + padX * 2);
      }
      const total = widths.reduce((a, b) => a + b, 0);
      if (total > contentW) { const f = contentW / total; for (let i = 0; i < cols; i++) widths[i] = Math.max(42, widths[i] * f); }
      const drawRow = (cells, isHeader) => {
        const wrapped = cells.map((cell, c) => wrapRuns(flattenInline(cell.tokens, isHeader ? { bold: true } : {}), size, widths[c] - padX * 2));
        const rowH = Math.max(...wrapped.map((l) => l.length)) * leading + padY * 2;
        ensureSpace(rowH);
        let cx = margin;
        const topPdf = pageH - y;
        cells.forEach((cell, c) => {
          page.drawRectangle({ x: cx, y: topPdf - rowH, width: widths[c], height: rowH, color: isHeader ? rgb(0.93, 0.93, 0.95) : rgb(1, 1, 1), borderColor: RULE, borderWidth: 0.5 });
          let ly = y + padY;
          for (const line of wrapped[c]) {
            let wx = cx + padX;
            line.forEach((w, i) => {
              if (i > 0) wx += F.reg.widthOfTextAtSize(" ", size);
              page.drawText(w.text, { x: wx, y: pageH - ly - size, size, font: w.font, color: INK });
              wx += w.width;
            });
            ly += leading;
          }
          cx += widths[c];
        });
        y += rowH;
        return rowH;
      };
      drawRow(token.header, true);
      for (const row of token.rows) drawRow(row, false);
      y += 8;
    }
    async function renderImageBlock(tok) {
      let placed = false;
      if (io.resolveImage) {
        try {
          const res = await io.resolveImage(tok.href);
          if (res && res.bytes) {
            const img = res.format === "png" ? await doc.embedPng(res.bytes) : await doc.embedJpg(res.bytes);
            const scale = Math.min(1, contentW / img.width, (contentH * 0.45) / img.height);
            const w = img.width * scale, h = img.height * scale;
            ensureSpace(h + 8);
            page.drawImage(img, { x: margin + (contentW - w) / 2, y: pageH - y - h, width: w, height: h });
            y += h + 8;
            placed = true;
          }
        } catch { /* fall through to the placeholder */ }
      }
      if (!placed) renderParagraph([{ type: "text", text: "[Image: " + (tok.text || tok.href || "") + "]" }], { italic: true, size: 10 });
    }

    const tokens = marked.lexer(String(markdown == null ? "" : markdown));
    const HEADING_SIZES = [24, 19, 16, 14, 12.5, 11.5];
    for (const tok of tokens) {
      switch (tok.type) {
        case "space": break;
        case "heading": {
          const size = HEADING_SIZES[Math.min(6, Math.max(1, tok.depth)) - 1];
          if (y > margin) y += tok.depth <= 2 ? 13 : 9;
          const lines = wrapRuns(flattenInline(tok.tokens, { bold: true }), size, contentW);
          drawLines(lines, margin, size, size * 1.3);
          y += 6;
          break;
        }
        case "paragraph": {
          const only = (tok.tokens || []).filter((t) => t.type !== "text" || (t.text || "").trim() !== "");
          if (only.length === 1 && only[0].type === "image") { await renderImageBlock(only[0]); break; }
          renderParagraph(tok.tokens);
          break;
        }
        case "text": renderParagraph(tok.tokens || [{ type: "text", text: tok.text }]); break;
        case "list": renderList(tok, 0); break;
        case "code": renderCodeBlock(tok.text || ""); break;
        case "blockquote":
          for (const sub of tok.tokens || []) {
            if (sub.type === "paragraph") renderParagraph(sub.tokens, { indent: 16, quote: true, italic: true });
            else if (sub.type === "list") renderList(sub, 1);
          }
          break;
        case "hr":
          ensureSpace(14);
          page.drawLine({ start: { x: margin, y: pageH - y - 6 }, end: { x: margin + contentW, y: pageH - y - 6 }, thickness: 0.75, color: RULE });
          y += 14;
          break;
        case "table": renderTable(tok); break;
        case "html": renderParagraph([{ type: "text", text: tok.text || "" }], { size: 10 }); break;
        default: break;
      }
    }

    // Link annotations + page-number footers, now that every page exists.
    const { PDFName, PDFString } = window.PDFLib;
    const pages = doc.getPages();
    pages.forEach((pg, i) => {
      const links = pageLinks.get(pg) || [];
      if (links.length) {
        const refs = links.map((l) => {
          const action = doc.context.obj({ Type: "Action", S: "URI", URI: PDFString.of(l.href) });
          const actionRef = doc.context.register(action);
          const annot = doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: l.rect, Border: [0, 0, 0], A: actionRef });
          return doc.context.register(annot);
        });
        pg.node.set(PDFName.of("Annots"), doc.context.obj(refs));
      }
      const label = "Page " + (i + 1) + " of " + pages.length;
      const tw = F.reg.widthOfTextAtSize(label, 8);
      pg.drawText(label, { x: (pageW - tw) / 2, y: margin * 0.5, size: 8, font: F.reg, color: GRAY });
    });

    return { bytes: await doc.save(), pages: pages.length, droppedChars: state.dropped };
  };

  ToolRegistry.register({
    id: "markdown-to-pdf", name: "Markdown to PDF", category: "PDF", icon: "📝",
    description: "Turn Markdown into a clean, typeset PDF — headings, lists, tables and code, all on your device.",
    keywords: "markdown md pdf convert export document notes readme",
    cli: {
      mcp: true,
      inputs: "text", outputKind: "files",
      options: [
        { name: "page-size", kind: "tool", type: "string", values: ["letter", "a4"], default: "letter", help: "Page size." },
        { name: "margin", kind: "tool", type: "string", values: ["narrow", "normal", "wide"], default: "normal", help: "Margin preset." },
      ],
      examples: ["toolcrate markdown-to-pdf notes.md", "cat README.md | toolcrate markdown-to-pdf --page-size a4 -o readme.pdf"],
      smoke: { stdin: "# Title\n\nHello **world** — a paragraph with a [link](https://example.com).\n\n- one\n- two\n\n```js\ncode();\n```\n" },
      async run(ctx) {
        const entry = ctx.entries[0];
        const srcName = entry && entry.name && entry.name !== "stdin" ? entry.name.split(/[\\/]/).pop() : "document";
        const outName = srcName.replace(/\.(md|markdown|txt)$/i, "") + ".pdf";
        const baseDir = entry && entry.name && entry.name !== "stdin" ? entry.name.replace(/[\\/][^\\/]*$/, "") : null;
        const io = {
          resolveImage: async (href) => {
            if (!ctx.backends || !ctx.backends.mdImage || !baseDir) return null;
            return ctx.backends.mdImage(baseDir, href);
          },
        };
        const res = await ToolCores["markdown-to-pdf"](entry.text, { pageSize: ctx.opts.pageSize, margin: ctx.opts.margin }, io);
        return { artifacts: [{ name: outName, bytes: res.bytes }], data: { pages: res.pages, droppedChars: res.droppedChars } };
      },
    },
    render(c, H) {
      let fileName = "document";
      const ta = document.createElement("textarea");
      ta.placeholder = "Paste Markdown here…";
      ta.style.minHeight = "180px";
      const pageSel = document.createElement("select");
      pageSel.innerHTML = '<option value="letter">US Letter</option><option value="a4">A4</option>';
      const marginSel = document.createElement("select");
      marginSel.innerHTML = '<option value="narrow">Narrow margins</option><option value="normal" selected>Normal margins</option><option value="wide">Wide margins</option>';
      const out = H.resultArea();
      const btn = H.button("Create PDF", async () => {
        out.innerHTML = "";
        const md = ta.value;
        if (!md.trim()) { out.append(H.el("span", "error", "Paste some Markdown first, or choose a .md file.")); return; }
        try {
          const res = await ToolCores["markdown-to-pdf"](md, { pageSize: pageSel.value, margin: marginSel.value }, {});
          const blob = new Blob([res.bytes], { type: "application/pdf" });
          out.append(H.el("span", "", "✓ " + res.pages + " page" + (res.pages === 1 ? "" : "s") + "  "), H.download(blob, fileName.replace(/\.(md|markdown|txt)$/i, "") + ".pdf"));
          if (res.droppedChars > 0) out.append(H.el("p", "note", "Note: " + res.droppedChars + " character(s) the standard PDF fonts can't show (emoji, CJK, …) were left out."));
        } catch (e) { out.append(H.el("span", "error", "✗ " + e.message)); }
      });
      c.append(
        H.el("p", "note", "Headings, lists, tables, code blocks and links, typeset on your device. Images referenced by web addresses aren't fetched — nothing leaves your machine."),
        H.dropzone({
          accept: ".md,.markdown,.txt,text/markdown,text/plain", multiple: false,
          label: "Drop a .md file here or click to choose",
          onFiles: async (file) => { if (file) { fileName = file.name; ta.value = await file.text(); } },
        }),
        ta,
        H.row(H.el("label", "", "Page: "), pageSel, H.el("label", "", " Margins: "), marginSel),
        H.row(btn),
        out
      );
    },
  });

  // ----- PDF → Markdown (Issue #12, docs/design-markdown-pdf.md §§3–4) ---
  // pdf.js (vendored, Apache-2.0) extracts positioned text items; the
  // reconstruction below rebuilds lines, paragraphs, headings and lists
  // from layout. A PDF does not store reading structure, so this is a
  // best-effort reconstruction — and a PDF with no text layer at all
  // (a scan) is reported honestly instead of returning empty success:
  // ToolCrate does not do OCR (design §3C).
  ToolCores["pdf-to-markdown"] = async function (bytes) {
    const lib = window.pdfjsLib;
    if (!lib || !lib.getDocument) throw new Error("The PDF text engine failed to load.");
    if (lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) {
      lib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js";
    }
    const doc = await lib.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;

    // ---- collect items, grouped into lines per page ----
    const allLines = []; // {text, size, x0, gapBefore, page}
    let itemCount = 0;
    const sizeWeights = new Map(); // rounded size -> char count (finds the body size)
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items = [];
      for (const it of tc.items) {
        if (!it.str) continue;
        const size = it.height || Math.hypot(it.transform[2], it.transform[3]) || 10;
        items.push({ str: it.str, size, x: it.transform[4], y: it.transform[5], w: it.width || 0 });
        itemCount++;
        const key = Math.round(size * 2) / 2;
        sizeWeights.set(key, (sizeWeights.get(key) || 0) + it.str.length);
      }
      items.sort((a, b) => (b.y - a.y) || (a.x - b.x));
      const lines = [];
      for (const it of items) {
        const line = lines[lines.length - 1];
        if (line && Math.abs(it.y - line.y) <= Math.max(2, it.size * 0.35)) line.items.push(it);
        else lines.push({ y: it.y, items: [it] });
      }
      let prevY = null;
      for (const line of lines) {
        line.items.sort((a, b) => a.x - b.x);
        let text = "";
        line.items.forEach((it, i) => {
          if (i > 0) {
            const prev = line.items[i - 1];
            const gap = it.x - (prev.x + prev.w);
            if (gap > prev.size * 0.18 && !/\s$/.test(text) && !/^\s/.test(it.str) && !/^[,.!?;:%\)\]]/.test(it.str)) text += " ";
          }
          text += it.str;
        });
        allLines.push({
          text: text.replace(/\s+/g, " ").replace(/ ([,.!?;:%]) /g, "$1 ").replace(/ ([,.!?;:%\)\]])/g, "$1").replace(/([\(\[]) /g, "$1").trim(),
          size: Math.max(...line.items.map((i) => i.size)),
          x0: Math.min(...line.items.map((i) => i.x)),
          gapBefore: prevY === null ? Infinity : prevY - line.y,
          page: p,
        });
        prevY = line.y;
      }
    }
    const totalText = allLines.map((l) => l.text).join("");
    if (!totalText.trim()) return { markdown: "", pages: doc.numPages, textItems: itemCount, empty: true };

    // ---- body size, heading levels, typical line pitch ----
    let bodySize = 10, best = -1;
    for (const [size, w] of sizeWeights) if (w > best) { best = w; bodySize = size; }
    const headingSizes = [...new Set(allLines.filter((l) => l.size >= bodySize * 1.25).map((l) => Math.round(l.size * 2) / 2))]
      .sort((a, b) => b - a);
    const headingLevel = (size) => {
      const idx = headingSizes.indexOf(Math.round(size * 2) / 2);
      return idx === -1 ? 0 : Math.min(4, idx + 1);
    };
    const gaps = allLines.filter((l) => isFinite(l.gapBefore) && l.gapBefore > 0).map((l) => l.gapBefore).sort((a, b) => a - b);
    const pitch = gaps.length ? gaps[Math.floor(gaps.length / 2)] : bodySize * 1.4;
    const paraGap = pitch * 1.55;
    // the document's dominant left margin: a line that returns to it is a
    // new block, not a wrapped list continuation (hanging indents sit
    // visibly right of it)
    const x0Weights = new Map();
    for (const l of allLines) { const k = Math.round(l.x0 / 2) * 2; x0Weights.set(k, (x0Weights.get(k) || 0) + l.text.length); }
    let marginX = 0, bestX = -1;
    for (const [x, w] of x0Weights) if (w > bestX) { bestX = w; marginX = x; }

    // ---- assemble blocks ----
    const LIST_RE = /^([•\-*]|\d{1,3}[.)])\s+/;
    const blocks = [];
    let para = null; // current paragraph text
    let list = null; // current list: array of item texts
    const flushPara = () => { if (para) { blocks.push(para); para = null; } };
    const flushList = () => { if (list) { blocks.push(list.map((t) => "- " + t).join("\n")); list = null; } };
    const flushAll = () => { flushPara(); flushList(); };
    let prevPage = 1;
    for (const line of allLines) {
      if (!line.text) continue;
      if (line.page !== prevPage) { flushAll(); prevPage = line.page; }
      const level = headingLevel(line.size);
      if (level > 0 && line.text.length <= 120) {
        flushAll();
        blocks.push("#".repeat(level) + " " + line.text);
        continue;
      }
      const m = line.text.match(LIST_RE);
      if (m) {
        flushPara();
        if (!list) list = [];
        list.push(line.text.slice(m[0].length));
        continue;
      }
      const bigGap = isFinite(line.gapBefore) && line.gapBefore > paraGap;
      if (list && !bigGap && line.x0 > marginX + 4) {
        // wrapped continuation of the current list item (hanging indent)
        list[list.length - 1] += " " + line.text;
        continue;
      }
      flushList();
      if (para && !bigGap) {
        if (para.endsWith("-") && /^[a-z]/.test(line.text)) para = para.slice(0, -1) + line.text;
        else para += " " + line.text;
      } else {
        flushPara();
        para = line.text;
      }
    }
    flushAll();
    return { markdown: blocks.join("\n\n") + "\n", pages: doc.numPages, textItems: itemCount, empty: false };
  };

  ToolRegistry.register({
    id: "pdf-to-markdown", name: "PDF to Markdown", category: "PDF", icon: "📃",
    description: "Extract a PDF's text as Markdown — headings, paragraphs and lists rebuilt from the layout, on your device. Best-effort: a PDF doesn't store structure, and scanned PDFs have no text to extract.",
    keywords: "pdf markdown md extract text convert notes",
    cli: {
      mcp: true,
      inputs: "single", acceptExts: [".pdf"],
      options: [],
      examples: ["toolcrate pdf-to-markdown report.pdf", "toolcrate pdf-to-markdown report.pdf -o report.md"],
      smoke: { argv: ["{DATA}/doc-a.pdf"] },
      async run(ctx) {
        const entry = ctx.entries[0];
        const res = await ToolCores["pdf-to-markdown"](entry.bytes);
        if (res.empty) return { error: "no extractable text in " + entry.name + " — this PDF looks like a scan (image-only), and ToolCrate does not do OCR" };
        return { text: res.markdown, data: { pages: res.pages, textItems: res.textItems } };
      },
    },
    render(c, H) {
      let srcName = "document";
      const out = H.resultArea();
      const ta = document.createElement("textarea");
      ta.placeholder = "The extracted Markdown will appear here…";
      ta.style.minHeight = "200px";
      ta.readOnly = true;
      const dlRow = H.row();
      c.append(
        H.el("p", "note", "Best-effort reconstruction — a PDF doesn't store paragraphs, so ToolCrate rebuilds them from the layout. Scanned (image-only) PDFs have no text layer and can't be extracted."),
        H.dropzone({
          accept: ".pdf,application/pdf", multiple: false,
          label: "Drop a PDF here or click to choose",
          onFiles: async (file) => {
            if (!file) return;
            srcName = file.name;
            out.innerHTML = ""; dlRow.innerHTML = ""; ta.value = "";
            try {
              const buf = new Uint8Array(await file.arrayBuffer());
              const res = await ToolCores["pdf-to-markdown"](buf);
              if (res.empty) {
                out.append(H.el("span", "error", "✗ No extractable text — this PDF looks like a scan (image-only), and ToolCrate does not do OCR."));
                return;
              }
              ta.value = res.markdown;
              const blob = new Blob([res.markdown], { type: "text/markdown" });
              dlRow.append(H.download(blob, srcName.replace(/\.pdf$/i, "") + ".md"));
              out.append(H.el("span", "", "✓ Extracted from " + res.pages + " page" + (res.pages === 1 ? "" : "s") + " — edit freely, then save the .md."));
            } catch (e) { out.append(H.el("span", "error", "✗ " + e.message)); }
          },
        }),
        ta, dlRow, out
      );
    },
  });
})();
