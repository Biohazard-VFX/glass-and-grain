import { describe, expect, test } from "bun:test";
import { check } from "../lib/check";
import { encode, pieceAt, pieces } from "../lib/curve";
import { coverage, fieldOfView, fitsArea, rows, search } from "../lib/geometry";
import { claimFor, CURVES, load } from "../lib/load";
import { measurement } from "../lib/schema";
import { filmStars, lensStars } from "../lib/stars";
import { atD, build, elements, field, firstOrder, length, positions } from "../lib/optics";
import { petzvalCompatible, petzvalFiles, petzvalGrain, petzvalLens, STOPS } from "../lib/petzval";

const { catalog, problems } = load();
const design = (id: string) => structuredClone(catalog.designs.find((d) => d.id === id)!);

test("every record is valid", () => {
  expect(problems).toEqual([]);
  expect(check(catalog)).toEqual([]);
});

const broken = (change: (c: typeof catalog) => void) => {
  const c = structuredClone(catalog);
  change(c);
  return check(c).join("\n");
};

describe("the checks catch", () => {
  test("a wrong digit in a prescription", () => expect(broken((c) => (c.designs.find((d) => d.id === "zeiss-sonnar-50-1931")!.surfaces[2].radius = 63.2))).toContain("traces to"));
  test("a lost minus sign", () => expect(broken((c) => (c.designs.find((d) => d.id === "nikon-nikkor-s-50-1964")!.surfaces[5].radius = 0.2892))).toContain("traces to"));
  test("a value without evidence", () => expect(broken((c) => delete c.cameras[0].evidence["*"])).toContain("has no evidence"));
  test("a published value without a source", () => expect(broken((c) => delete c.mounts[0].evidence["*"].source)).toContain("without a source"));
  test("a sensor size that doesn't fit its photosites", () => expect(broken((c) => (c.cameras[0].modes[0].height_mm -= 1))).toContain("gives a pitch"));
  test("a curve of the wrong length", () => expect(broken((c) => Object.values(c.films.find((f) => f.mtf)!.mtf!.percent)[0].pop())).toContain("points for"));
  const curve = (id: string, change: (k: any) => void) => broken((c) => change(c.colour.find((r) => r.id === id)!.curve));
  test("a log curve whose halves don't meet", () => expect(curve("arri/logc4", (k) => (k.cut += 0.05))).toContain("miss by"));
  test("a log curve whose pieces don't meet", () => expect(curve("canon/cinema-gamut-canon-log-3", (k) => (k.pieces[1].lift += 0.002))).toContain("miss by"));
  test("pieces out of order", () => expect(curve("canon/cinema-gamut-canon-log-3", (k) => k.pieces.reverse())).toContain("must start above"));
  test("a piece that falls", () => expect(curve("canon/cinema-gamut-canon-log-2", (k) => (k.pieces[0].gain *= -1))).toContain("doesn't rise"));
  test("a printed way back that doesn't fit", () => expect(curve("nikon/n-log", (k) => (k.pieces[1].from_signal = 0.5))).toContain("starts at signal"));
});

/** 10-bit code values the makers print, by reflection. */
const PRINTED: Record<string, [reflection: number, code: number][]> = {
  "panasonic/v-gamut-v-log": [[0, 128], [0.18, 433], [0.9, 602]],
  "fujifilm/f-gamut-f-log": [[0, 95], [0.18, 470], [0.9, 705]],
  "fujifilm/f-gamut-f-log2": [[0, 95], [0.18, 400], [0.9, 570]],
  "fujifilm/f-gamut-c-f-log2-c": [[0, 95], [0.18, 400], [0.9, 570]],
  "canon/cinema-gamut-canon-log-2": [[0, 95], [0.18, 407], [0.9, 575], [7.2, 797], [14.4, 871], [57.6, 1020]],
  "canon/cinema-gamut-canon-log-3": [[0, 128], [0.18, 351], [0.9, 577], [7.2, 908], [14.4, 1020]],
};
for (const [id, points] of Object.entries(PRINTED))
  test(`${id} gives the maker's code values`, () => {
    const k = catalog.colour.find((r) => r.id === id)!.curve;
    for (const [x, code] of points) expect(Math.abs(encode(k, x) * 1023 - code)).toBeLessThanOrEqual(0.7);
  });
