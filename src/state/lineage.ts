import { applyMutation, clamp, descendants, type GNode, type Params } from "../glyph-core";
import { genes, type GlyphSettings, type LabDocument } from "../lab-document";
import { nodeGlyph } from "../engine/renderer";
export function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
export function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export function variation(
  g: GlyphSettings,
  kind: string,
  random: () => number,
  strength: number,
  other?: Params,
) {
  const result = { ...g.params };
  const source = other ?? applyMutation(g.params, kind, random);
  for (const key of genes) {
    if (!other && kind === "random" && source[key] === g.params[key]) source[key] = random();
    if (!g.locks.includes(key)) result[key] = clamp(g.params[key] + (source[key] - g.params[key]) * strength);
  }
  return result;
}
export function append(
  d: LabDocument,
  kind: string,
  params: Params = d.params,
  parent = d.activeId,
  second: string | null = null,
) {
  let i = d.nodes.length + 1;
  const ids = new Set(d.nodes.map((n) => n.id));
  while (ids.has("n" + i)) i++;
  const n: GNode = {
    id: "n" + i,
    parent,
    parent2: second,
    kind,
    params,
    char: d.char,
    font: d.font,
    mode: d.mode,
    seed: d.seed,
    palette: d.palette,
    favorite: false,
    color: "",
  };
  return { nodes: [...d.nodes, n], params, activeId: n.id };
}
export function remove(d: LabDocument, id: string) {
  const target = d.nodes.find((n) => n.id === id);
  if (!target?.parent) return null;
  const deleted = descendants(id, d.nodes);
  deleted.add(id);
  const nodes = d.nodes.filter((n) => !deleted.has(n.id));
  const selected = d.activeId && deleted.has(d.activeId) ? nodes.find((n) => n.id === target.parent) : null;
  const activeId = selected?.id ?? d.activeId;
  return {
    ...d,
    ...(selected ? nodeGlyph(d, selected) : {}),
    nodes,
    activeId,
    mateId: d.mateId && (deleted.has(d.mateId) || d.mateId === activeId) ? null : d.mateId,
    timings: d.timings?.filter((_, i) => !deleted.has(d.timeline[i])),
    timeline: d.timeline.filter((k) => !deleted.has(k)),
  };
}
export function layout(nodes: GNode[]) {
  const index = new Map(nodes.map((n) => [n.id, n]));
  const levels = new Map<string, number>();
  function level(id: string | null): number {
    if (!id) return -1;
    if (!levels.has(id)) {
      const n = index.get(id)!;
      levels.set(id, 1 + Math.max(level(n.parent), level(n.parent2)));
    }
    return levels.get(id)!;
  }
  const rows: number[] = [];
  const positions = new Map(
    nodes.map((node) => {
      const x = level(node.id),
        y = rows[x] || 0;
      rows[x] = y + 1;
      return [node.id, { x: 24 + 136 * x, y: 12 + y * 94, node }];
    }),
  );
  return { positions, width: rows.length * 136 + 20, height: Math.max(...rows) * 94 + 10 };
}
