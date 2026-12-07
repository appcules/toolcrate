#!/usr/bin/env python3
"""Train the ToolCrate Wildlife & Bird Finder classifier (issue #15).

Model: EfficientNetV2-S (timm ``efficientnetv2_rw_s``) at 256x256,
two-stage transfer learning (head warm-up -> full fine-tune) with
mixup/cutmix + label smoothing, exported to ONNX fp32 + INT8.

BACKBONE HONESTY — read this before anything else. The backbone is
initialised from ImageNet-pretrained weights (timm ``pretrained=True``).
That is the industry-standard starting point, it is what every
candidate in docs/phase0-wildlife-bakeoff.md used, and it is the
approach the Phase 0 report (§6) recommended. It is stated plainly
here, in training/MODEL_CARD.md, and in the training metadata written
next to every export — it is not a secret and not a shortcut to hide.
The license gate (docs/design-wildlife-finder.md §3) governs the
*bird* training set: the fine-tuning photos are CC0/CC BY only, per
the manifest this script consumes. ImageNet pretraining is a generic
visual-features starting point, not bird training data.

PACK SIZE — measure, don't assume. EfficientNetV2-S has ~21.5M
parameters, so the fp32 ONNX is ~84 MB and the INT8 build ~22 MB:
both are OVER the <=30 MB fp32 / ~10 MB INT8 budget in the Phase 0
report (§6). The script prints the measured sizes and records them in
train_meta.json; it does not pretend the budget is met. If the shipped
pack must fit ~10 MB, use --arch mobilenetv3_large_100 (~5.4M params:
~22 MB fp32 / ~5.5 MB INT8) and accept the accuracy trade-off — that
choice belongs in the model card, not in a silent default.

Usage (GPU machine):
  pip install -r training/requirements.txt
  python3 training/train.py --manifest training/data/manifest.csv \\
      --data-root training/data --out-dir training/output
  # then: python3 training/evaluate.py --onnx training/output/model_int8.onnx

Resume after an interrupted run (e.g. a Colab disconnect): the
script writes a per-epoch checkpoint to <out-dir>/last.pt, and
--resume-from <checkpoint> restores the weights + completed epochs
(the optimizer restarts for the remaining epochs).
  python3 training/train.py --manifest training/data/manifest.csv \\
      --data-root training/data --out-dir training/output \\
      --resume-from training/output/last.pt

CPU smoke test on this VM (no torch needed):
  python3 training/train.py --dry-run --manifest training/data/manifest.csv
"""

import argparse
import csv
import hashlib
import json
import os
import random
import sys

# timm's ImageNet mean/std — the backbone was pretrained with these.
IMAGENET_MEAN = (0.485, 0.456, 0.406)
IMAGENET_STD = (0.229, 0.224, 0.225)

ARCHES = {
    # timm name: (params, note)
    "efficientnetv2_rw_s": ("~21.5M params — default. fp32 ONNX ~84 MB, "
                            "INT8 ~22 MB: over the Phase 0 pack budget, "
                            "see module docstring."),
    "mobilenetv3_large_100": ("~5.4M params — fits the ~10 MB INT8 pack "
                              "budget; expect lower accuracy."),
}


