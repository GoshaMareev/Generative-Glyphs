import { useEffect, useState } from "react";
import type App from "../App";
import { request, createProject, fetchGallery, listProjects } from "../auth";
import { guestList, keyFor, createGuest } from "../state/library";
import { readLocal } from "../state/document";
import { preferences, savePreferences } from "../state/preferences";
import { normalizeDocument, parseDocument, type GlyphSettings } from "../lab-document";
import { nodeGlyph } from "../engine/renderer";
import { savedFonts, syncFont, removeLocalFont, type FontReference } from "../engine/fonts";
import { Preview } from "./Canvas";
import css from "./library.module.css";
type Props = { app: App; close: () => void };
export function PreferencesPanel({ app }: Props) {
  const owner = app.target.account;
  const [freeze, set] = useState(false),
    [res, size] = useState("1k"),
    [status, tell] = useState("");
  useEffect(() => {
    void preferences(owner)
      .then((p) => {
        set(!!p.freeze);
        size(p.res || "1k");
      })
      .catch(() => tell("Preferences unavailable"));
  }, [owner]);
  return (
    <div className={css.form}>
      <label>
        <input type="checkbox" checked={freeze} onChange={(e) => set(e.target.checked)} /> Start with motion
        paused
      </label>
      <label>
        Default PNG size{" "}
        <select value={res} onChange={(e) => size(e.target.value)}>
          {["512", "1k", "2k", "4k"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <button
        className={css.solid}
        onClick={() =>
          void savePreferences(owner, { freeze, res })
            .then(() => {
              app.patch({ frozen: freeze, exportRes: res });
              tell("Saved");
            })
            .catch(() => tell("Unable to save preferences"))
        }
      >
        Save preferences
      </button>
      {status}
    </div>
  );
}
export function Fonts({ app }: Props) {
  const owner = app.target.account;
  const [local, list] = useState<FontReference[]>([]),
    [cloud, synced] = useState<FontReference[]>([]),
    [consent, agree] = useState(false),
    [status, tell] = useState(""),
    [busy, set] = useState(false);
  async function update(fn: () => Promise<unknown>) {
    set(true);
    tell("");
    try {
      await fn();
      list(await savedFonts());
      if (owner) synced(await request(owner, "/api/fonts"));
      window.dispatchEvent(new Event("gg-fonts"));
    } catch (e) {
      tell((e as Error).message);
    } finally {
      set(false);
      agree(false);
    }
  }
  useEffect(() => {
    void savedFonts()
      .then(list)
      .catch(() => tell("Local fonts unavailable"));
    if (owner)
      void request<FontReference[]>(owner, "/api/fonts")
        .then(synced)
        .catch(() => tell("Cloud fonts unavailable"));
  }, [owner]);
  return (
    <div className={css.form}>
      <p>
        Uploaded typefaces stay on this device until you sync them. Use + Upload typeface in the inspector to
        add one.
      </p>
      {owner && (
        <label>
          <input type="checkbox" checked={consent} onChange={(e) => agree(e.target.checked)} /> I have
          permission to store this font privately in the cloud. Limit 100 MB per account.
        </label>
      )}
      {local.map((f) => (
        <div key={f.id} className={css.line}>
          <strong>{f.name}</strong>
          {owner && !cloud.some((c) => c.id === f.id) && (
            <button disabled={!consent || busy} onClick={() => void update(() => syncFont(owner, f.id))}>
              Sync privately
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => {
              if (confirm("Remove the device copy of " + f.name + "?"))
                void update(() => removeLocalFont(f.id));
            }}
          >
            Remove local
          </button>
        </div>
      ))}
      {cloud.map((f) => (
        <div key={f.id} className={css.line}>
          <strong>{f.name} · Cloud</strong>
          <button
            disabled={busy}
            onClick={() => {
              if (confirm("Delete the cloud copy of " + f.name + "?"))
                void update(() => request(owner, "/api/fonts/" + f.id, "DELETE"));
            }}
          >
            Remove cloud
          </button>
        </div>
      ))}
      {status}
    </div>
  );
}
type Version = { created: number; revision: number; doc?: unknown };
export function Versions({ app }: Props) {
  const owner = app.target.account,
    path = "/api/projects/" + app.project + "/versions",
    key = "gg.versions." + app.project;
  const [rows, list] = useState<Version[]>([]),
    [status, tell] = useState(""),
    [busy, set] = useState(false);
  useEffect(() => {
    if (owner)
      void request<Version[]>(owner, path)
        .then(list)
        .catch(() => tell("History unavailable"));
    else list(JSON.parse(readLocal(key) || "[]"));
  }, [owner, path, key]);
  async function run(row?: Version) {
    set(true);
    tell("");
    try {
      await app.flush();
      if (row) {
        const doc = normalizeDocument(owner ? await request(owner, path + "/" + row.revision) : row.doc);
        if (!doc) throw Error("Cannot read this version");
        const name = app.state.projectName.slice(0, 50) + " · restored";
        const id = owner ? (await createProject(owner, name, doc, app.project)).id : createGuest(name, doc);
        app.props.switchProject?.(id, name, app.state.user);
      } else if (owner) {
        await request(owner, path, "POST");
        list(await request(owner, path));
        tell("Version saved");
      } else {
        const next = [{ created: Date.now(), revision: Date.now(), doc: app.snapshot() }, ...rows].slice(
          0,
          10,
        );
        localStorage.setItem(key, JSON.stringify(next));
        list(next);
      }
    } catch (e) {
      tell((e as Error).message);
    } finally {
      set(false);
    }
  }
  return (
    <div className={css.form}>
      <p>
        {app.state.projectName} ·{" "}
        {owner
          ? "Last 20 versions, including automatic checkpoints before edits at five-minute intervals."
          : "Last 10 manual snapshots in this browser."}
      </p>
      <button disabled={busy} className={css.solid} onClick={() => void run()}>
        Save version
      </button>
      {status}
      {rows.map((r) => (
        <div className={css.line} key={r.revision}>
          <span>{new Date(r.created).toLocaleString()}</span>
          <button disabled={busy} onClick={() => void run(r)}>
            Restore as copy
          </button>
        </div>
      ))}
    </div>
  );
}
type Star = { title: string; glyph: GlyphSettings };
export function Stars({ app, close }: Props) {
  const owner = app.target.account;
  const [rows, list] = useState<Star[]>([]),
    [status, tell] = useState("Loading favorites…");
  useEffect(() => {
    let live = true;
    async function load() {
      await app.flush();
      const items = owner ? await listProjects(owner) : guestList();
      const stars: Star[] = [];
      for (const p of items) {
        if (!live) return;
        const remote = owner ? await fetchGallery({ account: owner, project: p.id }) : null;
        const doc = remote
          ? remote.ok && normalizeDocument(remote.gallery)
          : parseDocument(readLocal(keyFor(p.id)));
        if (!doc) throw Error();
        for (const n of doc.nodes)
          if (n.favorite)
            stars.push({ title: p.name + " · " + (n.label || n.char), glyph: nodeGlyph(doc, n) });
      }
      if (live) {
        list(stars);
        tell(
          stars.length
            ? "Select a favorite to load its settings here."
            : "Star a lineage node to see it here.",
        );
      }
    }
    void load().catch(() => tell("Could not load favorites."));
    return () => {
      live = false;
    };
  }, [app, owner]);
  return (
    <>
      <p>{status}</p>
      <div className={css.grid}>
        {rows.map((r, i) => (
          <button
            key={i}
            onClick={() => {
              app.action({ ...r.glyph, activeId: null, playing: false });
              close();
            }}
          >
            <Preview glyph={r.glyph} />
            {r.title}
          </button>
        ))}
      </div>
    </>
  );
}
