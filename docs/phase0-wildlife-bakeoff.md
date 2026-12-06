# Phase 0 Report: Wildlife & Bird Finder — Model Bake-Off

Date: Dec 6, 2026. Scope: `docs/design-wildlife-finder.md` §2–§3.
**Headline result: no off-the-shelf candidate passes the §3
license-provenance gate. The train-our-own fallback (§5) is the
recommended path.** Nothing was downloaded except the golden test
set; no NC-licensed weights were fetched, and no inference runs were
performed — every candidate was eliminated at the gate, which by
design runs before the bake-off.

## 1. The gate (binding, from §3)

> A candidate is eliminated — regardless of accuracy — unless its
> training set's license provenance is documented in writing (model
> card, training manifest, or the publisher's own statement) as
> **CC0 / CC BY photos only**.

iNaturalist's default photo license is CC BY-NC, so "trained on
iNaturalist" without a documented license filter fails.

## 2. Candidate table

| # | Candidate | Species | Size | Gate verdict | Why |
|---|---|---|---|---|---|
| 1 | Ornimetrics `species_classifier_inat.onnx` (HuggingFace `Ornimetrics/ornimetrics-edge`) | 302 | ~30 MB class (EfficientNetV2-S) | ❌ **FAIL** | Model card documents CC-BY-NC photos **in** the training set (quote in §3) |
| 2 | WingCLIP-0.3 (`johnlian/WingCLIP-0.3`) | 11,167 labels | 39 MB (int8 visual) | ❌ **FAIL** | Weights themselves are CC BY-NC 4.0; distilled on 2.5M unfiltered iNaturalist photos from a BioCLIP-2 teacher |
| 3 | BirdTrace FastViT-MA36-10K (`warden123/BirdTrace-FastViT-MA36-10K`) | 10,480 | ~220 MB fp32 ONNX | ❌ **FAIL** | Weights CC BY-NC 4.0; training data described only as "≈4.6 million curated bird images" — no license provenance documented |
| 4 | `dennisjooo/Birds-Classifier-EfficientNetB2` (same lineage as `chriamue/` and `ozzyonfire/bird-species-classifier`) | 525 | ~34 MB | ❌ **FAIL** | Trained on the Kaggle `gpiosenka/100-bird-species` set (84,635 web-collected images); no CC0/CC-BY documentation exists for that corpus |
| 5 | Google SpeciesNet | 2,000+ taxa | EfficientNetV2-M, PyTorch | ❌ **FAIL (gate as written)** | Weights are Apache-2.0, but the training corpus is 65M+ camera-trap images from Wildlife Insights partner organizations — not documented as CC0/CC-BY-only photos. See the nuance note in §3 |

Also checked and dismissed without a full row: BioCLIP-2
(TreeOfLife corpus = unfiltered iNaturalist → NC contamination),
CUB-200 fine-tunes (research-only dataset), Perch (audio, not
photos), `noahoos/South-Ontario-Birds-Model` (unfiltered iNaturalist
2021, family-level, PyTorch only). A HuggingFace API sweep of ~60
further "bird classifier" repos found no other model documenting a
license-filtered training set.

## 3. Provenance evidence (quoted)

**Candidate 1 — Ornimetrics (the design doc's known lead).** Its
model card is admirably honest, and that honesty is exactly what
eliminates it:

- Training data section: *"Species (CC): ~12k Creative-Commons
  iNaturalist photos of North-American birds (research-grade,
  **CC0/CC-BY/CC-BY-NC**), organized by species."*
- Licenses section: *"iNaturalist (CC) species model: usable under
  **CC-BY / CC-BY-NC** — the commercial path."*

The card's "commercial path" framing does not survive its own
disclosure: CC-BY-NC photos are in the training mix, so the set is
not CC0/CC-BY-only, and the gate is explicit that this is
elimination regardless of accuracy. Secondary gap: the classifier
was "seeded from a bird-pretrained backbone" (the `birder` project)
whose training provenance the card does not document either.
Publisher-claimed accuracy ~73% top-1 (their validation set) —
recorded for reference only, **not verified**, per "no model ships
on a datasheet claim." The sibling `species_classifier_nabirds.onnx`
in the same repo was not evaluated (NABirds — excluded by §3.1).

**Candidate 2 — WingCLIP-0.3.** Model card, "Licence and
attribution": *"Weights are **CC BY-NC 4.0**… trained on iNaturalist
photos of which 1,923,704 are [CC BY-NC]"*; training was
distillation over *"2,503,107 iNaturalist photos"* with no license
filter, from a BioCLIP-2 teacher (itself trained on an unfiltered
corpus). Fails on both the weights license and provenance.

**Candidate 3 — BirdTrace.** Model card YAML: `license:
cc-by-nc-4.0`; weights *"released under the Creative Commons
Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)
license."* Training data: *"approximately 4.6 million curated bird
images"* — sources and licenses not stated. Fails twice over.

**Candidate 4 — dennisjooo/Birds-Classifier-EfficientNetB2.** Model
card: *"fine-tuned… on the gpiosenka/100-bird-species dataset
available on Kaggle… 525 bird species, 84,635 training images."*
That Kaggle corpus is web-collected with no per-image license
documentation. The weights carry an Apache-2.0 tag, but the gate
tests training-data provenance, not the weight tag. Fails.

