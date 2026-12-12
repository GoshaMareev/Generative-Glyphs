import { useState, useEffect } from "react";
import type App from "../App";
import { createProject, fetchGallery, listProjects, request, type ProjectInfo } from "../auth";
import { guestMeta } from "../state/library";
import { Stars, Versions, Fonts, PreferencesPanel } from "./LibraryTools";
import { THEMES } from "../glyph-core";
import { normalizeDocument, parseDocument } from "../lab-document";
import { readLocal } from "../state/document";
import { createGuest, deleteGuest, fresh, guestList, keyFor, renameGuest } from "../state/library";
import { Preview } from "./Canvas";
import css from "./library.module.css";
type Edit = {
  action: "Create" | "Rename" | "Duplicate" | "Organize" | "Delete" | "Purge";
  source?: ProjectInfo;
};
export function Projects({ app, close }: { app: App; close: () => void }) {
  const [tab, show] = useState("Recent"),
    [folder, filter] = useState(""),
    [sort, order] = useState("Recent"),
    [dir, move] = useState(""),
    [tags, tag] = useState("");
  const trash = tab === "Trash";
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
      const data = owner
        ? trash
          ? await request<ProjectInfo[]>(owner, "/api/projects?trash=1")
          : await listProjects(owner)
        : guestList(trash);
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
  }, [app, owner, reload, trash]);
  function begin(action: Edit["action"], source?: ProjectInfo) {
    select("");
    setError("");
    move(source?.folder || "");
    tag(source?.tags || "");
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
      if (source && action === "Organize") {
        const meta = { folder: dir.trim(), tags: tags.trim() };
        if (owner) await request(owner, "/api/projects/" + source.id, "PATCH", meta);
        else guestMeta(source.id, meta);
        setEdit(null);
        refresh((v) => v + 1);
      } else if (source && action === "Rename") {
        if (owner) await request(owner, "/api/projects/" + source.id, "PATCH", { name: title });
        else renameGuest(source.id, title);
        if (source.id === app.project) app.patch({ projectName: title });
        setEdit(null);
        refresh((v) => v + 1);
      } else if (source && (action === "Delete" || action === "Purge")) {
        if (owner)
          await request(
            owner,
            "/api/projects/" + source.id + (trash ? "?purge=1" : ""),
            "DELETE",
            undefined,
            String(source.revision),
          );
        else if (trash) deleteGuest(source.id);
        else guestMeta(source.id, { trashed: 1 });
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
        const id = owner ? (await createProject(owner, title, doc, source?.id)).id : createGuest(title, doc);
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
  const shown = items
    .filter(
      (p) =>
        (!folder || p.folder === folder) &&
        [p.name, p.tags, p.folder, p.preview.mode]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Renderer"
          ? a.preview.mode.localeCompare(b.preview.mode)
          : b.updated - a.updated,
    );
  const props = { app, close };
  const tabs = (
    <div className={css.tabs}>
      {["Recent", "Favorites", "My Fonts", "Versions", "Preferences", "Trash"].map((t) => (
        <button
          key={t}
          aria-pressed={tab === t}
          onClick={() => {
            show(t);
            setEdit(null);
            select("");
            filter("");
            search("");
            setItems([]);
            refresh((v) => v + 1);
          }}
        >
          {t}
        </button>
      ))}
    </div>
  );
  if (!trash && tab !== "Recent")
    return (
      <>
        {tabs}
        {tab === "Favorites" ? (
          <Stars {...props} />
        ) : tab === "Versions" ? (
          <Versions {...props} />
        ) : tab === "My Fonts" ? (
          <Fonts {...props} />
        ) : (
          <PreferencesPanel {...props} />
        )}
      </>
    );
  async function restore(id: string) {
    try {
      if (owner) await request(owner, "/api/projects/" + id, "PATCH", { restore: true });
      else guestMeta(id, { trashed: 0 });
      refresh((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      {tabs}
      <div className={css.line}>
        <select aria-label="Folder" value={folder} onChange={(e) => filter(e.target.value)}>
          <option value="">All folders</option>
          {[...new Set(items.map((p) => p.folder).filter(Boolean))].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select aria-label="Sort projects" value={sort} onChange={(e) => order(e.target.value)}>
          {["Recent", "Name", "Renderer"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <small>
          {owner ? "Cloud" : "This browser"} · {items.length}
        </small>
        {
          <input
            type="search"
            aria-label="Find project"
            placeholder="Name, tag or renderer"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        }
        {!trash && (
          <button className={css.solid} disabled={busy} onClick={() => begin("Create")}>
            ＋ New project
          </button>
        )}
      </div>
      {edit && (
        <form
          className={css.edit}
          onSubmit={(e) => {
            e.preventDefault();
            void apply();
          }}
        >
          {edit.action === "Organize" ? (
            <>
              <input
                aria-label="Folder name"
                placeholder="Folder"
                maxLength={48}
                value={dir}
                onChange={(e) => move(e.target.value)}
              />
              <input
                aria-label="Tags"
                placeholder="Tags, comma separated"
                maxLength={120}
                value={tags}
                onChange={(e) => tag(e.target.value)}
              />
            </>
          ) : edit.action === "Delete" ? (
            <p>Move “{edit.source?.name}” to Trash?</p>
          ) : edit.action === "Purge" ? (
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
            className={["Delete", "Purge"].includes(edit.action) ? css.danger : css.solid}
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
                disabled={busy || trash}
                onClick={() => open(p.id, p.name)}
              >
                <Preview glyph={p.preview} />
                <small style={{ color: THEMES[p.preview.theme].ink }}>{p.preview.mode}</small>
              </button>
              <div className={css.meta}>
                <div>
                  <strong title={p.name}>{p.name}</strong>
                  {(p.folder || p.tags) && <small>{[p.folder, p.tags].filter(Boolean).join(" · ")}</small>}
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
                  {trash ? (
                    <>
                      <button onClick={() => void restore(p.id)}>Restore</button>
                      <button className={css.danger} onClick={() => begin("Purge", p)}>
                        Delete forever…
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => begin("Organize", p)}>Organize</button>
                      <button onClick={() => begin("Rename", p)}>Rename</button>
                      <button onClick={() => begin("Duplicate", p)}>Duplicate</button>
                      {!active && (
                        <button className={css.danger} onClick={() => begin("Delete", p)}>
                          Delete…
                        </button>
                      )}
                    </>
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
