import { useEffect, useRef, useState } from "react";
import type App from "../App";
import { listProjects, fetchGallery, request, type GGUser, type Provider } from "../auth";
import css from "./library.module.css";

export type AccountPanel = "Sign in" | "My Projects" | "Account settings";
const brands = { google: "Google", github: "GitHub" };
function Icon({ provider }: { provider: Provider }) {
  return <img alt="" width="20" height="20" src={provider === "google" ? "/google.svg" : "/github.png"} />;
}
function Avatar({ user }: { user: GGUser }) {
  const [failed, set] = useState(false);
  return (
    <span className={css.avatar}>
      {user.avatar && !failed ? (
        <img alt="" referrerPolicy="no-referrer" src={user.avatar} onError={() => set(true)} />
      ) : (
        Array.from(user.name || user.login)[0]?.toUpperCase()
      )}
    </span>
  );
}
type Props = { app: App; close: () => void };
export function Account({ app, open }: { app: App; open: (p: AccountPanel) => void }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const user = app.state.user;
  useEffect(() => {
    const close = (e: Event) => {
      if (menu.current && !menu.current.contains(e.target as Node)) menu.current.open = false;
    };
    const escape = (e: KeyboardEvent) => {
      if (menu.current?.open && e.key === "Escape") {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  if (!user)
    return app.props.workspace?.providers.length ? (
      <button data-signin="" className={css.signIn} onClick={() => open("Sign in")}>
        Sign in
      </button>
    ) : null;
  return (
    <details className={css.account} ref={menu}>
      <summary aria-label="Account menu" title={user.name}>
        <Avatar user={user} />
      </summary>
      <div
        onClick={() => {
          if (menu.current) menu.current.open = false;
        }}
      >
        <strong>{user.name}</strong>
        <small>
          {brands[user.provider]} · {app.state.cloud || "Connected"}
        </small>
        <button onClick={() => open("My Projects")}>My Projects</button>
        {user.role === "admin" && (
          <button
            onClick={() =>
              void app
                .flush()
                .then(() => location.assign("/admin"))
                .catch((e) => app.patch({ notice: e.message }))
            }
          >
            Admin Panel
          </button>
        )}
        <button onClick={() => open("Account settings")}>Account settings</button>
        <button onClick={() => void app.signOut().catch((e) => app.patch({ notice: e.message }))}>
          Sign out
        </button>
      </div>
    </details>
  );
}

export function SignIn({ app, close }: Props) {
  const [copy, setCopy] = useState(false);
  const [error, setError] = useState("");
  async function login(p: Provider) {
    try {
      await app.flush();
      if (copy) sessionStorage.setItem("gg.copy", app.project);
      else sessionStorage.removeItem("gg.copy");
      location.assign("/auth/" + p + "/login");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div className={css.form}>
      <p>Save projects to the cloud and open them on your other devices.</p>
      {app.props.workspace?.providers.map((p) => (
        <button key={p} className={css.provider} onClick={() => void login(p)}>
          <Icon provider={p} />
          Continue with {brands[p]}
        </button>
      ))}
      <label className={css.copy}>
        <input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} />
        Copy “{app.state.projectName}” to my account
      </label>
      <button onClick={close}>Continue as guest</button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function Settings({ app, close }: Props) {
  const user = app.state.user!;
  const [name, setName] = useState(user.name);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    const result = await request<{ name: string }>(user.id, "/api/me", "PATCH", { name });
    app.patch({ user: { ...user, name: result.name }, notice: "Display name saved." });
    close();
  }
  async function backup() {
    await app.flush();
    const { strToU8, zipSync } = await import("fflate");
    const list = await listProjects(user.id);
    const files: Record<string, Uint8Array> = {
      "account.json": strToU8(
        JSON.stringify({
          user,
          preferences: await request(user.id, "/api/preferences"),
          community: await request(user.id, "/api/community"),
          projects: list.map(({ id, name, updated, folder, tags }) => ({ id, name, updated, folder, tags })),
        }),
      ),
    };
    for (const project of list) {
      const data = await fetchGallery({ account: user.id, project: project.id });
      if (!data.ok) throw Error("Could not download every project. Please retry.");
      files[project.id + ".json"] = strToU8(JSON.stringify(data.gallery));
    }
    app.downloadBlob(
      new Blob([new Uint8Array(zipSync(files))], { type: "application/zip" }),
      "glyphs-projects.zip",
    );
  }
  async function remove() {
    await request(user.id, "/api/me", "DELETE");
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith("gg.draft." + user.id + ".")) localStorage.removeItem(key);
    }
    localStorage.removeItem("gg.last." + user.id);
    location.replace(location.pathname);
  }
  return (
    <fieldset disabled={busy} className={css.form}>
      <div className={css.identity}>
        <Avatar user={user} />
        <div>
          <strong>{user.name}</strong>
          <p>Signed in with {brands[user.provider]}</p>
        </div>
      </div>
      <form
        className={css.line}
        onSubmit={(e) => {
          e.preventDefault();
          void run(save);
        }}
      >
        <input
          aria-label="Display name"
          value={name}
          maxLength={64}
          onChange={(e) => setName(e.target.value)}
        />
        <button className={css.solid} disabled={!name.trim() || name.trim() === user.name}>
          Save name
        </button>
      </form>
      <small>Sign-in methods</small>
      {app.props.workspace?.providers.map((p) => (
        <form
          key={p}
          method="post"
          action={"/auth/" + p + "/link?account=" + user.id}
          className={css.line}
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            void run(async () => {
              await app.flush();
              form.submit();
            });
          }}
        >
          <Icon provider={p} />
          <strong>{brands[p]}</strong>
          {user.linked.includes(p) ? <span>Connected</span> : <button>Connect {brands[p]}</button>}
        </form>
      ))}
      <p>
        Connected accounts open the same projects. Use My Projects → My Fonts to sync a typeface privately.
      </p>
      <button onClick={() => void run(backup)}>Download all projects (.zip)</button>
      <hr />
      {user.role === "admin" ? (
        <p>Administrator accounts are protected from deletion.</p>
      ) : !confirm ? (
        <button className={css.danger} onClick={() => setConfirm(true)}>
          Delete account…
        </button>
      ) : (
        <>
          <p role="alert">
            Permanently delete your account and all cloud projects, publications and synced fonts? Download
            any projects you want to keep first. Guest projects stay on this device.
          </p>
          <div className={css.line}>
            <button onClick={() => setConfirm(false)}>Cancel</button>
            <button className={css.danger} onClick={() => void run(remove)}>
              Delete permanently
            </button>
          </div>
        </>
      )}
      {message && <p role="alert">{message}</p>}
    </fieldset>
  );
}
