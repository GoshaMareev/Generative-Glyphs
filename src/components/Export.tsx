import { extra } from "../export/stills";
import type App from "../App";
import { exportFilename } from "../export-settings";
import { Canvas } from "./Canvas";
import { embed } from "../export/embed";
import { THEMES } from "../glyph-core";
import { shareUrl } from "../state/document";
import css from "./studio.module.css";
export function ExportPanel({ app }: { app: App }) {
  const s = app.state,
    fmt = s.exportFormat;
  const animated = ["gif", "webm", "sequence"].includes(fmt);
  async function copy(link: boolean) {
    try {
      const text = link
        ? shareUrl({ ...app.snapshot(), params: app.frame().params }, app.t)
        : embed(app.frame(), app.t, s.exportBg ? THEMES[s.theme].bg : null);
      await navigator.clipboard.writeText(text);
      if (!link) app.exportEvent("embed");
      app.patch({ notice: link ? "Share link copied" : "Embed copied" });
    } catch {
      app.patch({ notice: "Clipboard unavailable. Allow clipboard access and retry." });
    }
  }
  return (
    <div className={css.export}>
      <Canvas app={app} preview />
      <fieldset disabled={s.exporting}>
        <small>Format</small>
        <div className={css.choices}>
          {["png", "jpg", "svg", "gif", "webm", "sequence"].map((f) => (
            <button
              key={f}
              aria-pressed={fmt === f}
              onClick={() =>
                app.patch({
                  exportFormat: f,
                  exportRes: f === "sequence" && s.exportRes === "4k" ? "2k" : s.exportRes,
                })
              }
            >
              {f === "sequence" ? "PNG ZIP" : f === "webm" ? "Video" : f.toUpperCase()}
            </button>
          ))}
        </div>
        {((!animated && fmt !== "svg") || fmt === "sequence") && (
          <>
            <small>Resolution</small>
            <div className={css.choices}>
              {(fmt === "sequence" ? ["512", "1k", "2k"] : ["512", "1k", "2k", "4k"]).map((r, i) => (
                <button key={r} aria-pressed={s.exportRes === r} onClick={() => app.patch({ exportRes: r })}>
                  {512 * 2 ** i} px
                </button>
              ))}
            </div>
          </>
        )}
        {!animated && (
          <>
            <small>Aspect ratio</small>
            <div className={css.choices}>
              {["1:1", "4:5", "16:9", "9:16"].map((a) => (
                <button key={a} aria-pressed={s.aspect === a} onClick={() => app.patch({ aspect: a })}>
                  {a}
                </button>
              ))}
            </div>
          </>
        )}
        {fmt === "webm" && (
          <div className={css.choices}>
            <select
              aria-label="Video size"
              value={s.videoSize}
              onChange={(e) => app.patch({ videoSize: +e.target.value })}
            >
              {[512, 1024, 1920].map((n) => (
                <option key={n} value={n}>
                  {n} px
                </option>
              ))}
            </select>
            <select
              aria-label="Target FPS"
              value={s.fps}
              onChange={(e) => app.patch({ fps: +e.target.value })}
            >
              {[24, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {n} fps
                </option>
              ))}
            </select>
          </div>
        )}
        <label>
          <input
            type="checkbox"
            checked={fmt === "jpg" || s.exportBg}
            disabled={fmt === "jpg"}
            onChange={(e) => app.patch({ exportBg: e.target.checked })}
          />{" "}
          Theme background
        </label>
        {animated ? (
          <>
            <label>
              Duration{" "}
              <select value={s.duration} onChange={(e) => app.patch({ duration: +e.target.value })}>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} sec
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={s.loop}
                onChange={(e) => app.patch({ loop: e.target.checked })}
              />{" "}
              Seamless loop
            </label>
            <p>
              {fmt === "gif"
                ? "360 px · 20 fps · opaque"
                : fmt === "sequence"
                  ? "24 fps · transparent by default"
                  : "WebM, MP4 or GIF"}
            </p>
          </>
        ) : (
          <p>
            {fmt === "svg"
              ? "Editable vectors · no font required"
              : exportFilename(String(s.seed), fmt, s.exportRes)}
          </p>
        )}
        <button className={css.primary} onClick={() => app.exportNow()}>
          {s.exporting ? "Rendering…" : "Export " + (fmt === "webm" ? "video" : fmt.toUpperCase())}
        </button>
        {fmt === "png" && (
          <div className={css.choices}>
            <button onClick={() => void extra(app, false)}>Copy image</button>
            {!s.sharing && (
              <button disabled={!s.nodes.some((n) => n.favorite)} onClick={() => void extra(app, true)}>
                Project favorites ZIP
              </button>
            )}
          </div>
        )}
        <button onClick={() => void copy(true)}>Copy share link</button>
        <button onClick={() => void copy(false)}>Copy animated embed</button>
        {s.playing && <p>Links and embeds use current values without keyframes.</p>}
      </fieldset>
      {s.exporting && (
        <div>
          {fmt !== "webm" && <progress value={s.progress} max={1} />}
          <button
            onClick={() => {
              app._cancelRecording?.();
              app.patch({ exporting: false });
            }}
          >
            Cancel export
          </button>
        </div>
      )}
    </div>
  );
}
