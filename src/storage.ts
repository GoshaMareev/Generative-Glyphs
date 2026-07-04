import {
  createInitialLabState,
  normalizeGenome,
  normalizeOutputSettings,
  type GlyphNode,
  type LabState
} from "./genome";

export const LAB_STORAGE_KEY = "generative-glyphs.lab.v1";

function isGlyphNode(value: unknown): value is GlyphNode {
  if (!value || typeof value !== "object") {
    return false;
  }

  const node = value as GlyphNode;
  return (
    typeof node.id === "string" &&
    typeof node.label === "string" &&
    (typeof node.parentId === "string" || node.parentId === null) &&
    typeof node.createdAt === "string" &&
    typeof node.genome === "object"
  );
}

export function sanitizeLabState(value: unknown): LabState | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as LabState;
  if (!Array.isArray(candidate.nodes) || candidate.nodes.length === 0) {
    return null;
  }

  const nodes = candidate.nodes.filter(isGlyphNode).map((node) => ({
    ...node,
    genome: normalizeGenome(node.genome)
  }));

  if (nodes.length === 0) {
    return null;
  }

  const activeId = nodes.some((node) => node.id === candidate.activeId)
    ? candidate.activeId
    : nodes[0].id;
  const selectedBreedId =
    candidate.selectedBreedId &&
    nodes.some((node) => node.id === candidate.selectedBreedId)
      ? candidate.selectedBreedId
      : null;

  return {
    nodes,
    activeId,
    selectedBreedId,
    frozen: Boolean(candidate.frozen),
    output: normalizeOutputSettings(candidate.output)
  };
}

export function loadLabState(): LabState {
  if (typeof window === "undefined") {
    return createInitialLabState();
  }

  try {
    const raw = window.localStorage.getItem(LAB_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return sanitizeLabState(parsed) ?? createInitialLabState();
  } catch {
    return createInitialLabState();
  }
}

export function saveLabState(state: LabState): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(LAB_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be unavailable in private windows; the lab still works in memory.
  }
}
