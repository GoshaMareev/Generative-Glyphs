// Generative Glyphs — pure core.
// All the deterministic, DOM-free logic behind the lab: the genome model,
// mutation / breeding math, palettes, seeds, and the tiny CSS-string helper
// used to keep the imported design's inline styles verbatim.

export type ParamKey =
  | "scale"
  | "strength"
  | "flow"
  | "weight"
  | "contrast"
  | "spikes"
  | "speed"
  | "pulse"
  | "legibility"
  | "maxwarp"
  | "density";

export type Params = Record<ParamKey, number>;

export type Mode =
  | "dots"
  | "scan"
  | "ribbon"
  | "contour"
  | "hatch"
  | "halftone"
  | "voronoi"
  | "particles"
  | "glitch"
  | "wireframe"
  | "stipple";

export interface GNode {
  id: string;
  char: string;
  kind: string;
  parent: string | null;
  parent2: string | null;
  mode: Mode;
  params: Params;
  label?: string;
  font?: string;
  palette?: Palette;
  seed?: number;
  favorite?: boolean;
  color?: string;
}

export interface Theme {
  bg: string;
  panel: string;
  panel2: string;
  ink: string;
  muted: string;
  line: string;
  lineStrong: string;
  field: string;
  accent: string;
  stage: string;
  glyphInk: string;
  glyphAccent: string;
}

export interface Palette {
  gradient?: string;
  ink: string;
  accent: string;
}

export interface Preset {
  name: string;
  char: string;
  mode: Mode;
  params: Params;
}

export const DEFAULT_PARAMS: Params = {
  scale: 0.42,
  strength: 0.5,
  flow: 0.42,
  weight: 0.55,
  contrast: 0.5,
  spikes: 0.32,
  speed: 0.5,
  pulse: 0.4,
  legibility: 0.72,
  maxwarp: 0.5,
  density: 0.5,
};

export function P(o?: Partial<Params>): Params {
  return { ...DEFAULT_PARAMS, ...(o || {}) };
}

export const THEMES: Record<"light" | "dark", Theme> = {
  light: {
    bg: "#ECE9E2",
    panel: "#F4F1EA",
    panel2: "#FBFAF6",
    ink: "#161410",
    muted: "#8C8879",
    line: "rgba(22,20,16,0.12)",
    lineStrong: "rgba(22,20,16,0.26)",
    field: "#FFFFFF",
    accent: "#D8482B",
    stage: "#E7E4DC",
    glyphInk: "#1B1813",
    glyphAccent: "#D8482B",
  },
  dark: {
    bg: "#0D0D0B",
    panel: "#141412",
    panel2: "#1B1B18",
    ink: "#F1EDE4",
    muted: "#86837B",
    line: "rgba(241,237,228,0.13)",
    lineStrong: "rgba(241,237,228,0.26)",
    field: "#1A1A17",
    accent: "#E85A3D",
    stage: "#100F0D",
    glyphInk: "#EFEBE1",
    glyphAccent: "#E85A3D",
  },
};

export const NAV_LIST: { s: string; t: string }[] = [
  { s: "genome", t: "Genome" },
  { s: "noise", t: "Noise" },
  { s: "shape", t: "Shape" },
  { s: "motion", t: "Motion" },
  { s: "palette", t: "Palette" },
  { s: "export", t: "Export" },
];

export const MODE_LIST: { m: Mode; t: string; d: string }[] = [
  { m: "dots", t: "Dots", d: "point field" },
  { m: "scan", t: "Scanline", d: "h-lines" },
  { m: "ribbon", t: "Ribbon", d: "v-strokes" },
  { m: "contour", t: "Contour", d: "edge stipple" },
  { m: "hatch", t: "Hatch", d: "cross-strokes" },
  { m: "halftone", t: "Halftone", d: "print screen" },
  { m: "voronoi", t: "Voronoi", d: "cell mosaic" },
  { m: "particles", t: "Particles", d: "flow trails" },
  { m: "glitch", t: "Glitch", d: "split signal" },
  { m: "wireframe", t: "Wireframe", d: "triangle mesh" },
  { m: "stipple", t: "Stipple", d: "grain field" },
];

export const MODE_NAME: Record<string, string> = {
  dots: "Dots",
  scan: "Scanline",
  ribbon: "Ribbon",
  contour: "Contour",
  hatch: "Hatch",
  halftone: "Halftone",
  voronoi: "Voronoi",
  particles: "Particles",
  glitch: "Glitch",
  wireframe: "Wireframe",
  stipple: "Stipple",
};

export const MODE_ICON: Record<string, string> = {
  dots: "⋯",
  scan: "≡",
  ribbon: "‖",
  contour: "○",
  hatch: "#",
  halftone: "◉",
  voronoi: "⬡",
  particles: "⋰",
  glitch: "≋",
  wireframe: "△",
  stipple: "∴",
};