test("N-Log follows Nikon's formula on both sides of its join and stops at its darkest value", () => {
  // The next test covers the join itself.
  const k = catalog.colour.find((r) => r.id === "nikon/n-log")!.curve;
  for (const x of [0, 0.01, 0.18, 0.3279]) expect(encode(k, x) * 1023).toBeCloseTo(650 * Math.cbrt(x + 0.0075), 6);
  for (const x of [0.328, 0.9, 8]) expect(encode(k, x) * 1023).toBeCloseTo(150 * Math.log(x) + 619, 6);
  expect(encode(k, -0.0075)).toBe(0);
  expect(encode(k, -1)).toBe(0);
});
test("every curve uses the right piece at, below and above each join", () => {
  for (const { curve: k } of catalog.colour) {
    const list = pieces(k);
    for (const [i, p] of list.entries()) {
      if (i === 0) continue;
      const at = p.from!;
      expect(encode(k, at)).toBe(pieceAt(p, at));
      expect(encode(k, at + 1e-9)).toBe(pieceAt(p, at + 1e-9));
      expect(encode(k, at - 1e-9)).toBe(pieceAt(list[i - 1], at - 1e-9));
      expect(encode(k, at - 0.001)).toBeLessThan(encode(k, at));
      expect(encode(k, at + 0.001)).toBeGreaterThan(encode(k, at - 1e-9));
    }
  }
});
test("Canon's curves mirror around black", () => {
  const at = (id: string, x: number) => encode(catalog.colour.find((r) => r.id === id)!.curve, x);
  for (const x of [0.001, 0.05, 0.5]) expect(at("canon/cinema-gamut-canon-log-2", x) + at("canon/cinema-gamut-canon-log-2", -x)).toBeCloseTo(2 * 0.092864125, 9);
  // Log 3 prints a different lift on each side, so it mirrors to Canon's rounding.
  for (const x of [0.001, 0.05, 0.5]) expect(at("canon/cinema-gamut-canon-log-3", x) + at("canon/cinema-gamut-canon-log-3", -x)).toBeCloseTo(2 * 0.12512219, 6);
});

