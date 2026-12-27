import { syncPicker } from "./picker";
export const letters = "ABCD";
export const decimal = (v: number, n = 2) => Number(v.toFixed(n)).toString();
export function option(el: HTMLSelectElement, pairs: [string, string][], value: string) {
  el.replaceChildren(...pairs.map(([id, text]) => new Option(text, id)));
  el.value = value;
  syncPicker(el);
}
export function pressed(el: HTMLElement, yes: boolean) {
  el.setAttribute("aria-pressed", String(yes));
}
