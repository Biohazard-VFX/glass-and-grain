#!/usr/bin/env python3
"""Draws public/grain.png, the faint tile behind every page. Needs NumPy."""
import struct
import zlib

import numpy as np

SIZE = 240
noise = np.random.default_rng(5).normal(size=(SIZE, SIZE))
noise = noise + 0.35 * np.roll(noise, 1, 0) + 0.35 * np.roll(noise, 1, 1)
noise /= noise.std()
light = np.where(noise > 0, 255, 0).astype(np.uint8)
alpha = np.clip(np.abs(noise) * 4.2, 0, 14).astype(np.uint8)
rows = b"".join(b"\0" + row.tobytes() for row in np.stack([light, alpha], -1))


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


with open("public/grain.png", "wb") as f:
    f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", SIZE, SIZE, 8, 4, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))
