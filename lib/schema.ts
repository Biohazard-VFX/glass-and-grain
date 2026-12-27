/** The shape of every record in data/. JSON Schema for the API is generated from this file. */
import { z } from "zod";

const mm = z.number().positive();
const pair = z.tuple([z.number().positive(), z.number().positive()]);
const slug = z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/, "lowercase words joined by hyphens");
const key = z.string().regex(/^[a-z0-9/.-]+$/).describe("The id of another record");

export const GRADES = {
  published: "Printed by the maker.",
  patent: "Printed in a patent. The lens on sale may differ.",
  measured: "Measured by a contributor, with the method in the source.",
  derived: "Calculated from other values in this record.",
  estimated: "A reasoned guess. Check it before you rely on it.",
} as const;
export const grade = z.enum(Object.keys(GRADES) as [keyof typeof GRADES]);

const source = z.strictObject({
  title: z.string().min(3),
  publisher: z.string(),
  url: z.url(),
  date: z.string().optional().describe("Date printed on the document"),
  accessed: z.iso.date(),
  note: z.string().optional(),
});

const claim = z.strictObject({
  source: z.string().optional().describe("Key in sources. Leave out only for estimates."),
  grade,
  note: z.string().optional(),
  disputed: z.boolean().optional().describe("Sources disagree, or the value looks wrong"),
});

const record = {
  name: z.string().min(1),
  maker: slug.describe("Key in makers.json"),
  notes: z.string().optional(),
  gaps: z.array(z.string()).optional().describe("What is still missing"),
  sources: z.record(z.string(), source),
  evidence: z.record(z.string(), claim).describe("Path in this record to where its values came from. The closest path above a value wins, and * covers the rest."),
};

export const camera = z.strictObject({
  ...record,
  sensor: z.strictObject({
    technology: z.string().optional(),
    filter: z.string().optional().describe("Colour filter pattern"),
    shutter: z.enum(["rolling", "global"]).optional(),
    photosites: pair,
    width_mm: mm,
    height_mm: mm,
    pitch_um: mm.optional(),
  }),
  exposure_index: z.strictObject({ min: z.number().optional(), max: z.number().optional(), base: z.array(z.number()).optional() }).optional(),
  dynamic_range_stops: z.number().optional().describe("As claimed by the maker. Methods differ, so don't compare makers."),
  mounts: z.array(slug),
  weight_kg: z.number().positive().optional(),
  colour: z.array(key).optional(),
  aliases: z.array(z.string()).optional().describe("Names this camera writes in file metadata"),
  modes: z.array(
    z.strictObject({
      id: slug,
      name: z.string(),
      photosites: pair,
      width_mm: mm,
      height_mm: mm,
      max_fps: z.number().positive().optional().describe("Fastest in any codec and medium"),
      recorded: z.array(pair).optional().describe("Picture sizes it can record, in pixels"),
      squeeze: z.number().min(1).optional().describe("The anamorphic lens this mode is meant for"),
    }),
  ).min(1),
});

export const series = z.strictObject({
  ...record,
  use: z.enum(["cinema", "photo"]),
  image_circle_mm: mm.optional(),
  covered_area_mm: pair.optional().describe("Width and height the maker says the set covers, when it gives no image circle"),
  squeeze: z.number().min(1).default(1),
  mounts: z.array(slug),
  close_focus_from: z.literal("front").optional().describe("Set when the maker gives close focus only from the front of the lens"),
  lenses: z.array(
    z.strictObject({
      id: slug,
      name: z.string(),
      focal_mm: mm,
      focal_tele_mm: mm.optional().describe("Long end of a zoom"),
      t_stop: mm.optional(),
      f_stop: mm.optional(),
      t_closed: mm.optional(),
      close_focus_mm: mm.optional().describe("From the image plane unless the evidence says otherwise"),
      entrance_pupil_mm: z.number().optional().describe("In front of the image plane, focused at infinity"),
      magnification: z.number().positive().optional().describe("At close focus"),
      image_circle_mm: mm.optional(),
      length_mm: mm.optional().describe("Front of the lens to the mount flange"),
      front_diameter_mm: mm.optional(),
      filter: z.string().optional(),
      weight_kg: z.number().positive().optional(),
      angle_of_view: z.strictObject({ format: z.string(), horizontal: z.number().optional(), vertical: z.number().optional(), diagonal: z.number().optional() }).optional(),
      macro: z.boolean().optional(),
    }),
  ).min(1),
});

