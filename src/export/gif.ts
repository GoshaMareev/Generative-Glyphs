import type { Theme } from "../glyph-core";
export function hexRgb(h: string): number[] {
  h = (h || "#000").replace("#", "");
  if (h.length === 3)
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function gifPalette(th: Theme, bgHex: string, gradient?: string): number[][] {
  const bg = hexRgb(bgHex),
    ink = hexRgb(th.glyphInk),
    acc = hexRgb(th.glyphAccent);
  const ramp = (a: number[], b: number[], n: number) => {
    const o: number[][] = [];
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1);
      o.push([
        Math.round(a[0] + (b[0] - a[0]) * t),
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t),
      ]);
    }
    return o;
  };
  if (gradient) {
    const mid = hexRgb(gradient);
    return [bg, ...ramp(bg, ink, 7), ...ramp(ink, mid, 8), ...ramp(mid, acc, 8), ...ramp(acc, bg, 8)];
  }
  const pal = [bg]
    .concat(ramp(bg, ink, 15))
    .concat(ramp(bg, acc, 10))
    .concat(ramp(ink, acc, 6));
  while (pal.length < 32) pal.push([0, 0, 0]);
  return pal.slice(0, 32);
}

export function nearestColor(pal: number[][], r: number, g: number, b: number): number {
  let best = 0,
    bd = 1e12;
  for (let i = 0; i < pal.length; i++) {
    const p = pal[i];
    const d = (p[0] - r) * (p[0] - r) + (p[1] - g) * (p[1] - g) + (p[2] - b) * (p[2] - b);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

export function lzw(minCode: number, indices: Uint8Array): number[] {
  const out: number[] = [];
  let cur = 0,
    curBits = 0;
  const clear = 1 << minCode,
    eoi = clear + 1;
  let codeSize = minCode + 1,
    next = eoi + 1,
    dict = new Map<number, number>();
  const emit = (code: number) => {
    cur |= code << curBits;
    curBits += codeSize;
    while (curBits >= 8) {
      out.push(cur & 0xff);
      cur >>= 8;
      curBits -= 8;
    }
  };
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i],
      key = (prefix << 8) | k,
      got = dict.get(key);
    if (got !== undefined) prefix = got;
    else {
      emit(prefix);
      dict.set(key, next);
      next++;
      // Decoder creates entries one emitted code behind the encoder.
      // Grow only after the boundary entry, so both read the same width.
      if (next > 1 << codeSize && codeSize < 12) codeSize++;
      if (next === 4096) {
        emit(clear);
        dict = new Map();
        next = eoi + 1;
        codeSize = minCode + 1;
      }
      prefix = k;
    }
  }
  emit(prefix);
  if (next === 1 << codeSize && codeSize < 12) codeSize++;
  emit(eoi);
  if (curBits > 0) out.push(cur & 0xff);
  return out;
}

export function gifEncode(
  frames: Uint8Array[],
  w: number,
  h: number,
  pal: number[][],
  delayCs: number,
): number[] {
  const b: number[] = [];
  const push = (...x: number[]) => {
    for (const v of x) b.push(v & 0xff);
  };
  const pstr = (s: string) => {
    for (let i = 0; i < s.length; i++) b.push(s.charCodeAt(i));
  };
  pstr("GIF89a");
  push(w & 0xff, (w >> 8) & 0xff, h & 0xff, (h >> 8) & 0xff);
  push(0x80 | (4 << 4) | 4, 0, 0);
  for (let i = 0; i < 32; i++) {
    const c = pal[i] || [0, 0, 0];
    push(c[0], c[1], c[2]);
  }
  push(0x21, 0xff, 0x0b);
  pstr("NETSCAPE2.0");
  push(0x03, 0x01, 0x00, 0x00, 0x00);
  const minCode = 5;
  for (const idx of frames) {
    push(0x21, 0xf9, 0x04, 0x00, delayCs & 0xff, (delayCs >> 8) & 0xff, 0x00, 0x00);
    push(0x2c, 0, 0, 0, 0, w & 0xff, (w >> 8) & 0xff, h & 0xff, (h >> 8) & 0xff, 0x00);
    push(minCode);
    const data = lzw(minCode, idx);
    let i = 0;
    while (i < data.length) {
      const n = Math.min(255, data.length - i);
      push(n);
      for (let j = 0; j < n; j++) push(data[i + j]);
      i += n;
    }
    push(0x00);
  }
  push(0x3b);
  return b;
}
