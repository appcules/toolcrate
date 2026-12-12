# Design: Passport Photo maker for ToolCrate

Status: **Requested by Anand Dec 12, 2026; v1 built on
`feature/passport-photo` for review. Not merged, not released.**
The request: make a passport-size photo from a selfie, with the user
choosing which country's passport-photo rules to follow.

ToolCrate is source-available under BSL 1.1 for v0.5.0 onward. This tool
adds no dependency and no model weights.

---

## 1. The tool

| Field | Value |
|---|---|
| id | `passport-photo` |
| Name | **Passport Photo** |
| Category | Images |
| Icon | 🪪 |
| Description | "Turn a selfie into a passport-size photo for the country you choose — guides, print size and a printable sheet, all on your device." |
| Keywords | `passport photo selfie visa oci id photo country print sheet` |

The user chooses a country/document preset, drops in one selfie or
portrait, aligns the crown and chin to the preset's guides, checks the
background warning, then downloads:

1. one photo at the preset's exact pixel size with print-density
   metadata; and/or
2. a printable 4×6 in or A4 sheet containing as many exact-size copies
   as fit, with light cut guides.

Everything is local. The photo is never uploaded.

## 2. Verified country specifications

The numbers below were checked Dec 12, 2026 against official
government passport/immigration guidance. They are not copied from a
generic "passport photo size" chart. Important corrections to the
starting assumptions:

- **India is three presets, not one.** Passport upload, OCI upload and
  regular-visa upload have different geometry/background/file rules.
- **Schengen is not treated as one universal preset.** Germany and
  France share 35×45 mm and 32–36 mm head height, but their background
  wording and submission channels differ; France explicitly forbids a
  white background.
- **Australia specifies a size range**, 35–40 × 45–50 mm. v1 exports
  the 35×45 mm minimum corner of that range.
- **Eye height is rarely published.** Only the US visa composition
  template gives a complete range among the sources checked. Other
  presets show crown/chin guides and, where useful, a dashed advisory
  eye line; the UI must not present an advisory line as an official
  requirement.
- **DPI is mostly not an official requirement.** 300 dpi is the print
  convention used to derive pixel dimensions from millimetres. India
  passport upload is the exception in v1: it exports the official
  630×810 px image; its density metadata is set so that image maps to
  35×45 mm physically. Print sheets always place copies at exact
  millimetre size on a 300 dpi sheet.

