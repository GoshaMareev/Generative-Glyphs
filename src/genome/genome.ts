import type {
  GlyphGenome,
  GlyphNode,
  ImageExportFormat,
  ImageExportResolution,
  LabState,
  MutationKind,
  OutputSettings
} from "./types";
import {
  combineSeeds,
  createSeededRandom,
  hashString,
  normalizeSeed,
  signedJitter
} from "./random";

const DEFAULT_GENOME: GlyphGenome = {
  char: "G",
  seed: 18422,
  baseFont: "Inter",
  noise: {
    scale: 0.8,
    strength: 0.35,
    flow: 0.2
  },
  shape: {
    weight: 0.6,
    contrast: 0.4,
    spikes: 0.1
  },
  motion: {
    speed: 0.25,
    pulse: 0.5
  },
  palette: {
    background: "#151713",
    ink: "#f7f0df",
    accent: "#ff6f59",
    glow: "#48d6a7"
  },
  constraints: {
    legibility: 0.75,
    preserveCounters: true,
    maxWarp: 0.32,
    baselineLock: true
  }
};

export const DEFAULT_OUTPUT_SETTINGS: OutputSettings = {
  canvas: {
    width: 1080,
    height: 1080,
    renderScale: 1.35
  },
  background: {
    include: true,
    color: DEFAULT_GENOME.palette.background
  },
  imageExport: {
    format: "png",
    resolution: "4k"
  }
};

let nodeCounter = 0;

export function clamp(value: number, min = 0, max = 1): number {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(max, Math.max(min, value));
}

export function normalizeGlyphChar(value: string): string {
  const first = Array.from(value.trim())[0];
  return first?.toUpperCase() ?? DEFAULT_GENOME.char;
}

