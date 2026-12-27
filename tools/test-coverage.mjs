import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const b = await chromium.launch({ executablePath: process.env.CHROME });
const base = process.env.BASE || "http://127.0.0.1:4381";
const out = ".sources/coverage/";
await fs.mkdir(out, { recursive: true });
try {
  for (const width of [1456, 390, 320]) {
    const p = await b.newPage({ viewport: { width, height: 940 }, hasTouch: width < 760, isMobile: width < 760 });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const e = (s) => p.locator(s);
    const load = async (params) => {
      await p.goto(base + "/compare/?" + params, { waitUntil: "networkidle" });
      await e("#plot [data-guide]").first().waitFor();
    };
    const snap = async (name) => {
      await p.screenshot({ path: out + width + name + ".png", fullPage: true });
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    };
    await load("area=36.7x25.54");
    assert.match(await e("#gateStatus").innerText(), /Covers/);
    assert.match(await e("#dia").innerText(), /36.7/);
    await snap("area");
    await load("area=32x23");
    assert.match(await e("#gateStatus").innerText(), /Unknown/);
    assert.equal(await e("[data-miss]").count(), 0);
    await load("lens=fujinon/premista/28-100");
    assert.match(await e("#choose").innerText(), /28–100/);
    await e("[data-num=mm]").fill("73");
    await p.keyboard.press("Enter");
    assert.match(p.url(), /premista/);
    await p.reload({ waitUntil: "networkidle" });
    assert.equal(await e("[data-num=mm]").inputValue(), "73");
    await snap("zoom");
    await e("#choose").click();
    await e("#catalogue input").fill("Premista 73");
    assert(await e('[data-id="fujinon/premista/28-100"]').isVisible());
    await e("[data-close]").click();
    await load("circle=43.3");
    await snap("coverage");
    if (width < 760) await e("[data-pane=lines]").click();
    await e("#frame-scale").focus();
    await p.keyboard.press("ArrowLeft");
    assert.equal(await e("[data-line=scale]").inputValue(), "99");
    await e("#full-frame").click();
    assert.equal(await e("[data-line=scale]").inputValue(), "100");
    const dl = p.waitForEvent("download");
    await e("#save-card").click();
    const card = await dl;
    await card.saveAs(out + width + "-card.png");
    const bytes = await fs.readFile(await card.path());
    assert.equal(bytes.toString("ascii", 1, 4), "PNG");
    assert(bytes.readUInt32BE(16) >= 1800);
    assert.deepEqual(errors, []);
    console.log(width, "OK", bytes.length);
    await p.close();
  }
} finally {
  await b.close();
}
