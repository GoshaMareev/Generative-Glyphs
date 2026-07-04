import {
  Blend,
  Dna,
  Download,
  GitFork,
  Pause,
  Play,
  Ruler,
  Shuffle,
  Snowflake,
  Sparkles
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  breedGenomes,
  createGlyphNode,
  createInitialLabState,
  mutateGenome,
  normalizeGenome,
  normalizeOutputSettings,
  type GlyphGenome,
  type GlyphNode,
  type ImageExportFormat,
  type ImageExportResolution,
  type LabState,
  type MutationKind,
  type OutputSettings
} from "../genome";
import GlyphRenderer, {
  type GlyphRendererHandle
} from "../renderer/GlyphRenderer";
import { loadLabState, saveLabState } from "../storage";

const mutationKinds: MutationKind[] = [
  "random",
  "soften",
  "sharpen",
  "grow",
  "erode",
  "distort",
  "pulse"
];

const imageFormatOptions: ImageExportFormat[] = ["png", "jpg"];
const imageResolutionOptions: ImageExportResolution[] = ["2k", "4k", "8k"];

function formatSeed(seed: number) {
  return seed.toString().padStart(5, "0");
}

function labelForKind(kind: MutationKind) {
  return kind[0].toUpperCase() + kind.slice(1);
}

function findActiveNode(state: LabState): GlyphNode {
  return (
    state.nodes.find((node) => node.id === state.activeId) ?? state.nodes[0]
  );
}

interface SliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  max?: number;
  min?: number;
  step?: number;
}

function SliderControl({
  label,
  max = 1,
  min = 0,
  onChange,
  step = 0.01,
  value
}: SliderProps) {
  return (
    <label className="slider-control">
      <span>
        {label}
        <output>{value.toFixed(step >= 1 ? 0 : 2)}</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
    </label>
  );
}

interface NumberProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  max?: number;
  min?: number;
  step?: number;
}

function NumberControl({
  label,
  max,
  min,
  onChange,
  step = 1,
  value
}: NumberProps) {
  return (
    <label className="field-control">
      <span>{label}</span>
      <input
        aria-label={label}
        max={max}
        min={min}
        step={step}
        type="number"
        value={value}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
    </label>
  );
}

interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: T[];
  onChange: (value: T) => void;
  renderLabel?: (value: T) => string;
}

function SelectControl<T extends string>({
  label,
  onChange,
  options,
  renderLabel = (value) => value.toUpperCase(),
  value
}: SelectProps<T>) {
  return (
    <label className="field-control">
      <span>{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value as T)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {renderLabel(option)}
          </option>
        ))}
      </select>
    </label>
  );
}

interface ColorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

function ColorControl({ label, value, onChange }: ColorProps) {
  return (
    <label className="color-control">
      <span>{label}</span>
      <input
        aria-label={`${label} color`}
        type="color"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </label>
  );
}

