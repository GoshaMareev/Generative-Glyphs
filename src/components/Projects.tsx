import { useState, useEffect } from "react";
import type App from "../App";
import { createProject, fetchGallery, listProjects, request, type ProjectInfo } from "../auth";
import { THEMES } from "../glyph-core";
import { normalizeDocument, parseDocument } from "../lab-document";
import { readLocal } from "../state/document";
import { createGuest, deleteGuest, fresh, guestList, keyFor, renameGuest } from "../state/library";
import { Preview } from "./Canvas";
import css from "./library.module.css";
type Edit = { action: "Create" | "Rename" | "Duplicate" | "Delete"; source?: ProjectInfo };
export function Projects({ app, close }: { app: App; close: () => void }) {
  const owner = app.target.account;
  const [items, setItems] = useState<ProjectInfo[]>([]);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [reload, refresh] = useState(0);
  const [query, search] = useState("");
  const [selected, select] = useState("");
  useEffect(() => {
    let live = true;
    async function load() {
      setBusy(true);
      setError("");
      await app.flush();
      const data = owner ? await listProjects(owner) : guestList();
      if (live) setItems(data.sort((a, b) => b.updated - a.updated));
    }
    void load()
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [app, owner, reload]);
  function begin(action: Edit["action"], source?: ProjectInfo) {
    select("");
    setError("");
    setEdit({ action, source });
    setName(source ? (action === "Duplicate" ? source.name.slice(0, 59) + " copy" : source.name) : "");
  }
  function open(id: string, title: string) {
    if (id === app.project) close();
    else app.props.switchProject?.(id, title, app.state.user);
  }
  async function apply() {
    if (!edit || busy) return;
    const { action, source } = edit;
    const title = name.trim();
    setBusy(true);
    setError("");
    try {
      await app.flush();
      if (source && action === "Rename") {
        if (owner) await request(owner, "/api/projects/" + source.id, "PATCH", { name: title });
        else renameGuest(source.id, title);
        if (source.id === app.project) app.patch({ projectName: title });
        setEdit(null);
        refresh((v) => v + 1);
      } else if (source && action === "Delete") {
        if (owner)
          await request(owner, "/api/projects/" + source.id, "DELETE", undefined, String(source.revision));
        else deleteGuest(source.id);
        setEdit(null);
        refresh((v) => v + 1);
      } else {
        let doc = fresh();
        if (source) {
          const remote = owner ? await fetchGallery({ account: owner, project: source.id }) : null;
          const original = remote
            ? remote.ok && normalizeDocument(remote.gallery)
            : parseDocument(readLocal(keyFor(source.id)));
          if (!original) throw Error("Cannot open the original project.");
          doc = original;
        }
        const id = owner ? (await createProject(owner, title, doc)).id : createGuest(title, doc);
        open(id, title);
      }
    } catch (e) {
      setError(
        (e as Error).message === "conflict"
          ? "This project changed. Reload the list before deleting it."
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  const shown = items.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <>
      <div className={css.line}>
        <small>
          {owner ? "Cloud" : "This browser"} · {items.length}
        </small>
        {items.length > 4 && (
          <input
            type="search"
            aria-label="Find project"
            placeholder="Find project"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        )}
        <button className={css.solid} disabled={busy} onClick={() => begin("Create")}>
          ＋ New project
        </button>
      </div>
      {edit && (
        <form
          className={css.edit}
          onSubmit={(e) => {
            e.preventDefault();
            void apply();
          }}
        >
          {edit.action === "Delete" ? (
            <p>Delete “{edit.source?.name}” permanently?</p>
          ) : (
            <input
              autoFocus
              aria-label="Project name"
              placeholder="Project name"
              value={name}
              maxLength={64}
              onChange={(e) => setName(e.target.value)}
            />
          )}
          <button type="button" onClick={() => setEdit(null)}>
            Cancel
          </button>
          <button
            className={edit.action === "Delete" ? css.danger : css.solid}
            disabled={!name.trim() || busy}
          >
            {edit.action}
          </button>
        </form>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            onClick={() => {
              setEdit(null);
              refresh((v) => v + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
      {busy && <p role="status">Updating projects…</p>}
      {!busy && !error && !shown.length && <p>No matching projects.</p>}
      <div className={css.grid}>
        {shown.map((p) => {
          const active = p.id === app.project;
          return (
            <section key={p.id} className={css.card} data-active={active}>
              <button
                className={css.art}
                style={{ background: THEMES[p.preview.theme].stage }}
                aria-label={"Open " + p.name}
                disabled={busy}
                onClick={() => open(p.id, p.name)}
              >
                <Preview glyph={p.preview} />
                <small style={{ color: THEMES[p.preview.theme].ink }}>{p.preview.mode}</small>
              </button>
              <div className={css.meta}>
                <div>
                  <strong title={p.name}>{p.name}</strong>
                  <span>
                    {active ? "Current · " : ""}
                    {p.updated
                      ? new Date(p.updated).toLocaleDateString(undefined, {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })
                      : "Local draft"}
                  </span>
                </div>
                <button
                  aria-label={"Manage " + p.name}
                  aria-expanded={selected === p.id}
                  onClick={() => select(selected === p.id ? "" : p.id)}
                >
                  •••
                </button>
              </div>
              {selected === p.id && (
                <div className={css.options}>
                  <button onClick={() => begin("Rename", p)}>Rename</button>
                  <button onClick={() => begin("Duplicate", p)}>Duplicate</button>
                  {!active && (
                    <button className={css.danger} onClick={() => begin("Delete", p)}>
                      Delete…
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      {!owner && (
        <p>Guest projects stay in this browser. Download a JSON backup before clearing site data.</p>
      )}
    </>
  );
}
