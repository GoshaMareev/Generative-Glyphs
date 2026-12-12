// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { expect, it, afterEach, vi } from "vitest";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import worker from "./index";
import { signIn } from "./oauth";
import type { Env } from "./projects";
import { initialNodes } from "../src/glyph-core";
import { normalizeDocument } from "../src/lab-document";

const origin = "https://example.test";
const example = { subject: "12", login: "sample", name: "Sample", avatar: "" };
const doc = normalizeDocument({ nodes: initialNodes() })!;
function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("migrations/0001_accounts.sql", "utf8"));
  db.exec(readFileSync("migrations/0002_admin.sql", "utf8"));
  db.exec(readFileSync("migrations/0003_library.sql", "utf8"));
  db.exec(readFileSync("migrations/0004_community.sql", "utf8"));
  const data = new Map<string, string>();
  // Run the actual migration and prepared SQL against SQLite.
  const DB = {
    prepare(sql: string) {
      const stmt = db.prepare(sql);
      return {
        first: (column?: string) => (column ? (stmt.get()?.[column] ?? null) : (stmt.get() ?? null)),
        run: () => stmt.run(),
        all: () => ({ results: stmt.all() }),
        bind(...args: string[]) {
          return {
            first: (column?: string) => {
              const row = stmt.get(...args);
              return column ? (row?.[column] ?? null) : (row ?? null);
            },
            run: () => stmt.run(...args),
            all: () => ({ results: stmt.all(...args) }),
          };
        },
      };
    },
    batch(rows: { run: () => unknown }[]) {
      db.exec("BEGIN");
      rows.forEach((p) => p.run());
      db.exec("COMMIT");
    },
  };
  const env: Env = {
    DB: DB as unknown as Env["DB"],
    GOOGLE_CLIENT_ID: "google-test",
    GOOGLE_CLIENT_SECRET: "test",
    GITHUB_CLIENT_ID: "gh",
    GITHUB_CLIENT_SECRET: "test",
    GG_KV: {
      get: async (key) => data.get(key) ?? null,
      delete: async (key) => {
        data.delete(key);
      },
    },
    ASSETS: { fetch: async () => new Response("") },
  };
  function api(
    path: string,
    cookie = "",
    owner = "",
    method = "GET",
    body?: unknown,
    revision = "",
    source = origin,
  ) {
    return worker.fetch(
      new Request(origin + path, {
        method,
        headers: { cookie, origin: source, "x-account": owner, "x-gallery-revision": revision },
        body: JSON.stringify(body),
      }),
      env,
    );
  }
  async function login(id = "12", provider: "github" | "google" = "github") {
    const result = await signIn(env, provider, { ...example, subject: id });
    const cookie = sessionCookie(result);
    const { user } = await (await api("/api/me", cookie)).json();
    return {
      cookie,
      user,
      call: (path: string, method?: string, body?: unknown, revision?: string) =>
        api(path, cookie, user.id, method, body, revision),
    };
  }
  return { api, data, env, login, db };
}
function sessionCookie(result: Response) {
  return result.headers
    .getSetCookie()
    .find((c) => c.startsWith("__Host-gg_session="))!
    .split(";")[0];
}
afterEach(() => vi.unstubAllGlobals());

