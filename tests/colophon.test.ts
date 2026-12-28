import { expect, test } from "bun:test";
import { load } from "../lib/load";

const { catalog } = load();

test("the colophon credits every site that hosts a document", async () => {
  const page = await Bun.file("src/pages/colophon.astro").text();
  const domain = (url: string) => new URL(url).hostname.split(".").slice(-2).join(".");
  const makers = new Set([...Object.values(catalog.makers).map((m) => domain(m.url)), "fujifilm.com", "fujifilm-x.com", "canon.jp", "canon.ca", "canon.ie", "in.canon", "asia.canon", "c-wss.com", "bigcontent.io", "canon-europe.com", "nikonusa.com", "blackmagicdesign.com", "shopify.com", "sony.com", "sony.net", "panasonic-la.com", "l-mount.com", "arrirental.com"]);
  const known = new Set(["web.archive.org", "patents.google.com"]);
  const records = [catalog.cameras, catalog.lenses, catalog.designs, catalog.films, catalog.formats, catalog.mounts, catalog.colour].flat();
  const missing = records
    .flatMap((r) => Object.values(r.sources).map((s) => s.url))
    .filter((url) => !known.has(new URL(url).host) && !makers.has(domain(url)) && !page.includes(`"${new URL(url).host}"`));
  expect(missing).toEqual([]);
});