describe("measurements", () => {
  // Made up for these tests. Nothing like it is in data/.
  const example = (change: (m: Record<string, any>) => void = () => {}) => {
    const m: Record<string, any> = {
      name: "Test copy",
      maker: "zeiss",
      lens: "zeiss/supreme-prime/50",
      specimen: { copy: "blue-heron", setup: "as-received", label: "Copy A", mount: "pl", state: "original" },
      measured: { by: "Test", date: "2026-01-01", instrument: "Test bench", method: "Invented numbers that only exist to test the checks." },
      results: [
        { id: "focal", quantity: "focal_length", focus_mm: "infinity", value: 50.2, uncertainty: 0.1 },
        { id: "open", quantity: "transmission", focus_mm: "infinity", t_stop: 1.5, value: 1.55, uncertainty: 0.03 },
        { id: "falloff", quantity: "illumination", focus_mm: "infinity", t_stop: 1.5, uncertainty: 0.05, image_height_mm: [0, 10, 20], loss_stops: [0, 0.3, 1.1] },
      ],
      sources: { raw: { title: "Raw readings", publisher: "Test", url: "https://example.com/raw", accessed: "2026-01-01" } },
      evidence: { "*": { source: "raw", grade: "measured" } },
    };
    change(m);
    const parsed = measurement.safeParse(m);
    if (!parsed.success) return parsed.error.issues.map((i) => i.path.join(".")).join("\n");
    return broken((c) => c.measurements.push({ id: "zeiss/test", ...parsed.data }));
  };
  test("a complete one passes", () => expect(example()).toBe(""));
  test("no result without a focus distance", () => expect(example((m) => delete m.results[0].focus_mm)).toContain("results.0.focus_mm"));
  test("no result without its uncertainty", () => expect(example((m) => delete m.results[0].uncertainty)).toContain("has no uncertainty"));
  test("an unknown uncertainty can be a gap", () => expect(example((m) => { delete m.results[0].uncertainty; m.gaps = ["Uncertainty of the focal length"]; })).toBe(""));
  test("no published or worked out values", () => expect(example((m) => (m.evidence["results.focal"] = { grade: "derived" }))).toContain("only measured values"));
  test("the lens must exist", () => expect(example((m) => (m.lens = "zeiss/supreme-prime/51"))).toContain("unknown lens"));
  test("a slipped digit", () => expect(example((m) => (m.results[0].value = 52 + 10))).toContain("far from the marked"));
  test("a disputed one can stand", () => expect(example((m) => { m.results[0].value = 62; m.evidence["results.focal"] = { source: "raw", grade: "measured", disputed: true, note: "Read twice" }; })).toBe(""));
  test("curves of one length", () => expect(example((m) => m.results[2].loss_stops.pop())).toContain("points for"));
  test("a zoom says where it was set", () => expect(example((m) => { m.lens = "zeiss/cz-2/28-80"; m.results = [{ id: "circle", quantity: "image_circle", focus_mm: "infinity", t_stop: 2.9, value: 46, uncertainty: 1 }]; })).toContain("which focal length"));
  test("a distance says where it starts", () => {
    expect(example((m) => (m.results[0].focus_mm = 1500))).toContain("image plane or the front");
    expect(example((m) => Object.assign(m.results[0], { focus_mm: 1500, focus_from: "front" }))).toBe("");
  });
  test("a stop is a T-stop or an f-number", () => {
    expect(example((m) => (m.results[1].f_stop = 1.4))).toContain("not both");
    expect(example((m) => { delete m.results[1].t_stop; m.results[1].f_stop = 1.7; })).toContain("can't beat its f-number");
  });
  test("an anamorphic curve says which way it runs", () => {
    const curve = (extra: object) => example((m) => { m.lens = "cooke/anamorphic-i-s35/50"; m.maker = "cooke"; m.results = [{ ...m.results[2], ...extra }]; });
    expect(curve({})).toContain("azimuth_deg");
    expect(curve({ azimuth_deg: 90 })).toBe("");
  });
  test("a copy id that hides the serial number", () => expect(example((m) => Object.assign(m.specimen, { serial: "A1234", copy: "lens-a1234" }))).toContain("gives away the serial"));
  test("before and after are two records of one copy, and one copy is one lens", () => {
    const pair = (lens: string) => {
      const c = structuredClone(catalog);
      const base = { name: "Test", maker: "zeiss", measured: { by: "Test", date: "2026-01-01", instrument: "Test bench", method: "Invented numbers that only exist to test the checks." }, results: [{ id: "focal", quantity: "focal_length" as const, focus_mm: "infinity" as const, value: 50, uncertainty: 0.1 }], sources: { raw: { title: "Raw readings", publisher: "Test", url: "https://example.com/raw", accessed: "2026-01-01" } }, evidence: { "*": { source: "raw", grade: "measured" as const } } };
      const specimen = { copy: "blue-heron", label: "Copy A", mount: "pl" };
      c.measurements.push({ ...base, id: "zeiss/a", lens: "zeiss/supreme-prime/50", specimen: { ...specimen, setup: "as-received", state: "original" } });
      c.measurements.push({ ...base, id: "zeiss/b", lens, specimen: { ...specimen, setup: "shimmed", state: "modified" } });
      return check(c).join("\n");
    };
    expect(pair("zeiss/supreme-prime/50")).toBe("");
    expect(pair("zeiss/supreme-prime/65")).toContain("is also a");
  });
  test("they leave the maker's figures alone", () => expect(JSON.stringify(catalog.lenses)).not.toContain('"measured"'));
});

test("the closest claim wins", () => {
  const claims = { "*": { grade: "published" }, modes: { grade: "patent" }, "modes.a.width_mm": { grade: "derived" } } as const;
  expect(claimFor(claims, "modes.a.width_mm")?.grade).toBe("derived");
  expect(claimFor(claims, "modes.a.height_mm")?.grade).toBe("patent");
  expect(claimFor(claims, "sensor")?.grade).toBe("published");
});

describe("optics", () => {
  test("a thin equiconvex lens follows the lensmaker's equation", () => {
    const glass = { nd: 1.5, vd: 60 };
    expect(firstOrder([{ radius: 100, thickness: 0, semi: 10, glass }, { radius: -100, thickness: 0, semi: 10 }]).focal).toBeCloseTo(100, 6);
  });
  test("indices move from the e line to the d line", () => {
    // Schott N-BK7: ne 1.51872, ve 63.96, nd 1.51680, vd 64.17.
    const g = atD(1.51872, 63.96, "e");
    expect(g.nd).toBeCloseTo(1.5168, 3);
    expect(Math.abs(g.vd - 64.17)).toBeLessThan(1);
  });
  for (const d of catalog.designs) {
    test(`distortion and light start clean and stay sensible: ${d.id}`, () => {
      const points = field(build(d), d);
      expect(points).toHaveLength(25);
      expect(points[1].light).toBeGreaterThan(0.93);
      expect(points[1].light).toBeLessThan(1.05);
      expect(Math.abs(points[1].distortion)).toBeLessThan(0.05);
      for (const p of points) expect(p.light).toBeGreaterThan(0);
      // Too few rays make the falloff jump up and down.
      for (const [i, p] of points.slice(1).entries()) expect(p.light - points[i].light).toBeLessThan(0.01);
    });
  }
});

