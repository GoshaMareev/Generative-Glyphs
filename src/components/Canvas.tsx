import { letter, type Adjustment } from "../engine/alphabet";
import { input } from "../engine/renderer";
import { maskFor } from "../engine/mask";
import { useEffect, useRef, useState } from "react";
import { THEMES } from "../glyph-core";
import { type GlyphSettings } from "../lab-document";
import { paint } from "../engine/geometry";
import { render } from "../engine/renderer";
import { clearMasks } from "../engine/mask";
import type App from "../App";
import css from "./studio.module.css";

const thumbnails = new Map<string, HTMLCanvasElement>();
export function resetCache() {
  clearMasks();
  thumbnails.clear();
  window.dispatchEvent(new Event("glyph-font"));
}
export function Preview({
  glyph: g,
  time = 0.4,
  series = false,
  adjustment,
}: {
  glyph: GlyphSettings;
  time?: number;
  series?: boolean;
  adjustment?: Adjustment;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify([
    g.char,
    g.mode,
    g.font,
    g.theme,
    g.params,
    g.palette,
    g.seed,
    g.loop,
    g.duration,
    time,
    series,
    adjustment,
  ]);
  useEffect(() => {
    const el = ref.current!;
    const draw = () => {
      let tile = thumbnails.get(key);
      if (!tile) {
        tile = document.createElement("canvas");
        tile.width = tile.height = 256;
        const ctx = tile.getContext("2d");
        if (!ctx) return;
        paint(
          ctx,
          series ? letter(input(g), maskFor(g.char, g.font, true), time, adjustment) : render(g, time),
          256,
          null,
        );
        if (thumbnails.size >= 160) thumbnails.delete(thumbnails.keys().next().value!);
        thumbnails.set(key, tile);
      }
      const ctx = el.getContext("2d");
      ctx?.clearRect(0, 0, 256, 256);
      ctx?.drawImage(tile, 0, 0);
    };
    let visible = false;
    const refresh = () => {
      if (visible) draw();
    };
    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0].isIntersecting;
        refresh();
      },
      { rootMargin: "80px" },
    );
    io.observe(el);
    window.addEventListener("glyph-font", refresh);
    return () => {
      io.disconnect();
      window.removeEventListener("glyph-font", refresh);
    };
  }, [key]);
  return <canvas ref={ref} width="256" height="256" aria-label={g.char + " · " + g.mode} />;
}
export function Canvas({ app, preview = false }: { app: App; preview?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const metrics = useRef<HTMLSpanElement>(null);
  const [fps, setFps] = useState(0);
  const s = app.state;
  useEffect(() => {
    const el = ref.current!,
      ctx = el.getContext("2d");
    if (!ctx) return;
    const controlsTime = !preview || !document.querySelector("canvas[data-stage]");
    let id = 0,
      last = performance.now(),
      report = last,
      frames = 0;
    function draw() {
      if (!ctx || document.hidden) return;
      const now = performance.now();
      if (controlsTime && !app.state.frozen) app.t += Math.min(0.08, (now - last) / 1000);
      last = now;
      const size = Math.max(1, Math.round(el.clientWidth * Math.min(2, devicePixelRatio)));
      if (el.width !== size || el.height !== size) el.width = el.height = size;
      const d = app.frame();
      paint(
        ctx,
        render(d, app.t, preview ? undefined : app.mouse),
        size,
        preview && (app.state.exportBg || app.state.exportFormat === "jpg") ? THEMES[d.theme].bg : null,
      );
      if (metrics.current) metrics.current.textContent = size + " × " + size;
      frames++;
      if (now - report > 900) {
        setFps(Math.round((frames * 1000) / (now - report)));
        report = now;
        frames = 0;
      }
      if (!app.state.frozen) id = requestAnimationFrame(draw);
    }
    const invalidate = () => {
      cancelAnimationFrame(id);
      last = performance.now();
      id = requestAnimationFrame(draw);
    };
    const resize = new ResizeObserver(invalidate);
    resize.observe(el);
    document.addEventListener("visibilitychange", invalidate);
    window.addEventListener("glyph-font", invalidate);
    el.addEventListener("refresh", invalidate);
    invalidate();
    return () => {
      cancelAnimationFrame(id);
      resize.disconnect();
      document.removeEventListener("visibilitychange", invalidate);
      window.removeEventListener("glyph-font", invalidate);
      el.removeEventListener("refresh", invalidate);
    };
  }, [
    app,
    preview,
    s.mode,
    s.char,
    s.params,
    s.font,
    s.frozen,
    s.seed,
    s.palette,
    s.loop,
    s.duration,
    s.theme,
    s.exportBg,
    s.exportFormat,
    s.playing,
    s.timeline,
  ]);
  return (
    <div className={css.stage}>
      <canvas
        data-stage={preview ? undefined : ""}
        data-export={preview ? "" : undefined}
        ref={ref}
        aria-label={"Glyph " + s.char}
        onPointerMove={(e) => {
          if (preview) return;
          const r = e.currentTarget.getBoundingClientRect();
          app.mouse = {
            active: true,
            x: (1024 * (e.clientX - r.x)) / r.width,
            y: (1024 * (e.clientY - r.y)) / r.height,
          };
          if (s.frozen) e.currentTarget.dispatchEvent(new Event("refresh"));
        }}
        onPointerLeave={(e) => {
          app.mouse.active = false;
          if (s.frozen) e.currentTarget.dispatchEvent(new Event("refresh"));
        }}
      />
      <div className={css.readout}>
        <span>
          <i /> {s.frozen ? "Frozen" : s.playing ? "Timeline" : "Live"}
        </span>
        <span>Seed {s.seed}</span>
        <span>
          {s.mode}
          {!s.frozen && fps ? " · " + fps + " FPS" : ""}
        </span>
        <span ref={metrics} />
      </div>
    </div>
  );
}
