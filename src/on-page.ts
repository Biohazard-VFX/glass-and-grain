// Astro evaluates bundled modules once. Bind controls to the new DOM on every visit.
export function onPage<T extends HTMLElement = HTMLElement>(selector: string, mount: (root: T) => void) {
  document.addEventListener("astro:page-load", () => {
    const root = document.querySelector<T>(selector);
    if (root) mount(root);
  });
}