export function normalizeHexColor(value: string, fallback: string): string {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

export function normalizeOutputSettings(
  output?: Partial<OutputSettings>
): OutputSettings {
  const format = output?.imageExport?.format;
  const resolution = output?.imageExport?.resolution;

  return {
    canvas: {
      width: Math.round(clamp(output?.canvas?.width ?? 1080, 320, 4096)),
      height: Math.round(clamp(output?.canvas?.height ?? 1080, 320, 4096)),
      renderScale: clamp(
        output?.canvas?.renderScale ?? DEFAULT_OUTPUT_SETTINGS.canvas.renderScale,
        1,
        2
      )
    },
    background: {
      include: output?.background?.include ?? true,
      color: normalizeHexColor(
        output?.background?.color ?? DEFAULT_OUTPUT_SETTINGS.background.color,
        DEFAULT_OUTPUT_SETTINGS.background.color
      )
    },
    imageExport: {
      format: (format === "jpg" ? "jpg" : "png") satisfies ImageExportFormat,
      resolution: (["2k", "4k", "8k"].includes(resolution ?? "")
        ? resolution
        : "4k") as ImageExportResolution
    }
  };
}

export function normalizeGenome(genome: GlyphGenome): GlyphGenome {
  return {
    char: normalizeGlyphChar(genome.char),
    seed: normalizeSeed(genome.seed),
    baseFont: genome.baseFont.trim() || DEFAULT_GENOME.baseFont,
    noise: {
      scale: clamp(genome.noise.scale),
      strength: clamp(genome.noise.strength),
      flow: clamp(genome.noise.flow)
    },
    shape: {
      weight: clamp(genome.shape.weight),
      contrast: clamp(genome.shape.contrast),
      spikes: clamp(genome.shape.spikes)
    },
    motion: {
      speed: clamp(genome.motion.speed),
      pulse: clamp(genome.motion.pulse)
    },
    palette: {
      background: normalizeHexColor(
        genome.palette.background,
        DEFAULT_GENOME.palette.background
      ),
      ink: normalizeHexColor(genome.palette.ink, DEFAULT_GENOME.palette.ink),
      accent: normalizeHexColor(
        genome.palette.accent,
        DEFAULT_GENOME.palette.accent
      ),
      glow: normalizeHexColor(genome.palette.glow, DEFAULT_GENOME.palette.glow)
    },
    constraints: {
      legibility: clamp(genome.constraints.legibility),
      preserveCounters: Boolean(genome.constraints.preserveCounters),
      maxWarp: clamp(genome.constraints.maxWarp),
      baselineLock: Boolean(genome.constraints.baselineLock)
    }
  };
}

export function createInitialGenome(
  overrides: Partial<GlyphGenome> = {}
): GlyphGenome {
  return normalizeGenome({
    ...DEFAULT_GENOME,
    ...overrides,
    noise: {
      ...DEFAULT_GENOME.noise,
      ...overrides.noise
    },
    shape: {
      ...DEFAULT_GENOME.shape,
      ...overrides.shape
    },
    motion: {
      ...DEFAULT_GENOME.motion,
      ...overrides.motion
    },
    palette: {
      ...DEFAULT_GENOME.palette,
      ...overrides.palette
    },
    constraints: {
      ...DEFAULT_GENOME.constraints,
      ...overrides.constraints
    }
  });
}

export function createGlyphNode(
  genome: GlyphGenome,
  parentId: string | null,
  label: string
): GlyphNode {
  nodeCounter += 1;

  return {
    id: `glyph-${Date.now().toString(36)}-${nodeCounter.toString(36)}`,
    genome: normalizeGenome(genome),
    parentId,
    createdAt: new Date().toISOString(),
    label
  };
}

export function createInitialLabState(): LabState {
  const root = createGlyphNode(createInitialGenome(), null, "Root G");

  return {
    nodes: [root],
    activeId: root.id,
    selectedBreedId: null,
    frozen: false,
    output: normalizeOutputSettings()
  };
}

function jitter01(value: number, rng: () => number, amount: number): number {
  return clamp(value + signedJitter(rng, amount));
}

function nextSeed(genome: GlyphGenome, kind: MutationKind, rng: () => number) {
  return combineSeeds(genome.seed, hashString(kind), Math.floor(rng() * 1e9));
}

export function mutateGenome(
  genome: GlyphGenome,
  kind: MutationKind = "random",
  amount = 0.16
): GlyphGenome {
  const normalized = normalizeGenome(genome);
  const rng = createSeededRandom(combineSeeds(normalized.seed, hashString(kind)));
  const next = structuredClone(normalized);
  const strength = clamp(amount, 0.02, 0.4);

  next.seed = nextSeed(normalized, kind, rng);

  switch (kind) {
    case "soften":
      next.noise.strength = clamp(next.noise.strength - strength * 0.75);
      next.shape.spikes = clamp(next.shape.spikes - strength);
      next.shape.contrast = clamp(next.shape.contrast - strength * 0.45);
      next.constraints.legibility = clamp(
        next.constraints.legibility + strength * 0.6
      );
      break;
    case "sharpen":
      next.shape.contrast = clamp(next.shape.contrast + strength * 0.85);
      next.shape.spikes = clamp(next.shape.spikes + strength * 0.7);
      next.noise.scale = clamp(next.noise.scale + strength * 0.35);
      next.noise.strength = clamp(next.noise.strength + strength * 0.25);
      break;
    case "grow":
      next.shape.weight = clamp(next.shape.weight + strength * 0.9);
      next.noise.flow = clamp(next.noise.flow + strength * 0.25);
      next.motion.pulse = clamp(next.motion.pulse + strength * 0.35);
      break;
    case "erode":
      next.shape.weight = clamp(next.shape.weight - strength * 0.65);
      next.noise.strength = clamp(next.noise.strength + strength * 0.65);
      next.shape.contrast = clamp(next.shape.contrast - strength * 0.35);
      next.constraints.legibility = clamp(
        next.constraints.legibility - strength * 0.25
      );
      break;
    case "distort":
      next.noise.scale = clamp(next.noise.scale + strength * 0.55);
      next.noise.strength = clamp(next.noise.strength + strength);
      next.noise.flow = clamp(next.noise.flow + strength * 0.65);
      next.constraints.maxWarp = clamp(next.constraints.maxWarp + strength * 0.45);
      next.constraints.legibility = clamp(
        next.constraints.legibility - strength * 0.35
      );
      break;
    case "pulse":
      next.motion.speed = clamp(next.motion.speed + strength * 0.7);
      next.motion.pulse = clamp(next.motion.pulse + strength);
      next.noise.flow = clamp(next.noise.flow + strength * 0.4);
      break;
    case "random":
      next.noise.scale = jitter01(next.noise.scale, rng, strength);
      next.noise.strength = jitter01(next.noise.strength, rng, strength);
      next.noise.flow = jitter01(next.noise.flow, rng, strength);
      next.shape.weight = jitter01(next.shape.weight, rng, strength * 0.75);
      next.shape.contrast = jitter01(next.shape.contrast, rng, strength);
      next.shape.spikes = jitter01(next.shape.spikes, rng, strength);
      next.motion.speed = jitter01(next.motion.speed, rng, strength * 0.75);
      next.motion.pulse = jitter01(next.motion.pulse, rng, strength);
      next.constraints.maxWarp = jitter01(
        next.constraints.maxWarp,
        rng,
        strength * 0.4
      );
      next.constraints.legibility = jitter01(
        next.constraints.legibility,
        rng,
        strength * 0.2
      );
      break;
  }

  return normalizeGenome(next);
}

function mix(a: number, b: number, ratio: number): number {
  return a * (1 - ratio) + b * ratio;
}

export function breedGenomes(
  first: GlyphGenome,
  second: GlyphGenome
): GlyphGenome {
  const a = normalizeGenome(first);
  const b = normalizeGenome(second);
  const rng = createSeededRandom(combineSeeds(a.seed, b.seed, hashString("breed")));
  const childSeed = combineSeeds(a.seed, b.seed, Math.floor(rng() * 1e9));
  const ratio = 0.42 + rng() * 0.16;
  const child = createInitialGenome({
    char: rng() > 0.32 ? a.char : b.char,
    seed: childSeed,
    baseFont: a.baseFont || b.baseFont,
    noise: {
      scale: jitter01(b.noise.scale, rng, 0.08),
      strength: jitter01(b.noise.strength, rng, 0.08),
      flow: jitter01(b.noise.flow, rng, 0.08)
    },
    shape: {
      weight: clamp(mix(a.shape.weight, b.shape.weight, ratio) + signedJitter(rng, 0.06)),
      contrast: clamp(
        mix(a.shape.contrast, b.shape.contrast, ratio) + signedJitter(rng, 0.06)
      ),
      spikes: clamp(mix(a.shape.spikes, b.shape.spikes, ratio) + signedJitter(rng, 0.06))
    },
    motion: {
      speed: clamp(mix(a.motion.speed, b.motion.speed, ratio) + signedJitter(rng, 0.05)),
      pulse: clamp(mix(a.motion.pulse, b.motion.pulse, ratio) + signedJitter(rng, 0.05))
    },
    palette: {
      background: a.palette.background,
      ink: rng() > 0.5 ? a.palette.ink : b.palette.ink,
      accent: b.palette.accent,
      glow: rng() > 0.5 ? a.palette.glow : b.palette.glow
    },
    constraints: {
      legibility: clamp(Math.max(a.constraints.legibility, b.constraints.legibility) - 0.08),
      preserveCounters:
        a.constraints.preserveCounters || b.constraints.preserveCounters,
      maxWarp: clamp(mix(a.constraints.maxWarp, b.constraints.maxWarp, ratio)),
      baselineLock: a.constraints.baselineLock && b.constraints.baselineLock
    }
  });

  return mutateGenome(child, "random", 0.06);
}
