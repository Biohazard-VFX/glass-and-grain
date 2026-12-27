import type { Shot, Workspace } from "./package";

// Distances to the marked plane from the entrance pupil of the 50 mm master.
export const subjects = { portrait: 2520, day: 3250, night: 3650 } as const;
export const railMin = 35,
  railMax = 90;
export function dollyAllowed(scene: Workspace["scene"], s: Shot) {
  return (
    scene !== "closeup" && s.w * s.squeeze <= 45 && s.h <= 30 && s.factor === 1 && s.mm >= railMin && s.mm <= railMax
  );
}
export function dollyPose(scene: Workspace["scene"], mm: number) {
  if (scene === "closeup" || !Number.isFinite(mm) || mm < railMin || mm > railMax)
    throw RangeError("Outside the captured rail");
  const anchor = subjects[scene],
    distance = (anchor * mm) / 50;
  return { anchor, distance, forward: anchor - distance };
}
export function setRailFocal(s: Shot, mm: number) {
  if (!Number.isFinite(mm) || mm < railMin || mm > railMax) throw RangeError("Outside the captured rail");
  if (s.mm !== mm) {
    delete s.area;
    s.lens = "";
    s.circle = 0;
    s.mm = mm;
  }
}
export function railInfo(q: Workspace) {
  return q.slots.map((s) =>
    s.dolly
      ? { scene: q.scene, version: 1, axis: "optical", referenceFocalMm: 50, ...dollyPose(q.scene, s.mm) }
      : null,
  );
}