export const PRESETS: Preset[] = [
  { name: "Field", char: "&", mode: "dots", params: P({ strength: 0.55, weight: 0.6 }) },
  { name: "Ridge", char: "G", mode: "contour", params: P({ weight: 0.7, spikes: 0.4 }) },
  { name: "Weave", char: "R", mode: "scan", params: P({ strength: 0.7, density: 0.62 }) },
  { name: "Reed", char: "a", mode: "ribbon", params: P({ weight: 0.5, density: 0.55 }) },
  { name: "Burst", char: "@", mode: "dots", params: P({ spikes: 0.82, strength: 0.6 }) },
  { name: "Seam", char: "8", mode: "contour", params: P({ weight: 0.55, strength: 0.5 }) },
  { name: "Loom", char: "Q", mode: "scan", params: P({ density: 0.82, strength: 0.55 }) },
  { name: "Twill", char: "K", mode: "ribbon", params: P({ weight: 0.62, density: 0.5 }) },
  { name: "Haze", char: "ß", mode: "dots", params: P({ weight: 0.4, strength: 0.4, contrast: 0.35 }) },
];

export function initialNodes(): GNode[] {
  const N = (
    id: string,
    char: string,
    kind: string,
    parent: string | null,
    parent2: string | null,
    mode: Mode,
    o: Partial<Params>,
  ): GNode => ({ id, char, kind, parent, parent2, mode, params: P(o) });
  return [
    N("n1", "&", "root", null, null, "dots", { strength: 0.55, weight: 0.6 }),
    N("n2", "G", "grow", "n1", null, "contour", { weight: 0.7, spikes: 0.4 }),
    N("n3", "R", "distort", "n2", null, "scan", { strength: 0.7, density: 0.6 }),
    N("n4", "a", "soften", "n2", null, "ribbon", { weight: 0.5, density: 0.55 }),
    N("n5", "@", "pulse", "n3", null, "dots", { spikes: 0.8 }),
    N("n6", "8", "breed", "n4", "n5", "contour", { weight: 0.55 }),
  ];
}

export const clamp = (v: number): number => Math.max(0, Math.min(1, v));

export function applyMutation(p: Params, kind: string, rnd: () => number = Math.random): Params {
  const q: Params = { ...p };
  const c = clamp;
  switch (kind) {
    case "soften":
      q.weight = c(q.weight - 0.12);
      q.spikes = c(q.spikes - 0.16);
      q.contrast = c(q.contrast - 0.1);
      break;
    case "sharpen":
      q.contrast = c(q.contrast + 0.16);
      q.spikes = c(q.spikes + 0.16);
      break;
    case "grow":
      q.weight = c(q.weight + 0.15);
      q.strength = c(q.strength + 0.06);
      break;
    case "erode":
      q.weight = c(q.weight - 0.16);
      break;
    case "distort":
      q.strength = c(q.strength + 0.2);
      q.maxwarp = c(q.maxwarp + 0.16);
      q.flow = c(q.flow + 0.1);
      break;
    case "pulse":
      q.speed = c(q.speed + 0.2);
      q.pulse = c(q.pulse + 0.2);
      break;
    default:
      (
        ["strength", "flow", "weight", "spikes", "speed", "maxwarp", "contrast", "density"] as ParamKey[]
      ).forEach((k) => {
        q[k] = c(0.2 + rnd() * 0.7);
      });
  }
  return q;
}

export function blend(a: Params, b: Partial<Params>): Params {
  const o = {} as Params;
  (Object.keys(a) as ParamKey[]).forEach((k) => {
    const bv = b[k];
    o[k] = (a[k] + (bv == null ? a[k] : bv)) / 2;
  });
  return o;
}

export function seedFrom(char: string, p: Params): string {
  const base =
    (char ? char.charCodeAt(0) : 63) * 131 + Math.round(p.strength * 900) + Math.round(p.weight * 300);
  return String(base % 100000).padStart(5, "0");
}

export function descendants(id: string, nodes: GNode[]): Set<string> {
  const out = new Set<string>();
  const rec = (pid: string) => {
    nodes.forEach((n) => {
      if ((n.parent === pid || n.parent2 === pid) && !out.has(n.id)) {
        out.add(n.id);
        rec(n.id);
      }
    });
  };
  rec(id);
  return out;
}

export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// Parse a CSS declaration string ("a:b;c:d") into a React-compatible style
// object. Lets the imported design's inline styles be used verbatim, and keeps
// CSS custom properties (--x) intact.
export function st(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!css) return out;
  css.split(";").forEach((rule) => {
    const i = rule.indexOf(":");
    if (i < 0) return;
    const prop = rule.slice(0, i).trim();
    const val = rule.slice(i + 1).trim();
    if (!prop || !val) return;
    if (prop.startsWith("--")) out[prop] = val;
    else out[prop.replace(/-([a-z])/g, (_m, ch) => ch.toUpperCase())] = val;
  });
  return out;
}
