/** Paraxial and real ray tracing, enough to check a prescription and draw it. */
import type { Design } from "./schema";

const LINE = { d: 587.5618, e: 546.074, F: 486.1327, C: 656.2725, "F'": 479.9914, "C'": 643.8469 };
const inverse = (nm: number) => 1 / (nm * nm);

export interface Glass { nd: number; vd: number }
export interface Surface {
  radius: number | null;
  thickness: number;
  glass?: Glass;
  stop?: boolean;
  semi: number;
  even?: number[];
  conic?: number;
}

/** Two-term Cauchy fit through an index and an Abbe number. */
function cauchy(n: number, v: number, line: "d" | "e") {
  const [at, blue, red] = line === "d" ? [LINE.d, LINE.F, LINE.C] : [LINE.e, LINE["F'"], LINE["C'"]];
  const b = (n - 1) / v / (inverse(blue) - inverse(red));
  return { a: n - b * inverse(at), b };
}

/** Index and Abbe number at the d line, whichever line they were printed for. */
export function atD(n: number, v: number, line: "d" | "e"): Glass {
  if (line === "d") return { nd: n, vd: v };
  const { a, b } = cauchy(n, v, line);
  const at = (nm: number) => a + b * inverse(nm);
  return { nd: at(LINE.d), vd: (at(LINE.d) - 1) / (at(LINE.F) - at(LINE.C)) };
}

export function indexAt(glass: Glass | undefined, nm: number) {
  if (!glass) return 1;
  const { a, b } = cauchy(glass.nd, glass.vd, "d");
  return a + b * inverse(nm);
}

interface Paraxial { y: number; u: number }
/** Heights at every surface and the final slope of one paraxial ray. */
function paraxial(s: Surface[], start: Paraxial, nm = LINE.d) {
  let { y, u } = start;
  let n = 1;
  const heights: number[] = [];
  for (const [i, f] of s.entries()) {
    heights.push(y);
    const next = f.stop ? n : indexAt(f.glass, nm);
    u = (n * u - (f.radius ? (y * (next - n)) / f.radius : 0)) / next;
    n = next;
    if (i < s.length - 1) y += u * f.thickness;
  }
  return { heights, y, u };
}

export function firstOrder(s: Surface[]) {
  const ray = paraxial(s, { y: 1, u: 0 });
  return { focal: -1 / ray.u, back: -ray.y / ray.u };
}

/**
 * How sharply a point on the axis comes to a focus at full aperture: the rms radius of the spot at its
 * best focus, over the focal length. A misprinted table can pass every first-order check and still fail here.
 */
export function axialBlur(s: Surface[], d: Pick<Design, "focal_mm" | "f_number">) {
  const open = s.map((f) => ({ ...f, semi: Infinity }));
  const rays = Array.from({ length: 19 }, (_, i) => {
    const h = ((i + 1) / 20) * (d.focal_mm / d.f_number / 2);
    const r = trace(open, [0, h, 0], [0, 0, 1]);
    if (!r) return undefined;
    const [, y, z] = r.path.at(-1)!;
    const slope = r.along[1] / r.along[2];
    // Each ring of the aperture carries light in proportion to its height.
    return { weight: h, y: y - slope * z, slope };
  });
  if (rays.some((r) => !r)) return Infinity;
  const sum = (f: (r: { weight: number; y: number; slope: number }) => number) => rays.reduce((a, r) => a + r!.weight * f(r!), 0);
  const [yy, ys, ss] = [sum((r) => r.y ** 2), sum((r) => r.y * r.slope), sum((r) => r.slope ** 2)];
  return Math.sqrt(Math.max(0, yy - ys ** 2 / ss) / sum(() => 1)) / d.focal_mm;
}

const sag = (f: Surface, h: number) => {
  let z = 0;
  if (f.radius) z = (h * h) / f.radius / (1 + Math.sqrt(Math.max(0, 1 - ((1 + (f.conic ?? 0)) * h * h) / f.radius ** 2)));
  f.even?.forEach((a, i) => (z += a * h ** (4 + 2 * i)));
  return z;
};

