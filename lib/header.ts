/** Writes the catalog as one C header, for tools that want no parser, files or network. */
import type { Catalog } from "./load";
import { darkest, pieces, signalFrom } from "./curve";
import { petzvalFiles, petzvalGrain } from "./petzval";

const text = (s: string | undefined) => (s === undefined ? "0" : `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[^\x20-\x7e]/g, (c) => [...new TextEncoder().encode(c)].map((b) => `\\${b.toString(8).padStart(3, "0")}`).join(""))}"`);
/** Compilers limit the length of one literal, so long text is split into pieces the compiler joins. */
const long = (s: string) => (s.match(/[\s\S]{1,900}/g) ?? []).map((p) => `\n    ${text(p)}`).join("");
const num = (v: number | undefined) => String(v ?? 0);

export function header(c: Catalog, version: string) {
  const modes = c.cameras.flatMap((r) => r.modes.map((m) => `  {${text(m.id)}, ${text(m.name)}, ${m.photosites.join(", ")}, ${m.width_mm}, ${m.height_mm}, ${num(m.max_fps)}, ${m.squeeze ?? 1}}`));
  let at = 0;
  const cameras = c.cameras.map((r) => {
    const line = `  {${text(r.id)}, ${text(c.makers[r.maker].name)}, ${text(r.name)}, ${r.sensor.width_mm}, ${r.sensor.height_mm}, ${num(r.sensor.pitch_um)}, ${text(r.colour?.[0])}, gg_mode_table + ${at}, ${r.modes.length}}`;
    at += r.modes.length;
    return line;
  });
  const lenses = c.lenses.flatMap((s) => s.lenses.map((l) => `  {${text(`${s.id}/${l.id}`)}, ${text(c.makers[s.maker].name)}, ${text(`${s.name} ${l.name}`)}, ${l.focal_mm}, ${num(l.focal_tele_mm)}, ${num(l.t_stop)}, ${num(l.close_focus_mm)}, ${num(l.entrance_pupil_mm)}, ${num(l.image_circle_mm ?? s.image_circle_mm)}, ${s.squeeze}, ${num(s.covered_area_mm?.[0])}, ${num(s.covered_area_mm?.[1])}, ${text(l.petzval_design)}}`));
  const designs = c.designs.map((r) => {
    const doc = r.petzval_compatible && JSON.stringify(petzvalFiles(r)[0].doc);
    return `  {${text(r.id)}, ${text(c.makers[r.maker].name)}, ${text(r.name)}, ${text(r.resembles)}, ${r.focal_mm}, ${r.f_number}, ${r.year},${doc ? long(doc) : " 0"}, ${doc ? new TextEncoder().encode(doc).length : 0}}`;
  });
  const films = c.films.map((r) => {
    const grain = petzvalGrain(r);
    const doc = grain && JSON.stringify(grain);
    return `  {${text(r.id)}, ${text(c.makers[r.maker].name)}, ${text(r.name)}, ${Math.max(r.exposure_index?.daylight ?? 0, r.exposure_index?.tungsten ?? 0)}, ${num(r.balance_k)},${doc ? long(doc) : " 0"}, ${doc ? new TextEncoder().encode(doc).length : 0}}`;
  });
  const LOWEST = "-1e300";
  const parts: string[] = [];
  const colours = c.colour.map((r) => {
    const { gamut: g, curve: k } = r;
    const own = pieces(k);
    const first = parts.length;
    for (const p of own) {
      const [gain, offset] = p.kind === "line" ? [1, 0] : [p.gain, p.offset];
      parts.push(`  {GG_${p.kind.toUpperCase()}, ${p.from ?? LOWEST}, ${signalFrom(p) ?? LOWEST}, ${p.slope}, ${gain}, ${offset}, ${p.kind === "power" ? p.power : 1}, ${p.lift}}`);
    }
    const plain = "pieces" in k ? Array(7).fill("NAN") : [k.cut, k.slope, k.gain, k.offset, k.lift, k.linear_slope, k.linear_lift];
    return `  {${text(r.id)}, ${text(r.name)}, {${[g.red, g.green, g.blue, g.white].map((p) => `{${p.join(", ")}}`).join(", ")}}, ${plain.join(", ")}, ${darkest(k) ?? LOWEST}, gg_piece_table + ${first}, ${own.length}}`;
  });
  const table = (type: string, name: string, list: string[]) => `static const ${type} gg_${name}_table[] = {\n${list.join(",\n")}\n};\n`;
  const finder = (type: string, name: string, plural: string) => `const ${type} *gg_${plural}(int *count) { if (count) *count = (int)(sizeof gg_${name}_table / sizeof *gg_${name}_table); return gg_${name}_table; }
const ${type} *gg_find_${name}(const char *id) { int n, i; const ${type} *t = gg_${plural}(&n); for (i = 0; i < n; i++) if (!strcmp(t[i].id, id)) return t + i; return 0; }
`;
  return `/* Glass and Grain ${version}. https://glassandgrain.dev
   MIT License. Copyright (c) 2026 Biohazard VFX.
   gg_film.petzval is worked out from makers' curves, which stay under their terms: https://glassandgrain.dev/terms/

   Cameras, lenses and film as plain C tables. In one source file:

       #define GLASS_AND_GRAIN_IMPLEMENTATION
       #include "glass_and_grain.h"

   Lengths are in millimetres. A number that isn't known is 0 and text that isn't known is null.
   gg_design.petzval and gg_film.petzval are whole petzval.lens/1 and petzval.grain/1 documents.
   A zoom has its shortest focal length here. Files for its other positions are on the page of its record.
   Where each value came from is on the page of its record: https://glassandgrain.dev */
#ifndef GLASS_AND_GRAIN_H
#define GLASS_AND_GRAIN_H
#include <stddef.h>
#ifdef __cplusplus
extern "C" {
#endif

#define GG_VERSION ${text(version)}

typedef struct { const char *id, *name; int photosites_x, photosites_y; double width_mm, height_mm, max_fps, squeeze; } gg_mode;
typedef struct { const char *id, *maker, *name; double width_mm, height_mm, pitch_um; const char *colour; const gg_mode *modes; int mode_count; } gg_camera;
/* entrance_pupil_mm is measured forward from the image plane, focused at infinity.
   covered_width_mm and covered_height_mm are set when the maker gives an area and no image circle.
   petzval_design is the gg_design Petzval can simulate this lens with. Most lenses have none. */
typedef struct { const char *id, *maker, *name; double focal_mm, focal_tele_mm, t_stop, close_focus_mm, entrance_pupil_mm, image_circle_mm, squeeze, covered_width_mm, covered_height_mm; const char *petzval_design; } gg_lens;
/* A prescription from a patent. resembles names the lens it is believed to describe.
   petzval is null when the printed table does not come to a focus. */
typedef struct { const char *id, *maker, *name, *resembles; double focal_mm, f_number; int year; const char *petzval; size_t petzval_length; } gg_design;
typedef struct { const char *id, *maker, *name; double exposure_index, balance_k; const char *petzval; size_t petzval_length; } gg_film;
/* One stretch of a log curve, from the scene linear value from up to the next piece.
   With v = gain * x + offset, the signal is slope * v + lift for GG_LINE,
   slope * log10(v) + lift for GG_LOG and slope * pow(v, power) + lift for GG_POWER.
   from_signal is where the piece starts when going back to scene linear. */
typedef enum { GG_LINE, GG_LOG, GG_POWER } gg_piece_kind;
typedef struct { gg_piece_kind kind; double from, from_signal, slope, gain, offset, power, lift; } gg_piece;
/* primaries holds red, green, blue and white as CIE xy.
   Every curve has pieces, dark to bright. cut to linear_lift repeat them for a curve that is one log
   and one line, and are NaN for any other. darkest is the lowest scene linear value the curve can hold. */
typedef struct { const char *id, *name; double primaries[4][2], cut, slope, gain, offset, lift, linear_slope, linear_lift, darkest; const gg_piece *pieces; int piece_count; } gg_colour;

const gg_camera *gg_cameras(int *count);
const gg_lens *gg_lenses(int *count);
const gg_design *gg_designs(int *count);
const gg_film *gg_films(int *count);
const gg_colour *gg_colours(int *count);

/* Each returns null when there is no such id. */
const gg_camera *gg_find_camera(const char *id);
const gg_mode *gg_find_mode(const gg_camera *camera, const char *id);
const gg_lens *gg_find_lens(const char *id);
const gg_design *gg_find_design(const char *id);
const gg_film *gg_find_film(const char *id);
const gg_colour *gg_find_colour(const char *id);

/* Scene linear, with middle grey at 0.18, to the camera's log signal, and back.
   Signal is the code value over the highest code, not scaled to video levels. Nothing is clipped,
   except that values below darkest are held there. */
double gg_encode(const gg_colour *colour, double linear);
double gg_decode(const gg_colour *colour, double signal);

#ifdef __cplusplus
}
#endif
#endif

#ifdef GLASS_AND_GRAIN_IMPLEMENTATION
#undef GLASS_AND_GRAIN_IMPLEMENTATION
#include <math.h>
#include <string.h>

${table("gg_mode", "mode", modes)}
${table("gg_camera", "camera", cameras)}
${table("gg_lens", "lens", lenses)}
${table("gg_design", "design", designs)}
${table("gg_film", "film", films)}
${table("gg_piece", "piece", parts)}
${table("gg_colour", "colour", colours)}
${finder("gg_camera", "camera", "cameras")}${finder("gg_lens", "lens", "lenses")}${finder("gg_design", "design", "designs")}${finder("gg_film", "film", "films")}${finder("gg_colour", "colour", "colours")}
const gg_mode *gg_find_mode(const gg_camera *camera, const char *id) {
    int i;
    for (i = 0; camera && i < camera->mode_count; i++) if (!strcmp(camera->modes[i].id, id)) return camera->modes + i;
    return 0;
}

double gg_encode(const gg_colour *c, double x) {
    const gg_piece *p = c->pieces + c->piece_count - 1;
    double v;
    if (x < c->darkest) x = c->darkest;
    while (p > c->pieces && x < p->from) p--;
    v = p->gain * x + p->offset;
    return p->slope * (p->kind == GG_LOG ? log10(v) : p->kind == GG_POWER ? pow(v > 0 ? v : 0, p->power) : v) + p->lift;
}

double gg_decode(const gg_colour *c, double y) {
    const gg_piece *p = c->pieces + c->piece_count - 1;
    double v;
    while (p > c->pieces && y < p->from_signal) p--;
    v = (y - p->lift) / p->slope;
    v = p->kind == GG_LOG ? pow(10.0, v) : p->kind == GG_POWER ? pow(v > 0 ? v : 0, 1 / p->power) : v;
    return (v - p->offset) / p->gain;
}
#endif
`;
}
