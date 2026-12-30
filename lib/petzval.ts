/** Documents Petzval opens as they are: petzval.lens/1 and petzval.grain/1. */
import { axialBlur, build, positions } from "./optics";
import type { CatalogDesign } from "./load";
import type { Design, Film } from "./schema";

const round = (v: number, digits = 7) => Number(v.toPrecision(digits));
const SITE = "https://glassandgrain.dev";

/** Patents don't print coatings. This is the usual one for the year. */
export function coating(year: number) {
  if (year < 1940) return undefined;
  return { type: "preset", name: year < 1970 ? "single-mgf2" : year < 1995 ? "multicoat-1970s" : "broadband-modern" };
}

/** Real designs in the catalog blur by less than 0.8 thousandths of their focal length. Misprinted ones reach 8. */
const SHARP = 0.002;
/** Whether the printed table comes to a focus, at every zoom position, so that Petzval can simulate the lens. */
export const petzvalCompatible = (d: Design) => positions(d).every((p) => axialBlur(build(p), p) < SHARP);

/** Petzval holds a lens still, so a zoom gets a file for each printed position. The first has the plain name. */
export const petzvalFiles = (d: CatalogDesign) =>
  positions(d).map((p, i) => ({
    key: i ? `${d.id}.${Math.round(p.focal_mm)}mm` : d.id,
    focal: p.focal_mm,
    doc: petzvalLens(d.zoom ? { ...p, name: `${d.name} at ${Math.round(p.focal_mm)} mm` } : p),
  }));

export function petzvalLens(d: Design & { id?: string }) {
  const surfaces = build(d);
  const film = coating(d.year);
  return {
    format: "petzval.lens/1",
    name: d.name,
    evidence: "patent",
    focal_mm: d.focal_mm,
    f_number: d.f_number,
    use: d.use,
    brand: d.maker,
    year: d.year,
    source: `${d.patent.number}, ${d.patent.example}. ${Object.values(d.sources)[0].url}`,
    imported_from: `${SITE}/designs/${d.id}`,
    notes: `${film ? `Coating is assumed from the year: ${film.name}.` : "Uncoated, as was usual that year."} ${d.surfaces.every((s) => s.diameter) ? "Clear radii are the ones the patent prints." : "Clear radii are worked out, not printed."} The iris is round because the patent gives no blade count.`,
    surfaces: surfaces.map((s, i) => {
      const air = !s.stop && !(s.glass && i > 0 && surfaces[i - 1].glass);
      return {
        shape: s.stop ? "stop" : s.radius === null ? "flat" : s.even ? "asphere" : "sphere",
        thickness: round(s.thickness),
        semi: round(s.semi),
        ...(s.radius !== null && { radius: round(s.radius) }),
        ...(s.conic && { conic: s.conic }),
        ...(s.even && { even: s.even.map((a) => round(a)) }),
        ...(s.glass && { glass: { nd: round(s.glass.nd), vd: round(s.glass.vd, 5) } }),
        ...(film && air && { coating: film }),
      };
    }),
  };
}

/** Bessel function of the first kind, order one. Numerical Recipes' rational fit. */
function j1(x: number) {
  const a = Math.abs(x);
  if (a < 8) {
    const y = x * x;
    return (
      (x * (72362614232 + y * (-7895059235 + y * (242396853.1 + y * (-2972611.439 + y * (15704.4826 + y * -30.16036606)))))) /
      (144725228442 + y * (2300535178 + y * (18583304.74 + y * (99447.43394 + y * (376.9991397 + y)))))
    );
  }
  const z = 8 / a;
  const y = z * z;
  const p = 1 + y * (0.00183105 + y * (-0.00003516396496 + y * (0.000002457520174 + y * -0.000000240337019)));
  const q = 0.04687499995 + y * (-0.0002002690873 + y * (0.000008449199096 + y * (-0.00000088228987 + y * 0.000000105787412)));
  const t = a - 2.356194491;
  return Math.sign(x) * Math.sqrt(0.636619772 / a) * (Math.cos(t) * p - z * Math.sin(t) * q);
}

/** Power a round aperture or clump of this diameter passes, by frequency. */
const disc = (f: number, d: number) => (f * d < 1e-9 ? 1 : ((2 * j1(Math.PI * d * f)) / (Math.PI * d * f)) ** 2);
/** The assumed scanner passes 35 percent at 82 cycles per mm. */
const scanner = (f: number) => Math.exp(-Math.log(1 / 0.35) * (f / 82.2) ** 2) ** 2;
const sinc = (x: number) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));

function interpolate(x: number, xs: number[], ys: number[]) {
  if (x <= xs[0]) return ys[0];
  const i = xs.findIndex((v) => v >= x);
  if (i < 0) return ys.at(-1)!;
  return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
}

