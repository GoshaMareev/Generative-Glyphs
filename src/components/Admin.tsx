import { useEffect, useRef, useState, type ReactNode } from "react";
import { request, type GGUser } from "../auth";
import type { AccountRow, AuditRow, Metric, Moderation, Overview, Page } from "../admin-data";
import { MODE_LIST } from "../glyph-core";
import css from "./admin.module.css";

const pages = ["Overview", "Users", "System", "Audit log"] as const;
type View = (typeof pages)[number];
const paths = [
  "M3 3h7v8H3z M14 3h7v5h-7z M3 15h7v6H3z M14 12h7v9h-7z",
  "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0 M16 4a3.5 3.5 0 0 1 0 7 M17 14q5 1 5 7",
  "M2 12h5l3-9 4 18 3-9h5",
  "M3 5v5h5 M3 10a9 9 0 1 1 1 7 M12 7v5l3 2",
];
const day = 86400000;
const date = (n: number) => new Date(n).toISOString().slice(0, 10);
const short = (s: string) =>
  new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const stamp = (n: number | null) =>
  n ? new Date(n).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) : "—";
const number = (n: number) => n.toLocaleString("en-US");
const size = (n: number) =>
  n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB";
const title = (s: string) => (s === "github" ? "GitHub" : s[0].toUpperCase() + s.slice(1));
const issues: Record<string, string> = {
  auth: "Sign-in errors",
  migration: "Gallery import errors",
  sync: "Project API errors",
  conflict: "Save conflicts",
  network: "Connection errors",
  server: "Worker errors",
  export: "Export errors",
};
const actions = { block: "Block", unblock: "Unblock", revoke: "End sessions" };
const past = {
  block: "Blocked account",
  unblock: "Unblocked account",
  revoke: "Ended sessions",
  admin: "Granted admin access",
  user: "Removed admin access",
};
const series = {
  active: "Active users",
  registrations: "Registrations",
  projects: "New projects",
  exports: "Exports",
  issues: "Issues",
};
type Series = keyof typeof series;

