#!/usr/bin/env python3
"""Read every chart in a Kodak data sheet by its drawn frame. No page positions are typed in.

A chart is a stroked rectangle. Its tick labels say which chart it is and calibrate it. Curves are the lines inside.
Layers are named by ink colour where the sheet prints in colour, by the printed letter, or by the wavelength
where they peak. Needs NumPy and poppler.

    python3 tools/read_kodak.py <output folder> <PDF> [<PDF> ...]

Calibrates on the middle of printed numbers, which can sit a few points off their ticks. Values come out up to 5 percent
wrong. Take the scale from the drawn ticks instead, and run tools/check_ink.py on the result.

Draw the values back over the page before using them. A clear_by of 0 means the chart doesn't name its layers:
leave that chart out.
"""
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
import numpy as np

from trace_kodak import flatten, matrix, number, sample, words, MTF_X, RGB

SIGMA = {0.1, 0.07, 0.05, 0.04, 0.03, 0.02, 0.01, 0.009, 0.008, 0.007, 0.006, 0.005, 0.004, 0.003, 0.002, 0.001}


def drawing(pdf, page):
    svg = subprocess.run(["pdftocairo", "-svg", "-f", str(page), "-l", str(page), pdf, "-"], capture_output=True, check=True).stdout
    out = []

    def walk(n, m):
        m = m @ matrix(n.get("transform"))
        if n.tag.split("}")[-1] in ("defs", "clipPath"): return
        if n.tag.endswith("path") and n.get("stroke") not in (None, "none"):
            rgb = tuple(float(v) for v in re.findall(r"([\d.]+)%", n.get("stroke")))
            for l in flatten(n.get("d")):
                a = np.array(l)
                out.append((rgb, (m @ np.c_[a, np.ones(len(a))].T).T[:, :2]))
        for c in n: walk(c, m)

    walk(ET.fromstring(svg), np.eye(3))
    return out


def frames(D):
    """Plot rectangles: closed, two distinct x and two distinct y, of chart size."""
    out = []
    for _, a in D:
        if not 4 <= len(a) <= 6: continue
        w, h = np.ptp(a[:, 0]), np.ptp(a[:, 1])
        if not (70 < w < 260 and 55 < h < 260): continue
        if all(min(abs(x - a[:, 0].min()), abs(x - a[:, 0].max())) < 1 and min(abs(y - a[:, 1].min()), abs(y - a[:, 1].max())) < 1 for x, y in a):
            f = (a[:, 0].min(), a[:, 0].max(), a[:, 1].min(), a[:, 1].max())
            if not any(np.abs(np.subtract(f, g)).max() < 3 for g in out): out.append(f)
    # Older sheets draw the frame as four separate rules.
    seg = [(p, q) for _, a in D if len(a) <= 6 for p, q in zip(a[:-1], a[1:])]
    H = [(min(p[0], q[0]), max(p[0], q[0]), (p[1] + q[1]) / 2) for p, q in seg if abs(p[1] - q[1]) < 0.5 and 70 < abs(p[0] - q[0]) < 260]
    V = [(min(p[1], q[1]), max(p[1], q[1]), (p[0] + q[0]) / 2) for p, q in seg if abs(p[0] - q[0]) < 0.5 and abs(p[1] - q[1]) > 55]
    for x0, x1, y in H:
        ys = [q for a, b, q in H if abs(a - x0) < 1 and abs(b - x1) < 1]
        f = (x0, x1, min(ys), max(ys))
        side = lambda x: any(abs(q - x) < 1 and a < f[2] + 2 and b > f[3] - 2 for a, b, q in V)
        if 55 < f[3] - f[2] < 260 and side(x0) and side(x1) and not any(np.abs(np.subtract(f, g)).max() < 3 for g in out): out.append(f)
    return out


