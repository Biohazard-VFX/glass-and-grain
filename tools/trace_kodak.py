#!/usr/bin/env python3
"""Reads the curves in a Kodak data sheet from the PDF's own vector paths.

Each chart is calibrated on its printed tick labels, so nothing is measured off a picture.
Needs NumPy and poppler (pdftocairo, pdftotext).

    python3 tools/trace_kodak.py <folder of PDFs> <output folder>

Calibrates on the middle of printed numbers, which can sit a few points off their ticks. Values come out up to 5 percent
wrong. Take the scale from the drawn ticks instead, and run tools/check_ink.py on the result.
"""
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np


def matrix(text):
    m = np.eye(3)
    for kind, args in re.findall(r"(\w+)\(([^)]*)\)", text or ""):
        v = [float(x) for x in re.split(r"[ ,]+", args.strip())]
        if kind == "matrix":
            m = m @ np.array([[v[0], v[2], v[4]], [v[1], v[3], v[5]], [0, 0, 1]])
        elif kind == "translate":
            m = m @ np.array([[1, 0, v[0]], [0, 1, v[1] if len(v) > 1 else 0], [0, 0, 1]])
        elif kind == "scale":
            m = m @ np.diag([v[0], v[-1], 1])
    return m


def flatten(d):
    """Splits an SVG path into polylines, with eight steps per Bezier."""
    t = re.findall(r"[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?", d)
    out, cur, i, cmd, p = [], [], 0, None, (0.0, 0.0)
    while i < len(t):
        if t[i].isalpha():
            cmd = t[i]
            i += 1
        if cmd in "ML":
            q = (float(t[i]), float(t[i + 1]))
            i += 2
            if cmd == "M":
                if len(cur) > 1:
                    out.append(cur)
                cur, cmd = [], "L"
            cur.append(q)
            p = q
        elif cmd in "HV":
            p = (float(t[i]), p[1]) if cmd == "H" else (p[0], float(t[i]))
            i += 1
            cur.append(p)
        elif cmd == "C":
            a, b, c = (np.array([float(t[i + k]), float(t[i + k + 1])]) for k in (0, 2, 4))
            i += 6
            for s in np.linspace(0, 1, 9)[1:]:
                cur.append(tuple((1 - s) ** 3 * np.array(p) + 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s * s * b + s**3 * c))
            p = tuple(c)
        elif cmd in "Zz":
            if cur:
                cur.append(cur[0])
        else:
            i += 1
    if len(cur) > 1:
        out.append(cur)
    return out


def curves(pdf, page):
    """Every long stroked line on a page, in drawing order, left to right."""
    svg = subprocess.run(["pdftocairo", "-svg", "-f", str(page), "-l", str(page), pdf, "-"], capture_output=True, check=True).stdout
    found = []

    def walk(node, m):
        m = m @ matrix(node.get("transform"))
        tag = node.tag.split("}")[-1]
        if tag == "defs":
            return
        if tag == "path" and node.get("stroke") not in (None, "none"):
            for line in flatten(node.get("d")):
                a = np.array(line)
                a = (m @ np.c_[a, np.ones(len(a))].T).T[:, :2]
                if len(a) > 12 and np.ptp(a[:, 0]) > 40:
                    found.append(a)
        for child in node:
            walk(child, m)

    walk(ET.fromstring(svg), np.eye(3))
    return found


def words(pdf, page):
    text = subprocess.run(["pdftotext", "-bbox", "-f", str(page), "-l", str(page), pdf, "-"], capture_output=True, text=True, check=True).stdout
    hits = re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)', text)
    return [(w, (float(a) + float(c)) / 2, (float(b) + float(d)) / 2) for a, b, c, d, w in hits]


def number(w):
    w = w.replace(",", ".").replace("–", "-").replace("—", "-")
    return float(w) if re.fullmatch(r"-?\d*\.?\d+", w) else None


