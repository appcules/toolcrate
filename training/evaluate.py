#!/usr/bin/env python3
"""Evaluate a trained Wildlife & Bird Finder ONNX model against the
Phase 0 golden test set (phase0-assets/golden/, 50 images).

Reports (bird rows only — the 10 non-bird negatives have no bird label
and are reported separately as a confidence diagnostic):
  * top-1 and top-5 accuracy overall
  * tanager top-5 (the product's headline case: "ex images of tanagers")
  * per-group breakdown: tanagers / confusables / other NA birds
  * negatives: mean top-1 confidence and share of photos the model is
    >= 0.5 confident about (a confident "bird" on a photo of a car
    is a false-positive smell, not a top-5 miss)

Target band (planning only, from docs/phase0-wildlife-bakeoff.md §6 —
to be measured, not a promise): ~70-80% top-1, ~90% top-5 on common
NA species. This script prints the measured numbers and writes them
to a JSON report; it never asserts the target band.

Label alignment: golden labels are common-name slugs
(scarlet_tanager, northern_cardinal, ...) and the training labels
are the same slugs (build_dataset.py prefers common names), so no
mapping table is needed. A golden species the model does not know is
counted as a top-5 miss and listed under `uncovered_species`.

Usage:
  python3 training/evaluate.py --onnx training/output/model_int8.onnx
  python3 training/evaluate.py --onnx training/output/model_fp32.onnx

CPU smoke test on this VM (no onnxruntime needed):
  python3 training/evaluate.py --dry-run --onnx training/output/model_int8.onnx
"""

import argparse
import csv
import json
import os
import sys

IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)

# Golden-set groups, from docs/phase0-wildlife-bakeoff.md §4.
TANAGERS = {"scarlet_tanager", "summer_tanager", "western_tanager",
            "hepatic_tanager"}
CONFUSABLES = {"northern_cardinal", "baltimore_oriole", "american_robin",
               "vermilion_flycatcher", "purple_finch", "house_finch"}
# Negatives are labelled neg_<subject> in the golden manifest
# (neg_person, neg_car, ...). Anything starting with "neg_" is a
# non-bird negative, whatever follows.


def group_of(label):
    if label in TANAGERS:
        return "tanagers"
    if label in CONFUSABLES:
        return "confusables"
    if label.startswith("neg_"):
        return "negatives"
    return "other_na_birds"


def build_parser():
    p = argparse.ArgumentParser(
        description="Evaluate a Wildlife & Bird Finder ONNX model on "
                    "the Phase 0 golden set.")
    p.add_argument("--onnx", default="training/output/model_int8.onnx",
                   help="ONNX model to evaluate")
    p.add_argument("--labels", default="training/output/labels.json",
                   help="labels.json from train.py (index -> species)")
    p.add_argument("--golden-dir", default="phase0-assets/golden",
                   help="golden set dir with manifest.csv")
    p.add_argument("--img-size", type=int, default=256)
    p.add_argument("--output",
                   help="write the JSON report here "
                        "(default: <onnx dir>/eval_report.json)")
    p.add_argument("--dry-run", action="store_true",
                   help="validate the golden set + labels and print the "
                        "plan; runs no inference, imports no onnxruntime")
    return p


def load_labels(labels_path):
    if not os.path.exists(labels_path):
        raise SystemExit(
            "ERROR: labels file not found: %s\n  Run training/train.py "
            "first (see training/README.md)." % labels_path)
    with open(labels_path, encoding="utf-8") as fh:
        data = json.load(fh)
    labels = data["labels"] if isinstance(data, dict) else data
    return list(labels)


