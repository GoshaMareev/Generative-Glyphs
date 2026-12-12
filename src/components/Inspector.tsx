import { Creative } from "./Creative";
import { useState } from "react";
import type App from "../App";
import { clamp, DEFAULT_PARAMS, THEMES, type ParamKey } from "../glyph-core";
import { definitions } from "../engine/geometry";
import { FONTS } from "../lab-document";
import { randomSeed } from "../state/lineage";
import css from "./studio.module.css";
const groups: [string, ParamKey[]][] = [
  ["Noise", ["scale", "strength", "flow", "density"]],
  ["Shape", ["weight", "contrast", "spikes", "legibility"]],
  ["Motion", ["speed", "maxwarp", "pulse"]],
];
export function Range({ app, k }: { app: App; k: ParamKey }) {
  const s = app.state,
    value = s.params[k],
    locked = s.locks.includes(k);
  const label = k === "maxwarp" ? "Warp" : k[0].toUpperCase() + k.slice(1);
  const [text, setText] = useState<string | null>(null);
  const change = (n: number) => {
    if (!locked) app.patch({ params: { ...s.params, [k]: clamp(n) }, playing: false });
  };
  return (
    <div
      className={css.range}
      title={locked ? "Unlock to edit" : undefined}
      onDoubleClick={(e) => {
        if (!(e.target as Element).closest("button")) change(DEFAULT_PARAMS[k]);
      }}
    >
      <label htmlFor={"gene-" + k}>{label}</label>
      <input
        aria-label={label + " value"}
        disabled={locked}
        type="number"
        step=".01"
        min="0"
        max="1"
        value={text ?? value.toFixed(2)}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value) change(+e.target.value);
        }}
        onBlur={() => setText(null)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <button
        aria-label={"Randomize " + label}
        disabled={locked}
        title="Randomize"
        onClick={() => change(Math.round(Math.random() * 100) / 100)}
      >
        ⚄
      </button>
      <button
        title={locked ? "Unlock to edit" : "Lock " + label}
        aria-label={(locked ? "Unlock " : "Lock ") + label}
        aria-pressed={locked}
        onClick={() => app.patch({ locks: locked ? s.locks.filter((x) => x !== k) : [...s.locks, k] })}
      >
        <svg width="13" height="14" viewBox="0 0 14 16" stroke="currentColor" fill="none" strokeWidth="1.4">
          <rect x="2" y="7" width="10" height="8" rx="2" />
          <path d={locked ? "M4 7V4a3 3 0 016 0v3" : "M4 7V4a3 3 0 016 0"} />
        </svg>
      </button>
      <input
        id={"gene-" + k}
        disabled={locked}
        type="range"
        min="0"
        max="1"
        step=".01"
        value={value}
        onChange={(e) => change(+e.target.value)}
      />
    </div>
  );
}
export function Inspector({
  app,
  fonts,
  upload,
}: {
  app: App;
  fonts: import("../engine/fonts").FontReference[];
  upload: () => void;
}) {
  const s = app.state,
    theme = THEMES[s.theme];
  const [typing, edit] = useState<string | null>(null);
  return (
    <aside className={css.inspector}>
      <div className={css.fields}>
        <label>
          Glyph
          <input
            value={typing ?? s.char}
            onBlur={() => edit(null)}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              const next = Array.from(e.target.value).slice(0, 6).join("");
              edit(next);
              app.setChar(next);
            }}
          />
        </label>
        <label>
          Typeface
          <select value={s.font} onChange={(e) => app.patch({ font: e.target.value, playing: false })}>
            {FONTS.map((f) => (
              <option key={f}>{f}</option>
            ))}
            {fonts.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
            {s.font.startsWith("local-") && !fonts.some((f) => f.id === s.font) && (
              <option value={s.font}>Missing font</option>
            )}
          </select>
        </label>
      </div>
      <button className={css.upload} onClick={upload}>
        + Upload typeface
      </button>
      <details>
        <summary>Tools & presets</summary>
        <Creative app={app} />
      </details>
      {groups.map(([name, keys], i) => (
        <details key={name} open={i < 2}>
          <summary>
            <small>0{i + 1}</small>
            {name}
          </summary>
          {keys
            .filter((k) => definitions[s.mode].genes.includes(k))
            .map((k) => (
              <Range key={k} k={k} app={app} />
            ))}
          <button
            className={css.resetGroup}
            onClick={() => {
              const params = { ...s.params };
              for (const k of keys) if (!s.locks.includes(k)) params[k] = DEFAULT_PARAMS[k];
              app.action({ params, playing: false });
            }}
          >
            Reset {name}
          </button>
          {name === "Motion" && (
            <div className={css.row}>
              <label>
                <input
                  type="checkbox"
                  checked={s.loop}
                  onChange={(e) => app.patch({ loop: e.target.checked })}
                />{" "}
                Seamless loop
              </label>
              <select
                aria-label="Duration"
                value={s.duration}
                onChange={(e) => app.patch({ duration: +e.target.value })}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} sec
                  </option>
                ))}
              </select>
            </div>
          )}
        </details>
      ))}
      <details open>
        <summary>
          <small>04</small>Palette
        </summary>
        <div className={css.row}>
          {(["ink", "accent"] as const).map((k) => (
            <label key={k}>
              <input
                type="color"
                value={s.palette[k] || (k === "ink" ? theme.glyphInk : theme.glyphAccent)}
                onChange={(e) => app.patch({ palette: { ...s.palette, [k]: e.target.value } })}
              />
              {k}
            </label>
          ))}
          <button onClick={() => app.patch({ palette: { ink: "", accent: "" } })}>Reset</button>
        </div>
        <Creative app={app} colors />
      </details>
      <div className={css.row}>
        Seed
        <input
          aria-label="Seed"
          type="number"
          min={0}
          max={4294967295}
          value={s.seed}
          onChange={(e) => app.patch({ seed: +e.target.value >>> 0 })}
        />
        <button onClick={() => app.patch({ seed: randomSeed() })}>Shuffle</button>
      </div>
    </aside>
  );
}
