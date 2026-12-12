import { base64url, createRemoteJWKSet, jwtVerify } from "jose";
import { parseDocument } from "../src/lab-document";
import { buildAuthorizeUrl, parseCookies, randomToken, serializeCookie } from "./lib";
import { error, insertProject, type Env } from "./projects";

type Provider = "google" | "github";
interface Identity {
  subject: string;
  name: string;
  login: string;
  avatar: string;
}
const SESSION = "__Host-gg_session";
const FLOW = "__Host-gg_flow";
const TTL = 30 * 24 * 3600;
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const cookie = (key: string, value: string, maxAge = 0) =>
  serializeCookie(key, value, { httpOnly: true, secure: true, maxAge });
const digest = async (value: string) =>
  base64url.encode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
const cookies = (req: Request) => parseCookies(req.headers.get("cookie"));

export function providers(env: Env) {
  return (["google", "github"] as const).filter(
    (p) =>
      env.DB &&
      (p === "google"
        ? env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        : env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
  );
}

export async function session(req: Request, env: Env) {
  const sid = cookies(req)[SESSION];
  if (!sid || !env.DB) return null;
  return env.DB.prepare(
    `SELECT a.id,a.name,a.role,a.moderator,a.last_seen,s.provider,i.login,i.avatar FROM sessions s
    JOIN accounts a ON a.id=s.owner JOIN identities i ON i.owner=s.owner AND i.provider=s.provider
    WHERE a.status='active' AND s.digest=? AND s.expires>?`,
  )
    .bind(await digest(sid), Date.now())
    .first<{
      id: string;
      name: string;
      moderator: number;
      role: "user" | "admin";
      last_seen: number | null;
      provider: Provider;
      login: string;
      avatar: string;
    }>();
}

function redirect(result: string, sid?: string) {
  const headers = new Headers({
    location: "/?auth=" + result,
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
  });
  headers.append("set-cookie", cookie(FLOW, ""));
  if (sid) headers.append("set-cookie", cookie(SESSION, sid, TTL));
  return new Response(null, { status: 303, headers });
}

async function profile(
  provider: Provider,
  env: Env,
  redirectUri: string,
  code: string,
  verifier: string,
  nonce: string,
): Promise<Identity> {
  const google = provider === "google";
  const clientId = google ? env.GOOGLE_CLIENT_ID! : env.GITHUB_CLIENT_ID!;
  const response = await fetch(
    google ? "https://oauth2.googleapis.com/token" : "https://github.com/login/oauth/access_token",
    {
      method: "POST",
      headers: { accept: "application/json" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: google ? env.GOOGLE_CLIENT_SECRET! : env.GITHUB_CLIENT_SECRET!,
        code,
        code_verifier: verifier,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      }),
    },
  );
  if (!response.ok) throw Error();
  const tokens = await (response.json() as Promise<{ id_token?: string; access_token?: string }>);
  if (google && tokens.id_token) {
    const { payload } = await jwtVerify(tokens.id_token, googleKeys, {
      algorithms: ["RS256"],
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
      requiredClaims: ["exp", "iat", "sub"],
    });
    if (!payload.sub || payload.nonce !== nonce || (payload.azp && payload.azp !== clientId)) throw Error();
    const name = typeof payload.name === "string" ? payload.name : "Google user";
    return {
      subject: payload.sub,
      name,
      login: name,
      avatar: typeof payload.picture === "string" ? payload.picture : "",
    };
  }
  if (google || !tokens.access_token) throw Error();
  const gh = await fetch("https://api.github.com/user", {
    headers: {
      authorization: "Bearer " + tokens.access_token,
      "user-agent": "generative-glyphs",
      accept: "application/vnd.github+json",
    },
  });
  if (!gh.ok) throw Error();
  const data = await (gh.json() as Promise<{ id: number; login: string; name?: string; avatar_url: string }>);
  if (!Number.isSafeInteger(data.id) || !data.login) throw Error();
  return {
    subject: String(data.id),
    name: data.name || data.login,
    login: data.login,
    avatar: data.avatar_url,
  };
}

