/** The shape of every record in data/. JSON Schema for the API is generated from this file. */
import { z } from "zod";

const mm = z.number().positive();
const pair = z.tuple([z.number().positive(), z.number().positive()]);
const slug = z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/, "lowercase words joined by hyphens");
const key = z.string().regex(/^[a-z0-9/.-]+$/).describe("The id of another record");

export const GRADES = {
  published: "Printed by the maker.",
  patent: "Printed in a patent. The lens on sale may differ.",
  measured: "Measured on a real piece of equipment, with the method and instrument recorded.",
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

/** How the lens was set for one result. */
const setting = {
  id: slug,
  focal_mm: mm.optional().describe("Zoom setting. Leave out for a prime"),
  focus_mm: z.union([mm, z.literal("infinity")]).describe("Focus distance"),
  focus_from: z.enum(["image", "front"]).optional().describe("Where the focus distance starts: the image plane or the front of the lens. Needed for every distance but infinity"),
  t_stop: mm.optional().describe("Marked stop, if the lens is engraved in T-stops"),
  f_stop: mm.optional().describe("Marked stop, if the lens is engraved in f-numbers"),
  light: z.string().optional().describe("The light it was measured in, such as tungsten 3200 K or a green LED"),
  nm: mm.optional().describe("Wavelength, if the light was narrow band"),
  uncertainty: z.number().positive().optional().describe("Plus or minus, at about 95 percent confidence, in the unit of the result. If it isn't known, say so in gaps"),
  note: z.string().optional(),
};
const field = {
  image_height_mm: z.array(z.number().min(0)).min(2).describe("Distance from the center of the picture on the sensor, in mm"),
  azimuth_deg: z.number().min(0).lt(360).optional().describe("Direction from the center: 0 is right, 90 is up, seen in the upright picture before desqueezing. Leave out only for readings averaged around the picture"),
};
/** A curve the maker prints for a lens. Makers often leave out the focus distance. */
const printed = { ...setting, focus_mm: setting.focus_mm.optional().describe("Focus distance. Left out when the maker doesn't say") };
const performance = z.discriminatedUnion("quantity", [
  z.strictObject({ ...printed, quantity: z.literal("illumination"), ...field, percent: z.array(z.number()).describe("Light left against the center, in percent") }),
  z.strictObject({ ...printed, quantity: z.literal("distortion"), ...field, percent: z.array(z.number()).describe("Positive is pincushion") }),
  z.strictObject({ ...printed, quantity: z.literal("mtf"), cycles_per_mm: mm, ...field, sagittal: z.array(z.number().nullable()), tangential: z.array(z.number().nullable()).describe("Both in percent. null where the printed lines run too close together to read") }),
]);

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
      focal_exact_mm: mm.optional().describe("The focal length the maker's data sheet gives for a prime, when it is more exact than the one in the name"),
      t_stop: mm.optional(),
      f_stop: mm.optional(),
      f_stop_tele: mm.optional().describe("Widest stop at the long end of a zoom, when it is slower there"),
      f_closed: mm.optional().describe("Smallest aperture, for a lens marked in f-numbers"),
      t_closed: mm.optional(),
      close_focus_mm: mm.optional().describe("From the image plane unless the evidence says otherwise"),
      entrance_pupil_mm: z.number().optional().describe("In front of the image plane, focused at infinity"),
      magnification: z.number().positive().optional().describe("At close focus"),
      image_circle_mm: mm.optional(),
      length_mm: mm.optional().describe("Front of the lens to the mount flange"),
      circular: z.literal(true).optional().describe("A fisheye that throws a round picture smaller than the frame, so the set's covered area doesn't apply to it"),
      max_diameter_mm: mm.optional().describe("Widest part of the barrel. Makers of still lenses print this and not the front"),
      front_diameter_mm: mm.optional(),
      filter: z.string().optional(),
      weight_kg: z.number().positive().optional(),
      angle_of_view: z.strictObject({ format: z.string(), horizontal: z.number().optional(), vertical: z.number().optional(), diagonal: z.number().optional() }).optional(),
      macro: z.boolean().optional(),
      performance: z.array(performance).optional().describe("Curves the maker prints for this lens: vignetting, distortion and sharpness across the picture"),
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
const layers = z.union([rgb(line), z.strictObject({ visual: line })]);

/** What a sensitivity chart was measured under, as its sheet prints it. */
const conditions = {
  scale: z.enum(["absolute", "relative", "unknown"]).describe("Absolute: log10 of one over the exposure in erg/cm2. Relative: only differences mean something"),
  layer_scale: z.enum(["shared", "per layer", "unknown"]).describe("Whether the layers can be compared with each other"),
  density: z.union([z.strictObject({ value: mm, above: z.enum(["minimum", "zero"]) }), z.literal("per curve"), z.literal("unknown")]).describe("The density that defines the sensitivity. Per curve: each curve is named by its own. Negatives count from minimum density, reversal film from zero"),
  densitometry: z.string().optional(),
  exposure_s: mm.optional(),
  light: z.string().optional(),
};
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
  granularity: z.strictObject({ aperture_um: z.union([z.number(), z.literal("unknown")]).describe("Of the measuring microdensitometer. Unknown where the sheet doesn't say"), log_exposure: z.array(z.number()).describe("Relative"), density: layers, sigma_d: layers }).optional().describe("Black and white film has a single visual curve"),
  mtf: z.strictObject({
    cycles_per_mm: z.array(z.number()),
    percent: z.union([rgb(line), z.strictObject({ visual: line })]).describe("One curve per layer, or a single one for the whole film"),
    square_wave: z.literal(true).optional().describe("Measured with bars instead of a sine pattern, which reads higher than a true MTF"),
  }).optional(),
  spectral: z.union([
    z.strictObject({ ...conditions, layer_count: z.union([z.literal(3), z.literal(4)]), nm: z.array(z.number()), cyan_forming: line, magenta_forming: line, yellow_forming: line, fourth: z.strictObject({ label: z.string().describe("As the chart names it"), values: line }).optional() }),
    z.strictObject({ ...conditions, layer_count: z.literal(1), nm: z.array(z.number()), film: z.record(z.string(), line) }).describe("Black and white film: one curve per density above minimum, named by that density, or a single one named film"),
  ]).optional().describe("Log10 of sensitivity against wavelength"),
  dye: z.strictObject({
    nm: z.array(z.number()),
    dyes: z.strictObject({ cyan: line, magenta: line, yellow: line }).optional(),
    normalization: z.enum(["unit peak", "visual neutral", "none", "unknown"]).optional().describe("Of the three dyes only. Unit peak: each peaks at 1. Visual neutral: together they make a grey of neutral_density"),
    neutral_density: mm.optional(),
    viewing_k: mm.optional().describe("Color temperature the visual neutral is seen under"),
    minimum_subtracted: z.union([z.boolean(), z.literal("unknown")]).optional().describe("Whether the density of unexposed film was taken off the three dyes"),
    neutral: line.optional().describe("A midscale grey patch, as printed"),
    minimum: line.optional().describe("Unexposed film, as printed"),
  }).optional().describe("Diffuse spectral density"),
});

