/** The whole API, written out as files at build time. */
import type { APIRoute } from "astro";
import { z } from "zod";
import { rows } from "~/lib/geometry";
import { petzvalFiles, petzvalGrain } from "~/lib/petzval";
import { KINDS, type Kind } from "~/lib/schema";
import { catalog, designs, films } from "../../../catalog";
import { version } from "../../../../package.json";

const kinds = Object.keys(KINDS) as Kind[];
const files: Record<string, unknown> = {
  catalog,
  makers: catalog.makers,
  terms: catalog.terms,
  search: rows(catalog),
  index: {
    name: "Glass and Grain",
    version,
    license: "MIT, except responses and the curves read from makers' documents",
    other_licenses: { responses: { license: "Apache-2.0", text: "https://github.com/Biohazard-VFX/glass-and-grain/blob/main/data/responses/LICENSE" }, curves: { license: "Each maker's own terms, listed under curve_terms on the record", text: "https://glassandgrain.dev/terms/", list: "/api/v1/terms.json" } },
    credits: { noise: { measured_by: "William J. Claff, Photons to Photos", url: "https://www.photonstophotos.net/", note: "Published here with his permission. Credit him when you pass it on." } },
    takedown: "https://glassandgrain.dev/takedown/",
    commit: process.env.CF_PAGES_COMMIT_SHA ?? null,
    counts: { ...Object.fromEntries(kinds.map((k) => [k, catalog[k].length])), individual_lenses: catalog.lenses.reduce((n, s) => n + s.lenses.length, 0) },
    files: Object.fromEntries(["catalog", "makers", "terms", "search", ...kinds].map((k) => [k, `/api/v1/${k}.json`])),
    record: "/api/v1/{kind}/{id}.json",
    schema: "/api/v1/schema/{kind}.json",
    petzval: { lens: "/api/v1/petzval/lenses/{design}.json", grain: "/api/v1/petzval/grain/{film, with / as -}.json" },
    sdk: { header: "/sdk/glass_and_grain.h", archive: "/sdk/glass-and-grain.zip" },
    mcp: "/mcp",
  },
};
for (const k of kinds) {
  files[k] = catalog[k];
  files[`schema/${k}`] = z.toJSONSchema(KINDS[k]);
  for (const r of catalog[k]) files[`${k}/${r.id}`] = r;
}
for (const d of designs) if (d.petzval_compatible) for (const f of petzvalFiles(d)) files[`petzval/lenses/${f.key}`] = f.doc;
for (const f of films) {
  const grain = petzvalGrain(f);
  if (grain) files[`petzval/grain/${f.id.replace("/", "-")}`] = grain;
}

export const getStaticPaths = () => Object.keys(files).map((path) => ({ params: { path } }));
export const GET: APIRoute = ({ params }) => new Response(JSON.stringify(files[params.path!]));
