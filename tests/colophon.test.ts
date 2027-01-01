import { expect, test } from "bun:test";
import { load } from "../lib/load";

const { catalog } = load();

test("the colophon credits every site that hosts a document", async () => {
  const page = await Bun.file("src/pages/colophon.astro").text();
  const domain = (url: string) => new URL(url).hostname.split(".").slice(-2).join(".");
  const makers = new Set([...Object.values(catalog.makers).map((m) => domain(m.url)), "fujifilm.com", "fujifilm-x.com", "fujifilm-dsc.com", "canon.jp", "canon.ca", "canon.ie", "in.canon", "asia.canon", "global.canon", "start.canon", "c-wss.com", "bigcontent.io", "canon-europe.com", "nikonusa.com", "nikon-cdn.com", "nikonimglib.com", "blackmagicdesign.com", "shopify.com", "sony.com", "sony.net", "sony.jp", "sony-cinematography.com", "panasonic-la.com", "l-mount.com", "arrirental.com"]);
  // Hosts that belong to a maker, its distributor or its website builder, under another domain.
  const own = ["s7d1.scene7.com", "www.xeenglobal.com", "kodakprofessional.com", "imaging.kodakalaris.com", "fomaobchod.cz", "dl.djicdn.com", "pro-av.panasonic.net", "eww.pavc.panasonic.co.jp", "www.zeiss.co.uk", "www.kenko-pi.co.jp", "nisioptics.co.uk", "nisiopticsusa.com", "offload-assets.framercoder.com", "blackwing7.directus.app"];
  const known = new Set(["web.archive.org", "github.com", "patents.google.com", ...own]);
  const records = [catalog.cameras, catalog.lenses, catalog.designs, catalog.films, catalog.formats, catalog.mounts, catalog.colour, catalog.measurements, catalog.responses, catalog.noise].flat();
  const missing = records
    .flatMap((r) => Object.values(r.sources).map((s) => s.url))
    .filter((url) => !known.has(new URL(url).host) && !makers.has(domain(url)) && !page.includes(`"${new URL(url).host}"`));
  expect(missing).toEqual([]);
});
