import { initialNodes } from "../glyph-core";
import { normalizeDocument, parseDocument, SAVE_KEY, type LabDocument } from "../lab-document";
import { createProject, fetchMe, listProjects, type MeResponse, type ProjectInfo } from "../auth";
import { readLocal, serialized } from "./document";

export const fresh = () => normalizeDocument({ nodes: initialNodes() })!;
const titles = "gg.local.title.";
export const keyFor = (id: string, owner?: string) =>
  owner ? "gg.draft." + owner + "." + id : id === "default" ? SAVE_KEY : "gg.local.doc." + id;
const last = (owner?: string) => "gg.last." + (owner || "guest");
export function remember(id: string, owner?: string) {
  try {
    localStorage.setItem(last(owner), id);
  } catch {
    /* storage unavailable */
  }
}
export const title = (id: string) => readLocal(titles + id) || "Untitled";
export function renameGuest(id: string, name: string) {
  localStorage.setItem(titles + id, name);
}
export function createGuest(name: string, doc: LabDocument) {
  const id = crypto.randomUUID();
  renameGuest(id, name);
  try {
    localStorage.setItem("gg.updated." + id, String(Date.now()));
    localStorage.setItem(keyFor(id), serialized(doc));
  } catch (e) {
    deleteGuest(id);
    throw e;
  }
  return id;
}
export function deleteGuest(id: string) {
  localStorage.removeItem(keyFor(id));
  localStorage.removeItem(titles + id);
  localStorage.removeItem("gg.updated." + id);
}
export function guestList(): ProjectInfo[] {
  const ids = new Set<string>();
  if (readLocal(SAVE_KEY)) ids.add("default");
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(titles)) ids.add(key.slice(titles.length));
  }
  return Array.from(ids).flatMap((id) => {
    const doc = parseDocument(readLocal(keyFor(id)));
    return doc
      ? [{ id, name: title(id), updated: Number(readLocal("gg.updated." + id)) || 0, preview: doc }]
      : [];
  });
}

export interface Workspace extends MeResponse {
  project: string;
  name: string;
  notice?: string;
}
const messages: Record<string, string> = {
  blocked: "Access to this account has been suspended. Guest projects are still available.",
  denied: "Sign-in cancelled. Your projects are unchanged.",
  unconfigured: "This sign-in method is unavailable.",
  error: "Sign-in failed. Please try again.",
  taken: "This sign-in already belongs to another account.",
  linked: "Sign-in method connected.",
  migration: "Could not import your GitHub gallery. The original is intact.",
};
export async function openWorkspace(): Promise<Workspace> {
  const me = await fetchMe();
  const result = new URLSearchParams(location.search).get("auth") || "";
  let notice = Object.hasOwn(messages, result) ? messages[result] : "";
  const owner = me.user?.id;
  let project = readLocal(last(owner)) || "default";
  let name = title(project);
  if (owner) {
    const list = await listProjects(owner);
    const current = list.find((p) => p.id === project) || list[0];
    project = current?.id || "";
    name = current?.name || "Untitled";
    if (result === "ok") {
      const copy = sessionStorage.getItem("gg.copy");
      sessionStorage.removeItem("gg.copy");
      if (copy) {
        const doc = parseDocument(readLocal(keyFor(copy)));
        try {
          if (!doc) throw Error();
          name = title(copy);
          project = (await createProject(owner, name, doc)).id;
          notice = "Guest project copied. The original stays on this device.";
        } catch {
          name = current?.name || "Untitled";
          notice = "Could not copy your guest project. It is still on this device.";
        }
      }
    }
    if (!project) project = (await createProject(owner, name, fresh())).id;
  } else if (project !== "default" && !readLocal(keyFor(project))) {
    project = "default";
    name = title(project);
  }
  remember(project, owner);
  return { ...me, project, name, notice };
}
