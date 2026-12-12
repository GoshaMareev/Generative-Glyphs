import { request } from "../auth";
import { normalizeGlyph, type GlyphSettings } from "../lab-document";
import { readLocal } from "./document";
export interface Preferences {
  freeze?: boolean;
  res?: string;
  presets?: Record<string, GlyphSettings>;
  palettes?: Record<string, GlyphSettings>;
}
const reads = new Map<string, Promise<Preferences>>();
export function preferences(owner: string) {
  const active = reads.get(owner);
  if (active) return active;
  const promise = load(owner).finally(() => reads.delete(owner));
  reads.set(owner, promise);
  return promise;
}
async function load(owner: string): Promise<Preferences> {
  const raw = owner
    ? await request<Preferences>(owner, "/api/preferences")
    : JSON.parse(readLocal("gg.preferences") || "{}");
  function entries(obj?: Record<string, GlyphSettings>) {
    return Object.fromEntries(
      Object.entries(obj || {})
        .slice(0, 40)
        .flatMap(([k, v]) => {
          const g = normalizeGlyph(v);
          return g ? [[k, g]] : [];
        }),
    );
  }
  return {
    freeze: raw.freeze === true,
    res: ["512", "1k", "2k", "4k"].includes(raw.res) ? raw.res : "1k",
    presets: entries(raw.presets),
    palettes: entries(raw.palettes),
  };
}
export async function savePreferences(owner: string, changes: Preferences) {
  const next = { ...(await preferences(owner)), ...changes };
  if (owner) await request(owner, "/api/preferences", "PUT", next);
  else localStorage.setItem("gg.preferences", JSON.stringify(next));
  return next;
}