/** How far from the axis a surface extends. A sphere ends at its radius. A conic can go further, or never end. */
const extent = (f: Surface) => (f.radius && (f.conic ?? 0) > -1 ? Math.abs(f.radius) / Math.sqrt(1 + (f.conic ?? 0)) : Infinity);

/** How steeply a surface leans at a height. */
const lean = (f: Surface, h: number) => (sag(f, h + 1e-5) - sag(f, h - 1e-5)) / 2e-5;

/** One position of a zoom. It remembers the others, since they share its glass. */
type Position = Design & { whole?: Design };

/** A zoom at one of its printed positions, as a design of its own. */
export function zoomed(d: Design, position: number): Position {
  const p = d.zoom![position];
  return {
    ...d,
    focal_mm: Number(((p.focal * d.focal_mm) / d.printed.focal).toPrecision(8)),
    f_number: p.f_number,
    field_deg: p.field_deg,
    printed: { ...d.printed, focal: p.focal },
    stop: { ...d.stop, fraction: p.stop_fraction ?? d.stop.fraction },
    surfaces: d.surfaces.map((s, i) => ({ ...s, thickness: p.gaps.find((g) => g.after === i + 1)?.thickness ?? s.thickness })),
    zoom: undefined,
    whole: d,
  };
}

/** One design for a prime, or one for each printed position of a zoom. */
export const positions = (d: Design): Position[] => d.zoom?.map((_, i) => zoomed(d, i)) ?? [d];

/** The printed table in millimetres, with its stop in place and clear radii worked out where they aren't printed. */
export function build(d: Position): Surface[] {
  const s = estimate(d);
  // What the patent prints beats what we work out. The stop stays as wide as the f-number needs.
  const printed = d.surfaces.map((p) => p.diameter && (p.diameter * d.focal_mm) / d.printed.focal / 2);
  s.filter((f) => !f.stop).forEach((f, i) => printed[i] && (f.semi = printed[i]));
  return s;
}

function estimate(d: Position): Surface[] {
  const s = place(d);
  const zoom = d.zoom ? d : d.whole;
  if (!zoom) {
    apertures(s, d);
    return s;
  }
  // The same glass serves every position, so it has to be big enough for all of them and still fit between its neighbours.
  const all = positions(zoom).map((p) => ({ p, s: place(p) }));
  for (const q of all) apertures(q.s, q.p);
  const stop = s.findIndex((f) => f.stop);
  const share = (pick: (...a: number[]) => number) =>
    all[0].s.map((_, i) => pick(...all.map((q) => q.s[i].semi))).forEach((semi, i) => i !== stop && all.forEach((q) => (q.s[i].semi = semi)));
  share(Math.max);
  for (const q of all) fit(q.s, q.p);
  share(Math.min);
  apertures(s, d);
  s.forEach((f, i) => i !== stop && (f.semi = all[0].s[i].semi));
  return s;
}

function place(d: Design): Surface[] {
  const k = d.focal_mm / d.printed.focal;
  const s: Surface[] = [];
  d.surfaces.forEach((p, i) => {
    const t = (p.thickness ?? 0) * k;
    const here = i + 1 === d.stop.after;
    s.push({
      radius: p.radius === null ? null : p.radius * k,
      thickness: here ? t * d.stop.fraction : t,
      semi: 0,
      ...(p.n && { glass: atD(p.n, p.v!, d.printed.line) }),
      ...(p.even && { even: p.even.map((a, j) => a / k ** (3 + 2 * j)) }),
      ...(p.conic && { conic: p.conic }),
    });
    if (here) s.push({ radius: null, thickness: t * (1 - d.stop.fraction), semi: 0, stop: true });
  });
  s.at(-1)!.thickness = firstOrder(s).back;
  return s;
}

