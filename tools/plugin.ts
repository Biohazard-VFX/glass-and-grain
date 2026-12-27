/** Emit a portable submission archive. Keep provider-specific transport fields out of the generic MCP manifest. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { zipSync, strToU8 } from "fflate";
const root = "plugins/glass-and-grain/";
const file = (path: string) => readFileSync(root + path);
const mcp = JSON.parse(file("mcp.json").toString());
mcp.mcpServers["glass-and-grain"].extensions = { "com.openai": { auth: { type: "none" } } };
const plugin = JSON.parse(file("plugin.json").toString());
plugin.extensions = { "com.openai": plugin.extensions["com.openai"] };
const skill = "skills/glass-and-grain/SKILL.md";
const archive = zipSync(
  {
    "plugin.json": strToU8(JSON.stringify(plugin, null, 2)),
    "mcp.json": strToU8(JSON.stringify(mcp, null, 2)),
    "assets/icon.png": file("assets/icon.png"),
    [skill]: file(skill),
  },
  { mtime: new Date("2026-01-01T00:00:00Z"), level: 9 },
);
mkdirSync("public/downloads", { recursive: true });
writeFileSync("public/downloads/glass-and-grain.zip", archive);
