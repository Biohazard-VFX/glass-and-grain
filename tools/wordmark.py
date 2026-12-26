#!/usr/bin/env python3
"""Draws the wordmark from Archivo's heaviest, widest italic. Needs fonttools and brotli.

    python3 tools/wordmark.py > src/components/wordmark.svg
"""
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

FONT = "node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-italic.woff2"
font = instantiateVariableFont(TTFont(FONT), {"wght": 900, "wdth": 125})
glyphs, names = font.getGlyphSet(), font.getBestCmap()
CAP = font["OS/2"].sCapHeight


def word(text, x, size=1.0, rise=0.0, track=-62.0):
    """Path data for a word, and where each letter starts and ends."""
    out, spans = [], []
    for c in text:
        name = names[ord(c)]
        pen, box = SVGPathPen(glyphs, lambda v: f"{v:.1f}".rstrip("0").rstrip(".")), BoundsPen(glyphs)
        glyphs[name].draw(box)
        glyphs[name].draw(TransformPen(pen, (size, 0, 0, -size, x, CAP - rise)))
        out.append(pen.getCommands())
        spans.append((x + box.bounds[0] * size, x + box.bounds[2] * size))
        x += (glyphs[name].width + track) * size
    return out, spans, x


glass, a, x = word("GLASS", 0)
small, _, x = word("AND", x + 34, 0.23, CAP * 0.33, -14)
grain, b, x = word("GRAIN", x + 2)
centre = lambda span, shift=0.0: (span[0] + span[1]) / 2 + shift
dots = [(centre(a[3]), 0.5), (centre(a[4]), 0.5), (centre(b[1], -30), 0.56), (centre(b[4]), 0.5)]
left, right = a[0][0], b[4][1]
pad = 14
print(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{left - pad:.0f} {-pad} {right - left + 2 * pad:.0f} {CAP + 2 * pad}" role="img" aria-label="Glass and Grain">')
print('<mask id="wm" maskUnits="userSpaceOnUse" x="-100" y="-100" width="12000" height="1200"><path fill="#fff" d="M-100-100h12000v1200H-100z"/>' + "".join(f'<circle cx="{x:.0f}" cy="{CAP * y:.0f}" r="21"/>' for x, y in dots) + "</mask>")
print('<g fill="currentColor" mask="url(#wm)">' + "".join(f'<path d="{d}"/>' for d in glass + small + grain) + "</g></svg>")