def fit(pos, val, log):
    v = np.log10(val) if log else np.asarray(val, float)
    pos = np.asarray(pos, float)
    k = np.polyfit(pos, v, 1)
    miss = np.abs(np.polyval(k, pos) - v)
    while len(pos) > 4 and miss.max() > 0.02 * np.ptp(v):
        i = miss.argmax(); pos, v = np.delete(pos, i), np.delete(v, i)
        k = np.polyfit(pos, v, 1); miss = np.abs(np.polyval(k, pos) - v)
    return (lambda q: 10 ** np.polyval(k, q)) if log else (lambda q: np.polyval(k, q)), float(miss.max() / np.ptp(v)), len(pos)


def join(L):
    out = [(c, a if a[0, 0] <= a[-1, 0] else a[::-1]) for c, a in L]
    go = True
    while go:
        go = False
        for i, (c, a) in enumerate(out):
            for j, (e, b) in enumerate(out):
                if i != j and c == e and np.hypot(*(a[-1] - b[0])) < 1.2 and b[-1, 0] > a[-1, 0]:
                    out[i] = (c, np.vstack([a, b])); out.pop(j); go = True; break
            if go: break
    return out


def row(q):
    """The labels that share the commonest height."""
    if not q: return []
    y = max((b for _, _, b in q), key=lambda b: sum(abs(c - b) < 1.6 for _, _, c in q))
    return [(v, x) for v, x, c in q if abs(c - y) < 1.6]


def chart(f, D, W):
    x0, x1, y0, y1 = f
    num = [(number(t), x, y, t) for t, x, y in W if number(t) is not None]
    left = [(v, y) for v, x, y, _ in num if x0 - 26 < x < x0 + 1 and y0 - 5 < y < y1 + 5]
    right = [(v, y) for v, x, y, _ in num if x1 - 1 < x < x1 + 26 and y0 - 5 < y < y1 + 5]
    low = row([(v, x, y) for v, x, y, _ in num if y1 - 1 < y < y1 + 17 and x0 - 8 < x < x1 + 8])
    high = row([(v, x, y) for v, x, y, _ in num if y0 - 17 < y < y0 + 1 and x0 - 8 < x < x1 + 8])
    L = [(c, a) for c, a in D if len(a) >= 4 and np.ptp(a[:, 0]) > 5 and a[:, 0].min() > x0 - 2 and a[:, 0].max() < x1 + 2 and a[:, 1].min() > y0 - 2 and a[:, 1].max() < y1 + 2]
    # A straight tick or grid line is not a curve, nor is the frame drawn twice.
    L = [(c, a) for c, a in L if np.ptp(a[:, 1]) > 0.8 and not (np.ptp(a[:, 0]) > 0.98 * (x1 - x0) and len(a) <= 6 and np.ptp(a[:, 1]) > 0.98 * (y1 - y0))]
    L = plates([q for q in join(L) if np.ptp(q[1][:, 0]) > 0.12 * (x1 - x0)])
    lv, bv = {v for v, _ in left}, {v for v, _ in low}
    kind = None
    if sum(0 < v <= 0.1 for v, _ in right) >= 4: kind = "grain"
    elif len([v for v in bv if 250 <= v <= 850]) >= 5: kind = "dye" if len([v for v in lv if v % 1]) >= 3 or any(t in ("Neutral", "Midscale") and x0 < x < x1 and y0 < y < y1 for t, x, y in W) else "spectral"
    elif {10, 100} <= lv and {10, 100} <= bv: kind = "mtf"
    elif len(left) >= 3 and (len(low) >= 5 or len(high) >= 5): kind = "density"
    return dict(kind=kind, frame=f, left=left, right=right, low=low, high=high, lines=L)


def plates(L):
    """Red ink is printed as yellow over magenta, so the same curve is drawn twice."""
    out = []
    for c, a in L:
        for i, (e, b) in enumerate(out):
            if abs(np.ptp(a[:, 0]) - np.ptp(b[:, 0])) < 1 and np.abs(np.interp(np.linspace(a[0, 0], a[-1, 0], 30), a[:, 0], a[:, 1]) - np.interp(np.linspace(a[0, 0], a[-1, 0], 30), b[:, 0], b[:, 1])).max() < 0.4:
                if c != e: out[i] = ((100.0, 0.0, 0.0), b)
                break
        else: out.append((c, a))
    return out


