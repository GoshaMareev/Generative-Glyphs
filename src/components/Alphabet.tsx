import { useState, useEffect, useRef } from "react";
import type App from "../App";
import {
  characters,
  repertoire,
  letters,
  russian,
  digits,
  type AlphabetSettings,
  FONTS,
} from "../lab-document";
import { identity, unavailable, sheetLayout } from "../engine/alphabet";
import { maskFor } from "../engine/mask";
import { Preview, resetCache } from "./Canvas";
import type { Job } from "../workers/alphabet.worker";
import css from "./studio.module.css";
export function Alphabet({ app, missingFont }: { app: App; missingFont: boolean }) {
  const s = app.state,
    a = s.alphabet,
    chars = Array.from(a.chars);
  const [time] = useState(app.t);
  const [current, select] = useState(chars[0]);
  const [missing, setMissing] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const worker = useRef<Worker | null>(null);
  const char = chars.includes(current) ? current : chars[0];
  const delta = a.overrides[char] ?? identity;
  const update = (v: Partial<AlphabetSettings>) => app.patch({ alphabet: { ...a, ...v } });
  const layout = sheetLayout(a);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => {
    let active = true;
    setReady(false);
    void Promise.all(
      [s.font, "Noto Sans Variable", "Noto Serif Variable"].map((f) =>
        document.fonts.load('700 120px "' + f + '"', a.chars),
      ),
    )
      .then(() => {
        if (active) {
          resetCache();
          setMissing(unavailable(s.font, a.chars));
          setReady(true);
        }
      })
      .catch(() => {
        if (active) app.patch({ notice: "Typeface unavailable. Select another font." });
      });
    return () => {
      active = false;
    };
  }, [s.font, a.chars, missingFont, app]);
  function cancel() {
    worker.current?.terminate();
    worker.current = null;
    setProgress(null);
  }
  function start(format: Job["format"]) {
    setProgress(0);
    const fail = () => {
      app.exportEvent("error");
      cancel();
      app.patch({ notice: "Unable to render the sheet. Try fewer characters." });
    };
    try {
      const w = new Worker(new URL("../workers/alphabet.worker.ts", import.meta.url), { type: "module" });
      worker.current = w;
      const job: Job = { doc: app.snapshot(), format, time, missing };
      function send(index: number) {
        try {
          w.postMessage({
            job: index === 0 ? job : undefined,
            mask: maskFor(chars[index], s.font, true),
            index,
          });
        } catch {
          fail();
        }
      }
      w.onerror = fail;
      w.onmessage = ({ data }) => {
        if (data.error) return fail();
        if (data.bytes) {
          const type = { png: "image/png", svg: "image/svg+xml", zip: "application/zip" }[format];
          app.exportFile(
            new Blob([data.bytes], { type }),
            "alphabet-" + s.seed + "." + format,
            `alphabet-${format}`,
          );
          cancel();
        } else {
          setProgress(data.next / chars.length);
          send(data.next);
        }
      };
      send(0);
    } catch {
      fail();
    }
  }
  return (
    <section className={css.alphabet}>
      <div className={css.specimen}>
        <header>
          <h2>Alphabet</h2>
          <small>
            {chars.length} glyphs · {s.mode} · {layout.width} × {layout.height}
          </small>
        </header>
        <div
          className={css.sheet}
          style={{
            gridTemplateColumns: "repeat(" + layout.columns + ",minmax(48px,1fr))",
            background: a.background ? "var(--bg)" : "transparent",
          }}
        >
          {chars.map((c) => (
            <button
              key={c}
              title={c}
              aria-label={"Adjust " + c}
              aria-pressed={char === c}
              onClick={() => select(c)}
              style={{ padding: (100 * a.gap) / 512 + "%" }}
            >
              <Preview glyph={{ ...s, char: c }} series time={time} adjustment={a.overrides[c]} />
            </button>
          ))}
        </div>
      </div>
      <aside>
        <fieldset disabled={progress !== null}>
          <small>Character set</small>
          <div className={css.choices}>
            {Object.entries({ All: repertoire, Latin: letters, Русский: russian, Digits: digits }).map(
              ([name, set]) => (
                <button key={name} aria-pressed={a.chars === set} onClick={() => update({ chars: set })}>
                  {name}
                </button>
              ),
            )}
          </div>
          <textarea
            aria-label="Characters"
            value={a.chars}
            rows={4}
            onChange={(e) => update({ chars: characters(e.target.value) })}
          />
          <label>
            Typeface
            <select value={s.font} onChange={(e) => app.patch({ font: e.target.value, playing: false })}>
              {[...new Set([...FONTS, s.font])].map((f) => (
                <option key={f} value={f}>
                  {f.startsWith("local-") ? "Local font" : f}
                </option>
              ))}
            </select>
          </label>
          {missing.length > 0 && (
            <p role="alert">
              Fallback used for {missing.length} glyphs ({missing.slice(0, 6).join(" ")}…).{" "}
              <button onClick={() => app.patch({ font: "Noto Sans Variable" })}>Use Noto Sans</button>
            </p>
          )}
          <label>
            Columns · {a.columns}
            <input
              type="range"
              min={2}
              max={20}
              value={a.columns}
              onChange={(e) => update({ columns: +e.target.value })}
            />
          </label>
          <label>
            Gap · {a.gap}
            <input
              type="range"
              min={0}
              max={64}
              value={a.gap}
              onChange={(e) => update({ gap: +e.target.value })}
            />
          </label>
          <label>
            Theme background
            <input
              type="checkbox"
              checked={a.background}
              onChange={(e) => update({ background: e.target.checked })}
            />
          </label>
          {char && (
            <>
              <small>Adjust · {char}</small>
              {(["scale", "x", "y"] as const).map((k) => (
                <label key={k}>
                  {k} · {delta[k].toFixed(2)}
                  <input
                    type="range"
                    min={k === "scale" ? 0.4 : -0.3}
                    max={k === "scale" ? 1.5 : 0.3}
                    step=".01"
                    value={delta[k]}
                    onChange={(e) =>
                      update({ overrides: { ...a.overrides, [char]: { ...delta, [k]: +e.target.value } } })
                    }
                  />
                </label>
              ))}
              <button onClick={() => update({ overrides: { ...a.overrides, [char]: identity } })}>
                Reset {char}
              </button>
            </>
          )}
          <fieldset disabled={!ready || missingFont || !chars.length}>
            <div className={css.choices}>
              <button onClick={() => start("svg")}>Sheet SVG</button>
              <button onClick={() => start("png")}>Sheet PNG</button>
            </div>
            <button className={css.primary} onClick={() => start("zip")}>
              Download ZIP · SVG + PNG
            </button>
          </fieldset>
        </fieldset>
        {progress !== null && (
          <div className={css.row}>
            <progress max={1} value={progress} />
            <button onClick={cancel}>Cancel</button>
          </div>
        )}
      </aside>
    </section>
  );
}
