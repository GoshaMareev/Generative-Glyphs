import { describe, expect, it } from "vitest";
import App from "./App";

// Independent decoder: its dictionary consists of decoded pixel strings,
// unlike the encoder's prefix-code lookup table. Read GIF codes LSB first.
function decodeLzw(bytes: number[], minCode: number): number[] {
  const clear = 1 << minCode,
    end = clear + 1;
  let bit = 0,
    width = minCode + 1,
    next = end + 1;
  let dict: number[][] = [],
    previous: number[] | null = null;
  const output: number[] = [];
  const reset = () => {
    dict = Array.from({ length: clear }, (_, i) => [i]);
    width = minCode + 1;
    next = end + 1;
    previous = null;
  };
  reset();
  while (bit + width <= bytes.length * 8) {
    let code = 0;
    for (let i = 0; i < width; i++, bit++) code |= ((bytes[bit >> 3] >> (bit & 7)) & 1) << i;
    if (code === clear) {
      reset();
      continue;
    }
    if (code === end) return output;
    const entry: number[] | null =
      dict[code] || (code === next && previous ? [...previous, previous[0]] : null);
    if (!entry) throw new Error(`Invalid LZW code ${code} at ${bit}`);
    output.push(...entry);
    if (previous && next < 4096) {
      dict[next++] = [...previous, entry[0]];
      if (next === 1 << width && width < 12) width++;
    }
    previous = entry;
  }
  throw new Error("Missing end-of-information code");
}

describe("GIF LZW interoperability", () => {
  it("round-trips repeated runs and the special next-code case", () => {
    const app = new App({});
    const pixels = new Uint8Array(1000).fill(7);
    expect(decodeLzw(app.lzw(5, pixels), 5)).toEqual(Array.from(pixels));
  });

  it("crosses code-width boundaries and clears a full dictionary", () => {
    const app = new App({});
    let seed = 12345;
    const pixels = Uint8Array.from({ length: 30000 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed >>> 16) & 31;
    });
    expect(decodeLzw(app.lzw(5, pixels), 5)).toEqual(Array.from(pixels));
  });
});
