# Glass and Grain SDK

| File | Use |
| --- | --- |
| `include/glass_and_grain.h` | The whole catalog as one C header. No parser, files or network. C99 and C++. |
| `petzval/lenses/` | Lens prescriptions Petzval opens as they are |
| `petzval/grain/` | Film grain Petzval opens as it is |
| `catalog.json` | Every record, with sources and evidence |
| `MAKER-TERMS.md` | Which curves are not under the MIT License, and whose terms apply |

```c
#define GLASS_AND_GRAIN_IMPLEMENTATION
#include "glass_and_grain.h"

const gg_camera *camera = gg_find_camera("arri/alexa-35");
const gg_mode *mode = gg_find_mode(camera, "4.6k-3x2-open-gate");
const gg_design *lens = gg_find_design("zeiss-super-speed-35-1975");
/* mode->width_mm and mode->height_mm are the sensor. lens->petzval is a petzval.lens/1 document. */
```

Link the maths library (`-lm`) on Linux.

Prescriptions come from patents. The lens on sale may differ. Coatings and clear radii are assumed, and each document says so in its notes.

Tables and structs grow between versions. Compile the header into your program, and rebuild everything that uses it when you update. Don't share its structs with code built from another version.

## Log curves

Call `gg_encode` and `gg_decode`. They work for every curve.

If you read the numbers yourself, use `pieces` and `piece_count`. The members from `cut` to `linear_lift` only describe a curve that is one log and one straight line. For any other, such as Nikon N-Log or Canon Log 3, they are NaN.

In `catalog.json` and the API, such a curve has `curve.pieces` and no `cut`. If your tool doesn't support a piece's `kind`, stop and say so. Don't fall back to another curve.
