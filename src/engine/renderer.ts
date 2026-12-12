import { THEMES, type GNode, type Params } from "../glyph-core";
import { genes, type GlyphSettings, type LabDocument } from "../lab-document";
import { geometry, type RenderFrame } from "./geometry";
import { maskFor } from "./mask";
export function input(g: GlyphSettings) {
  const theme = THEMES[g.theme];
  return {
    params: g.params,
    mode: g.mode,
    seed: g.seed,
    duration: g.duration,
    loop: g.loop,
    ink: g.palette.ink || theme.glyphInk,
    accent: g.palette.accent || theme.glyphAccent,
  };
}
export function nodeGlyph(d: GlyphSettings, n: GNode): GlyphSettings {
  return {
    char: n.char,
    mode: n.mode,
    params: n.params,
    seed: n.seed ?? d.seed,
    palette: n.palette ?? d.palette,
    font: n.font ?? d.font,
    theme: d.theme,
    locks: d.locks,
    duration: d.duration,
    loop: d.loop,
  };
}
export function compatible(a: GlyphSettings, b: GNode) {
  return a.char === b.char && a.mode === b.mode && a.font === b.font;
}
export function interpolate(d: LabDocument, t: number): GlyphSettings {
  const keys = d.timeline
    .map((id) => d.nodes.find((n) => n.id === id))
    .filter((n): n is GNode => !!n && compatible(d, n));
  if (keys.length < 2) return d;
  const pos = ((t % d.duration) / d.duration) * (d.loop ? keys.length : keys.length - 1),
    i = Math.floor(pos);
  const a = keys[i],
    b = keys[(i + 1) % keys.length];
  const f = (pos - i) ** 2 * (3 - 2 * (pos - i));
  const params = {} as Params;
  for (const k of genes) params[k] = a.params[k] * (1 - f) + b.params[k] * f;
  return { ...d, params };
}
export function render(
  g: GlyphSettings,
  time: number,
  mouse?: { x: number; y: number; active: boolean },
): RenderFrame {
  return geometry(input(g), maskFor(g.char, g.font), time, mouse);
}
