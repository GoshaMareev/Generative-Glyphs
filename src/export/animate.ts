import type App from "../App";
import { THEMES } from "../glyph-core";
import { maskFor } from "../engine/mask";
import { paint } from "../engine/geometry";
import { render, interpolate } from "../engine/renderer";
import { pixels } from "./raster";
import { EXPORT_SIZES } from "../export-settings";
export async function animate(app: App, format: "gif" | "sequence") {
  const doc = app.snapshot(),
    { exportBg, playing, exportRes } = app.state;
  const time = app.t,
    th = THEMES[doc.theme];
  let cancelled = false,
    worker: Worker | undefined;
  const finish = (notice = "") => {
    if (notice && notice !== "Cancelled" && !cancelled) app.exportEvent("error");
    cancelled = true;
    worker?.terminate();
    app._cancelRecording = null;
    if (app._mounted) app.patch({ exporting: false, progress: 0, notice });
  };
  app.patch({ exporting: true, progress: 0 });
  app._cancelRecording = () => finish("Cancelled");
  try {
    if (format === "gif") {
      worker = new Worker(new URL("../workers/gif.worker.ts", import.meta.url), { type: "module" });
      worker.onerror = () => finish("Unable to encode GIF. Try a PNG sequence.");
      worker.onmessage = ({ data }) => {
        if (data.bytes) {
          app.exportFile(new Blob([data.bytes], { type: "image/gif" }), "glyph-" + doc.seed + ".gif", "gif");
          finish();
        } else app.patch({ progress: data.progress });
      };
      worker.postMessage({
        doc,
        mask: maskFor(doc.char, doc.font),
        playing,
        bg: exportBg ? th.bg : th.stage,
        time,
      });
      return;
    }
    const { zipSync } = await import("fflate");
    const files: Record<string, Uint8Array> = {};
    const size = EXPORT_SIZES[exportRes],
      canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const count = doc.duration * 24;
    for (let i = 0; i < count && !cancelled; i++) {
      const t = time + i / 24;
      paint(
        canvas.getContext("2d")!,
        render(playing ? interpolate(doc, t) : doc, t),
        size,
        exportBg ? th.bg : null,
      );
      files["frame-" + String(i).padStart(4, "0") + ".png"] = await pixels(canvas);
      if (!cancelled) app.patch({ progress: (i + 1) / count });
    }
    if (cancelled) return;
    app.exportFile(
      new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: "application/zip" }),
      "frames-" + doc.seed + ".zip",
      "sequence",
    );
    finish();
  } catch {
    if (!cancelled) finish("Animation export failed. Try a smaller size.");
  }
}
