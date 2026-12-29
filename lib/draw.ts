/** Turns records into drawings. Everything here is to scale. */
import { type Surface, build, length, sag, sweep, trace, type Vector } from "./optics";
import type { Design, Film } from "./schema";

const f = (v: number) => Number(v.toFixed(2));
const join = (p: [number, number][]) => p.map(([x, y]) => `${f(x)} ${f(y)}`).join("L");

export interface Section { glass: string[]; stop: { x: number; semi: number }; image: number; semi: number; surfaces: Surface[] }

export function section(d: Design): Section {
  const s = build(d);
  let z = 0;
  const at = s.map((q) => (z += q.thickness) - q.thickness);
  // The polished part of a face, then a flat step out to the rim of the glass.
  const curve = (i: number, rim: number, points = 32) => {
    const own = s[i].semi;
    const face = Array.from({ length: points + 1 }, (_, k) => (k / points) * 2 * own - own).map((h): [number, number] => [at[i] + sag(s[i], h), h]);
    const edge = at[i] + sag(s[i], own);
    return own < rim ? [[edge, -rim] as [number, number], ...face, [edge, rim] as [number, number]] : face;
  };
  const glass = s.flatMap((q, i) => {
    if (!q.glass) return [];
    const rim = Math.max(q.semi, s[i + 1].semi);
    return `M${join([...curve(i, rim), ...curve(i + 1, rim).reverse()])}Z`;
  });
  const k = s.findIndex((q) => q.stop);
  return { glass, stop: { x: at[k], semi: s[k].semi }, image: length(s) + s.at(-1)!.thickness, semi: Math.max(...s.map((q) => q.semi)), surfaces: s };
}

/** Light from three points in the field, drawn from `lead` in front of the lens to the sensor. */
export function rays(s: Surface[], d: Design, lead: number, count = 5) {
  const plane = length(s) + s.at(-1)!.thickness;
  const chiefs = sweep(s, (d.field_deg / 2) * (Math.PI / 180) * 0.92, 12);
  return [0, 0.6, 1].map((share) => {
    const { angle, y } = chiefs[Math.round(share * (chiefs.length - 1))];
    const along: Vector = [0, Math.sin(angle), Math.cos(angle)];
    const through = (h: number) => trace(s, [0, h, 0], along);
    // Find the edges of the beam that gets through, then space the rays between them.
    const reach = s[0].semi * 1.6;
    const open = Array.from({ length: 241 }, (_, i) => y + ((i / 240) * 2 - 1) * reach).filter((h) => through(h));
    if (!open.length) return [];
    const [low, high] = [open[0], open.at(-1)!];
    return Array.from({ length: count }, (_, i) => low + ((high - low) * (i + 0.02)) / (count - 0.96)).flatMap((h) => {
      const r = through(h);
      if (!r) return [];
      const [, y1, z1] = r.path[0];
      const [, y2, z2] = r.path.at(-1)!;
      return `M${join([[-lead, y1 - ((z1 + lead) * along[1]) / along[2]], ...r.path.map((p): [number, number] => [p[2], p[1]]), [plane, y2 + ((plane - z2) * r.along[1]) / r.along[2]]])}`;
    });
  });
}

/** CIE 1931 observer, as sums of Gaussians (Wyman, Sloan and Shirley, 2013). */
function observer(nm: number) {
  const g = (peak: number, low: number, high: number) => Math.exp(-0.5 * ((nm - peak) * (nm < peak ? low : high)) ** 2);
  return [
    0.362 * g(442, 0.0624, 0.0374) + 1.056 * g(599.8, 0.0264, 0.0323) - 0.065 * g(501.1, 0.049, 0.0382),
    0.821 * g(568.8, 0.0213, 0.0247) + 0.286 * g(530.9, 0.0613, 0.0322),
    1.217 * g(437, 0.0845, 0.0278) + 0.681 * g(459, 0.0385, 0.0725),
  ];
}

const SRGB = [[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.204, 1.057]];

/** What a grey card looks like on the negative itself, by exposure, on an even white light. */
export function negative(film: Film): { stop: number; colour: string }[] {
  const { characteristic: c, dye } = film;
  if (!c || !dye?.dyes) return [];
  const { dyes, minimum } = dye;
  const base = c.density.red.map((_, i) => [c.density.red[i]! - c.density.red[0]!, c.density.green[i]! - c.density.green[0]!, c.density.blue[i]! - c.density.blue[0]!]);
  const seen = dye.nm.map((nm, i) => ({ xyz: observer(nm), v: [dyes.cyan[i], dyes.magenta[i], dyes.yellow[i]].map((q) => Math.max(0, q ?? 0)), least: minimum?.[i] ?? 0 }));
  const white = seen.reduce((a, q) => a + q.xyz[1], 0);
  return c.stops.map((stop, i) => {
    const xyz = [0, 0, 0];
    for (const q of seen) {
      const through = 10 ** -(q.least + q.v[0] * base[i][0] + q.v[1] * base[i][1] + q.v[2] * base[i][2]);
      q.xyz.forEach((v, k) => (xyz[k] += (v * through) / white));
    }
    const rgb = SRGB.map((row) => row.reduce((a, m, k) => a + m * xyz[k] * [0.9505, 1, 1.089][k] * 1.35, 0)).map((v) => Math.min(1, Math.max(0, v)));
    const code = rgb.map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)));
    return { stop, colour: `rgb(${code.join(" ")})` };
  });
}
