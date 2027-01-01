/** Checks that a schema can't make. */
import type { Catalog } from "./load";
import { claimFor, CURVES } from "./load";
import { pieceAt, pieces } from "./curve";
import { build, firstOrder, positions, zoomed } from "./optics";
import { KINDS, type Kind } from "./schema";

const off = (a: number, b: number) => Math.abs(a / b - 1);
const SKIP = new Set(["id", "name", "maker", "notes", "gaps", "sources", "evidence", "use", "petzval_compatible", "petzval_design"]);

function paths(value: unknown, at = ""): string[] {
  if (Array.isArray(value) && value.every((v) => typeof v !== "object" || v === null)) return [at];
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) => (k === "simulation" || k === "curve_terms" || (at === "" && SKIP.has(k)) ? [] : paths(v, at ? `${at}.${(v as { id?: string })?.id ?? k}` : k)));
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
      if (new Set(l.performance?.map((q) => q.id)).size !== (l.performance?.length ?? 0)) say(`${l.id}: two curves share an id`);
      for (const q of l.performance ?? []) {
        const curves = q.quantity === "mtf" ? { sagittal: q.sagittal, tangential: q.tangential } : { percent: q.percent };
        for (const [k, v] of Object.entries(curves)) if (v.length !== q.image_height_mm.length) say(`${l.id} ${q.id} ${k} has ${v.length} points for ${q.image_height_mm.length} heights`);
        if (q.image_height_mm.some((h, i) => i > 0 && h <= q.image_height_mm[i - 1])) say(`${l.id} ${q.id}: heights must rise from the center out`);
        if (q.quantity === "mtf" && q.image_height_mm.some((_, i) => q.sagittal[i] === null && q.tangential[i] === null)) say(`${l.id} ${q.id}: leave out a height where neither line could be read`);
        if (l.focal_tele_mm && !q.focal_mm) say(`${l.id} ${q.id}: say which focal length the zoom was set to`);
        if (q.quantity === "illumination" && q.percent.some((v, i) => i > 0 && v > q.percent[i - 1] + 3)) say(`${l.id} ${q.id}: gets brighter toward the corner. A point is off the line`);
        if (q.quantity === "illumination")
          for (const o of l.performance!) {
            // Closing the iris can't darken the corners. If it seems to, two curves were swapped.
            if (o.quantity !== "illumination" || o.focal_mm !== q.focal_mm || o.focus_mm !== q.focus_mm || o.note !== q.note || !((o.f_stop ?? o.t_stop)! > (q.f_stop ?? q.t_stop)!)) continue;
            if (o.percent.at(-1)! < q.percent.at(-1)! - 3) say(`${l.id} ${o.id}: darker in the corner than the wider stop ${q.id}`);
          }
        if (q.quantity !== "distortion" && !q.f_stop && !q.t_stop) say(`${l.id} ${q.id}: say which stop the curve is for`);
      }
      if (l.focal_exact_mm && (l.focal_tele_mm || off(l.focal_exact_mm, l.focal_mm) > 0.08)) say(`${l.id}: focal_exact_mm is for a prime, and close to the focal length in its name`);
      if (l.t_closed && l.t_stop && l.t_closed <= l.t_stop) say(`${l.id}: closes to a wider stop than it opens`);
      if (l.f_closed && l.f_stop && l.f_closed <= (l.f_stop_tele ?? l.f_stop)) say(`${l.id}: closes to a wider stop than it opens`);
      if (l.t_stop && l.f_stop && l.t_stop < l.f_stop) say(`${l.id}: a T-stop can't beat its f-number`);
      if (l.f_stop_tele && (!l.focal_tele_mm || !l.f_stop || l.f_stop_tele <= l.f_stop)) say(`${l.id}: f_stop_tele is only for a zoom that is slower at its long end`);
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

  for (const r of c.measurements) {
    const say = (text: string) => bad.push(`measurements/${r.id}: ${text}`);
    const set = c.lenses.find((s) => r.lens.startsWith(`${s.id}/`));
    const lens = set?.lenses.find((l) => `${set.id}/${l.id}` === r.lens);
    if (!set || !lens) {
      say(`unknown lens ${r.lens}`);
      continue;
    }
    if (r.maker !== set.maker) say(`the lens is by ${set.maker}, not ${r.maker}`);
    if (r.specimen.mount && !mounts.has(r.specimen.mount)) say(`unknown mount ${r.specimen.mount}`);
    if (r.measured.camera && !c.cameras.some((k) => k.id === r.measured.camera)) say(`unknown camera ${r.measured.camera}`);
    if (new Set(r.results.map((q) => q.id)).size !== r.results.length) say("two results share an id");
    if (r.specimen.serial && r.specimen.copy.includes(r.specimen.serial.toLowerCase())) say("the copy id gives away the serial number");
    for (const o of c.measurements) if (o !== r && o.specimen.copy === r.specimen.copy && o.lens !== r.lens) say(`copy ${r.specimen.copy} is also a ${o.lens} in ${o.id}`);
    for (const q of r.results) {
      const claim = claimFor(r.evidence, `results.${q.id}`);
      if (claim && claim.grade !== "measured") say(`${q.id} is graded ${claim.grade}. A measurement holds only measured values`);
      if (q.uncertainty === undefined && !r.gaps?.some((g) => g.toLowerCase().includes("uncertainty"))) say(`${q.id} has no uncertainty. Give one, or say in gaps that it isn't known`);
      if (q.focus_mm !== "infinity" && !q.focus_from) say(`${q.id}: say whether the focus distance is from the image plane or the front`);
      if (q.t_stop && q.f_stop) say(`${q.id}: a lens is marked in T-stops or f-numbers, not both`);
      if (lens.focal_tele_mm && !q.focal_mm) say(`${q.id}: say which focal length the zoom was set to`);
      if ("image_height_mm" in q) {
        if (set.squeeze > 1 && q.azimuth_deg === undefined) say(`${q.id}: an anamorphic lens differs by direction, so give azimuth_deg`);
        const curves = q.quantity === "illumination" ? { loss_stops: q.loss_stops } : q.quantity === "distortion" ? { percent: q.percent } : { sagittal: q.sagittal, tangential: q.tangential };
        for (const [k, v] of Object.entries(curves)) if (v.length !== q.image_height_mm.length) say(`${q.id} ${k} has ${v.length} points for ${q.image_height_mm.length} heights`);
        if (q.image_height_mm.some((h, i) => i > 0 && h <= q.image_height_mm[i - 1])) say(`${q.id}: heights must rise from the center out`);
      }
      // A lens far from its engraving is possible, but a slip in the reading is likelier.
      const disputed = claim?.disputed;
      const marked = q.quantity === "focal_length" ? (q.focal_mm ?? lens.focal_mm) : q.quantity === "transmission" ? q.t_stop : undefined;
      if (q.quantity === "transmission" && !q.t_stop && !q.f_stop) say(`${q.id}: say which stop was marked`);
      if (q.quantity === "transmission" && q.f_stop && q.value < q.f_stop * 0.98 && !disputed) say(`${q.id}: a T-stop can't beat its f-number`);
      if (marked && "value" in q && !disputed && off(q.value, marked) > (q.quantity === "transmission" ? 0.25 : 0.08)) say(`${q.id} is ${q.value}, far from the marked ${marked}. Check it, or mark it disputed and say why`);
    }
  }

  for (const r of c.responses) {
    const say = (text: string) => bad.push(`responses/${r.id}: ${text}`);
    if (r.id !== r.camera) say("the file must have the id of its camera");
    if (!c.cameras.some((k) => k.id === r.camera)) say(`unknown camera ${r.camera}`);
    if (r.nm.some((v, i) => i > 0 && v <= r.nm[i - 1])) say("wavelengths must rise");
    const peaks = (["red", "green", "blue"] as const).map((k) => {
      if (r[k].length !== r.nm.length) say(`${k} has ${r[k].length} points for ${r.nm.length} wavelengths`);
      return Math.max(...r[k]);
    });
    if (r.scale === "shared" ? Math.abs(Math.max(...peaks) - 1) > 0.001 : peaks.some((p) => Math.abs(p - 1) > 0.001)) say(`peaks of ${peaks.join(", ")} don't fit a ${r.scale} scale`);
    for (const [k, words] of [["quantity", "photon"], ["includes_lens", "lens"], ["includes_filter_stack", "filter"], ["white_balance", "white balance"]] as const)
      if (r[k] === "unknown" && !r.gaps?.some((g) => g.toLowerCase().includes(words))) say(`${k} is unknown, so say so in gaps`);
  }

  for (const r of c.noise) {
    const say = (text: string) => bad.push(`noise/${r.id}: ${text}`);
    if (r.id !== r.camera) say("the file must have the id of its camera");
    if (!c.cameras.some((k) => k.id === r.camera)) say(`unknown camera ${r.camera}`);
    if (new Set(r.readouts.map((q) => q.shutter)).size !== r.readouts.length) say("two readouts share a shutter");
    for (const q of r.readouts) {
      for (const k of ["read_noise_e", "saturation_e", "extended", "processing"] as const) if (q[k].length !== q.iso.length) say(`${q.shutter} ${k} has ${q[k].length} points for ${q.iso.length} ISO settings`);
      if (q.iso.some((v, i) => i > 0 && v <= q.iso[i - 1])) say(`${q.shutter}: ISO settings must rise`);
      if (q.saturation_e[q.iso.indexOf(q.full_well_iso)] !== q.full_well_e) say(`${q.shutter}: saturation at ISO ${q.full_well_iso} isn't the full well`);
      if (q.read_noise_e.some((v, i) => v >= q.saturation_e[i])) say(`${q.shutter}: read noise can't fill the raw file`);
    }
  }

  // Curves stay under their maker's terms, so we have to know whose they are.
  const owned = (r: { sources: Record<string, { publisher: string }>; evidence: Parameters<typeof claimFor>[0] }, path: string) => {
    const publisher = r.sources[claimFor(r.evidence, path)?.source ?? ""]?.publisher;
    return Object.values(c.terms).some((t) => t.publishers.includes(publisher!)) ? undefined : `${path} was read from ${publisher ?? "an unnamed source"}, which isn't in data/terms.json. Read its terms first`;
  };
  for (const r of c.lenses) for (const l of r.lenses) {
    const problem = l.performance && owned(r, `lenses.${l.id}.performance`);
    if (problem) bad.push(`lenses/${r.id}: ${problem}`);
  }

  for (const r of c.films) {
    const say = (text: string) => bad.push(`films/${r.id}: ${text}`);
    for (const k of CURVES) {
      const problem = r[k] && owned(r, k);
      if (problem) say(problem);
    }
    const same = (name: string, axis: unknown[], curves: Record<string, unknown[]>) => {
      for (const [k, v] of Object.entries(curves)) if (v.length !== axis.length) say(`${name} ${k} has ${v.length} points for ${axis.length} positions`);
    };
    if (r.characteristic) same("characteristic", r.characteristic.stops, r.characteristic.density);
    if (r.sensitometry) same("sensitometry", r.sensitometry.exposure, r.sensitometry.density);
    if (r.mtf) same("mtf", r.mtf.cycles_per_mm, r.mtf.percent);
    if (r.granularity) {
      if ([r.granularity.density, r.granularity.sigma_d].some((q) => "visual" in q !== r.kind.startsWith("black and white"))) say("only black and white film has a single grain curve");
      same("granularity density", r.granularity.log_exposure, r.granularity.density);
      same("granularity", r.granularity.log_exposure, r.granularity.sigma_d);
    }
    if (r.spectral) same("spectral", r.spectral.nm, "film" in r.spectral ? r.spectral.film : { cyan: r.spectral.cyan_forming, magenta: r.spectral.magenta_forming, yellow: r.spectral.yellow_forming, ...(r.spectral.fourth && { fourth: r.spectral.fourth.values }) });
    if (r.spectral && !("film" in r.spectral) && (r.spectral.layer_count === 4) !== !!r.spectral.fourth) say("layer_count doesn't fit the curves");
    if (r.spectral?.scale === "absolute" && r.spectral.layer_scale !== "shared") say("layers on an absolute scale share it");
    if (r.spectral && "film" in r.spectral !== r.kind.startsWith("black and white")) say("only black and white film has a single sensitivity curve");
    if (r.dye) same("dye", r.dye.nm, { ...r.dye.dyes, ...(r.dye.neutral && { neutral: r.dye.neutral }), ...(r.dye.minimum && { minimum: r.dye.minimum }) });
    if (r.dye && !!r.dye.dyes !== !!r.dye.normalization) say("separate dyes need a normalization, and nothing else has one");
    if (r.dye && !!r.dye.dyes !== (r.dye.minimum_subtracted !== undefined)) say("say whether minimum density was taken off the dyes");
    if (r.dye?.neutral_density && r.dye.normalization !== "visual neutral") say("neutral_density goes with a visual neutral");
    // Dyes that form the printed grey add up to it. This catches lines swapped where they cross.
    if (r.dye?.normalization === "visual neutral" && r.dye.neutral) {
      const { nm, dyes, neutral } = r.dye;
      const off = nm.flatMap((v, i) => (v < 420 || v > 680 || [neutral, ...Object.values(dyes!)].some((q) => q[i] === null) ? [] : [Math.abs(neutral[i]! - dyes!.cyan[i]! - dyes!.magenta[i]! - dyes!.yellow[i]!)]));
      if (Math.max(...off) > 0.06) say("the dyes don't add up to the neutral");
    }
    if (r.spectral && "film" in r.spectral) {
      const { "0.3": low, "1.0": high } = r.spectral.film;
      if (low && high && low.some((v, i) => v !== null && high[i] !== null && v < high[i]!)) say("a density of 0.3 can't take more light than 1.0");
    }
    if (r.dye?.normalization === "unit peak") for (const [k, v] of Object.entries(r.dye.dyes!)) if (Math.abs(Math.max(...v.map((q) => q ?? 0)) - 1) > 0.03) say(`the ${k} dye doesn't peak at 1`);
    if (r.dye && !r.dye.dyes && !r.dye.neutral) say("dye has no curve");
  }

  for (const r of c.colour) {
    const say = (text: string) => bad.push(`colour/${r.id}: ${text}`);
    const list = pieces(r.curve);
    for (const [i, p] of list.entries()) {
      if (p.slope * (p.kind === "line" ? 1 : p.gain) <= 0) say(`piece ${i + 1} of the curve doesn't rise`);
      if (i === 0) {
        if (p.from !== undefined) say("the first piece of the curve can't have a start");
        continue;
      }
      if (p.from === undefined || p.from <= (list[i - 1].from ?? -Infinity)) {
        say(`piece ${i + 1} of the curve must start above the one before it`);
        continue;
      }
      const [above, below] = [pieceAt(p, p.from), pieceAt(list[i - 1], p.from)];
      if (!(Math.abs(above - below) <= 0.001)) say(`pieces ${i} and ${i + 1} of the curve miss by ${(above - below).toFixed(5)}`);
      if (p.from_signal !== undefined && !(Math.abs(p.from_signal - above) <= 0.001)) say(`piece ${i + 1} of the curve starts at signal ${above.toFixed(5)}, not ${p.from_signal}`);
    }
  }
  return bad;
}
