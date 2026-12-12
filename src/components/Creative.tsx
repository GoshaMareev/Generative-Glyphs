import { useEffect, useState } from "react";
import type App from "../App";
import { THEMES, type Params, type Palette } from "../glyph-core";
import { normalizeGlyph, genes } from "../lab-document";
import { preferences, savePreferences, type Preferences } from "../state/preferences";
import { Preview } from "./Canvas";
import { nodeGlyph } from "../engine/renderer";
import css from "./studio.module.css";
const swatches = [
  ["#132c50", "#658fff", "#efc747"],
  ["#4b1455", "#db355c", "#ffb442"],
  ["#06413c", "#1daa83", "#cde656"],
  ["#2a1949", "#ac79ff", "#50d7f3"],
];
export function Creative({ app, colors = false }: { app: App; colors?: boolean }) {
  const s = app.state,
    owner = app.target.account,
    kind = colors ? "palettes" : "presets";
  const [data, set] = useState<Preferences>({}),
    [name, title] = useState(""),
    [status, tell] = useState("");
  const saved = data[kind] || {};
  useEffect(() => {
    void preferences(owner)
      .then(set)
      .catch(() => tell("Library unavailable"));
  }, [owner]);
  const active = s.nodes.find((n) => n.id === s.activeId);
  function apply(params: Params) {
    const next = { ...params };
    for (const k of s.locks) next[k] = s.params[k];
    return next;
  }
  async function save(remove?: string) {
    try {
      const rows = { ...(await preferences(owner))[kind] };
      if (remove) delete rows[remove];
      else {
        if (!name.trim() || Object.hasOwn(rows, name.trim()) || name.trim() === "__proto__")
          return tell("Choose a unique name.");
        if (Object.keys(rows).length >= 40) return tell("Library full. Remove one first.");
        rows[name.trim()] = normalizeGlyph(s)!;
      }
      set(await savePreferences(owner, { [kind]: rows }));
      title("");
      tell("");
    } catch {
      tell("Unable to save library.");
    }
  }
  async function paste() {
    try {
      const params = JSON.parse(await navigator.clipboard.readText());
      if (!genes.every((k) => Number.isFinite(params[k]) && params[k] >= 0 && params[k] <= 1)) throw Error();
      app.action({ params: apply(normalizeGlyph({ char: s.char, params })!.params), playing: false });
      tell("Parameters pasted");
    } catch {
      tell("Copy a parameter set first and allow clipboard access.");
    }
  }
  const theme = THEMES[s.theme];
  const ink = s.palette.ink || theme.glyphInk,
    accent = s.palette.accent || theme.glyphAccent;
  const palette = (palette: Palette) => app.action({ palette });
  return (
    <div className={css.creative}>
      {colors ? (
        <>
          <div className={css.swatches}>
            {swatches.map(([ink, gradient, accent], i) => (
              <button
                key={ink}
                aria-label={"Palette " + (i + 1)}
                style={{ background: "linear-gradient(105deg," + [ink, gradient, accent].join(",") + ")" }}
                onClick={() => palette({ ink, gradient, accent })}
              />
            ))}
          </div>
          <div className={css.row}>
            <label>
              <input
                type="checkbox"
                checked={!!s.palette.gradient}
                onChange={(e) =>
                  palette({ ...s.palette, gradient: e.target.checked ? "#ee785e" : undefined })
                }
              />{" "}
              Gradient
            </label>
            {s.palette.gradient && (
              <input
                type="color"
                aria-label="Midpoint"
                value={s.palette.gradient}
                onChange={(e) => palette({ ...s.palette, gradient: e.target.value })}
              />
            )}
            <button onClick={() => palette({ ...s.palette, ink: accent, accent: ink })}>Invert</button>
            <button
              onClick={() => {
                const hex = () =>
                  "#" +
                  Math.floor(Math.random() * 16777216)
                    .toString(16)
                    .padStart(6, "0");
                palette({ ink: hex(), accent: hex(), gradient: s.palette.gradient ? hex() : undefined });
              }}
            >
              Random
            </button>
          </div>
        </>
      ) : (
        <>
          <div className={css.row}>
            <button onClick={() => app.action({ locks: [...genes] })}>Lock all</button>
            <button onClick={() => app.action({ locks: [] })}>Unlock all</button>
          </div>
          <div className={css.row}>
            <button
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(JSON.stringify(s.params))
                  .then(() => tell("Copied"))
                  .catch(() => tell("Clipboard unavailable"))
              }
            >
              Copy params
            </button>
            <button onClick={() => void paste()}>Paste params</button>
          </div>
          <label>
            Mutation intensity · {Math.round(s.intensity * 100)}%
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={s.intensity}
              onChange={(e) => app.patch({ intensity: +e.target.value })}
            />
          </label>
          {active && (
            <div className={css.pair}>
              <div>
                <Preview glyph={nodeGlyph(s, active)} />
                Original
              </div>
              <div>
                <Preview glyph={s} />
                Current
              </div>
            </div>
          )}
        </>
      )}
      <div className={css.row}>
        <input
          placeholder={colors ? "Palette name" : "Preset name"}
          aria-label={colors ? "Palette name" : "Preset name"}
          maxLength={36}
          value={name}
          onChange={(e) => title(e.target.value)}
        />
        <button disabled={!name.trim()} onClick={() => void save()}>
          Save
        </button>
      </div>
      {Object.entries(saved).map(([k, v]) => (
        <div key={k} className={css.row}>
          <button
            onClick={() =>
              colors
                ? palette(v.palette)
                : app.action({
                    ...v,
                    params: apply(v.params),
                    locks: s.locks,
                    activeId: null,
                    playing: false,
                  })
            }
          >
            {k}
          </button>
          <button aria-label={"Remove " + k} onClick={() => void save(k)}>
            ×
          </button>
        </div>
      ))}
      {status && <small>{status}</small>}
    </div>
  );
}
