import { test, expect } from "bun:test";
import { initial, encode, decode, setLens, pin } from "../lib/package";
import { load } from "../lib/load";
import { inventory } from "../lib/inventory";
import { restore, shotDocument, lossRows } from "../lib/prep";
const lib = inventory(load().catalog);
test("the camera kit roundtrips with guide offsets, grain and split but not arbitrary URLs", () => {
  const q = initial(lib, true);
  q.view = "wipe";
  q.slots[1].stock = "kodak/5218";
  q.slots[1].grain = 2;
  q.slots[0].lines[0].scale = 0.8;
  q.slots[0].lines[0].x = 0.03;
  const data = { format: "glass-and-grain.package/1", ...q, url: "https://other.invalid" };
  expect(encode(restore(lib, data))).toBe(encode(q));
  expect(() => restore(lib, { ...data, rev: "not-current" })).toThrow();
  expect(() => restore(lib, { ...data, slots: [] })).toThrow();
  expect(() => restore(lib, { ...data, slots: [{ ...q.slots[0], mm: -4 }] })).toThrow();
});
test("native shot carries exact prescription, physical gate and focus, never a fitted stand-in", () => {
  const s = initial(lib, true).slots[0];
  const doc = shotDocument(lib, s);
  expect(doc.lens).toBe("zeiss-master-prime-50-2004.json");
  expect(doc.frame.width).toBe(s.px);
  expect(doc.history).toEqual({});
  expect(doc.state.focus_mm).toBe(s.focus);
  s.factor = 2;
  expect(() => shotDocument(lib, s)).toThrow();
  s.factor = 1;
  setLens(
    s,
    lib.lenses.find((l) => l.id === "arri/master-prime/75"),
  );
  expect(() => shotDocument(lib, s)).toThrow();
});
test("loss cells use exact stops and physical gate radius, not extrapolated corners", () => {
  const p = {
    height: [0, 5],
    stops: [
      { f: 2, light: [1, 0.5] },
      { f: 4, light: [1, 0.75] },
    ],
  };
  expect(lossRows(p, 8, 6)[0].corner).toBe(1);
  expect(lossRows(p, 8, 8)[0].corner).toBeNull();
  expect(lossRows(p, 8, 6)[1].side).toBeCloseTo(-Math.log2(0.8));
});
test("playground uses the expanded catalog and only stocks with profiles", () => {
  expect(pin).toMatch(/^[a-f0-9]{40}$/);
  expect(lib.stocks.filter((f) => f.grain).length).toBeGreaterThanOrEqual(17);
  expect(lib.lenses.find((l) => l.id === "leica-summilux-35-aspherical-1990")?.prescription).toBeTruthy();
});

test("a round fisheye doesn't claim the area its set covers", () => {
  const area = (id: string) => lib.lenses.find((l) => l.id === id)!.area;
  expect(area("canon/new-fd/7.5-f5.6-fisheye")).toBeUndefined();
  expect(area("canon/new-fd/15-f2.8-fisheye")).toEqual([36, 24]);
});
