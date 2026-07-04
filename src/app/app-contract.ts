export const generativeGlyphsControlSectionInventory = [
  {
    title: "Setup",
    productEntity: "output canvas",
    targets: [
      "output.canvas.width",
      "output.canvas.height",
      "output.canvas.renderScale"
    ],
    groupingReason: "Output size and preview backing resolution define the exported glyph surface."
  },
  {
    title: "Genome",
    productEntity: "glyph genome identity",
    targets: ["genome.char", "genome.seed", "genome.baseFont"],
    groupingReason: "Identity fields determine the reproducible source system."
  },
  {
    title: "Mutation",
    workflowStage: "lineage operation",
    targets: ["mutation.kind"],
    groupingReason: "Mutation operators choose how the next fork changes."
  },
  {
    title: "Noise",
    productEntity: "noise field",
    targets: ["genome.noise.scale", "genome.noise.strength", "genome.noise.flow"],
    groupingReason: "Noise controls drive shader displacement as one field."
  },
  {
    title: "Shape",
    productEntity: "letterform mass",
    targets: ["genome.shape.weight", "genome.shape.contrast", "genome.shape.spikes"],
    groupingReason: "Shape controls affect mask interpretation and edge behavior."
  },
  {
    title: "Motion",
    productEntity: "animated glyph behavior",
    targets: ["genome.motion.speed", "genome.motion.pulse"],
    groupingReason: "Motion controls affect time-based shader state."
  },
  {
    title: "Palette",
    productEntity: "glyph ink system",
    targets: ["genome.palette.ink", "genome.palette.accent", "genome.palette.glow"],
    groupingReason: "Ink colors affect the visible glyph, not the output background."
  },
  {
    title: "Constraints",
    productEntity: "legibility guardrails",
    targets: [
      "genome.constraints.legibility",
      "genome.constraints.maxWarp",
      "genome.constraints.preserveCounters",
      "genome.constraints.baselineLock"
    ],
    groupingReason: "Constraints keep mutations between expressive output and readable typography."
  },
  {
    title: "Background",
    productEntity: "output background",
    targets: ["output.background.include", "output.background.color"],
    groupingReason: "Background inclusion and color are one export/preview decision."
  },
  {
    title: "Image Export",
    workflowStage: "delivery",
    targets: ["output.imageExport.format", "output.imageExport.resolution"],
    groupingReason: "Image format and resolution define exported bytes."
  }
] as const;

export const appProductReadiness = {
  mode: "product",
  productName: "Generative Glyphs",
  productSummary:
    "A live typography lab where a glyph is a reproducible genome with mutation, breeding, lineage, and raster export.",
  requestedBehavior:
    "Render a shader-deformed glyph from a JSON-like genome, let users mutate/fork/breed it, persist the lab, and export still images."
} as const;

export const appAcceptance = [
  {
    id: "glyph-output-visible",
    evidence: "rendered-pixels",
    behavior: "The canvas renders a non-empty live glyph from the active genome."
  },
  {
    id: "genome-controls-map-to-renderer",
    evidence: "product-output",
    behavior: "Genome, noise, shape, motion, palette, and constraint controls update active renderer state."
  },
  {
    id: "lineage-operations",
    evidence: "command-side-effect",
    behavior: "Mutate, fork, and breed create selectable lineage nodes with parent references."
  },
  {
    id: "local-persistence",
    evidence: "persistence-state",
    behavior: "Nodes, active selection, output settings, and freeze state persist across reload."
  },
  {
    id: "image-export",
    evidence: "exported-bytes",
    behavior: "Export creates PNG or JPG bytes at the selected 2K, 4K, or 8K long edge."
  }
] as const;

export const appPerformance = {
  browserCheckPolicy: {
    preferredRunner: "agent-browser",
    fallbackRunner: "playwright"
  },
  rendererStrategy: "webgl2-mask-shader-with-canvas-fallback",
  rendererWorkload: "single animated glyph mask plus five-octave noise displacement",
  workloadTargets: [
    "noise.scale",
    "noise.strength",
    "shape.spikes",
    "output.canvas.renderScale",
    "output.imageExport.resolution"
  ],
  scenarios: [
    {
      id: "preview-responsive-at-2x",
      stressFixture: "renderScale=2, noiseStrength=1, spikes=1",
      smoothTarget: "interactive slider updates without a blank canvas"
    },
    {
      id: "export-8k-long-edge",
      stressFixture: "imageExport.resolution=8k",
      smoothTarget: "export resolves to non-empty image bytes"
    }
  ]
} as const;
