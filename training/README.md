# Training the Wildlife & Bird Finder model — runbook

Train-our-own pipeline for the ToolCrate Wildlife & Bird Finder
(GitHub issue #15), approved by Anand Dec 6, 2026. Design:
`docs/design-wildlife-finder.md` (§2–§3, §5). Phase 0 result and the
spec for this pipeline: `docs/phase0-wildlife-bakeoff.md` (§6).

## What this is

No off-the-shelf bird classifier passed the license-provenance gate
(training set documented CC0/CC-BY photos only — iNaturalist's
default photo license is CC BY-NC). So we train our own on a
license-filtered iNaturalist set: EfficientNetV2-S, ImageNet-pretrained
backbone (stated plainly everywhere — see `MODEL_CARD.md`), 256×256,
two-stage transfer learning, ONNX fp32 + INT8 export.

`training/` is **not part of the shipped app**: `scripts/build-web.mjs`
copies an explicit file list into `dist/`, and Tauri serves `dist/`, so
nothing under `training/` reaches users. The model pack ships later as
a GitHub release asset with a pinned URL + SHA-256 (design doc §7.2).

## End to end

Run it on Google Colab (free tier, chosen Dec 6, 2026 — $0, T4 GPU):
open `training/ToolCrate_Wildlife_Train.ipynb` in Colab and Run All.
It mounts Drive for all persistence, clones this branch, and walks
the same steps below, with resume after disconnects (`--resume` for
the data build, `--resume-from` for training). From Dec 12 there is
also a gaming laptop with an Nvidia GPU in the US — same scripts,
plain Python, no Colab or Drive needed (see the notebook's last
section).

```bash
cd toolcrate
python3 training/build_dataset.py --self-test   # logic checks, no network

# 1. Data pull + filter (~1/2 day, mostly download time)
python3 training/build_dataset.py
#    metadata ~4.5 GB (photos.csv.gz 2.9 GB, observations.csv.gz 1.6 GB)
#    -> training/data/{metadata, observations.sqlite,
#                       images/<species>/<photo_id>.jpg,
#                       manifest.csv, species_list.csv, ATTRIBUTION.md}
#    planning yield: 25k-60k images across ~300 species

# 2. Train (GPU machine — see below)
pip install -r training/requirements.txt
python3 training/train.py --manifest training/data/manifest.csv \
    --data-root training/data --out-dir training/output
#    -> training/output/{best.pt, model_fp32.onnx, model_int8.onnx,
#                        labels.json, train_meta.json}

# 3. Evaluate on the golden set (~1 hour)
python3 training/evaluate.py --onnx training/output/model_int8.onnx
#    -> training/output/eval_report.json
#    target band (planning only): ~70-80% top-1, ~90% top-5
```

Total: **~1–2 working days, mostly waiting on downloads.**

## Data access — no accounts, no credentials

The iNaturalist Open Data bucket (`inaturalist-open-data`, us-east-1)
is public. Metadata and photos are fetched over plain HTTPS — the
`aws s3 ... --no-sign-request` equivalent — so **no AWS account, no
API key, and no cloud account of any kind is needed for the data**.
No Athena is needed either: the metadata ships as flat `.csv.gz`
files and the join is done locally in SQLite (Python stdlib only —
`build_dataset.py` has no third-party dependencies).

Two gotchas the scripts already handle, recorded here so nobody
re-"fixes" them:

- The photos file's license column is `license` in iNaturalist's
  published SQL schema, even though the Phase 0 report (§6) called it
  `license_code`. The script accepts either.
- The metadata files are **tab-separated**, not comma-separated. The
  script sniffs the delimiter from the header.

## GPU options — Colab chosen (free tier)

Training needs a GPU — this VM has none, so training was deliberately
**not** run here. Anand chose Google Colab free tier on Dec 6, 2026
(see `training/ToolCrate_Wildlife_Train.ipynb`). From Dec 12, 2026
there is also a gaming laptop with an Nvidia GPU in the US — the same
scripts run there as plain Python, no Colab or Drive needed, just
Python 3.10+ + PyTorch with CUDA, ~15 GB free, and a checkout of this
branch.

| Venue | Cost | Notes |
|---|---|---|
| Google Colab free tier | $0 | **Chosen.** Slower (T4, session limits ~12 h max + idle timeouts); the notebook + `--resume` / `--resume-from` are built for that — see below |
| Gaming laptop, Nvidia GPU (US, from Dec 12) | $0 | Same scripts, local run; checkpoints in `training/output/` |
| Rented GPU, A10/L4 class (Lambda, RunPod, Vast.ai, …) | ~$5–30 total across several runs | Fastest. Needs an account + payment method on the chosen vendor |

Whichever venue: it needs Python 3.10+, `pip install -r
training/requirements.txt`, the `training/` directory, and the
`training/data/` output of step 1 (or re-run step 1 there — it needs
~15 GB free: ~4.5 GB metadata + ~3–10 GB photos + SQLite working
files). No cloud credentials are needed for the data itself.

### Surviving a disconnect (Colab)

- **Data build:** `--resume` reuses the existing
  `observations.sqlite` candidates table + `species_list.csv` and
  skips the metadata re-scan; photo downloads already skip files
  listed in `manifest.csv`. If the disconnect happened before the
  candidate scan finished, the metadata pass runs again (the metadata
  files themselves are never re-downloaded).
- **Training:** `train.py` writes `last.pt` to the out-dir after every
  epoch; `--resume-from <out-dir>/last.pt` restores weights +
  completed epochs (the optimizer restarts for the remaining epochs).
- **Everything on Drive:** the notebook keeps the dataset, outputs
  and pack under `MyDrive/toolcrate-wildlife/` — nothing important
  lives only in the session disk.

## The license gate, restated (do not weaken it)

`build_dataset.py` accepts a photo **only** if its license is CC0 or
CC BY. The manifest it writes (`training/data/manifest.csv` — photo
id, license, photographer, source URL per photo) *is* the provenance
document the design doc's §3 gate demands, and it doubles as the CC
BY attribution file: `ATTRIBUTION.md` is generated from it and must
ship with the model pack. Never train on a manifest that was not
produced by this script, and never hand-edit a license value in it.

The golden test set (`phase0-assets/golden/`, 50 images) is
**evaluation-only — never training data**. It is committed to the
`feature/wildlife-train` branch so a fresh clone (e.g. in Colab) can
evaluate; no script here reads it except `evaluate.py`.

## Pack-size honesty

EfficientNetV2-S has ~21.5M parameters, so the fp32 ONNX is ~84 MB
and INT8 ~22 MB — both over the ≤30 MB fp32 / ~10 MB INT8 budget in
the Phase 0 report (§6). `train.py` prints the measured sizes and
records them; `MODEL_CARD.md` has the full note and the two options
(ship the ~22 MB INT8 and revise the budget, or ship
MobileNetV3-Large INT8 at ~5.5 MB). Decide before the pack ships —
do not silently ship an over-budget pack.

## Options worth knowing

- `build_dataset.py --metadata-only` — metadata + candidate counts,
  no photo downloads (good for checking the yield before committing
  to the full pull).
- `build_dataset.py --limit N` — download at most N photos (smoke run).
- `build_dataset.py --commons-file species.tsv` — optional Wikimedia
  Commons supplement: TSV of `species-slug <TAB> Commons file title`;
  only CC0 / CC BY / public-domain files are accepted.
- `build_dataset.py --species-file list.txt` — override the top-300
  ranking with an explicit species list (one slug per line).
- `build_dataset.py --resume` — resume an interrupted data build
  (reuses the candidates table + species list; see above).
- `train.py --resume-from <out-dir>/last.pt` — resume training from
  the last completed epoch.
- `train.py --arch mobilenetv3_large_100` — smaller model, fits the
  pack budget (see above).
- `train.py --dry-run` / `evaluate.py --dry-run` — validate inputs
  and print the plan without torch/onnxruntime installed.

## After training

1. Fill in the `[MEASURED]` fields in `MODEL_CARD.md` from
   `training/output/{train_meta.json, eval_report.json}`.
2. Append the bake-off results to `docs/phase0-wildlife-bakeoff.md`
   (§5 table + §6).
3. Publish the INT8 ONNX + `labels.json` + `ATTRIBUTION.md` as the
   `models` GitHub release assets (design doc §7.2) — pinned URL +
   SHA-256 in the app. That is a release action, not part of this
   pipeline.
4. Phase 1 (the tool UI) is separate work under issue #15.
