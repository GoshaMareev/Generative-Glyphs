// Generative Glyphs — Cloudflare Worker.
//
// Serves the static SPA (via the ASSETS binding) and adds a small backend for
// "Sign in with GitHub" + a per-user cloud gallery. GitHub OAuth requires a
// server-side code→token exchange (the client secret must never reach the
// browser), so that flow lives here.
//
// Sessions are opaque random ids stored server-side in KV (`sess:<id>` → user);
// no tokens are kept at rest — the GitHub access token is used once in the
// callback to read the profile, then discarded.

import { buildAuthorizeUrl, parseCookies, randomToken, sanitizeGallery, serializeCookie } from "./lib";

interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  GG_KV: KVNamespace;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
}

interface SessionUser {
  id: number;
  login: string;
  name: string | null;
  avatar: string;
}

const SESSION_COOKIE = "gg_sess";
const STATE_COOKIE = "gg_oauth_state";
const SESSION_TTL = 60 * 60 * 24 * 30; // 30 days

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

async function getSession(req: Request, env: Env): Promise<SessionUser | null> {
  const sid = parseCookies(req.headers.get("cookie"))[SESSION_COOKIE];
  if (!sid) return null;
  const raw = await env.GG_KV.get("sess:" + sid);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SessionUser;
  } catch {
    return null;
  }
}

function isConfigured(env: Env): boolean {
  return !!(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);
}

async function handleLogin(req: Request, env: Env, url: URL): Promise<Response> {
  if (!isConfigured(env)) return Response.redirect(url.origin + "/?auth=unconfigured", 302);
  const state = randomToken(16);
  const redirectUri = url.origin + "/auth/callback";
  const location = buildAuthorizeUrl(env.GITHUB_CLIENT_ID!, redirectUri, state);
  return new Response(null, {
    status: 302,
    headers: {
      location,
      "set-cookie": serializeCookie(STATE_COOKIE, state, {
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
        maxAge: 600,
      }),
    },
  });
}

async function handleCallback(req: Request, env: Env, url: URL): Promise<Response> {
  if (!isConfigured(env)) return Response.redirect(url.origin + "/?auth=unconfigured", 302);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieState = parseCookies(req.headers.get("cookie"))[STATE_COOKIE];
  if (!code || !state || !cookieState || state !== cookieState) {
    console.log("callback: state check failed", {
      hasCode: !!code,
      hasState: !!state,
      hasCookie: !!cookieState,
      match: state === cookieState,
    });
    return Response.redirect(url.origin + "/?auth=denied&r=state", 302);
  }

  // Exchange the code for an access token.
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: url.origin + "/auth/callback",
    }),
  });
  const tokenData = (await tokenRes.json().catch(() => null)) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  } | null;
  const token = tokenData?.access_token;
  if (!token) {
    console.log("callback: token exchange failed", {
      status: tokenRes.status,
      error: tokenData?.error,
      desc: tokenData?.error_description,
    });
    return Response.redirect(url.origin + "/?auth=error&r=token", 302);
  }

  // Read the profile once, then discard the token.
  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      authorization: "Bearer " + token,
      "user-agent": "generative-glyphs",
      accept: "application/vnd.github+json",
    },
  });
  const gh = (await userRes.json().catch(() => null)) as {
    id: number;
    login: string;
    name: string | null;
    avatar_url: string;
  } | null;
  if (!gh || typeof gh.id !== "number") {
    console.log("callback: user fetch failed", { status: userRes.status });
    return Response.redirect(url.origin + "/?auth=error&r=user", 302);
  }
  console.log("callback: success", { login: gh.login });

  const user: SessionUser = { id: gh.id, login: gh.login, name: gh.name ?? null, avatar: gh.avatar_url };
  const sid = randomToken(32);
  await env.GG_KV.put("sess:" + sid, JSON.stringify(user), { expirationTtl: SESSION_TTL });

  const headers = new Headers({ location: url.origin + "/?auth=ok" });
  headers.append(
    "set-cookie",
    serializeCookie(SESSION_COOKIE, sid, {
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      maxAge: SESSION_TTL,
    }),
  );
  // Clear the transient state cookie.
  headers.append(
    "set-cookie",
    serializeCookie(STATE_COOKIE, "", { httpOnly: true, secure: true, maxAge: 0 }),
  );
  return new Response(null, { status: 302, headers });
}

async function handleLogout(req: Request, env: Env): Promise<Response> {
  const sid = parseCookies(req.headers.get("cookie"))[SESSION_COOKIE];
  if (sid) await env.GG_KV.delete("sess:" + sid);
  return new Response(null, {
    status: 204,
    headers: {
      "set-cookie": serializeCookie(SESSION_COOKIE, "", { httpOnly: true, secure: true, maxAge: 0 }),
    },
  });
}

async function revision(raw: string | null) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw || ""));
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, "0")).join("");
}
async function handleApi(req: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;

  if (path === "/api/me") {
    const user = await getSession(req, env);
    return json({ configured: isConfigured(env), user: user ? publicUser(user) : null });
  }

  if (path === "/api/gallery") {
    const user = await getSession(req, env);
    if (!user) return json({ error: "unauthorized" }, 401);

    if (req.method === "GET") {
      const raw = await env.GG_KV.get("gallery:" + user.id);
      return json({ gallery: raw ? JSON.parse(raw) : null, revision: await revision(raw) });
    }
    if (req.method === "PUT") {
      const body = await req.json().catch(() => null);
      const clean = sanitizeGallery(body);
      if (!clean) return json({ error: "invalid" }, 400);
      const serialized = JSON.stringify(clean);
      if (serialized.length > 600000) return json({ error: "too_large" }, 413);
      // KV is eventually consistent. This detects observed drift, not an atomic CAS.
      const previous = await env.GG_KV.get("gallery:" + user.id);
      const expected = req.headers.get("x-gallery-revision");
      if (
        expected
          ? expected !== (await revision(previous))
          : previous && JSON.parse(previous).schemaVersion === 2
      )
        return json({ error: "conflict" }, 409);
      await env.GG_KV.put("gallery:" + user.id, serialized);
      return json({ ok: true, revision: await revision(serialized) });
    }
    return json({ error: "method_not_allowed" }, 405);
  }

  return json({ error: "not_found" }, 404);
}

function publicUser(u: SessionUser) {
  return { login: u.login, name: u.name, avatar: u.avatar };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === "/auth/login") return await handleLogin(req, env, url);
      if (p === "/auth/callback") return await handleCallback(req, env, url);
      if (p === "/auth/logout") return await handleLogout(req, env);
      if (p.startsWith("/api/")) return await handleApi(req, env, url);
    } catch {
      return json({ error: "server_error" }, 500);
    }
    // Everything else is the static SPA.
    return env.ASSETS.fetch(req);
  },
};

// Minimal ambient types so this file is self-contained (worker/ is bundled by
// wrangler/esbuild and is not part of the app's tsc build).
interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}
