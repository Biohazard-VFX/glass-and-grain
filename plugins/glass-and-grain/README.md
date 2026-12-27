# Glass and Grain

A camera, lens and film reference for cinematography and VFX. Includes one skill and one hosted, read-only MCP server.

- Which recording modes match a 4448 × 3096 plate?
- Does a Cooke Anamorphic/i S35 50 mm cover the ALEXA 35 in 3.3K 6:5?
- Get the Petzval grain profile for Kodak 5219.

## Install in Claude Code

```text
/plugin install glass-and-grain --marketplace Biohazard-VFX/glass-and-grain
```

## Access and privacy

Tool calls send search terms, record IDs, dimensions and lens settings to `https://glassandgrain.dev/mcp` on Cloudflare. No login, local code, file access, hooks, credentials, telemetry or background processes. The server exposes `search`, `get_record`, `find_modes`, `field_of_view` and `petzval_document`. Hosted tools can change independently of the pinned package. The standalone skill can also read public JSON from the same site.

[Setup](https://glassandgrain.dev/use/#agents) · [Privacy](https://glassandgrain.dev/privacy/) · [MIT License](https://glassandgrain.dev/terms/) · [Support](https://github.com/Biohazard-VFX/glass-and-grain/issues)
