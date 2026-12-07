# Design: Wildlife & Bird Finder (Issue #15)

Status: **Approved by Anand, Dec 6, 2026 — all four recommendations
in §7 accepted, including the §3.1 bring-your-own-model amendment
and the §3 license-provenance gate. Phase 0 is the next step.**
Requested: Dec 6, 2026, from the ToolCrate user group (via Anand):
"Searching for content in images. Ex images of tanagers." Anand
decided the same day: this is a **separate, dedicated wildlife/bird
detection tool** — not a mode of a general image search, and not
free-text (CLIP/BYOK) search. It is tag-then-search with a local
specialist classifier.

## 1. What the tool does

1. The user picks a folder of photos (birding trips, camera dumps,
   camera-trap folders).
2. On first use, the tool offers a one-time **model pack download**
   (explicit opt-in — see §4). Nothing is downloaded silently, ever.
3. The tool scans the folder: every photo is classified locally and
   tagged with its top species matches + confidence scores. Tags are
   cached (IndexedDB, keyed by file fingerprint), so reopening a
   folder is instant and rescans only touch new/changed files.
4. The user filters by species name ("tanager" matches Scarlet,
   Summer, Western…), sets a confidence floor, browses the matching
   thumbnails, opens a photo to see its top-5 tags, and can export
   the matching set (copies or a ZIP, reusing the existing JSZip
   plumbing).

Honest scope statement the UI must carry: the tool finds **only the
species its model knows** (a fixed label set, listed in the UI). It
is not a general "find anything" search — that is the CLIP/BYOK
feature's territory, a different tool if it ever ships.

## 2. Engine

- **ONNX Runtime Web** (WASM, WebGPU where available) running a
  small image classifier in a Web Worker, so scanning never freezes
  the UI. Inference runs on downscaled center-crops (the model's
  input size, ~224–256 px), never on full-resolution originals.
- Expected speed: ~0.2–2 s per photo depending on device; a
  500-photo trip folder is a few minutes on a laptop, slower on a
  phone — the scan UI shows progress, an ETA, and Cancel, and it is
  resumable because tags persist.
- The runtime + model ship as a **downloaded pack**, not in the app
  bundle: the other 32 tools keep ToolCrate's small, no-network
  promise untouched. The pack downloads from a pinned URL with a
  **SHA-256 integrity check** before first use, then works fully
  offline forever.

## 3. Model options