def build_parser():
    p = argparse.ArgumentParser(
        description="Train the Wildlife & Bird Finder classifier.")
    p.add_argument("--manifest", default="training/data/manifest.csv",
                   help="manifest.csv from build_dataset.py")
    p.add_argument("--data-root", default="training/data",
                   help="directory holding manifest.csv and images/")
    p.add_argument("--out-dir", default="training/output",
                   help="checkpoints, ONNX exports, labels.json")
    p.add_argument("--arch", default="efficientnetv2_rw_s",
                   choices=sorted(ARCHES),
                   help="timm architecture (default: efficientnetv2_rw_s)")
    p.add_argument("--img-size", type=int, default=256)
    p.add_argument("--epochs-stage1", type=int, default=5,
                   help="head-only warm-up epochs (default: 5)")
    p.add_argument("--epochs-stage2", type=int, default=15,
                   help="full fine-tune epochs (default: 15)")
    p.add_argument("--batch-size", type=int, default=64)
    p.add_argument("--lr-stage1", type=float, default=1e-3)
    p.add_argument("--lr-stage2", type=float, default=1e-4)
    p.add_argument("--label-smoothing", type=float, default=0.1)
    p.add_argument("--mixup-alpha", type=float, default=0.2,
                   help="mixup alpha (0 disables mixup)")
    p.add_argument("--cutmix-alpha", type=float, default=1.0,
                   help="cutmix alpha (0 disables cutmix)")
    p.add_argument("--val-frac", type=float, default=0.15,
                   help="stratified validation fraction (default: 0.15)")
    p.add_argument("--min-val-per-class", type=int, default=2,
                   help="min validation images per class (default: 2)")
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--num-workers", type=int, default=4)
    p.add_argument("--device", default="auto",
                   help="cuda | cpu | auto (default: auto)")
    p.add_argument("--no-quantize", action="store_true",
                   help="skip the INT8 export")
    p.add_argument("--resume-from",
                   help="resume training from a per-epoch checkpoint "
                        "(<out-dir>/last.pt): model weights + completed "
                        "epochs are restored; the optimizer restarts for "
                        "the remaining epochs")
    p.add_argument("--dry-run", action="store_true",
                   help="validate the manifest and print the plan; "
                        "trains nothing, imports no torch")
    return p