export const design = z.strictObject({
  ...record,
  use: z.enum(["cinema", "photo"]),
  year: z.number().int(),
  inventors: z.array(z.string()),
  patent: z.strictObject({ number: z.string(), example: z.string(), filed: z.string().optional() }),
  resembles: z.string().optional().describe("The lens on sale this is believed to describe"),
  lens: key.optional().describe("That lens in this catalog, as series and lens id"),
  type: z.string(),
  focal_mm: mm.describe("Focal length once scaled"),
  f_number: mm,
  field_deg: z.number().positive().describe("Full field of view"),
  printed: z.strictObject({
    focal: z.number().positive().describe("Focal length the table is printed for"),
    back_focus: z.number().positive().optional(),
    line: z.enum(["d", "e"]).default("d").describe("Spectral line the indices are given at"),
  }),
  stop: z.strictObject({ after: z.number().int().positive().describe("The surface in front of the stop, counted from 1"), fraction: z.number().min(0).max(1).describe("How far across that air space it sits") }),
  surfaces: z.array(
    z.strictObject({
      radius: z.number().nullable().describe("Positive when the centre is on the sensor side. Null when flat."),
      thickness: z.number().min(0).optional().describe("To the next surface. Left out on the last."),
      n: z.number().min(1).optional().describe("Left out for air"),
      v: z.number().positive().optional(),
      even: z.array(z.number()).optional().describe("Aspheric terms A4, A6, A8 and so on"),
      conic: z.number().optional(),
      diameter: mm.optional().describe("Clear diameter. Left out when the patent doesn't print one, as most don't."),
    }),
  ).min(2).describe("As printed, front first. Multiply lengths by focal_mm / printed.focal."),
  zoom: z.array(
    z.strictObject({
      focal: z.number().positive(),
      f_number: mm,
      field_deg: z.number().positive(),
      gaps: z.array(z.strictObject({ after: z.number().int().positive().describe("The surface in front of the gap, counted from 1"), thickness: z.number().min(0) })).min(1),
      stop_fraction: z.number().min(0).max(1).optional().describe("Replaces stop.fraction, when the gap holding the stop changes"),
    }),
  ).min(2).optional().describe("Every zoom position the patent prints, shortest first, in printed units. The rest of the record is the first one."),
});

const rgb = <T extends z.ZodType>(t: T) => z.strictObject({ red: t, green: t, blue: t });
const line = z.array(z.number().nullable());

export const film = z.strictObject({
  ...record,
  codes: z.array(z.string()),
  kind: z.enum(["colour negative", "colour print", "colour reversal", "black and white negative", "black and white reversal"]),
  process: z.string(),
  balance_k: z.number().optional(),
  exposure_index: z.strictObject({ daylight: z.number().optional(), tungsten: z.number().optional() }).optional(),
  rms_granularity: z.number().optional().describe("Diffuse rms times 1000, at a net density of 1.0 through 48 um"),
  characteristic: z.strictObject({ stops: z.array(z.number()).describe("From normal exposure of an 18 percent grey card"), density: rgb(line), densitometry: z.string() }).optional(),
  sensitometry: z.strictObject({
    axis: z.enum(["stops", "log exposure", "relative log exposure"]).describe("Stops from a normally exposed 18 percent grey card, log10 of lux-seconds, or log10 from an arbitrary zero"),
    exposure: z.array(z.number()),
    density: z.record(z.string(), line).describe("One curve per layer, or per development time for black and white film"),
    densitometry: z.string(),
  }).optional().describe("Density against exposure, for film that characteristic doesn't fit: print, reversal, black and white, and negatives charted against log exposure"),
  granularity: z.strictObject({ aperture_um: z.number(), log_exposure: z.array(z.number()).describe("Relative"), density: rgb(line), sigma_d: rgb(line) }).optional(),
  mtf: z.strictObject({ cycles_per_mm: z.array(z.number()), percent: rgb(line) }).optional(),
  spectral: z.strictObject({ nm: z.array(z.number()), cyan_forming: line, magenta_forming: line, yellow_forming: line }).optional().describe("Log sensitivity: reciprocal of the exposure in erg/cm2 for the stated density"),
  dye: z.strictObject({ nm: z.array(z.number()), cyan: line, magenta: line, yellow: line, neutral: line, minimum: line }).optional().describe("Diffuse spectral density. The three dyes are normalised to a peak of 1."),
});

export const format = z.strictObject({ ...record, gauge: z.string(), perforations: z.number().optional(), width_mm: mm, height_mm: mm });
export const mount = z.strictObject({ ...record, flange_mm: mm, diameter_mm: mm.optional() });

const xy = z.tuple([z.number(), z.number()]);
export const colour = z.strictObject({
  ...record,
  gamut: z.strictObject({ name: z.string(), red: xy, green: xy, blue: xy, white: xy }),
  curve: z.strictObject({
    name: z.string(),
    exposure_index: z.number().optional(),
    cut: z.number(),
    slope: z.number(),
    gain: z.number(),
    offset: z.number(),
    lift: z.number(),
    linear_slope: z.number(),
    linear_lift: z.number(),
  }).describe("signal = slope * log10(gain * x + offset) + lift at or above cut, linear_slope * x + linear_lift below it. x is scene linear with middle grey at 0.18."),
});

export const makers = z.record(slug, z.strictObject({ name: z.string(), url: z.url() }));

export const KINDS = { cameras: camera, lenses: series, designs: design, films: film, formats: format, mounts: mount, colour } as const;
export type Kind = keyof typeof KINDS;
export type Camera = z.infer<typeof camera> & { id: string };
export type Series = z.infer<typeof series> & { id: string };
export type Design = z.infer<typeof design> & { id: string };
export type Film = z.infer<typeof film> & { id: string };
export type Format = z.infer<typeof format> & { id: string };
export type Mount = z.infer<typeof mount> & { id: string };
export type Colour = z.infer<typeof colour> & { id: string };
export type Claim = z.infer<typeof claim>;
export type Source = z.infer<typeof source>;
