"""Generate real HEIC test fixtures for ToolCrate e2e tests.

Provenance: generated locally with Pillow + pillow-heif (libheif encoder),
Dec 2026. Not downloaded sample images.

photo.heic        320x240 horizontal red->blue gradient, EXIF Orientation=1,
                  DateTimeOriginal 2024:03:15 10:30:00, Make/Model test tags.
photo-rotated.heic 320x240 stored pixels (same gradient), EXIF Orientation=6
                  (display = rotate 90 CW -> upright output must be 240x320),
                  DateTimeOriginal 2024:03:15 10:30:00.
corrupt.heic      valid ftyp box (major brand heic) followed by garbage --
                  passes brand detection, must fail decoding per-file.

data/bulk/bulk-01.heic .. bulk-25.heic
                  25 DISTINCT files for the bulk-batch tests: dimensions,
                  content (solid / horizontal gradient, unique colors per
                  file) and EXIF vary per the BULK spec below. Most carry a
                  DateTimeOriginal; bulk-07/18/24 have no EXIF at all;
                  bulk-05 (Orientation=6) and bulk-21 (Orientation=8) must
                  come out with swapped dimensions, bulk-13 (Orientation=3)
                  with unchanged dimensions but 180-rotated pixels (its
                  gradient runs (200,30,30) left -> (30,30,200) right, so a
                  correct output has blue on the LEFT). The generator writes
                  data/bulk/manifest.json describing every file (stored
                  size, orientation, DateTimeOriginal, expected output
                  size) so tests assert against the manifest, not against
                  a second hand-maintained copy of the spec.
"""
import pillow_heif
pillow_heif.register_heif_opener()
from PIL import Image

import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data") + os.sep

def gradient(w, h):
    img = Image.new("RGB", (w, h))
    px = img.load()
    for x in range(w):
        r = int(255 * x / max(1, w - 1))
        for y in range(h):
            px[x, y] = (r, 64, 255 - r)
    return img

def make_exif(orientation):
    exif = Image.Exif()
    exif[0x010F] = "TestMake"          # Make
    exif[0x0110] = "TestModel X"       # Model
    exif[0x0112] = orientation         # Orientation
    exif[0x0132] = "2024:03:15 10:30:00"  # DateTime
    ifd = exif.get_ifd(0x8769)         # Exif IFD
    ifd[0x9003] = "2024:03:15 10:30:00"   # DateTimeOriginal
    ifd[0x9004] = "2024:03:15 10:30:00"   # DateTimeDigitized
    ifd[0xA002] = 320                     # PixelXDimension
    ifd[0xA003] = 240                     # PixelYDimension
    return exif

img = gradient(320, 240)
img.save(OUT + "photo.heic", format="HEIF", quality=90, exif=make_exif(1))

img2 = gradient(320, 240)
img2.save(OUT + "photo-rotated.heic", format="HEIF", quality=90, exif=make_exif(6))

# corrupt: 24-byte ftyp box, major brand 'heic', compatible heic/mif1, then junk
ftyp = (24).to_bytes(4, "big") + b"ftyp" + b"heic" + (0).to_bytes(4, "big") + b"heic" + b"mif1"
with open(OUT + "corrupt.heic", "wb") as f:
    f.write(ftyp + b"\x00\x01\x02\x03not-a-real-heic-image" * 8)

# verify by reading back
for name in ("photo.heic", "photo-rotated.heic"):
    im = Image.open(OUT + name)
    e = im.getexif()
    print(name, "size=", im.size, "orientation=", e.get(0x0112),
          "dto=", e.get_ifd(0x8769).get(0x9003))

# ---------------- bulk set: 25 distinct files ----------------
import json

BULK_DIR = OUT + "bulk" + os.sep
os.makedirs(BULK_DIR, exist_ok=True)

# (stored_w, stored_h, orientation or None for "no EXIF at all")
BULK = [
    (160, 120, 1), (200, 150, 1), (240, 180, 1), (120, 200, 1),
    (320, 240, 6),                                   # -> upright 240x320
    (400, 300, 1), (150, 150, None), (640, 480, 1), (800, 600, 1),
    (480, 640, 1), (176, 144, 1), (352, 288, 1),
    (400, 300, 3),                                   # 180 deg, dims unchanged
    (220, 165, 1), (500, 375, 1), (1024, 768, 1), (300, 300, 1),
    (260, 195, None), (560, 420, 1), (144, 176, 1),
    (240, 180, 8),                                   # -> upright 180x240
    (720, 540, 1), (336, 252, 1), (192, 144, None), (880, 660, 1),
]