export const format = z.strictObject({ ...record, gauge: z.string(), perforations: z.number().optional(), width_mm: mm, height_mm: mm });
export const mount = z.strictObject({ ...record, flange_mm: mm.optional(), diameter_mm: mm.optional() });

const single = <Q extends string>(quantity: Q, unit: string) => z.strictObject({ ...setting, quantity: z.literal(quantity), value: z.number().describe(unit) });

export const measurement = z.strictObject({
  ...record,
  lens: key.describe("The lens in this catalog, as series and lens id"),
  specimen: z.strictObject({
    copy: slug.describe("Made-up id for this physical lens, the same in all its measurements. Never the serial number or part of it"),
    setup: slug.describe("How the copy was set up when tested, such as as-received or shimmed-2026-12. A change to the lens gets a new setup and a new file"),
    label: z.string().min(1).describe("The name to show for this copy"),
    serial: z.string().optional().describe("Leave out unless the owner wants it public"),
    mount: slug.optional(),
    state: z.enum(["original", "serviced", "modified", "unknown"]).describe("Modified covers rehousing, recoating and tuning"),
    note: z.string().optional(),
  }),
  measured: z.strictObject({
    by: z.string().min(2),
    date: z.iso.date(),
    instrument: z.string().min(3).describe("Make and model, and when it was last calibrated if known"),
    method: z.string().min(20).describe("Enough for someone else to repeat it"),
    camera: key.optional().describe("The camera that took the pictures, if one did"),
    temperature_c: z.number().optional(),
    repeats: z.number().int().positive().optional().describe("How many times each reading was taken"),
  }),
  results: z.array(
    z.discriminatedUnion("quantity", [
      single("focal_length", "mm"),
      single("transmission", "Measured T-number at the marked stop"),
      single("close_focus", "mm from the image plane"),
      single("entrance_pupil", "mm in front of the image plane"),
      single("image_circle", "Diameter in mm. Say in the note where it was taken to end"),
      z.strictObject({ ...setting, quantity: z.literal("illumination"), ...field, loss_stops: z.array(z.number()).describe("Light lost against the center, in stops") }),
      z.strictObject({ ...setting, quantity: z.literal("distortion"), ...field, percent: z.array(z.number()).describe("Positive is pincushion") }),
      z.strictObject({ ...setting, quantity: z.literal("mtf"), cycles_per_mm: mm, ...field, sagittal: z.array(z.number()), tangential: z.array(z.number()).describe("Both in percent") }),
    ]),
  ).min(1),
});

