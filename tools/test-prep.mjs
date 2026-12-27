import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
const out = ".sources/prep/";
await mkdir(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME });
try {
  for (const width of [1456, 390, 320]) {
    const p = await b.newPage({ viewport: { width, height: 880 }, hasTouch: width < 600, isMobile: width < 600 });
    p.setDefaultTimeout(8000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const e = (s) => p.locator(s).first();
    const tap = (s) => (width < 600 ? e(s).tap() : e(s).click());
    await p.goto(
      (process.env.BASE || "http://127.0.0.1:4381") +
        "/compare/?camera=arri/alexa-35@4k-2x1&lens=zeiss-master-prime-50-2004",
      { waitUntil: "networkidle" },
    );
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),"The page must fit the phone, including the footer");
    assert(await e("#prep").isVisible(), "Camera prep opens from Coverage");
    await tap("#prep");
    await e("#kit-name").fill("Shot 17B");
    await tap("#kit-save");
    await e("#saved button").waitFor();
    await tap("#kit-close");
    await tap("#undo");
    await tap("#prep");
    await Promise.all([
      p.waitForURL((url) => url.search.includes("zeiss-master-prime-50-2004")),
      tap("#saved button"),
    ]);
    await e("#choose").filter({ hasText: "Master Prime" }).waitFor();
    assert.match(await e("#choose").innerText(), /Master Prime/);
    await tap("#prep");
    await e("#test-lens").selectOption("leica-summilux-35-aspherical-1990",{force:true});
    await e("#falloff-grid tbody tr:nth-child(2)").waitFor();
    await p.screenshot({ path: out + width + ".png" });
    assert(
      await p.evaluate(
        () =>
          document.querySelector("#prep-dialog").scrollWidth <= document.querySelector("#prep-dialog").clientWidth,
      ),
    );
    const dl = p.waitForEvent("download");
    await tap("#native-shot");
    const zip = unzipSync(await readFile(await (await dl).path()));
    const doc = JSON.parse(new TextDecoder().decode(zip["camera.shot.json"]));
    assert(zip[doc.lens]);
    assert.deepEqual(doc.history,{});
    assert.equal(doc.frame.width, 4096);
    assert.equal(doc.format, "petzval.shot/2");
    if (width === 1456) {
      await (await dl).saveAs(out + "shot.zip");
      await p.pdf({ path: out + "sheet.pdf", format: "A4", printBackground: true });
    }
    p.once("dialog", (d) => d.accept());
    await tap("#saved button:last-child");
    assert.equal(await p.locator("#saved button").count(), 0);
    assert.deepEqual(errors, []);
    console.log(width, "prep OK");
    await p.close();
  }
} finally {
  await b.close();
}