it("imports a v1 gallery once, preserves the source and atomically rejects stale edits", async () => {
  const { login, data } = fixture();
  const raw = JSON.stringify({ schemaVersion: 1, nodes: initialNodes() });
  data.set("gallery:12", raw);
  const { call } = await login();
  const [project] = await (await call("/api/projects")).json();
  expect(project.name).toBe("GitHub gallery");
  expect(project.document).toBeUndefined();
  expect(project.preview.char).toBe("&");
  const path = "/api/projects/" + project.id;
  const { gallery, revision } = await (await call(path)).json();
  expect(gallery.schemaVersion).toBe(2);
  expect((await call(path, "PUT", { document: { ...doc, char: "Q" } }, revision)).status).toBe(200);
  expect((await call(path, "PUT", { document: doc }, revision)).status).toBe(409);
  expect((await call(path, "DELETE", undefined, revision)).status).toBe(409);
  expect((await call(path, "PUT", { document: doc })).status).toBe(409);
  const next = await login();
  expect(await (await next.call("/api/projects")).json()).toHaveLength(1);
  expect((await (await next.call(path)).json()).gallery.char).toBe("Q");
  expect(data.get("gallery:12")).toBe(raw);
});
it("isolates providers, refuses account confusion and supports explicit linking", async () => {
  const { api, login, env } = fixture();
  const first = await login(),
    second = await login("12", "google");
  expect(second.user.id).not.toBe(first.user.id);
  expect((await api("/api/projects")).status).toBe(401);
  expect(
    (await api("/api/projects", second.cookie, first.user.id, "POST", { name: "Other", document: doc }))
      .status,
  ).toBe(403);
  expect(
    (await api("/api/me", first.cookie, first.user.id, "DELETE", undefined, "", "https://other.test")).status,
  ).toBe(403);
  const res = await signIn(env, "google", example, first.user.id);
  expect(res.headers.get("location")).toContain("taken");
  await signIn(env, "google", { ...example, subject: "second" }, first.user.id);
  expect((await login("second", "google")).user.id).toBe(first.user.id);
  const { id } = await (await first.call("/api/projects", "POST", { name: "One", document: doc })).json();
  const path = "/api/projects/" + id;
  expect((await second.call(path)).status).toBe(404);
  expect((await second.call(path, "PATCH", { name: "Two" })).status).toBe(404);
  expect((await second.call(path, "DELETE", undefined, "1")).status).toBe(409);
  expect((await first.call(path, "PATCH", { name: "Two" })).status).toBe(200);
  expect((await first.call(path, "PUT", { document: {} }, "1")).status).toBe(400);
  expect((await first.call("/api/me", "PATCH", { name: "New" })).status).toBe(200);
  expect((await login()).user.name).toBe("New");
  expect((await first.call("/api/me", "DELETE")).status).toBe(200);
  expect((await first.call(path)).status).toBe(401);
  expect((await second.call("/api/projects")).status).toBe(200);
});
it("binds callbacks to provider and state, signs in with GitHub and revokes the session", async () => {
  const { api } = fixture();
  const flow = await api("/auth/login");
  const url = new URL(flow.headers.get("location")!);
  const cookie = flow.headers.get("set-cookie")!.split(";")[0];
  const query = "?code=sample&state=" + url.searchParams.get("state");
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  expect((await api("/auth/google/callback" + query, cookie)).headers.get("location")).toContain("denied");
  expect((await api("/auth/callback" + query + "x", cookie)).headers.get("location")).toContain("denied");
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ access_token: "ok" }))
      .mockResolvedValueOnce(Response.json({ id: 12, login: "demo", avatar_url: "" })),
  );
  const session = sessionCookie(await api("/auth/callback" + query, cookie));
  const { user } = await (await api("/api/me", session)).json();
  expect(user.login).toBe("demo");
  expect((await api("/auth/logout", session, user.id, "POST")).status).toBe(204);
  expect((await (await api("/api/me", session)).json()).user).toBeNull();
});
it("verifies a signed Google ID token against the issuer, audience and nonce", async () => {
  const { api } = fixture();
  const keys = await generateKeyPair("RS256");
  const jwk = await exportJWK(keys.publicKey);
  const flow = await api("/auth/google/login");
  const url = new URL(flow.headers.get("location")!);
  const cookie = flow.headers.get("set-cookie")!.split(";")[0];
  expect(url.searchParams.get("redirect_uri")).toBe(origin + "/auth/google/callback");
  const path = "/auth/google/callback?code=sample&state=" + url.searchParams.get("state");
  for (const valid of [false, true]) {
    const token = await new SignJWT({
      name: "Google tester",
      nonce: valid ? url.searchParams.get("nonce") : "wrong",
    })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .setIssuer("https://accounts.google.com")
      .setAudience("google-test")
      .setSubject("12345678901234567890")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(keys.privateKey);
    vi.stubGlobal("fetch", async (input: string | URL) =>
      String(input).includes("certs")
        ? Response.json({ keys: [{ ...jwk, kid: "test" }] })
        : Response.json({ id_token: token }),
    );
    const result = await api(path, cookie);
    expect(result.headers.get("location")).toContain(valid ? "ok" : "error");
    if (valid)
      expect((await (await api("/api/me", sessionCookie(result))).json()).user.provider).toBe("google");
  }
});

it("authorizes the panel and every admin request from the current account role", async () => {
  const { api, db, login } = fixture();
  const user = await login();
  for (const path of ["/api/admin/overview", "/api/admin/users", "/api/admin/audit"]) {
    expect((await api(path)).status).toBe(401);
    expect((await user.call(path)).status).toBe(403);
  }
  expect((await user.call("/admin")).status).toBe(303);
  expect((await user.call("/api/me", "PATCH", { name: "Visitor", role: "admin" })).status).toBe(200);
  expect((await user.call("/api/admin/overview")).status).toBe(403);
  db.prepare("UPDATE accounts SET role='admin' WHERE id=?").run(user.user.id);
  expect((await user.call("/admin")).status).toBe(200);
  expect((await user.call("/api/me", "DELETE")).status).toBe(403);
  expect((await user.call("/api/admin/users/" + user.user.id, "POST", { action: "block" })).status).toBe(403);
  expect((await user.call("/api/admin/overview")).status).toBe(200);
  db.prepare("UPDATE accounts SET role='user' WHERE id=?").run(user.user.id);
  expect((await user.call("/api/admin/users")).status).toBe(403);
});

