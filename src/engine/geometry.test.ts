import { describe, it, expect } from "vitest";
import { P, MODE_LIST } from "../glyph-core";
import { geometry, definitions } from "./geometry";
import { paths, svg } from "../export/svg";
const mask = { w: 8, h: 8, data: new Uint8ClampedArray(256) };
for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) mask.data[(y * 8 + x) * 4 + 3] = 255;
describe.each(MODE_LIST)("renderer $m", ({ m: mode }) => {
  const input = { mode, params: P(), duration: 3, loop: true, seed: 7, ink: "#001122", accent: "#ee0011" };
  const base = geometry(input, mask, 0.42);
  it("cycles exactly and generates pure vectors", () => {
    expect(geometry(input, mask, 0)).toEqual(geometry(input, mask, 3));
    expect(geometry(input, mask, 0.42)).toEqual(base);
    const text = svg(paths(base), null);
    expect(text).toMatch(/<(circle|polyline)/);
    expect(text).not.toMatch(/<image|<text|Infinity|NaN/);
  });
  it("uses every enabled gene", () => {
    for (const k of definitions[mode].genes)
      expect(geometry({ ...input, params: P({ [k]: 0.92 }) }, mask, 0.42), k).not.toEqual(base);
  });
});