describe("Petzval compatibility", () => {
  const lens = (id: string) => catalog.lenses.find((s) => id.startsWith(`${s.id}/`))!.lenses.find((l) => id.endsWith(`/${l.id}`))!;
  test("a lens needs a patent design that comes to a focus", () => {
    expect(lens("arri/master-prime/100").petzval_design).toBe("zeiss-master-prime-100-2004");
    expect(design("zeiss-master-prime-75-2004").petzval_compatible).toBe(false);
    expect(lens("arri/master-prime/75").petzval_design).toBeUndefined();
    expect(lens("leitz/hugo/35").petzval_design).toBeUndefined();
  });
  test("a lost minus sign in an asphere takes the flag away", () => {
    const d = design("zeiss-master-prime-50-2004");
    expect(petzvalCompatible(d)).toBe(true);
    d.surfaces.find((f) => f.even)!.even![0] *= -1;
    expect(petzvalCompatible(d)).toBe(false);
  });
});

describe("simulation stars", () => {
  test("close-up sharpness alone doesn't earn a lens its sharpness", () => {
    const lens = structuredClone(catalog.lenses.find((s) => s.id === "zeiss/contax-yashica")!.lenses.find((l) => l.id === "s-planar-60-f2.8")!);
    expect(lensStars(lens).stars).toBe(2);
    lens.performance = lens.performance!.filter((q) => q.quantity !== "mtf" || q.note);
    expect(lens.performance.some((q) => q.quantity === "mtf")).toBe(true);
    expect(lensStars(lens)).toMatchObject({ stars: 1, missing: ["Sharpness", "Bokeh and flare"] });
  });
  const master = catalog.lenses.find((s) => s.id === "arri/master-prime")!.lenses;
  const bare = structuredClone(master.find((l) => l.id === "75")!);
  const heights = { focus_mm: "infinity" as const, image_height_mm: [0, 10] };
  const falloff = { id: "falloff", quantity: "illumination" as const, f_stop: 1.4, percent: [100, 60], ...heights };
  const bend = { id: "bend", quantity: "distortion" as const, percent: [0, -1], ...heights };
  const sharp = { id: "sharp", quantity: "mtf" as const, f_stop: 1.4, cycles_per_mm: 20, sagittal: [80, 60], tangential: [80, 50], ...heights };
  test("a design that traces earns three, and size and weight earn none", () => {
    expect(master.find((l) => l.id === "100")!.simulation.stars).toBe(3);
    expect(bare.weight_kg).toBeGreaterThan(0);
    expect(lensStars(bare).stars).toBe(0);
  });
  test("one curve earns one star, and all three earn two", () => {
    expect(lensStars({ ...bare, performance: [falloff] })).toMatchObject({ stars: 1, has: ["Vignetting"] });
    expect(lensStars({ ...bare, performance: [falloff, bend, sharp] })).toMatchObject({ stars: 2, missing: ["Bokeh and flare"] });
  });
  test("a zoom needs a curve at two focal lengths", () => {
    const zoom = { ...bare, focal_tele_mm: 150 };
    expect(lensStars({ ...zoom, performance: [{ ...falloff, focal_mm: 75 }] }).stars).toBe(0);
    expect(lensStars({ ...zoom, performance: [{ ...falloff, focal_mm: 75 }, { ...falloff, id: "long", focal_mm: 150 }] }).stars).toBe(1);
  });
  test("a film loses a star with each kind of gap", () => {
    const full = structuredClone(catalog.films.find((f) => f.id === "kodak/5203")!);
    expect(filmStars(full).stars).toBe(3);
    expect(filmStars({ ...full, dye: undefined }).stars).toBe(2);
    const doubted = { ...full, evidence: { ...full.evidence, spectral: { ...full.evidence["*"], disputed: true } } };
    expect(filmStars(doubted)).toMatchObject({ stars: 2, missing: ["Confirmed color sensitivity"] });
    // A grey patch and the base don't say what color each layer is.
    expect(filmStars({ ...full, dye: { ...full.dye!, dyes: undefined } })).toMatchObject({ stars: 2, missing: ["Dye colors"] });
    expect(filmStars({ ...full, dye: undefined, spectral: undefined })).toMatchObject({ stars: 1, missing: ["Color sensitivity", "Dye colors"] });
  });
  test("curves swapped on a film chart are caught", () => {
    const grey = (c: typeof catalog) => c.films.find((f) => f.id === "kodak/7267")!.dye!;
    expect(broken((c) => (grey(c).dyes!.yellow = grey(c).dyes!.yellow.map((v) => v && v + 0.1)))).toContain("don't add up to the neutral");
    const mono = (c: typeof catalog) => (c.films.find((f) => f.id === "kodak/tri-x-400")!.spectral as { film: Record<string, (number | null)[]> }).film;
    expect(broken((c) => ([mono(c)["0.3"], mono(c)["1.0"]] = [mono(c)["1.0"], mono(c)["0.3"]]))).toContain("can't take more light");
  });
  test("a film's chart conditions fit its curves", () => {
    const layered = (c: typeof catalog) => c.films.find((f) => f.spectral?.layer_count === 3 && f.spectral.scale === "absolute")!;
    expect(broken((c) => (layered(c).spectral!.layer_count = 4 as never))).toContain("layer_count doesn't fit");
    expect(broken((c) => (layered(c).spectral!.layer_scale = "per layer"))).toContain("absolute scale share it");
    const dyed = (c: typeof catalog) => c.films.find((f) => f.dye?.normalization === "unit peak")!.dye!;
    expect(broken((c) => delete dyed(c).normalization)).toContain("need a normalization");
    expect(broken((c) => (dyed(c).dyes!.cyan = dyed(c).dyes!.cyan.map((v) => v && v / 2)))).toContain("doesn't peak at 1");
  });
  test("a camera earns three stars with a log curve, color response and noise", () => {
    for (const c of catalog.cameras) {
      const has = [!!c.colour?.length, catalog.responses.some((r) => r.camera === c.id), catalog.noise.some((r) => r.camera === c.id)];
      const count = has.filter(Boolean).length;
      expect(c.simulation.stars).toBe((has[0] ? count : Math.min(count, 1)) as 0 | 1 | 2 | 3);
    }
    expect(catalog.cameras.find((c) => c.id === "sony/a7s-iii")!.simulation).toMatchObject({ stars: 3, missing: [] });
    expect(catalog.cameras.find((c) => c.id === "sony/fx3")!.simulation.has).toEqual(["Log curve and gamut"]);
    expect(catalog.cameras.find((c) => c.id === "dji/zenmuse-x7")!.simulation).toMatchObject({ stars: 1, has: ["Noise"] });
  });
  test("camera noise credits Bill Claff and links to his chart", () => {
    expect(catalog.noise.length).toBe(28);
    for (const r of catalog.noise) {
      expect(r.sources.chart.url).toStartWith("https://www.photonstophotos.net/Charts/RN_e.htm#");
      expect(r.sources.chart.note).toContain("William J. Claff");
    }
  });
  test("the checks catch noise that doesn't fit its ISO settings or full well", () => {
    expect(broken((c) => c.noise[0].readouts[0].read_noise_e.pop())).toContain("read_noise_e has");
    expect(broken((c) => (c.noise[0].readouts[0].full_well_e *= 2))).toContain("isn't the full well");
    expect(broken((c) => (c.noise[0].camera = "sony/a1"))).toContain("must have the id of its camera");
  });
  test("the checks catch a response on the wrong scale, or one that hides an unknown", () => {
    expect(broken((c) => (c.responses[0].green = c.responses[0].green.map((v) => v / 2)))).toContain("don't fit a shared scale");
    expect(broken((c) => (c.responses[0].gaps = ["Uncertainty"]))).toContain("quantity is unknown");
  });
  test("measured responses keep their own license", async () => {
    expect(catalog.responses.length).toBeGreaterThan(0);
    for (const r of catalog.responses) expect(r.license).toBe("Apache-2.0");
    expect(await Bun.file("data/responses/LICENSE").text()).toContain("Apache License");
  });
  test("every curve names the maker whose terms apply", () => {
    const lens = catalog.lenses.find((s) => s.id === "sigma/ff-high-speed-prime")!.lenses[0];
    expect(lens.curve_terms).toEqual([{ owner: "SIGMA", covers: ["performance"], says: expect.any(String), url: "https://www.sigma-global.com/en/site-policy", permission: "none" }]);
    for (const l of catalog.lenses.flatMap((s) => s.lenses)) expect(l.curve_terms?.length ?? 0).toBe(l.performance ? 1 : 0);
    for (const f of catalog.films) expect(f.curve_terms?.flatMap((t) => t.covers).sort() ?? []).toEqual(CURVES.filter((k) => f[k]).sort());
  });
  test("the checks stop curves from a maker whose terms nobody read", () => {
    expect(broken((c) => delete c.terms.sigma)).toContain("isn't in data/terms.json");
    expect(broken((c) => delete c.terms.kodak)).toContain("isn't in data/terms.json");
  });
  test("the checks catch a curve that doesn't fit its heights", () => {
    const change = (percent: number[]) => broken((c) => (c.lenses.find((s) => s.id === "arri/master-prime")!.lenses.find((l) => l.id === "75")!.performance = [{ ...falloff, percent }]));
    expect(change([100])).toContain("points for");
    expect(change([100, 60])).not.toContain("falloff");
    const swapped = broken((c) => (c.lenses.find((s) => s.id === "arri/master-prime")!.lenses.find((l) => l.id === "75")!.performance = [falloff, { ...falloff, id: "closed", f_stop: 4, percent: [100, 20] }]));
    expect(swapped).toContain("darker in the corner");
  });
});

