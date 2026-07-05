// Pure, dependency-free helpers for the Generative Glyphs auth/API Worker.
// Kept separate from index.ts so they can be unit-tested under Node/Vitest
// without the Cloudflare runtime.

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  header.split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i < 0) return;
    const k = part.slice(0, i).trim();
    const val = part.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(val);
  });
  return out;
}

export interface CookieOptions {
  maxAge?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "Lax" | "Strict" | "None";
  path?: string;
}

export function serializeCookie(name: string, value: string, opts: CookieOptions = {}): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${opts.path || "/"}`);
  if (opts.maxAge != null) parts.push(`Max-Age=${Math.floor(opts.maxAge)}`);
  if (opts.httpOnly) parts.push("HttpOnly");
  if (opts.secure) parts.push("Secure");
  parts.push(`SameSite=${opts.sameSite || "Lax"}`);
  return parts.join("; ");
}

// Random URL-safe hex token from the platform CSPRNG (globalThis.crypto).
export function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function buildAuthorizeUrl(clientId: string, redirectUri: string, state: string, scope = "read:user"): string {
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope,
    state,
    allow_signup: "true",
  });
  return "https://github.com/login/oauth/authorize?" + q.toString();
}

// Accept a gallery document only if it looks like a saved lab state and is not
// absurdly large. Returns the parsed object or null.
export function sanitizeGallery(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  if (!Array.isArray(d.nodes) || d.nodes.length === 0 || d.nodes.length > 400) return null;
  const ok = (d.nodes as unknown[]).every((n) => {
    if (!n || typeof n !== "object") return false;
    const node = n as Record<string, unknown>;
    return typeof node.id === "string" && typeof node.char === "string" && !!node.params && typeof node.params === "object";
  });
  if (!ok) return null;
  return d;
}
