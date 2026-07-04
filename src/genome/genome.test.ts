import { describe, expect, it } from "vitest";
import {
  breedGenomes,
  createInitialGenome,
  createSeededRandom,
  mutateGenome,
  normalizeGenome
} from ".";

function valuesAreClamped(value: unknown): boolean {
  if (typeof value === "number") {
    return value >= 0 && value <= 1;
  }

  if (!value || typeof value !== "object") {
    return true;
  }

  return Object.values(value).every(valuesAreClamped);
}

describe("seeded random", () => {
  it("returns the same sequence for the same seed", () => {
    const first = createSeededRandom(18422);
    const second = createSeededRandom(18422);

    expect([first(), first(), first()]).toEqual([second(), second(), second()]);
  });
});

describe("genome mutation", () => {
  it("is deterministic for the same genome and mutation kind", () => {
    const genome = createInitialGenome();

    expect(mutateGenome(genome, "distort")).toEqual(
      mutateGenome(genome, "distort")
    );
  });

  it("changes the seed and keeps numeric traits inside bounds", () => {
    const genome = createInitialGenome({
      noise: { scale: 1.8, strength: -1, flow: Number.NaN },
      shape: { weight: 10, contrast: -4, spikes: 4 },
      motion: { speed: -2, pulse: 5 },
      constraints: {
        legibility: 10,
        preserveCounters: true,
        maxWarp: -1,
        baselineLock: true
      }
    });
    const mutated = mutateGenome(genome, "random", 0.4);

    expect(mutated.seed).not.toBe(genome.seed);
    expect(valuesAreClamped(mutated.noise)).toBe(true);
    expect(valuesAreClamped(mutated.shape)).toBe(true);
    expect(valuesAreClamped(mutated.motion)).toBe(true);
    expect(valuesAreClamped(mutated.constraints)).toBe(true);
  });
});

describe("breeding", () => {
  it("creates a reproducible child from two parent genomes", () => {
    const first = createInitialGenome({ char: "G", seed: 100 });
    const second = mutateGenome(
      createInitialGenome({ char: "A", seed: 200 }),
      "sharpen"
    );

    expect(breedGenomes(first, second)).toEqual(breedGenomes(first, second));
  });
});

describe("normalization", () => {
  it("normalizes empty chars, seeds, and colors", () => {
    const normalized = normalizeGenome({
      ...createInitialGenome(),
      char: "",
      seed: -12.7,
      palette: {
        background: "nope",
        ink: "#ffffff",
        accent: "#000000",
        glow: "bad"
      }
    });

    expect(normalized.char).toBe("G");
    expect(normalized.seed).toBe(12);
    expect(normalized.palette.background).toBe("#151713");
    expect(normalized.palette.glow).toBe("#48d6a7");
  });
});