// A provider identity is unique. Only a link explicitly started in the same session
// may add a new identity to an account. Never merge existing libraries by email.
export async function signIn(env: Env, provider: Provider, identity: Identity, linkOwner?: string) {
  const db = env.DB;
  const { subject, login, name, avatar } = identity;
  const known = await db
    .prepare("SELECT owner FROM identities WHERE provider=? AND subject=?")
    .bind(provider, subject)
    .first<string>("owner");
  if (linkOwner && known && known !== linkOwner) return redirect("taken");
  const owner = known || linkOwner || crypto.randomUUID();
  if (
    (known || linkOwner) &&
    (await db.prepare("SELECT 1 FROM accounts WHERE id=? AND status='blocked'").bind(owner).first())
  )
    return redirect("blocked");
  const batch = [];
  if (!known) {
    if (!linkOwner && (await db.prepare("SELECT 1 FROM service WHERE registration=0").first()))
      return redirect("closed");
    if (
      linkOwner &&
      (await db
        .prepare("SELECT 1 FROM identities WHERE owner=? AND provider=?")
        .bind(owner, provider)
        .first())
    )
      return redirect("taken");
    if (!linkOwner)
      batch.push(db.prepare("INSERT INTO accounts(id,name) VALUES(?,?)").bind(owner, name.slice(0, 64)));
    batch.push(
      db
        .prepare("INSERT INTO identities(owner,provider,subject,login,avatar) VALUES(?,?,?,?,?)")
        .bind(owner, provider, subject, login, avatar),
    );
    if (provider === "github") {
      const raw = await env.GG_KV.get("gallery:" + subject);
      if (raw !== null) {
        const doc = parseDocument(raw);
        if (!doc) return redirect("migration");
        batch.push(insertProject(db, owner, crypto.randomUUID(), "GitHub gallery", doc));
      }
    }
  } else {
    batch.push(
      db
        .prepare("UPDATE identities SET login=?,avatar=? WHERE owner=? AND provider=?")
        .bind(login, avatar, owner, provider),
    );
  }
  const sid = randomToken();
  batch.push(db.prepare("DELETE FROM sessions WHERE expires<=?").bind(Date.now()));
  if (!linkOwner)
    batch.push(
      db
        .prepare("INSERT INTO sessions(digest,owner,provider,expires) VALUES(?,?,?,?)")
        .bind(await digest(sid), owner, provider, Date.now() + TTL * 1000),
    );
  await db.batch(batch);
  return linkOwner ? redirect("linked") : redirect("ok", sid);
}

export async function auth(req: Request, env: Env, url: URL) {
  const path = url.pathname;
  const jar = cookies(req);
  if (path === "/auth/logout") {
    if (req.method !== "POST") return error(405, "method_not_allowed");
    if (jar[SESSION] && req.headers.get("x-account") !== (await session(req, env))?.id)
      return error(403, "account_changed");
    if (jar[SESSION])
      await env.DB.prepare("DELETE FROM sessions WHERE digest=?")
        .bind(await digest(jar[SESSION]))
        .run();
    const headers = new Headers();
    headers.append("set-cookie", cookie(SESSION, ""));
    headers.append("set-cookie", cookie("gg_sess", ""));
    return new Response(null, { status: 204, headers });
  }
  const provider = path.startsWith("/auth/google/") ? "google" : "github";
  const callback = provider === "google" ? "/auth/google/callback" : "/auth/callback";
  const uri = url.origin + callback;
  const linking = path === "/auth/" + provider + "/link";
  if (!providers(env).includes(provider)) return redirect("unconfigured");
  if (path === "/auth/login" || path === "/auth/" + provider + "/login" || linking) {
    if (req.method !== (linking ? "POST" : "GET")) return error(405, "method_not_allowed");
    const user = await session(req, env);
    if (linking && (!user || user.id !== url.searchParams.get("account"))) return redirect("denied");
    if (!linking && user) return redirect("denied");
    const state = randomToken(),
      verifier = randomToken(),
      nonce = randomToken();
    const target =
      provider === "google"
        ? new URL("https://accounts.google.com/o/oauth2/v2/auth")
        : new URL(buildAuthorizeUrl(env.GITHUB_CLIENT_ID!, uri, state));
    if (provider === "google")
      target.search = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID!,
        redirect_uri: uri,
        response_type: "code",
        scope: "openid profile",
        nonce,
        state,
      }).toString();
    target.searchParams.set("prompt", "select_account");
    target.searchParams.set("code_challenge", await digest(verifier));
    target.searchParams.set("code_challenge_method", "S256");
    const flow = [provider, state, verifier, nonce, linking ? await digest(jar[SESSION]) : ""].join(".");
    return new Response(null, {
      status: 303,
      headers: { location: target.href, "cache-control": "no-store", "set-cookie": cookie(FLOW, flow, 600) },
    });
  }
  if (path !== callback || req.method !== "GET") return error(404, "not_found");
  const [source, state, verifier, nonce, link] = (jar[FLOW] || "").split(".");
  const code = url.searchParams.get("code");
  if (!code || !state || source !== provider || state !== url.searchParams.get("state"))
    return redirect("denied");
  const current = await session(req, env);
  if (link ? !current || link !== (await digest(jar[SESSION])) : current) return redirect("denied");
  try {
    const identity = await profile(provider, env, uri, code, verifier, nonce);
    return await signIn(env, provider, identity, current?.id);
  } catch {
    return redirect("error");
  }
}
