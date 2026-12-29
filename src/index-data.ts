import { catalog, maker, mountNames } from "./catalog";
import { rows } from "../lib/geometry";
import { elements, positions } from "../lib/optics";
import type { Design, Film, Camera } from "../lib/schema";
export type Category = "designs" | "lenses" | "cameras" | "films";
interface Entry {
  href: string;
  brand: string;
  name: string;
  values: (string | number)[];
  brief: string[];
  text: string;
  design?: Design;
  camera?: Camera;
  film?: Film;
  focal?: number;
  tele?: number;
  petzval?: boolean;
  stars?: number;
  mount?: string[];
  use?: "cinema" | "photo";
}
interface Group {
  key: Category;
  label: string;
  columns: string[];
  entries: Entry[];
}
const keys = new Map(rows(catalog).map((r) => [r.id, r.text]));
const mm = (n: number) => `${n} mm`;
/** A prime reads 50 mm and a zoom 28–100 mm. */
const span = (l: { focal_mm: number; focal_tele_mm?: number }) =>
  l.focal_tele_mm ? `${l.focal_mm}–${mm(l.focal_tele_mm)}` : mm(l.focal_mm);
/** One decimal, as engraved, or two when the maker prints two. */
export const tStop = (t: number) => `T${t.toFixed(Number.isInteger(Number((t * 10).toFixed(6))) ? 1 : 2)}`;
/** Grams for the lightest lenses, which two decimals of a kilogram would round away. */
export const weight = (kg: number) => (kg < 0.1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(2)} kg`);
export const stop = (l: { t_stop?: number; f_stop?: number; f_stop_tele?: number }) =>
  l.t_stop ? tStop(l.t_stop) : l.f_stop ? `f/${l.f_stop}${l.f_stop_tele ? `–${l.f_stop_tele}` : ""}` : "";
const deg = (n: number) => `${n}°`;
const dash = "—";
const mono = (f: Film) => f.kind.startsWith("black and white");
const tungsten = (f: Film) => !mono(f) && (f.exposure_index?.tungsten ?? 0) > (f.exposure_index?.daylight ?? 0);
/** Some sheets say daylight or tungsten without giving a colour temperature. */
const balance = (f: Film) =>
  f.balance_k ? `${f.balance_k} K` : mono(f) ? "B&W" : !f.exposure_index ? dash : tungsten(f) ? "Tungsten" : "Daylight";

export const groups: Group[] = [
  {
    key: "designs",
    label: "Optical designs",
    columns: ["Lens", "Focal length", "Aperture", "Elements", "Field angle", "Year"],
    entries: catalog.designs.map((d) => ({
      href: `/designs/${d.id}/`,
      brand: maker(d.maker),
      name: d.name.replace(/ [0-9.-]+ mm.*/, ""),
      design: d,
      focal: Math.round(d.focal_mm),
      ...(d.zoom && { tele: Math.round(positions(d).at(-1)!.focal_mm) }),
      petzval: d.petzval_compatible,
      text: `${keys.get(d.id)} ${Math.round(d.focal_mm)}mm`,
      values: [
        d.zoom ? `${d.focal_mm}–${mm(positions(d).at(-1)!.focal_mm)}` : mm(d.focal_mm),
        `${d.evidence.f_number?.grade === "estimated" ? "≈" : ""}f/${d.f_number}`,
        elements(d),
        deg(d.field_deg),
        d.year,
      ],
      brief: [d.zoom ? `${Math.round(d.focal_mm)}–${mm(Math.round(positions(d).at(-1)!.focal_mm))}` : mm(Math.round(d.focal_mm)), `${d.evidence.f_number?.grade === "estimated" ? "≈" : ""}f/${d.f_number}`],
    })),
  },
  {
    key: "lenses",
    label: "Lenses",
    columns: ["Series", "Simulation", "Focal length", "Aperture", "Mount", "Close focus", "Front Ø", "Weight"],
    entries: catalog.lenses.flatMap((s) =>
      s.lenses.map((l) => ({
        href: `/lenses/${s.id}/#${l.id}`,
        brand: maker(s.maker),
        name: s.name + (l.macro ? " Macro" : ""),
        focal: l.focal_mm,
        tele: l.focal_tele_mm,
        petzval: !!l.petzval_design,
        stars: l.simulation.stars,
        mount: s.mounts,
        use: s.use,
        text: keys.get(`${s.id}/${l.id}`)!,
        values: [
          span(l),
          stop(l) || dash,
          mountNames(s.mounts) || dash,
          l.close_focus_mm ? `${(l.close_focus_mm / 1000).toFixed(3)} m` : dash,
          l.front_diameter_mm ? mm(l.front_diameter_mm) : dash,
          l.weight_kg ? weight(l.weight_kg) : dash,
        ],
        brief: [span(l), stop(l)],
      })),
    ),
  },
  {
    key: "cameras",
    label: "Cameras",
    columns: ["Camera", "Simulation", "Sensor size", "Resolution", "Pixel pitch", "Mount", "Modes"],
    entries: catalog.cameras.map((c) => {
      const s = c.sensor,
        size = `${s.width_mm.toFixed(2)} × ${s.height_mm.toFixed(2)}`;
      return {
        href: `/cameras/${c.id}/`,
        brand: maker(c.maker),
        name: c.name,
        camera: c,
        stars: c.simulation.stars,
        mount: c.mounts,
        text: [
          keys.get(c.id),
          ...c.modes.flatMap((m) => [m.photosites, ...(m.recorded ?? [])].map((a) => a.join("x"))),
        ].join(" "),
        values: [
          `${size} mm`,
          s.photosites.join(" × "),
          s.pitch_um ? `${s.pitch_um.toFixed(3)} µm` : dash,
          mountNames(c.mounts) || dash,
          c.modes.length,
        ],
        brief: [size, "mm"],
      };
    }),
  },
  {
    key: "films",
    label: "Film stocks",
    columns: ["Stock", "Simulation", "Codes", "Balance", "EI daylight", "EI tungsten", "Process"],
    entries: catalog.films.map((f) => ({
      href: `/films/${f.id}/`,
      brand: maker(f.maker),
      name: f.name.replace(/ (\d{4}|35\d\d[DX][ID]|SO 214)$/, ""),
      film: f,
      stars: f.simulation.stars,
      text: `${keys.get(f.id)} ${f.process.toLowerCase()} ${f.kind.replace("colour", "color")} ${balance(f).toLowerCase()} ${tungsten(f) ? "tungsten" : f.exposure_index && !mono(f) ? "daylight" : ""}`,
      values: [
        f.codes.join(" / "),
        balance(f),
        f.exposure_index?.daylight ?? dash,
        f.exposure_index?.tungsten ?? dash,
        f.process,
      ],
      brief: [f.codes[0], f.process],
    })),
  },
];