def hue(c):
    if not c or max(c) - min(c) < 18: return None
    r, g, b = c
    if r > 60 and g > 50: return "yellow"
    return "red" if r == max(c) else "green" if g == max(c) else "blue"


def named(lines, W, f, n=3):
    """Pair each curve with the nearest printed R, G or B, all three at once."""
    from itertools import permutations
    near = [(t, x, y) for t, x, y in W if t in ("R", "G", "B") and f[0] - 4 < x < f[1] + 14 and f[2] - 4 < y < f[3] + 4]
    d = {(i, t): min([float(np.min(np.hypot(a[:, 0] - x, a[:, 1] - y))) for s, x, y in near if s == t] or [999]) for i, (_, a) in enumerate(lines) for t in "RGB"}
    ranked = sorted((sum(d[i, t] for i, t in enumerate(p)), p) for p in permutations("RGB"))
    return {dict(R="red", G="green", B="blue")[t]: lines[i][1] for i, t in enumerate(ranked[0][1])}, round(ranked[0][0], 1), round(ranked[1][0] - ranked[0][0], 1)


def stops_axis(row, f, normal=None):
    """Camera stops. Some sheets lose the minus signs, so the side of zero decides them."""
    zero = [x for v, x in row if v == 0]
    if not zero and not any(v < 0 for v, _ in row): return None
    pts = [((-abs(v) if x < zero[0] else abs(v)), x) for v, x in row] if zero else row
    if len({v for v, _ in pts}) < 5: return None
    x, miss, n = fit([p for _, p in pts], [v for v, _ in pts], False)
    return x, miss, n


def read(pdf):
    pages = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", pdf], capture_output=True, text=True).stdout)[1])
    out, info = {}, {}
    for p in range(1, pages + 1):
        D, W = drawing(pdf, p), words(pdf, p)
        for f in frames(D):
            c = chart(f, D, W)
            k = c["kind"]
            if not k or k in out: continue
            try: out[k], info[k] = globals()["get_" + k](c, W)
            except (LookupError, TypeError) as e: info[k] = f"FAILED {e}"[:150]; continue
            info[k] |= dict(page=p, frame=[round(float(v), 1) for v in f])
    return out, info


def longest(L, n, f, share=0.4):
    L = sorted([q for q in L if np.ptp(q[1][:, 0]) > share * (f[1] - f[0])], key=lambda q: -np.ptp(q[1][:, 0]))
    if len(L) < n: raise LookupError(f"{len(L)} of {n} curves")
    return L[:n]


def get_density(c, W):
    y, my, _ = fit(*zip(*[(q, v) for v, q in c["left"] if v <= 4.5]), False)
    f = c["frame"]
    L = longest(c["lines"], 3, f)
    # The stops row is the one whose spacing times 3.32 matches the log exposure row, or the only one there is.
    ax = [(a, name) for name in ("low", "high") if (a := stops_axis(c[name], f))]
    ax = [(a, name) for a, name in ax if 5 < 1 / abs(a[0](1) - a[0](0)) < 17]
    if not ax: raise LookupError(f"no stops row, low {sorted(c['low'])[:12]} high {sorted(c['high'])[:12]}")
    (x, mx, nx), row = ax[0]
    end = min(a[-1, 0] for _, a in L) - 1
    L = sorted(L, key=lambda q: np.interp(end, q[1][:, 0], q[1][:, 1]))
    ids = dict(zip(("blue", "green", "red"), [a for _, a in L]))
    lo, hi = max(x(a[:, 0]).min() for _, a in L), min(x(a[:, 0]).max() for _, a in L)
    grid = np.arange(np.ceil(lo * 2 - 0.1) / 2, np.floor(hi * 2 + 0.1) / 2 + 0.01, 0.5)
    held = lambda q: np.clip(x(q), grid[0] if lo < grid[0] + 0.06 else lo, None)
    data = {k: sample(a, lambda q: x(q), y, np.clip(grid, lo + 1e-4, hi - 1e-4)) for k, a in ids.items()}
    return {"stops": grid.tolist(), "density": {k: data[k] for k in RGB}}, dict(miss=round(max(my, mx), 4), row=row, labels=nx, reach=[round(float(lo), 2), round(float(hi), 2)], hues=[hue(q[0]) for q in L])