def scale(labels, axis, box, log=False, values=None):
    """Fits page position to value from the labels inside a box. Returns the map and its worst miss."""
    x0, x1, y0, y1 = box
    at = [((x if axis == "x" else y), number(w)) for w, x, y in labels if x0 <= x <= x1 and y0 <= y <= y1 and number(w) is not None]
    at = [(p, v) for p, v in at if values is None or v in values]
    if len(at) < 2:
        raise SystemExit(f"fewer than two labels in {box}")
    p = np.array([a for a, _ in at])
    v = np.array([np.log10(b) if log else b for _, b in at])
    k = np.polyfit(p, v, 1)
    miss = float(np.abs(np.polyval(k, p) - v).max())
    return (lambda q: 10 ** np.polyval(k, q) if log else np.polyval(k, q)), miss


def sample(line, x_of, y_of, grid):
    x, y = x_of(line[:, 0]), y_of(line[:, 1])
    order = np.argsort(x, kind="stable")
    x, y = x[order], y[order]
    keep = np.r_[True, np.diff(x) > 1e-9]
    return [round(float(v), 4) if a <= g <= b else None for g, v, a, b in ((g, np.interp(g, x[keep], y[keep]), x[0] - 1e-6, x[-1] + 1e-6) for g in grid)]


SIGMA = {0.1, 0.05, 0.04, 0.03, 0.02, 0.01, 0.006, 0.005, 0.004, 0.003, 0.002, 0.001}
DENSITY = {0, 1, 2, 3}
MTF_X = [2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 70, 80]

# Which drawn line is which, per chart: page, x labels, y labels, then the lines for red, green and blue.
SHEETS = {
    "5219": dict(
        pdf="k5219t.pdf",
        density=(4, (344, 356, 118, 312), DENSITY, (8, 6, 7)),
        mtf=(3, (358, 512, 494, 503), (345, 358, 334, 493), (0, 1, 2)),
        grain=(4, (60, 255, 350, 358), (50, 62, 155, 350), (258, 270, 226, 350), (2, 1, 0), (5, 4, 3)),
        spectral=(4, (350, 560, 676, 682), (338, 346, 515, 673), (11, 10, 9)),
        dye=(5, (76, 270, 345, 351), (66, 74, 155, 343), dict(cyan=2, magenta=1, yellow=0, neutral=3, minimum=4)),
    ),
    "5213": dict(
        pdf="k5213t.pdf",
        density=(4, (342, 348, 118, 310), DENSITY, (6, 7, 8)),
        mtf=(3, (356, 510, 520, 529), (344, 356, 360, 519), (2, 1, 0)),
        grain=(4, (60, 255, 342, 348), (55, 62, 150, 342), (257, 264, 220, 340), (3, 4, 5), (0, 1, 2)),
        spectral=(4, (348, 560, 670, 676), (338, 344, 510, 667), (11, 9, 10)),
        dye=(5, (74, 268, 360, 366), (62, 69, 170, 360), dict(cyan=3, magenta=4, yellow=2, neutral=0, minimum=1)),
    ),
    "5207": dict(
        pdf="k5207t.pdf",
        density=(3, (358, 364, 88, 278), DENSITY, (2, 0, 1)),
        mtf=(4, (68, 222, 214, 222), (55, 68, 52, 213), (2, 0, 1)),
        grain=(4, (64, 254, 562, 568), (54, 62, 365, 558), (258, 265, 435, 557), (5, 4, 3), (8, 7, 6)),
        spectral=(4, (348, 558, 215, 221), (338, 345, 55, 211), (11, 10, 9)),
        dye=(4, (350, 542, 534, 540), (340, 348, 340, 528), dict(cyan=14, magenta=13, yellow=12, neutral=15, minimum=16)),
    ),
    "5203": dict(
        pdf="k5203t.pdf",
        density=(4, (376, 390, 178, 360), DENSITY, (6, 7, 8)),
        mtf=(3, (392, 546, 740, 749), (378, 392, 578, 738), (2, 0, 1)),
        grain=(4, (90, 292, 496, 508), (86, 100, 300, 498), (290, 304, 366, 490), (4, 3, 5), (0, 1, 2)),
        spectral=(4, (384, 594, 726, 732), (376, 390, 570, 726), (10, 9, 11)),
        dye=(5, (120, 320, 353, 359), (110, 126, 165, 352), dict(cyan=0, magenta=1, yellow=2, neutral=4, minimum=3)),
    ),
}

