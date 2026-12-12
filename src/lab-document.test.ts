import { describe, expect, it } from "vitest";
import { initialNodes, P } from "./glyph-core";
import { normalizeDocument, parseDocument, parseSharedGlyph } from "./lab-document";

const legacy = () => ({
  nodes: initialNodes(),
  activeId: "n4",
  mateId: "n5",
  char: "Q",
  params: P({ density: 0.91 }),
});

describe("lab document boundary", () => {
  it("migrates an unversioned document without losing its working draft or lineage", () => {
    const d = parseDocument(JSON.stringify(legacy()))!;
    expect(d.schemaVersion).toBe(2);
    expect(d.char).toBe("Q");
    expect(d.params.density).toBe(0.91);
    expect(d.nodes[5].parent2).toBe("n5");
    expect(d.mateId).toBe("n5");
    expect(parseDocument(JSON.stringify(d))).toEqual(d);
  });

  it("preserves a detached draft and clears missing selections", () => {
    expect(normalizeDocument({ ...legacy(), activeId: null })?.activeId).toBeNull();
    const d = normalizeDocument({ ...legacy(), activeId: "missing", mateId: "missing" })!;
    expect(d.activeId).toBe("n1");
    expect(d.mateId).toBeNull();
  });

  it("fills missing genes, clamps finite values and discards unsupported visual settings", () => {
    const d = normalizeDocument({
      ...legacy(),
      params: { weight: 4, scale: -2, density: NaN },
      theme: "unknown",
      mode: "bad",
      palette: { ink: "red", accent: "#abc" },
      font: "unknown",
    })!;
    expect(d.params).toEqual(P({ weight: 1, scale: 0 }));
    expect(d.mode).toBe("dots");
    expect(d.theme).toBe("light");
    expect(d.palette).toEqual({ ink: "", accent: "#abc" });
    expect(d.font).toBe("Instrument Serif");
  });

  it.each(["duplicate", "missing parent", "primary cycle", "secondary cycle", "same parents"])(
    "rejects %s",
    (kind) => {
      const d = legacy();
      if (kind === "duplicate") d.nodes[1].id = "n1";
      if (kind === "missing parent") d.nodes[1].parent = "absent";
      if (kind === "primary cycle") d.nodes[0].parent = "n3";
      if (kind === "secondary cycle") d.nodes[3].parent2 = "n6";
      if (kind === "same parents") d.nodes[5].parent2 = d.nodes[5].parent;
      expect(normalizeDocument(d)).toBeNull();
    },
  );

  it("rejects oversized, malformed and future documents", () => {
    expect(parseDocument("{")).toBeNull();
    expect(parseDocument(" ".repeat(600001))).toBeNull();
    expect(normalizeDocument({ ...legacy(), schemaVersion: 3 })).toBeNull();
    expect(normalizeDocument({ nodes: [] })).toBeNull();
    expect(normalizeDocument({ nodes: Array(401).fill(initialNodes()[0]) })).toBeNull();
  });

  it("normalizes without mutating the input", () => {
    const d = legacy();
    d.nodes[0].params.weight = 5;
    expect(normalizeDocument(d)?.nodes[0].params.weight).toBe(1);
    expect(d.nodes[0].params.weight).toBe(5);
  });
});

describe("shared glyph boundary", () => {
  it("restores Unicode text, appearance and animation phase", () => {
    const glyph = parseSharedGlyph(
      encodeURIComponent(
        JSON.stringify({
          c: "Ж🙂",
          m: "hatch",
          p: P(),
          f: "Geist Mono",
          pal: { ink: "#123456" },
          th: "dark",
          t: 8.2,
        }),
      ),
    )!;
    expect(glyph.char).toBe("Ж🙂");
    expect(glyph.font).toBe("Geist Mono");
    expect(glyph.time).toBe(8.2);
    expect(glyph.palette.ink).toBe("#123456");
  });

  it("supports old links and rejects broken payloads", () => {
    expect(parseSharedGlyph(encodeURIComponent(JSON.stringify({ c: "&", p: P() })))?.time).toBe(0);
    expect(parseSharedGlyph("%bad")).toBeNull();
    expect(parseSharedGlyph("null")).toBeNull();
    expect(parseSharedGlyph(encodeURIComponent(JSON.stringify({ c: 42 })))).toBeNull();
  });
});