def get_mtf(c, W):
    f = c["frame"]
    x, mx, _ = fit(*zip(*[(q, v) for v, q in c["low"] if v > 0]), True)
    y, my, _ = fit(*zip(*[(q, v) for v, q in c["left"] if v > 0]), True)
    L = longest(c["lines"], 3, f, 0.3)
    h = [hue(q[0]) for q in L]
    ids, d, gap = ({k: a for k, (_, a) in zip(h, L)}, 0, 99) if set(h) == set(RGB) else named(L, W, f)
    g = [v for v in MTF_X if all(x(a[:, 0]).min() * 0.999 <= v <= x(a[:, 0]).max() * 1.001 for a in ids.values())]
    at = np.clip(g, max(x(a[:, 0]).min() for a in ids.values()) * 1.0001, min(x(a[:, 0]).max() for a in ids.values()) * 0.9999)
    return {"cycles_per_mm": g, "percent": {k: [round(v, 1) for v in sample(ids[k], x, y, at)] for k in RGB}}, dict(miss=round(max(mx, my), 4), letters=d, clear_by=gap)


def get_grain(c, W):
    f = c["frame"]
    d, md, _ = fit(*zip(*[(q, v) for v, q in c["left"] if v <= 4.5]), False)
    s, ms, _ = fit(*zip(*[(q, v) for v, q in c["right"] if v in SIGMA]), True)
    row = [(v, q) for v, q in (c["low"] if len(c["low"]) >= 4 else c["high"])]
    x, mx, _ = fit(*zip(*[(q, v) for v, q in row]), False)
    if x(f[1]) < x(f[0]): raise LookupError("exposure axis runs backwards")
    L = longest(c["lines"], 6, f, 0.3)
    rise = lambda a: a[0, 1] - a[-1, 1]
    L = sorted(L, key=lambda q: -rise(q[1]))
    dens, sig = L[:3], L[3:6]
    end = min(a[-1, 0] for _, a in dens) - 1
    dens = sorted(dens, key=lambda q: np.interp(end, q[1][:, 0], q[1][:, 1]))
    D = dict(zip(("blue", "green", "red"), [a for _, a in dens]))
    h = [hue(q[0]) for q in sig]
    S, dist, gap = ({k: a for k, (_, a) in zip(h, sig)}, 0, 99) if set(h) == set(RGB) else named(sig, W, f)
    zero = x(f[0])
    X = lambda q: x(q) - zero
    lo, hi = max(X(a[:, 0]).min() for _, a in L), min(X(a[:, 0]).max() for _, a in L)
    g = np.round(np.arange(np.ceil(lo * 5 - 0.15) / 5, hi + 0.03, 0.2), 2)
    at = np.clip(g, lo + 1e-4, hi - 1e-4)
    return {"aperture_um": 48, "log_exposure": g.tolist(), "density": {k: sample(D[k], X, d, at) for k in RGB}, "sigma_d": {k: [round(v, 5) for v in sample(S[k], X, s, at)] for k in RGB}}, dict(miss=round(max(md, ms, mx), 4), letters=dist, clear_by=gap)


