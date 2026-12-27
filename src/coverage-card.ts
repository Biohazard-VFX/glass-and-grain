import { gateFor, measure, project, type Inventory, type Workspace } from "../lib/package";
import { decimal, letters } from "./desk-controls";

// Rebuild the drawing in physical units. The sheet has the same scale and type at every viewport width.
export function saveCard(root: HTMLElement, lib: Inventory, q: Workspace) {
  const s = q.slots[q.active],
    guide = s.lines[s.line],
    frame = guide && project(s, s.squeeze, guide),
    lens = lib.lenses.find((l) => l.id === s.lens);
  const info = measure(s, s),
    { area, diameter } = info,
    { g, m } = gateFor(lib, s);
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1440;
  const c = canvas.getContext("2d")!;
  c.scale(2, 2);
  const ink = "#f5f3e9",
    soft = "#b6b4ad",
    orange = "#ff763a",
    dark = "#161615",
    rule = "#43423f",
    mint = "#a1ded4";
  function text(
    x: number,
    y: number,
    value: string,
    size = 14,
    color = ink,
    align: CanvasTextAlign = "left",
    width = 900,
    bold = false,
  ) {
    c.fillStyle = color;
    c.font = bold ? `650 ${size}px Archivo, sans-serif` : `${size}px monospace`;
    c.textAlign = align;
    c.fillText(value, x, y, width);
  }
  function line(y: number, x = 36, end = 988) {
    c.fillStyle = rule;
    c.fillRect(x, y, end - x, 0.75);
  }
  c.fillStyle = dark;
  c.fillRect(0, 0, 1024, 720);
  text(36, 43, "Glass and Grain", 25, ink, "left", 300, true);
  text(988, 42, "LENS COVERAGE    /    " + letters[q.active], 14, orange, "right");
  line(62);
  text(36, 100, g?.name ?? "Custom gate", 24, ink, "left", 510, true);
  text(36, 124, m?.name ?? `${s.w} × ${s.h} mm`, 14, soft);
  const k = Math.min(466 / Math.max(s.w, diameter, area?.[0] ?? 0), 308 / Math.max(s.h, diameter, area?.[1] ?? 0));
  c.save();
  c.translate(276, 298);
  const w = s.w * k,
    h = s.h * k;
  c.fillStyle = "#393936";
  c.fillRect(-w / 2, -h / 2, w, h);
  const path = new Path2D();
  if (diameter) path.arc(0, 0, (k * diameter) / 2, 0, 2 * Math.PI);
  else if (area) path.rect((-area[0] * k) / 2, (-area[1] * k) / 2, area[0] * k, area[1] * k);
  c.save();
  c.beginPath();
  c.rect(-w / 2, -h / 2, w, h);
  c.clip();
  const spill = new Path2D(path);
  spill.rect(-w / 2, -h / 2, w, h);
  c.clip(spill, "evenodd");
  c.strokeStyle = diameter ? orange : soft;
  c.lineWidth = 1.5;
  for (let i = -450; i < 450; i += 7) {
    c.beginPath();
    c.moveTo(i - 180, 180);
    c.lineTo(i + 180, -180);
    c.stroke();
  }
  c.restore();
  c.strokeStyle = ink;
  c.strokeRect(-w / 2, -h / 2, w, h);
  c.strokeStyle = mint;
  c.setLineDash([5, 3]);
  c.stroke(path);
  c.setLineDash([]);
  if (frame) {
    c.strokeStyle = orange;
    c.lineWidth = 2;
    c.strokeRect((frame.x - frame.w / 2) * k, (frame.y - frame.h / 2) * k, frame.w * k, frame.h * k);
  }
  c.restore();
  text(550, 100, (lens?.name ?? "Custom") + `  ${decimal(s.mm)} mm`, 21, ink, "left", 438, true);
  text(
    550,
    124,
    `${s.squeeze}× squeeze   /   ${s.factor}× adapter   /   ${decimal(Math.abs(info.stops))} ${Math.abs(info.stops) === 1 ? "stop" : "stops"} ${info.stops < 0 ? "gain" : "loss"}`,
    13,
    soft,
    "left",
    438,
  );
  const verdict = (x: typeof info) =>
    x.covered === null ? "Unknown" : x.covered ? "Covers" : `${((diameter - x.required) / -2).toFixed(2)} mm short`;
  const details = [
    [
      "Lens coverage",
      diameter ? `Ø ${decimal(diameter)} mm` : area ? `${area.map((v) => decimal(v)).join(" × ")} mm` : "Unknown",
    ],
    ["Active gate", `${s.w} × ${s.h} mm`],
    ["Full gate", verdict(info)],
    ["Delivery", frame ? `${decimal(guide.ratio, 3)}:1  /  ${decimal(guide.scale * 100)}%` : "None"],
    ["Extraction", frame ? `${decimal(frame.w)} × ${decimal(frame.h)} mm` : "—"],
    ["Offset X / Y", frame ? `${decimal(frame.x)} / ${decimal(frame.y)} mm` : "—"],
    ["Frameline", frame ? verdict(measure(s, s, frame)) : "—"],
    ["Effective focal length", `${decimal(info.mm)} mm`],
    ["Field of view", `${decimal(info.horizontal, 1)}° × ${decimal(info.vertical, 1)}°`],
  ];
  details.forEach(([name, value], i) => {
    const y = 168 + i * 34;
    line(y - 22, 550);
    text(550, y, name, 14, name === "Frameline" ? orange : name === "Lens coverage" ? mint : soft);
    text(988, y, value, 15, ink, "right", 235);
  });
  line(470);
  const cols = [36, 336, 680, 834, 988];
  const headings = ["FORMAT", "MODE", "GATE (mm)", "FULL GATE", "FRAMELINE"];
  headings.forEach((v, i) => text(cols[i], 497, v, 12, soft, i > 1 ? "right" : "left"));
  root.querySelectorAll("[data-table] tr").forEach((row, i) => {
    const y = 529 + i * 34;
    line(y - 21);
    [0, 1, 2, 5, 6].forEach((index, j) =>
      text(
        cols[j],
        y,
        row.children[index].textContent ?? "",
        13,
        i === q.active ? orange : ink,
        j > 1 ? "right" : "left",
        [280, 170, 165, 144, 144][j],
      ),
    );
  });
  line(667);
  text(
    36,
    695,
    diameter ? "Hatching: outside the image circle. Margins are radial." : "Hatching: coverage unknown.",
    12,
    soft,
  );
  text(988, 695, "glassandgrain.dev", 13, ink, "right");
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "glass-and-grain-coverage.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  });
}
