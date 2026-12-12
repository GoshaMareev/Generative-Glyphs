import { admin, recordActivity, track, issue } from "./admin";
import { auth, providers, session } from "./oauth";
import { error, json, projects, type Env } from "./projects";

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const panel = path === "/admin" || path.startsWith("/admin/");
    if (!panel && !path.startsWith("/auth/") && !path.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      if (req.method !== "GET" && req.headers.get("origin") !== url.origin) return error(403, "origin");
      if (path.startsWith("/auth/")) {
        const response = await auth(req, env, url);
        const dest = response.headers.get("location");
        if (dest === "/?auth=error" || dest === "/?auth=migration")
          await issue(env.DB, dest.endsWith("migration") ? "migration" : "auth");
        return response;
      }
      const user = await session(req, env);
      if (panel) {
        if (user?.role !== "admin")
          return new Response(null, { status: 303, headers: { location: "/", "cache-control": "no-store" } });
        const page = await env.ASSETS.fetch(new Request(url.origin + "/"));
        const headers = new Headers(page.headers);
        headers.set("cache-control", "private, no-store");
        headers.set("x-frame-options", "DENY");
        headers.set("x-robots-tag", "noindex");
        return new Response(page.body, { status: page.status, headers });
      }
      if (
        user &&
        (!user.last_seen ||
          Date.now() - user.last_seen > 300000 ||
          Math.floor(user.last_seen / 86400000) !== Math.floor(Date.now() / 86400000))
      ) {
        await recordActivity(env.DB, user.id).catch(() => console.error("Activity unavailable"));
      }
      if (path === "/api/me" && req.method === "GET") {
        const list = providers(env);
        const linked = user
          ? (
              await env.DB.prepare("SELECT provider FROM identities WHERE owner=?")
                .bind(user.id)
                .all<{ provider: string }>()
            ).results.map((row) => row.provider)
          : [];
        return json({ configured: !!list.length, providers: list, user: user ? { ...user, linked } : null });
      }
      if (!user) return error(401, "unauthorized");
      // Another tab may have switched accounts while this one was editing.
      if (req.headers.get("x-account") !== user.id) return error(403, "account_changed");
      if (path.startsWith("/api/admin/")) {
        if (user.role !== "admin") return error(403, "admin_required");
        return await admin(req, env.DB, url, user.id);
      }
      if (path === "/api/events") return await track(req, env.DB);
      if (path === "/api/me" && req.method === "PATCH") {
        const body = await (req.json() as Promise<{ name?: unknown }>).catch(() => null);
        const name = typeof body?.name === "string" ? body.name.trim() : "";
        if (!name || name.length > 64) return error(400, "invalid_name");
        await env.DB.prepare("UPDATE accounts SET name=? WHERE id=?").bind(name, user.id).run();
        return json({ name });
      }
      if (path === "/api/me" && req.method === "DELETE") {
        if (user.role === "admin") return error(403, "protected_admin");
        const legacy = await env.DB.prepare(
          "SELECT subject FROM identities WHERE owner=? AND provider='github'",
        )
          .bind(user.id)
          .first<string>("subject");
        if (legacy) await env.GG_KV.delete("gallery:" + legacy);
        await env.DB.prepare("DELETE FROM accounts WHERE id=?").bind(user.id).run();
        return json({ ok: true });
      }
      const match = path.match(/^\/api\/projects(?:\/([a-f0-9-]{36}))?$/);
      if (match) {
        const response = await projects(req, env.DB, user.id, match[1]);
        if (response.status === 409) await issue(env.DB, "conflict");
        else if (response.status >= 400 && req.method === "PUT") await issue(env.DB, "sync");
        return response;
      }
      return error(404, "not_found");
    } catch {
      if (env.DB)
        await issue(
          env.DB,
          path.startsWith("/auth/") ? "auth" : path.startsWith("/api/projects") ? "sync" : "server",
        );
      return error(500, "server_error");
    }
  },
};
