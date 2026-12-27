import {
  decode,
  encode,
  fit,
  gateFor,
  guide,
  initial,
  measure,
  project,
  setGate,
  setLens,
  compatible,
  type Inventory,
  type Shot,
  type Workspace,
  type Guide,
} from "../lib/package";
import { prep } from "./prep";
import { mountPickers, syncPicker } from "./picker";
import { dollyAllowed, railInfo, dollyPose } from "../lib/dolly";
import { saveCard } from "./coverage-card";
import { diagram } from "./diagram";
import { letters, decimal, option, pressed } from "./desk-controls";
export function desk(root: HTMLElement) {
  const lib: Inventory = JSON.parse(root.dataset.inventory!);
  const $ = <E extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<E>(sel)!;
  const all = <E extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<E>(sel)];
  const sel = (id: string) => $<HTMLSelectElement>("#" + id);
  const dialog = $<HTMLDialogElement>("#catalogue");
  for (const b of all("[data-pane]"))
    b.onclick = () => {
      root.dataset.pane = b.dataset.pane;
      all("[data-pane]").forEach((t) => pressed(t, b === t));
      root.scrollIntoView({ block: "start" });
    };
  const clean = new AbortController();
  const { signal } = clean;
  document.addEventListener(
    "astro:before-swap",
    () => {
      clean.abort();
      if (dialog.open) dialog.close();
    },
    { once: true },
  );
  let q: Workspace;
  try {
    q = decode(lib, location.search);
  } catch (e) {
    $("#notice").textContent = (e as Error).message + " Reset to start a new comparison.";
    $("#notice").hidden = false;
    $(".desk-grid").hidden = true;
    for (const el of all(".result,#prep,#export,#save-card,[data-share]")) el.hidden = true;
    $("#undo").onclick = () => location.assign(location.pathname);
    return;
  }
  const shot = () => q.slots[q.active];
  const currentLens = () => lib.lenses.find((l) => l.id === shot().lens);
  const lineIndex = () => shot().line;
  const line = () => shot().lines[lineIndex()];
  const pickLine = (i: number) => {
    shot().line = i;
  };
  function persist() {
    const path = encode(q);
    history.replaceState(history.state, "", location.pathname + path);
    document
      .querySelectorAll<HTMLAnchorElement>(".utilities > a")
      .forEach((a) => a.setAttribute("href", a.pathname + path));
  }
  const button = (label: string, fn: () => void, active = false) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = fn;
    pressed(b, active);
    return b;
  };
  const search = $<HTMLInputElement>("#catalogue input");
  const list = $("#lensRows");
  const items = all<HTMLButtonElement>("#lensRows button");
  let kind = "all";
  function filter() {
    let count = 0;
    const s = shot(),
      l = line();
    const terms = search.value
      .toLowerCase()
      .replace(/(\d+)\s*mm/g, "$1")
      .trim()
      .split(/\s+/);
    items.forEach((row, i) => {
      const lens = lib.lenses[i - 1];
      const fits = lens && !lens.design && compatible(s, lens, l);
      const hay = lens
        ? `${lens.name} ${lens.mm} ${lens.tele} ${lens.mount} ${lens.id}`.toLowerCase()
        : "custom focal length";
      row.hidden = !(
        terms.every((word) =>
          /^\d+(?:\.\d+)?$/.test(word) && lens
            ? +word >= lens.mm && +word <= (lens.tele || lens.mm)
            : hay.includes(word),
        ) &&
        (kind === "all" || (lens && (kind === "fit" ? fits : kind === "design" ? lens.design : !lens.design)))
      );
      if (!row.hidden) count++;
      pressed(row, s.lens === row.dataset.id);
    });
    all("[data-kind]").forEach((b) => pressed(b, b.dataset.kind === kind));
    $("#listTip").textContent =
      kind === "fit"
        ? `${count} matches · ${l ? aspect(l.ratio) : "Full gate"} · coverage only, not mount`
        : count
          ? `${count} options`
          : "No matches";
  }
  function open(kindName: string) {
    kind = kindName;
    search.value = "";
    filter();
    dialog.showModal();
    if (!matchMedia("(pointer:coarse)").matches) search.focus();
    else $("[data-close]").focus({ preventScroll: true });
    list.scrollTop = 0;
    const a = list.querySelector<HTMLElement>("[aria-pressed=true]:not([hidden])");
    if (a)
      list.scrollTop = Math.max(0, a.offsetTop - Math.floor(list.clientHeight / a.offsetHeight / 2) * a.offsetHeight);
  }
  $("#choose").onclick = () => open("all");
  $("#find").onclick = () => open("fit");
  $("[data-close]").onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target === dialog) {
      const b = dialog.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dialog.close();
    }
  };
  search.oninput = () => {
    list.scrollTop = 0;
    filter();
  };
  search.onkeydown = (e) => {
    if (["Enter", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      const first = list.querySelector<HTMLButtonElement>("button:not([hidden])");
      if (e.key === "Enter") first?.click();
      else first?.focus();
    }
  };
  all("[data-kind]").forEach(
    (b) =>
      (b.onclick = () => {
        kind = b.dataset.kind!;
        list.scrollTop = 0;
        filter();
      }),
  );
  items.forEach(
    (row, i) =>
      (row.onclick = () => {
        const l = lib.lenses[i - 1];
        setLens(shot(), l);
        if (l?.design) {
          q.frameOnly = false;
          shot().stop = Math.max(l.stop, shot().stop);
        }
        dialog.close();
        refresh();
        if (!l) {
          root.classList.add("more");
          $<HTMLInputElement>("[data-num=mm]").select();
        }
      }),
  );
  function select(i: number) {
    q.active = i;
    refresh();
  }
  function duplicate() {
    if (q.slots.length >= 4) {
      return;
    }
    const copy = structuredClone(shot());
    q.slots.push(copy);
    const next = q.slots.length - 1;
    if (q.side[1] === -1) q.side = [q.active, next];
    select(next);
  }
  $("[data-add]").onclick = duplicate;
  $("[data-remove]").onclick = () => {
    const i = q.active;
    if (q.slots.length === 1) return;
    q.slots.splice(i, 1);
    q.active = Math.min(i, q.slots.length - 1);
    const [a, b] = q.side.map((n) => (n === i ? -1 : n > i ? n - 1 : n));
    q.side = a < 0 ? [Math.max(0, b), -1] : [a, b];
    if (q.side[1] === -1) {
      q.view = "A";
      q.common = false;
    }
    select(q.active);
  };
  sel("gate").onchange = () => {
    const s = shot();
    setGate(lib, s, sel("gate").value);
    if (s.gate === "custom" && !s.px) {
      s.px = 4096;
      s.py = Math.round((4096 * s.h) / s.w);
    }
    refresh();
  };
  sel("mode").onchange = () => {
    setGate(lib, shot(), shot().gate, sel("mode").value);
    refresh();
  };
  sel("resolution").onchange = () => {
    [shot().px, shot().py] = sel("resolution").value.split("x").map(Number);
    refresh();
  };
  sel("adapter").onchange = () => {
    const n = Number(sel("adapter").value);
    if (n) {
      shot().factor = n;
      refresh();
    } else {
      $<HTMLDetailsElement>("#light").open = true;
      $<HTMLInputElement>("[data-num=factor]").select();
    }
  };
  function fixLines() {
    const s = shot();
    s.lines = s.lines.map((l) => fit(s, s.squeeze, l));
  }
  for (const input of all<HTMLInputElement>("input[type=number][data-num], input[data-line]")) {
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
    };
    input.onchange = () => {
      if (!input.checkValidity()) {
        input.reportValidity();
        refresh();
        return;
      }
      const v = input.valueAsNumber || 0,
        s = shot();
      const key = input.dataset.num;
      if (key) {
        const lens = currentLens();
        if (key === "mm" && lens && (v < lens.mm || v > (lens.tele || lens.mm))) {
          delete s.area;
          s.lens = "";
          s.circle = 0;
        }
        Object.assign(s, { [key]: v });
      } else if (line()) {
        const k = input.dataset.line as keyof Guide;
        line()[k] = v / (k === "scale" ? 100 : k === "x" ? s.px || s.w : k === "y" ? s.py || s.h : 1);
      }
      fixLines();
      refresh();
    };
  }
  sel("aspect").onchange = () => {
    const r = +sel("aspect").value;
    if (!r) {
      $<HTMLInputElement>("[data-line=ratio]").select();
      return;
    }
    line().ratio = r;
    fixLines();
    refresh();
  };
  $("#addLine").onclick = () => {
    const l = shot().lines;
    if (l.length === 4) return;
    l.push(guide([16 / 9, 2.39, 1.85, 9 / 16, 1].find((v) => !l.some((t) => t.ratio === v))));
    pickLine(l.length - 1);
    q.guides = true;
    refresh();
  };
  $("#removeLine").onclick = () => {
    shot().lines.splice(lineIndex(), 1);
    pickLine(0);
    refresh();
  };
  const zoom = $<HTMLInputElement>("#zoom"),
    scale = $<HTMLInputElement>("#frame-scale");
  zoom.oninput = () => {
    shot().mm = +zoom.value;
    refresh();
  };
  scale.oninput = () => {
    line().scale = +scale.value / 100;
    fixLines();
    refresh();
  };
  $("#full-frame").onclick = () => {
    Object.assign(line(), { x: 0, y: 0, scale: 1 });
    refresh();
  };
  $("#save-card").onclick = () => saveCard(root, lib, q);
  $("#center").onclick = () => {
    line().x = line().y = 0;
    refresh();
  };
  $("#undo").onclick = () => {
    Object.assign(q, initial(lib));
    refresh();
  };
  $("[data-share]").onclick = async () => {
    const b = $("[data-share]");
    try {
      await navigator.clipboard.writeText(location.href);
      b.textContent = "Copied";
      setTimeout(() => (b.textContent = "Copy link"), 1300);
    } catch {
      prompt("Copy link", location.href);
    }
  };
  $("#export").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              format: "glass-and-grain.package/1",
              ...q,
              rail: railInfo(q),
              url: location.href,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    a.download = "camera-package.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  function preset(id: string, n: number) {
    const o = sel(id);
    o.value = [...o.options].some((t) => +t.value === n) ? String(n) : "0";
    syncPicker(o);
  }
  function aspect(n: number) {
    return n === 16 / 9 ? "16:9" : n === 9 / 16 ? "9:16" : n === 4 / 3 ? "4:3" : decimal(n, 4) + ":1";
  }
  function info() {
    const s = shot(),
      l = line(),
      f = l && project(s, s.squeeze, l),
      m = measure(s, s),
      lens = currentLens();
    if (l) scale.value = String(l.scale * 100);
    if (l)
      for (const b of all<HTMLInputElement>("[data-line]")) {
        const k = b.dataset.line as keyof Guide;
        b.value = decimal(l[k] * (k === "scale" ? 100 : k === "x" ? s.px || s.w : k === "y" ? s.py || s.h : 1), 6);
        if (k === "x" || k === "y")
          b.parentElement!.firstChild!.textContent =
            (k === "x" ? "Horizontal" : "Vertical") + " · " + (s.px ? "px" : "mm");
      }
    const stats = [
      ["Field of view", `${m.horizontal.toFixed(1)}° × ${m.vertical.toFixed(1)}°`],
      ["Active gate", `${s.w} × ${s.h} mm`],
    ];
    if (f) {
      stats.push(["Extraction", `${decimal(f.w)} × ${decimal(f.h)} mm`]);
      if (s.px)
        stats.push(["Delivery raster", `${Math.round((f.w / s.w) * s.px)} × ${Math.round((f.h / s.h) * s.py)} px`]);
      stats.push(["Circle needed", `${f.required.toFixed(2)} mm`]);
    }
    $("#figures").replaceChildren(
      ...stats.map(([a, b]) => {
        const d = document.createElement("div"),
          dt = document.createElement("dt"),
          dd = document.createElement("dd");
        dt.textContent = a;
        dd.textContent = b;
        d.append(dt, dd);
        return d;
      }),
    );
    $("#loss").textContent =
      `${decimal(m.mm)} mm · ${decimal(Math.abs(m.stops))} stop${Math.abs(m.stops) === 1 ? "" : "s"} ${m.stops < 0 ? "gain" : "loss"}`;
    $("#estimate").textContent =
      `Ideal adapter${lens?.t ? ` · effective T${decimal(lens.t * s.factor * 2 ** (s.filter / 2), 2)}` : ""}${m.diameter ? " · Ø " + decimal(m.diameter) + " mm" : ""}. Excludes glass transmission losses.`;
  }
  const railStates = new WeakMap<Shot, string>();
  function refresh() {
    for (const t of q.slots) {
      if (!dollyAllowed(q.scene, t)) t.dolly = false;
      const state = [q.scene, t.mm, t.lens, t.dolly].join("/");
      const previous = railStates.get(t);
      if (previous && state !== previous && t.dolly) t.focus = Math.round(dollyPose(q.scene, t.mm).distance);
      railStates.set(t, state);
    }
    const s = shot(),
      { g, m } = gateFor(lib, s),
      l = line(),
      lens = currentLens();
    $("#slots").replaceChildren(
      ...q.slots.map((t, i) => {
        const b = button(letters[i], () => select(i), q.active === i);
        b.title = gateFor(lib, t).g?.name ?? "Custom";
        b.setAttribute("aria-label", "Edit format " + letters[i]);
        return b;
      }),
    );
    $("[data-add]").hidden = q.slots.length >= 4;
    $("[data-remove]").hidden = q.slots.length === 1;
    $("[data-remove]").setAttribute("aria-label", "Remove format " + letters[q.active]);
    const id = letters[q.active];
    sel("gate").setAttribute("aria-label", "Camera or film " + id);
    sel("mode").setAttribute("aria-label", "Recording mode " + id);
    option(
      sel("gate"),
      [
        ...lib.gates.map((t) => [t.id, t.kind === "film" ? "Film · " + t.name : t.name] as [string, string]),
        ["custom", "Custom gate"],
      ],
      s.gate,
    );
    option(sel("mode"), g?.modes.map((t) => [t.id, t.name]) ?? [], s.mode);
    sel("mode").parentElement!.hidden = g?.kind !== "camera";
    option(sel("resolution"), m?.records.map((t) => [t.join("x"), t.join(" × ")]) ?? [], `${s.px}x${s.py}`);
    $(".forRaster").hidden = !m?.records.length;
    $("#custom").hidden = s.gate !== "custom";
    $(".zoom").hidden = !lens?.tele;
    if (lens?.tele) {
      zoom.min = String(lens.mm);
      zoom.max = String(lens.tele);
      zoom.value = String(s.mm);
      $("#zoom-label").textContent = `${decimal(s.mm)} mm`;
    }
    $("#choose span").textContent = lens
      ? `${lens.name} ${lens.mm}${lens.tele ? "–" + lens.tele : ""} mm`
      : "Custom lens";
    $("#choose").title = $("#choose span").textContent!;
    for (const b of all<HTMLInputElement>("[data-num]")) {
      const k = b.dataset.num as keyof Shot;
      b.value = k === "circle" && !s.circle ? "" : String(s[k]);
    }
    $<HTMLInputElement>("[data-num=circle]").placeholder = s.area ? "Override" : "Unknown";
    preset("adapter", s.factor);
    $("#lines").replaceChildren(
      ...s.lines.map((l, i) =>
        button(
          aspect(l.ratio),
          () => {
            pickLine(i);
            refresh();
          },
          i === lineIndex(),
        ),
      ),
    );
    $("#addLine").hidden = s.lines.length === 4;
    $("#adjust").hidden = !l;
    if (l) preset("aspect", l.ratio);
    const chart = $("gg-illumination");
    chart.dataset.width = String(s.w);
    chart.dataset.height = String(s.h);
    chart.dataset.design = s.factor === 1 && s.squeeze === 1 ? (lens?.prescription ?? "") : "";
    info();
    persist();
    paint();
  }
  prep(root, lib, q, signal);
  const api = {
    root,
    lib,
    q,
    shot,
    line,
    lineIndex,
    pickLine,
    select,
    refresh,
    info,
    persist,
    duplicate,
    signal,
    $,
    sel,
  };
  const paint = diagram(api);
  refresh();
  mountPickers(root);
}
export type Desk = {
  root: HTMLElement;
  lib: Inventory;
  q: Workspace;
  shot: () => Shot;
  line: () => Guide | undefined;
  lineIndex: () => number;
  pickLine: (n: number) => void;
  select: (n: number) => void;
  refresh: () => void;
  info: () => void;
  persist: () => void;
  duplicate: () => void;
  signal: AbortSignal;
  $: <E extends HTMLElement = HTMLElement>(selector: string) => E;
  sel: (id: string) => HTMLSelectElement;
};
