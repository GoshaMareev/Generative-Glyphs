import { THEMES, type GNode } from "../glyph-core";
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
    gradient: g.palette.gradient,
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
  const keys = d.timeline.flatMap((id, i) => {
    const node = d.nodes.find((n) => n.id === id);
    return node && compatible(d, node) ? [{ node, timing: d.timings?.[i] }] : [];
  });
  if (keys.length < 2) return d;
  const segments = d.loop && !d.pingPong ? keys : keys.slice(0, -1);
  const width = (key: (typeof keys)[number]) => key.timing?.weight ?? 1;
  let phase = (t % d.duration) / d.duration;
  if (phase < 0) phase++;
  if (d.pingPong) phase = 1 - Math.abs(phase * 2 - 1);
  let remaining = phase * segments.reduce((n, k) => n + width(k), 0);
  let i = 0;
  while (i < segments.length - 1 && remaining > width(keys[i])) remaining -= width(keys[i++]);
  const { node: a, timing } = keys[i],
    b = keys[(i + 1) % keys.length].node;
  const x = Math.min(1, remaining / width(keys[i]));
  const f =
    timing?.ease === "linear"
      ? x
      : timing?.ease === "hold"
        ? Number(x === 1)
        : timing?.ease === "in"
          ? x * x
          : timing?.ease === "out"
            ? 1 - (1 - x) ** 2
            : x * x * (3 - 2 * x);
  const params = { ...d.params };
  for (const k of genes) if (!d.fixed?.includes(k)) params[k] = a.params[k] * (1 - f) + b.params[k] * f;
  return { ...d, params };
}
export function render(
  g: GlyphSettings,
  time: number,
  mouse?: { x: number; y: number; active: boolean },
): RenderFrame {
  return geometry(input(g), maskFor(g.char, g.font), time, mouse);
}
