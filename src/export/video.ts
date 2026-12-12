import type App from "../App";
import { exportFilename } from "../export-settings";
import { interpolate } from "../engine/renderer";
export function recordVideo(app: App) {
  const size = app.state.videoSize;
  const doc = app.snapshot();
  const off = document.createElement("canvas");
  off.width = off.height = size;
  const ctx = off.getContext("2d");
  if (!ctx) return;
  const fallback = () => {
    app.patch({ notice: "Video recording is unavailable in this browser. Exported GIF instead." });
    app.exportGif();
  };
  if (!window.MediaRecorder || !off.captureStream) return fallback();
  const candidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
  const mime = candidates.find((type) => MediaRecorder.isTypeSupported(type));
  let stream: MediaStream | undefined;
  let rec: MediaRecorder;
  try {
    stream = off.captureStream(app.state.fps);
    rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch {
    stream?.getTracks().forEach((track) => track.stop());
    return fallback();
  }
  const actualMime = rec.mimeType || mime || "video/webm";
  const ext = actualMime.includes("mp4") ? "mp4" : "webm";
  const chunks: Blob[] = [];
  let frame: number | null = null;
  let cancelled = false;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (frame !== null) cancelAnimationFrame(frame);
    stream?.getTracks().forEach((track) => track.stop());
    app._cancelRecording = null;
  };
  app._cancelRecording = () => {
    cancelled = true;
    if (rec.state !== "inactive") rec.stop();
    cleanup();
  };
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  rec.onerror = () => {
    if (!cancelled) app.exportEvent("error");
    cancelled = true;
    cleanup();
    if (rec.state !== "inactive") rec.stop();
    if (app._mounted) app.patch({ exporting: false, notice: "Video recording failed. Try GIF instead." });
  };
  rec.onstop = () => {
    cleanup();
    if (!app._mounted || cancelled) return;
    app.patch({ exporting: false });
    if (!chunks.length) {
      app.exportEvent("error");
      app.patch({ notice: "Video recording produced no frames. Try GIF instead." });
      return;
    }
    app.exportFile(new Blob(chunks, { type: actualMime }), exportFilename(String(doc.seed), ext, ""), ext);
    if (ext === "mp4")
      app.patch({ notice: "This browser recorded MP4. Your download uses the .mp4 extension." });
  };
  const th = app.themes[doc.theme];
  const bg = app.state.exportBg ? th.bg : th.stage;
  const phase = app.t,
    playing = app.state.playing;
  const start = performance.now();
  const loop = () => {
    const elapsed = (performance.now() - start) / 1000;
    try {
      app.renderFrame(
        ctx,
        size,
        doc.mode,
        playing ? interpolate(doc, phase + elapsed).params : doc.params,
        doc.char,
        doc.theme,
        phase + elapsed,
        bg,
        doc,
      );
      if (elapsed < doc.duration) frame = requestAnimationFrame(loop);
      else rec.stop();
    } catch {
      rec.onerror?.(new ErrorEvent("error"));
    }
  };
  app.patch({ exporting: true, notice: "" });
  try {
    rec.start();
    loop();
  } catch {
    cancelled = true;
    cleanup();
    app.patch({ exporting: false, notice: "Video recording failed. Try GIF instead." });
  }
}
