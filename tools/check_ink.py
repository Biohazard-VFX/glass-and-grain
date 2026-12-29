#!/usr/bin/env python3
"""Check curves read off a chart against the ink on the page. Needs NumPy and poppler.

    python3 tools/check_ink.py <charts.json>

The page is rendered at 400 dpi, apart from whatever read the curve, and every value is put back on it through the
ticks it was calibrated on. A value with no ink within 2 pixels is a gap if its curve has ink on both sides, as
between the dashes of a line. Otherwise it is off the line, and the reading is wrong.

A printed line is thick enough to hide a scale that is a few percent off. So each curve also gets its drift: how far
its values sit from the middle of the line, as a median in pixels. More than 3 fails.

    {"charts": [{"id": "kodak/5293", "file": "5293.pdf", "page": 3, "grid": [10, 20],
      "curves": [{"name": "blue", "v": [106.5, null]}],
      "cal": {"x": [[10, 426.4], [20, 445.7]], "y": [[100, 113.1], [50, 128.9]], "x_scale": "log", "y_scale": "log"}}]}

`cal` pairs a value with the position of its drawn tick or grid line, in points from the top left of the cropped page.
Use the ticks, never the middle of the printed numbers: those sit up to a few points off. Ink can't show that a tick
was given the wrong number, so check those by eye. One even scale is fitted through all ticks, because makers draw
single ticks a little off. Set `"uneven": true` in `cal` where the grid itself is uneven, to go from tick to tick.
"""
import json
import subprocess
import sys

import numpy as np

SCALE = 400 / 72


def render(pdf, page):
    raw = subprocess.run(["pdftoppm", "-r", "400", "-f", str(page), "-l", str(page), "-singlefile", "-cropbox", pdf], capture_output=True, check=True).stdout
    _, size, _, pixels = raw.split(b"\n", 3)
    w, h = map(int, size.split())
    # The darkest channel, so that yellow lines count.
    return np.frombuffer(pixels, np.uint8, w * h * 3).reshape(h, w, 3).min(2) < 215


def axis(ticks, scale, uneven):
    turn = np.log10 if scale == "log" else float
    v, p = np.array(sorted((turn(v), p) for v, p in ticks)).T

    fit = np.polyfit(v, p, 1)

    def place(value):
        q = turn(value)
        if not uneven:
            return float(np.polyval(fit, q)) * SCALE
        i = int(np.clip(np.searchsorted(v, q), 1, len(v) - 1))
        return (p[i - 1] + (q - v[i - 1]) * (p[i] - p[i - 1]) / (v[i] - v[i - 1])) * SCALE

    return place


def inked(page, x, y, reach):
    x, y = round(x), round(y)
    return bool(page[max(0, y - reach) : y + reach + 1, max(0, x) : x + 1].any())


def drift(page, x, y):
    """Pixels from the middle of the line to a value, down the page. None where the line is steep or touches another."""
    column = page[:, round(x)]
    ink = np.flatnonzero(column[max(0, round(y) - 12) : round(y) + 13]) + max(0, round(y) - 12)
    if not len(ink):
        return None
    top = bottom = int(ink[np.abs(ink - y).argmin()])
    while column[top - 1]:
        top -= 1
    while column[bottom + 1]:
        bottom += 1
    return y - (top + bottom + 1) / 2 if bottom - top < 12 else None


def check(chart, page):
    cal = chart["cal"]
    x_of, y_of = (axis(cal[k], cal[f"{k}_scale"], cal.get("uneven")) for k in "xy")
    hits, gaps, off, drifts = 0, 0, [], {}
    for curve in chart["curves"]:
        points = sorted((x_of(g), y_of(v), g) for g, v in zip(chart["grid"], curve["v"]) if v is not None)
        xs, ys = [p[0] for p in points], [p[1] for p in points]

        def side(x, step):
            near = [x + step * i for i in range(1, 26) if xs[0] <= x + step * i <= xs[-1]]
            return not near or any(inked(page, n, np.interp(n, xs, ys), 3) for n in near)

        found = [d for x, y, _ in points if (d := drift(page, x, y)) is not None]
        if len(found) >= 5:
            drifts[curve["name"]] = float(np.median(found))
        for x, y, g in points:
            if inked(page, x, y, 2):
                hits += 1
            elif side(x, -1) and side(x, 1):
                gaps += 1
            else:
                off.append(f"{curve['name']} at {g}")
    return hits, gaps, off, drifts


if __name__ == "__main__":
    wrong = 0
    for chart in json.load(open(sys.argv[1]))["charts"]:
        hits, gaps, off, drifts = check(chart, render(chart["file"], chart["page"]))
        late = [f"{name} drifts {d:+.1f} px" for name, d in drifts.items() if abs(d) > 3]
        wrong += len(off) + len(late)
        print(f"{chart['id']} page {chart['page']}: {hits} on the line, {gaps} in gaps, {len(off)} off", *late, *off[:8], sep="  ")
    sys.exit(bool(wrong))
