# Design: Passport Photo maker for ToolCrate

Status: **Requested by Anand Dec 12, 2026; v1 built on
`feature/passport-photo` for review. Not merged, not released.**
The request: make a passport-size photo from a selfie, with the user
choosing which country's passport-photo rules to follow. Later the same
day Anand authorized automatic background fixing ("fix background
automatically if needed, so user does not have to obsess about
background"), implemented on the same branch (§5, §9).

ToolCrate is source-available under BSL 1.1 for v0.5.0 onward. The base
tool adds no dependency and no model weights; background fixing uses an
bundled model pack (v0.6.6; originally an opt-in download),
SHA-256-verified and cached — never bundled, never fetched silently.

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
portrait, aligns the crown and chin to the preset's guides (manually or
with face auto-position), optionally fixes the background to the
preset's required colour, then downloads:

1. one photo at the preset's exact pixel size with print-density
   metadata; and/or
2. a printable 4×6 in or A4 sheet containing as many exact-size copies
   as fit, with light cut guides.

Everything is local. The photo is never uploaded.

## 2. Verified country specifications

The numbers below were checked Dec 12, 2026 (Vietnam added Dec 18, 2026) against official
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
| `vietnam-passport` — Vietnam passport | 40×60 mm (4×6 cm); 472×709 px @300 dpi | Not published; guides use ICAO-typical 37–47 mm (face ~75% of frame), labelled guidance | Not stated | Plain white; bare head, both ears visible, no glasses, neutral expression, within 6 months; edited photos refused | [Ministry of Public Security public-service portal](https://dichvucong.bocongan.gov.vn/bocongan/bothutuc/tthc?matt=29497tnv) |
| `vietnam-evisa` — Vietnam e-visa | 40×60 mm portrait 2:3; 472×709 px @300 dpi (no official pixel size) | Not published; same ICAO-typical guidance | Not stated | Plain white; no glasses, no hat, recent; JPG/JPEG under 2 MB | [Vietnam e-visa portal](https://evisa.gov.vn) |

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

Auto-position is an initial guess; manual adjustment remains available
and necessary (a face box is not a chin-to-crown measurement — it
usually excludes some hair, so crown/head height are estimated).

- With the bundled model pack (§9), **YuNet** detects the face and five
  landmarks on-device and frames the crop to the preset's guides. This
  is also the CLI's `--auto-position`.
- Without the pack, the GUI falls back to the platform Shape Detection
  `FaceDetector` API where it exists (Chrome treats it as experimental;
  Firefox/Safari/WebKitGTK do not provide it).
- With neither available, Auto-position reports the failure;
  declining leaves manual framing.

The CLI defaults to a centre crop and accepts `--zoom`, `--center-x`
and `--center-y` so a scripted user can reproduce a framing chosen in
the GUI. It takes one input: framing is per-person, so a bulk mode that
applied one crop to many different selfies would manufacture
non-compliant photos at scale. Bulk is deliberately out.

## 5. Background: warn, and optionally fix

Two layers:

1. **Warning (always on, no download).** A small pure heuristic samples
   the top and upper-side border regions of the selected crop and
   reports median colour/luminance, variation across the sampled border
   (a proxy for shadows, texture and clutter), and whether the colour
   fits the preset's background kind. It is a warning, not a verdict:
   hair or shoulders touching the sampled border can fool it.
2. **Fix (bundled model pack, §9).** "Fix background" runs MODNet
   portrait matting on-device and composites the person onto the
   preset's required background colour, stored per preset as data:

   | Presets | Composite colour |
   |---|---|
   | US, India passport, India visa, Canada, China, Australia, Vietnam passport, Vietnam e-visa | white `rgb(255,255,255)` |
   | UK | cream/light grey `rgb(232,230,224)` |
   | Germany | neutral light grey `rgb(211,211,211)` |
   | France | light blue-grey `rgb(220,225,232)` — white is forbidden |
   | India OCI | light grey `rgb(219,222,226)` — not white |

   Every composite colour passes that preset's own background check
   (tested). The matte is refined before compositing: alpha remap
   removes background haze and shrinks the matte a touch to hide colour
   fringe, then a small feather blur. Changing country after fixing
   re-composites the same matte onto the new colour — no re-inference.
   A "Use fixed background" toggle compares before/after; export uses
   whichever is selected.

Guardrails, in the UI and in CLI `--json` warnings: some authorities
reject digitally altered photos/backgrounds (and France/Canada/Germany
already restrict the submission channel, §2); background fixing does
not repair shadows on the face, lighting, glasses glare or expression;
hair edges and thin glasses frames are the model's call — there is no
manual touch-up brush in this version, so compare with the original
before submitting. Declining the download leaves exactly the manual
flow plus the warning.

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
| `tools/tools-image.js` | Preset table (incl. composite background colour) + pure core (geometry, crop, background heuristic, matte refine/composite, tensor prep, YuNet decode, model-pack manifest, sheet layout/composition, JPG/PNG density writers), CLI descriptor, GUI render (bundled pack load + verify, worker inference) |
| `cli/passport-model.js` | Node backend: pack cache/download/SHA-256 verification + MODNet/YuNet inference via the pack's own ONNX Runtime WASM |
| `styles.css` | Preview frame, guide legend and warning styles |
| `tests/data/passport-selfie.png` | Synthetic portrait fixture (plain light background, drawn head/shoulders) generated by `tests/make-passport-fixture.js` |
| `tests/passport-photo.js` | Dedicated suite: every preset's dimensions/density, geometry, background cases, composite colours vs own heuristic, matte/tensor/YuNet-decode units, pack manifest, sheet layouts, CLI single/sheet/PNG/JSON, byte-limit behaviour, no-consent degradation; real inference when `TOOLCRATE_MODEL_DIR` points at a seeded pack cache |
| `tests/e2e.js` | …plus: Fix background uses the bundled pack with no consent/download; export still works |
| `tests/parity.js` | Passport-photo CLI output independently decoded with sharp |
| `tests/e2e.js` | Tool count, GUI flow: choose country, upload fixture, export photo + sheet, verify dimensions/density |
| `tests/mcp.js` | Passport Photo listed and callable through MCP |
| `README.md`, `docs/guide-source/tool-notes.json`, `docs/user-guide.md` | Tool count/list and regenerated guide |

The pure core has no DOM access. The GUI uses Canvas for display and
encoding; the CLI uses the existing pure-JS raster backend. Geometry,
preset data, background analysis, matte compositing, tensor prep,
YuNet decoding, sheet layout and density metadata are shared, so GUI
and CLI cannot drift on the compliance numbers. Only pack storage and
inference plumbing differ (Cache Storage + Web Worker vs cache
directory + Node), both running the identical pinned runtime/models.

Test battery before reporting: dedicated passport suite, conformance,
parity, CLI e2e, MCP, browser e2e, user-guide `--check`, and
`npm run build:web`. Any suite that cannot run in this environment is
reported as not run, with the reason — not silently skipped.

## 9. Background-removal model pack (implemented)

Authorized by Anand Dec 12, 2026; **bundled since v0.6.6** (Anand,
Dec 18, 2026: a third-party host hiccup must not make the app
unreliable). Originally the pack was downloaded once on explicit
consent; that path — and the consent panel, Cache Storage cache, CLI
cache directory, `--allow-model-download` (now a deprecated no-op),
and the CSP allowances for jsDelivr/Hugging Face/GitHub media — is
removed. The five files are fetched at **build time** by
`scripts/fetch-model-pack.mjs` from the pinned URLs in the manifest,
SHA-256-verified there and again on load, and shipped inside the app
under `vendor/passport-model/` (binaries gitignored, not committed;
`NOTICE.md` + licence texts beside them are). Inference runs locally
— a Web Worker in the GUI (single-thread WASM; no cross-origin
isolation assumed), Node for the CLI. Background fix works offline
on first use. Total pack **28,120,018 bytes (26.8 MiB)**; installers
grow by roughly that much.

| File | Bytes | Source (pinned) | Licence (verified Dec 12, 2026) |
|---|---|---|---|
| `ort.wasm.min.js` | 53,796 | jsDelivr `onnxruntime-web@1.31.1` | MIT (package.json) |
| `ort-wasm-simd-threaded.wasm` | 14,848,852 | jsDelivr `onnxruntime-web@1.31.1` | MIT |
| `ort-wasm-simd-threaded.mjs` | 24,738 | jsDelivr `onnxruntime-web@1.31.1` | MIT |
| `modnet-fp16.onnx` | 12,984,781 | Hugging Face `Xenova/modnet` @ `fa2fa546…`, `onnx/model_fp16.onnx` | Apache-2.0 — upstream MODNet README: "The code, models, and demos in this repository … are released under the Apache License 2.0"; conversion card also Apache-2.0 |
| `yunet-2023mar.onnx` | 232,589 | GitHub `opencv/opencv_zoo` @ `48b10fa5…`, `face_detection_yunet_2023mar.onnx` | MIT (model directory LICENSE, © Shiqi Yu) |

SHA-256 for each file lives in `PASSPORT_MODEL_PACK` in
`tools/tools-image.js` and was computed from the downloaded bytes;
CDN copies were checked byte-identical to the npm tarball for the
runtime files. The pinned URLs are now build-time provenance only —
the shipped app contains no runtime path to them, and the CSP
connect-src no longer allows those hosts (a regression test asserts
their absence, inverting the issue-#19 test). Binaries stay out of
git history via the build-time fetch; CI caches them between runs.

Inference details:

- MODNet: input short side 512 (multiples of 32, long side capped at
  1024), RGB normalized `(v/255 − 0.5) / 0.5`; alpha upscaled
  bilinearly to full resolution, refined (§5), composited. Measured
  on the synthetic fixture in Node, single-thread WASM: session create
  ~1.1 s, matte ~3.2 s at 512×640.
- YuNet: fixed 640×640 input, BGR 0–255 (OpenCV Zoo demo convention);
  pure-JS decode of strides 8/16/32 (score = √(cls·obj), threshold
  0.4) to box + 5 landmarks. ~65 ms on the fixture. The synthetic
  fixture scores 0.485 — flat shapes are not a face; real selfies
  score far higher, and the threshold is deliberately permissive
  because only the best detection is used and framing stays manual.
- Matte quality, honestly: MODNet is purpose-built trimap-free
  portrait matting with soft alpha — the best hair strands of the
  small permissive models. Known weak spots: thin glasses frames can
  erode, lenses go transparent, flyaway hair against a busy background
  can fringe. The alpha remap + feather hides most colour spill; there
  is no manual brush yet, and no colour-decontamination pass. Verified
  end-to-end on the synthetic fixture (exact preset colour in the
  corners, spread 0); **not yet validated on real portraits** (curly/
  flyaway hair, glasses, head coverings, dark hair on dark background)
  — that check is owed before this is announced as more than a
  convenience.

Alternatives considered and rejected (research Dec 12, 2026):
RMBG/BRIA weights are non-commercial; IMG.LY is AGPL; MediaPipe selfie
segmentation is a blocky 256 px binary mask (and a second runtime);
U-2-Net is salient-object segmentation with harder edges and clipped
shoulders; BiRefNet lite has the best hair quality but a 114.5 MB fp16
pack — a possible later desktop-only "HD" pack. PP-MattingV2
(Apache-2.0) is the fallback candidate if MODNet quality disappoints.

## 10. Honest limits

- Background fixing needs the one-time 26.8 MiB opt-in download;
  declining (or being offline) leaves the manual flow + warning.
- A replaced background is a digitally altered photo: some authorities
  reject those outright, and France/Canada/Germany restrict the
  submission channel regardless (§2). The tool warns; the user decides.
- Matte quality is the model's call: flyaway hair, thin glasses
  frames, earrings and head coverings can fringe or erode. No manual
  touch-up brush yet; compare with the original (toggle provided).
- Auto-position is a starting guess from a face box, not a
  chin-to-crown measurement. Manual alignment decides compliance.
- The tool cannot verify expression, gaze, glasses glare, shadows on
  the face, recency, or that an un-fixed photo is unaltered.
- Children/infant rules differ (for example Germany's 50–80% face
  height) and are not separate presets.
- Country rules change. The preset table carries source URLs so a stale
  rule can be checked and updated as data.