RGB = ("red", "green", "blue")


def trace(folder, key):
    s = SHEETS[key]
    pdf = str(folder / s["pdf"])
    page = {p: (curves(pdf, p), words(pdf, p)) for p in {s[c][0] for c in ("density", "mtf", "grain", "spectral", "dye")}}
    out, misses = {}, {}

    # The density curves run the full width of their chart, eight stops each way.
    p, ybox, values, ids = s["density"]
    lines, labels = page[p]
    y, misses["density"] = scale(labels, "y", ybox, values=values)
    grid = np.arange(-8, 8.01, 0.5)
    left, right = lines[ids[0]][:, 0].min(), lines[ids[0]][:, 0].max()
    x = lambda q: -8 + 16 * (q - left) / (right - left)
    out["characteristic"] = {"stops": grid.tolist(), "density": {c: sample(lines[i], x, y, grid) for c, i in zip(RGB, ids)}}

    p, xbox, ybox, ids = s["mtf"]
    lines, labels = page[p]
    x, a = scale(labels, "x", xbox, log=True)
    y, b = scale(labels, "y", ybox, log=True)
    misses["mtf"] = max(a, b)
    f = [v for v in MTF_X if all(x(lines[i][:, 0]).min() <= v <= x(lines[i][:, 0]).max() for i in ids)]
    out["mtf"] = {"cycles_per_mm": f, "percent": {c: [round(v, 1) for v in sample(lines[i], x, y, f)] for c, i in zip(RGB, ids)}}

    p, xbox, dbox, sbox, dens, sig = s["grain"]
    lines, labels = page[p]
    x, a = scale(labels, "x", xbox, values={0, 1, 2, 3, 4, 5})
    d, b = scale(labels, "y", dbox, values=DENSITY)
    g, misses["granularity"] = scale(labels, "y", sbox, log=True, values=SIGMA)
    misses["granularity_density"] = max(a, b)
    lo, hi = max(x(lines[i][:, 0]).min() for i in dens + sig), min(x(lines[i][:, 0]).max() for i in dens + sig)
    grid = [v for v in np.round(np.arange(0, 5.01, 0.2), 2).tolist() if lo - 0.03 <= v <= hi + 0.03]
    clamp = lambda q: np.clip(x(q), 0, None)
    fill = lambda v: [w if w is not None else next(u for u in (v if k < 3 else v[::-1]) if u is not None) for k, w in enumerate(v)]
    out["granularity"] = {
        "aperture_um": 48,
        "log_exposure": grid,
        "density": {c: fill(sample(lines[i], clamp, d, grid)) for c, i in zip(RGB, dens)},
        "sigma_d": {c: [round(v, 5) for v in fill([None if q is None else q for q in sample(lines[i], clamp, g, grid)])] for c, i in zip(RGB, sig)},
    }

    for name, layers in (("spectral", ("cyan_forming", "magenta_forming", "yellow_forming")), ("dye", None)):
        p, xbox, ybox, ids = s[name]
        lines, labels = page[p]
        x, a = scale(labels, "x", xbox)
        y, b = scale(labels, "y", ybox)
        misses[name + "_nm"], misses[name] = a, b
        ids = dict(zip(layers, ids)) if layers else ids
        ends = [x(lines[i][:, 0]) for i in ids.values()]
        grid = np.arange(np.ceil(min(e.min() for e in ends) / 5) * 5, max(e.max() for e in ends) + 0.01, 5)
        out[name] = {"nm": [int(v) for v in grid], **{k: sample(lines[i], x, y, grid) for k, i in ids.items()}}

    return out, {k: round(v, 4) for k, v in misses.items()}


if __name__ == "__main__":
    folder, target = Path(sys.argv[1]), Path(sys.argv[2])
    target.mkdir(parents=True, exist_ok=True)
    for key in SHEETS:
        data, misses = trace(folder, key)
        (target / f"{key}.json").write_text(json.dumps({"curves": data, "calibration_miss": misses}))
        print(key, misses)
