import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const origin = process.env.BASE || "http://127.0.0.1:4396";
const out = ".sources/vignette/";
await fs.mkdir(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME });
try {
  for (const width of [390, 1456, 320]) {
    const p = await b.newPage({ viewport: { width, height: 925 }, isMobile: width < 700, hasTouch: width < 700 });
    p.setDefaultTimeout(14000);
    const e = (s) => p.locator(s).first();
    const errors = [];
    p.on("pageerror", (x) => errors.push(x.message));
    const shot = async (n) => {
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${out}${width}-${n}.png`, fullPage: true });
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    };
    const pixel = () => e("[data-map]").evaluate((el) => el.toDataURL());
    try {
      await p.goto(origin + "/lenses/arri/master-prime/#50", { waitUntil: "networkidle" });
      assert.equal(await e("gg-illumination").count(), 1);
      await e("[data-map]").waitFor();
      await shot("open");
      const start = await pixel();
      await e('gg-illumination button:has-text("f/4")').click();
      assert.notEqual(await pixel(), start);
      await e("[data-format]").selectOption("film/super-16@full", { force: true });
      await shot("crop");
      assert.match(await e("[data-corner]").textContent(), /EV/);
      await e('[data-length="65"]').click();
      await e("gg-illumination").waitFor({ state: "hidden" });
      await e('[data-length="100"]').click();
      await e("[data-map]").waitFor();
      assert.match(await e('.utilities a[href^="/compare/"]').getAttribute("href"), /master-prime\/100/);
      await e('.utilities a[href^="/compare/"]').click();
      await e("#gateStatus").waitFor();
      assert.match(await e("#choose").innerText(), /100 mm/);
      await e("[data-map]").waitFor();
      await shot("desk");
      await p.goto(origin + "/designs/sigma-ff-high-speed-20-2015/", { waitUntil: "networkidle" });
      await e("[data-map]").waitFor();
      await shot("sigma");
      await p.goto(origin + "/lenses/atlas/mercury/", { waitUntil: "networkidle" });
      await e("[data-footprint]").waitFor();
      assert(!(await e("[data-map]").isVisible()));
      await shot("area");
      assert.deepEqual(errors, []);
      console.log("OK", width);
    } catch (err) {
      console.log(errors, p.url());
      throw err;
    } finally {
      await p.close();
    }
  }
} finally {
  await b.close();
}
