import type App from "../App";
import { compatible, nodeGlyph } from "../engine/renderer";
import { Preview } from "./Canvas";
import css from "./studio.module.css";
export function Timeline({ app, close }: { app: App; close: () => void }) {
  const s = app.state,
    options = s.nodes.filter((n) => compatible(s, n));
  const keys = s.timeline.filter((id) => options.some((n) => n.id === id));
  const change = (timeline: string[]) => app.action({ timeline, playing: false });
  return (
    <>
      <p>
        Interpolate parameters between saved versions of this glyph, renderer and typeface. The current seed
        and palette stay fixed. Select nodes in playback order.
      </p>
      <div className={css.choices}>
        {keys.map((id, i) => (
          <button key={i} onClick={() => change(keys.filter((_, j) => j !== i))}>
            {i + 1} · {id} ×
          </button>
        ))}
      </div>
      <div className={css.cards}>
        {options.map((n) => (
          <button key={n.id} disabled={keys.length >= 32} onClick={() => change([...keys, n.id])}>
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
