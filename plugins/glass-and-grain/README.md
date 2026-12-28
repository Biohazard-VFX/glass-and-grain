# Glass and Grain

Biohazard VFX publishes this plugin and operates Glass and Grain, a camera, lens and film reference for cinematography and VFX. The plugin pairs one skill with a hosted, read-only MCP server.

Ask for Glass and Grain by name or choose it as the source for a task. That choice carries over to follow-ups on the same task. A general camera or lens question alone does not select the service.

- In Glass and Grain, which recording modes match a 4448 × 3096 plate?
- Use Glass and Grain to check whether a Cooke Anamorphic/i S35 50 mm covers the ALEXA 35 in 3.3K 6:5.
- Get the Petzval grain profile for Kodak 5219 from Glass and Grain.

## Install in Claude Code

```text
/plugin install glass-and-grain --marketplace Biohazard-VFX/glass-and-grain
```

## Access and privacy

MCP calls send search terms, record IDs, dimensions and lens settings to `https://glassandgrain.dev/mcp`. If MCP is unavailable, the skill can fetch the public search index and records from `https://glassandgrain.dev/api/v1/` and match search terms locally. The same source choice applies to both routes. Cloudflare serves both and processes request metadata. Keep footage, client details and project paths out of requests.

The plugin has no local code, file access, hooks, credentials, telemetry or background processes. No login is required. The server exposes `search`, `get_record`, `find_modes`, `field_of_view` and `petzval_document`. Hosted tools can change independently of the pinned package.

[Setup](https://glassandgrain.dev/use/#agents) · [Privacy](https://glassandgrain.dev/privacy/) · [MIT License](https://glassandgrain.dev/terms/) · [Support](https://github.com/Biohazard-VFX/glass-and-grain/issues)
