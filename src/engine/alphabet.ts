import type { AlphabetSettings } from "../lab-document";
import { geometry, type Mask, type FrameInput } from "./geometry";
export type Adjustment = AlphabetSettings["overrides"][string];
export const identity: Adjustment = { x: 0, y: 0, scale: 1 };
export function letter(input: FrameInput, mask: Mask, t: number, adjust: Adjustment = identity) {
  const frame = geometry(input, mask, t);
  for (const p of frame) {
    p.size *= adjust.scale;
    p.points = p.points.map((v, i) => (v - 512) * adjust.scale + 512 + (i % 2 ? adjust.y : adjust.x) * 1024);
  }
  return frame;
}
export function sheetLayout(a: AlphabetSettings) {
  const count = Array.from(a.chars).length;
  const columns = Math.min(a.columns, count) || 1;
  const rows = Math.ceil(count / columns) || 1;
  const side = Math.min(256, Math.floor(8192 / Math.max(rows, columns)));
  const gap = Math.round((a.gap * side) / 256);
  return { columns, width: columns * side, height: rows * side, side, gap, tile: side - gap };
}
// If the fallback family changes metrics the selected font does not supply the glyph.
export function unavailable(font: string, text: string) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const width = (letter: string, fallback: string) => {
    ctx.font = '700 120px "' + font + '",' + fallback;
    const m = ctx.measureText(letter);
    return [m.width, m.actualBoundingBoxAscent, m.actualBoundingBoxDescent, m.actualBoundingBoxLeft].join(
      ",",
    );
  };
  return Array.from(text).filter(
    (c) => width(c, '"Noto Sans Variable",serif') !== width(c, '"Noto Serif Variable",monospace'),
  );
}
