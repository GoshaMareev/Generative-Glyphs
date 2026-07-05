// Thin client for the Worker's auth/gallery API. Every call fails soft: in dev
// (no Worker) or before OAuth is configured, /api/* 404s and we simply report
// "not configured / signed out" so the static app keeps working unchanged.

export interface GGUser {
  login: string;
  name: string | null;
  avatar: string;
}

export interface MeResponse {
  configured: boolean;
  user: GGUser | null;
}

export async function fetchMe(): Promise<MeResponse> {
  try {
    const r = await fetch("/api/me", { credentials: "same-origin" });
    if (!r.ok) return { configured: false, user: null };
    return (await r.json()) as MeResponse;
  } catch {
    return { configured: false, user: null };
  }
}

export async function fetchGallery(): Promise<any | null> {
  try {
    const r = await fetch("/api/gallery", { credentials: "same-origin" });
    if (!r.ok) return null;
    const d = await r.json();
    return d && d.gallery ? d.gallery : null;
  } catch {
    return null;
  }
}

export async function saveGallery(doc: unknown): Promise<boolean> {
  try {
    const r = await fetch("/api/gallery", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(doc),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export async function logout(): Promise<void> {
  try {
    await fetch("/auth/logout", { method: "POST", credentials: "same-origin" });
  } catch {
    /* ignore */
  }
}
