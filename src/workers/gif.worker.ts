import { gifEncode, gifPalette, nearestColor } from "../export/gif";
import { geometry, paint, type Mask } from "../engine/geometry";
import { input, interpolate } from "../engine/renderer";
import { THEMES } from "../glyph-core";
import type { LabDocument } from "../lab-document";
self.onmessage = ({
  data,
}: {
  data: { doc: LabDocument; mask: Mask; playing: boolean; bg: string; time: number };
}) => {
  const { doc, mask, playing, bg, time } = data,
    size = 360;
  const ctx = new OffscreenCanvas(size, size).getContext("2d", { willReadFrequently: true })!;
  const settings = input(doc);
  const palette = gifPalette(
    { ...THEMES[doc.theme], glyphInk: settings.ink, glyphAccent: settings.accent },
    bg,
  );
  const cache = new Int16Array(32768).fill(-1),
    frames: Uint8Array[] = [];
  const count = 20 * doc.duration;
  for (let i = 0; i < count; i++) {
    const t = time + i / 20;
    const g = playing ? input(interpolate(doc, t)) : settings;
    paint(ctx as unknown as CanvasRenderingContext2D, geometry(g, mask, t), size, bg);
    const rgba = ctx.getImageData(0, 0, size, size).data,
      indices = new Uint8Array(size * size);
    for (let j = 0; j < indices.length; j++) {
      const r = rgba[j * 4],
        g = rgba[j * 4 + 1],
        b = rgba[j * 4 + 2],
        key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      if (cache[key] < 0) cache[key] = nearestColor(palette, r, g, b);
      indices[j] = cache[key];
    }
    frames.push(indices);
    postMessage({ progress: (i + 1) / count });
  }
  const bytes = new Uint8Array(gifEncode(frames, size, size, palette, 5));
  postMessage({ bytes }, { transfer: [bytes.buffer] });
};
