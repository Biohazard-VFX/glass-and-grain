/** The slider steps through stocked focal lengths. Numeric bounds also allow values between primes. */
export function focalRange(root: HTMLElement, params: URLSearchParams, changed: () => void) {
  const stops: number[] = JSON.parse(root.dataset.stops!);
  const [lo, hi] = [stops[0], stops.at(-1)!];
  const fields = [...root.querySelectorAll<HTMLInputElement>("input[type=number]")];
  const sliders = [...root.querySelectorAll<HTMLInputElement>("input[type=range]")];
  const rail = root.querySelector<HTMLElement>(".rail")!;
  const clamp = (n: number) => Math.min(hi, Math.max(lo, n));
  function initial(key: string, fallback: number) {
    const value = Number(params.get(key) || params.get("focal"));
    return Number.isFinite(value) && value > 0 ? clamp(value) : fallback;
  }
  let bounds = [initial("min", lo), initial("max", hi)].sort((a, b) => a - b);
  params.delete("focal");
  function draw() {
    bounds.forEach((v, i) => {
      fields[i].value = String(v);
      const idx = stops.reduce((best, s, k) => (Math.abs(v - s) < Math.abs(v - stops[best]) ? k : best), 0);
      sliders[i].value = String(idx);
      sliders[i].setAttribute("aria-valuetext", `${v} mm`);
      rail.style.setProperty(
        i ? "--end" : "--start",
        `${(i ? 1 - idx / (stops.length - 1) : idx / (stops.length - 1)) * 100}%`,
      );
      const key = i ? "max" : "min";
      v === (i ? hi : lo) ? params.delete(key) : params.set(key, String(v));
    });
    sliders[0].style.zIndex = bounds[1] === hi ? "1" : "0";
  }
  function change(i: number, v: number) {
    bounds[i] = i ? Math.max(bounds[0], clamp(v)) : Math.min(bounds[1], clamp(v));
    draw();
    changed();
  }
  fields.forEach((input, i) => {
    input.onfocus = () => input.select();
    input.onchange = () => change(i, Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : bounds[i]);
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
    };
    sliders[i].oninput = () => change(i, stops[sliders[i].valueAsNumber]);
  });
  rail.onpointerdown = (e) => {
    if (e.target instanceof HTMLInputElement) return;
    const box = rail.getBoundingClientRect();
    const index = Math.round(
      Math.max(0, Math.min(1, (e.clientX - box.left - 10) / (box.width - 20))) * (stops.length - 1),
    );
    const i = index <= (sliders[0].valueAsNumber + sliders[1].valueAsNumber) / 2 ? 0 : 1;
    change(i, stops[index]);
    sliders[i].focus({ preventScroll: true });
  };
  draw();
  return {
    get active() {
      return bounds[0] !== lo || bounds[1] !== hi;
    },
    /** A zoom matches when any part of its range is inside the bounds. */
    matches(value?: string, tele = value) {
      return !this.active || (value != null && +tele! >= bounds[0] && +value <= bounds[1]);
    },
    reset() {
      bounds = [lo, hi];
      draw();
    },
  };
}
