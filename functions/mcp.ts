/** The public MCP server: streamable HTTP, no sessions, no sign-in, read only. */
import type { Catalog } from "../lib/load";
import { coverage, fieldOfView, fitsArea, rows, search } from "../lib/geometry";

interface Env { ASSETS: { fetch(url: URL | string): Promise<Response> } }
interface Call { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }
type Arguments = Record<string, unknown>;

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const SITE = "https://glassandgrain.dev";
const id = { type: "string", description: "A record id from search, such as arri/alexa-35, arri/signature-prime/47, zeiss-super-speed-35-1975 or kodak/5219" };
const readOnly = { readOnlyHint: true, openWorldHint: false, destructiveHint: false, idempotentHint: true };

const tools = [
  {
    name: "search",
    title: "Search the catalog",
    description: "Find cameras, lenses, optical prescriptions and film stocks by maker, name, focal length, mount or patent number. Every word must match. Returns ids to use with the other tools.",
    inputSchema: { type: "object", properties: { query: { type: "string" }, kind: { type: "string", enum: ["camera", "lens", "design", "film"] }, limit: { type: "integer", minimum: 1, maximum: 100, default: 20 } }, required: ["query"] },
    annotations: readOnly,
  },
  {
    name: "get_record",
    title: "Get a full record",
    description: "Read camera modes, lens specifications, optical prescriptions, film curves or measurements of one physical lens by catalog ID. A lens lists the ids of its measured copies. A few cameras carry their measured color response, which is under the Apache License 2.0, and some carry noise measured by Bill Claff of Photons to Photos: credit him when you pass it on. curve_terms names the makers whose own terms apply to a record's curves, which are not under the MIT License. simulation says how much of a lens, camera or film stock can be simulated, from 0 to 3 stars, and what is missing. Includes source links and flags for estimated or disputed values.",
    inputSchema: { type: "object", properties: { id }, required: ["id"] },
    annotations: readOnly,
  },
  {
    name: "find_modes",
    title: "Match a plate to recording modes",
    description: "Find camera modes that record a picture of this size in pixels. Useful when a plate arrives without camera notes.",
    inputSchema: { type: "object", properties: { width: { type: "integer", minimum: 1 }, height: { type: "integer", minimum: 1 } }, required: ["width", "height"] },
    annotations: readOnly,
  },
  {
    name: "field_of_view",
    title: "Field of view and coverage",
    description: "Angles for a focal length on a camera mode, in degrees, and whether a lens covers it. Give a lens id, or a focal length.",
    inputSchema: { type: "object", properties: { camera: { type: "string" }, mode: { type: "string", description: "Mode id. The first mode if left out." }, lens: { type: "string", description: "Lens id from search" }, focal_mm: { type: "number", exclusiveMinimum: 0 }, squeeze: { type: "number", minimum: 1, description: "Anamorphic squeeze, if no lens id is given" } }, required: ["camera"] },
    annotations: readOnly,
  },
  {
    name: "petzval_document",
    title: "Get a file for Petzval",
    description: "A petzval.lens/1 document for a patent design or a Petzval compatible lens, or a petzval.grain/1 document for a film stock.",
    inputSchema: { type: "object", properties: { id }, required: ["id"] },
    annotations: readOnly,
  },
];

class Mistake extends Error {}
const wanted = (a: Arguments, key: string) => {
  if (typeof a[key] !== "string" || !a[key]) throw new Mistake(`${key} is required`);
  return a[key] as string;
};

