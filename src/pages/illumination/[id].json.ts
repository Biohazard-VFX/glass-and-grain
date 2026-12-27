import { designs } from "../../catalog";
import { illumination } from "../../../lib/illumination";
import type { CatalogDesign } from "../../../lib/load";
export const getStaticPaths = () =>
  designs.filter((d) => d.petzval_compatible).map((d) => ({ params: { id: d.id }, props: { d } }));
export function GET({ props: { d } }: { props: { d: CatalogDesign } }) {
  const profile = illumination(d);
  if (!profile) throw Error(d.id);
  return Response.json(profile);
}
