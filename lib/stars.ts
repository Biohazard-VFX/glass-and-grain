/** How much of a lens, camera or film stock can be simulated from what is on record. Worked out on loading, so no file can claim it. */
import type { Camera, Film, Series } from "./schema";

export interface Simulation {
  /** 3: everything a simulation needs. 2: enough to simulate it, with gaps. 1: one part of it. 0: none of it. */
  stars: 0 | 1 | 2 | 3;
  has: string[];
  missing: string[];
}

type Lens = Series["lenses"][number] & { petzval_design?: string };
type Part = [name: string, there: boolean];

const rate = (stars: Simulation["stars"], parts: Part[]): Simulation => ({
  stars,
  has: parts.filter(([, there]) => there).map(([name]) => name),
  missing: parts.filter(([, there]) => !there).map(([name]) => name),
});

/** Focal length, stop, size, weight, close focus and image circle earn nothing: they say what a lens is, not how it looks. */
export function lensStars(l: Lens): Simulation {
  const design = !!l.petzval_design;
  // One focal length says little about the rest of a zoom.
  // A close-up curve doesn't tell how the lens draws at a normal distance.
  const charted = (quantity: string) => new Set(l.performance?.filter((q) => q.quantity === quantity && !q.note?.startsWith("At a magnification")).map((q) => q.focal_mm)).size >= (l.focal_tele_mm ? 2 : 1);
  const curves: Part[] = [["Vignetting", charted("illumination")], ["Distortion", charted("distortion")], ["Sharpness", charted("mtf")]];
  if (design) return rate(3, [["Optical design", true], ...curves.filter(([, there]) => there)]);
  const count = curves.filter(([, there]) => there).length;
  return rate(count === 3 ? 2 : count ? 1 : 0, [...curves, ["Bokeh and flare", false]]);
}

/** No camera can reach three stars yet: the catalog has no field for noise because no source for it has been read. */
export function cameraStars(c: Camera, response: boolean): Simulation {
  const curve = !!c.colour?.length;
  return rate(curve && response ? 2 : curve || response ? 1 : 0, [["Log curve and gamut", curve], ["Color response", response], ["Noise", false]]);
}

export function filmStars(f: Film): Simulation {
  const mono = f.kind.startsWith("black and white");
  const tone = !!(f.characteristic ?? f.sensitometry), spectral = !!f.spectral, dye = !!f.dye?.dyes, sharp = !!f.mtf;
  const grain = !!(f.granularity ?? f.rms_granularity);
  const parts: Part[] = [["Tone curve", tone], ["Color sensitivity", spectral], ["Sharpness", sharp], ["Grain", grain], ...(mono ? [] : [["Dye colors", dye] as Part])];
  // Kodak printed one sensitivity chart for two films of different speed. It is shown, but doesn't complete either.
  const doubt = !!f.evidence.spectral?.disputed;
  if (doubt) parts.push(["Confirmed color sensitivity", false]);
  const all = parts.every(([, there]) => there);
  return rate(all ? 3 : tone && spectral && (sharp || grain) ? 2 : parts.some(([, there]) => there) ? 1 : 0, parts);
}