async function run(name: string, a: Arguments, c: Catalog, env: Env): Promise<unknown> {
  if (name === "search") {
    const list = rows(c).filter((r) => !a.kind || r.kind === a.kind);
    const found = search(list, wanted(a, "query"), Math.min(100, Math.max(1, Number(a.limit) || 20)));
    return { results: found.map(({ text: _, href, ...r }) => ({ ...r, url: SITE + href })) };
  }
  if (name === "get_record") {
    const key = wanted(a, "id");
    const camera = c.cameras.find((r) => r.id === key);
    const response = c.responses.find((r) => r.camera === key);
    const noise = c.noise.find((r) => r.camera === key);
    if (camera) return { kind: "cameras", ...camera, ...(response && { response }), ...(noise && { noise }) };
    for (const kind of ["lenses", "designs", "films", "formats", "mounts", "colour", "measurements"] as const) {
      const hit = (c[kind] as { id: string }[]).find((r) => r.id === key);
      if (hit) return { kind, ...hit };
    }
    const series = c.lenses.find((s) => key.startsWith(`${s.id}/`));
    const lens = series?.lenses.find((l) => `${series.id}/${l.id}` === key);
    if (series && lens) {
      const { lenses: _, ...set } = series;
      const measurements = c.measurements.filter((m) => m.lens === key).map((m) => m.id);
      return { kind: "lens", ...lens, id: key, series: set, ...(measurements.length && { measurements }) };
    }
    throw new Mistake(`No record called ${key}. Use search to find its id.`);
  }
  if (name === "find_modes") {
    const [w, h] = [a.width, a.height];
    if (!(typeof w === "number" && typeof h === "number" && Number.isSafeInteger(w) && Number.isSafeInteger(h) && w > 0 && h > 0)) throw new Mistake("width and height must be more than zero");
    return { modes: c.cameras.flatMap((r) => r.modes.filter((m) => [m.photosites, ...(m.recorded ?? [])].some(([x, y]) => x === w && y === h)).map((m) => ({ camera: r.id, mode: m.id, name: `${c.makers[r.maker].name} ${r.name}, ${m.name}`, width_mm: m.width_mm, height_mm: m.height_mm, squeeze: m.squeeze ?? 1 }))) };
  }
  if (name === "field_of_view") {
    const camera = c.cameras.find((r) => r.id === wanted(a, "camera"));
    if (!camera) throw new Mistake(`No camera called ${a.camera}. Use search to find its id.`);
    const mode = a.mode ? camera.modes.find((m) => m.id === a.mode) : camera.modes[0];
    if (!mode) throw new Mistake(`${camera.id} has no mode ${a.mode}. It has: ${camera.modes.map((m) => m.id).join(", ")}`);
    const series = a.lens ? c.lenses.find((s) => String(a.lens).startsWith(`${s.id}/`)) : undefined;
    const lens = series?.lenses.find((l) => `${series.id}/${l.id}` === a.lens);
    if (a.lens && !lens) throw new Mistake(`No lens called ${a.lens}. Use search to find its id.`);
    const focal = lens?.focal_mm ?? a.focal_mm;
    if (typeof focal !== "number" || !Number.isFinite(focal) || focal <= 0) throw new Mistake("Give a lens id or a positive focal_mm");
    const squeeze = series?.squeeze ?? a.squeeze ?? 1;
    if (typeof squeeze !== "number" || !Number.isFinite(squeeze) || squeeze < 1) throw new Mistake("Squeeze must be at least 1");
    const circle = lens?.image_circle_mm ?? series?.image_circle_mm;
    const area = lens?.circular ? undefined : series?.covered_area_mm;
    return { camera: camera.id, mode: mode.id, width_mm: mode.width_mm, height_mm: mode.height_mm, focal_mm: focal, degrees: fieldOfView(focal, mode.width_mm, mode.height_mm, squeeze), coverage: circle ? coverage(circle, mode.width_mm, mode.height_mm) : area ? (fitsArea(area, mode.width_mm, mode.height_mm) ? { covers: true, covered_area_mm: area } : `Unknown. The maker only says it covers ${area.join(" x ")} mm`) : "The maker's image circle is not on record", note: "Focused at infinity, without distortion" };
  }
  if (name === "petzval_document") {
    const asked = wanted(a, "id");
    const lens = c.lenses.flatMap((s) => s.lenses.map((l) => ({ id: `${s.id}/${l.id}`, design: l.petzval_design }))).find((l) => l.id === asked);
    if (lens && !lens.design) throw new Mistake(`${asked} isn't Petzval compatible. The catalog has no working patent design for it.`);
    const key = lens?.design ?? asked;
    if (c.designs.some((d) => d.id === key && !d.petzval_compatible)) throw new Mistake(`${key} isn't Petzval compatible. The table its patent prints does not come to a focus.`);
    const path = c.designs.some((d) => d.id === key) ? `lenses/${key}` : c.films.some((f) => f.id === key && f.granularity && f.characteristic) ? `grain/${key.replace("/", "-")}` : undefined;
    if (!path) throw new Mistake(`There is no Petzval file for ${key}. Prescriptions and color negative stocks with grain curves have one.`);
    return (await env.ASSETS.fetch(`${SITE}/api/v1/petzval/${path}.json`)).json();
  }
  throw new Mistake(`Unknown tool: ${name}`);
}

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });

async function answer(call: Call, env: Env) {
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: call.id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: call?.id ?? null, error: { code, message } });
  if (!call || call.jsonrpc !== "2.0" || typeof call.method !== "string") return fail(-32600, "Not a JSON-RPC 2.0 request");
  if (call.id === undefined) return undefined;
  if (call.method === "initialize") {
    const asked = String(call.params?.protocolVersion);
    return ok({
      protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
      capabilities: { tools: {} },
      serverInfo: { name: "glass-and-grain", title: "Glass and Grain", version: "0.1.0", websiteUrl: SITE },
      instructions: "Sourced data on cinema cameras, lenses and film. Start with search. Lengths are in millimetres. Prescriptions come from patents, and the lens on sale may differ.",
    });
  }
  if (call.method === "ping") return ok({});
  if (call.method === "tools/list") return ok({ tools });
  if (call.method === "tools/call") {
    const name = String(call.params?.name);
    if (!tools.some((t) => t.name === name)) return fail(-32602, `Unknown tool: ${name}`);
    try {
      if (call.params?.arguments != null && (typeof call.params.arguments !== "object" || Array.isArray(call.params.arguments))) return fail(-32602, "Tool arguments must be an object");
      const catalog = (await (await env.ASSETS.fetch(`${SITE}/api/v1/catalog.json`)).json()) as Catalog;
      const result = await run(name, (call.params?.arguments ?? {}) as Arguments, catalog, env);
      return ok({ content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result });
    } catch (e) {
      if (!(e instanceof Mistake)) throw e;
      return ok({ content: [{ type: "text", text: e.message }], isError: true });
    }
  }
  return fail(-32601, `Unknown method: ${call.method}`);
}

export const onRequest = async ({ request, env }: { request: Request; env: Env }) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method === "GET" && request.headers.get("Accept")?.includes("text/html")) return Response.redirect(`${SITE}/use/#mcp`, 302);
  if (request.method !== "POST") return new Response("Send JSON-RPC requests with POST.", { status: 405, headers: { ...headers, Allow: "POST, OPTIONS" } });
  let body: Call | Call[];
  try {
    body = await request.json();
  } catch {
    return reply({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "The body is not JSON" } }, 400);
  }
  if (Array.isArray(body)) {
    const all = (await Promise.all(body.slice(0, 20).map((c) => answer(c, env)))).filter(Boolean);
    return all.length ? reply(all) : new Response(null, { status: 202, headers });
  }
  const one = await answer(body, env);
  return one ? reply(one) : new Response(null, { status: 202, headers });
};