interface ToggleProps {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

function ToggleControl({ label, value, onChange }: ToggleProps) {
  return (
    <label className="toggle-control">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={value}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
    </label>
  );
}

interface GenomeControlsProps {
  genome: GlyphGenome;
  mutationKind: MutationKind;
  output: OutputSettings;
  setMutationKind: (kind: MutationKind) => void;
  updateGenome: (recipe: (genome: GlyphGenome) => GlyphGenome) => void;
  updateOutput: (recipe: (output: OutputSettings) => OutputSettings) => void;
}

function GenomeControls({
  genome,
  mutationKind,
  output,
  setMutationKind,
  updateGenome,
  updateOutput
}: GenomeControlsProps) {
  const update = (recipe: (draft: GlyphGenome) => GlyphGenome) => {
    updateGenome((current) => normalizeGenome(recipe(structuredClone(current))));
  };
  const updateCanvas = (recipe: (draft: OutputSettings) => OutputSettings) => {
    updateOutput((current) => normalizeOutputSettings(recipe(structuredClone(current))));
  };

  return (
    <aside className="control-panel" aria-label="Glyph controls">
      <section className="control-section setup-section">
        <div className="section-title">
          <Ruler size={17} aria-hidden="true" />
          <h2>Setup</h2>
        </div>
        <div className="inline-grid two">
          <NumberControl
            label="Canvas width"
            value={output.canvas.width}
            min={320}
            max={4096}
            onChange={(value) =>
              updateCanvas((draft) => {
                draft.canvas.width = value;
                return draft;
              })
            }
          />
          <NumberControl
            label="Canvas height"
            value={output.canvas.height}
            min={320}
            max={4096}
            onChange={(value) =>
              updateCanvas((draft) => {
                draft.canvas.height = value;
                return draft;
              })
            }
          />
        </div>
        <SliderControl
          label="Resolution scale"
          min={1}
          max={2}
          step={0.05}
          value={output.canvas.renderScale}
          onChange={(value) =>
            updateCanvas((draft) => {
              draft.canvas.renderScale = value;
              return draft;
            })
          }
        />
      </section>

      <section className="control-section identity-section">
        <div className="section-title">
          <Dna size={17} aria-hidden="true" />
          <h2>Genome</h2>
        </div>
        <label className="field-control">
          <span>Char</span>
          <input
            aria-label="Glyph character"
            value={genome.char}
            maxLength={2}
            onChange={(event) =>
              update((draft) => {
                draft.char = event.currentTarget.value;
                return draft;
              })
            }
          />
        </label>
        <NumberControl
          label="Glyph seed"
          value={genome.seed}
          min={1}
          onChange={(value) =>
            update((draft) => {
              draft.seed = value;
              return draft;
            })
          }
        />
        <label className="field-control">
          <span>Font</span>
          <input
            aria-label="Base font"
            value={genome.baseFont}
            onChange={(event) =>
              update((draft) => {
                draft.baseFont = event.currentTarget.value;
                return draft;
              })
            }
          />
        </label>
      </section>

      <section className="control-section">
        <div className="section-title">
          <Shuffle size={17} aria-hidden="true" />
          <h2>Mutation</h2>
        </div>
        <div className="mutation-grid" role="group" aria-label="Mutation kind">
          {mutationKinds.map((kind) => (
            <button
              key={kind}
              type="button"
              className={kind === mutationKind ? "chip active" : "chip"}
              onClick={() => setMutationKind(kind)}
            >
              {labelForKind(kind)}
            </button>
          ))}
        </div>
      </section>

      <section className="control-section">
        <h2>Noise</h2>
        <SliderControl
          label="Scale"
          value={genome.noise.scale}
          onChange={(value) =>
            update((draft) => {
              draft.noise.scale = value;
              return draft;
            })
          }
        />
        <SliderControl
          label="Strength"
          value={genome.noise.strength}
          onChange={(value) =>
            update((draft) => {
              draft.noise.strength = value;
              return draft;
            })
          }
        />
        <SliderControl
          label="Flow"
          value={genome.noise.flow}
          onChange={(value) =>
            update((draft) => {
              draft.noise.flow = value;
              return draft;
            })
          }
        />
      </section>

      <section className="control-section">
        <h2>Shape</h2>
        <SliderControl
          label="Weight"
          value={genome.shape.weight}
          onChange={(value) =>
            update((draft) => {
              draft.shape.weight = value;
              return draft;
            })
          }
        />
        <SliderControl
          label="Contrast"
          value={genome.shape.contrast}
          onChange={(value) =>
            update((draft) => {
              draft.shape.contrast = value;
              return draft;
            })
          }
        />
        <SliderControl
          label="Spikes"
          value={genome.shape.spikes}
          onChange={(value) =>
            update((draft) => {
              draft.shape.spikes = value;
              return draft;
            })
          }
        />
      </section>

      <section className="control-section">
        <h2>Motion</h2>
        <SliderControl
          label="Speed"
          value={genome.motion.speed}
          onChange={(value) =>
            update((draft) => {
              draft.motion.speed = value;
              return draft;
            })
          }
        />
        <SliderControl
          label="Pulse"
          value={genome.motion.pulse}
          onChange={(value) =>
            update((draft) => {
              draft.motion.pulse = value;
              return draft;
            })
          }
        />
      </section>

      <section className="control-section">
        <h2>Palette</h2>
        <div className="color-grid">
          <ColorControl
            label="Ink"
            value={genome.palette.ink}
            onChange={(value) =>
              update((draft) => {
                draft.palette.ink = value;
                return draft;
              })
            }
          />
          <ColorControl
            label="Accent"
            value={genome.palette.accent}
            onChange={(value) =>
              update((draft) => {
                draft.palette.accent = value;
                return draft;
              })
            }
          />
          <ColorControl
            label="Glow"
            value={genome.palette.glow}
            onChange={(value) =>
              update((draft) => {
                draft.palette.glow = value;
                return draft;
              })
            }
          />
        </div>
      </section>

      <section className="control-section">
        <h2>Constraints</h2>
        <SliderControl
          label="Legibility"
          value={genome.constraints.legibility}
          onChange={(value) =>
            update((draft) => {
              draft.constraints.legibility = value;
              return draft;
            })
          }
        />
        <SliderControl
          label="Max warp"
          value={genome.constraints.maxWarp}
          onChange={(value) =>
            update((draft) => {
              draft.constraints.maxWarp = value;
              return draft;
            })
          }
        />
        <ToggleControl
          label="Counters"
          value={genome.constraints.preserveCounters}
          onChange={(value) =>
            update((draft) => {
              draft.constraints.preserveCounters = value;
              return draft;
            })
          }
        />
        <ToggleControl
          label="Baseline"
          value={genome.constraints.baselineLock}
          onChange={(value) =>
            update((draft) => {
              draft.constraints.baselineLock = value;
              return draft;
            })
          }
        />
      </section>

      <section className="control-section">
        <h2>Background</h2>
        <div className="inline-grid two compact">
          <ToggleControl
            label="Include"
            value={output.background.include}
            onChange={(value) =>
              updateCanvas((draft) => {
                draft.background.include = value;
                return draft;
              })
            }
          />
          <ColorControl
            label="Color"
            value={output.background.color}
            onChange={(value) =>
              updateCanvas((draft) => {
                draft.background.color = value;
                return draft;
              })
            }
          />
        </div>
      </section>

      <section className="control-section image-export-section">
        <h2>Image Export</h2>
        <div className="inline-grid two">
          <SelectControl
            label="Format"
            value={output.imageExport.format}
            options={imageFormatOptions}
            onChange={(value) =>
              updateCanvas((draft) => {
                draft.imageExport.format = value;
                return draft;
              })
            }
          />
          <SelectControl
            label="Resolution"
            value={output.imageExport.resolution}
            options={imageResolutionOptions}
            onChange={(value) =>
              updateCanvas((draft) => {
                draft.imageExport.resolution = value;
                return draft;
              })
            }
          />
        </div>
      </section>
    </aside>
  );
}

interface LineageProps {
  nodes: GlyphNode[];
  activeId: string;
  onSelect: (id: string) => void;
}

function Lineage({ nodes, activeId, onSelect }: LineageProps) {
  const parentById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node.parentId])),
    [nodes]
  );

  return (
    <section className="lineage-strip" aria-label="Lineage">
      <div className="lineage-meta">
        <span>Lineage</span>
        <strong data-testid="node-count">{nodes.length} nodes</strong>
      </div>
      <div className="lineage-scroll">
        {nodes.map((node, index) => {
          const isActive = node.id === activeId;
          const parentIndex = nodes.findIndex(
            (candidate) => candidate.id === parentById.get(node.id)
          );

          return (
            <button
              key={node.id}
              type="button"
              className={isActive ? "lineage-node active" : "lineage-node"}
              onClick={() => onSelect(node.id)}
              aria-label={`Select ${node.label}`}
            >
              <span className="node-char">{node.genome.char}</span>
              <span className="node-details">
                <strong>{node.label}</strong>
                <small>
                  #{index + 1}
                  {parentIndex >= 0 ? ` from #${parentIndex + 1}` : " root"}
                </small>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default function LiveLab() {
  const rendererRef = useRef<GlyphRendererHandle | null>(null);
  const [labState, setLabState] = useState<LabState>(() => {
    try {
      return loadLabState();
    } catch {
      return createInitialLabState();
    }
  });
  const [mutationKind, setMutationKind] = useState<MutationKind>("random");

  const activeNode = findActiveNode(labState);
  const selectedBreedNode =
    labState.nodes.find((node) => node.id === labState.selectedBreedId) ?? null;
  const breedCandidates = labState.nodes.filter(
    (node) => node.id !== activeNode.id
  );
  const output = normalizeOutputSettings(labState.output);
  const frameStyle = {
    aspectRatio: `${output.canvas.width} / ${output.canvas.height}`
  } satisfies CSSProperties;

  useEffect(() => {
    saveLabState(labState);
  }, [labState]);

  useEffect(() => {
    if (!labState.output) {
      setLabState((state) => ({
        ...state,
        output: normalizeOutputSettings(state.output)
      }));
    }
  }, [labState.output]);

  useEffect(() => {
    const nextSelectedBreedId =
      labState.selectedBreedId === activeNode.id ||
      !labState.nodes.some((node) => node.id === labState.selectedBreedId)
        ? (labState.nodes.find((node) => node.id !== activeNode.id)?.id ?? null)
        : labState.selectedBreedId;

    if (labState.selectedBreedId !== nextSelectedBreedId) {
      setLabState((state) => ({
        ...state,
        selectedBreedId: nextSelectedBreedId
      }));
    }
  }, [activeNode.id, labState.nodes, labState.selectedBreedId]);

  const updateActiveGenome = (recipe: (genome: GlyphGenome) => GlyphGenome) => {
    setLabState((state) => ({
      ...state,
      nodes: state.nodes.map((node) =>
        node.id === state.activeId
          ? {
              ...node,
              genome: normalizeGenome(recipe(node.genome))
            }
          : node
      )
    }));
  };

  const updateOutput = (recipe: (output: OutputSettings) => OutputSettings) => {
    setLabState((state) => ({
      ...state,
      output: normalizeOutputSettings(recipe(state.output))
    }));
  };

  const addNode = (genome: GlyphGenome, parentId: string | null, label: string) => {
    const node = createGlyphNode(genome, parentId, label);

    setLabState((state) => ({
      ...state,
      nodes: [...state.nodes, node],
      activeId: node.id,
      selectedBreedId:
        state.nodes.find((candidate) => candidate.id !== node.id)?.id ?? null
    }));
  };

  const handleMutate = () => {
    const genome = mutateGenome(activeNode.genome, mutationKind);
    addNode(genome, activeNode.id, labelForKind(mutationKind));
  };

  const handleFork = () => {
    addNode(activeNode.genome, activeNode.id, `Fork ${activeNode.genome.char}`);
  };

  const handleBreed = () => {
    if (!selectedBreedNode) {
      return;
    }

    const child = breedGenomes(activeNode.genome, selectedBreedNode.genome);
    addNode(
      child,
      activeNode.id,
      `Breed ${activeNode.genome.char}/${selectedBreedNode.genome.char}`
    );
  };

  const handleExport = () => {
    const { imageExport, background, canvas } = output;

    void rendererRef.current?.exportImage({
      backgroundColor: background.color,
      format: imageExport.format,
      includeBackground: background.include,
      outputSize: canvas,
      resolution: imageExport.resolution,
      fileName: `glyph-${activeNode.genome.char}-${formatSeed(
        activeNode.genome.seed
      )}-${imageExport.resolution}.${imageExport.format}`
    });
  };

  const handleReset = () => {
    setLabState(createInitialLabState());
  };

  return (
    <main className="lab-shell">
      <header className="topbar">
        <div className="brand-mark">
          <Sparkles size={19} aria-hidden="true" />
          <div>
            <h1>Generative Glyphs</h1>
            <span>
              seed {formatSeed(activeNode.genome.seed)} · {output.canvas.width}
              x{output.canvas.height}
            </span>
          </div>
        </div>
        <div className="toolbar" aria-label="Glyph actions">
          <button
            type="button"
            className="tool-button primary"
            onClick={handleMutate}
            title="Mutate"
          >
            <Shuffle size={18} aria-hidden="true" />
            <span>Mutate</span>
          </button>
          <button
            type="button"
            className="tool-button"
            onClick={handleFork}
            title="Fork"
          >
            <GitFork size={18} aria-hidden="true" />
            <span>Fork</span>
          </button>
          <label className="breed-select">
            <Blend size={17} aria-hidden="true" />
            <select
              aria-label="Breeding partner"
              value={labState.selectedBreedId ?? ""}
              disabled={breedCandidates.length === 0}
              onChange={(event) =>
                setLabState((state) => ({
                  ...state,
                  selectedBreedId: event.currentTarget.value || null
                }))
              }
            >
              {breedCandidates.length === 0 ? (
                <option value="">No mate</option>
              ) : (
                breedCandidates.map((node, index) => (
                  <option key={node.id} value={node.id}>
                    #{index + 1} {node.label}
                  </option>
                ))
              )}
            </select>
          </label>
          <button
            type="button"
            className="tool-button"
            onClick={handleBreed}
            disabled={!selectedBreedNode}
            title="Breed"
          >
            <Dna size={18} aria-hidden="true" />
            <span>Breed</span>
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() =>
              setLabState((state) => ({ ...state, frozen: !state.frozen }))
            }
            title={labState.frozen ? "Resume motion" : "Freeze motion"}
            aria-label={labState.frozen ? "Resume motion" : "Freeze motion"}
          >
            {labState.frozen ? (
              <Play size={18} aria-hidden="true" />
            ) : (
              <Pause size={18} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="tool-button"
            onClick={handleExport}
            title={`Export ${output.imageExport.format.toUpperCase()}`}
          >
            <Download size={18} aria-hidden="true" />
            <span>Export</span>
          </button>
          <button
            type="button"
            className="icon-button ghost"
            onClick={handleReset}
            title="Reset lab"
            aria-label="Reset lab"
          >
            <Snowflake size={18} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="lab-grid">
        <section className="stage-area" aria-label="Glyph stage">
          <div className="canvas-backing">
            <div className="glyph-frame" style={frameStyle}>
              <GlyphRenderer
                ref={rendererRef}
                backgroundColor={output.background.color}
                genome={activeNode.genome}
                frozen={labState.frozen}
                includeBackground={output.background.include}
                renderScale={output.canvas.renderScale}
                className="glyph-canvas"
              />
            </div>
          </div>
          <div className="stage-status" aria-live="polite">
            <span>{activeNode.label}</span>
            <span>{activeNode.genome.char}</span>
            <span>{activeNode.genome.baseFont}</span>
            <span>{output.canvas.renderScale.toFixed(2)}x preview</span>
          </div>
        </section>

        <GenomeControls
          genome={activeNode.genome}
          mutationKind={mutationKind}
          output={output}
          setMutationKind={setMutationKind}
          updateGenome={updateActiveGenome}
          updateOutput={updateOutput}
        />
      </div>

      <Lineage
        nodes={labState.nodes}
        activeId={activeNode.id}
        onSelect={(id) =>
          setLabState((state) => ({
            ...state,
            activeId: id,
            selectedBreedId:
              state.nodes.find((node) => node.id !== id)?.id ?? null
          }))
        }
      />
    </main>
  );
}
