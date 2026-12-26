/** Reads data/ and checks it. The path of a file is its id. */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { type Camera, type Claim, type Colour, type Design, type Film, type Format, KINDS, type Kind, makers as makersSchema, type Mount, type Series } from "./schema";

export interface Catalog {
  makers: Record<string, { name: string; url: string }>;
  cameras: Camera[];
  lenses: Series[];
  designs: Design[];
  films: Film[];
  formats: Format[];
  mounts: Mount[];
  colour: Colour[];
}

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));

export function load(root = join(process.cwd(), "data")): { catalog: Catalog; problems: string[] } {
  const problems: string[] = [];
  const catalog: Record<string, unknown> = { makers: makersSchema.parse(json(join(root, "makers.json"))) };
  for (const kind of Object.keys(KINDS) as Kind[]) {
    const folder = join(root, kind);
    const files = readdirSync(folder, { recursive: true }).map(String).filter((f) => f.endsWith(".json")).sort();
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
  return { catalog: catalog as unknown as Catalog, problems };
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
