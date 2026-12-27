import { build, chief, firstOrder, length, sag, sweep, trace, type Surface } from "./optics";
import type { CatalogDesign } from "./load";

export interface Profile {
  height: number[];
  stops: { f: number; light: number[] }[];
  /** Set when the patent prints the clear diameters. Otherwise they are worked out. */
  printed?: true;
}
// Integrate entrance-pupil area by tracing the rim of the admitted bundle.
// One half-plane suffices for a rotationally symmetric design. Iris changes
// only the stop surface; the estimated clear glass radii stay fixed.
function pupil(s: Surface[], axis: number, angle: number) {
  const direction: [number, number, number] = [0, Math.sin(angle), Math.cos(angle)];
  const bound = Math.abs(axis) + s[0].semi + Math.abs(sag(s[0], s[0].semi) * Math.tan(angle));
  const n = angle === 0 ? 1 : 24;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) * Math.PI) / n,
      dx = Math.sin(a),
      dy = Math.cos(a);
    let lo = 0,
      hi = bound;
    for (let step = 0; step < 15; step++) {
      const r = (hi + lo) / 2;
      if (trace(s, [dx * r, axis + dy * r, 0], direction)) lo = r;
      else hi = r;
    }
    area += lo * lo;
  }
  return area / n;
}
export function illumination(d: CatalogDesign): Profile | null {
  if (!d.petzval_compatible) return null;
  const s = build(d),
    stop = s.find((f) => f.stop)!,
    radius = stop.semi,
    plane = length(s) + s.at(-1)!.thickness;
  const f = firstOrder(s).focal;
  const height = (r: NonNullable<ReturnType<typeof chief>>) => {
    const [, y, z] = r.ray.path.at(-1)!;
    return Math.abs(y + ((plane - z) * r.ray.along[1]) / r.ray.along[2]);
  };
  const samples: { angle: number; y: number; h: number; factor: number }[] = [];
  for (const ray of sweep(s, (d.field_deg * Math.PI) / 360, 32)) {
    const { angle, y } = ray;
    let factor = 1;
    const h = height(ray);
    if (angle) {
      const step = 0.0001,
        low = chief(s, angle - step, y),
        high = chief(s, angle + step, y);
      if (!low || !high || !(h > samples.at(-1)!.h)) break;
      // Convert uniform scene radiance per solid angle to light per sensor area.
      factor = (Math.cos(angle) * Math.sin(angle) * f * f * 2 * step) / (h * (height(high) - height(low)));
      if (!(factor > 0 && Number.isFinite(factor))) break;
    }
    samples.push({ angle, y, h, factor });
  }
  if (samples.length < 2) return null;
  const stops = [d.f_number, ...[1.4, 2, 2.8, 4, 5.6, 8, 11, 16].filter((n) => n > d.f_number)].map((n) => {
    stop.semi = (radius * d.f_number) / n;
    const center = pupil(s, 0, 0);
    if (!(center > 0)) throw Error("No central pupil: " + d.id);
    const light = samples.map(({ angle, y, factor }) =>
      angle === 0 ? 1 : +((pupil(s, y, angle) * factor) / center).toFixed(6),
    );
    return { f: n, light };
  });
  return { height: samples.map((r) => +r.h.toFixed(6)), stops, ...(d.surfaces.every((q) => q.diameter) && { printed: true as const }) };
}
/** Signed loss in stops. Do not extrapolate beyond the optical field. */
export function sampleLoss(p: Profile, index: number, r: number) {
  if (r < 0 || r > p.height.at(-1)! + 1e-8 || !Number.isFinite(r)) return null;
  r = Math.min(r, p.height.at(-1)!);
  const a = p.stops[index].light;
  let i = 1;
  while (i < a.length - 1 && p.height[i] < r) i++;
  const t = (r - p.height[i - 1]) / (p.height[i] - p.height[i - 1]);
  const light = a[i - 1] * (1 - t) + a[i] * t;
  return light === 1 ? 0 : -Math.log2(light);
}
