import { describe, expect, it } from "vitest";
import {
  appAcceptance,
  appPerformance,
  appProductReadiness,
  generativeGlyphsControlSectionInventory
} from "./app-contract";

describe("app contract", () => {
  it("declares the prototype as a product with semantic control sections", () => {
    expect(appProductReadiness.mode).toBe("product");
    expect(generativeGlyphsControlSectionInventory.map((section) => section.title)).toEqual([
      "Setup",
      "Genome",
      "Mutation",
      "Noise",
      "Shape",
      "Motion",
      "Palette",
      "Constraints",
      "Background",
      "Image Export"
    ]);
  });

  it("keeps acceptance and performance coverage for output, lineage, persistence, and export", () => {
    expect(appAcceptance.map((row) => row.id)).toEqual(
      expect.arrayContaining([
        "glyph-output-visible",
        "lineage-operations",
        "local-persistence",
        "image-export"
      ])
    );
    expect(appPerformance.rendererStrategy).toBe(
      "webgl2-mask-shader-with-canvas-fallback"
    );
  });
});
