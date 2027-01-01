# Contributing

The quickest way is the [form](https://glassandgrain.dev/contribute/). A name and a link is enough.

To add a record yourself, make a JSON file in `data/`, then run:

```sh
bun install
bun run check
```

The path of a file is its id. `data/cameras/arri/alexa-35.json` is `arri/alexa-35`. Ids never change once published, because shots depend on them.

## What goes where

| Folder | Holds |
| --- | --- |
| `cameras/<maker>/` | One camera and every recording mode |
| `lenses/<maker>/` | One set of lenses, as the maker describes them |
| `designs/` | One optical prescription from a patent |
| `films/<maker>/` | One film stock and its curves |
| `formats/`, `mounts/`, `colour/` | Film gates, lens mounts, log curves and gamuts |
| `measurements/<maker>/` | Tests of one physical lens |
| `responses/<maker>/` | Measured color response of a camera, under the Apache License 2.0 |
| `noise/<maker>/` | Measured read noise and full well of a camera |

The fields are in [`lib/schema.ts`](lib/schema.ts). The API serves them as [JSON Schema](https://glassandgrain.dev/api/v1/schema/cameras.json).

## Rules

1. **Read the original.** Use the maker's data sheet or manual, or the patent. Don't copy from another database, even a free one. Its license may not allow it, and its mistakes become ours.
2. **Link to documents, don't add them.** The numbers in them are facts. The documents belong to their owners.
3. **Read the site's terms before you take curves from it.** If they reserve reuse, ask the owner first and wait for a yes. Every maker whose curves we hold is listed in [`data/terms.json`](data/terms.json), and `bun run check` stops curves from anyone who isn't.
4. **Leave out what you don't know.** Never guess to fill a field. List it in `gaps`.
5. **Give evidence for everything.** `evidence` says where values came from. The closest path above a value wins, and `*` covers the rest:

   ```json
   "evidence": {
     "*": { "source": "manual", "grade": "published" },
     "sensor.pitch_um": { "grade": "derived", "note": "Width over photosites" }
   }
   ```

   | Grade | Means |
   | --- | --- |
   | `published` | Printed by the maker |
   | `patent` | Printed in a patent |
   | `measured` | Measured on real equipment, with the method and instrument recorded |
   | `derived` | Calculated from other values in the record |
   | `estimated` | A reasoned guess. Say why in the note. |

   Add `"disputed": true` when sources disagree or a number doesn't add up, and explain it in the note.

## Where to look

1. **The maker.** Data sheets, manuals, brochures and product pages.
2. **Patents.** For prescriptions.
3. **The [Internet Archive](https://web.archive.org).** For makers' pages and PDFs that have gone offline. Link to the archived copy.
4. **A copy of the maker's document on another site.** Only if 1 to 3 fail, and only if it is the maker's own document, unchanged. Say so in the source's `note`.
5. **Your own measurements.**

Shops, rental houses, wikis and lens databases are fine for learning that something exists. Then find the maker's document. Don't copy their values or script their sites: many forbid reuse, and their mistakes become ours.

## Prescriptions

Copy the table exactly as the patent prints it, for the focal length it prints. `printed.focal` and `focal_mm` do the scaling, so anyone can hold the record against the patent.

- A radius is positive when its centre is on the sensor side. Some patents use other signs.
- Leave out `n` and `v` for air. Use `null` for a flat radius.
- `stop.after` counts surfaces from 1.
- Only name a lens in `resembles` if the maker, date and shape all fit. It is always graded `estimated`.

The check traces a ray through your table. A focal length off by more than 1 percent, or a back focus off by more than 2, almost always means a misread digit or sign. Some patents really are wrong. If yours is, mark `focal_mm` as disputed and say what it traces to.

A design is Petzval compatible when its table comes to a sharp focus at full aperture. The site works that out, so no file can claim it. To flag a lens, name it in the design's `lens`. Never fit or adapt a design to stand in for a lens.

## What to add first

Every lens, camera and film stock gets zero to three stars for how much of it can be simulated. The site works them out ([what earns a star](https://glassandgrain.dev/simulation/)). Records that earn stars help most:

- **Lenses:** a patent design, or the maker's curves for vignetting, distortion and sharpness. Put the curves in the lens's `performance`, with the stop, the focus distance and, for a zoom, the focal length.
- **Cameras:** log curve and gamut, and measured color response and noise of that exact model.
- **Film stocks:** tone curve, color sensitivity, sharpness, grain and dyes.

## Film curves

`tools/trace_kodak.py` reads curves from the vector drawings inside Kodak's PDFs. Add a stock to its table of charts, or try `tools/read_kodak.py`, which finds the charts by itself. Don't trace a screenshot if a vector version exists. Both tools take the scale from the printed numbers, which don't sit exactly on their ticks. Take it from the drawn ticks or grid lines instead, then run `tools/check_ink.py`, which puts every value back on the page and looks for the line.

## Measurements

Copies of one lens differ, and they change with age, service and tuning. So a test of a real lens gets its own file in `data/measurements/<maker>/`, linked to the lens. It never replaces the maker's figures, and it never speaks for other copies.

It can hold focal length, true T-stop, close focus, entrance pupil, image circle, light loss, distortion and sharpness. Every file needs:

- **The copy.** A made-up id that stays the same in every test of that lens, its mount, and whether it is original, serviced or modified. Leave out the serial number unless the owner wants it public, and never build the id from it.
- **The setup.** How the lens was set up that day. If it is shimmed, recoated or serviced, the next test is a new file with a new setup. Keep the old one: before and after are both worth having.
- **The method.** Who measured it, when, with what, and enough detail for someone else to repeat it.
- **The settings.** Focus distance for every result and where it is measured from, the marked T-stop or f-number, the light, and the focal length of a zoom. For an anamorphic lens, also the direction across the picture.
- **The uncertainty.** Plus or minus, at about 95 percent confidence. If you don't know it, say so in `gaps`. Don't guess.
- **The raw data.** Link the charts, frames or readings in `sources`, so others can check your work.

Record what you read, including a result that looks odd. If it is far from the engraving, check it, then mark it disputed and say why. Results worked out by software from a design aren't measurements. Ask the client or owner before you share tests made on a job, and leave the job out of the file. A test says how a lens measured. It doesn't mean anyone approved it or shot with it.

Readout times and other camera tests don't have a file of their own yet. Open an issue if you have some.
