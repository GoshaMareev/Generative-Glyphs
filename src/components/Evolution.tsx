import { useState } from "react";
import type App from "../App";
import { MAX_NODES, MAX_DOCUMENT_LENGTH, parseDocument, type LabDocument } from "../lab-document";
import { append, randomSeed, seeded, variation } from "../state/lineage";
import { serialized } from "../state/document";
import { Preview } from "./Canvas";
import css from "./studio.module.css";
type Props = { app: App; close: () => void };
export function Variations({ app, close }: Props) {
  const s = app.state,
    [count, setCount] = useState(9),
    [amount, setAmount] = useState(0.65),
    [seed, setSeed] = useState(s.seed);
  const [picked, pick] = useState<number[]>([]);
  const rng = seeded(seed);
  const options = Array.from({ length: count }, () => variation(s, "random", rng, amount));
  const tooMany = picked.length + s.nodes.length > MAX_NODES;
  function save() {
    let doc = app.snapshot();
    for (const i of picked) doc = { ...doc, ...append(doc, "variant", options[i], s.activeId) };
    if (picked.length === 2) doc.mateId = doc.nodes.at(-2)!.id;
    app.action({ ...doc, playing: false });
    close();
  }
  return (
    <>
      <div className={css.row}>
        <label>
          Grid{" "}
          <select
            value={count}
            onChange={(e) => {
              pick([]);
              setCount(+e.target.value);
            }}
          >
            <option value={9}>3 × 3</option>
            <option value={16}>4 × 4</option>
          </select>
        </label>
        <label>
          Intensity{" "}
          <input
            type="range"
            min="0"
            max="1"
            step=".01"
            value={amount}
            onChange={(e) => {
              pick([]);
              setAmount(+e.target.value);
            }}
          />
          {Math.round(100 * amount)}%
        </label>
        <label>
          Grid seed{" "}
          <input
            type="number"
            value={seed}
            onChange={(e) => {
              pick([]);
              setSeed(+e.target.value >>> 0);
            }}
          />
        </label>
        <button
          onClick={() => {
            pick([]);
            setSeed(randomSeed());
          }}
        >
          Regenerate
        </button>
      </div>
      <div
        className={css.grid}
        style={{ gridTemplateColumns: "repeat(" + Math.sqrt(count) + ",minmax(0,1fr))" }}
      >
        {options.map((params, i) => (
          <button
            key={i}
            aria-label={"Variant " + (i + 1)}
            aria-pressed={picked.includes(i)}
            onClick={() => pick(picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i])}
          >
            <Preview glyph={{ ...s, params }} time={0} />
            <small>{String(i + 1).padStart(2, "0")}</small>
          </button>
        ))}
      </div>
      <div className={css.row}>
        <span>
          {tooMany ? "Lineage limit exceeded." : s.locks.length + " locked · Pick two to prepare a breed."}
        </span>
        <button disabled={!picked.length || tooMany} className={css.primary} onClick={save}>
          Save selected ({picked.length})
        </button>
      </div>
    </>
  );
}
export function Project({ app, close }: Props) {
  const [pending, setPending] = useState<LabDocument | null>(null),
    [error, setError] = useState("");
  const save = (suffix: string) =>
    app.downloadBlob(
      new Blob([serialized(app.state)], { type: "application/json" }),
      "glyphs-" + suffix + ".json",
    );
  async function read(file?: File) {
    setPending(null);
    setError("");
    if (!file) return;
    try {
      const d = file.size <= MAX_DOCUMENT_LENGTH * 4 ? parseDocument(await file.text()) : null;
      if (!d) throw Error();
      setPending(d);
    } catch {
      setError("Cannot open this project. Check its size, version and lineage. Your draft is unchanged.");
    }
  }
  return (
    <>
      <p>
        Save the working draft, lineage, alphabet settings and keyframes. Uploaded fonts stay on this device.
      </p>
      <div className={css.row}>
        <button onClick={() => save("project")}>Download JSON</button>
        <label>
          Open JSON{" "}
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => void read(e.target.files?.[0])}
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {pending && (
        <>
          <div className={css.row}>
            <Preview glyph={pending} />
            <p>
              {pending.char} · {pending.mode} · {pending.nodes.length} nodes
            </p>
          </div>
          <p>
            Replacing this project also updates your synced gallery. A backup of your current project will
            download first.
          </p>
          <button
            className={css.primary}
            disabled={!!app.state.conflict || app.state.cloud === "loading"}
            onClick={() => {
              save("backup-" + Date.now());
              app.action({ ...pending, playing: false });
              close();
            }}
          >
            Back up and replace
          </button>
        </>
      )}
    </>
  );
}
