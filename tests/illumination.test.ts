import { test, expect } from "bun:test";
import { load } from "../lib/load";
import { build, field } from "../lib/optics";
import { illumination, sampleLoss } from "../lib/illumination";
const designs = load().catalog.designs;
const lens = designs.find((d) => d.id === "zeiss-master-prime-50-2004")!;
test("centre is the reference, half light is one stop, data ends at the model boundary", () => {
  const p = { height: [0, 10, 20], stops: [{ f: 2, light: [1, 0.5, 0.25] }] };
  expect(sampleLoss(p, 0, 0)).toBe(0);
  expect(sampleLoss(p, 0, 10)).toBe(1);
  expect(sampleLoss(p, 0, 20)).toBe(2);
  expect(sampleLoss(p, 0, 20.1)).toBeNull();
});
test("opening and closing the physical iris changes the falloff, not the sensor size", () => {
  const p = illumination(lens)!;
  const rim = p.height.at(-1)!;
  const full = field(build(lens), lens).at(-1)!;
  expect(p.stops[0].f).toBe(1.3);
  expect(p.stops.at(-1)!.f).toBe(16);
  expect(Math.abs(full.light - p.stops[0].light.at(-1)!)).toBeLessThan(0.06);
  expect(sampleLoss(p, 0, rim)!).toBeGreaterThan(sampleLoss(p, p.stops.length - 1, rim)! + 0.1);
  for (const { light } of p.stops) {
    expect(light[0]).toBe(1);
    expect(light.length).toBe(p.height.length);
    expect(light.every((x) => Number.isFinite(x) && x >= 0)).toBe(true);
  }
  expect(illumination(designs.find((d) => d.id === "zeiss-master-prime-65-2004")!)).toBeNull();
});