**Candidate 5 — SpeciesNet (nuance, flagged for Anand).** Google
releases the weights under Apache-2.0 and states commercial use is
allowed — a genuinely different legal instrument from a CC photo
corpus. But the approved gate asks for documented CC0/CC-BY *photo*
provenance, and SpeciesNet's corpus is *"over 65 million publicly
available images and images from organizations like the Smithsonian
Conservation Biology Institute, the Wildlife Conservation Society…"*
under Wildlife Insights arrangements — not a CC0/CC-BY photo set.
It also fits the product poorly: camera-trap domain (distant/IR
animals, 2,000+ mostly-mammal taxa), PyTorch/Kaggle distribution,
no maintained ONNX build. **Verdict: fails the gate as written.** If
Anand ever wants it considered, that requires a deliberate gate
amendment (accepting a publisher's Apache-2.0 weight grant in place
of photo-corpus provenance) — a policy decision, not an engineering
one. Not recommended: the domain mismatch stands regardless.

## 4. Golden test set (built, ready for the fallback bake-off)

50 images in `phase0-assets/golden/` with `manifest.csv` (file,
label, Commons source page, license, artist). Every image verified
CC0 / CC BY / public domain from its Commons extmetadata — no
BY-SA, NC, or ND. License mix: CC BY 2.0 ×18, CC BY 4.0 ×17,
CC BY 3.0 ×6, Public domain ×5, CC0 ×4. Total 11 MB at 800 px wide.

| Group | Species | n |
|---|---|---|
| Tanagers | Scarlet, Summer, Western, Hepatic (×3 each) | 12 |
| Confusables | Northern Cardinal ×3, Baltimore Oriole ×3, American Robin ×3, Vermilion Flycatcher ×3, Purple Finch ×2, House Finch ×2 | 16 |
| Other NA birds | Blue Jay, American Goldfinch, Mallard, Canada Goose, Bald Eagle, Ruby-throated Hummingbird (×2 each) | 12 |
| Non-bird negatives | Person ×2, landscape ×2, dog ×2, cat, squirrel, car, flower | 10 |

These are evaluation images only — never training data — so the set
stays valid for measuring the fallback model. Builder script:
`phase0-assets/scripts/build_golden.py`.

## 5. Results

| Candidate | Top-1 | Top-5 | Tanager top-5 | Latency | Size |
|---|---|---|---|---|---|
| — none — | not run | not run | not run | not run | — |

No candidate survived the gate, so no bake-off inference was run.
This is the gate working as designed: the expensive failure mode it
prevents is shipping first and reading the training manifest later.

## 6. Recommendation: train our own (the §3 fallback)

**Data.** iNaturalist Open Data (AWS Open Data Registry,
`registry.opendata.aws/inaturalist`): the photos/observations tables
carry a per-photo `license_code`. Filter: photo license ∈ {cc0,
cc-by} **only**, research-grade, taxon class Aves, and a target list
of ~300 North-American species (the same scope as the Ornimetrics
302). Supplement with Wikimedia Commons bird photos (CC BY / PD,
deep NA coverage). Expected yield: Ornimetrics assembled ~12k images
*including* BY-NC; the CC0/CC-BY-only pool is thinner per species
but drawn from a far larger corpus — planning estimate **25k–60k
usable images** across ~300 species, capping common species and
dropping species with <15 usable photos. The build script emits the
training manifest (photo id, license, photographer) as it goes —
that manifest *is* the provenance document the gate demands, and it
doubles as the CC BY attribution/credits file the app must ship.

**Model.** EfficientNetV2-S (or MobileNetV3-Large for a smaller
pack), 256×256, two-stage transfer learning (head warm-up → full
fine-tune, mixup/cutmix/label smoothing — the recipe Ornimetrics
documents), exported to ONNX + an INT8 build. One open item to
settle before training: the backbone's ImageNet pretraining.
ImageNet-pretrained backbones are the industry-standard starting
point and are what every candidate above used; the gate as written
governs the bird training set. Recommendation: use an
ImageNet-pretrained backbone and say so plainly in our model card,
rather than train from scratch and pay for it in accuracy.

**Expected quality (planning range, to be measured — not a
promise).** Ornimetrics reached ~73% top-1 with ~12k images and a
bird-pretrained backbone. With 2–5× more (license-clean) data and
an ImageNet backbone: **~70–80% top-1, ~90% top-5** on common NA
species is a realistic target band, verified against the golden set
(§4) before anything ships. Top-5 is the number the product leans
on — the UI shows the top-5 tags per photo.

**Effort & cost.** No license fees anywhere. Data pull + filter:
~½ day (mostly download time). Training: a few hours per run on a
single rented GPU (A10/L4 class), **~$5–30 total** across several
runs; or free-tier Colab, slower. Golden-set evaluation: ~1 hour.
Model card + attribution file: generated from the manifest. Total
≈ **1–2 working days**, mostly waiting on downloads. Deliverables:
ONNX pack (≤~30 MB fp32 / ~10 MB INT8 — inside the §2 pack budget),
`MODEL_CARD.md` documenting the license filter, attribution file,
and a bake-off results section appended to this report.

**Unchanged parallel tracks (§3.1):** bring-your-own-model still
lets any NABirds licensee side-load the 555-species model, and the
Cornell permission request remains a one-email non-code track. The
fallback does not close either door — it just stops the product
from depending on them.
