import { describe, expect, it } from "vitest";
import {
  applyMutation,
  blend,
  clamp,
  DEFAULT_PARAMS,
  descendants,
  initialNodes,
  P,
  seedFrom,
  st,
} from "./glyph-core";

describe("params", () => {
  it("P fills defaults and applies overrides", () => {
    const p = P({ weight: 0.9 });
    expect(p.weight).toBe(0.9);
    expect(p.scale).toBe(DEFAULT_PARAMS.scale);
  });
});

describe("clamp", () => {
  it("keeps values in [0,1]", () => {
    expect(clamp(-1)).toBe(0);
    expect(clamp(2)).toBe(1);
    expect(clamp(0.5)).toBe(0.5);
  });
});

describe("applyMutation", () => {
  it("named mutations are deterministic and stay in range", () => {
    const grown = applyMutation(P({ weight: 0.95 }), "grow");
    expect(grown.weight).toBeLessThanOrEqual(1);
    expect(grown.weight).toBeGreaterThan(0.95 - 1e-9);
    const eroded = applyMutation(P({ weight: 0.05 }), "erode");
    expect(eroded.weight).toBeGreaterThanOrEqual(0);
  });

  it("random mutation uses the injected rng and stays in range", () => {
    const q = applyMutation(P(), "random", () => 0.5);
    expect(q.strength).toBeCloseTo(clamp(0.2 + 0.5 * 0.7));
    Object.values(q).forEach((v) => {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    });
  });
});

describe("blend", () => {
  it("averages each gene", () => {
    const a = P({ weight: 0.2 });
    const b = P({ weight: 0.8 });
    expect(blend(a, b).weight).toBeCloseTo(0.5);
  });
});

describe("seedFrom", () => {
  it("is a stable 5-digit string", () => {
    const s = seedFrom("&", P());
    expect(s).toMatch(/^\d{5}$/);
    expect(seedFrom("&", P())).toBe(s);
  });
});

describe("descendants", () => {
  it("collects the full subtree, following both parents", () => {
    const nodes = initialNodes();
    // n1 -> n2 -> {n3,n4}; n3 -> n5; n6 has parents n4 & n5
    const d = descendants("n2", nodes);
    expect(d.has("n3")).toBe(true);
    expect(d.has("n4")).toBe(true);
    expect(d.has("n5")).toBe(true);
    expect(d.has("n6")).toBe(true);
    expect(d.has("n1")).toBe(false);
  });
});

describe("st", () => {
  it("parses declarations, camelCasing props and preserving custom properties", () => {
    const out = st("background:var(--bg);border-radius:8px;--accent:#D8482B");
    expect(out.background).toBe("var(--bg)");
    expect(out.borderRadius).toBe("8px");
    expect(out["--accent"]).toBe("#D8482B");
  });

  it("ignores empty and malformed fragments", () => {
    expect(st("")).toEqual({});
    expect(st(";;color:red;")).toEqual({ color: "red" });
  });
});
