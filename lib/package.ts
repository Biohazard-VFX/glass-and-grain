import { dollyAllowed } from "./dolly";
import { fieldOfView, fitsArea } from "./geometry";
import type { inventory } from "./inventory";
export interface Guide {
  ratio: number;
  x: number;
  y: number;
  scale: number;
}
interface Size {
  w: number;
  h: number;
}
export interface Optics {
  mm: number;
  squeeze: number;
  circle: number;
  area?: readonly number[];
  factor: number;
  filter: number;
}
// Coordinates are fractions of the squeezed gate, with (0,0) at the optical axis.
export function project(g: Size, squeeze: number, line: Guide) {
  const ratio = line.ratio / squeeze;
  const w = Math.min(g.w, g.h * ratio) * line.scale,
    h = Math.min(g.h, g.w / ratio) * line.scale;
  const x = g.w * line.x,
    y = g.h * line.y;
  const dx = Math.abs(x) + w / 2,
    dy = Math.abs(y) + h / 2;
  return { w, h, x, y, required: 2 * Math.hypot(dx, dy), inside: dx <= g.w / 2 + 1e-8 && dy <= g.h / 2 + 1e-8 };
}
export function measure(g: Size, lens: Optics, line?: ReturnType<typeof project>) {
  const required = line?.required ?? Math.hypot(g.w, g.h);
  const diameter = lens.circle * lens.factor,
    mm = lens.mm * lens.factor;
  const area = !diameter && lens.area ? lens.area.map((n) => n * lens.factor) : undefined;
  const within =
    area && fitsArea(area, line ? line.w + 2 * Math.abs(line.x) : g.w, line ? line.h + 2 * Math.abs(line.y) : g.h);
  return {
    area,
    mm,
    diameter,
    required,
    covered: diameter > 0 ? diameter + 1e-8 >= required : within ? true : null,
    stops: 2 * Math.log2(lens.factor) + lens.filter,
    ...fieldOfView(mm, g.w, g.h, lens.squeeze),
  };
}
export type Inventory = ReturnType<typeof inventory>;
export type Lens = Inventory["lenses"][number];
export interface Shot extends Size, Optics {
  gate: string;
  mode: string;
  px: number;
  py: number;
  lens: string;
  stop: number;
  focus: number;
  line: number;
  lines: Guide[];
  stock: string;
  grain: number;
  dolly: boolean;
}
export interface Workspace {
  slots: Shot[];
  active: number;
  side: [number, number];
  common: boolean;
  scene: "day" | "night" | "portrait" | "closeup";
  view: "A" | "B" | "wipe";
  split: number;
  guides: boolean;
  frameOnly: boolean;
  ev: number;
  rev: string;
}
export const pin = "f292915d9da2896206acecd634aabe473621c7a4";
export const clip = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi));
export function fit(g: Size, squeeze: number, line: Guide) {
  const { w, h } = project(g, squeeze, line);
  const x = Math.max(0, (1 - w / g.w) / 2),
    y = Math.max(0, (1 - h / g.h) / 2);
  return { ...line, x: clip(line.x, -x, x), y: clip(line.y, -y, y) };
}
export function compatible(s: Shot, l: Lens, guide?: Guide) {
  const ex = guide ? project(s, l.squeeze, guide) : undefined;
  if (ex && !ex.inside) return false;
  return measure(s, { ...s, ...l }, ex).covered;
}
export function gateFor(lib: Inventory, s: Shot) {
  const g = lib.gates.find((g) => g.id === s.gate);
  return { g, m: g?.modes.find((m) => m.id === s.mode) };
}
export function setGate(lib: Inventory, s: Shot, id: string, mode?: string) {
  if (id === "custom") {
    s.gate = s.mode = "custom";
    return;
  }
  const g = lib.gates.find((q) => id === q.id);
  const m = mode ? g?.modes.find((q) => q.id === mode) : g?.modes[0];
  if (!m) throw Error("Unknown gate or recording mode");
  if (!s.lens && s.squeeze === 1 && m.squeeze) s.squeeze = m.squeeze;
  const [px, py] = m.records[0] ?? [0, 0];
  Object.assign(s, { gate: id, mode: m.id, w: m.w, h: m.h, px, py });
  s.lines = s.lines.map((l) => fit(s, s.squeeze, l));
}
export function setLens(s: Shot, l?: Lens) {
  s.lens = l?.id ?? "";
  if (l?.area) s.area = l.area;
  else delete s.area;
  if (l) {
    s.mm = l.mm;
    s.circle = l.circle;
    s.squeeze = l.squeeze;
    s.stop = Math.max(s.stop, l.stop || 1);
    s.lines = s.lines.map((v) => fit(s, s.squeeze, v));
  }
}
export const guide = (ratio = 16 / 9): Guide => ({ ratio, scale: 1, x: 0, y: 0 });
export function initial(lib: Inventory, play = false): Workspace {
  const build = (id: string, mm: number) => {
    const s: Shot = {
      gate: "",
      mode: "",
      w: 36,
      h: 24,
      px: 4096,
      py: 2160,
      lens: "",
      mm,
      squeeze: 1,
      factor: 1,
      filter: 0,
      circle: 43.3,
      stop: 2,
      focus: 3500,
      stock: "",
      grain: 1,
      dolly: false,
      line: 0,
      lines: [guide()],
    };
    setGate(lib, s, id);
    return s;
  };
  const a = build("arri/alexa-mini-lf", 50),
    b = build("arri/alexa-35", 35);
  if (play) {
    setGate(lib, a, "arri/alexa-mini-lf", "4.5k-lf-2.39x1");
    setGate(lib, b, "arri/alexa-35", "4k-2x1");
    setLens(
      a,
      lib.lenses.find((l) => l.id === "zeiss-master-prime-50-2004"),
    );
    setLens(
      b,
      lib.lenses.find((l) => l.id === "zeiss-super-speed-35-1975"),
    );
    a.focus = 2650;
    a.stop = 1.4;
    b.focus = 2020;
    b.stop = 2.8;
    a.lines = [guide(2.39)];
    b.lines = [guide(2.39)];
  }
  return {
    slots: [a, b],
    active: 0,
    side: [0, 1],
    common: false,
    view: "A",
    scene: "portrait",
    split: 0.63,
    guides: !play,
    frameOnly: false,
    ev: 0,
    rev: pin,
  };
}
export function encode(q: Workspace) {
  const p = new URLSearchParams();
  p.set("rev", q.rev);
  if (q.slots.some((s) => s.area)) p.set("areas", q.slots.map((s) => s.area?.join("x") ?? "").join(","));
  if (q.slots.some((s) => s.dolly)) p.set("rail", q.slots.map((s) => (s.dolly ? "1" : "0")).join(""));
  if (q.slots.some((s) => s.grain !== 1)) p.set("grain", q.slots.map((s) => s.grain).join(","));
  for (const s of q.slots) {
    p.append("camera", s.gate + "@" + s.mode);
    p.append(
      "kit",
      [
        s.w,
        s.h,
        s.px,
        s.py,
        s.lens,
        s.mm,
        s.squeeze,
        s.circle,
        s.factor,
        s.filter,
        s.focus,
        s.stop,
        s.stock,
        s.line,
        ...s.lines.map((l) => [l.ratio, l.scale, l.x, l.y].join(":")),
      ].join(","),
    );
  }
  p.set("view", [q.active, ...q.side, q.view, q.split, q.scene, +q.common, +q.guides, +q.frameOnly, q.ev].join(","));
  return (
    "?" + p.toString().replaceAll("%2F", "/").replaceAll("%2C", ",").replaceAll("%40", "@").replaceAll("%3A", ":")
  );
}
export function decode(lib: Inventory, query: string, play = false) {
  const p = new URLSearchParams(query),
    q = initial(lib, play),
    cams = p.getAll("camera"),
    kits = p.getAll("kit");
  function check(ok: unknown): asserts ok {
    if (!ok) throw Error("Invalid camera package");
  }
  function num(s: string, min = 0, max = 100000, int = false) {
    const v = Number(s);
    check(s && Number.isFinite(v) && v >= min && v <= max && (!int || Number.isInteger(v)));
    return v;
  }
  if (p.has("rev") && p.get("rev") !== pin) throw Error("This package uses a different catalog revision.");
  check(cams.length <= 4 && (!kits.length || cams.length === kits.length));
  if (cams.length)
    q.slots = cams.map((c, i) => {
      const [id, mode] = c.split("@");
      const s = structuredClone(q.slots[0]);
      setGate(lib, s, id, mode);
      if (kits.length) {
        const a = kits[i].split(",");
        check(a.length >= 14 && a.length <= 18);
        const [w, h, px, py] = [
          num(a[0], 0.1, 500),
          num(a[1], 0.1, 500),
          num(a[2], 0, 100000, true),
          num(a[3], 0, 100000, true),
        ];
        if (id === "custom") {
          check(px && py);
        } else {
          const { g, m } = gateFor(lib, s);
          check(
            m &&
              w === m.w &&
              h === m.h &&
              (g?.kind === "film" ? px === 0 && py === 0 : m.records.some((r) => r[0] === px && r[1] === py)),
          );
        }
        Object.assign(s, {
          w,
          h,
          px,
          py,
          lens: a[4],
          mm: num(a[5], 0.1, 5000),
          squeeze: num(a[6], 0.1, 10),
          circle: num(a[7], 0, 1000),
          factor: num(a[8], 0.1, 10),
          filter: num(a[9], 0, 24),
          focus: num(a[10], 1, 1e8),
          stop: num(a[11], 0.1, 128),
          stock: a[12],
        });
        check(!s.lens || lib.lenses.some((l) => l.id === s.lens && l.mm <= s.mm && s.mm <= (l.tele || l.mm)));
        check(!s.stock || lib.stocks.some((f) => f.id === s.stock));
        s.line = num(a[13], 0, Math.max(0, a.length - 15), true);
        s.lines = a.slice(14).map((str) => {
          const [r, t, x, y] = str.split(":");
          const l = { ratio: num(r, 0.1, 10), scale: num(t, 0.05, 1), x: num(x, -0.5, 0.5), y: num(y, -0.5, 0.5) };
          check(project(s, s.squeeze, l).inside);
          return l;
        });
      } else {
        s.lens = "";
        s.circle = p.has("circle") ? num(p.get("circle")!, 0, 1000) : 0;
        s.squeeze = lib.gates.find((g) => g.id === s.gate)?.modes.find((m) => m.id === s.mode)?.squeeze ?? 1;
      }
      return s;
    });
  if (!kits.length) {
    const scene = p.get("scene");
    if (scene) {
      check(scene === "portrait" || scene === "closeup" || scene === "night" || scene === "day");
      q.scene = scene;
      if (scene === "closeup") for (const s of q.slots) s.focus = 1240;
    }
    if (p.has("mm")) {
      q.slots[0].mm = num(p.get("mm")!, 0.1, 5000);
      q.slots[0].lens = "";
    }
    if (p.has("lens")) {
      const l = lib.lenses.find((l) => l.id === p.get("lens"));
      check(l);
      setLens(q.slots[0], l);
    }
    if (p.has("circle")) for (const s of q.slots) s.circle = num(p.get("circle")!, 0, 1000);
    if (p.has("stock")) {
      const stock = p.get("stock")!;
      check(lib.stocks.some((f) => f.id === stock));
      q.slots[0].stock = stock;
    }
  }
  const parseArea = (value: string) => {
    const dims = value.split("x");
    check(dims.length === 2);
    return dims.map((v) => num(v, 0.1, 1000));
  };
  if (!kits.length && p.has("area") && !p.has("circle")) {
    const area = parseArea(p.get("area")!);
    for (const s of q.slots)
      if (!s.lens) {
        s.circle = 0;
        s.area = area;
      }
  }
  if (p.has("areas")) {
    const entries = p.get("areas")!.split(",");
    check(entries.length === q.slots.length);
    entries.forEach((a, i) => {
      if (a) q.slots[i].area = parseArea(a);
    });
  }
  if (p.has("grain")) {
    const gains = p.get("grain")!.split(",");
    check(gains.length === q.slots.length);
    q.slots.forEach((s, i) => {
      s.grain = num(gains[i], 0.25, 4);
      check([0.25, 0.5, 1, 1.5, 2, 3, 4].includes(s.grain));
    });
  }
  if (q.slots.length === 1) q.side = [0, -1];
  if (p.has("view")) {
    const [active, a, b, v, t, key, c, g, f, ev] = p.get("view")!.split(",");
    const idx = (x: string) => num(x, 0, q.slots.length - 1, true);
    q.active = idx(active);
    q.side = [idx(a), b === "-1" ? -1 : idx(b)];
    check(
      q.side[0] !== q.side[1] &&
        (v === "A" || ((v === "B" || v === "wipe") && q.side[1] !== -1)) &&
        (key === "day" || key === "night" || key === "portrait" || key === "closeup"),
    );
    q.view = v;
    q.scene = key;
    q.split = num(t, 0, 1);
    q.common = !!num(c, 0, 1, true) && q.side[1] !== -1;
    q.guides = !!num(g, 0, 1, true);
    q.frameOnly = !!num(f, 0, 1, true);
    q.ev = num(ev, -3, 3);
    check([-3, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 3].includes(q.ev));
  }
  if (p.has("rail")) {
    const flags = p.get("rail")!;
    check(flags.length === q.slots.length && /^[01]+$/.test(flags));
    q.slots.forEach((s, i) => {
      s.dolly = flags[i] === "1";
      check(!s.dolly || dollyAllowed(q.scene, s));
    });
  }
  return q;
}