describe("Petzval documents", () => {
  test("a lens has one stop and keeps its printed focal length", () => {
    const doc = petzvalLens(design("zeiss-super-speed-35-1975"));
    expect(doc.surfaces.filter((s) => s.shape === "stop")).toHaveLength(1);
    expect(doc.surfaces[8]).toMatchObject({ shape: "asphere" });
    // The asphere is printed for a focal length of 1, so its first term shrinks with the cube.
    expect(doc.surfaces[8].even![0]).toBeCloseTo(-1.1482254 / 35 ** 3, 9);
  });
  test("cemented faces carry no coating", () => {
    const doc = petzvalLens(design("schneider-cine-xenon-25-1957"));
    expect(doc.surfaces[0].coating).toBeDefined();
    expect(doc.surfaces[1].coating).toBeUndefined();
  });
  test("grain gets stronger with speed", () => {
    const grey = (id: string) => petzvalGrain(catalog.films.find((f) => f.id === id)!)!.strength.green[STOPS.indexOf(0)];
    expect(grey("kodak/5203")).toBeLessThan(grey("kodak/5207"));
    expect(grey("kodak/5207")).toBeLessThan(grey("kodak/5219"));
  });
  test("an aperture the sheet doesn't state is called an assumption", () => {
    const notes = (id: string) => petzvalGrain(catalog.films.find((f) => f.id === id)!)!.notes;
    expect(notes("kodak/5219")).toContain("measured through a 48 um aperture");
    expect(notes("kodak/5279")).toContain("48 um is assumed");
  });
  test("grain holds its last printed value where a curve ends early", () => {
    const film = structuredClone(catalog.films.find((f) => f.id === "kodak/5219")!);
    const sigma = film.granularity!.sigma_d as Record<"red" | "green" | "blue", (number | null)[]>;
    sigma.blue = sigma.blue.map((v, i, all) => (i > all.length - 6 ? null : v));
    for (const f of catalog.films.map((q) => petzvalGrain(q)).concat(petzvalGrain(film))) for (const c of Object.values(f?.strength ?? {})) expect(Math.min(...c)).toBeGreaterThan(0);
  });
});

