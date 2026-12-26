<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/wordmark-light.svg">
    <img src="design/wordmark-dark.svg" width="520" alt="Glass and Grain">
  </picture>
</p>

<p align="center">Open data on cameras, lenses and film, with a source for every number.<br><a href="https://glassandgrain.dev">glassandgrain.dev</a></p>

Glass and Grain is a free catalog for cinematographers and VFX artists. It covers the exact area each camera mode reads, what makers publish about their lenses, full optical prescriptions from patents, and film stocks as curves you can calculate with.

Every value says where it came from and how sure we are of it.

## Use it

**API.** Plain JSON, no key:

```sh
curl https://glassandgrain.dev/api/v1/cameras/arri/alexa-35.json
```

Start at [`/api/v1/index.json`](https://glassandgrain.dev/api/v1/index.json), or get everything in [`catalog.json`](https://glassandgrain.dev/api/v1/catalog.json).

**MCP server.** Let an AI assistant look things up:

```sh
claude mcp add --transport http glass-and-grain https://glassandgrain.dev/mcp
```

**SDK.** One C header with the whole catalog inside. No network, files or parser:

```c
#define GLASS_AND_GRAIN_IMPLEMENTATION
#include "glass_and_grain.h"

const gg_mode *mode = gg_find_mode(gg_find_camera("arri/alexa-35"), "4.6k-3x2-open-gate");
const gg_design *lens = gg_find_design("zeiss-super-speed-35-1975");
```

[Download it](https://glassandgrain.dev/sdk/glass-and-grain.zip). Prescriptions and film grain come as files Petzval opens as they are.

## Add to it

[Send a lens](https://glassandgrain.dev/contribute/) with a name and a link, or read [CONTRIBUTING.md](CONTRIBUTING.md) to write the record yourself.

## Work on it

```sh
bun install
bun run dev      # the site
bun run check    # every record
bun test
bun run build    # site, API and SDK into dist/
```

Every push to `main` goes live. Pull requests get their own preview.

| Folder | Holds |
| --- | --- |
| `data/` | The catalog. Each file is one record. |
| `lib/` | Schema, checks, ray tracing and exporters |
| `src/` | The site and the API, in Astro |
| `functions/mcp.ts` | The MCP server |
| `sdk/`, `tools/` | The SDK, and scripts that read data sheets |

## License

[MIT](LICENSE), data included. Names of makers and products belong to their owners, and only identify what the data describes. None of them have endorsed this.