/**
 * Patents rarely print clear radii. Each surface is made large enough for the full cone on axis, and
 * for the middle and part of the cone at the edge of the field, as far as the glass allows.
 */
function apertures(s: Surface[], d: Design) {
  const marginal = paraxial(s, { y: d.focal_mm / d.f_number / 2, u: 0 }).heights.map(Math.abs);
  const stop = s.findIndex((f) => f.stop);
  const edge = sweep(s, (d.field_deg / 2) * (Math.PI / 180)).at(-1)!.ray.path.map((p) => Math.abs(p[1]));
  s.forEach((f, i) => {
    const axis = marginal[i] * 1.02;
    f.semi = i === stop ? marginal[i] : Math.max(axis, edge[i] + 0.6 * marginal[i]);
    if (f.radius) f.semi = Math.min(f.semi, Math.max(extent(f) * 0.98, axis));
  });
  fit(s, d);
}

/** Glass can't have a negative edge, and the two sides of an air space can't cross. */
function fit(s: Surface[], d: Design) {
  const marginal = paraxial(s, { y: d.focal_mm / d.f_number / 2, u: 0 }).heights.map(Math.abs);
  s.forEach((f, i) => {
    const g = s[i + 1];
    if (!g) return;
    const gap = (h: number) => f.thickness - sag(f, Math.min(h, f.semi)) + sag(g, Math.min(h, g.semi));
    const least = Math.max(marginal[i], marginal[i + 1]);
    let h = Math.max(f.semi, g.semi);
    while (h > least && gap(h) < (f.glass ? 0.002 * d.focal_mm : 0)) h *= 0.995;
    if (!f.stop) f.semi = Math.min(f.semi, h);
    if (!g.stop) g.semi = Math.min(g.semi, h);
  });
  s.forEach((f) => (f.semi = Number(f.semi.toPrecision(5))));
}

export type Vector = [x: number, y: number, z: number];
/** Follows one ray through the lens. Returns where it crossed each surface, or null if it was lost. */
export function trace(s: Surface[], from: Vector, along: Vector, nm = LINE.d): { path: Vector[]; along: Vector } | null {
  let [x, y, z] = from;
  let [dx, dy, dz] = along;
  let [n, at] = [1, 0];
  const path: Vector[] = [];
  for (const f of s) {
    let t = (at - z) / dz;
    for (let k = 0; k < 30; k++) {
      const h = Math.hypot(x + dx * t, y + dy * t);
      const outward = h ? ((x + dx * t) * dx + (y + dy * t) * dy) / h : 0;
      const step = (z + dz * t - at - sag(f, h)) / (dz - lean(f, h) * outward);
      t -= step;
      if (Math.abs(step) < 1e-10) break;
    }
    [x, y, z] = [x + dx * t, y + dy * t, z + dz * t];
    const h = Math.hypot(x, y);
    if (!Number.isFinite(z) || h > f.semi * 1.0001) return null;
    path.push([x, y, z]);
    if (!f.stop) {
      const slope = lean(f, h);
      const size = Math.hypot(1, slope);
      const [nx, ny, nz] = h ? [(-slope * x) / h / size, (-slope * y) / h / size, 1 / size] : [0, 0, 1];
      const next = indexAt(f.glass, nm);
      const cos = dx * nx + dy * ny + dz * nz;
      const r = n / next;
      const inside = 1 - r * r * (1 - cos * cos);
      if (inside < 0) return null;
      const g = Math.sqrt(inside) - r * cos;
      [dx, dy, dz] = [r * dx + g * nx, r * dy + g * ny, r * dz + g * nz];
      n = next;
    }
    at += f.thickness;
  }
  return { path, along: [dx, dy, dz] };
}

/** Pieces of glass that bend light. A flat filter in front of the sensor isn't one. */
export const elements = (d: Design) => d.surfaces.filter((f, i) => f.n && (f.radius !== null || d.surfaces[i + 1].radius !== null)).length;