| Preset id | Size / exported pixels | Head height (chin to crown unless noted) | Eye position | Background | Official source |
|---|---|---|---|---|---|
| `us` — United States passport | 50.8×50.8 mm (2×2 in; often rounded to 51×51 mm); 600×600 px @300 dpi | 25–35 mm | 28.6–34.9 mm from bottom (US visa template: 56–69% of image height) | White or off-white, no shadows/texture/lines | [US Dept. of State passport photos](https://travel.state.gov/content/travel/en/passports/how-apply/photos.html); [US visa photo composition template](https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/photos/photo-composition-template.html) |
| `india-passport` — India passport | 35×45 mm shape; **630×810 px** official upload size | Face 80–85% of photo height (=36.0–38.3 mm on 45 mm) | Not stated | White | [Consulate General of India, Auckland — passport photo specifications](https://www.cgiauckland.gov.in/page/specifications-for-the-passport-photos/) |
| `india-oci` — India OCI | Square, at least 51×51 mm; 602×602 px @300 dpi | Face coverage 80% (=40.8 mm on 51 mm) | Not stated | Plain light colour, **not white**, no border; JPEG 200×200–900×900 px, ≤200 KB | [OCI Services FAQ (Consulate General of India, Edinburgh)](https://www.cgiedinburgh.gov.in/content/OCI-FAQ-1.pdf) |
| `india-visa` — India regular visa | Square; 600×600 px @300 dpi | 25–35 mm, top of hair to chin | Official page text is truncated; v1 does not invent the missing bound | Plain light-coloured or white, no shadows/border; JPEG 10–300 KB | [Indian Visa Online instructions](https://indianvisaonline.gov.in/visa/instruction.html) |
| `uk` — United Kingdom passport | 35×45 mm; 413×531 px @300 dpi | 29–34 mm | Not stated | Plain **cream or light grey**, clear contrast | [GOV.UK printed passport photos](https://www.gov.uk/photos-for-passports/print); [GOV.UK digital photos](https://www.gov.uk/photos-for-passports) |
| `germany` — Germany (Schengen) | 35×45 mm; 413×531 px @300 dpi | Face 70–80% of height (=32–36 mm; children 50–80% are out of v1 scope) | Not stated | Shadow-free single colour contrasting with face/hair; mission guidance: light, ideally neutral grey | [Passverordnung §16](https://www.gesetze-im-internet.de/passv_2007/__16.html); [Anlage 8](https://www.gesetze-im-internet.de/passv_2007/anlage_8.html); [German mission photo requirements](https://ramallah.diplo.de/blob/1605176/2d5c72d618dbe6a2d8f787adede0a274/faq-passbildanforderungen-data.pdf) |
| `france` — France (Schengen) | 35×45 mm; 413×531 px @300 dpi | 32–36 mm, chin to top of skull **excluding hair** | Not stated | Plain light colour; **white forbidden** | [Service Public guidance via Justice.fr](https://www.justice.fr/fiche/photo-fournir-titre-identite-passeport-carte-identite) |
| `canada` — Canada passport | 50×70 mm; 591×827 px @300 dpi | 31–36 mm | Not stated | Plain white or light-coloured | [Government of Canada passport photos](https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html) |
| `china` — China passport | 33×48 mm; 390×567 px @300 dpi | 28–33 mm; head width 15–22 mm; crown 3–5 mm below top; at least 7 mm below chin | Not stated | White, no shadows | [Chinese Embassy in the USA](https://us.china-embassy.gov.cn/lsfw/zj/hzlxz/201903/t20190309_5098803.htm); [MFA e-passport photo specification](https://rs.china-embassy.gov.cn/lsyw/tongzhi/202108/P020220801794865077673.pdf) |
| `australia` — Australia passport | Official range 35–40 × 45–50 mm; v1 exports 35×45 mm, 413×531 px @300 dpi | 32–36 mm | Not stated | Plain white or light grey, contrasting with face | [Australian Passport Office photo guidelines](https://www.passports.gov.au/PhotoGuidelines) |

### Submission-channel limits the UI must state

Geometry is only part of acceptance:

- Canada requires a commercial photographer/studio and does not accept
  home prints for the in-person/by-mail route.
- France requires an authorised photographer or approved booth.
- Germany's domestic route is normally electronic capture/transmission
  by the authority or a service provider, not simply handing in a home
  print.
- Australia requires dye-sublimation prints on heavy-weight glossy
  paper (minimum 200 gsm), not an ordinary inkjet print.

The tool therefore says it prepares/checks geometry; it does not promise
that a home-produced file or print is submittable everywhere.

## 3. Presets as data

Presets live in one table in `tools/tools-image.js`, exposed through
`ToolCores["passport-photo"]`. Each preset carries:

- id, country/document label;
- physical width/height in mm;
- exported pixel width/height and density metadata;
- official head-height minimum/maximum and the v1 target (normally the
  midpoint; India OCI uses its stated 80% coverage);
- target crown distance from the top edge, chosen to leave the required
  chin/shoulder space (China uses the middle of its official 3–5 mm
  crown margin);
- official eye-from-bottom range where published;
- background kind and plain-language background rule;
- optional JPEG byte limits (India OCI/visa);
- source URL and submission-channel note.

Adding a country is adding one data row plus tests for its dimensions;
no new UI or CLI code.

## 4. Positioning: manual first, opportunistic auto-position

### v1 interaction

The preview is a fixed-aspect crop frame for the selected preset.
The user can:

- drag the photo inside the frame;
- zoom with a slider, mouse wheel, or pinch;
- use horizontal/vertical sliders as an accessible alternative to
  dragging;
- reset to the default centre crop.

Guide overlays show:

- the crown line;
- the acceptable chin band derived from the official head-height range
  (a single chin line where the authority states one coverage value);
- the centre line;
- China's official head-width band where applicable;
- the official eye band for the US preset; for other presets a dashed
  advisory eye line may be shown and is labelled as guidance, not a
  published rule.

The instruction is plain: **zoom and drag until the top of the head is
on the crown line and the chin is inside the chin band.** The crop is
constrained to cover the frame — the tool never pads with invented
background.

Warnings are shown when:

- the selected crop contains fewer source pixels than the exported
  photo, so export would upscale;
- the background heuristic (§5) thinks the background is not plain or
  does not match the preset;
- the preset has a submission-channel restriction (§2).

### Automatic positioning

There is no existing face-detection model in ToolCrate, and v1 does not
bundle one. Where the platform itself provides the Shape Detection
`FaceDetector` API, the GUI offers **Auto-position** as an initial
guess only. Chrome still treats face detection in that API as
experimental, and Firefox/Safari/WebKitGTK do not provide it, so it will
be absent in much of ToolCrate's Tauri surface; the button simply does
not appear there. A face bounding box is not a chin-to-crown measurement
(it usually excludes some hair), so the result is explicitly a starting
point and manual adjustment remains available and necessary.

The CLI has no face detector. It defaults to a centre crop and accepts
`--zoom`, `--center-x` and `--center-y` so a scripted user can reproduce
a framing chosen in the GUI. It takes one input: framing is per-person,
so a bulk mode that applied one crop to many different selfies would
manufacture non-compliant photos at scale. Bulk is deliberately out of
v1.

## 5. Background: warn, do not replace (v1)

v1 does **not** remove or replace the background. Replacing it badly —
hair fringes, glasses, earrings, head coverings — can make a photo less
acceptable, and several authorities forbid altered images.

Instead, a small pure heuristic samples the top and upper-side border
regions of the selected crop and reports:

- median background colour and luminance;
- variation across the sampled border (a proxy for shadows, texture and
  clutter);
- whether the colour fits the preset's background kind (for example,
  white/off-white, cream/light grey, neutral grey, or light-but-not-
  white).

This is a warning, not a verdict: hair or shoulders touching the sampled
border can fool it, and a plain-looking sample does not prove the whole
background is acceptable. The UI says to retake against the specified
plain background when warned.

### Future background replacement — research summary

Background replacement is a separate decision, not a silent v1 feature.
The credible local options and their costs are assessed in §9 after
checking model/runtime size and code + weights licensing. Any future
implementation must be lazy-loaded only by this tool, work offline, and
state that some authorities reject altered photos.

## 6. Export and print sheet

Single-photo export:

- JPG by default, PNG optional;
- exact preset pixel dimensions;
- JFIF density (JPG) or `pHYs` density (PNG) written into the file;
- EXIF from the selfie is not copied (location/camera metadata has no
  business in a passport photo);
- for India OCI/visa JPEG byte limits, quality is reduced stepwise
  until the file fits; if it still cannot fit, the tool says so rather
  than silently producing an out-of-spec file.

Print-sheet export:

- 4×6 in or A4, rendered at 300 dpi;
- orientation and margins are chosen to maximise the number of
  exact-size copies, then prefer the larger margin;
- copies are placed at exact physical size — never scaled to fill the
  sheet;
- light grey cut guides outline each copy;
- the UI reminds the user to print at **100% / actual size**, not
  "fit to page".

## 7. CLI and MCP

Following the uniform CLI contract (`docs/design-cli.md`):

```sh
toolcrate passport-photo selfie.jpg --country us -o passport.jpg
toolcrate passport-photo selfie.jpg --country uk --sheet 4x6
toolcrate passport-photo selfie.jpg --country india-oci --out-dir out
toolcrate passport-photo selfie.png --country china --format png --zoom 1.4 --center-y 42
```

- Inputs: single (one JPG/PNG file; WebP is accepted by the GUI where
  the browser decodes it, but the CLI raster backend cannot decode WebP
  and says so, matching the other image tools). EXIF orientation is
  applied explicitly on both sides, so a rotated phone selfie frames the
  same in GUI and CLI.
- `-o/--output` names the single output file for a one-input,
  one-artifact run; `--out-dir` is the batch/sheet route. (`--out` is a
  rejected synonym in ToolCrate's CLI contract, so examples use `-o`.)
- `--json` results include country, pixel dimensions, density,
  background-check status/messages, warnings and sheet copy count.
- MCP: eligible (`mcp: true`) because the tool is fully local and
  deterministic; it inherits the MCP allowed-folder and
  never-overwrite safety model. No image leaves the machine.

## 8. Architecture and tests

One core, three front-ends, per `ADDING_TOOLS.md`:

| File | Change |
|---|---|
| `tools/tools-image.js` | Preset table + pure core (geometry, crop, background heuristic, sheet layout/composition, JPG/PNG density writers), CLI descriptor, GUI render |
| `styles.css` | Preview frame, guide legend and warning styles |
| `tests/data/passport-selfie.png` | Synthetic portrait fixture (plain light background, drawn head/shoulders) generated by `tests/make-passport-fixture.js` |
| `tests/passport-photo.js` | Dedicated suite: every preset's dimensions/density, geometry, background cases, sheet layouts, CLI single/sheet/PNG/JSON, byte-limit behaviour |
| `tests/parity.js` | Passport-photo CLI output independently decoded with sharp |
| `tests/e2e.js` | Tool count, GUI flow: choose country, upload fixture, export photo + sheet, verify dimensions/density |
| `tests/mcp.js` | Passport Photo listed and callable through MCP |
| `README.md`, `docs/guide-source/tool-notes.json`, `docs/user-guide.md` | Tool count/list and regenerated guide |

The pure core has no DOM access. The GUI uses Canvas for display and
encoding; the CLI uses the existing pure-JS raster backend. Geometry,
preset data, background analysis, sheet layout and density metadata are
shared, so GUI and CLI cannot drift on the compliance numbers.

Test battery before reporting: dedicated passport suite, conformance,
parity, CLI e2e, MCP, browser e2e, user-guide `--check`, and
`npm run build:web`. Any suite that cannot run in this environment is
reported as not run, with the reason — not silently skipped.

## 9. Background-removal research (future option)

Checked Dec 12, 2026 against upstream repos/model cards. This is a
decision for Anand, not part of v1. Headline: a credible local option
exists under a permissive licence, but it is a model pack plus a new
runtime — the Wildlife Finder treatment (opt-in download, pinned URL +
SHA-256, lazy load, licence gate), not a casual bundle.

| Option | Model size | Runtime in browser/Tauri | Code / weights licence | Passport-quality notes |
|---|---|---|---|---|
| **MODNet** | 25.9 MB fp32, **13.0 MB fp16**, 6.6 MB quantized | ONNX Runtime Web, WASM CPU in a worker (512 px short side); budget roughly another 12–15 MB for the runtime build, to be verified against a pinned build | **Apache-2.0 / Apache-2.0** (upstream covers code, models and demos) | Purpose-built trimap-free portrait matting; soft alpha, best hair strands of the small models. Thin glasses frames can erode and lenses go transparent — needs testing; avoid WebGPU by default (reported patchy coverage) and avoid int8 until validated |
| MediaPipe SelfieSegmenter | ~0.25 MB fp16 at 256×256; multiclass 16.4 MB | MediaPipe Tasks Vision WASM + WebGL | Apache-2.0 / Apache-2.0 | Binary mask at 256 px → blocky hair edges at print size; multiclass can classify glasses as accessories. Good for preview/blur, weak as a final matte; also a second runtime beside ONNX |
| U-2-Net / u2netp | u2netp 4.6 MB; full/human-seg 176 MB each | ONNX Runtime Web, 320×320 | Apache-2.0 / Apache-2.0 | Salient-object segmentation, not portrait matting: harder edges, hair clumps, can clip shoulders. Better suited to a general "Remove Background" tool |
| RMBG-1.4 / 2.0 (BRIA) | ~176 MB fp32, ~42–45 MB quantized; 2.0 ~1 GB | ONNX Runtime Web | Weights **non-commercial** (custom BRIA licence; 2.0 CC BY-NC 4.0) | Excellent edges, irrelevant under that licence. **Reject** for a BSL product unless buying a BRIA licence |
| BiRefNet lite | 114.5 MB fp16, 224 MB fp32 | ONNX Runtime Web, realistically WebGPU | MIT / MIT (verify exact checkpoint) | Best fine-hair quality of the permissive set, but a huge pack with Android memory risk. Possible later desktop-only "HD" pack |
| PP-MattingV2 | Small STDC1 human model, 512 px ONNX exports | ONNX Runtime Web | Apache-2.0 / Apache-2.0 | Credible portrait matting, less browser-proven than MODNet; fallback candidate |
| @imgly/background-removal | ISNet fp16 ~90–100 MB first download | ONNX Runtime Web bundled | **AGPL-3.0** library | **Reject** — incompatible with the vendored-libs posture |

Face positioning in the same future pack: **YuNet** (OpenCV Zoo) is
0.23 MB ONNX, MIT code and weights, runs on the same ONNX Runtime Web,
and returns a face box plus five landmarks (eyes, nose, mouth corners) —
enough for eye-line, tilt and initial crop geometry. Crown/chin still
need estimation plus the manual guides. MediaPipe Face Landmarker
(3.76 MB, 478 landmarks) is more precise but adds the second runtime.

Recommended future shape, if Anand approves it:

1. Opt-in model pack (~13.3 MB: MODNet fp16 + YuNet), pinned URL +
   SHA-256, cached locally; without it the tool degrades to exactly the
   v1 manual flow. Vendor ONNX Runtime Web directly; no Transformers.js.
2. WASM CPU in a worker as the baseline for every Tauri webview;
   WebGPU only after per-model validation. Threaded WASM needs
   cross-origin isolation in browser builds, so single-thread speed
   (seconds per still photo) must be acceptable.
3. Matte post-processing is where quality is won: guided-filter upscale
   of the alpha to full resolution, erode/feather controls, colour-spill
   decontamination at hair edges, and a manual add/remove brush — no
   model here is reliable enough on flyaway hair/glasses to skip it.
4. Guardrails in the UI: background replacement does not fix lighting,
   shadows or glasses glare, and some authorities reject altered
   photos; the original-background warning stays.

No hands-on benchmark was run for this design. Before committing, test
MODNet fp16 vs u2netp vs MediaPipe on real portraits (curly/flyaway
hair, glasses, head coverings, dark hair on dark background) at passport
crop size.

Sources: [MODNet](https://github.com/ZHKKKe/MODNet) and
[ONNX file sizes](https://huggingface.co/Xenova/modnet);
[MediaPipe Image Segmenter](https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter);
[U-2-Net](https://github.com/xuebinqin/U-2-Net);
[RMBG-1.4 model card](https://huggingface.co/briaai/RMBG-1.4);
[ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html);
[Shape Detection API status](https://developer.chrome.com/docs/capabilities/shape-detection);
[YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet);
[PP-MattingV2 ONNX notes](https://huggingface.co/t04glovern/ppmattingv2-human-onnx).

## 10. Honest v1 limits

- No background replacement; a non-compliant background must be retaken.
- No bundled face detector; auto-position only where the platform
  provides `FaceDetector`, and always as a starting guess.
- Manual alignment decides compliance. The guides make the official
  geometry visible, but the tool cannot verify expression, gaze,
  glasses glare, head coverings, shadows on the face, recency, or
  whether the photo is unaltered.
- Children/infant rules differ (for example Germany's 50–80% face
  height) and are not separate presets in v1.
- Country rules change. The preset table carries source URLs so a stale
  rule can be checked and updated as data.
