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
print("done")
