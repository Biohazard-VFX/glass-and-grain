// Enhance the native select in place. It remains the source of form state, option groups and change events.
let serial = 0;
function enhance(select: HTMLSelectElement) {
  if (select.hidden) return;
  const labelFor = () =>
    select.getAttribute("aria-label") || select.labels?.[0]?.firstChild?.textContent?.trim() || "Choose";
  const name = labelFor();
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "picker-trigger";
  trigger.dataset.for = select.id;
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  const text = document.createElement("span");
  trigger.append(text);
  const menu = document.createElement("div");
  menu.className = "picker-menu";
  menu.popover = "auto";
  const options = document.createElement("div");
  options.id = `choices-${++serial}`;
  options.role = "listbox";
  options.tabIndex = -1;
  options.setAttribute("aria-label", name);
  trigger.setAttribute("aria-controls", options.id);
  const long = select.options.length > 9 || select.id === "mode";
  const find = document.createElement("input");
  find.type = "search";
  find.placeholder = "Filter options";
  find.setAttribute("aria-label", `Filter ${name}`);
  if (long) menu.append(find);
  menu.append(options);
  const target = long ? find : options;
  if (long) {
    find.role = "combobox";
    find.setAttribute("aria-controls", options.id);
    find.setAttribute("aria-expanded", "true");
    find.setAttribute("aria-autocomplete", "list");
  }
  select.hidden = true;
  select.after(trigger);
  trigger.after(menu);
  const sync = () => {
    const label = select.selectedOptions[0]?.textContent?.trim() || name;
    text.textContent = label;
    trigger.title = label;
    trigger.setAttribute("aria-label", `${labelFor()}: ${label}`);
    trigger.classList.toggle("chosen", !!select.value);
  };
  select.addEventListener("input", sync);
  select.addEventListener("change", sync);
  select.addEventListener("picker:sync", sync);
  sync();
  let entries: HTMLElement[] = [],
    active = 0;
  function highlight(index: number) {
    entries[active]?.classList.remove("highlight");
    active = index;
    const entry = entries[index];
    if (!entry) {
      target.removeAttribute("aria-activedescendant");
      return;
    }
    entry.classList.add("highlight");
    target.setAttribute("aria-activedescendant", entry.id);
    if (entry.offsetTop < options.scrollTop) options.scrollTop = entry.offsetTop;
    else if (entry.offsetTop + entry.offsetHeight > options.scrollTop + options.clientHeight)
      options.scrollTop = entry.offsetTop + entry.offsetHeight - options.clientHeight;
  }
  function choose(index: number) {
    const row = entries[index];
    if (!row) return;
    menu.hidePopover();
    trigger.focus({ preventScroll: true });
    select.selectedIndex = Number(row.dataset.index);
    for (const event of ["input", "change"]) select.dispatchEvent(new Event(event, { bubbles: true }));
  }
  function render() {
    entries = [];
    options.replaceChildren();
    let group: Element | null = null;
    const words = find.value.toLowerCase().trim().split(/\s+/);
    for (const option of select.options) {
      const parent = option.parentElement;
      const heading = parent instanceof HTMLOptGroupElement ? parent.label : "";
      const label = option.textContent!.trim();
      if (option.disabled || !words.every((w) => `${heading} ${label}`.toLowerCase().includes(w))) continue;
      if (heading && group !== parent) {
        const title = document.createElement("div");
        title.className = "picker-group";
        title.textContent = heading;
        options.append(title);
        group = parent;
      }
      const entry = document.createElement("div");
      entry.role = "option";
      entry.id = `${options.id}-${option.index}`;
      entry.dataset.index = String(option.index);
      entry.textContent = label;
      entry.setAttribute("aria-selected", String(option.selected));
      const n = entries.length;
      entry.onclick = () => choose(n);
      entries.push(entry);
      options.append(entry);
    }
    if (!entries.length) {
      const empty = document.createElement("div");
      empty.className = "picker-group";
      empty.textContent = "No matches";
      options.append(empty);
    }
    highlight(
      Math.max(
        0,
        entries.findIndex((e) => e.getAttribute("aria-selected") === "true"),
      ),
    );
  }
  function position() {
    const r = trigger.getBoundingClientRect(),
      gap = 8;
    const room = innerHeight - r.bottom - gap;
    const above = r.top > room && room < 240;
    const width = Math.min(innerWidth - 24, Math.max(r.width, long ? 330 : 210));
    menu.style.width = `${width}px`;
    menu.style.left = `${Math.max(12, Math.min(r.left, innerWidth - width - 12))}px`;
    menu.style.maxHeight = `${Math.max(90, (above ? r.top : room) - 16)}px`;
    menu.style.top = above ? "auto" : `${r.bottom + gap}px`;
    menu.style.bottom = above ? `${innerHeight - r.top + gap}px` : "auto";
  }
  let listeners: AbortController | undefined;
  menu.addEventListener("beforetoggle", (e) => {
    const open = (e as ToggleEvent).newState === "open";
    trigger.setAttribute("aria-expanded", String(open));
    listeners?.abort();
    if (open) {
      listeners = new AbortController();
      const { signal } = listeners;
      window.addEventListener("resize", position, { signal });
      window.addEventListener("scroll", position, { signal });
      document.addEventListener("astro:before-swap", () => menu.hidePopover(), { signal, once: true });
    }
  });
  function open() {
    find.value = "";
    position();
    menu.showPopover();
    render();
    (long && matchMedia("(pointer:coarse)").matches ? options : target).focus({ preventScroll: true });
  }
  trigger.popoverTargetElement = menu;
  trigger.onclick = (e) => {
    e.preventDefault();
    menu.matches(":popover-open") ? menu.hidePopover() : open();
  };
  trigger.onkeydown = (e) => {
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      open();
    }
  };
  find.oninput = (e) => {
    e.stopPropagation();
    render();
  };
  menu.onclick = (e) => e.preventDefault();
  menu.onkeydown = (e) => {
    if (e.key === "Tab" || e.key === "Escape") {
      menu.hidePopover();
      trigger.focus({ preventScroll: true });
      if (e.key === "Escape") e.preventDefault();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      choose(active);
      return;
    }
    if (!entries.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      highlight((active + (e.key === "ArrowDown" ? 1 : -1) + entries.length) % entries.length);
    } else if (!long && ["Home", "End"].includes(e.key)) {
      e.preventDefault();
      highlight(e.key === "Home" ? 0 : entries.length - 1);
    } else if (!long && e.key.length === 1) {
      const i = entries.findIndex((t) => t.textContent?.toLowerCase().startsWith(e.key.toLowerCase()));
      if (i >= 0) highlight(i);
    }
  };
}
export function mountPickers(scope: ParentNode = document) {
  if (!("showPopover" in HTMLElement.prototype)) return;
  scope.querySelectorAll<HTMLSelectElement>("select:not([multiple])").forEach(enhance);
}
export function syncPicker(select: HTMLSelectElement) {
  select.dispatchEvent(new Event("picker:sync"));
}
