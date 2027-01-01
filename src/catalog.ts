import { check } from "~/lib/check";
import { type Catalog, load } from "~/lib/load";

const { catalog, problems } = load();
const all = problems.length ? problems : check(catalog);
if (all.length) throw new Error(all.join("\n"));

export const { makers, terms, cameras, lenses, designs, films, formats, mounts, colour, measurements, responses, noise }: Catalog = catalog;
export { catalog };
export const EMAIL = "hello@biohazardvfx.com";
export const REPO = "https://github.com/Biohazard-VFX/glass-and-grain";
export const maker = (id: string) => makers[id].name;
/** PL / EF / Nikon F. Short ids are the common names, so MFT stays MFT. */
export const mountNames = (ids: string[]) => ids.map((id) => (id.length > 3 ? mounts.find((m) => m.id === id)!.name : id.toUpperCase())).join(" / ");
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
