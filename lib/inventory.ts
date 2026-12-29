import type { Catalog } from "./load";
export function inventory(c: Catalog) {
  const maker = (id: string) => c.makers[id].name;
  const cameras = c.cameras.map((q) => ({
    id: q.id,
    name: maker(q.maker) + " " + q.name,
    kind: "camera" as const,
    sensor: [q.sensor.width_mm, q.sensor.height_mm],
    modes: q.modes.map((m) => ({
      id: m.id,
      name: m.name,
      w: m.width_mm,
      h: m.height_mm,
      photosites: m.photosites,
      squeeze: m.squeeze,
      records: m.recorded ?? [m.photosites],
    })),
  }));
  const film = c.formats.map((f) => ({
    id: "film/" + f.id,
    name: f.name,
    kind: "film" as const,
    sensor: null,
    modes: [
      {
        id: "full",
        name: "Full gate",
        w: f.width_mm,
        h: f.height_mm,
        photosites: null,
        squeeze: 1,
        records: [] as number[][],
      },
    ],
  }));
  const lenses = c.lenses.flatMap((s) =>
    s.lenses.map((l) => ({
      id: `${s.id}/${l.id}`,
      name: maker(s.maker) + " " + s.name + (l.macro ? " Macro" : ""),
      mm: l.focal_mm,
      tele: l.focal_tele_mm ?? 0,
      area: l.circular ? undefined : s.covered_area_mm,
      frontFocus: s.close_focus_from === "front" ? l.close_focus_mm : undefined,
      circle: l.image_circle_mm ?? s.image_circle_mm ?? 0,
      squeeze: s.squeeze,
      t: l.t_stop ?? 0,
      stop: l.f_stop ?? 0,
      mount: s.mounts.join("/").toUpperCase(),
      // The desk turns a zoom to any length. The design only covers the printed ones.
      prescription: l.focal_tele_mm ? undefined : l.petzval_design,
      design: false,
      focusReview: false,
    })),
  );
  const designs = c.designs.map((d) => ({
    id: d.id,
    name: maker(d.maker) + " " + d.name.replace(/ [0-9.-]+ mm.*/, "") + (d.zoom ? ` at ${Math.round(d.focal_mm)} mm` : ""),
    mm: d.focal_mm,
    tele: 0,
    area: undefined,
    frontFocus: undefined,
    circle: 0,
    squeeze: 1,
    t: 0,
    stop: d.f_number,
    mount: "",
    prescription: d.petzval_compatible ? d.id : undefined,
    design: true,
    // The pinned models miss the image plane by several mm at 80% pupil radius.
    // Keep the records for geometry, but don't present their blur as lens character.
    focusReview: !d.petzval_compatible,
  }));
  return {
    gates: [...cameras, ...film],
    lenses: [...lenses, ...designs],
    stocks: c.films.map((f) => ({
      id: f.id,
      name: maker(f.maker) + " " + f.name,
      grain: !!(f.granularity && f.characteristic),
    })),
  };
}
