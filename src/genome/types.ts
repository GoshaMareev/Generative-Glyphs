export type MutationKind =
  | "soften"
  | "sharpen"
  | "grow"
  | "erode"
  | "distort"
  | "pulse"
  | "random";

export interface GlyphGenome {
  char: string;
  seed: number;
  baseFont: string;
  noise: {
    scale: number;
    strength: number;
    flow: number;
  };
  shape: {
    weight: number;
    contrast: number;
    spikes: number;
  };
  motion: {
    speed: number;
    pulse: number;
  };
  palette: {
    background: string;
    ink: string;
    accent: string;
    glow: string;
  };
  constraints: {
    legibility: number;
    preserveCounters: boolean;
    maxWarp: number;
    baselineLock: boolean;
  };
}

export interface GlyphNode {
  id: string;
  genome: GlyphGenome;
  parentId: string | null;
  createdAt: string;
  label: string;
}

export type ImageExportFormat = "png" | "jpg";

export type ImageExportResolution = "2k" | "4k" | "8k";

export interface OutputSettings {
  canvas: {
    width: number;
    height: number;
    renderScale: number;
  };
  background: {
    include: boolean;
    color: string;
  };
  imageExport: {
    format: ImageExportFormat;
    resolution: ImageExportResolution;
  };
}

export interface LabState {
  nodes: GlyphNode[];
  activeId: string;
  selectedBreedId: string | null;
  frozen: boolean;
  output: OutputSettings;
}
