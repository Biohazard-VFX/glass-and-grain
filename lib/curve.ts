import type { Colour } from "./schema";

type Curve = Colour["curve"];
export type Piece = Extract<Curve, { pieces: unknown }>["pieces"][number];

/** Any log curve as pieces, dark to bright. */
export const pieces = (k: Curve): Piece[] =>
  "pieces" in k
    ? k.pieces
    : [
        { kind: "line", slope: k.linear_slope, lift: k.linear_lift },
        { kind: "log", from: k.cut, slope: k.slope, gain: k.gain, offset: k.offset, lift: k.lift },
      ];

/** The darkest scene value the curve can hold, if it has one. */
export const darkest = (k: Curve) => ("pieces" in k ? k.darkest : undefined);

export const pieceAt = (p: Piece, x: number) =>
  p.kind === "line"
    ? p.slope * x + p.lift
    : p.kind === "log"
      ? p.slope * Math.log10(p.gain * x + p.offset) + p.lift
      : p.slope * Math.max(p.gain * x + p.offset, 0) ** p.power + p.lift;

/** The signal where a piece starts, for going back to scene linear. */
export const signalFrom = (p: Piece) => (p.from === undefined ? undefined : (p.from_signal ?? pieceAt(p, p.from)));

/** Scene linear, with middle grey at 0.18, to signal. */
export function encode(k: Curve, x: number) {
  const v = Math.max(x, darkest(k) ?? -Infinity);
  return pieceAt(pieces(k).findLast((p) => p.from === undefined || v >= p.from)!, v);
}
