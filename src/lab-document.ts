import { clamp, DEFAULT_PARAMS, GNode, Mode, MODE_LIST, Palette, ParamKey, Params } from "./glyph-core";

export const SAVE_KEY = "generative-glyphs.hybrid.v1";
export const MAX_NODES = 400;
export const MAX_DOCUMENT_LENGTH = 600000;
export const FONTS = ["Instrument Serif", "Cabinet Grotesk", "General Sans", "Geist Mono"];

export interface GlyphSettings {
  char: string;
  mode: Mode;
  params: Params;
  theme: "light" | "dark";
  palette: Palette;
  font: string;
}

export interface LabDocument extends GlyphSettings {
  schemaVersion: 1;
  nodes: GNode[];
  activeId: string | null;
  mateId: string | null;
  mut: string;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function params(value: unknown): Params {
  const input = record(value) || {};
  const output = { ...DEFAULT_PARAMS };
  for (const key of Object.keys(output) as ParamKey[]) {
    const v = input[key];
    if (typeof v === "number" && Number.isFinite(v)) output[key] = clamp(v);
  }
  return output;
}

function mode(value: unknown): Mode {
  return MODE_LIST.some(({ m }) => m === value) ? (value as Mode) : "dots";
}

function color(value: unknown): string {
  return typeof value === "string" && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value) ? value : "";
}

export function normalizeGlyph(value: unknown): GlyphSettings | null {
  const d = record(value);
  if (!d || typeof d.char !== "string" || !d.char || !record(d.params)) return null;
  const palette = record(d.palette) || {};
  return {
    char: Array.from(d.char).slice(0, 6).join(""),
    mode: mode(d.mode),
    params: params(d.params),
    theme: d.theme === "dark" ? "dark" : "light",
    font: FONTS.includes(d.font as string) ? (d.font as string) : FONTS[0],
    palette: { ink: color(palette.ink), accent: color(palette.accent) },
  };
}

// Local storage, cloud and legacy documents share one trust boundary.
// Normalize visual settings; reject ambiguous or broken lineage topology.
export function normalizeDocument(value: unknown): LabDocument | null {
  const d = record(value);
  if (!d || (d.schemaVersion !== undefined && d.schemaVersion !== 1)) return null;
  if (!Array.isArray(d.nodes) || !d.nodes.length || d.nodes.length > MAX_NODES) return null;
  const nodes: GNode[] = [];
  const ids = new Set<string>();
  for (const value of d.nodes) {
    const n = record(value);
    if (!n || typeof n.id !== "string" || !n.id || n.id.length > 80 || ids.has(n.id)) return null;
    const glyph = normalizeGlyph(n);
    if (!glyph) return null;
    if (
      (n.parent != null && typeof n.parent !== "string") ||
      (n.parent2 != null && typeof n.parent2 !== "string")
    )
      return null;
    ids.add(n.id);
    nodes.push({
      id: n.id,
      char: glyph.char,
      mode: glyph.mode,
      params: glyph.params,
      kind: typeof n.kind === "string" ? n.kind.slice(0, 18) : "root",
      parent: (n.parent as string | null) ?? null,
      parent2: (n.parent2 as string | null) ?? null,
      ...(typeof n.label === "string" ? { label: n.label.slice(0, 18) } : {}),
    });
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const visiting = new Set<string>(),
    visited = new Set<string>();
  const visit = (id: string): boolean => {
    if (visiting.has(id)) return false;
    if (visited.has(id)) return true;
    const node = byId.get(id);
    if (!node) return false;
    if (node.parent2 && (!node.parent || node.parent === node.parent2)) return false;
    visiting.add(id);
    for (const parent of [node.parent, node.parent2]) {
      if (parent !== null && !visit(parent)) return false;
    }
    visiting.delete(id);
    visited.add(id);
    return true;
  };
  if (!nodes.every((n) => visit(n.id))) return null;
  const activeId =
    d.activeId === null
      ? null
      : typeof d.activeId === "string" && ids.has(d.activeId)
        ? d.activeId
        : nodes[0].id;
  const fallback = byId.get(activeId || "") || nodes[0];
  const glyph = normalizeGlyph({
    ...d,
    char: d.char ?? fallback.char,
    params: d.params ?? fallback.params,
    mode: d.mode ?? fallback.mode,
  });
  if (!glyph) return null;
  const mutations = ["random", "soften", "sharpen", "grow", "erode", "distort", "pulse"];
  return {
    schemaVersion: 1,
    nodes,
    activeId,
    mateId: typeof d.mateId === "string" && ids.has(d.mateId) && d.mateId !== activeId ? d.mateId : null,
    mut: mutations.includes(d.mut as string) ? (d.mut as string) : "random",
    ...glyph,
  };
}

export function parseDocument(raw: string | null): LabDocument | null {
  if (!raw || raw.length > MAX_DOCUMENT_LENGTH) return null;
  try {
    return normalizeDocument(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function parseSharedGlyph(raw: string): (GlyphSettings & { time: number }) | null {
  if (raw.length > 12000) return null;
  try {
    const d = JSON.parse(decodeURIComponent(raw));
    const glyph = normalizeGlyph({
      char: d.c,
      mode: d.m,
      params: d.p,
      font: d.f,
      palette: d.pal,
      theme: d.th,
    });
    if (!glyph) return null;
    return {
      ...glyph,
      time: typeof d.t === "number" && Number.isFinite(d.t) && d.t >= 0 && d.t <= 1e9 ? d.t : 0,
    };
  } catch {
    return null;
  }
}