const xy = z.tuple([z.number(), z.number()]);
/** Where a piece starts. The darkest piece has neither. */
const start = {
  from: z.number().optional().describe("Scene linear value where this piece starts. It runs up to the next piece. The first piece has none"),
  from_signal: z.number().optional().describe("Signal where the maker starts this piece when going back to scene linear, if printed"),
};
export const colour = z.strictObject({
  ...record,
  gamut: z.strictObject({ name: z.string(), red: xy, green: xy, blue: xy, white: xy }),
  curve: z.union([z.strictObject({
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
  z.strictObject({
    name: z.string(),
    exposure_index: z.number().optional(),
    darkest: z.number().optional().describe("The lowest scene linear value the curve can hold. Anything darker gives the signal of this value"),
    pieces: z.array(z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("line"), ...start, slope: z.number(), lift: z.number() }).describe("signal = slope * x + lift"),
      z.strictObject({ kind: z.literal("log"), ...start, slope: z.number(), gain: z.number(), offset: z.number(), lift: z.number() }).describe("signal = slope * log10(gain * x + offset) + lift"),
      z.strictObject({ kind: z.literal("power"), ...start, slope: z.number(), gain: z.number(), offset: z.number(), power: z.number().positive(), lift: z.number() }).describe("signal = slope * (gain * x + offset) ^ power + lift"),
    ])).min(2).describe("From dark to bright"),
  }).describe("A curve that a single log and a straight line can't hold. x is scene linear with middle grey at 0.18.")]).describe("Signal is the code value over the highest code, so 1023 in 10 bits. It is not scaled to video levels."),
});

const channel = z.array(z.number().min(0));
export const response = z.strictObject({
  ...record,
  camera: key.describe("The camera in this catalog that was measured. Never a sibling with the same sensor"),
  license: z.literal("Apache-2.0").describe("These records are not under the MIT License. See data/responses/LICENSE"),
  quantity: z.enum(["energy", "photon", "unknown"]).describe("Response per unit of light energy, or per photon"),
  scale: z.enum(["shared", "per channel"]).describe("Shared when the highest of the three peaks is 1, per channel when each peak is"),
  includes_lens: z.union([z.boolean(), z.literal("unknown")]),
  includes_filter_stack: z.union([z.boolean(), z.literal("unknown")]).describe("Whether the light went through the camera's own infrared and low-pass filters"),
  white_balance: z.enum(["none", "applied", "unknown"]),
  raw_channels: z.strictObject({ red: z.string(), green: z.string(), blue: z.string() }).describe("The raw channel each curve is for, as the source names it"),
  nm: z.array(mm).min(2),
  red: channel,
  green: channel,
  blue: channel,
}).describe("Measured color response of a camera");

const PROCESSING = ["none", "noise reduction", "scaling", "noise reduction and scaling"] as const;
export const noise = z.strictObject({
  ...record,
  camera: key.describe("The camera in this catalog that was measured. Never a sibling with the same sensor"),
  readouts: z.array(z.strictObject({
    shutter: z.enum(["not stated", "electronic", "electronic first curtain"]),
    bits: z.int().positive().describe("Bit depth of the raw file"),
    full_well_e: z.number().positive().describe("Electrons that fill the raw file at full_well_iso. A photosite may hold more"),
    full_well_iso: z.number().positive(),
    iso: z.array(z.number().positive()).min(2).describe("ISO set on the camera"),
    read_noise_e: z.array(z.number().positive()).describe("Input-referred read noise in electrons per photosite"),
    saturation_e: z.array(z.number().positive()).describe("Electrons that fill the raw file at each ISO"),
    extended: z.array(z.boolean()).describe("Whether the ISO is outside the camera's normal analog range"),
    processing: z.array(z.enum(PROCESSING)).describe("What the camera had already done to the raw file. Noise reduction makes the sensor look quieter than it is"),
  })).min(1),
}).describe("Measured sensor noise of a camera, from raw still pictures");

/** Whose curves we read, and what their own site allows. The MIT License doesn't cover them. */
export const terms = z.record(slug, z.strictObject({
  name: z.string(),
  publishers: z.array(z.string()).min(1).describe("Names in sources this covers"),
  says: z.string().optional().describe("What the terms allow, in a few words. Left out when we found none"),
  url: z.url().optional(),
  read: z.iso.date().describe("The day we read them, or looked for them"),
  permission: z.enum(["none", "granted"]).describe("Whether the owner has told us we may publish the curves"),
}));

export const makers = z.record(slug, z.strictObject({ name: z.string(), url: z.url() }));

export const KINDS = { cameras: camera, lenses: series, designs: design, films: film, formats: format, mounts: mount, colour, measurements: measurement, responses: response, noise } as const;
export type Kind = keyof typeof KINDS;
export type Camera = z.infer<typeof camera> & { id: string };
export type Series = z.infer<typeof series> & { id: string };
export type Design = z.infer<typeof design> & { id: string };
export type Film = z.infer<typeof film> & { id: string };
export type Format = z.infer<typeof format> & { id: string };
export type Mount = z.infer<typeof mount> & { id: string };
export type Colour = z.infer<typeof colour> & { id: string };
export type Measurement = z.infer<typeof measurement> & { id: string };
export type Response = z.infer<typeof response> & { id: string };
export type Noise = z.infer<typeof noise> & { id: string };
export type Claim = z.infer<typeof claim>;
export type Source = z.infer<typeof source>;