function useData<T>(id: string, path: string, refresh: number) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setData(undefined);
    setError("");
    const timer = setTimeout(
      () =>
        void request<T>(id, path)
          .then((value) => {
            if (live) setData(value);
          })
          .catch((e) => {
            if (live) setError(e.message);
          }),
      path.includes("?q=") ? 180 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, path, refresh]);
  return { data, error };
}
function Loading({ error }: { error: string }) {
  return (
    <p className={css.empty} role={error ? "alert" : "status"}>
      {error || "Loading…"}
    </p>
  );
}
function Avatar({ name, avatar }: { name: string; avatar: string }) {
  const [failed, set] = useState(false);
  return (
    <span className={css.avatar}>
      {avatar && !failed ? (
        <img src={avatar} referrerPolicy="no-referrer" onError={() => set(true)} alt="" />
      ) : (
        Array.from(name)[0]?.toUpperCase()
      )}
    </span>
  );
}
function Stat({ label, value, note }: { label: string; value: ReactNode; note: ReactNode }) {
  return (
    <div>
      <small>{label}</small>
      <strong>{value}</strong>
      <span>{note}</span>
    </div>
  );
}
function Breakdown({ name, rows, empty }: { name: string; rows: [string, number][]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <section className={css.panel}>
      <h2>{name}</h2>
      {rows.length ? (
        rows.map(([label, value]) => (
          <div key={label} className={css.bar}>
            <span>{label}</span>
            <i>
              <b style={{ width: (100 * value) / max + "%" }} />
            </i>
            <span>{number(value)}</span>
          </div>
        ))
      ) : (
        <p className={css.empty}>{empty}</p>
      )}
    </section>
  );
}
function Chart({
  metrics,
  days,
  now,
  started,
}: {
  metrics: Metric[];
  days: number;
  now: number;
  started: string;
}) {
  const [kind, select] = useState<Series>("active");
  const [hover, point] = useState("");
  const values = Array.from({ length: days }, (_, i) => {
    const stamp = date(now - day * (days - 1 - i));
    const value = metrics
      .filter((m) => m.kind === kind && m.day === stamp)
      .reduce((total, m) => total + m.total, 0);
    return { stamp, value };
  });
  const max = Math.max(2, ...values.map((v) => v.value));
  const top = Math.ceil(max / 2) * 2;
  const current = values.find((v) => v.stamp === hover) || values.at(-1)!;
  const label = (stamp: string, value: number) =>
    short(stamp) + " · " + (stamp < started ? "No data" : number(value));
  return (
    <section className={css.panel}>
      <header>
        <h2>Activity</h2>
        <select aria-label="Chart metric" value={kind} onChange={(e) => select(e.target.value as Series)}>
          {Object.entries(series).map(([key, v]) => (
            <option key={key} value={key}>
              {v}
            </option>
          ))}
        </select>
      </header>
      <div className={css.chartReadout} aria-live="polite">
        {label(current.stamp, current.value)}
      </div>
      <div className={css.plot} onPointerLeave={() => point("")}>
        {[top, top / 2, 0].map((tick, i) => (
          <div key={tick} className={css.axis} style={{ top: i * 50 + "%" }}>
            <span>{number(tick)}</span>
          </div>
        ))}
        {values.map(({ stamp, value }, i) => (
          <button
            key={stamp}
            disabled={stamp < started}
            aria-label={label(stamp, value)}
            onFocus={() => point(stamp)}
            onBlur={() => point("")}
            onPointerEnter={() => point(stamp)}
            onClick={() => point(stamp)}
            data-chosen={current.stamp === stamp}
          >
            <i style={{ height: (value / top) * 100 + "%" }} />
            {(i === 0 || i === days - 1 || (days === 7 ? i % 2 === 0 : i % 7 === 0 && i < days - 4)) && (
              <span>{short(stamp)}</span>
            )}
          </button>
        ))}
      </div>
      {started > values[0].stamp && (
        <p className={css.hint}>Tracking began {short(started)}. Earlier days are shaded.</p>
      )}
    </section>
  );
}
type Control = {
  registration: boolean;
  maintenance: boolean;
  announcement: string;
  fonts: number;
  versions: number;
};
function Service({ id, bytes }: { id: string; bytes: number }) {
  const path = "/api/admin/settings";
  const [state, set] = useState<Control>(),
    [status, tell] = useState("");
  useEffect(() => {
    void request<Control>(id, path)
      .then((data) => set({ ...data, maintenance: !!data.maintenance, registration: !!data.registration }))
      .catch(() => tell("Controls unavailable"));
  }, [id]);
  if (!state) return <p>{status}</p>;
  return (
    <section className={css.panel}>
      <h2>Storage & access</h2>
      <p>
        Projects {size(bytes)} · History {size(state.versions)} · Private fonts {size(state.fonts)} ·{" "}
        <a href="https://dash.cloudflare.com/" target="_blank" rel="noreferrer">
          View Cloudflare billing ↗
        </a>
      </p>
      <div className={css.controls}>
        <label>
          <input
            type="checkbox"
            checked={state.registration}
            onChange={(e) => set({ ...state, registration: e.target.checked })}
          />{" "}
          Allow registrations
        </label>
        <label>
          <input
            type="checkbox"
            checked={state.maintenance}
            onChange={(e) => set({ ...state, maintenance: e.target.checked })}
          />{" "}
          Cloud maintenance (guest access stays open)
        </label>
        <input
          placeholder="Announcement"
          aria-label="Announcement"
          maxLength={240}
          value={state.announcement}
          onChange={(e) => set({ ...state, announcement: e.target.value })}
        />
        <button
          onClick={() =>
            void request(id, path, "PUT", state)
              .then(() => tell("Changes saved"))
              .catch(() => tell("Update failed"))
          }
        >
          Apply
        </button>
        {status}
      </div>
    </section>
  );
}
function Report({ id, refresh, system }: { id: string; refresh: number; system: boolean }) {
  const [days, range] = useState(7);
  const { data, error } = useData<Overview>(id, "/api/admin/overview", refresh);
  if (!data) return <Loading error={error} />;
  const { accounts, now, projects } = data;
  const since = date(now - day * (days - 1));
  const started = data.metrics.find((m) => m.kind === "start")?.day || date(now);
  const metrics = data.metrics.filter((m) => m.day >= since);
  const sum = (kind: Series, detail?: string) =>
    metrics
      .filter((m) => m.kind === kind && (!detail || m.detail === detail))
      .reduce((n, m) => n + m.total, 0);
  const count = projects.reduce((n, p) => n + p.total, 0);
  const bytes = projects.reduce((n, p) => n + p.bytes, 0);
  const nodes = projects.reduce((n, p) => n + p.nodes, 0);
  const formats = Array.from(new Set(metrics.filter((m) => m.kind === "exports").map((m) => m.detail)));
  const errors = metrics.filter((m) => m.kind === "issues").sort((a, b) => b.latest - a.latest);
  return (
    <>
      <div className={css.period}>
        <span>Updated {stamp(now)} UTC</span>
        <div>
          {[7, 30].map((n) => (
            <button key={n} aria-pressed={days === n} onClick={() => range(n)}>
              {n} days
            </button>
          ))}
        </div>
      </div>
      {system ? (
        <>
          <div className={css.stats}>
            <Stat label="Database" value="Online" note="Cloudflare D1" />
            <Stat label="Sessions" value={number(data.sessions)} note="Unexpired sessions" />
            <Stat label="Issues" value={number(sum("issues"))} note={"Last " + days + " days"} />
            <Stat label="Version" value={data.version} note="Generative Glyphs" />
          </div>
          <Service id={id} bytes={bytes} />{" "}
          <section className={css.panel}>
            <h2>Errors and conflicts</h2>
            <div className={css.table}>
              <table className={css.errors}>
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Count</th>
                    <th>Last reported · UTC</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(issues).map(([code, label]) => (
                    <tr key={code}>
                      <td>{label}</td>
                      <td>{number(sum("issues", code))}</td>
                      <td>{stamp(errors.find((m) => m.detail === code)?.latest || null)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={css.hint}>
              Counts from the Worker and signed-in browsers. Offline failures may go unreported.
            </p>
          </section>
        </>
      ) : (
        <>
          <div className={css.stats}>
            <Stat
              label="Users"
              value={number(accounts.total)}
              note={number(sum("registrations")) + " new in " + days + " days"}
            />
            <Stat
              label="Active today"
              value={number(accounts.today)}
              note={number(accounts.week) + " in 7 days · " + number(accounts.month) + " in 30 days"}
            />
            <Stat
              label="Cloud projects"
              value={number(count)}
              note={number(sum("projects")) + " new in " + days + " days"}
            />
            <Stat label="Exports" value={number(sum("exports"))} note={"Last " + days + " days"} />
          </div>
          <Chart metrics={metrics} now={now} started={started} days={days} />
          <div className={css.pair}>
            <Breakdown
              name="Projects by renderer"
              rows={MODE_LIST.map((m) => [m.t, projects.find((p) => p.mode === m.m)?.total || 0])}
              empty="No projects yet."
            />
            <Breakdown
              name="Export formats"
              rows={formats
                .sort((a, b) => sum("exports", b) - sum("exports", a))
                .map((fmt) => [
                  fmt === "sequence" ? "PNG ZIP" : fmt.replace("-", " ").toUpperCase(),
                  sum("exports", fmt),
                ])}
              empty="Completed exports from signed-in users will appear here."
            />
          </div>
          <div className={css.summary}>
            <span>
              Project data <b>{size(bytes)}</b>
            </span>
            <span>
              Lineage nodes <b>{number(nodes)}</b>
            </span>
            <span>
              Last edit{" "}
              <b>{stamp(projects.length ? Math.max(...projects.map((p) => p.updated)) : null)} UTC</b>
            </span>
          </div>
          <p className={css.hint}>
            Activity counts signed-in accounts per UTC day. Guest activity and local projects are excluded.
          </p>
        </>
      )}
    </>
  );
}
function Pagination({
  total,
  offset,
  move,
}: {
  total: number;
  offset: number;
  move: (offset: number) => void;
}) {
  return (
    <div className={css.pages}>
      <span>{total ? offset + 1 + "–" + Math.min(total, offset + 20) + " of " + total : "No results"}</span>
      <button disabled={!offset} onClick={() => move(offset - 20)}>
        Previous
      </button>
      <button disabled={offset + 20 >= total} onClick={() => move(offset + 20)}>
        Next
      </button>
    </div>
  );
}
type Props = { id: string; refresh: number };
function Audit({ id, refresh }: Props) {
  const [offset, move] = useState(0);
  const { data, error } = useData<Page<AuditRow>>(id, "/api/admin/audit?offset=" + offset, refresh);
  if (!data) return <Loading error={error} />;
  return (
    <section className={css.panel}>
      <div className={css.table}>
        <table className={css.audit}>
          <thead>
            <tr>
              <th>Time · UTC</th>
              <th>Administrator</th>
              <th>Action</th>
              <th>Account</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row) => (
              <tr key={row.id}>
                <td>{stamp(row.at)}</td>
                <td title={row.actor || ""}>{row.actorName || row.actor || "Cloudflare D1"}</td>
                <td>{past[row.action]}</td>
                <td>
                  {row.targetName || "Deleted account"}
                  <span className={css.sub} title={row.target}>
                    {row.target.slice(0, 8)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination total={data.total} offset={offset} move={move} />
    </section>
  );
}
type Change = { user: AccountRow; action: Moderation };
function Confirm({
  change,
  onClose,
  apply,
}: {
  change: Change;
  onClose: () => void;
  apply: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, pending] = useState(false);
  const [error, set] = useState("");
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const { action, user } = change;
  return (
    <dialog
      ref={ref}
      className={css.dialog}
      aria-label={actions[action]}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <article>
        <h2>
          {actions[action]}
          {action === "revoke" ? " for" : ""} {user.name}?
        </h2>
        <p>
          {action === "block"
            ? "All sessions will end. This user cannot sign in until unblocked. Their projects will be kept."
            : action === "unblock"
              ? "This user can sign in again. Previous sessions will stay closed."
              : "The user will need to sign in again on every device."}
        </p>
        {error && <p role="alert">{error}</p>}
        <div>
          <button autoFocus disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            className={css.primary}
            disabled={busy}
            onClick={() => {
              pending(true);
              void apply().catch((e) => {
                set(e.message === "conflict" ? "The account changed. Refresh the list." : e.message);
                pending(false);
              });
            }}
          >
            {actions[action]}
          </button>
        </div>
      </article>
    </dialog>
  );
}
function Users({ id, refresh, reload }: Props & { reload: () => void }) {
  const [filters, set] = useState({ q: "", role: "", status: "", provider: "" });
  const [offset, move] = useState(0);
  const [change, ask] = useState<Change | null>(null);
  const [notice, tell] = useState("");
  const filter = (key: string, value: string) => {
    set({ ...filters, [key]: value });
    move(0);
    tell("");
  };
  const query = new URLSearchParams({ ...filters, offset: String(offset) });
  const { data, error } = useData<Page<AccountRow>>(id, "/api/admin/users?" + query, refresh);
  const choices = { role: ["admin", "user"], status: ["active", "blocked"], provider: ["google", "github"] };
  return (
    <section className={css.panel}>
      <div className={css.filters}>
        <input
          type="search"
          placeholder="Search name or ID"
          aria-label="Search users"
          maxLength={80}
          value={filters.q}
          onChange={(e) => filter("q", e.target.value)}
        />
        {Object.entries(choices).map(([key, values]) => (
          <select
            key={key}
            aria-label={title(key)}
            value={filters[key as keyof typeof filters]}
            onChange={(e) => filter(key, e.target.value)}
          >
            <option value="">
              {{ role: "All roles", status: "All statuses", provider: "All providers" }[key]}
            </option>
            {values.map((v) => (
              <option key={v} value={v}>
                {title(v)}
              </option>
            ))}
          </select>
        ))}
      </div>
      {notice && (
        <p role="status" className={css.hint}>
          {notice}
        </p>
      )}
      {!data ? (
        <Loading error={error} />
      ) : (
        <>
          <div className={css.table}>
            <table className={css.users}>
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Access</th>
                  <th>Joined · UTC</th>
                  <th>Last active · UTC</th>
                  <th>Projects</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className={css.person}>
                        <Avatar {...u} />
                        <div>
                          <strong>{u.name}</strong>
                          {u.id === id ? " (you)" : ""}
                          <span className={css.sub} title={u.id}>
                            {u.providers.split(",").map(title).join(" + ")} · {u.id.slice(0, 8)}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      {title(u.role)}
                      <span className={css.sub} data-blocked={u.status === "blocked"}>
                        {title(u.status)}
                      </span>
                    </td>
                    <td>{u.created ? stamp(u.created) : "Before 1.2"}</td>
                    <td>{stamp(u.lastSeen)}</td>
                    <td>{u.projects}</td>
                    <td>
                      {u.role === "admin" ? (
                        <span className={css.sub}>Protected</span>
                      ) : (
                        <div className={css.actions}>
                          <button
                            onClick={() => {
                              if (
                                confirm(
                                  (u.moderator
                                    ? "Remove moderator permissions from "
                                    : "Allow community moderation for ") +
                                    u.name +
                                    "?",
                                )
                              )
                                void request(id, "/api/community", "POST", {
                                  action: u.moderator ? "revoke" : "grant",
                                  id: u.id,
                                })
                                  .then(reload)
                                  .catch(() => tell("Could not update permissions."));
                            }}
                          >
                            {u.moderator ? "Remove moderator" : "Make moderator"}
                          </button>
                          {u.sessions > 0 && (
                            <button onClick={() => ask({ user: u, action: "revoke" })}>End sessions</button>
                          )}
                          <button
                            onClick={() =>
                              ask({ user: u, action: u.status === "blocked" ? "unblock" : "block" })
                            }
                          >
                            {u.status === "blocked" ? "Unblock" : "Block"}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination total={data.total} offset={offset} move={move} />
        </>
      )}
      {change && (
        <Confirm
          change={change}
          onClose={() => ask(null)}
          apply={async () => {
            await request(id, "/api/admin/users/" + change.user.id, "POST", { action: change.action });
            tell(past[change.action] + " · " + change.user.name);
            ask(null);
            move(0);
            reload();
          }}
        />
      )}
    </section>
  );
}
export function Admin({ user }: { user: GGUser }) {
  const [view, select] = useState<View>("Overview");
  const [refresh, bump] = useState(0);
  const reload = () => bump((v) => v + 1);
  const props = { id: user.id, refresh };
  useEffect(() => {
    document.title = "Admin · Generative Glyphs";
    const check = () => {
      if (!document.hidden) reload();
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
  return (
    <main className={css.admin}>
      <aside>
        <a href="/" className={css.brand}>
          <b>&amp;</b>
          <div>
            Generative Glyphs<small>Admin Panel</small>
          </div>
        </a>
        <nav aria-label="Admin sections">
          {pages.map((page, index) => (
            <button key={page} aria-pressed={view === page} onClick={() => select(page)}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d={paths[index]} />
              </svg>
              {page}
            </button>
          ))}
        </nav>
        <div className={css.person}>
          <Avatar {...user} />
          <div>
            <strong>{user.name}</strong>
            <small>Administrator</small>
          </div>
        </div>
        <a href="/" className={css.back}>
          ← Back to Lab
        </a>
      </aside>
      <div className={css.content}>
        <header>
          <h1>{view}</h1>
          <button onClick={reload}>↻ &nbsp; Refresh</button>
        </header>
        {view === "Users" ? (
          <Users {...props} reload={reload} />
        ) : view === "Audit log" ? (
          <Audit {...props} />
        ) : (
          <Report {...props} system={view === "System"} />
        )}
      </div>
    </main>
  );
}
