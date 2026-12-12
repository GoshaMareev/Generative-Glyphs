import type App from "../App";
import { THEMES } from "../glyph-core";
import { nodeGlyph, render } from "../engine/renderer";
import { paint } from "../engine/geometry";
import { EXPORT_SIZES } from "../export-settings";
import { pixels } from "./raster";
export function dimensions(size: number, aspect: string) {
  const [x, y] = aspect.split(":").map(Number);
  const w = Math.round((size * x) / Math.max(x, y)),
    h = Math.round((size * y) / Math.max(x, y));
  return { w, h, side: Math.min(w, h) };
}
export function setup(canvas: HTMLCanvasElement, size: number, aspect: string, bg: string | null) {
  const { w, h, side } = dimensions(size, aspect);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  if (w !== h) {
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.translate((w - side) / 2, (h - side) / 2);
  }
  return { ctx, side };
}
export async function extra(app: App, batch: boolean) {
  const s = app.state,
    t = app.t,
    canvas = document.createElement("canvas");
  let cancelled = false;
  app._cancelRecording = () => {
    cancelled = true;
  };
  app.patch({ exporting: true, progress: 0 });
  try {
    const glyphs = batch ? s.nodes.filter((n) => n.favorite).map((n) => nodeGlyph(s, n)) : [app.frame()];
    if (!glyphs.length) throw Error("Star a node first.");
    const files: Record<string, Uint8Array> = {};
    let bytes = 0;
    for (const [i, g] of glyphs.entries()) {
      if (cancelled) return;
      if (g.font.startsWith("local-") && ![...document.fonts].some((f) => f.family === g.font))
        throw Error("Reconnect missing fonts before exporting.");
      const bg = s.exportBg ? THEMES[g.theme].bg : null;
      const { ctx, side } = setup(canvas, EXPORT_SIZES[s.exportRes], s.aspect, bg);
      paint(ctx, render(g, t), side, bg);
      const data = await pixels(canvas);
      if (cancelled) return;
      if (!batch) {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": new Blob([new Uint8Array(data)], { type: "image/png" }) }),
        ]);
        app.patch({ notice: "Image copied" });
        return;
      }
      bytes += data.length;
      if (bytes > 128 * 1024 * 1024) throw Error("Batch exceeds 128 MB. Choose a smaller size.");
      files["glyph-" + (i + 1) + "-" + g.seed + ".png"] = data;
      app.patch({ progress: (i + 1) / glyphs.length });
    }
    const { zipSync } = await import("fflate");
    if (!cancelled)
      app.exportFile(
        new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: "application/zip" }),
        "favorites.zip",
        "favorites",
      );
  } catch (e) {
    if (!cancelled)
      app.patch({
        notice: batch ? (e as Error).message : "Cannot copy the image. Check clipboard permissions.",
      });
  } finally {
    app._cancelRecording = null;
    if (!cancelled) app.patch({ exporting: false, progress: 0 });
  }
}
