import { sampleLoss, type Profile } from "../lib/illumination";
const number = (x: number) => Number(x.toFixed(2));
function label(loss: number | null) {
  return loss === null
    ? "No data"
    : !Number.isFinite(loss)
      ? "Blocked"
      : `${loss > 0.005 ? "−" : loss < -0.005 ? "+" : ""}${Math.abs(loss).toFixed(2)} EV`;
}
class Illumination extends HTMLElement {
  static observedAttributes = ["data-design", "data-width", "data-height"];
  private profile?: Profile;
  private index = 0;
  private fraction = 0.5;
  private x = 0.75;
  private y = 0.25;
  private task?: AbortController;
  private find<T extends HTMLElement = HTMLElement>(s: string) {
    return this.querySelector<T>(s)!;
  }
  private observer = new ResizeObserver(() => this.paint());
  connectedCallback() {
    this.observer.observe(this);
    this.load();
    const slider = this.find<HTMLInputElement>("input");
    const sample = (v: number) => {
      this.fraction = v;
      this.x = 0.5 + v / 2;
      this.y = 0.5 - v / 2;
      this.plot();
    };
    slider.oninput = () => sample(+slider.value / 1000);
    for (const canvas of this.querySelectorAll("canvas")) {
      const move = (e: PointerEvent) => {
        const r = canvas.getBoundingClientRect();
        if (canvas.hasAttribute("data-curve")) {
          sample(Math.max(0, Math.min(1, (e.clientX - r.left - 37) / (r.width - 49))));
          return;
        }
        const w = +this.dataset.width!,
          h = +this.dataset.height!;
        this.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        this.y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
        this.fraction = Math.hypot((2 * this.x - 1) * w, (2 * this.y - 1) * h) / Math.hypot(w, h);
        this.plot();
      };
      canvas.onpointerdown = move;
      canvas.onpointermove = (e) => {
        if (e.buttons === 1) move(e);
      };
    }
  }
  disconnectedCallback() {
    this.task?.abort();
    this.observer.disconnect();
  }
  attributeChangedCallback(key: string, old: string | null, value: string | null) {
    if (!this.isConnected || old === value) return;
    if (key === "data-design") this.load();
    else this.paint();
  }
  private async load() {
    const id = this.dataset.design;
    this.task?.abort();
    this.profile = undefined;
    this.index = 0;
    this.hidden = !id;
    if (!id) return;
    const task = (this.task = new AbortController());
    const message = this.find("[data-message]");
    message.hidden = false;
    message.textContent = "Loading chart…";
    this.find("[data-ready]").hidden = true;
    const link = this.find<HTMLAnchorElement>("[data-patent]");
    link.href = "/designs/" + encodeURIComponent(id) + "/";
    if (location.pathname === link.pathname) {
      link.removeAttribute("href");
      link.textContent = "Patent estimate";
    }
    try {
      const res = await fetch("/illumination/" + encodeURIComponent(id) + ".json", { signal: task.signal });
      if (!res.ok) throw Error();
      const p: Profile = await res.json();
      if (task.signal.aborted) return;
      this.profile = p;
      this.find("[data-apertures]").textContent = p.printed ? "Patent clear apertures" : "Estimated clear apertures";
      const controls = this.find(".selector");
      controls.replaceChildren(
        ...p.stops.map(({ f }, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = `f/${f}`;
          b.onclick = () => {
            this.index = i;
            this.paint();
          };
          return b;
        }),
      );
      message.hidden = true;
      this.find("[data-ready]").hidden = false;
      this.paint();
    } catch {
      if (!task.signal.aborted) message.textContent = "Chart unavailable.";
    }
  }
  private paint() {
    const p = this.profile,
      w = +this.dataset.width!,
      h = +this.dataset.height!;
    if (!p || !w || !h || !this.clientWidth || this.hidden) return;
    this.querySelectorAll(".selector button").forEach((b, i) =>
      b.setAttribute("aria-pressed", String(i === this.index)),
    );
    const corner = Math.hypot(w, h) / 2;
    const loss = (r: number) => sampleLoss(p, this.index, r);
    this.find("[data-side]").textContent = label(loss(w / 2));
    this.find("[data-corner]").textContent = label(loss(corner));
    this.find("[data-hatch]").hidden = corner <= p.height.at(-1)! + 1e-8;
    const map = this.find<HTMLCanvasElement>("[data-map]");
    const area = map.parentElement!;
    const maxHeight = this.clientWidth <= 620 ? 190 : 290;
    area.style.width = `min(100%,${(maxHeight * w) / h}px)`;
    const W = (map.width = Math.max(1, Math.round(area.clientWidth * 2))),
      H = (map.height = Math.max(1, Math.round((W * h) / w)));
    const c = map.getContext("2d")!;
    const image = c.createImageData(W, H);
    const palette = Array.from({ length: 1025 }, (_, i) => {
      const v = loss((corner * i) / 1024);
      if (v === null) return null;
      const l = Math.min(1, Math.max(0, 2 ** -v));
      return [Math.round(21 + 224 * l), Math.round(19 + 213 * l), Math.round(17 + 195 * l)];
    });
    for (let y = 0, k = 0; y < H; y++)
      for (let x = 0; x < W; x++, k += 4) {
        const r = Math.hypot(((x + 0.5 - W / 2) * w) / W, ((y + 0.5 - H / 2) * h) / H);
        const rgb = palette[Math.round((1024 * r) / corner)] ?? ((x + y) % 14 < 3 ? [87, 86, 79] : [37, 36, 34]);
        image.data[k] = rgb[0];
        image.data[k + 1] = rgb[1];
        image.data[k + 2] = rgb[2];
        image.data[k + 3] = 255;
      }
    c.putImageData(image, 0, 0);
    c.lineWidth = 1.6;
    c.strokeStyle = "#211b18aa";
    c.beginPath();
    c.moveTo(W / 2 - 10, H / 2);
    c.lineTo(W / 2 + 10, H / 2);
    c.moveTo(W / 2, H / 2 - 10);
    c.lineTo(W / 2, H / 2 + 10);
    c.stroke();
    map.setAttribute("aria-label", `Falloff at f/${p.stops[this.index].f}, corner ${label(loss(corner))}`);
    this.plot();
  }
  private plot() {
    const p = this.profile,
      w = +this.dataset.width!,
      h = +this.dataset.height!;
    if (!p || !w || !h) return;
    const corner = Math.hypot(w, h) / 2,
      r = corner * this.fraction;
    const marker = this.find(".marker");
    marker.style.left = this.x * 100 + "%";
    marker.style.top = this.y * 100 + "%";
    const result = label(sampleLoss(p, this.index, r));
    this.find("[data-radius]").textContent = `Image height ${r.toFixed(2)} mm`;
    this.find("output").textContent = result;
    const slider = this.find<HTMLInputElement>("input");
    slider.value = String(Math.round(this.fraction * 1000));
    slider.setAttribute("aria-valuetext", `${r.toFixed(2)} mm, ${result}`);
    const canvas = this.find<HTMLCanvasElement>("[data-curve]");
    const W = canvas.clientWidth,
      H = canvas.clientHeight;
    if (!W || !H) return;
    canvas.width = W * 2;
    canvas.height = H * 2;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(2, 2);
    ctx.font = "11px monospace";
    const x = (v: number) => 37 + ((W - 49) * v) / corner,
      y = (v: number) => 15 + (H - 44) * Math.min(1, v / 2.5);
    function line(a: number, b: number, c: number, d: number, colour: string) {
      ctx.strokeStyle = colour;
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.stroke();
    }
    ctx.fillStyle = "#bbb8b1";
    ctx.textAlign = "right";
    for (let i = 0; i <= 2; i++) {
      line(37, y(i), W - 12, y(i), "#3c3a36");
      ctx.fillText(i ? "−" + i : "0 EV", 31, y(i) + 4);
    }
    ctx.textAlign = "left";
    ctx.fillText("Center", 37, H - 5);
    ctx.textAlign = "right";
    ctx.fillText("Corner", W - 12, H - 5);
    const limit = Math.min(corner, p.height.at(-1)!);
    if (limit + 1e-8 < corner) {
      ctx.fillStyle = "#fff1";
      ctx.fillRect(x(limit), 10, x(corner) - x(limit), H - 35);
    }
    for (const i of new Set([0, this.index])) {
      ctx.beginPath();
      ctx.strokeStyle = i === this.index ? "#ff773c" : "#beb9ad";
      ctx.lineWidth = i === this.index ? 2 : 1;
      ctx.setLineDash(i === this.index ? [] : [4, 4]);
      for (let j = 0; j <= 160; j++) {
        const height = (limit * j) / 160;
        ctx.lineTo(x(height), y(sampleLoss(p, i, height) ?? 2.5));
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
    line(x(r), 7, x(r), H - 23, "#eae7dd70");
    const v = sampleLoss(p, this.index, r);
    if (v !== null) {
      ctx.beginPath();
      ctx.fillStyle = "#ff773c";
      ctx.arc(x(r), y(v), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#ddd9d1";
    ctx.fillText(`${number(corner)} mm`, W - 12, H - 19);
    if (this.index) {
      ctx.textAlign = "left";
      ctx.fillText(`- - f/${p.stops[0].f} open`, 39, H - 19);
    }
    canvas.setAttribute(
      "aria-label",
      `Center to corner at f/${p.stops[this.index].f}, ${label(sampleLoss(p, this.index, corner))} at the corner`,
    );
  }
}
if (!customElements.get("gg-illumination")) customElements.define("gg-illumination", Illumination);
