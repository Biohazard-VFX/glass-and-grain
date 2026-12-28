import { check } from "~/lib/check";
import { type Catalog, load } from "~/lib/load";

const { catalog, problems } = load();
const all = problems.length ? problems : check(catalog);
if (all.length) throw new Error(all.join("\n"));

export const { makers, cameras, lenses, designs, films, formats, mounts, colour, measurements }: Catalog = catalog;
export { catalog };
export const REPO = "https://github.com/Biohazard-VFX/glass-and-grain";
export const maker = (id: string) => makers[id].name;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
