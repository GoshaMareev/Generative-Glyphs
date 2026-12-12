import { clamp, DEFAULT_PARAMS, GNode, Mode, MODE_LIST, Palette, ParamKey, Params } from "./glyph-core";

export const SAVE_KEY = "generative-glyphs.hybrid.v1";
export const MAX_NODES = 400;
export const MAX_DOCUMENT_LENGTH = 600000;
export const FONTS = [
  "Instrument Serif",
  "Cabinet Grotesk",
  "General Sans",
  "Geist Mono",
  "Noto Sans Variable",
  "Noto Serif Variable",
];

export interface GlyphSettings {
  char: string;
  mode: Mode;
  params: Params;
  theme: "light" | "dark";
  palette: Palette;
  font: string;
  seed: number;
  loop: boolean;
  duration: number;
  locks: ParamKey[];
}

export interface LabDocument extends GlyphSettings {
  schemaVersion: 2;
  timeline: string[];
  timings?: { weight: number; ease: string }[];
  pingPong?: boolean;
  fixed?: ParamKey[];
  alphabet: AlphabetSettings;
  nodes: GNode[];
  activeId: string | null;
  mateId: string | null;
  mut: string;
}

export const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
export const russian = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя";
export const digits = "0123456789";
export const repertoire = letters + russian + digits;
export type AlphabetSettings = {
  chars: string;
  columns: number;
  gap: number;
  background: boolean;
  overrides: Record<string, { scale: number; x: number; y: number }>;
};
export const defaultAlphabet: AlphabetSettings = {
  chars: repertoire,
  columns: 12,
  gap: 12,
  background: true,
  overrides: {},
};
export const genes = Object.keys(DEFAULT_PARAMS) as ParamKey[];
const bounded = (n: unknown, lo: number, hi: number, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
export function characters(str: string) {
  return [...new Set(Array.from(str).filter((c) => c.trim()))].slice(0, 256).join("");
}
function alphabet(value: unknown): AlphabetSettings {
  const a = record(value) || {},
    offsets = record(a.overrides) || {};
  const overrides: AlphabetSettings["overrides"] = {};
  for (const [ch, raw] of Object.entries(offsets).slice(0, 256)) {
    const v = record(raw);
    if (!v || [...ch].length !== 1) continue;
    overrides[ch] = {
      scale: bounded(v.scale, 0.4, 1.5, 1),
      x: bounded(v.x, -0.3, 0.3, 0),
      y: bounded(v.y, -0.3, 0.3, 0),
    };
  }
  return {
    chars: typeof a.chars === "string" ? characters(a.chars) : repertoire,
    columns: Math.round(bounded(a.columns, 2, 20, 12)),
    gap: Math.round(bounded(a.gap, 0, 64, 12)),
    background: a.background !== false,
    overrides,
  };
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
    font:
      typeof d.font === "string" && (FONTS.includes(d.font) || /^local-[a-f0-9]{64}$/.test(d.font))
        ? d.font
        : FONTS[0],
    seed: Math.floor(bounded(d.seed, 0, 4294967295, 5653)),
    loop: d.loop === true,
    duration: Math.round(bounded(d.duration, 1, 8, 3)),
    locks: genes.filter((k) => Array.isArray(d.locks) && d.locks.includes(k)),
    palette: {
      ...(color(palette.gradient) ? { gradient: color(palette.gradient) } : {}),
      ink: color(palette.ink),
      accent: color(palette.accent),
    },
  };
}

// Local storage, cloud and legacy documents share one trust boundary.
// Normalize visual settings; reject ambiguous or broken lineage topology.
export function normalizeDocument(value: unknown): LabDocument | null {
  const d = record(value);
  if (!d || (d.schemaVersion !== undefined && d.schemaVersion !== 1 && d.schemaVersion !== 2)) return null;
  if (!Array.isArray(d.nodes) || !d.nodes.length || d.nodes.length > MAX_NODES) return null;
  const nodes: GNode[] = [];
  const ids = new Set<string>();
  for (const value of d.nodes) {
    const n = record(value);
    if (!n || typeof n.id !== "string" || !n.id || n.id.length > 80 || ids.has(n.id)) return null;
    const glyph = normalizeGlyph({ font: d.font, palette: d.palette, seed: d.seed, ...n });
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
      font: glyph.font,
      palette: glyph.palette,
      seed: glyph.seed,
      favorite: n.favorite === true,
      color: color(n.color),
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
    schemaVersion: 2,
    timings: Array.isArray(d.timings)
      ? d.timings.slice(0, 32).map((row) => ({
          weight: bounded(row?.weight, 0.1, 5, 1),
          ease: ["linear", "in", "out", "hold"].includes(row?.ease) ? row.ease : "smooth",
        }))
      : [],
    pingPong: d.pingPong === true,
    fixed: genes.filter((k) => Array.isArray(d.fixed) && d.fixed.includes(k)),
    timeline: Array.isArray(d.timeline)
      ? d.timeline.filter((v): v is string => typeof v === "string" && ids.has(v)).slice(0, 32)
      : [],
    alphabet: alphabet(d.alphabet),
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
      seed: d.seed,
      duration: d.duration,
      loop: d.loop,
      locks: d.locks,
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