/** The points a chart has a line for. Past its ends, interpolate holds the last one. */
function drawn(x: number[], y: (number | null)[]): [number[], number[]] {
  const at = x.flatMap((_, i) => (y[i] === null ? [] : [i]));
  return [at.map((i) => x[i]), at.map((i) => y[i]!)];
}

/** Micrometers. Kodak's sheets name this one wherever they name any. */
const USUAL_APERTURE = 48;
const PIXEL = 0.006084;
const WIDTH = 24.9;

/** Noise power a scanned pixel keeps over what the 48 um measuring aperture kept. */
function gain(clump: number, aperture: number) {
  const reach = 6 / PIXEL;
  const n = 300;
  const step = reach / n;
  let kept = 0;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const weight = (i ? 2 : 1) * (j ? 2 : 1);
      const f = Math.hypot(i, j) * step;
      kept += weight * disc(f, clump) * scanner(f) * sinc(i * step * PIXEL) ** 2 * sinc(j * step * PIXEL) ** 2;
    }
  kept *= step * step;
  let measured = 0;
  for (let k = 1; k <= 20000; k++) {
    const f = (k * 1500) / 20000;
    measured += disc(f, clump) * disc(f, aperture) * 2 * Math.PI * f * (1500 / 20000);
  }
  return Math.sqrt(kept / measured);
}

export const STOPS = Array.from({ length: 41 }, (_, i) => i / 2 - 12);
const CYCLES = [...Array.from({ length: 16 }, (_, i) => i * 2.5), ...Array.from({ length: 17 }, (_, i) => 40 + i * 5), ...Array.from({ length: 12 }, (_, i) => 130 + i * 15)];

/** Turns granularity, which is measured in density, into grain in scene light. */
export function petzvalGrain(f: Film) {
  if (!f.granularity || !f.characteristic) return undefined;
  const { log_exposure: x, density, sigma_d, aperture_um } = f.granularity;
  if ("visual" in density || "visual" in sigma_d) return undefined;
  const { stops, density: chart } = f.characteristic;
  const channels = (["red", "green", "blue"] as const).map((c) => {
    const [dx, printed] = drawn(x, density[c]);
    const d = printed.map((_, i, all) => Math.max(...all.slice(0, i + 1)));
    const [sx, s] = drawn(x, sigma_d[c]);
    // The two charts share a density scale. Middle grey ties them together.
    const grey = chart[c][stops.indexOf(0)]!;
    const above = d.findIndex((v) => v >= grey);
    const middle = dx[above - 1] + ((dx[above] - dx[above - 1]) * (grey - d[above - 1])) / (d[above] - d[above - 1]);
    const gamma = (interpolate(middle + 0.9, dx, d) - interpolate(middle - 0.3, dx, d)) / 1.2;
    const clump = 0.007 * Math.min(1.7, Math.max(0.6, Math.sqrt(interpolate(middle, sx, s) / 0.0081)));
    const up = gain(clump, (aperture_um === "unknown" ? USUAL_APERTURE : aperture_um) / 1000);
    const strength = STOPS.map((stop) => {
      const at = middle + stop * Math.log10(2);
      const seen = 10 ** ((interpolate(at, dx, d) - grey) / gamma);
      return round(((Math.LN10 * interpolate(at, sx, s) * up) / gamma) * Math.max(2 ** stop, seen), 5);
    });
    return { strength, texture: CYCLES.map((v) => (v < 290 ? round(disc(v, clump) * scanner(v), 5) : 0)) };
  });
  const none = CYCLES.map(() => 0);
  const [red, green, blue] = channels;
  return {
    format: "petzval.grain/1",
    name: `${f.maker === "kodak" ? "Kodak " : ""}${f.name}`,
    kind: "film",
    exposure_index: Math.max(f.exposure_index?.daylight ?? 0, f.exposure_index?.tungsten ?? 0),
    width_mm: WIDTH,
    pitch_um: PIXEL * 1000,
    gamut: "acescg",
    source: `${f.sources[f.evidence.granularity.source!].title}. ${SITE}/films/${f.id}`,
    notes:
      `Strength comes from the maker's granularity and density curves, ${aperture_um === "unknown" ? `which don't state their measuring aperture. Kodak's usual ${USUAL_APERTURE} um is assumed` : `measured through a ${aperture_um} um aperture`}. ` +
      "Clump size is an assumption: 7 um at a granularity of 8.1, growing with its square root. The scanner is assumed to pass 35 percent at 82 cycles per mm. The three layers are taken as independent. " +
      `The curves stay under their maker's terms, not the MIT License: ${SITE}/terms/`,
    stops: STOPS,
    strength: { red: red.strength, green: green.strength, blue: blue.strength },
    cycles_per_mm: CYCLES,
    texture: { red: red.texture, green: green.texture, blue: blue.texture, red_green: none, green_blue: none, red_blue: none },
  };
}
