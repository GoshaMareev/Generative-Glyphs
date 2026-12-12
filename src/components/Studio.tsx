import { Explore } from "./Explore";
import { Alphabet } from "./Alphabet";
import { request } from "../auth";
import { preferences } from "../state/preferences";
import { cloudFace, savedFonts, upload, type FontReference } from "../engine/fonts";
import { Timeline } from "./Timeline";
import { Project, Variations } from "./Evolution";
import { useReducer, useRef, useEffect, useState, type ReactNode } from "react";
import type App from "../App";
import { MODE_LIST, PRESETS, THEMES, type Mode } from "../glyph-core";
import { genes } from "../lab-document";
import { nodeGlyph, render } from "../engine/renderer";
import { paint } from "../engine/geometry";
import { Inspector } from "./Inspector";
import { Canvas, Preview, resetCache } from "./Canvas";
import { ExportPanel } from "./Export";
import { Lineage } from "./Lineage";
import css from "./studio.module.css";
import { Account, SignIn, Settings, type AccountPanel } from "./Account";
import { Projects } from "./Projects";
type Panel =
  "Explore" | AccountPanel | "Export" | "Compare" | "Help" | "Project" | "Variations" | "Timeline" | null;
type UI = {
  view: "Lab" | "Gallery" | "Alphabet";
  panel: Panel;
  focus: boolean;
  sheet: "Style" | "Adjust" | "Tree" | null;
};
const initial: UI = { view: "Lab", panel: null, focus: false, sheet: null };
function Dialog({ name, close, children }: { name: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={name}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <article>
        <header>
          <h2>{name}</h2>
          <button aria-label="Close" onClick={close}>
            ×
          </button>
        </header>
        {children}
      </article>
    </dialog>
  );
}
function Compare({ app }: { app: App }) {
  const s = app.state;
  const a = s.nodes.find((n) => n.id === s.activeId)!,
    b = s.nodes.find((n) => n.id === s.mateId)!;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const els = ref.current!.querySelectorAll("canvas");
    let id = 0;
    const tick = () => {
      [a, b].forEach((node, i) =>
        paint(els[i].getContext("2d")!, render(nodeGlyph(s, node), app.t), 512, null),
      );
      if (!s.frozen) id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [s, a, b, app]);
  return (
    <>
      <div ref={ref} className={css.compare}>
        {[a, b].map((n) => (
          <div key={n.id}>
            <canvas width="512" height="512" />
            {n.label || n.char} · {n.mode} · {n.font}
          </div>
        ))}
      </div>
      {genes
        .filter((k) => a.params[k] !== b.params[k])
        .map((k) => (
          <div className={css.row} key={k}>
            {k}
            <span>
              {a.params[k].toFixed(2)} → {b.params[k].toFixed(2)}
            </span>
          </div>
        ))}
    </>
  );
}
function Gallery({ app, back }: { app: App; back: () => void }) {
  const [filter, set] = useState("all");
  const s = app.state;
  return (
    <section className={css.gallery}>
      <header>
        <h2>Gallery</h2>
        <select aria-label="Filter" value={filter} onChange={(e) => set(e.target.value)}>
          <option value="all">All renderers</option>
          {MODE_LIST.map((m) => (
            <option key={m.m} value={m.m}>
              {m.t}
            </option>
          ))}
        </select>
      </header>
      <div className={css.cards}>
        {s.nodes
          .filter((n) => n.favorite && (filter === "all" || filter === n.mode))
          .map((n) => (
            <button
              key={n.id}
              onClick={() => {
                app.selectNode(n.id);
                back();
              }}
            >
              <Preview glyph={nodeGlyph(s, n)} />★ {n.label || n.kind}
            </button>
          ))}
        {PRESETS.filter((p) => filter === "all" || filter === p.mode).map((p) => (
          <button
            key={p.name}
            onClick={() => {
              app.loadPreset(p, false);
              back();
            }}
          >
            <Preview glyph={{ ...s, ...p }} />
            {p.name} · {p.mode}
          </button>
        ))}
      </div>
    </section>
  );
}
export function Studio({ app }: { app: App }) {
  const [ui, update] = useReducer((v: UI, patch: Partial<UI>) => ({ ...v, ...patch }), initial);
  const s = app.state,
    theme = THEMES[s.theme];
  const [fonts, setFonts] = useState<FontReference[]>([]);
  const [ready, setReady] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let live = true;
    const owner = app.target.account;
    if (!app.state.sharing)
      void preferences(owner)
        .then((p) => {
          if (live) app.patch({ frozen: !!p.freeze || app.state.frozen, exportRes: p.res || "1k" });
        })
        .catch(() => {});
    const refresh = () =>
      void savedFonts()
        .then(async (list) => {
          if (!owner || !live) return list;
          const remote = await request<FontReference[]>(owner, "/api/fonts").catch(() => []);
          const loaded = await Promise.allSettled(
            remote.filter((f) => !list.some((x) => x.id === f.id)).map((f) => cloudFace(owner, f)),
          );
          return [...list, ...loaded.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))];
        })
        .then((list) => {
          if (live) {
            setFonts(list);
            resetCache();
          }
        })
        .catch(() => {})
        .finally(() => {
          if (live) setReady(true);
        });
    refresh();
    window.addEventListener("gg-fonts", refresh);
    return () => {
      live = false;
      window.removeEventListener("gg-fonts", refresh);
    };
  }, [app]);
  const missing = ready && s.font.startsWith("local-") && !fonts.some((f) => f.id === s.font);
  async function addFont(f: File) {
    try {
      const font = await upload(f);
      setFonts((prev) => [...prev.filter((x) => x.id !== font.id), font]);
      resetCache();
      if (!s.sharing) app.patch({ font: font.id, playing: false });
      else if (s.font !== font.id) app.patch({ notice: "This file does not match the shared font." });
    } catch (e) {
      app.patch({ notice: e instanceof Error ? e.message : "Unable to load font." });
    }
  }
  const [ratio, setRatio] = useState(0.5);
  const open = (panel: Panel) => update({ panel });
  const close = () => {
    if (!s.exporting) open(null);
  };
  const toggle = () => app.patch({ theme: s.theme === "light" ? "dark" : "light" });
  const mode = (m: Mode) => app.patch({ mode: m, playing: false });
  useEffect(() => {
    let live = true;
    const loaded = () => {
      if (live) resetCache();
    };
    document.fonts.addEventListener("loadingdone", loaded);
    const load = async () => {
      if (["Cabinet Grotesk", "General Sans"].includes(s.font) && !document.querySelector("#fontshare")) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.id = "fontshare";
        link.href =
          "https://api.fontshare.com/v2/css?f[]=general-sans@700&f[]=cabinet-grotesk@700&display=swap";
        await new Promise<void>((resolve) => {
          link.onload = link.onerror = () => resolve();
          document.head.appendChild(link);
        });
      }
      await Promise.allSettled([
        document.fonts.load('700 100px "' + s.font + '"', s.char),
        document.fonts.load('700 100px "Noto Sans Variable"', "ЖA"),
      ]);
      if (live) resetCache();
    };
    void load();
    return () => {
      live = false;
      document.fonts.removeEventListener("loadingdone", loaded);
    };
  }, [s.font, s.char]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (ui.panel || e.defaultPrevented || e.altKey || e.isComposing) return;
      const el = e.target as HTMLElement;
      if (el.matches("textarea,select,input:not([type=range]),[contenteditable=true]")) return;
      const key = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (!s.sharing && ["z", "y"].includes(key)) {
          e.preventDefault();
          app.step(e.shiftKey || key === "y" ? 1 : -1);
        }
        return;
      }
      if (key === "escape") update({ focus: false, sheet: null });
      if (key === "f") app.patch({ frozen: !s.frozen });
      if (key === "e" && !missing && ui.view === "Lab") open("Export");
      if (key === "t" && !s.sharing) toggle();
      if (key === "p") update({ focus: !ui.focus });
      if (s.sharing) return;
      if (key === "m" && ui.view === "Lab") app.commit("mutate");
      if (key === "g" || key === "l") update({ view: key === "g" ? "Gallery" : "Lab", focus: false });
      if (/^[1-9]$/.test(key)) mode(MODE_LIST[+key - 1].m);
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  const style = Object.fromEntries(Object.entries(theme).map(([k, v]) => ["--" + k, v]));
  const lab = ui.view === "Lab",
    focus = ui.focus || s.sharing;
  const notice = s.notice || (s.storageError ? "Local save failed. Download a project backup." : "");
  return (
    <main className={css.studio} style={style} data-focus={focus} data-sheet={ui.sheet || ""}>
      <input
        ref={file}
        type="file"
        hidden
        accept=".otf,.ttf,.woff,.woff2"
        aria-label="Upload typeface"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void addFont(f);
          e.target.value = "";
        }}
      />
      <header className={css.top}>
        <div className={css.brand}>
          <b>&amp;</b>
          <div>
            Generative Glyphs
            {s.sharing ? (
              <small>Type Lab · Hybrid</small>
            ) : (
              <button
                className={css.library}
                onClick={() => open("My Projects")}
                title={s.projectName}
                aria-label="My Projects"
              >
                My Projects <span> / {s.projectName}</span> ⌄
              </button>
            )}
          </div>
        </div>
        {!s.sharing && (
          <nav>
            {(["Lab", "Gallery", "Alphabet"] as const).map((view) => (
              <button
                key={view}
                aria-pressed={ui.view === view}
                onClick={() => update({ view, focus: false, sheet: null })}
              >
                {view}
              </button>
            ))}
            <button onClick={() => open("Explore")}>Explore</button>
          </nav>
        )}
        <div className={css.tools}>
          {lab && (
            <>
              <button onClick={() => app.patch({ frozen: !s.frozen })}>
                {s.frozen ? "▶ Resume" : "Ⅱ Freeze"}
              </button>
              {!s.sharing && (
                <button onClick={() => update({ focus: !ui.focus })}>{focus ? "Exit focus" : "Focus"}</button>
              )}
            </>
          )}
          {!s.sharing && (
            <>
              <button onClick={() => open("Project")}>Project</button>
              <button title="Help" onClick={() => open("Help")}>
                ?
              </button>
              <button aria-label="Toggle theme" onClick={toggle}>
                {s.theme === "dark" ? "☀" : "◐"}
              </button>
            </>
          )}
          {ui.view !== "Alphabet" && (
            <button className={css.primary} disabled={missing} onClick={() => open("Export")}>
              Export ↗
            </button>
          )}
          {!s.sharing && <Account app={app} open={open} />}
        </div>
      </header>
      {missing && (
        <div className={css.banner}>
          This typeface is missing. Preview uses a fallback.
          <button onClick={() => file.current?.click()}>Reconnect font</button>
        </div>
      )}
      {s.sharing && (
        <div className={css.banner}>
          <span>Shared glyph</span>
          <button onClick={() => app.exitShare(false)}>Return to lab</button>
          <button
            disabled={!!s.conflict || ["loading", "error"].includes(s.cloud)}
            onClick={() => app.exitShare(true)}
          >
            Save to my gallery
          </button>
        </div>
      )}
      {s.conflict && (
        <div className={css.banner} role="alert">
          {s.conflict === "cloud"
            ? "Local and cloud projects differ."
            : s.conflict === "tab"
              ? "Another tab changed this project."
              : "Unreadable local project. Autosave stopped."}
          {s.conflict !== "invalid" && (
            <button onClick={() => app.resolve(true)}>
              {s.conflict === "cloud" ? "Use cloud" : "Load other tab"}
            </button>
          )}
          <button onClick={() => app.resolve(false)}>
            {s.conflict === "invalid" ? "Replace invalid data" : "Keep this project"}
          </button>
        </div>
      )}
      {s.cloud === "error" && (
        <div className={css.banner}>
          Sync failed<button onClick={() => void app.load()}>Retry sync</button>
        </div>
      )}
      {lab ? (
        <>
          <div className={css.workspace}>
            {!focus && (
              <aside className={css.modes}>
                <small>00 · Renderer</small>
                {MODE_LIST.map((m, i) => (
                  <button key={m.m} aria-pressed={s.mode === m.m} onClick={() => mode(m.m)}>
                    <Preview glyph={{ ...s, mode: m.m }} />
                    <span>
                      {m.t}
                      <small>{m.d}</small>
                    </span>
                    <small>{i < 9 ? i + 1 : ""}</small>
                  </button>
                ))}
                <div className={css.account}>
                  <small>{s.user ? "Cloud · " + (s.cloud || "connected") : "Guest · This browser"}</small>
                  <button onClick={() => open("My Projects")}>{s.projectName} ↗</button>
                </div>
              </aside>
            )}
            <Canvas app={app} />
            {!focus && <Inspector app={app} fonts={fonts} upload={() => file.current?.click()} />}
          </div>
          {!focus && (
            <>
              <section className={css.actions}>
                <button className={css.mutate} onClick={() => app.commit("mutate")}>
                  ✳ Mutate
                </button>
                <select
                  aria-label="Mutation"
                  value={s.mut}
                  onChange={(e) => app.patch({ mut: e.target.value })}
                >
                  {["random", "soften", "sharpen", "grow", "erode", "distort", "pulse"].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                <button onClick={() => open("Variations")}>Variations</button>
                <button onClick={() => app.commit("fork")}>⑂ Fork</button>
                <button
                  title="Select a mate using ◇"
                  disabled={!s.activeId || !s.mateId}
                  onClick={() => app.commit("breed", ratio)}
                >
                  ◇ Breed
                </button>
                {s.mateId && (
                  <label>
                    Mix{" "}
                    <input
                      type="range"
                      aria-label="Mate weight"
                      min="0"
                      max="1"
                      step=".01"
                      value={ratio}
                      onChange={(e) => setRatio(+e.target.value)}
                    />
                    {Math.round(ratio * 100)}%
                  </label>
                )}
                <button onClick={() => (s.playing ? app.patch({ playing: false }) : open("Timeline"))}>
                  {s.playing ? "Stop timeline" : "Timeline"}
                </button>
                <button title="Undo" aria-label="Undo" onClick={() => app.undo()}>
                  ↶
                </button>
                <button
                  title="Redo"
                  aria-label="Redo"
                  disabled={!app.history.canRedo}
                  onClick={() => app.redo()}
                >
                  ↷
                </button>
              </section>
              <Lineage app={app} compare={() => open("Compare")} />
              <div className={css.mobile}>
                {(["Style", "Adjust", "Tree"] as const).map((sheet) => (
                  <button
                    key={sheet}
                    aria-pressed={ui.sheet === sheet}
                    onClick={() => update({ sheet: ui.sheet === sheet ? null : sheet })}
                  >
                    {sheet}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      ) : ui.view === "Alphabet" ? (
        <Alphabet app={app} missingFont={missing} />
      ) : (
        <Gallery app={app} back={() => update({ view: "Lab" })} />
      )}
      {ui.panel && (
        <Dialog name={ui.panel} close={close}>
          {ui.panel === "Explore" && <Explore app={app} />}
          {ui.panel === "Sign in" && <SignIn app={app} close={close} />}
          {ui.panel === "Account settings" && s.user && <Settings app={app} close={close} />}
          {ui.panel === "My Projects" && <Projects app={app} close={close} />}
          {ui.panel === "Timeline" && <Timeline app={app} close={close} />}
          {ui.panel === "Variations" && <Variations app={app} close={close} />}
          {ui.panel === "Project" && <Project app={app} close={close} />}
          {ui.panel === "Export" && <ExportPanel app={app} />}
          {ui.panel === "Compare" && <Compare app={app} />}
          {ui.panel === "Help" && (
            <>
              <h3>Start with a letter</h3>
              <p>
                Choose a renderer and adjust the sliders. Locks keep values fixed during Mutate, Variations
                and Breed. Unlock a parameter to edit it or double-click to reset it.
              </p>
              <p>
                Fork saves a snapshot. Select ◇ on another node to compare or breed. Drag a node to change its
                parent. Double-click to rename.
              </p>
              <p>
                1–9 Renderers · M Mutate · F Freeze · P Focus · E Export · T Theme · G Gallery · L Lab ·
                Ctrl/⌘ Z Undo · Shift Ctrl/⌘ Z Redo
              </p>
            </>
          )}
          {notice && <p role="status">{notice}</p>}
        </Dialog>
      )}
      {notice && !ui.panel && (
        <button
          className={css.toast}
          role="status"
          onClick={() => app.patch({ notice: "", storageError: false })}
        >
          {notice} ×
        </button>
      )}
    </main>
  );
}
