/** Field of view, coverage and flat rows for searching. No file access, so it runs anywhere. */
import type { Catalog } from "./load";

const degrees = (r: number) => (r * 180) / Math.PI;

/** Angles in degrees for a lens focused at infinity, ignoring distortion. */
export function fieldOfView(focal: number, width: number, height: number, squeeze = 1) {
  const angle = (side: number) => 2 * degrees(Math.atan(side / (2 * focal)));
  const wide = width * squeeze;
  return { horizontal: angle(wide), vertical: angle(height), diagonal: angle(Math.hypot(wide, height)) };
}

/** How far an image circle reaches past the corner of a picture. Below zero, the corners go dark. */
export function coverage(circle: number, width: number, height: number) {
  const diagonal = Math.hypot(width, height);
  return { diagonal, spare: circle - diagonal, covers: circle >= diagonal };
}

/** Whether a picture fits the area a maker says it covers. A larger picture may still be covered, so false means unknown. */
export const fitsArea = ([w, h]: readonly number[], width: number, height: number) => width <= w && height <= h;

export interface Row {
  kind: "camera" | "lens" | "design" | "film";
  id: string;
  href: string;
  maker: string;
  name: string;
  detail: string;
  /** 0 to 3: how much of it can be simulated. A patent design has none. */
  stars?: number;
  /** Everything a search should match. */
  text: string;
}

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function rows(c: Pick<Catalog, "makers" | "cameras" | "lenses" | "designs" | "films">): Row[] {
  const row = (kind: Row["kind"], id: string, href: string, maker: string, name: string, detail: string, extra = "", stars?: number): Row => ({
    kind, id, href, maker: c.makers[maker].name, name, detail, stars, text: plain([c.makers[maker].name, name, detail, id, extra].join(" ")),
  });
  return [
    ...c.cameras.map((r) => row("camera", r.id, `/cameras/${r.id}/`, r.maker, r.name, `${r.sensor.width_mm} x ${r.sensor.height_mm} mm`, `${r.mounts.join(" ")} ${(r.aliases ?? []).join(" ")} ${r.modes.map((m) => m.name).join(" ")}`, r.simulation.stars)),
    ...c.lenses.flatMap((s) => s.lenses.map((l) => row("lens", `${s.id}/${l.id}`, `/lenses/${s.id}/#${l.id}`, s.maker, `${s.name} ${l.name}`, l.t_stop ? `T${l.t_stop}` : l.f_stop ? `f/${l.f_stop}` : "", `${s.mounts.join(" ")} ${s.squeeze > 1 ? "anamorphic" : "spherical"} ${s.use === "photo" ? "stills" : "cinema"} ${l.focal_mm}mm${l.petzval_design ? " petzval compatible" : ""}`, l.simulation.stars))),
    ...c.designs.map((r) => row("design", r.id, `/designs/${r.id}/`, r.maker, r.name, `${r.patent.number}, ${r.year}`, `${r.type} ${r.inventors.join(" ")} ${r.resembles ?? ""} ${r.focal_mm}mm${r.petzval_compatible ? " petzval compatible" : ""}`)),
    ...c.films.map((r) => row("film", r.id, `/films/${r.id}/`, r.maker, r.name, r.kind, r.codes.join(" "), r.simulation.stars)),
  ];
}

/** Whether every word is there. A word that starts with a digit must start a number, so 35mm doesn't find 135mm. */
export function matcher(query: string) {
  const words = plain(query).split(/\s+/).filter(Boolean).map((w) => new RegExp(`${/^\d/.test(w) ? "(?<![\\d.])" : ""}${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  return (text: string) => words.every((w) => w.test(text));
}

export const search = (all: Row[], query: string, limit = 20) => all.filter(((test) => (r: Row) => test(r.text))(matcher(query))).slice(0, limit);