def get_spectral(c, W):
    f = c["frame"]
    x, mx, _ = fit(*zip(*[(q, v) for v, q in c["low"] if v >= 200]), False)
    left = c["left"]
    zero = [q for v, q in left if v == 0]
    left = [((-abs(v) if zero and q > zero[0] else v), q) for v, q in left if abs(v) <= 6]
    y, my, _ = fit(*zip(*[(q, v) for v, q in left]), False)
    L = [q for q in c["lines"] if np.ptp(q[1][:, 0]) > 0.14 * (f[1] - f[0])]
    def peak(a):
        k = x(a[:, 0]) > 400
        return float(x(a[k][np.argmin(a[k][:, 1]), 0])) if k.any() else 0.0
    def span(a): return x(a[:, 0]).min(), x(a[:, 0]).max()
    layers = dict(yellow_forming=(400, 500), magenta_forming=(520, 575), cyan_forming=(600, 690))
    got = {n: [a for _, a in L if lo <= peak(a) <= hi] for n, (lo, hi) in layers.items()}
    if any(not v for v in got.values()): raise LookupError(f"layers {[round(peak(a)) for _, a in L]}")
    got = {n: max(v, key=lambda a: np.ptp(a[:, 0])) for n, v in got.items()}
    lo, hi = min(span(a)[0] for a in got.values()), max(span(a)[1] for a in got.values())
    g = np.arange(np.ceil(lo / 5) * 5, hi + 0.01, 5)
    return {"nm": [int(v) for v in g], **{n: sample(got[n], x, y, g) for n in ("cyan_forming", "magenta_forming", "yellow_forming")}}, dict(miss=round(max(mx, my), 4), peaks=[round(peak(a)) for a in got.values()], unused=len(L) - 3)


def get_dye(c, W):
    f = c["frame"]
    x, mx, _ = fit(*zip(*[(q, v) for v, q in c["low"] if v >= 200]), False)
    left = c["left"]
    zero = [q for v, q in left if v == 0]
    left = [((-abs(v) if zero and q > zero[0] + 1 else v), q) for v, q in left]
    y, my, _ = fit(*zip(*[(q, v) for v, q in left]), False)
    L = [a for _, a in c["lines"] if np.ptp(a[:, 0]) > 0.35 * (f[1] - f[0])]
    def top(a, lo=400, hi=720):
        k = (x(a[:, 0]) >= lo) & (x(a[:, 0]) <= hi)
        i = np.argmin(a[k][:, 1])
        return float(y(a[k][i, 1])), float(x(a[k][i, 0]))
    ids = {}
    for n, (lo, hi) in dict(yellow=(430, 465), magenta=(525, 560), cyan=(640, 720)).items():
        m = [a for a in L if lo <= top(a)[1] <= hi and abs(top(a)[0] - 1) < 0.06]
        # At the yellow peak the minimum density can also reach 1.0. The yellow dye falls to nothing by 600 nm.
        m = sorted(m, key=lambda a: abs(np.interp(620 if n == "yellow" else 450, x(a[:, 0]), y(a[:, 1]))))
        if not m: raise LookupError(f"no {n} dye peaking at 1, tops {[(round(top(a)[0], 2), round(top(a)[1])) for a in L]}")
        ids[n] = m[0]
    rest = [a for a in L if not any(a is b for b in ids.values())]
    if len(rest) < 2: raise LookupError(f"{len(rest)} neutral and minimum curves")
    mean = lambda a: float(np.mean(np.interp(np.arange(420, 681, 10), x(a[:, 0]), y(a[:, 1]))))
    rest = sorted(rest, key=mean)
    ids |= {"minimum": rest[0], "neutral": rest[-1]}
    lo, hi = min(x(a[:, 0]).min() for a in ids.values()), max(x(a[:, 0]).max() for a in ids.values())
    g = np.arange(np.ceil(lo / 5) * 5, hi + 0.01, 5)
    return {"nm": [int(v) for v in g], **{n: sample(ids[n], x, y, g) for n in ("cyan", "magenta", "yellow", "neutral", "minimum")}}, dict(miss=round(max(mx, my), 4), peaks={n: [round(v, 3) if i == 0 else round(v) for i, v in enumerate(top(ids[n]))] for n in ("yellow", "magenta", "cyan")}, unused=len(rest) - 2)


if __name__ == "__main__":
    target = Path(sys.argv[1])
    target.mkdir(parents=True, exist_ok=True)
    for f in sys.argv[2:]:
        found, info = read(f)
        (target / f"{Path(f).stem}.json").write_text(json.dumps({"curves": found, "info": info}, default=float))
        print(Path(f).stem, *(f"{k}: {info.get(k, 'not found')}" for k in ("density", "mtf", "grain", "spectral", "dye")), sep="\n  ")
