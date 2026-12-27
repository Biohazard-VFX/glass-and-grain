import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { onRequest } from "../functions/mcp";
const read = (path: string) => readFileSync(`plugins/glass-and-grain/${path}`, "utf8");
const plugin = JSON.parse(read("plugin.json"));
test("one plugin name, one skill, same public endpoint", () => {
  expect(JSON.parse(read(".claude-plugin/plugin.json")).name).toBe(plugin.name);
  expect(read(`skills/${plugin.name}/SKILL.md`)).toContain(`name: ${plugin.name}\n`);
  for (const f of ["mcp.json", ".mcp.json"])
    expect(JSON.parse(read(f)).mcpServers[plugin.name].url).toBe("https://glassandgrain.dev/mcp");
});
test("the review scenarios reference real read-only tools", async () => {
  const request = new Request("https://glassandgrain.dev/mcp", {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  const r = await onRequest({ request, env: { ASSETS: { fetch } } });
  const { tools } = (await r.json()).result;
  const cases = plugin.extensions["com.openai"].review.test_cases;
  expect(cases.positive).toHaveLength(5);
  expect(cases.negative).toHaveLength(3);
  const exercised = new Set(
    cases.positive.flatMap((c: { tools_triggered: string }) => c.tools_triggered.split(", ")),
  );
  expect(exercised).toEqual(new Set(tools.map((t: { name: string }) => t.name)));
  for (const t of tools)
    expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
});
