import { useEffect, useRef, useState } from "react";
import type App from "../App";
import { request } from "../auth";
import { MODE_LIST, THEMES } from "../glyph-core";
import type { GlyphSettings } from "../lab-document";
import { render } from "../engine/renderer";
import { paint } from "../engine/geometry";
import { Preview } from "./Canvas";
import css from "./library.module.css";
type Work = {
  id: string;
  handle: string;
  avatar: string;
  bio: string;
  link: string;
  title: string;
  glyph: GlyphSettings;
  credit: string;
  parent: string;
  hearts: number;
  liked: number;
  remix: number;
  mine: number;
  hidden: number;
  featured: number;
  animated: number;
  reasons: string;
  collection: string;
};
type Profile = { handle: string; bio: string; link: string; avatar: boolean; visible: boolean };
const blank = { handle: "", bio: "", link: "", avatar: false, visible: false };
type Results = { items: Work[]; more: boolean };
function Motion({ work }: { work: Work }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [play, toggle] = useState(!!work.animated && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!;
    let id = 0;
    const start = performance.now();
    function draw() {
      paint(
        ctx,
        render(work.glyph, play ? (performance.now() - start) / 1000 : 0.4),
        640,
        THEMES[work.glyph.theme].stage,
      );
      if (play) id = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(id);
  }, [work, play]);
  return (
    <div>
      <canvas ref={ref} width={640} height={640} />
      {!!work.animated && <button onClick={() => toggle(!play)}>{play ? "Pause" : "Play"}</button>}
    </div>
  );
}
export function Explore({ app }: { app: App }) {
  const owner = app.target.account,
    user = app.state.user,
    staff = user?.role === "admin" || !!user?.moderator;
  const [view, tab] = useState("Latest"),
    [query, search] = useState(""),
    [mode, filter] = useState(""),
    [by, author] = useState(""),
    [collection, group] = useState(""),
    [id, find] = useState("");
  const [data, set] = useState<Results>({ items: [], more: false }),
    [page, offset] = useState(0),
    [selected, select] = useState("");
  const [reload, refresh] = useState(0),
    [status, tell] = useState(""),
    [busy, wait] = useState(false),
    [loading, load] = useState(false);
  const [profile, edit] = useState<Profile>(blank),
    [names, list] = useState<string[]>([]),
    [title, name] = useState(""),
    [animated, animate] = useState(true),
    [remix, allow] = useState(false),
    [consent, agree] = useState(false);
  const work = data.items.find((w) => w.id === selected);
  const path = "/api/community";
  const form = ["Profile", "Publish", "Rules"].includes(view);
  function go(v: string, handle = "", parent = "") {
    tab(v);
    author(handle);
    find(parent);
    offset(0);
    group("");
    select("");
    search("");
    filter("");
    tell("");
    agree(false);
  }
  useEffect(() => {
    if (!owner) return;
    let live = true;
    void request<{ profile: Profile | null; names: string[] }>(owner, path)
      .then((r) => {
        if (!live) return;
        if (r.profile) edit({ ...r.profile, visible: !!r.profile.visible, avatar: !!r.profile.avatar });
        list(r.names);
      })
      .catch(() => {
        if (live) tell("Unable to open your profile.");
      });
    return () => {
      live = false;
    };
  }, [owner, reload]);
  useEffect(() => {
    if (form) return;
    let live = true;
    load(true);
    const params = new URLSearchParams({
      view,
      q: query,
      mode,
      by,
      collection,
      id,
      offset: String(page * 24),
    });
    const timer = setTimeout(
      () =>
        void request<Results>(owner, "/api/explore?" + params)
          .then((r) => {
            if (!Array.isArray(r.items)) throw Error();
            if (live) {
              set(r);
              if (id) select(id);
            }
          })
          .catch(() => {
            if (live) {
              set({ items: [], more: false });
              tell("Explore is unavailable. Try again later.");
            }
          })
          .finally(() => {
            if (live) load(false);
          }),
      query ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [owner, view, query, mode, by, collection, id, page, reload, form]);
  async function act(action: string, fields: Record<string, unknown> = {}) {
    if (busy) return;
    wait(true);
    tell("");
    try {
      if (action === "publish" || action === "remix") await app.flush();
      const result = await request<{ id: string; name: string }>(owner, path, "POST", {
        action,
        id: selected,
        ...fields,
        ...(action === "publish" ? { revision: app.revision } : {}),
      });
      if (action === "remix") {
        app.props.switchProject?.(result.id, result.name, user);
        return;
      }
      if (action === "publish") {
        go("Mine");
        name("");
        allow(false);
        tell("Snapshot published.");
      }
      if (action === "profile") tell("Profile saved.");
      if (action === "report") tell("Report submitted.");
      if (["hide", "unpublish", "dismiss", "restore"].includes(action)) select("");
      refresh((v) => v + 1);
    } catch (e) {
      tell((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const views = [
    "Latest",
    "Featured",
    "Trending",
    "Most liked",
    "Animated",
    ...(owner ? ["Collections", "Mine", "Profile"] : []),
    ...(staff ? ["Reports", "Hidden"] : []),
    "Rules",
  ];
  return (
    <>
      <div className={css.tabs}>
        {views.map((v) => (
          <button key={v} aria-pressed={v === view && !by && !id} onClick={() => go(v)}>
            {v}
          </button>
        ))}
        {owner && (
          <button className={css.solid} onClick={() => go("Publish")}>
            Publish…
          </button>
        )}
      </div>
      {status && <p role="status">{status}</p>}
      {view === "Rules" ? (
        <div className={css.form}>
          <h3>Community rules</h3>
          <p>
            Share work you have rights to publish. Respect other artists and credit your sources. No spam,
            harassment, hate, illegal content or personal data. Report violations from the work preview.
          </p>
          <p>
            Public works expose their visual parameters. Allowing remix lets others save and adapt a copy with
            attribution. Removing a publication or hiding a profile removes it from Explore. Existing
            independent copies remain.
          </p>
        </div>
      ) : view === "Profile" ? (
        <form
          className={css.form}
          onSubmit={(e) => {
            e.preventDefault();
            void act("profile", profile);
          }}
        >
          <h3>Public profile</h3>
          <input
            required
            minLength={3}
            maxLength={24}
            pattern="[a-zA-Z0-9_]{3,24}"
            aria-label="Username"
            placeholder="Username"
            value={profile.handle}
            onChange={(e) => edit({ ...profile, handle: e.target.value })}
          />
          <input
            maxLength={180}
            aria-label="Bio"
            placeholder="Short bio"
            value={profile.bio}
            onChange={(e) => edit({ ...profile, bio: e.target.value })}
          />
          <input
            type="url"
            maxLength={240}
            aria-label="Portfolio"
            placeholder="https://your-portfolio.com"
            value={profile.link}
            onChange={(e) => edit({ ...profile, link: e.target.value })}
          />
          <label>
            <input
              type="checkbox"
              checked={profile.avatar}
              onChange={(e) => edit({ ...profile, avatar: e.target.checked })}
            />{" "}
            Show my sign-in avatar
          </label>
          <label>
            <input
              type="checkbox"
              checked={profile.visible}
              onChange={(e) => edit({ ...profile, visible: e.target.checked })}
            />{" "}
            Make profile and published work public
          </label>
          <p>Turning this off hides all publications. Projects are private by default.</p>
          <button disabled={busy} className={css.solid}>
            Save profile
          </button>
        </form>
      ) : view === "Publish" ? (
        <div className={css.detail}>
          <div style={{ background: THEMES[app.state.theme].stage }}>
            <Preview glyph={app.state} />
          </div>
          <div className={css.form}>
            <h3>Publish snapshot</h3>
            {!profile.visible ? (
              <button onClick={() => go("Profile")}>Set up a public profile first →</button>
            ) : app.state.font.startsWith("local-") ? (
              <p>Choose a built-in typeface. Uploaded fonts stay private.</p>
            ) : (
              <>
                <p>
                  Publish this glyph and its visual settings as @{profile.handle}. Project history and
                  timeline stay private.
                </p>
                <input
                  aria-label="Work title"
                  placeholder="Work title"
                  maxLength={64}
                  value={title}
                  onChange={(e) => name(e.target.value)}
                />
                <label>
                  <input type="checkbox" checked={animated} onChange={(e) => animate(e.target.checked)} />{" "}
                  Animated preview
                </label>
                <label>
                  <input type="checkbox" checked={remix} onChange={(e) => allow(e.target.checked)} /> Allow
                  others to remix and keep independent copies
                </label>
                <label>
                  <input type="checkbox" checked={consent} onChange={(e) => agree(e.target.checked)} /> I have
                  the rights to share this work publicly and accept the community rules.
                </label>
                <button
                  disabled={busy || !consent || !title.trim()}
                  className={css.solid}
                  onClick={() => void act("publish", { title, animated, consent, remix, id: app.project })}
                >
                  Publish to Explore
                </button>
              </>
            )}
          </div>
        </div>
      ) : loading ? (
        <p>Loading works…</p>
      ) : work ? (
        <>
          <div className={css.line}>
            <button onClick={() => (id ? go("Latest") : select(""))}>← Back</button>
            {!!work.featured && <small>Featured</small>}
          </div>
          <div className={css.detail}>
            <Motion work={work} />
            <div className={css.form}>
              <h2>{work.title}</h2>
              <div className={css.identity}>
                {work.avatar && <img referrerPolicy="no-referrer" alt="" width="32" src={work.avatar} />}
                <button onClick={() => go("Latest", work.handle)}>@{work.handle} ↗</button>
              </div>
              {work.bio && <p>{work.bio}</p>}
              {work.link && (
                <a href={work.link} target="_blank" rel="noreferrer">
                  Portfolio ↗
                </a>
              )}
              {work.credit && (
                <button onClick={() => go("Latest", "", work.parent)}>Remixed from @{work.credit} ↗</button>
              )}
              <details>
                <summary>
                  {work.glyph.mode} · {work.glyph.font} · Parameters
                </summary>
                <p>
                  Seed {work.glyph.seed} · {work.glyph.duration}s · {work.glyph.loop ? "Loop" : "Free motion"}
                </p>
                {Object.entries(work.glyph.params).map(([k, v]) => (
                  <div key={k} className={css.line}>
                    <span>{k}</span>
                    {v.toFixed(2)}
                  </div>
                ))}
                <p>{Object.values(work.glyph.palette).filter(Boolean).join(" · ") || "Theme palette"}</p>
              </details>
              {work.reasons && <p>Reports · {work.reasons}</p>}
              <div className={css.line}>
                {owner && !work.hidden ? (
                  <>
                    <button
                      disabled={busy}
                      aria-pressed={!!work.liked}
                      onClick={() => void act(work.liked ? "unlike" : "like")}
                    >
                      ♥ {work.hearts}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (work.collection) void act("unsave");
                        else {
                          const name = prompt("Collection name", names[0] || "Inspiration");
                          if (name?.trim()) void act("save", { name });
                        }
                      }}
                    >
                      {work.collection ? "Remove from " + work.collection : "Save to collection"}
                    </button>
                    {!!work.remix && (
                      <button disabled={busy} className={css.solid} onClick={() => void act("remix")}>
                        Remix
                      </button>
                    )}
                    {!work.mine && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          const reason = prompt("Why are you reporting this work?");
                          if (reason?.trim()) void act("report", { reason });
                        }}
                      >
                        Report
                      </button>
                    )}
                  </>
                ) : !owner ? (
                  <p>Sign in to like, collect, report or remix.</p>
                ) : null}
                {!!work.mine && (
                  <button
                    disabled={busy}
                    className={css.danger}
                    onClick={() => {
                      if (confirm("Remove this public snapshot and its likes?")) void act("unpublish");
                    }}
                  >
                    Unpublish
                  </button>
                )}
                {staff && (
                  <>
                    {!work.hidden && (
                      <button
                        disabled={busy}
                        onClick={() => void act(work.featured ? "unfeature" : "feature")}
                      >
                        {work.featured ? "Unfeature" : "Feature"}
                      </button>
                    )}
                    <button disabled={busy} onClick={() => void act(work.hidden ? "restore" : "hide")}>
                      {work.hidden ? "Restore" : "Hide"}
                    </button>
                    {work.reasons && (
                      <button disabled={busy} onClick={() => void act("dismiss")}>
                        Dismiss reports
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className={css.line}>
            {(by || id) && <button onClick={() => go("Latest")}>× {by ? "@" + by : "Source"}</button>}
            <input
              type="search"
              aria-label="Search works"
              placeholder="Search works or artists"
              value={query}
              onChange={(e) => {
                offset(0);
                search(e.target.value);
              }}
            />
            {view === "Collections" && (
              <select
                aria-label="Collection"
                value={collection}
                onChange={(e) => {
                  offset(0);
                  group(e.target.value);
                }}
              >
                <option value="">All collections</option>
                {names.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            )}
            <select
              aria-label="Renderer"
              value={mode}
              onChange={(e) => {
                offset(0);
                filter(e.target.value);
              }}
            >
              <option value="">All renderers</option>
              {MODE_LIST.map((m) => (
                <option key={m.m} value={m.m}>
                  {m.t}
                </option>
              ))}
            </select>
          </div>
          {!data.items.length && (
            <div className={css.empty}>
              <b>&amp;</b>
              <h3>{query || mode || by ? "No matching works" : "No works here yet"}</h3>
              <p>
                {!owner
                  ? "Browse as a guest. Sign in to publish your first glyph."
                  : view === "Collections"
                    ? "Open a work and save it to a collection."
                    : "Only published snapshots appear here."}
              </p>
            </div>
          )}
          <div className={css.grid}>
            {data.items.map((w) => (
              <section className={css.card} key={w.id}>
                <button
                  className={css.art}
                  style={{ background: THEMES[w.glyph.theme].stage }}
                  aria-label={"Inspect " + w.title}
                  onClick={() => select(w.id)}
                >
                  <Preview glyph={w.glyph} />
                  <small style={{ color: THEMES[w.glyph.theme].ink }}>
                    {w.hidden ? "Hidden" : w.glyph.mode} {w.animated ? " · ▶" : ""}
                  </small>
                </button>
                <div className={css.meta}>
                  <div>
                    <strong>{w.title}</strong>
                    <span>@{w.handle}</span>
                  </div>
                  <span>♥ {w.hearts}</span>
                </div>
              </section>
            ))}
          </div>
          {(page > 0 || data.more) && (
            <div className={css.line}>
              <button disabled={!page} onClick={() => offset(page - 1)}>
                Previous
              </button>
              <button disabled={!data.more} onClick={() => offset(page + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