describe("geometry", () => {
  test("ARRI's printed angles match its focal lengths", () => {
    const set = catalog.lenses.find((s) => s.id === "arri/signature-prime")!;
    for (const l of set.lenses.filter((q) => q.focal_mm >= 25)) expect(Math.abs(fieldOfView(l.focal_mm, 36.7, 25.54).horizontal - l.angle_of_view!.horizontal!)).toBeLessThan(1.5);
  });
  test("coverage is measured corner to corner", () => {
    expect(coverage(31.1, 24.9, 18.7).covers).toBe(false);
    expect(coverage(31.2, 24.9, 18.7).covers).toBe(true);
  });
  test("a covered area must hold both sides of the picture", () => {
    expect(fitsArea([36.7, 25.54], 36.7, 25.54)).toBe(true);
    expect(fitsArea([36.7, 25.54], 40.96, 21.6)).toBe(false);
    expect(fitsArea([36.7, 25.54], 25.34, 26)).toBe(false);
  });
  test("35mm doesn't find 135mm, and accents don't matter", () => {
    const all = rows(catalog);
    const found = search(all, "zeiss 35mm", 100).map((r) => r.id);
    expect(found).toContain("zeiss/supreme-prime/35");
    expect(found).toContain("zeiss-super-speed-35-1975");
    expect(found.filter((id) => id.includes("135"))).toEqual([]);
    expect(search(all, "angenieux 1950").map((r) => r.id)).toEqual(["angenieux-retrofocus-35-1950"]);
    expect(search(all, "angenieux")).toEqual(search(all, "Angénieux"));
  });
});

