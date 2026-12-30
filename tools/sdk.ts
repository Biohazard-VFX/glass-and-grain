/** Builds the SDK into public/sdk. */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { header } from "../lib/header";
import { load } from "../lib/load";
import { petzvalGrain, petzvalLens } from "../lib/petzval";

const { catalog } = load();
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const files: Record<string, string> = {
  "include/glass_and_grain.h": header(catalog, version),
  "catalog.json": JSON.stringify(catalog),
  "README.md": readFileSync("sdk/README.md", "utf8"),
  LICENSE: readFileSync("LICENSE", "utf8"),
  // catalog.json holds the measured camera responses, which keep their own license.
  "LICENSE-camera-responses": readFileSync("data/responses/LICENSE", "utf8"),
};
files["MAKER-TERMS.md"] = `# Curves read from makers' documents

The MIT License doesn't cover the lens curves (\`performance\`) and film curves in catalog.json, or the film grain files worked out from them. We can't license them to you. Each maker's own terms apply, and \`curve_terms\` on a record says whose. To have something removed: https://glassandgrain.dev/takedown/

${Object.values(catalog.terms).map((t) => `- ${t.name}: ${t.url ? `${t.says}. ${t.url}` : "We found no terms on its site"}`).join("\n")}

Read on the makers' own sites. They can change.
`;
for (const d of catalog.designs) if (d.petzval_compatible) files[`petzval/lenses/${d.id}.json`] = `${JSON.stringify(petzvalLens(d), null, 1)}\n`;
for (const f of catalog.films) {
  const grain = petzvalGrain(f);
  if (grain) files[`petzval/grain/${f.id.replace("/", "-")}.json`] = `${JSON.stringify(grain)}\n`;
}

rmSync("public/sdk", { recursive: true, force: true });
mkdirSync("public/sdk", { recursive: true });
writeFileSync("public/sdk/glass_and_grain.h", files["include/glass_and_grain.h"]);
// A fixed date keeps the archive the same for the same data.
const zip = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [`glass-and-grain/${k}`, strToU8(v)])), { level: 9, mtime: new Date("2026-01-01T00:00:00Z") });
writeFileSync("public/sdk/glass-and-grain.zip", zip);
console.log(`SDK: ${Object.keys(files).length} files, ${(zip.length / 1024).toFixed(0)} KB`);
