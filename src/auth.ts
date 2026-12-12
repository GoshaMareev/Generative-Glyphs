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

export type GalleryResponse = { ok: true; gallery: unknown | null; revision?: string } | { ok: false };

export async function fetchGallery(): Promise<GalleryResponse> {
  try {
    const r = await fetch("/api/gallery", { credentials: "same-origin" });
    if (!r.ok) return { ok: false };
    const d = await r.json();
    if (!d || !("gallery" in d)) return { ok: false };
    return { ok: true, gallery: d.gallery, revision: d.revision };
  } catch {
    return { ok: false };
  }
}

export async function saveGallery(
  doc: unknown,
  revision?: string,
): Promise<boolean | { revision: string } | "conflict"> {
  try {
    const r = await fetch("/api/gallery", {
      method: "PUT",
      credentials: "same-origin",
      headers: {
        "content-type": "application/json",
        ...(revision ? { "x-gallery-revision": revision } : {}),
      },
      body: JSON.stringify(doc),
    });
    if (r.status === 409) return "conflict";
    return r.ok ? await r.json() : false;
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
