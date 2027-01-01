<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/wordmark-light.svg">
    <img src="design/wordmark-dark.svg" width="520" alt="Glass and Grain">
  </picture>
</p>

<p align="center">Camera formats, lens specifications and motion picture film stocks.<br><a href="https://glassandgrain.dev">glassandgrain.dev</a></p>

Glass and Grain is an open reference for cinematographers and VFX artists. Compare sensor coverage, check a recording format or download optical prescriptions and film curves. The JSON includes field-level sources and measurement notes.

## Use it

**API.** Plain JSON, no key:

```sh
curl https://glassandgrain.dev/api/v1/cameras/arri/alexa-35.json
```

Start at [`/api/v1/index.json`](https://glassandgrain.dev/api/v1/index.json), or get everything in [`catalog.json`](https://glassandgrain.dev/api/v1/catalog.json).

**Agent skill.** Install the [cinematography skill](plugins/glass-and-grain/skills/glass-and-grain/SKILL.md) with skills.sh:

```sh
npx skills add Biohazard-VFX/glass-and-grain --skill glass-and-grain
```

**Plugins.** [Setup and downloads](https://glassandgrain.dev/use/#agents) for Claude Code, ChatGPT and Hermes Agent. Biohazard VFX publishes the [portable plugin](plugins/glass-and-grain) and operates the read-only MCP server and public JSON API. The skill uses either route only when you ask for Glass and Grain or have chosen it for the task.

**MCP server.** Connect directly:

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

[Download it](https://glassandgrain.dev/sdk/glass-and-grain.zip). Includes native Petzval lens and grain profiles.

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

[MIT](LICENSE), data included, with two exceptions:

- The measured camera color response in [`data/responses`](data/responses) is under the [Apache License 2.0](data/responses/LICENSE).
- The lens curves (`performance`) and film curves were read from documents their makers published, and stay under [each maker's terms](https://glassandgrain.dev/terms/#curves). The MIT License doesn't cover them, or the film grain files worked out from them. [`data/terms.json`](data/terms.json) lists the makers.

The camera noise in [`data/noise`](data/noise) was measured by Bill Claff of [Photons to Photos](https://www.photonstophotos.net/) and is here with his permission. Please credit him when you use it.

Is something here yours? [Request a takedown](https://glassandgrain.dev/takedown/).

Names of makers and products belong to their owners, and only identify what the data describes. None of them have endorsed this.
