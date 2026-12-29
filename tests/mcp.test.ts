import { expect, test } from "bun:test";
import { onRequest } from "../functions/mcp";
import { load } from "../lib/load";

const { catalog } = load();
const env = { ASSETS: { fetch: async () => Response.json(catalog) } };
const send = (body: unknown, init: RequestInit = {}) => onRequest({ request: new Request("https://glassandgrain.dev/mcp", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), ...init }), env });
const call = async (name: string, args: unknown) => (await (await send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })).json()).result;

test("agrees on a protocol version", async () => {
  const start = async (v: string) => (await (await send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: v } })).json()).result.protocolVersion;
  expect(await start("2025-06-18")).toBe("2025-06-18");
  expect(await start("1999-01-01")).toBe("2025-11-25");
});

test("answers notifications with nothing", async () => expect((await send({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202));

test("refuses what it can't read", async () => {
  expect((await send("{")).status).toBe(400);
  expect((await send(undefined as never, { method: "GET", body: undefined })).status).toBe(405);
  expect((await (await send({ jsonrpc: "2.0", id: 1, method: "nope" })).json()).error.code).toBe(-32601);
});

test("rejects malformed calls and invalid dimensions", async () => {
  expect((await (await send(null)).json()).error.code).toBe(-32600);
  const bad = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search", arguments: [] } };
  expect((await (await send(bad)).json()).error.code).toBe(-32602);
  expect((await call("find_modes", { width: 4448.5, height: 3096 })).isError).toBe(true);
  expect((await call("field_of_view", { camera: "arri/alexa-35", focal_mm: 35, squeeze: 0.5 })).isError).toBe(true);
});

test("finds the cameras behind a plate", async () => {
  const { modes } = (await call("find_modes", { width: 4608, height: 3164 })).structuredContent;
  const cameras = modes.map((m: { camera: string }) => m.camera);
  expect(cameras).toContain("arri/alexa-35");
  expect(cameras).not.toContain("arri/alexa-mini-lf");
});

test("works out an anamorphic field of view", async () => {
  const r = (await call("field_of_view", { camera: "arri/alexa-35", mode: "3.3k-6x5", lens: "cooke/anamorphic-i-s35/50" })).structuredContent;
  expect(r.degrees.horizontal).toBeCloseTo(44.04, 1);
  expect(r.coverage.covers).toBe(true);
});

test("a covered area answers yes or unknown, never no", async () => {
  const ask = async (camera: string, mode: string) => JSON.parse((await call("field_of_view", { camera, mode, lens: "atlas/mercury/42" })).content[0].text).coverage;
  expect(await ask("arri/alexa-mini-lf", "4.5k-lf-3x2-open-gate")).toEqual({ covers: true, covered_area_mm: [36.7, 25.54] });
  expect(await ask("red/v-raptor-x-8k-vv", "8k-17x9")).toStartWith("Unknown");
});

test("offers a Petzval file only for a lens with a working design", async () => {
  expect((await call("petzval_document", { id: "arri/master-prime/50" })).isError).toBeFalsy();
  // Reversal film is charted against log exposure, so its grain curves make no Petzval file.
  expect((await call("petzval_document", { id: "kodak/7280" })).content[0].text).toContain("no Petzval file");
  for (const id of ["leitz/hugo/35", "arri/master-prime/75", "zeiss-master-prime-75-2004"]) expect((await call("petzval_document", { id })).content[0].text).toContain("isn't Petzval compatible");
});

test("explains mistakes instead of failing", async () => {
  for (const [name, args] of [["get_record", { id: "none" }], ["field_of_view", { camera: "arri/alexa-35", mode: "none", focal_mm: 35 }], ["search", {}]] as const) {
    const r = await call(name, args);
    expect(r.isError).toBe(true);
    expect(r.content[0].text.length).toBeGreaterThan(5);
  }
});
