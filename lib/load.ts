/** Reads data/ and checks it. The path of a file is its id. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import type { z } from "zod";
import { petzvalCompatible } from "./petzval";
import { cameraStars, filmStars, lensStars, type Simulation } from "./stars";
import { type Camera, type Claim, type Colour, type Design, type Film, type Format, KINDS, type Kind, type Measurement, makers as makersSchema, terms as termsSchema, type Mount, type Noise, type Response, type Series } from "./schema";

/** Curves on a record that stay under their maker's terms. They are not MIT. */
export interface CurveTerms { owner: string; covers: string[]; says?: string; url?: string; permission: "none" | "granted" }
export const CURVES = ["characteristic", "sensitometry", "granularity", "mtf", "spectral", "dye"] as const;

/** Worked out on loading, so no file can claim it. */
export type CatalogDesign = Design & { petzval_compatible: boolean };
/** petzval_design is a patent design of this lens that Petzval can simulate. */
export type CatalogSeries = Omit<Series, "lenses"> & { lenses: (Series["lenses"][number] & { petzval_design?: string; simulation: Simulation; curve_terms?: CurveTerms[] })[] };
export type CatalogCamera = Camera & { simulation: Simulation };
export type CatalogFilm = Film & { simulation: Simulation; curve_terms?: CurveTerms[] };

export interface Catalog {
  makers: Record<string, { name: string; url: string }>;
  terms: z.infer<typeof termsSchema>;
  cameras: CatalogCamera[];
  lenses: CatalogSeries[];
  designs: CatalogDesign[];
  films: CatalogFilm[];
  formats: Format[];
  mounts: Mount[];
  colour: Colour[];
  /** One physical lens each. They never change what the maker published. */
  measurements: Measurement[];
  /** Measured color response, one per camera. Apache License 2.0, not MIT. */
  responses: Response[];
  /** Measured sensor noise, one per camera. */
  noise: Noise[];
}

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));

export function load(root = join(process.cwd(), "data")): { catalog: Catalog; problems: string[] } {
  const problems: string[] = [];
  const catalog: Record<string, unknown> = { makers: makersSchema.parse(json(join(root, "makers.json"))), terms: termsSchema.parse(json(join(root, "terms.json"))) };
  for (const kind of Object.keys(KINDS) as Kind[]) {
    const folder = join(root, kind);
    // Git keeps no empty folders, so a kind without records has none.
    const files = !existsSync(folder) ? [] : readdirSync(folder, { recursive: true }).map(String).filter((f) => f.endsWith(".json")).sort();
    catalog[kind] = files.flatMap((file) => {
      const id = relative(folder, join(folder, file)).replace(/\\/g, "/").replace(/\.json$/, "");
      const parsed = KINDS[kind].safeParse(json(join(folder, file)));
      if (!parsed.success) {
        problems.push(...parsed.error.issues.map((i) => `${kind}/${file}: ${i.path.join(".")}: ${i.message}`));
        return [];
      }
      return [{ id, ...parsed.data }];
    });
  }
  const done = catalog as unknown as Catalog;
  for (const d of done.designs) {
    d.petzval_compatible = petzvalCompatible(d);
    if (!d.lens || !d.petzval_compatible) continue;
    const lens = done.lenses.flatMap((s) => s.lenses.map((l) => ({ id: `${s.id}/${l.id}`, l }))).find((x) => x.id === d.lens);
    if (lens) lens.l.petzval_design = d.id;
  }
  for (const s of done.lenses) for (const l of s.lenses) l.simulation = lensStars(l);
  for (const r of done.cameras) r.simulation = cameraStars(r, done.responses.some((q) => q.camera === r.id), done.noise.some((q) => q.camera === r.id));
  for (const r of done.films) r.simulation = filmStars(r);
  for (const s of done.lenses) for (const l of s.lenses) if (l.performance) l.curve_terms = curveTerms(done, s, [[`lenses.${l.id}.performance`, "performance"]]);
  for (const f of done.films) {
    const own = CURVES.filter((k) => f[k]);
    if (own.length) f.curve_terms = curveTerms(done, f, own.map((k) => [k, k]));
  }
  return { catalog: done, problems };
}

/** Groups a record's curves by whose document they were read from. */
function curveTerms(c: Catalog, r: Pick<Film, "sources" | "evidence">, curves: [path: string, name: string][]): CurveTerms[] {
  const found = new Map<string, CurveTerms>();
  for (const [path, name] of curves) {
    const source = claimFor(r.evidence, path)?.source;
    const publisher = source ? r.sources[source]?.publisher : undefined;
    const t = Object.values(c.terms).find((o) => o.publishers.includes(publisher!));
    if (!t) continue;
    const one = found.get(t.name) ?? { owner: t.name, covers: [], says: t.says, url: t.url, permission: t.permission };
    one.covers.push(name);
    found.set(t.name, one);
  }
  return [...found.values()];
}

/** Where a value came from: the closest claim at or above its path. */
export function claimFor(evidence: Record<string, Claim>, path: string): (Claim & { path: string }) | undefined {
  const parts = path.split(".");
  for (let n = parts.length; n > 0; n--) {
    const key = parts.slice(0, n).join(".");
    if (evidence[key]) return { ...evidence[key], path: key };
  }
  return evidence["*"] && { ...evidence["*"], path: "*" };
}