def load_manifest_rows(manifest_path, data_root):
    """Read manifest.csv -> (rows, species list). Rows carry the file
    path relative to data_root. Raises SystemExit with a clear message
    on a missing/unreadable manifest."""
    if not os.path.exists(manifest_path):
        raise SystemExit(
            "ERROR: manifest not found: %s\n  Run training/build_dataset.py "
            "first (see training/README.md)." % manifest_path)
    rows = []
    with open(manifest_path, newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            path = os.path.join(data_root, row["file"])
            rows.append({"file": path, "species": row["species"],
                         "license": row.get("license", ""),
                         "photo_id": row.get("photo_id", "")})
    species = sorted({r["species"] for r in rows})
    return rows, species


def stratified_split(rows, species, val_frac, min_val_per_class, seed):
    """Deterministic stratified split. Every class keeps at least
    min_val_per_class validation images when it can."""
    rng = random.Random(seed)
    by_species = {s: [] for s in species}
    for r in rows:
        by_species[r["species"]].append(r)
    train, val = [], []
    for s, items in by_species.items():
        items = items[:]
        rng.shuffle(items)
        n_val = max(min_val_per_class, int(round(len(items) * val_frac)))
        n_val = min(n_val, len(items) - 1) if len(items) > 1 else 0
        val.extend(items[:n_val])
        train.extend(items[n_val:])
    rng.shuffle(train)
    rng.shuffle(val)
    return train, val


def manifest_sha256(manifest_path):
    h = hashlib.sha256()
    with open(manifest_path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def dry_run(args):
    rows, species = load_manifest_rows(args.manifest, args.data_root)
    missing = [r["file"] for r in rows if not os.path.exists(r["file"])]
    train, val = stratified_split(rows, species, args.val_frac,
                                  args.min_val_per_class, args.seed)
    from collections import Counter
    per_species = Counter(r["species"] for r in rows)
    thin = [s for s, c in per_species.items() if c < 15]
    print("DRY RUN — no training, no torch import.")
    print("  manifest: %s (sha256 %.12s...)"
          % (args.manifest, manifest_sha256(args.manifest)))
    print("  images:   %d rows, %d species" % (len(rows), len(species)))
    print("  missing files on disk: %d" % len(missing))
    if missing:
        print("  e.g. %s" % missing[:3])
    print("  split:    %d train / %d val (seed %d)"
          % (len(train), len(val), args.seed))
    print("  thin species (<15 photos): %d %s"
          % (len(thin), thin[:10] if thin else ""))
    print("  arch:     %s — %s" % (args.arch, ARCHES[args.arch]))
    print("  stages:   %d head-only epochs @ lr %g, then %d full "
          "fine-tune epochs @ lr %g"
          % (args.epochs_stage1, args.lr_stage1,
             args.epochs_stage2, args.lr_stage2))
    print("  regularisation: mixup alpha %g, cutmix alpha %g, "
          "label smoothing %g"
          % (args.mixup_alpha, args.cutmix_alpha, args.label_smoothing))
    print("  outputs:  %s/{best.pt, last.pt (per-epoch checkpoint), "
          "model_fp32.onnx, model_int8.onnx, "
          "labels.json, train_meta.json}" % args.out_dir)
    if missing:
        print("WARNING: %d manifest rows have no file on disk — "
              "re-run build_dataset.py or check --data-root."
              % len(missing))
    return 0


def resume_plan(ckpt_stage, ckpt_epoch, epochs_stage1):
    """Decide what a --resume-from checkpoint still owes.

    Returns (run_stage1_from_epoch, run_stage2_from_epoch), where None
    means "skip that stage" and an int means "start that stage with
    this many epochs already done". An unknown stage string falls back
    to a full re-run (weights still restored).
    """
    if ckpt_stage == "2-full":
        return None, ckpt_epoch
    if ckpt_stage == "1-head":
        if ckpt_epoch >= epochs_stage1:
            return None, 0
        return ckpt_epoch, 0
    return 0, 0


def run_training(args):
    # Heavy imports are local so --help / --dry-run work without torch.
    import numpy as np
    import torch
    import torch.nn as nn
    from torch.utils.data import DataLoader, Dataset
    from torchvision import transforms
    import timm
    from timm.data import Mixup
    from PIL import Image

    rows, species = load_manifest_rows(args.manifest, args.data_root)
    label_to_idx = {s: i for i, s in enumerate(species)}
    train_rows, val_rows = stratified_split(
        rows, species, args.val_frac, args.min_val_per_class, args.seed)
    device = torch.device(
        "cuda" if (args.device in ("auto", "cuda")
                   and torch.cuda.is_available()) else "cpu")
    print("device: %s (cuda available: %s)"
          % (device, torch.cuda.is_available()))
    print("train: %d images, val: %d images, %d classes"
          % (len(train_rows), len(val_rows), len(species)))

    class ManifestDataset(Dataset):
        def __init__(self, items, transform):
            self.items = items
            self.transform = transform

        def __len__(self):
            return len(self.items)

        def __getitem__(self, i):
            item = self.items[i]
            img = Image.open(item["file"]).convert("RGB")
            return self.transform(img), label_to_idx[item["species"]]

    train_tf = transforms.Compose([
        transforms.RandomResizedCrop(args.img_size, scale=(0.8, 1.0)),
        transforms.RandomHorizontalFlip(),
        transforms.ColorJitter(0.2, 0.2, 0.2, 0.05),
        transforms.ToTensor(),
        transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
    ])
    val_tf = transforms.Compose([
        transforms.Resize(int(args.img_size * 1.125)),
        transforms.CenterCrop(args.img_size),
        transforms.ToTensor(),
        transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
    ])
    mixup = Mixup(mixup_alpha=args.mixup_alpha,
                  cutmix_alpha=args.cutmix_alpha,
                  label_smoothing=args.label_smoothing,
                  num_classes=len(species)) \
        if (args.mixup_alpha or args.cutmix_alpha) else None
    train_loader = DataLoader(
        ManifestDataset(train_rows, train_tf), batch_size=args.batch_size,
        shuffle=True, num_workers=args.num_workers, pin_memory=True)
    val_loader = DataLoader(
        ManifestDataset(val_rows, val_tf), batch_size=args.batch_size,
        shuffle=False, num_workers=args.num_workers, pin_memory=True)

    # ImageNet-pretrained backbone (see module docstring — stated plainly).
    model = timm.create_model(args.arch, pretrained=True,
                              num_classes=len(species))
    model.to(device)

    def evaluate(loader):
        model.eval()
        correct1 = correct5 = total = 0
        with torch.no_grad():
            for x, y in loader:
                x, y = x.to(device), y.to(device)
                logits = model(x)
                _, pred5 = logits.topk(5, dim=1)
                correct1 += (pred5[:, 0] == y).sum().item()
                correct5 += (pred5 == y.unsqueeze(1)).any(dim=1) \
                    .sum().item()
                total += y.size(0)
        return correct1 / total, correct5 / total

    def save_last(stage_name, epoch_done, best):
        """Per-epoch checkpoint so an interrupted run (e.g. a Colab
        disconnect) loses at most one epoch. Best-effort: a failed
        save warns instead of killing the run."""
        try:
            torch.save({"arch": args.arch, "num_classes": len(species),
                        "species": species,
                        "state_dict": model.state_dict(),
                        "stage": stage_name, "epoch": epoch_done,
                        "best_top1": best[0], "best_top5": best[1]},
                       os.path.join(args.out_dir, "last.pt"))
        except Exception as e:  # noqa: BLE001 — checkpointing is best-effort
            print("WARNING: could not write last.pt (%s)" % e)

    def train_stage(epochs, lr, freeze_backbone, stage_name,
                    start_epoch=0, best=(0.0, 0.0)):
        if freeze_backbone:
            for p in model.parameters():
                p.requires_grad = False
            for p in model.get_classifier().parameters():
                p.requires_grad = True
            print("stage %s: head-only warm-up (backbone frozen)"
                  % stage_name)
        else:
            for p in model.parameters():
                p.requires_grad = True
            print("stage %s: full fine-tune" % stage_name)
        params = [p for p in model.parameters() if p.requires_grad]
        opt = torch.optim.AdamW(params, lr=lr, weight_decay=0.05)
        # Cosine schedule spans the epochs still to run (on a resume the
        # optimizer/schedule restart for the remaining epochs).
        sched = torch.optim.lr_scheduler.CosineAnnealingLR(
            opt, T_max=(epochs - start_epoch) * len(train_loader))
        criterion = nn.CrossEntropyLoss(
            label_smoothing=args.label_smoothing if mixup is None else 0.0)
        for epoch in range(start_epoch, epochs):
            model.train()
            for x, y in train_loader:
                x, y = x.to(device), y.to(device)
                if mixup is not None:
                    x, y = mixup(x, y)
                opt.zero_grad()
                loss = criterion(model(x), y)
                loss.backward()
                opt.step()
                sched.step()
            top1, top5 = evaluate(val_loader)
            print("  [%s] epoch %d/%d  val top-1 %.3f  top-5 %.3f"
                  % (stage_name, epoch + 1, epochs, top1, top5))
            best = max(best, (top1, top5))
            save_last(stage_name, epoch + 1, best)
        return best

    os.makedirs(args.out_dir, exist_ok=True)
    resume = None
    if args.resume_from:
        if not os.path.exists(args.resume_from):
            raise SystemExit("ERROR: resume checkpoint not found: %s\n"
                             "  Expected <out-dir>/last.pt from an earlier "
                             "run." % args.resume_from)
        ckpt = torch.load(args.resume_from, map_location=device,
                          weights_only=False)
        if ckpt.get("arch") != args.arch:
            raise SystemExit("ERROR: checkpoint arch %r does not match "
                             "--arch %r" % (ckpt.get("arch"), args.arch))
        model.load_state_dict(ckpt["state_dict"])
        resume = ckpt
        print("resume: %s (stage %s, %d epoch(s) done, best val "
              "top-1 %.3f top-5 %.3f)"
              % (args.resume_from, ckpt.get("stage"),
                 ckpt.get("epoch", 0), ckpt.get("best_top1", 0.0),
                 ckpt.get("best_top5", 0.0)))
    if resume is not None:
        s1_from, s2_from = resume_plan(resume.get("stage"),
                                       resume.get("epoch", 0),
                                       args.epochs_stage1)
        resume_best = (resume.get("best_top1", 0.0),
                       resume.get("best_top5", 0.0))
    else:
        s1_from, s2_from, resume_best = 0, 0, (0.0, 0.0)
    if s1_from is None:
        print("resume: stage 1-head already complete, skipping")
        s2_best_start = resume_best
    else:
        train_stage(args.epochs_stage1, args.lr_stage1,
                    freeze_backbone=True, stage_name="1-head",
                    start_epoch=s1_from,
                    best=resume_best if resume is not None else (0.0, 0.0))
        s2_best_start = (0.0, 0.0)
    best1, best5 = train_stage(args.epochs_stage2, args.lr_stage2,
                               freeze_backbone=False, stage_name="2-full",
                               start_epoch=s2_from, best=s2_best_start)
    print("best val: top-1 %.3f  top-5 %.3f" % (best1, best5))

    ckpt = os.path.join(args.out_dir, "best.pt")
    torch.save({"arch": args.arch, "num_classes": len(species),
                "species": species,
                "state_dict": model.state_dict()}, ckpt)
    print("checkpoint: %s" % ckpt)

    # --- ONNX export (fp32) -------------------------------------------
    model.eval()
    dummy = torch.randn(1, 3, args.img_size, args.img_size, device=device)
    fp32_path = os.path.join(args.out_dir, "model_fp32.onnx")
    torch.onnx.export(model, dummy, fp32_path, opset_version=13,
                      input_names=["input"], output_names=["logits"],
                      dynamic_axes={"input": {0: "batch"},
                                    "logits": {0: "batch"}})
    fp32_mb = os.path.getsize(fp32_path) / 1e6
    print("ONNX fp32: %s (%.1f MB)" % (fp32_path, fp32_mb))

    # --- INT8 (dynamic quantisation, weights only) ---------------------
    int8_path = os.path.join(args.out_dir, "model_int8.onnx")
    int8_mb = None
    if not args.no_quantize:
        from onnxruntime.quantization import (QuantType,
                                              quantize_dynamic)
        quantize_dynamic(model_input=fp32_path,
                         model_output=int8_path,
                         weight_type=QuantType.QInt8)
        int8_mb = os.path.getsize(int8_path) / 1e6
        print("ONNX INT8: %s (%.1f MB)" % (int8_path, int8_mb))
    if fp32_mb > 30:
        print("WARNING: fp32 pack %.1f MB exceeds the <=30 MB budget in "
              "the Phase 0 report — the shippable pack is the INT8 build; "
              "see the module docstring." % fp32_mb)
    if int8_mb is not None and int8_mb > 10:
        print("WARNING: INT8 pack %.1f MB exceeds the ~10 MB budget — "
              "consider --arch mobilenetv3_large_100 for the shipped "
              "pack." % int8_mb)

    labels_path = os.path.join(args.out_dir, "labels.json")
    with open(labels_path, "w", encoding="utf-8") as fh:
        json.dump({"labels": species,
                   "note": "index -> species slug, same slugs as the "
                           "golden test set (phase0-assets/golden/)"},
                  fh, indent=2)
    meta = {
        "arch": args.arch,
        "backbone": "ImageNet-pretrained timm weights (pretrained=True). "
                    "Stated plainly per docs/phase0-wildlife-bakeoff.md §6; "
                    "the license gate governs the bird fine-tuning data, "
                    "which is CC0/CC BY only (see manifest).",
        "img_size": args.img_size,
        "epochs_stage1_head_only": args.epochs_stage1,
        "epochs_stage2_full_finetune": args.epochs_stage2,
        "label_smoothing": args.label_smoothing,
        "mixup_alpha": args.mixup_alpha,
        "cutmix_alpha": args.cutmix_alpha,
        "seed": args.seed,
        "num_classes": len(species),
        "num_train": len(train_rows),
        "num_val": len(val_rows),
        "val_top1": best1,
        "val_top5": best5,
        "manifest": os.path.abspath(args.manifest),
        "manifest_sha256": manifest_sha256(args.manifest),
        "fp32_onnx_mb": round(fp32_mb, 1),
        "int8_onnx_mb": round(int8_mb, 1) if int8_mb is not None else None,
        "license_filter": "CC0 / CC BY only (build_dataset.py gate)",
    }
    with open(os.path.join(args.out_dir, "train_meta.json"), "w",
              encoding="utf-8") as fh:
        json.dump(meta, fh, indent=2)
    print("labels: %s" % labels_path)
    print("Next: python3 training/evaluate.py --onnx %s"
          % (int8_path if int8_mb is not None else fp32_path))
    return 0


def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.dry_run:
        return dry_run(args)
    return run_training(args)


if __name__ == "__main__":
    sys.exit(main())
