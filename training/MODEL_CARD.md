# Model Card — ToolCrate Wildlife & Bird Finder classifier

> Status: **template — fill in the [MEASURED] fields after the first
> training run.** Everything else in this card is already true of the
> pipeline in `training/`.

## Model details

| Field | Value |
|---|---|
| Purpose | Photo classification for the ToolCrate Wildlife & Bird Finder (issue #15): tag photos in a folder with their top-5 bird species so the user can search by species ("tanager") |
| Architecture | EfficientNetV2-S (`timm` `efficientnetv2_rw_s`), 256×256 input. Alternative recorded in `train.py`: MobileNetV3-Large (`mobilenetv3_large_100`) for a smaller pack |
| Classes | [MEASURED] species (target ~300 North-American species; see `training/data/species_list.csv` after the data build) |
| Input | RGB photo, resized/cropped to 256×256, ImageNet mean/std normalisation |
| Output | Logits over the species list; the app shows the top-5 with softmax confidences |
| Export | ONNX fp32 + INT8 (dynamic quantisation) — `training/output/` |

## Backbone — stated plainly

The backbone is initialised from **ImageNet-pretrained weights**
(`timm` `pretrained=True`). This is the industry-standard starting
point, it is what every candidate in
`docs/phase0-wildlife-bakeoff.md` used, and it is the approach the
Phase 0 report (§6) recommended. It is disclosed here, in
`training/train.py`, and in `train_meta.json` next to every export.

The license gate (`docs/design-wildlife-finder.md` §3) governs the
**bird fine-tuning data**, not the generic visual-features starting
point: the fine-tuning photos are CC0 / CC BY only (see below).
ImageNet pretraining teaches edges, textures, and shapes — it does
not teach the model any particular bird photo.

## Training data — the license story (the whole point)

- **Source:** iNaturalist Open Data (AWS Open Data Registry,
  public S3 bucket `inaturalist-open-data`), plus an optional
  Wikimedia Commons supplement (CC BY / public domain only).
- **License filter (hard gate):** photo license ∈ {CC0, CC BY} only.
  iNaturalist's default photo license is CC BY-NC, so the filter is
  what makes this model shippable. The filter lives in
  `training/build_dataset.py` (`ALLOWED_LICENSES`) and is applied
  *before* any photo is downloaded — no NC/SA/ND photo ever touches
  disk.
- **Other filters:** research-grade observations only; taxon is an
  Aves species; observation inside the North-America box
  (lat 14–72, lon −170–−52); species with < 15 usable photos
  dropped; common species capped (default 200 photos/species).
- **Provenance:** `training/data/manifest.csv` is the training
  manifest (photo id, license, photographer, source URL per photo).
  It *is* the provenance document the §3 gate demands, and it
  doubles as the CC BY attribution file — `ATTRIBUTION.md` is
  generated from it and must ship with the model pack.
- **Yield:** [MEASURED] photos across [MEASURED] species
  (planning estimate 25k–60k). Manifest SHA-256:
  `[MEASURED — see training/output/train_meta.json]`
- **What is NOT in the training data:** the 50-image golden test set
  (`phase0-assets/golden/`) is evaluation-only, never training data.
  No NABirds data, no Kaggle web-scraped sets, no unfiltered
  iNaturalist pool.

## Training procedure

- Two-stage transfer learning: stage 1 head-only warm-up (backbone
  frozen, 5 epochs @ lr 1e-3), stage 2 full fine-tune (15 epochs @
  lr 1e-4, cosine schedule, AdamW).
- Regularisation: mixup (α 0.2), cutmix (α 1.0), label smoothing 0.1,
  random resized crop + horizontal flip + colour jitter.
- Split: stratified 85/15 train/val by species, seed 42.
- Validation (held-out split): [MEASURED] top-1 / [MEASURED] top-5.
- Hardware: [MEASURED — e.g. rented A10/L4, ~$X total].
- Reproduce: `python3 training/train.py --manifest
  training/data/manifest.csv --data-root training/data`
  (see `training/README.md`).

## Evaluation — golden set (measured, not promised)

Evaluated with `training/evaluate.py` on the 50-image golden set
(`phase0-assets/golden/`: 12 tanagers, 16 confusables, 12 other NA
birds, 10 non-bird negatives). Planning target band from Phase 0 §6:
~70–80% top-1, ~90% top-5 on common NA species.

| Metric | Measured |
|---|---|
| Top-1 (bird rows, n=40) | [MEASURED] |
| Top-5 (bird rows, n=40) | [MEASURED] |
| Tanager top-5 (n=12) | [MEASURED] |
| Tanager top-1 (n=12) | [MEASURED] |
| Negatives: mean top-1 confidence (n=10) | [MEASURED] |

Full per-image report: `training/output/eval_report.json`.

## Pack sizes — measured

| Build | Size | vs Phase 0 budget |
|---|---|---|
| ONNX fp32 | [MEASURED — EfficientNetV2-S is ~84 MB] | Budget ≤ ~30 MB: **exceeded** |
| ONNX INT8 | [MEASURED — EfficientNetV2-S is ~22 MB] | Budget ~10 MB: **exceeded** |

**This is a real, known mismatch, not a rounding error.**
EfficientNetV2-S has ~21.5M parameters: fp32 cannot be ≤ 30 MB and
INT8 cannot be ~10 MB. The shippable pack is the INT8 build, and the
choice to make before shipping is one of:

1. Ship INT8 EfficientNetV2-S at ~22 MB and revise the pack budget
   (the §2 pack downloads once on opt-in, so 22 MB is a one-time
   cost, not a per-launch cost); or
2. Ship MobileNetV3-Large INT8 (~5.5 MB, inside the budget) and
   accept the accuracy trade-off — measure it first with
   `train.py --arch mobilenetv3_large_100`.

Do not ship a "30 MB fp32 EfficientNetV2-S" — it does not exist.

## Intended use & limitations

- **Intended:** local, offline tagging of a user's own bird photos
  in ToolCrate; the UI lists the species the model knows and says
  so honestly.
- **Not intended:** general image search (that is the CLIP/BYOK
  tool's territory), identification of species outside the label
  set, or any use where a wrong tag has consequences — the UI shows
  confidences and the top-5, not a single asserted answer.
- **Known limits:** common NA species only; accuracy drops on
  juveniles, females, distant/blurry birds, and species the model
  never saw; confusable red/yellow songbirds (cardinals, orioles,
  finches) are the hardest group — see the per-group numbers above.
- **Privacy:** inference is fully local (ONNX Runtime Web); photos
  never leave the device. The one network event is the one-time
  model-pack download, on explicit opt-in.

## Ethical / legal notes

- CC BY photos oblige attribution: the pack ships `ATTRIBUTION.md`
  (photographer + source URL per photo). CC0 photos need no
  attribution but are credited anyway.
- No photographer is identified beyond the public iNaturalist /
  Commons username they published under.
- The model must not be described as "trained on iNaturalist" without
  the license qualifier, and must not brand itself with iNaturalist's
  name (trademark) — see design doc §3.