test("a sensor filter isn't counted as an element", () => {
  expect(elements(design("sigma-ff-high-speed-20-2015"))).toBe(15);
  expect(elements(design("zeiss-tessar-1902"))).toBe(4);
});

test("film charted against log exposure keeps out of the exposure bracket and the grain files", () => {
  const print = catalog.films.find((f) => f.id === "kodak/2383")!;
  expect(print.characteristic).toBeUndefined();
  expect(Math.max(...(print.sensitometry!.density.red as number[]))).toBeGreaterThan(4);
  expect(petzvalGrain(print)).toBeUndefined();
});

describe("Zooms", () => {
  for (const id of ["canon-cn20x50-2014", "canon-cn10x25-2019"])
    test(`every position traces and keeps the printed length: ${id}`, () => {
      const d = design(id);
      const long = positions(d).map((p) => {
        const s = build(p);
        expect(Math.abs(firstOrder(s).focal / p.focal_mm - 1)).toBeLessThan(0.001);
        return length(s) + firstOrder(s).back;
      });
      for (const v of long) expect(Math.abs(v - long[0])).toBeLessThan(0.15);
    });
  test("printed clear diameters are used, and come close to what we work out", () => {
    const d = design("canon-cn20x50-2014");
    const glass = (x: typeof d) => build(x).filter((f) => !f.stop).map((f) => f.semi);
    const real = glass(d);
    expect(real).toEqual(d.surfaces.map((f) => f.diameter! / 2));
    const worked = glass({ ...d, surfaces: d.surfaces.map(({ diameter, ...f }) => f) });
    for (const [i, v] of worked.entries()) expect(Math.abs(v / real[i] - 1)).toBeLessThan(0.25);
  });
  const zoom = () => design("fujinon-mk-18-55-2017");
  test("every printed position traces to its focal length and comes to a focus", () => {
    const all = positions(zoom());
    expect(all.map((p) => Math.round(p.focal_mm))).toEqual([19, 37, 55]);
    for (const p of all) {
      expect(firstOrder(build(p)).focal).toBeCloseTo(p.focal_mm, 2);
      expect(petzvalCompatible(p)).toBe(true);
    }
  });
  test("the glass behind the last moving group stays put, so focus holds", () => {
    const backs = positions(zoom()).map((p) => firstOrder(build(p)).back);
    for (const b of backs) expect(b).toBeCloseTo(24.783, 1);
  });
  test("the barrel doesn't change length", () => {
    const [a, b, c] = positions(zoom()).map((p) => length(build(p)));
    expect(b).toBeCloseTo(a, 2);
    expect(c).toBeCloseTo(a, 2);
  });
  test("every position has the same glass", () => {
    const [a, ...rest] = positions(zoom()).map((p) => build(p).filter((f) => !f.stop).map((f) => f.semi));
    for (const b of rest) expect(b).toEqual(a);
    expect(build(zoom()).filter((f) => !f.stop).map((f) => f.semi)).toEqual(a);
  });
  test("a wrong gap at one position is caught", () => {
    expect(broken((c) => (c.designs.find((d) => d.id === "fujinon-mk-18-55-2017")!.zoom![2].gaps[0].thickness = 2.0857))).toContain("traces to");
  });
  test("Petzval gets a file for each position", () => {
    const files = petzvalFiles(zoom());
    expect(files.map((f) => f.key)).toEqual(["fujinon-mk-18-55-2017", "fujinon-mk-18-55-2017.37mm", "fujinon-mk-18-55-2017.55mm"]);
    expect(files[2].doc.focal_mm).toBe(55.217);
  });
});