| Option | Coverage | Size | License | Verdict |
|---|---|---|---|---|
| ⭐ Bird classifier trained on iNaturalist CC data (ONNX) | ~300 bird species, tanagers incl. | ~5–30 MB | CC-trained weights, commercially usable | **Recommended for v1** — legally clean, small, proven shape (MobileNet/EfficientNet heads run well in WASM) |
| NABirds fine-tune (EfficientNet, 555 NA species, ~87% top-1) | Best NA bird accuracy | ~30–70 MB | **Non-commercial, no redistribution** (Cornell terms) | Never shipped by us — see §3.1. Reachable only via bring-your-own-model (§3.1a) or Cornell's written permission (§3.1b) |
| SpeciesNet (Google) + MegaDetector | ~2,500 wildlife categories | Python/PyTorch stack | Apache-2.0 | An ONNX port is feasible (Pyodide can't run PyTorch, but the weights convert) — blocked instead by the §3 gate (trained on Wildlife Insights partner data, not a documented CC0/CC-BY set) and by domain fit: a camera-trap model, shallow on fine-grained songbirds. Phase 2 candidate for a broader wildlife pack, where both questions can be revisited deliberately |
| BirdNET (Cornell) | 6,500 bird species **by sound** | ~20–47 MB | Apache-2.0 | Different input (audio clips, not photos) — a possible later "sounds" mode, not this tool |

Phase 0 is a bake-off, not a guess: take 2–3 candidate ONNX bird
classifiers, run them against a golden set (tanager photos plus the
classic confusables — orioles, cardinals, other red/yellow songbirds,
plus non-bird negatives), and pick on measured top-5 accuracy,
size, license, and Android-webview speed. No model ships on a
datasheet claim.

**License-provenance gate (hard, checked Dec 6, 2026):** a
candidate is eliminated — regardless of accuracy — unless its
training set's license provenance is documented in writing (model
card, training manifest, or the publisher's own statement) as
**CC0 / CC BY photos only**. This gate exists because iNaturalist's
default photo license is CC BY-NC: a model merely described as
"trained on iNaturalist" was most likely trained largely on
non-commercial photos, and shipping it would recreate the NABirds
exposure under a friendlier name. There are no direct financial
costs either way — CC licenses are royalty-free and pack hosting
is free — the risk is a takedown/claim, and this gate is the whole
defense. CC BY material also obliges an attribution file in the
app (a credits screen; no cost). If no candidate passes the gate,
the fallback is to train our own classifier on a license-filtered
set — iNaturalist open data carries per-photo license metadata, so
filtering to CC0/CC BY is mechanical; the cost is curation time
and a few dollars of compute, not license fees. Naming care: the
tool may describe a model as "trained on iNaturalist community
photos" but must not brand itself with iNaturalist's name
(trademark).

### 3.1 Why "make it open source" does not unlock NABirds

Checked Dec 6, 2026. Open source and non-commercial are independent
axes: ToolCrate's source is public under BSL 1.1 (MIT before v0.5.0), and it is still
an Appcules product. Cornell's terms define commercial use as any
use by, or to assist the activities of, a for-profit entity —
charging nothing for the app changes nothing — and they prohibit
redistributing the dataset or products derived from it. Trained
weights are a derivative; posting them in a model pack would be
redistribution to the world, including commercial users, with no
way to enforce the terms downstream. The permission NABirds grants
is personal to whoever agreed to its terms. Two lawful routes
remain:

- **(a) Bring-your-own-model.** The tool is model-agnostic: it
  accepts a user-supplied `.onnx` + labels file (validated for input
  shape and label count before use). Anyone who holds NABirds
  access under their own research agreement can side-load a
  NABirds-trained model and get full 555-species accuracy on their
  own machine. Appcules distributes no weights and violates
  nothing. Tags record which model produced them, and the tag cache
  is keyed by model fingerprint as well as file fingerprint — a
  model swap never mixes tag sets.
- **(b) Written permission from Cornell.** Their terms explicitly
  provide for requesting it. If granted, the NABirds model can ship
  as an official pack. This is a parallel, non-code track: one
  email, no engineering blocked on the answer.

## 4. Network & privacy posture

This tool is ToolCrate's second deliberate exception shape (after
the MCP server's local-only rule): **the only network traffic is
the one-time pack download, after the user taps "Download model"**
on a screen that says what is fetched, from where, and how big it
is. Scanning, tags, and photos never leave the device. The Tauri
shell's CSP gains exactly one pinned host for the pack download;
the web build fetches from the same pinned URL.

## 5. Surfaces

- **Bring-your-own-model is a v1 feature** (§3.1a), not an
  afterthought: "Load my own model" sits next to the default pack
  in the model screen, with the same species-list and scan flow.
- **GUI: v1's only surface.** A folder-index tool does not fit the
  one-file-in/one-file-out CLI contract, and Node-side ONNX would
  add a large platform-specific native binary to the CLI zip.
  Proposal: register the tool **GUI-only** and record an explicit
  exemption in the conformance suite (a `guiOnly: true` marker the
  lint requires a reason string for), rather than faking a CLI.
  CLI/MCP support is a Phase 3 revisit once the tag format settles
  (a `wildlife-finder --tags folder` export is plausible).
- Category: **Images** (with an "AI model" badge), not a new
  top-level category for one tool.

## 6. Phasing

- **Phase 0** — model bake-off behind the license-provenance gate
  (§3): provenance documented in writing, or the model is out
  (no user code).
- **Phase 1** — the tool: pack download + integrity check,
  bring-your-own-model loading, folder scan with progress/cancel,
  tag cache, filter UI, export matches. In parallel (non-code):
  the Cornell permission request (§3.1b).
- **Phase 2** — additional packs if demand shows up (broader
  wildlife; BirdNET audio mode as a sibling tool).
- **Phase 3** — CLI/MCP tag export/search, if the tag format has
  proven stable.

## 7. Decisions (approved by Anand, Dec 6, 2026)

1. **Model license stance** — ⭐ ship the commercially clean
   iNaturalist-CC bird model as the default pack; NABirds reachable
   via bring-your-own-model (v1) and a written-permission request
   to Cornell (parallel track). We never redistribute its weights.
2. **Pack hosting** — ⭐ GitHub release assets on the toolcrate repo
   (a dedicated `models` release), pinned URL + SHA-256 in the app.
3. **Placement** — ⭐ Images category with an "AI model" badge.
4. **GUI-only v1** — ⭐ with the conformance exemption recorded;
   CLI parity deferred to Phase 3.
