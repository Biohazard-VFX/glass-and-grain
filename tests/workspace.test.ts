import { expect, test } from "bun:test";
import { measure, project, fit, compatible, encode, decode, initial } from "../lib/package";
const gate = { w: 36.7, h: 25.54 };
const setup = { mm: 35, squeeze: 1, circle: 43.3, factor: 1, filter: 0 };
test("LF open gate misses a circle that clears the HD extraction", () => {
  const guide = project(gate, 1, { ratio: 16 / 9, x: 0, y: 0, scale: 1 });
  expect(guide.required).toBeCloseTo(42.10765, 4);
  expect(measure(gate, setup).covered).toBe(false);
  expect(measure(gate, setup, guide).covered).toBe(true);
});
import { load } from "../lib/load";
import { inventory } from "../lib/inventory";
const lib = inventory(load().catalog);
test("An offset guide reaches the farthest physical corner and stops at the gate edge", () => {
  const l = fit(gate, 2, { ratio: 2.39, x: 0.9, y: -0.8, scale: 0.5 });
  const f = project(gate, 2, l);
  expect(f.inside).toBe(true);
  expect(f.w).toBeCloseTo(15.26, 2);
  expect(f.required).toBeCloseTo(44.712, 3);
});
test("adapters change focal length, circle and stop loss but not gate dimensions", () => {
  const a = measure(gate, { ...setup, factor: 2, filter: 1 });
  expect(a.mm).toBe(70);
  expect(a.stops).toBe(3);
  expect(a.diameter).toBe(86.6);
  expect(measure(gate, { ...setup, circle: 0 }).covered).toBeNull();
});
test("reverse search tests each lens at its own squeeze and individual circle", () => {
  const q = initial(lib);
  const s = q.slots[0];
  const u = lib.lenses.find((a) => a.id === "cooke/s8-i-ff/18")!;
  expect(compatible(s, u)).toBe(false);
  expect(compatible(s, u, s.lines[0])).toBe(true);
  expect(
    compatible(
      s,
      lib.lenses.find((a) => a.id === "arri/signature-prime/47")!,
    ),
  ).toBe(true);
});
test("share state preserves independent gates, exact squeeze, active side and custom dimensions", () => {
  const q = initial(lib);
  const s = q.slots[0];
  s.squeeze = 1.63794;
  s.factor = 0.71;
  q.side = [1, 0];
  q.active = 1;
  Object.assign(q.slots[1], { gate: "custom", mode: "custom", w: 23.1, h: 18.321, px: 6592, py: 2800 });
  expect(decode(lib, encode(q))).toEqual(q);
  expect(decode(lib, "?camera=arri/alexa-35@3.3k-6x5&circle=43.3").slots[0]).toMatchObject({
    w: 20.22,
    h: 16.95,
    circle: 43.3,
    lens: "",
  });
  expect(decode(lib, "?lens=cooke/anamorphic-i-s35/50").slots[0]).toMatchObject({ mm: 50, squeeze: 2, circle: 31.1 });
  expect(() => decode(lib, "?kit=%7B%7D")).toThrow();
});
test("reject stale and inconsistent package parameters without changing the selected model", () => {
  const q = initial(lib, true);
  q.slots[0].line = 1;
  q.slots[0].lines.push({ ratio: 1, scale: 0.75, x: 0.04, y: 0 });
  const url = encode(q);
  expect(decode(lib, url, true)).toEqual(q);
  expect(() => decode(lib, url.replace(q.rev, "0".repeat(40)))).toThrow();
  expect(() => decode(lib, url.replace("49.99,1,", "50.01,1,"))).toThrow();
  expect(() => decode(lib, "?camera=arri/alexa-35@not-a-mode")).toThrow();
});
test("a grain strength override belongs only to its assigned shot and survives sharing", () => {
  const q = initial(lib, true);
  q.slots[1].stock = "kodak/5219";
  q.slots[1].grain = 2;
  const restored = decode(lib, encode(q), true);
  expect(restored.slots[0].grain).toBe(1);
  expect(restored.slots[1].grain).toBe(2);
  expect(() => decode(lib, "?grain=400")).toThrow();
});
test("the synthetic close-up round-trips separately from the studio camera settings", () => {
  const q = initial(lib, true);
  q.scene = "closeup";
  q.slots[0].focus = 1240;
  q.slots[1].focus = 1240;
  expect(decode(lib, encode(q), true)).toEqual(q);
  expect(decode(lib, "?scene=closeup", true).slots[0].focus).toBe(1240);
  expect(decode(lib, "?scene=portrait", true).scene).toBe("portrait");
});

import { dollyPose, dollyAllowed, setRailFocal } from "../lib/dolly";
test("counter-zoom moves the entrance pupil, preserves the subject plane and changes background size", () => {
  const q = initial(lib, true);
  const a = q.slots[0];
  expect(a.dolly).toBe(false);
  a.dolly = true;
  const near = dollyPose("portrait", 35),
    far = dollyPose("portrait", 75);
  expect(near.forward).toBeCloseTo(756, 3);
  expect(far.forward).toBeCloseTo(-1260, 3);
  expect(35 / (2520 - near.forward)).toBeCloseTo(75 / (2520 - far.forward), 9);
  expect(35 / (9470 - near.forward)).toBeLessThan(75 / (9470 - far.forward));
  expect(() => dollyPose("closeup", 50)).toThrow();
  expect(() => dollyPose("portrait", 15)).toThrow();
  setRailFocal(a, 60);
  expect(a.lens).toBe("");
  expect(a.mm).toBe(60);
  expect(dollyAllowed("portrait", a)).toBe(true);
  expect(decode(lib, encode(q), true)).toEqual(q);
  expect(q.slots[1].dolly).toBe(false);
  expect(() => decode(lib, encode(q).replace("portrait", "closeup"), true)).toThrow();
});

test("published areas prove coverage only for contained extractions, including shifts and optics", () => {
  const q = decode(lib, "?area=36.7x25.54");
  const s = q.slots[0];
  expect(s.circle).toBe(0);
  expect(measure(s, s).covered).toBe(true);
  expect(decode(lib, encode(q))).toEqual(q);
  expect(measure({ ...s, w: 38 }, s).covered).toBeNull();
  expect(measure(s, { ...s, circle: 30 }).covered).toBe(false);
  const t = decode(lib, "?lens=atlas/mercury/24").slots[0];
  expect(t.area).toEqual([36.7, 25.54]);
  expect(t.squeeze).toBe(1.5);
  const large = { w: 44, h: 33 };
  const g = { ratio: 2, scale: 0.65, x: 0, y: 0 };
  expect(measure(large, t, project(large, 1.5, g)).covered).toBe(true);
  expect(measure(large, t, project(large, 1.5, { ...g, x: 0.14 })).covered).toBeNull();
  expect(measure(large, { ...t, factor: 1.4 }).covered).toBe(true);
  expect(decode(lib, "?circle=32&area=44x33").slots[0].circle).toBe(32);
  expect(() => decode(lib, "?area=-2x30")).toThrow();
});