it("blocks both sign-in methods, revokes all sessions and audits each successful action exactly once", async () => {
  const { api, db, login, env } = fixture();
  const root = await login("100");
  db.prepare("UPDATE accounts SET role='admin' WHERE id=?").run(root.user.id);
  const user = await login();
  await signIn(env, "google", example, user.user.id);
  const other = await login("12", "google");
  const path = "/api/admin/users/" + user.user.id;
  const action = (action: string) => root.call(path, "POST", { action });
  expect((await user.call(path, "POST", { action: "block" })).status).toBe(403);
  expect(
    (await api(path, root.cookie, root.user.id, "POST", { action: "block" }, "", "https://other.test"))
      .status,
  ).toBe(403);
  expect((await action("admin")).status).toBe(400);
  expect((await action("block")).status).toBe(200);
  expect((await action("block")).status).toBe(409);
  for (const method of ["google", "github"] as const)
    expect((await signIn(env, method, example)).headers.get("location")).toContain("blocked");
  expect((await user.call("/api/projects")).status).toBe(401);
  expect((await other.call("/api/projects")).status).toBe(401);
  const data = await (
    await root.call("/api/admin/users?status=blocked&provider=google&role=user&q=samp")
  ).json();
  expect(data.total).toBe(1);
  expect(data.rows[0]).toMatchObject({ id: user.user.id, status: "blocked", sessions: 0 });
  expect((await action("unblock")).status).toBe(200);
  expect((await other.call("/api/projects")).status).toBe(401);
  const fresh = await login();
  expect((await fresh.call("/api/projects")).status).toBe(200);
  expect((await action("revoke")).status).toBe(200);
  expect((await fresh.call("/api/projects")).status).toBe(401);
  const audit = await (await root.call("/api/admin/audit")).json();
  expect(audit.rows.map((row: { action: string }) => row.action)).toEqual([
    "revoke",
    "unblock",
    "block",
    "admin",
  ]);
  expect(audit.rows[0]).toMatchObject({ target: user.user.id, actor: root.user.id });
});

