import type App from "../App";
import { useState } from "react";
import { genes } from "../lab-document";
import { interpolate, compatible, nodeGlyph } from "../engine/renderer";
import { Preview } from "./Canvas";
import css from "./studio.module.css";
export function Timeline({ app, close }: { app: App; close: () => void }) {
  const s = app.state,
    options = s.nodes.filter((n) => compatible(s, n));
  const [scrub, seek] = useState(0);
  const frames = s.timeline
    .map((id, i) => ({ id, timing: s.timings?.[i] || { weight: 1, ease: "smooth" } }))
    .filter((k) => options.some((n) => n.id === k.id));
  const keys = frames.map((r) => r.id),
    count = keys.length - (s.loop && !s.pingPong ? 0 : 1),
    total = frames.slice(0, count).reduce((a, b) => a + b.timing.weight, 0);
  const change = (rows: typeof frames) =>
    app.action({ timeline: rows.map((r) => r.id), timings: rows.map((r) => r.timing), playing: false });
  function move(from: number, to: number) {
    const next = [...frames];
    next.splice(to, 0, next.splice(from, 1)[0]);
    change(next);
  }
  return (
    <>
      <p>
        Interpolate parameters between saved versions of this glyph, renderer and typeface. The current seed
        and palette stay fixed. Select nodes in playback order.
      </p>
      <div className={css.track}>
        {frames.map(({ id, timing }, i) => (
          <div
            key={i}
            draggable
            onDragStart={(e) => e.dataTransfer.setData("text/plain", String(i))}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const from = Number(e.dataTransfer.getData("text/plain"));
              if (Number.isInteger(from) && frames[from]) move(from, i);
            }}
          >
            <Preview
              glyph={nodeGlyph(
                s,
                options.find((n) => n.id === id)!,
              )}
            />
            <button onClick={() => change(frames.filter((_, j) => i !== j))}>
              {i + 1} · {id} ×
            </button>
            <div>
              <button aria-label={"Earlier " + (i + 1)} disabled={!i} onClick={() => move(i, i - 1)}>
                ←
              </button>
              <button
                aria-label={"Later " + (i + 1)}
                disabled={i === frames.length - 1}
                onClick={() => move(i, i + 1)}
              >
                →
              </button>
            </div>
            {i < count && (
              <>
                <label>
                  Time · {((s.duration * timing.weight) / total / (s.pingPong ? 2 : 1)).toFixed(2)}s
                  <input
                    type="range"
                    aria-label={"Time weight " + (i + 1)}
                    min=".1"
                    max="5"
                    step=".1"
                    value={timing.weight}
                    onChange={(e) =>
                      change(
                        frames.map((r, j) =>
                          i === j ? { ...r, timing: { ...timing, weight: +e.target.value } } : r,
                        ),
                      )
                    }
                  />
                </label>
                <select
                  aria-label={"Easing " + (i + 1)}
                  value={timing.ease}
                  onChange={(e) =>
                    change(
                      frames.map((r, j) =>
                        i === j ? { ...r, timing: { ...timing, ease: e.target.value } } : r,
                      ),
                    )
                  }
                >
                  {["smooth", "linear", "in", "out", "hold"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </>
            )}
          </div>
        ))}
      </div>
      {keys.length > 1 && (
        <>
          <div className={css.scrub}>
            <Preview glyph={interpolate(s, scrub)} time={scrub} />
            <label>
              Preview · {scrub.toFixed(2)} s
              <input
                type="range"
                aria-label="Scrub"
                min="0"
                max={s.duration - 0.001}
                step=".001"
                value={scrub}
                onChange={(e) => seek(+e.target.value)}
              />
            </label>
          </div>
          <details>
            <summary>Animated parameters</summary>
            <div className={css.choices}>
              {genes.map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={!s.fixed?.includes(k)}
                    onChange={(e) =>
                      app.patch({
                        fixed: e.target.checked ? s.fixed?.filter((x) => x !== k) : [...(s.fixed || []), k],
                      })
                    }
                  />
                  {k}
                </label>
              ))}
            </div>
          </details>
        </>
      )}
      <div className={css.cards}>
        {options.map((n) => (
          <button
            key={n.id}
            disabled={keys.length >= 32}
            onClick={() => change([...frames, { id: n.id, timing: { weight: 1, ease: "smooth" } }])}
          >
            <Preview glyph={nodeGlyph(s, n)} />
            {n.id} · {n.label || n.kind}
          </button>
        ))}
      </div>
      {options.length < 2 && <p>Make another mutation or fork to create a transition.</p>}
      <div className={css.row}>
        <button onClick={() => change([])}>Clear</button>
        <label>
          Duration
          <select value={s.duration} onChange={(e) => app.patch({ duration: +e.target.value })}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((v) => (
              <option value={v} key={v}>
                {v} s
              </option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={s.loop} onChange={(e) => app.patch({ loop: e.target.checked })} />
          Seamless loop
        </label>
        <label>
          <input
            type="checkbox"
            checked={!!s.pingPong}
            onChange={(e) => app.patch({ pingPong: e.target.checked, loop: e.target.checked || s.loop })}
          />{" "}
          Ping-pong
        </label>
        <button
          className={css.primary}
          disabled={keys.length < 2 || options.length < 2}
          onClick={() => {
            app.t = 0;
            app.patch({ playing: true, frozen: false });
            close();
          }}
        >
          Play timeline
        </button>
      </div>
    </>
  );
}
