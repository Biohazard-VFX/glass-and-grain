/** Checks every record. Exits with an error if anything is wrong. */
import { existsSync } from "node:fs";
import { check } from "../lib/check";
import { load } from "../lib/load";

for (const path of ["PRODUCT.md", "DESIGN.md", "docs/workspace.md", "spec", "specs"]) {
  if (existsSync(path)) throw Error(`${path}: keep product specifications in the studio specification set`);
}

const { catalog, problems } = load();
const all = problems.length ? problems : check(catalog);
for (const p of all) console.error(p);
const { makers, terms, ...kinds } = catalog;
console.log(Object.entries(kinds).map(([k, v]) => `${v.length} ${k}`).join(", "));
if (all.length) {
  console.error(`${all.length} problems`);
  process.exit(1);
}
