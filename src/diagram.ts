import { clip, fit, gateFor, measure, project } from "../lib/package";
import type { Desk } from "./desk";
import { letters, decimal, pressed } from "./desk-controls";
export function diagram({
  root,
  lib,
  q,
  shot,
  line,
  lineIndex,
  pickLine,
  select,
  info,
  persist,
  refresh,
  signal,
  $,
}: Desk) {
  const svg = root.querySelector<SVGSVGElement>("#diagram")!,
    plot = svg.querySelector("g")!,
    mask = svg.querySelector("mask circle")!;
  const status = (covered: boolean | null) => (covered === null ? "Unknown" : covered ? "Covers" : "Falls short");
  const active = $("#overlay");
  let picture = true;
  $("#photo").onclick = () => {
    picture = !picture;
    pressed($("#photo"), picture);
    draw();
  };
  let all = false,
    scale = 1;
  active.onclick = () => {
    all = !all;
    pressed(active, all);
    draw();
  };
  function draw() {
    const s = shot(),
      r = measure(s, s),
      l = line(),
      p = l && project(s, s.squeeze, l),
      w = svg.clientWidth,
      h = svg.clientHeight;
    if (!w || !h) return;
    active.hidden = q.slots.length === 1;
    const show = q.slots.map((v, i) => ({ v, i })).filter(({ i }) => all || i === q.active);
    const dia = r.diameter,
      area = r.area;
    const label = dia
      ? `Ø ${decimal(dia)} mm`
      : area
        ? `${area.map((v) => decimal(v)).join(" × ")} mm`
        : "Coverage unknown";
    const sensor = gateFor(lib, s).g?.sensor;
    const dims = [...show.map(({ v }) => [v.w, v.h]), sensor ?? [0, 0], area ?? [dia, dia]];
    scale = Math.min((w - 62) / Math.max(...dims.map((a) => a[0])), (h - 56) / Math.max(...dims.map((a) => a[1])));
    const radius = (dia * scale) / 2;
    const cx = w / 2,
      cy = h / 2;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    mask.setAttribute("cx", String(cx));
    mask.setAttribute("cy", String(cy));
    mask.setAttribute("r", String(radius));
    function rect(a: number, b: number, x = 0, y = 0) {
      return `x="${cx + (x - a / 2) * scale}" y="${cy + (y - b / 2) * scale}" width="${a * scale}" height="${b * scale}"`;
    }
    const areaMask = svg.querySelector("#areaMask")!;
    const [aw, ah] = area ?? [0, 0];
    for (const [k, v] of Object.entries({
      width: aw * scale,
      height: ah * scale,
      x: cx - (aw * scale) / 2,
      y: cy - (ah * scale) / 2,
    }))
      areaMask.setAttribute(k, String(v));
    const ticks = Array.from(
      { length: 120 },
      (_, i) =>
        `<path transform="rotate(${i * 3})" d="M0 ${-radius - 2}v-${i % 5 ? 3 : 9}" opacity="${i % 5 ? 0.4 : 0.9}"/>`,
    ).join("");
    const gates = show
      .sort((a, b) => Number(a.i === q.active) - Number(b.i === q.active))
      .map(({ v, i }) => {
        const x = cx + ((i % 2 ? 1 : -1) * v.w * scale) / 2,
          y = cy + ((i < 2 ? -1 : 1) * v.h * scale) / 2,
          selected = i === q.active;
        return `<rect ${rect(v.w, v.h)} fill="none" stroke="${selected ? "var(--ink)" : "#aaa9a3"}" stroke-width="${selected ? 1.6 : 1}" stroke-dasharray="${["none", "8 4", "2 3", "9 4 2 4"][i]}"/><g data-slot="${i}" transform="translate(${x + (i % 2 ? 12 : -12)} ${y + (i < 2 ? -11 : 11)})"><rect x="-10" y="-10" width="20" height="20" fill="${selected ? "var(--ink)" : "#aeaba5"}"/><text y="4" fill="#171613" font-size="12" font-weight="700" text-anchor="middle">${letters[i]}</text></g>`;
      })
      .join("");
    const guides = s.lines.map((line, i) => {
      const b = project(s, s.squeeze, line);
      const chosen = i === lineIndex();
      const corners = [-1, 1]
        .flatMap((x) =>
          [-1, 1].map(
            (y) =>
              `<rect data-size="${i}" x="${cx + scale * (b.x + (x * b.w) / 2) - 4}" y="${cy + scale * (b.y + (y * b.h) / 2) - 4}" width="8" height="8" stroke="transparent" stroke-width="15" pointer-events="all"/>`,
          ),
        )
        .join("");
      return `<g fill="var(--signal)"><rect ${rect(b.w, b.h, b.x, b.y)} data-guide="${i}" stroke="#ff762e" fill-opacity="${chosen ? 0.01 : 0}" stroke-width="${chosen ? 1.3 : 1}" stroke-dasharray="${chosen ? "none" : "4 5"}"/>${chosen ? corners : ""}</g>`;
    });
    const cross = `<path d="M0 ${cy}H${w} M${cx} 0V${h}" stroke="#847e73" stroke-dasharray="10 5 1 5" opacity=".55"/><path d="M${cx - 7} ${cy}h14m-7 -7v14" stroke="#eee"/>`;
    const circle = dia
      ? `<g transform="translate(${cx} ${cy})" stroke="#d1cec2"><circle r="${radius}" fill="none"/>${ticks}</g>`
      : "";
    const outline =
      sensor && (sensor[0] > s.w + 0.01 || sensor[1] > s.h + 0.01)
        ? `<rect ${rect(sensor[0], sensor[1])} stroke="#847e73" stroke-dasharray="3 4" fill="none"/>`
        : "";
    const spill = dia
      ? `<g mask="url(#spill)"><rect ${rect(s.w, s.h)} fill="#3a1309"/><rect ${rect(s.w, s.h)} fill="url(#outside)"/></g>`
      : r.covered === null
        ? `<g ${area ? 'mask="url(#spill)"' : ""}><rect ${rect(s.w, s.h)} fill="#171918" opacity=".42"/><rect ${rect(s.w, s.h)} fill="url(#uncertain)" opacity=".75"/></g>`
        : "";
    const selected = guides.splice(lineIndex(), 1);
    const gateSize = rect(s.w, s.h);
    const plateHeight = (2.15 * r.mm * 9) / 16;
    const fullImage = rect((2.15 * r.mm) / s.squeeze, plateHeight, 0, 0.19 * (s.h - plateHeight));
    const plate = picture ? `<image href="/frame.webp" ${fullImage} preserveAspectRatio="none"/>` : "";
    const crop = p ? `<rect ${rect(p.w, p.h, p.x, p.y)}/>` : `<rect ${gateSize}/>`;
    const pictureLayer = `<defs><clipPath id="captureClip"><rect ${gateSize}/></clipPath><clipPath id="frameClip">${crop}</clipPath></defs>
      <g clip-path="url(#captureClip)"><rect ${gateSize} fill="#282826"/><g opacity=".20">${plate}</g><g clip-path="url(#frameClip)"><rect ${gateSize} fill="#373735"/>${plate}</g></g>`;
    const misses: string[] = [];
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        const x = cx + (i * scale * s.w) / 2,
          y = cy + (j * scale * s.h) / 2;
        if (r.covered === false)
          misses.push(
            `<path data-miss d="M${x - i * 17} ${y}H${x}v${-j * 17}" stroke="#ff5823" fill="none" stroke-width="4"/>`,
          );
      }
    const portrait = w < 480,
      ux = cx + (s.w * scale) / 2,
      uy = cy - (s.h * scale) / 2;
    // A corner can miss by less than a screen pixel. Magnify the real gate and circle intersection.
    const side = Math.min(112, w * 0.158, h * 0.25),
      mag = 5;
    const inset =
      dia &&
      !portrait &&
      (w - s.w * scale) / 2 > side + 18 &&
      Math.abs(radius - Math.hypot(ux - cx, cy - uy)) < side * 0.68
        ? `<g transform="translate(${w - side - 5} 25)" pointer-events="none"><defs><clipPath id="detailMask"><rect width="${side}" height="${side}" rx="3"/></clipPath></defs>
       <path d="M0 ${side}L${ux - (w - side - 5)} ${uy - 25}" stroke="#a7a79e" stroke-dasharray="2 4"/>
       <g clip-path="url(#detailMask)"><rect width="${side}" height="${side}" fill="#181817"/><g transform="translate(${side * 0.76} ${side * 0.24}) scale(${mag}) translate(${-ux} ${-uy})">
       <rect ${gateSize} fill="#494943"/>${spill}<rect ${gateSize} fill="none" stroke="#f3f2ed" stroke-width=".25"/><circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#ddd8cc" stroke-width=".26"/>
       ${p ? `<rect ${rect(p.w, p.h, p.x, p.y)} fill="none" stroke="var(--active)" stroke-width=".3"/>` : ""}</g></g>
       <rect width="${side}" height="${side}" rx="3" stroke="#65645e" fill="none"/><text x="${side / 2}" text-anchor="middle" y="${side + 17}" font-size="11" fill="#b7b7ad">Corner · ${mag}×</text></g>`
        : "";
    plot.innerHTML =
      circle +
      outline +
      pictureLayer +
      (picture ? "" : cross) +
      spill +
      gates +
      (area
        ? `<rect ${rect(aw, ah)} stroke="#a1ded4" stroke-width="2" stroke-dasharray="6 4" fill="none" pointer-events="none"/>`
        : "") +
      misses.join("") +
      guides.join("") +
      selected.join("") +
      inset +
      `<text class="sizeLabel" x="${cx}" y="${cy - (s.h * scale) / 2 - 9}" text-anchor="middle">${decimal(s.w)} mm</text><text class="sizeLabel" transform="translate(${cx + (s.w * scale) / 2 + 15} ${cy}) rotate(90)" text-anchor="middle">${decimal(s.h)} mm</text>`;
    $("#dia").textContent = label;
    $(".keyArea").hidden = !area;
    $(".keyUnknown").hidden = r.covered !== null;
    const ex = p && measure(s, s, p);
    function verdict(el: HTMLElement, v: ReturnType<typeof measure>) {
      const margin = (dia - v.required) / 2;
      el.textContent = area
        ? status(v.covered)
        : v.covered === null
          ? "Unknown"
          : v.covered
            ? `Covers · ${Math.abs(margin).toFixed(2)} mm spare`
            : `${Math.abs(margin).toFixed(2)} mm short`;
      el.classList.toggle("short", v.covered === false);
      el.title = area
        ? "Coverage beyond the rated area is unknown."
        : `${v.required.toFixed(2)} mm circle needed. Margin measured radially at the farthest corner.`;
    }
    verdict($("#gateStatus"), r);
    $("#extraction").hidden = !ex;
    if (ex && l) {
      verdict($("#frameStatus"), ex);
      $("#frameLabel").textContent =
        (l.ratio === 16 / 9
          ? "16:9"
          : l.ratio === 9 / 16
            ? "9:16"
            : l.ratio === 4 / 3
              ? "4:3"
              : decimal(l.ratio, 3) + ":1") + " frame";
    }
    $(".keyCrop").hidden = !p;
    $(".keyClip").hidden = r.covered !== false;
    $("#basis").textContent = `${letters[q.active]} · ${label}${l ? " / " + decimal(l.ratio, 3) + ":1" : ""}`;
    const headers = [...root.querySelectorAll(".result thead th")];
    $("[data-table]").replaceChildren(
      ...q.slots.map((t, i) => {
        const { g, m } = gateFor(lib, t);
        const row = document.createElement("tr");
        const a = measure(t, s);
        const b = l && project(t, s.squeeze, l);
        const f = b && measure(t, s, b);
        const report = (x: ReturnType<typeof measure>) =>
          x.covered === false ? "Short " + ((x.required - dia) / 2).toFixed(2) + " mm" : status(x.covered);
        [
          g?.name ?? "Custom",
          m?.name ?? `${t.px} × ${t.py}`,
          `${t.w.toFixed(2)} × ${t.h.toFixed(2)}`,
          (t.w * t.h).toFixed(1) + " mm²",
          a.required.toFixed(2) + " mm",
          report(a),
          !f ? "—" : !b?.inside ? "Outside gate" : report(f),
        ].forEach((v, j) => {
          const td = document.createElement(j ? "td" : "th");
          if (j) {
            td.textContent = v;
            td.dataset.label = headers[j].textContent!;
            if (v.startsWith("Short") || v === "Outside gate") td.className = "short";
          } else {
            const b = document.createElement("button");
            b.textContent = letters[i] + "  /  " + v;
            pressed(b, i === q.active);
            b.onclick = () => select(i);
            td.append(b);
          }
          row.append(td);
        });
        return row;
      }),
    );
  }
  let drag: { x: number; y: number; line: ReturnType<typeof shot>["lines"][number]; resize: boolean } | undefined;
  svg.onpointerdown = (e) => {
    const target = e.target as SVGElement;
    const { slot, guide, size } = target.closest<SVGElement>("[data-slot],[data-guide],[data-size]")?.dataset ?? {};
    if (slot != null) {
      select(+slot);
      return;
    }
    if (size == null && guide == null) return;
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    pickLine(Number(guide ?? size));
    drag = { x: e.clientX, y: e.clientY, line: { ...line()! }, resize: size != null };
    refresh();
  };
  svg.onpointermove = (e) => {
    if (!drag || !svg.hasPointerCapture(e.pointerId)) return;
    const s = shot(),
      d = { ...drag.line };
    if (drag.resize) {
      const bounds = svg.getBoundingClientRect();
      const x = Math.abs((e.clientX - bounds.left - bounds.width / 2) / scale - s.w * d.x),
        y = Math.abs((e.clientY - bounds.top - bounds.height / 2) / scale - s.h * d.y);
      const full = project(s, s.squeeze, { ...d, scale: 1 });
      d.scale = clip(2 * Math.max(x / full.w, y / full.h), 0.05, 1);
    } else {
      d.x += (e.clientX - drag.x) / scale / s.w;
      d.y += (e.clientY - drag.y) / scale / s.h;
      if (Math.abs(d.x) * s.w * scale < 4) d.x = 0;
      if (Math.abs(d.y) * s.h * scale < 4) d.y = 0;
    }
    s.lines[lineIndex()] = fit(s, s.squeeze, d);
    info();
    draw();
  };
  svg.onlostpointercapture = () => {
    if (drag) {
      drag = undefined;
      persist();
    }
  };
  const ro = new ResizeObserver(draw);
  ro.observe(svg);
  signal.addEventListener("abort", () => ro.disconnect());
  return draw;
}
