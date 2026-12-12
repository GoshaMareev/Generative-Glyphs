import type { Role, Format } from "./admin-data";
import type { GlyphSettings, LabDocument } from "./lab-document";

export type Provider = "github" | "google";
export interface GGUser {
  moderator?: number;
  role: Role;
  id: string;
  login: string;
  name: string;
  avatar: string;
  provider: Provider;
  linked: Provider[];
}

export interface MeResponse {
  announcement?: string;
  providers: Provider[];
  user: GGUser | null;
}
export interface ProjectInfo {
  folder?: string;
  tags?: string;
  trashed?: number;
  id: string;
  name: string;
  updated: number;
  revision?: number;
  preview: GlyphSettings;
}
export interface Target {
  account: string;
  project: string;
}

export async function fetchMe(): Promise<MeResponse> {
  try {
    const r = await fetch("/api/me", { signal: AbortSignal.timeout(8000) });
    if (r.ok && r.headers.get("content-type")?.includes("application/json")) {
      const me = await r.json();
      if (Array.isArray(me.providers)) return me;
    }
  } catch {
    /* offline guest */
  }
  return { providers: [], user: null };
}

export function metric(
  account: string,
  event: { kind: "export"; format: Format } | { kind: "error"; detail: "network" | "export" },
) {
  if (!account) return;
  // Never transmit project content, filenames or exception strings.
  void fetch("/api/events", {
    method: "POST",
    headers: { "content-type": "application/json", "x-account": account },
    body: JSON.stringify(event),
    keepalive: true,
  }).catch(() => {});
}

export async function request<T>(
  account: string,
  path: string,
  method = "GET",
  data?: unknown,
  revision?: string,
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: {
      "x-account": account,
      ...(data ? { "content-type": "application/json" } : {}),
      ...(revision ? { "x-gallery-revision": revision } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(15000),
  }).catch((e) => {
    if (path.startsWith("/api/projects")) metric(account, { kind: "error", detail: "network" });
    throw e;
  });
  if (!response.ok) {
    if (path === "/api/community" && [400, 429].includes(response.status))
      throw Error((await response.json()).error);
    if (response.status === 409) throw new Error("conflict");
    if ([401, 403].includes(response.status)) {
      if (path.startsWith("/api/projects")) window.dispatchEvent(new Event("gg-session-changed"));
      throw new Error("Session changed. Reload to reconnect.");
    }
    throw new Error("Could not update your library. Please try again.");
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
export const listProjects = (account: string) => request<ProjectInfo[]>(account, "/api/projects");
export const createProject = (account: string, name: string, document: LabDocument, copyOf?: string) =>
  request<{ id: string }>(account, "/api/projects", "POST", { name, document, copyOf });

export type GalleryResponse = { ok: true; gallery: unknown; revision: string } | { ok: false };

export async function fetchGallery({ account, project }: Target): Promise<GalleryResponse> {
  try {
    const data = await request<{ gallery: unknown; revision: string }>(account, "/api/projects/" + project);
    return { ok: true, ...data };
  } catch {
    return { ok: false };
  }
}

export async function saveGallery(
  document: LabDocument,
  revision: string | undefined,
  { account, project }: Target,
): Promise<{ revision: string } | false | "conflict"> {
  try {
    return await request<{ revision: string }>(
      account,
      "/api/projects/" + project,
      "PUT",
      { document },
      revision,
    );
  } catch (e) {
    return e instanceof Error && e.message === "conflict" ? "conflict" : false;
  }
}
