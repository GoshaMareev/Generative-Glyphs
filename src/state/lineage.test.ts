import { expect, it } from "vitest";
import { initialNodes, P } from "../glyph-core";
import { normalizeDocument, parseDocument } from "../lab-document";
import { append, variation, seeded, layout } from "./lineage";
const d = normalizeDocument({ nodes: initialNodes(), locks: ["scale", "strength"], char: "Ж", seed: 200 })!;
it("replays variations and respects locks across mutation and breeding", () => {
  const grid = () => {
    const rng = seeded(d.seed);
    return Array.from({ length: 16 }, () => variation(d, "random", rng, 0.8));
  };
  const batch = grid();
  expect(batch).toEqual(grid());
  expect(batch[0]).not.toEqual(batch[1]);
  expect(batch[0].scale).toBe(d.params.scale);
  const mix = variation(d, "", Math.random, 0.25, P({ strength: 1, weight: 0 }));
  expect(mix.strength).toBe(d.params.strength);
  expect(mix.weight).toBeCloseTo(d.params.weight * 0.75);
});
it("round trips 400 styled nodes and calculates true depth", () => {
  let doc = d;
  while (doc.nodes.length < 400) doc = { ...doc, ...append(doc, "fork") };
  expect(parseDocument(JSON.stringify(doc))).toEqual(doc);
  expect(layout(doc.nodes).width).toBeGreaterThan(390 * 136);
});