def load_golden(golden_dir):
    manifest = os.path.join(golden_dir, "manifest.csv")
    if not os.path.exists(manifest):
        raise SystemExit(
            "ERROR: golden manifest not found: %s\n  The golden set is "
            "evaluation-only data in phase0-assets/golden/ — it must "
            "exist before evaluation." % manifest)
    rows = []
    with open(manifest, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            path = os.path.join(golden_dir, row["file"])
            rows.append({"file": path, "label": row["label"],
                         "license": row.get("license", ""),
                         "group": group_of(row["label"])})
    return rows


def summarize(name, items):
    """items: list of (top1_hit, top5_hit). Returns a dict or None."""
    if not items:
        return None
    n = len(items)
    return {"n": n,
            "top1": round(sum(1 for t1, _ in items if t1) / n, 3),
            "top5": round(sum(1 for _, t5 in items if t5) / n, 3)}


def dry_run(args):
    labels = load_labels(args.labels)
    golden = load_golden(args.golden_dir)
    missing = [r["file"] for r in golden if not os.path.exists(r["file"])]
    label_set = set(labels)
    uncovered = sorted({r["label"] for r in golden
                        if r["group"] != "negatives"
                        and r["label"] not in label_set})
    covered = sorted({r["label"] for r in golden
                      if r["group"] != "negatives"
                      and r["label"] in label_set})
    birds = [r for r in golden if r["group"] != "negatives"]
    print("DRY RUN — no inference, no onnxruntime import.")
    print("  onnx:   %s (%s)"
          % (args.onnx, "present" if os.path.exists(args.onnx)
             else "NOT BUILT YET — train first"))
    print("  labels: %d species from %s" % (len(labels), args.labels))
    print("  golden: %d images (%d bird rows, %d negatives)"
          % (len(golden), len(birds), len(golden) - len(birds)))
    print("  missing golden files: %d" % len(missing))
    if missing:
        print("  e.g. %s" % missing[:3])
    print("  golden species covered by the model: %d %s"
          % (len(covered), covered))
    print("  golden species NOT in the model (counted as top-5 misses): "
          "%d %s" % (len(uncovered), uncovered))
    print("  metrics: top-1, top-5 overall; tanager top-5; per-group; "
          "negative-set confidence diagnostic")
    print("  target band (planning only): ~70-80%% top-1, ~90%% top-5")
    return 0


def run_eval(args):
    # Heavy imports are local so --help / --dry-run work without them.
    import numpy as np
    import onnxruntime as ort
    from PIL import Image

    labels = load_labels(args.labels)
    golden = load_golden(args.golden_dir)
    if not os.path.exists(args.onnx):
        raise SystemExit("ERROR: ONNX model not found: %s\n  Run "
                         "training/train.py first." % args.onnx)
    session = ort.InferenceSession(args.onnx,
                                   providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name

    def predict(path):
        img = Image.open(path).convert("RGB")
        w, h = img.size
        side = int(min(w, h) * 1.125)
        img = img.resize((side, side), Image.BILINEAR)
        left = (side - args.img_size) // 2
        top = (side - args.img_size) // 2
        img = img.crop((left, top, left + args.img_size,
                        top + args.img_size))
        arr = np.asarray(img, dtype=np.float32) / 255.0
        arr = (arr - np.array(IMAGENET_MEAN, dtype=np.float32)) / \
            np.array(IMAGENET_STD, dtype=np.float32)
        arr = np.transpose(arr, (2, 0, 1))[None, :, :, :]
        logits = session.run(None, {input_name: arr})[0][0]
        probs = np.exp(logits - logits.max())
        probs = probs / probs.sum()
        top5_idx = np.argsort(-probs)[:5]
        return [(labels[i], float(probs[i])) for i in top5_idx]

    per_image = []
    bird_items, tanager_items = [], []
    groups = {}
    neg_confidences = []
    uncovered = set()
    for row in golden:
        top5 = predict(row["file"])
        top5_labels = [s for s, _ in top5]
        top1_conf = top5[0][1]
        per_image.append({"file": os.path.basename(row["file"]),
                          "true_label": row["label"],
                          "group": row["group"],
                          "top5": [{"species": s, "confidence": round(c, 3)}
                                   for s, c in top5]})
        if row["group"] == "negatives":
            neg_confidences.append(top1_conf)
            continue
        hit1 = top5_labels[0] == row["label"]
        hit5 = row["label"] in top5_labels
        if row["label"] not in labels:
            uncovered.add(row["label"])
        bird_items.append((hit1, hit5))
        groups.setdefault(row["group"], []).append((hit1, hit5))
        if row["group"] == "tanagers":
            tanager_items.append((hit1, hit5))

    report = {
        "model": os.path.abspath(args.onnx),
        "num_labels": len(labels),
        "golden_images": len(golden),
        "overall": summarize("overall", bird_items),
        "tanager_top5": (summarize("tanagers", tanager_items) or {}).get(
            "top5"),
        "tanager_top1": (summarize("tanagers", tanager_items) or {}).get(
            "top1"),
        "by_group": {g: summarize(g, items)
                     for g, items in sorted(groups.items())},
        "uncovered_species": sorted(uncovered),
        "negatives": {
            "n": len(neg_confidences),
            "mean_top1_confidence": round(
                float(np.mean(neg_confidences)), 3)
            if neg_confidences else None,
            "frac_top1_conf_ge_0.5": round(
                float(np.mean([c >= 0.5 for c in neg_confidences])), 3)
            if neg_confidences else None,
        },
        "target_band_planning_only": {"top1": "0.70-0.80",
                                      "top5": "~0.90"},
        "per_image": per_image,
    }
    out = args.output or os.path.join(os.path.dirname(args.onnx),
                                      "eval_report.json")
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2)
    print("overall:  top-1 %(top1)s  top-5 %(top5)s  (n=%(n)s)"
          % report["overall"])
    print("tanagers: top-1 %s  top-5 %s  (n=%d)"
          % (report["tanager_top1"], report["tanager_top5"],
             (report["by_group"].get("tanagers") or {}).get("n", 0)))
    for g, m in report["by_group"].items():
        if m:
            print("  %-14s top-1 %s  top-5 %s  (n=%s)"
                  % (g, m["top1"], m["top5"], m["n"]))
    print("negatives: mean top-1 confidence %s, frac >= 0.5 conf: %s"
          % (report["negatives"]["mean_top1_confidence"],
             report["negatives"]["frac_top1_conf_ge_0.5"]))
    if uncovered:
        print("WARNING: %d golden species not in the model: %s"
              % (len(uncovered), sorted(uncovered)))
    print("report: %s" % out)
    return 0


def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.dry_run:
        return dry_run(args)
    return run_eval(args)


if __name__ == "__main__":
    sys.exit(main())
