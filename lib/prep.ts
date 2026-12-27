import { decode, encode, pin, type Inventory, type Shot, type Workspace } from "./package";
import { sampleLoss, type Profile } from "./illumination";

// Never navigate to an imported URL or trust a saved viewer handle. Resolve the kit
// through the same checks as a shared link, against this installed catalog.
export function restore(lib: Inventory, value: unknown) {
  const data = value as Workspace & { format: string };
  if (
    data?.format !== "glass-and-grain.package/1" ||
    !Array.isArray(data.slots) ||
    !data.slots.length ||
    data.slots.length > 4
  )
    throw Error("Choose a Glass and Grain package.");
  if (data.rev !== pin) throw Error("This package needs a different catalog revision.");
  const query = encode(data);
  const clean = decode(lib, query);
  if (encode(clean) !== query) throw Error("Invalid camera package");
  return clean;
}
export function shotDocument(lib: Inventory, s: Shot) {
  const lens = lib.lenses.find((l) => l.id === s.lens);
  if (
    !lens?.prescription ||
    ("study" in lens && lens.study) ||
    s.factor !== 1 ||
    s.squeeze !== lens.squeeze ||
    s.mm !== lens.mm ||
    s.stop < lens.stop
  )
    throw Error("Choose a compatible lens without an adapter.");
  const width = s.px || 4096,
    height = s.py || Math.round((width * s.h) / s.w);
  return {
    format: "petzval.shot/2",
    history: {},
    lens: lens.prescription + ".json",
    frame: { width, height, sensor_width_mm: s.w, sensor_height_mm: s.h },
    state: { focus_mm: s.focus, f_number: s.stop },
  };
}
export function lossRows(p: Profile, w: number, h: number) {
  return p.stops.map(({ f }, i) => ({
    f,
    side: sampleLoss(p, i, w / 2),
    corner: sampleLoss(p, i, Math.hypot(w, h) / 2),
  }));
}
