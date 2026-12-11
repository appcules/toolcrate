#!/usr/bin/env python3
# Generates the small RAW fixtures in tests/data/ for the RAW to JPG tool.
# No real camera file is checked in: real RAWs are 20-80 MB, so the
# fixtures are synthetic but structurally real —
#   raw-preview.arw  a TIFF-based ARW whose IFD0 embeds tests/data/photo2.jpg
#                    as its JPEG preview (tag 513/514), with Make/Model and
#                    Orientation=1, exactly like a Sony ARW's IFD0.
#   lossy.dng        NOT generated here: the 4,600-byte lossy DNG from
#                    ybouane/LibRaw-Wasm's test/integration/ (built by its
#                    make_lossy_dng.py: LinearRaw, lossy-JPEG, 256x168
#                    gradient). Copied verbatim; see tests/raw-to-jpg.js
#                    for provenance. It exercises the full-decode path
#                    without a 50 MB fixture.
# Regenerate with: python3 tests/make-raw-fixtures.py
import os
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")

SIZES = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 10: 8, 11: 4, 12: 8}


def build_tiff(entries):
    """entries: list of (tag, type, count, value) where value is int or bytes."""
    n = len(entries)
    ifd_size = 2 + n * 12 + 4
    data_off = 8 + ifd_size
    out = bytearray(struct.pack("<2sHI", b"II", 42, 8))
    out += struct.pack("<H", n)
    blobs = bytearray()
    for tag, typ, count, val in entries:
        sz = SIZES[typ] * count
        if isinstance(val, int):
            vb = struct.pack("<H" if typ == 3 else "<I", val)
            vb = vb + b"\x00" * (4 - len(vb))
            out += struct.pack("<HHI", tag, typ, count) + vb
        else:
            if sz <= 4:
                out += struct.pack("<HHI", tag, typ, count) + val + b"\x00" * (4 - sz)
            else:
                off = data_off + len(blobs)
                out += struct.pack("<HHII", tag, typ, count, off)
                blobs += val + (b"\x00" * ((4 - len(val) % 4) % 4) if len(val) % 4 else b"")
    out += struct.pack("<I", 0)
    out += blobs
    return bytes(out)


def main():
    jpg = open(os.path.join(DATA, "photo2.jpg"), "rb").read()  # 640x480

    def build(jpeg_off):
        return build_tiff([
            (256, 4, 1, 640), (257, 4, 1, 480),
            (258, 3, 1, 8), (259, 3, 1, 7), (262, 3, 1, 2),
            (513, 4, 1, jpeg_off), (514, 4, 1, len(jpg)),
            (271, 2, 9, b"ToolCrate\x00"), (272, 2, 10, b"Synthetic\x00"),
            (274, 3, 1, 1),  # Orientation = 1
        ])

    skel = build(0)
    arw = build(len(skel)) + jpg
    with open(os.path.join(DATA, "raw-preview.arw"), "wb") as f:
        f.write(arw)
    print(f"wrote raw-preview.arw  {len(arw)} bytes  (IFD0 preview = photo2.jpg, {len(jpg)} B)")


if __name__ == "__main__":
    main()