def bulk_color(i, salt=0):
    return ((i * 47 + salt * 101) % 256, (i * 91 + 40 + salt * 57) % 256,
            (i * 149 + 80 + salt * 23) % 256)

def bulk_image(i, w, h):
    c1, c2 = bulk_color(i), bulk_color(i, salt=3)
    if i == 13:  # orientation-3 probe: endpoints checked at pixel level —
        # must be a GRADIENT (a solid would look the same after any rotation)
        c1, c2 = (200, 30, 30), (30, 30, 200)
    elif i % 2 == 1:  # solid
        return Image.new("RGB", (w, h), c1)
    img = Image.new("RGB", (w, h))  # horizontal gradient c1 -> c2
    px = img.load()
    for x in range(w):
        t = x / max(1, w - 1)
        col = tuple(round(c1[k] + (c2[k] - c1[k]) * t) for k in range(3))
        for y in range(h):
            px[x, y] = col
    return img

def bulk_exif(i, w, h, orientation):
    exif = Image.Exif()
    exif[0x010F] = "TestMake"           # Make
    exif[0x0110] = "TestModel B"        # Model
    exif[0x0112] = orientation          # Orientation
    dto = "2024:03:%02d 10:%02d:00" % (i, i)  # unique per file
    exif[0x0132] = dto                  # DateTime
    ifd = exif.get_ifd(0x8769)          # Exif IFD
    ifd[0x9003] = dto                   # DateTimeOriginal
    ifd[0x9004] = dto                   # DateTimeDigitized
    ifd[0xA002] = w                     # PixelXDimension
    ifd[0xA003] = h                     # PixelYDimension
    return exif, dto

manifest = []
for i, (w, h, orient) in enumerate(BULK, start=1):
    name = "bulk-%02d.heic" % i
    img = bulk_image(i, w, h)
    if orient is None:
        img.save(BULK_DIR + name, format="HEIF", quality=90)
        dto = None
    else:
        exif, dto = bulk_exif(i, w, h, orient)
        img.save(BULK_DIR + name, format="HEIF", quality=90, exif=exif)
    ow, oh = (h, w) if orient in (6, 8) else (w, h)
    manifest.append({
        "file": name, "stored": [w, h], "orientation": orient or 0,
        "dto": dto, "expected": [ow, oh],
    })

with open(BULK_DIR + "manifest.json", "w") as f:
    json.dump(manifest, f, indent=1)

# verify the bulk set by reading it back. Orientation is checked in the raw
# TIFF bytes (the same bytes the app parses): Pillow/pillow-heif normalizes
# the Orientation tag to 1 in the Exif object it returns on load, so
# getexif() cannot be trusted for that one tag.
import struct

def raw_orientation(path):
    data = open(path, "rb").read()
    for sig, endian in ((b"II*\x00", "<"), (b"MM\x00*", ">")):
        base = data.find(sig)
        if base >= 0:
            break
    else:
        return None
    ifd_off = struct.unpack_from(endian + "I", data, base + 4)[0]
    count = struct.unpack_from(endian + "H", data, base + ifd_off)[0]
    for k in range(count):
        off = base + ifd_off + 2 + k * 12
        tag = struct.unpack_from(endian + "H", data, off)[0]
        if tag == 0x0112:
            return struct.unpack_from(endian + "H", data, off + 8)[0]
    return None

total = 0
for entry in manifest:
    p = BULK_DIR + entry["file"]
    total += os.path.getsize(p)
    im = Image.open(p)
    e = im.getexif()
    got_dto = e.get_ifd(0x8769).get(0x9003) if e else None
    assert list(im.size) == entry["stored"], (entry["file"], im.size)
    assert (raw_orientation(p) or 0) == entry["orientation"], \
        (entry["file"], raw_orientation(p))
    assert got_dto == entry["dto"], (entry["file"], got_dto, entry["dto"])
    print(entry["file"], "size=", im.size, "orientation=", entry["orientation"],
          "dto=", entry["dto"], "bytes=", os.path.getsize(p))
print("bulk total bytes:", total)
print("done")
