/** Checks that a schema can't make. */
import type { Catalog } from "./load";
import { claimFor } from "./load";
import { build, firstOrder, positions, zoomed } from "./optics";
import { KINDS, type Kind } from "./schema";

const off = (a: number, b: number) => Math.abs(a / b - 1);
const SKIP = new Set(["id", "name", "maker", "notes", "gaps", "sources", "evidence", "use", "petzval_compatible", "petzval_design"]);

function paths(value: unknown, at = ""): string[] {
  if (Array.isArray(value) && value.every((v) => typeof v !== "object" || v === null)) return [at];
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) => (at === "" && SKIP.has(k) ? [] : paths(v, at ? `${at}.${(v as { id?: string })?.id ?? k}` : k)));
  return [at];
}

export function check(c: Catalog): string[] {
  const bad: string[] = [];
  const known = (list: { id: string }[]) => new Set(list.map((r) => r.id));
  const mounts = known(c.mounts);
  const colours = known(c.colour);

  for (const kind of Object.keys(KINDS) as Kind[])
    for (const r of c[kind]) {
      const say = (text: string) => bad.push(`${kind}/${r.id}: ${text}`);
      if (!c.makers[r.maker]) say(`maker ${r.maker} is not in makers.json`);
      const all = paths(r);
      for (const p of all) if (!claimFor(r.evidence, p)) say(`${p} has no evidence`);
      for (const [p, e] of Object.entries(r.evidence)) {
        if (e.source && !r.sources[e.source]) say(`evidence for ${p} names a missing source, ${e.source}`);
        if (!e.source && !["derived", "estimated"].includes(e.grade)) say(`${p} is graded ${e.grade} without a source`);
        if (p !== "*" && !all.some((q) => q === p || q.startsWith(`${p}.`))) say(`evidence for ${p} points at nothing`);
      }
      for (const s of Object.keys(r.sources)) if (!Object.values(r.evidence).some((e) => e.source === s)) say(`source ${s} is never used`);
    }

  for (const r of c.cameras) {
    const say = (text: string) => bad.push(`cameras/${r.id}: ${text}`);
    for (const m of r.mounts) if (!mounts.has(m)) say(`unknown mount ${m}`);
    for (const k of r.colour ?? []) if (!colours.has(k)) say(`unknown colour ${k}`);
    if (new Set(r.modes.map((m) => m.id)).size !== r.modes.length) say("two modes share an id");
    for (const m of r.modes) {
      if (m.width_mm > r.sensor.width_mm * 1.005 || m.height_mm > r.sensor.height_mm * 1.005) say(`${m.id} is larger than the sensor`);
      // Photosites are square, so both sides must give the same pitch. Some makers round to 0.1 mm, which matters on small modes.
      const [x, y] = [m.width_mm / m.photosites[0], m.height_mm / m.photosites[1]];
      if (off(x, y) > Math.max(0.012, 0.05 / m.width_mm + 0.05 / m.height_mm)) say(`${m.id}: width gives a pitch of ${(x * 1000).toFixed(3)} um and height ${(y * 1000).toFixed(3)} um`);
    }
  }

  for (const r of c.lenses) {
    const say = (text: string) => bad.push(`lenses/${r.id}: ${text}`);
    for (const m of r.mounts) if (!mounts.has(m)) say(`unknown mount ${m}`);
    if (new Set(r.lenses.map((l) => l.id)).size !== r.lenses.length) say("two lenses share an id");
    for (const l of r.lenses) {
      if (l.t_closed && l.t_stop && l.t_closed <= l.t_stop) say(`${l.id}: closes to a wider stop than it opens`);
      if (l.t_stop && l.f_stop && l.t_stop < l.f_stop) say(`${l.id}: a T-stop can't beat its f-number`);
    }
  }

  const lenses = new Set(c.lenses.flatMap((s) => s.lenses.map((l) => `${s.id}/${l.id}`)));
  for (const r of c.designs) {
    const say = (text: string) => bad.push(`designs/${r.id}: ${text}`);
    if (r.lens && !lenses.has(r.lens)) say(`unknown lens ${r.lens}`);
    if (r.lens && !r.resembles) say("names a lens in the catalog without resembles");
    if (!r.petzval_compatible && !r.gaps?.some((g) => g.includes("focus"))) say("doesn't come to a focus. Recheck the table, or say so in gaps if the patent is wrong");
    if (r.stop.after >= r.surfaces.length || r.surfaces[r.stop.after - 1].n) say("the stop is not in an air space");
    if (r.surfaces.at(-1)!.n) say("the last surface leads into glass");
    if (r.surfaces.some((f) => f.n && !f.v)) say("a glass has no Abbe number");
    if (r.surfaces.slice(0, -1).some((f) => f.thickness === undefined)) say("a thickness is missing");
    if (r.zoom?.some((p) => p.gaps.some((g) => g.after >= r.surfaces.length || r.surfaces[g.after - 1].n))) say("a zoom gap is not an air space");
    const first = r.zoom && zoomed(r, 0);
    if (first && (first.focal_mm !== r.focal_mm || first.f_number !== r.f_number || first.field_deg !== r.field_deg || first.stop.fraction !== r.stop.fraction || first.surfaces.some((f, i) => f.thickness !== r.surfaces[i].thickness)))
      say("the record doesn't match its first zoom position");
    for (const p of positions(r).slice(1)) {
      const traced = firstOrder(build(p));
      if (off(traced.focal, p.focal_mm) > 0.01) say(`traces to ${traced.focal.toFixed(2)} mm, not ${p.focal_mm} mm`);
    }
    const { focal, back } = firstOrder(build(r));
    // Some patents don't add up. That is allowed only when the record says so.
    const slack = r.evidence.focal_mm?.disputed ? 2 : 1;
    if (off(focal, r.focal_mm) > 0.01 * slack) say(`traces to ${focal.toFixed(2)} mm, not ${r.focal_mm} mm`);
    const printed = r.printed.back_focus && (r.printed.back_focus * r.focal_mm) / r.printed.focal;
    if (printed && off(back, printed) > 0.02 * slack) say(`back focus traces to ${back.toFixed(2)} mm, not ${printed.toFixed(2)} mm`);
  }

  for (const r of c.films) {
    const say = (text: string) => bad.push(`films/${r.id}: ${text}`);
    const same = (name: string, axis: unknown[], curves: Record<string, unknown[]>) => {
      for (const [k, v] of Object.entries(curves)) if (v.length !== axis.length) say(`${name} ${k} has ${v.length} points for ${axis.length} positions`);
    };
    if (r.characteristic) same("characteristic", r.characteristic.stops, r.characteristic.density);
    if (r.sensitometry) same("sensitometry", r.sensitometry.exposure, r.sensitometry.density);
    if (r.mtf) same("mtf", r.mtf.cycles_per_mm, r.mtf.percent);
    if (r.granularity) {
      same("granularity density", r.granularity.log_exposure, r.granularity.density);
      same("granularity", r.granularity.log_exposure, r.granularity.sigma_d);
    }
    if (r.spectral) (({ nm, ...rest }) => same("spectral", nm, rest))(r.spectral);
    if (r.dye) (({ nm, ...rest }) => same("dye", nm, rest))(r.dye);
  }

  for (const r of c.colour) {
    const { cut, slope, gain, offset, lift, linear_slope, linear_lift } = r.curve;
    const [above, below] = [slope * Math.log10(gain * cut + offset) + lift, linear_slope * cut + linear_lift];
    if (Math.abs(above - below) > 0.001) bad.push(`colour/${r.id}: the two halves of the curve miss by ${(above - below).toFixed(5)}`);
  }
  return bad;
}