it("reports aggregates only and separates downloads, conflicts and errors", async () => {
  const { db, login, api } = fixture();
  const root = await login("root");
  db.prepare("UPDATE accounts SET role='admin' WHERE id=?").run(root.user.id);
  const user = await login();
  const { id } = await (
    await user.call("/api/projects", "POST", {
      name: "secret-project",
      document: { ...doc, char: "PRIVATE" },
    })
  ).json();
  expect((await root.call("/api/projects/" + id)).status).toBe(404);
  await user.call("/api/projects/" + id, "PUT", { document: doc }, "999");
  await user.call("/api/projects/" + id, "PUT", { document: {} }, "1");
  expect((await api("/api/events", "", "", "POST", { kind: "export", format: "jpg" })).status).toBe(401);
  expect((await user.call("/api/events", "POST", { kind: "export", format: "private" })).status).toBe(400);
  for (let i = 0; i < 2; i++) await user.call("/api/events", "POST", { kind: "export", format: "svg" });
  const summary = await (await root.call("/api/admin/overview")).json();
  expect(summary.accounts).toMatchObject({ total: 2, today: 2, week: 2, month: 2 });
  expect(summary.projects[0]).toMatchObject({ total: 1, nodes: doc.nodes.length, mode: doc.mode });
  expect(summary.metrics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "registrations", total: 2 }),
      expect.objectContaining({ kind: "projects", total: 1 }),
      expect.objectContaining({ kind: "exports", detail: "svg", total: 2 }),
      expect.objectContaining({ kind: "issues", detail: "conflict", total: 1 }),
      expect.objectContaining({ kind: "issues", detail: "sync", total: 1 }),
    ]),
  );
  expect(JSON.stringify(summary)).not.toMatch(/secret-project|PRIVAT|preview|document|digest/);
});
it("keeps checkpoints and trash private and requires matching revisions for purge", async () => {
  const { login } = fixture(),
    a = await login(),
    b = await login("13");
  const { id } = await (await a.call("/api/projects", "POST", { name: "Draft", document: doc })).json();
  const path = "/api/projects/" + id;
  expect((await a.call(path, "PATCH", { folder: "Type", tags: "serif" })).ok).toBe(true);
  expect((await a.call(path, "PUT", { document: { ...doc, char: "Z" } }, "1")).ok).toBe(true);
  expect((await b.call(path + "/versions/1")).status).toBe(404);
  expect(await (await a.call(path + "/versions/1")).json()).toEqual(doc);
  expect((await a.call(path, "DELETE", undefined, "2")).ok).toBe(true);
  expect((await a.call(path)).status).toBe(404);
  expect(await (await a.call("/api/projects?trash=1")).json()).toMatchObject([
    { folder: "Type", tags: "serif" },
  ]);
  expect((await b.call(path, "PATCH", { restore: true })).status).toBe(404);
  expect((await a.call(path, "PATCH", { restore: true })).ok).toBe(true);
  expect((await a.call(path + "?purge=1", "DELETE", undefined, "4")).status).toBe(409);
  expect((await a.call(path, "DELETE", undefined, "4")).ok).toBe(true);
  expect((await a.call(path + "?purge=1", "DELETE", undefined, "5")).ok).toBe(true);
});
it("limits system controls to admins and keeps guest access during maintenance", async () => {
  const { login, db, env, api } = fixture(),
    a = await login(),
    b = await login("13");
  db.prepare("UPDATE accounts SET role='admin' WHERE id=?").run(a.user.id);
  const path = "/api/admin/settings",
    opts = { announcement: "Paused", maintenance: true, registration: false };
  expect((await b.call(path, "PUT", opts)).status).toBe(403);
  expect((await a.call(path, "PUT", opts)).ok).toBe(true);
  expect((await b.call("/api/projects")).status).toBe(503);
  expect(await (await api("/api/me", b.cookie)).json()).toMatchObject({ user: null });
  expect((await a.call("/api/projects")).ok).toBe(true);
  expect((await signIn(env, "google", { ...example, subject: "77" })).headers.get("location")).toContain(
    "closed",
  );
});
it("publishes only approved snapshots and preserves attribution through remixes and moderation", async () => {
  const { login, api, db } = fixture(),
    a = await login(),
    b = await login("13");
  const post = (actor: typeof a, action: string, fields = {}) =>
    actor.call("/api/community", "POST", { action, ...fields });
  const items = async (path = "") => (await (await api("/api/explore" + path)).json()).items;
  const { id } = await (
    await a.call("/api/projects", "POST", { name: "private-title", document: doc })
  ).json();
  const fields = { id, revision: "1", title: "Letter", animated: true, consent: true };
  expect((await post(a, "publish", fields)).ok).toBe(false);
  expect((await post(a, "profile", { handle: "Artist", visible: true })).ok).toBe(true);
  expect((await post(b, "profile", { handle: "artist", visible: true })).ok).toBe(false);
  expect((await post(b, "publish", fields)).ok).toBe(false);
  const pub = await (await post(a, "publish", fields)).json();
  expect(await items("?view=Animated")).toMatchObject([{ id: pub.id, handle: "artist" }]);
  const raw = JSON.stringify(await items());
  for (const value of [id, a.user.id, "private-title", "nodes", "login", "subject"])
    expect(raw).not.toContain(value);
  expect((await post(b, "remix", pub)).status).toBe(403);
  expect((await post(b, "hide", pub)).status).toBe(403);
  expect((await post(b, "unpublish", pub)).status).toBe(404);
  await post(a, "unpublish", pub);
  const open = await (await post(a, "publish", { ...fields, remix: true })).json();
  const copy = await (await post(b, "remix", open)).json();
  expect((await a.call("/api/projects/" + copy.id)).status).toBe(404);
  expect((await b.call("/api/projects/" + copy.id)).ok).toBe(true);
  await post(b, "profile", { handle: "second", visible: true });
  expect((await post(b, "publish", { ...fields, id: copy.id })).ok).toBe(true);
  expect(await items("?by=second")).toMatchObject([{ credit: "artist", parent: open.id }]);
  await post(b, "like", open);
  await post(b, "like", open);
  await post(b, "save", { ...open, name: "My stars" });
  expect(await items("?view=Most%20liked")).toMatchObject([{ hearts: 1 }, { hearts: 0 }]);
  expect(await items("?view=Collections")).toHaveLength(0);
  expect((await (await b.call("/api/explore?view=Collections")).json()).items).toHaveLength(1);
  await post(b, "report", { ...open, reason: "Please review" });
  expect((await b.call("/api/explore?view=Reports")).status).toBe(403);
  expect((await post(b, "grant", { id: b.user.id })).status).toBe(403);
  db.prepare("UPDATE accounts SET role='admin' WHERE id=?").run(a.user.id);
  await post(a, "grant", { id: b.user.id });
  expect((await (await b.call("/api/explore?view=Reports")).json()).items).toMatchObject([
    { reasons: "Please review" },
  ]);
  expect((await b.call("/api/admin/users")).status).toBe(403);
  expect((await post(b, "hide", open)).ok).toBe(true);
  expect(await items("?by=artist")).toHaveLength(0);
  expect((await post(b, "remix", open)).status).toBe(404);
  await post(b, "restore", open);
  await post(a, "profile", { handle: "artist", visible: false });
  expect(await items("?by=artist")).toHaveLength(0);
  expect(await items("?by=second")).toMatchObject([{ credit: null, parent: null }]);
});
