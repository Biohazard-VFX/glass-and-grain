import { encode, gateFor, measure, project, type Inventory, type Workspace } from "../lib/package";
import { lossRows, restore, shotDocument } from "../lib/prep";
import type { Profile } from "../lib/illumination";
import { syncPicker } from "./picker";
import { decimal, letters } from "./desk-controls";

export function download(file: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const prefix = "gg:package:1:";
export function prep(root: HTMLElement, lib: Inventory, q: Workspace, signal: AbortSignal) {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>("#" + id)!;
  const dialog = el<HTMLDialogElement>("prep-dialog"),
    name = el<HTMLInputElement>("kit-name"),
    file = el<HTMLInputElement>("kit-file"),
    add = el<HTMLSelectElement>("test-lens"),
    table = el<HTMLTableElement>("falloff-grid");
  const status = (s: string) => (el("kit-status").textContent = s);
  const selected = () => q.slots[q.active];
  const models = lib.lenses
    .filter((l) => l.design && l.prescription && !("study" in l && l.study))
    .sort((a, b) => a.mm - b.mm);
  const lensName = (id: string) => {
    const l = models.find((m) => m.id === id)!;
    return `${l.name} ${l.mm} mm`;
  };
  const ids = new Set<string>();
  let generation = 0;
  const node = (tag: string, text: string) => {
    const n = document.createElement(tag);
    n.textContent = text;
    return n;
  };
  const action = (label: string, fn: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = fn;
    return b;
  };
  function recall(raw: string) {
    try {
      const state = restore(lib, JSON.parse(raw));
      location.assign(location.pathname + encode(state));
    } catch (e) {
      status(e instanceof Error ? e.message : "Invalid package.");
    }
  }
  function saved() {
    const list = el("saved");
    list.replaceChildren();
    try {
      for (const key of Object.keys(localStorage)
        .filter((k) => k.startsWith(prefix))
        .sort()) {
        const label = key.slice(prefix.length),
          item = document.createElement("div");
        item.append(
          action(label, () => recall(localStorage.getItem(key) ?? "")),
          action("Delete", () => {
            if (confirm(`Delete “${label}” from this browser?`)) {
              localStorage.removeItem(key);
              saved();
            }
          }),
        );
        list.append(item);
      }
    } catch {
      status("Browser storage unavailable. Download JSON instead.");
    }
  }
  el("kit-form").onsubmit = (e) => {
    e.preventDefault();
    const label = name.value.trim();
    if (!label) return;
    try {
      const key = prefix + label;
      if (localStorage.getItem(key) && !confirm(`Replace “${label}”?`)) return;
      localStorage.setItem(key, JSON.stringify({ format: "glass-and-grain.package/1", ...q }));
      saved();
      status("Saved in this browser. Images stay out of packages.");
    } catch {
      status("Unable to save here. Download JSON instead.");
    }
  };
  name.oninput = () => (el("kit-title").textContent = name.value);
  el("open-kit").onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    if (f.size > 1e6) return status("Choose a camera package smaller than 1 MB.");
    try {
      recall(await f.text());
    } catch {
      status("Could not read package.");
    }
  };
  function describe() {
    const list = el("kit-list");
    list.replaceChildren();
    ids.clear();
    q.slots.forEach((s, i) => {
      const { g, m } = gateFor(lib, s),
        lens = lib.lenses.find((l) => l.id === s.lens),
        line = s.lines[s.line];
      const section = document.createElement("section"),
        camera = node("strong", `${letters[i]}   ${g?.name ?? "Custom"} · ${m?.name ?? "Custom gate"}`);
      camera.append(node("small", `${s.w} × ${s.h} mm${s.px ? " / " + s.px + " × " + s.py + " px" : ""}`));
      const glass = node(
        "span",
        `${lens?.name ?? "Custom"} ${s.mm} mm${s.factor !== 1 ? " / " + s.factor + "× adapter" : ""}`,
      );
      const frame = measure(s, s, line ? project(s, s.squeeze, line) : undefined);
      const fit = frame.covered == null ? "Coverage unknown" : frame.covered ? "Covered" : "Outside circle";
      glass.append(
        node("small", `${decimal(s.squeeze, 5)}× / ${line ? decimal(line.ratio, 3) + ":1" : "Full gate"} / ${fit}`),
      );
      section.append(camera, glass);
      if (lens?.prescription && s.factor === 1 && s.squeeze === lens.squeeze)
        glass.append(node("small", `${s.focus / 1000} m · f/${s.stop}${s.stock ? " · " + s.stock : ""}`));
      list.append(section);
      if (lens?.prescription && !("study" in lens && lens.study) && s.factor === 1 && s.squeeze === 1)
        ids.add(lens.prescription);
    });
    const s = selected(),
      { g, m } = gateFor(lib, s);
    el("test-gate").textContent =
      `${letters[q.active]} / ${g?.name ?? "Custom"} · ${m?.name ?? "Custom"} · ${s.w} × ${s.h} mm · no adapter`;
    el<HTMLButtonElement>("native-shot").disabled = false;
    try {
      shotDocument(lib, s);
      status(
        `Petzval exports the lens and settings for ${letters[q.active]}. Save keeps the whole kit in this browser.`,
      );
    } catch {
      el<HTMLButtonElement>("native-shot").disabled = true;
      status("Petzval export needs a compatible prescription without an adapter.");
    }
    void chart();
  }
  const profiles = new Map<string, Profile>();
  async function chart() {
    const seq = ++generation;
    const { w, h } = selected();
    const chosen = [...ids];
    add.replaceChildren(
      new Option("Add a lens…", ""),
      ...models.filter((m) => !ids.has(m.id)).map((m) => new Option(lensName(m.id), m.id)),
    );
    syncPicker(add);
    table.replaceChildren();
    el<HTMLButtonElement>("print-kit").disabled = !!chosen.length;
    if (!chosen.length) {
      el("sheet-note").textContent = "Add a lens above to compare falloff on this gate.";
      return;
    }
    el("sheet-note").textContent = "Loading curves…";
    try {
      const rows = await Promise.all(
        chosen.map(async (id) => {
          if (!profiles.has(id)) {
            const res = await fetch("/illumination/" + encodeURIComponent(id) + ".json", { signal });
            if (!res.ok) throw Error();
            profiles.set(id, await res.json());
          }
          return lossRows(profiles.get(id)!, w, h);
        }),
      );
      if (seq !== generation || signal.aborted) return;
      const stops = [...new Set(rows.flatMap((r) => r.map((x) => x.f)))].sort((a, b) => a - b);
      const head = table.createTHead().insertRow();
      head.append(
        node("th", "Lens"),
        node("th", "Wide open"),
        ...stops
          .filter((n) => rows.filter((r) => r.some((x) => x.f === n)).length > 1 || rows.length === 1)
          .map((n) => node("th", "f/" + n)),
      );
      const body = table.createTBody();
      rows.forEach((row, i) => {
        const id = chosen[i],
          tr = body.insertRow(),
          th = node("th", lensName(id));
        const remove = action("×", () => {
          ids.delete(id);
          void chart();
        });
        remove.setAttribute("aria-label", "Remove " + lensName(id));
        th.prepend(remove);
        tr.append(th);
        const value = (v: number | null | undefined) =>
          v == null
            ? "—"
            : !Number.isFinite(v)
              ? "Blocked"
              : (v > 0 ? "−" : v < 0 ? "+" : "") + Math.abs(v).toFixed(2);
        tr.insertCell().textContent = `f/${row[0].f} · ${value(row[0].corner)}`;
        for (const h of [...head.cells].slice(2)) {
          const item = row.find((x) => "f/" + x.f === h.textContent);
          const td = tr.insertCell();
          td.textContent = value(item?.corner);
          td.toggleAttribute("data-heavy", (item?.corner ?? 0) >= 1);
        }
      });
      el("sheet-note").textContent = "Patent estimates at infinity. A dash means the stop or field is unavailable.";
    } catch {
      if (seq === generation)
        el("sheet-note").textContent = "Could not load comparison. Try opening Camera prep again.";
    } finally {
      if (seq === generation) el<HTMLButtonElement>("print-kit").disabled = false;
    }
  }
  add.onchange = () => {
    if (add.value) {
      ids.add(add.value);
      void chart();
    }
  };
  el("native-shot").onclick = async () => {
    const s = selected();
    const doc = shotDocument(lib, s);
    const { zipSync, strToU8 } = await import("fflate");
    try {
      const files: Record<string, Uint8Array> = {
        "camera.shot.json": strToU8(JSON.stringify(doc, null, 2)),
        "package.json": strToU8(JSON.stringify({ format: "glass-and-grain.package/1", ...q }, null, 2)),
      };
      for (const path of [
        "lenses/" + doc.lens,
        ...(s.stock ? ["grain/" + s.stock.replace("/", "-") + ".json"] : []),
      ]) {
        const response = await fetch("/api/v1/petzval/" + path, { signal });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!["petzval.grain/1", "petzval.lens/1"].includes(data.format)) throw Error();
        files[path.split("/")[1]] = strToU8(JSON.stringify(data));
      }
      files["LICENSE"] = strToU8(dialog.dataset.license!);
      download(new Blob([new Uint8Array(zipSync(files))], { type: "application/zip" }), "camera-petzval.zip");
      status("Open camera.shot.json in Petzval. Grain is a separate profile.");
    } catch {
      status("Could not export this prescription.");
    }
  };
  el("print-kit").onclick = () => window.print();
  el("kit-close").onclick = () => dialog.close();
  el("prep").onclick = () => {
    dialog.showModal();
    describe();
    saved();
  };
  signal.addEventListener(
    "abort",
    () => {
      generation++;
      dialog.close();
    },
    { once: true },
  );
}
