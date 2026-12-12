import type { Mask } from "./geometry";
const cache = new Map<string, Mask>();
export function clearMasks() {
  cache.clear();
}
export function maskFor(char: string, font = "Instrument Serif", series = false): Mask {
  const key = JSON.stringify([char, font, series]);
  const cached = cache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const family = '"' + font + '","Noto Sans Variable",sans-serif';
  ctx.font = "700 320px " + family;
  const m = ctx.measureText(char);
  const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  const size = series ? 242 : Math.min(350, (320 * 332) / Math.max(1, m.width, h));
  ctx.font = "700 " + size + "px " + family;
  ctx.fillText(
    char,
    192,
    series ? 278 : 192 + (size * (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent)) / 640,
  );
  const mask = { data: ctx.getImageData(0, 0, 384, 384).data, w: 384, h: 384 };
  if (cache.size >= 48) cache.delete(cache.keys().next().value!);
  cache.set(key, mask);
  return mask;
}
