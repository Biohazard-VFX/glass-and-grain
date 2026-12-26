/** Checks every record. Exits with an error if anything is wrong. */
import { check } from "../lib/check";
import { load } from "../lib/load";

const { catalog, problems } = load();
const all = problems.length ? problems : check(catalog);
for (const p of all) console.error(p);
const { makers, ...kinds } = catalog;
console.log(Object.entries(kinds).map(([k, v]) => `${v.length} ${k}`).join(", "));
if (all.length) {
  console.error(`${all.length} problems`);
  process.exit(1);
}