export const length = (s: Surface[]) => s.slice(0, -1).reduce((a, f) => a + f.thickness, 0);

/** The ray from far away at this angle that passes the middle of the stop, ignoring the rims. */
export function chief(s: Surface[], angle: number, guess: number) {
  const stop = s.findIndex((f) => f.stop);
  const open = s.map((f) => ({ ...f, semi: Math.min(extent(f) * 0.9999, 1e4) }));
  const go = (y: number) => trace(open, [0, y, 0], [0, Math.sin(angle), Math.cos(angle)]);
  let y = guess;
  for (let k = 0; k < 40; k++) {
    const [a, b] = [go(y)?.path[stop][1], go(y + 1e-4)?.path[stop][1]];
    if (a === undefined || b === undefined) return undefined;
    if (Math.abs(a) < 1e-7) break;
    y -= a / ((b - a) / 1e-4);
  }
  const ray = go(y);
  return ray && { angle, y, ray };
}

/** Chief rays from the axis outward. Each starts from what its neighbours needed, since steep glass loses a ray aimed badly. */
export function sweep(s: Surface[], last: number, steps = 24) {
  const out = [chief(s, 0, 0)!];
  for (let i = 1; i <= steps; i++) {
    const [a, b] = [out.at(-1)!.y, out.at(-2)?.y ?? 0];
    const next = chief(s, (last * i) / steps, 2 * a - b) ?? chief(s, (last * i) / steps, a);
    if (!next) break;
    out.push(next);
  }
  return out;
}

export interface FieldPoint { angle: number; height: number; distortion: number; light: number }
/** Distortion in percent and light against the middle, from the axis out to the edge of the field. */
export function field(s: Surface[], d: Pick<Design, "focal_mm" | "f_number" | "field_deg">, steps = 24): FieldPoint[] {
  const focal = firstOrder(s).focal;
  const plane = length(s) + s.at(-1)!.thickness;
  const pupil = d.focal_mm / d.f_number / 2;
  const passed = (angle: number, y: number) => {
    // Aim at the beam. On a zoom it can be a tenth as wide as the front glass. Off axis it can also grow.
    const n = 96;
    for (let reach = 1.5 * pupil; ; reach *= 1.5) {
      let count = 0;
      let rim = false;
      // The left half mirrors the right.
      for (let i = 0; i < n / 2; i++)
        for (let j = 0; j < n; j++) {
          const [u, v] = [((i + 0.5) / n) * 2 - 1, ((j + 0.5) / n) * 2 - 1];
          if (!trace(s, [u * reach, y + v * reach, 0], [0, Math.sin(angle), Math.cos(angle)])) continue;
          count++;
          rim ||= i === 0 || j === 0 || j === n - 1;
        }
      if (!rim) return 2 * count * reach * reach;
    }
  };
  const height = (r: NonNullable<ReturnType<typeof chief>>) => {
    const [, y, z] = r.ray.path.at(-1)!;
    return Math.abs(y + ((plane - z) * r.ray.along[1]) / r.ray.along[2]);
  };
  const middle = passed(0, 0);
  return sweep(s, (d.field_deg / 2) * (Math.PI / 180), steps).flatMap((r) => {
    if (r.angle === 0) return [{ angle: 0, height: 0, distortion: 0, light: 1 }];
    const e = 1e-3;
    const [a, b] = [chief(s, r.angle - e, r.y), chief(s, r.angle + e, r.y)];
    if (!a || !b) return [];
    // Light per area on the sensor: the cone let in, times the sky each bit of sensor sees.
    const sky = Math.sin(r.angle) / ((height(r) * (height(b) - height(a))) / (2 * e));
    return [{
      angle: (r.angle * 180) / Math.PI,
      height: height(r),
      distortion: 100 * (height(r) / (focal * Math.tan(r.angle)) - 1),
      light: (passed(r.angle, r.y) / middle) * Math.cos(r.angle) * sky * focal * focal,
    }];
  });
}
export { sag };
