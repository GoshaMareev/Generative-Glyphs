import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type Ref
} from "react";
import type {
  GlyphGenome,
  ImageExportFormat,
  ImageExportResolution,
  OutputSettings
} from "../genome";
import { fragmentShaderSource, vertexShaderSource } from "./shaders";

export interface GlyphRendererHandle {
  exportImage: (options: ExportImageOptions) => Promise<void>;
  getCanvas: () => HTMLCanvasElement | null;
}

export interface ExportImageOptions {
  backgroundColor: string;
  format: ImageExportFormat;
  includeBackground: boolean;
  outputSize: OutputSettings["canvas"];
  resolution: ImageExportResolution;
  fileName?: string;
}

interface GlyphRendererProps {
  backgroundColor: string;
  className?: string;
  frozen: boolean;
  genome: GlyphGenome;
  includeBackground: boolean;
  renderScale: number;
}

interface DrawOptions {
  backgroundColor: string;
  includeBackground: boolean;
  time: number;
}

interface DrawResources {
  program: WebGLProgram;
  texture: WebGLTexture;
  uniforms: UniformMap;
  vao: WebGLVertexArrayObject;
  vertexBuffer: WebGLBuffer;
}

type UniformMap = Record<string, WebGLUniformLocation | null>;

const exportLongEdges: Record<ImageExportResolution, number> = {
  "2k": 2048,
  "4k": 4096,
  "8k": 8192
};

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  const parsed = Number.parseInt(value, 16);

  return [
    ((parsed >> 16) & 255) / 255,
    ((parsed >> 8) & 255) / 255,
    (parsed & 255) / 255
  ];
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: GLenum,
  source: string
): WebGLShader {
  const shader = gl.createShader(type);

  if (!shader) {
    throw new Error("Could not create shader.");
  }

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? "Unknown shader compile error.";
    gl.deleteShader(shader);
    throw new Error(log);
  }

  return shader;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentShaderSource);
  const program = gl.createProgram();

  if (!program) {
    throw new Error("Could not create WebGL program.");
  }

  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? "Unknown program link error.";
    gl.deleteProgram(program);
    throw new Error(log);
  }

  return program;
}

function getUniforms(
  gl: WebGL2RenderingContext,
  program: WebGLProgram
): UniformMap {
  return [
    "uMask",
    "uResolution",
    "uTime",
    "uSeed",
    "uNoiseScale",
    "uNoiseStrength",
    "uNoiseFlow",
    "uWeight",
    "uContrast",
    "uSpikes",
    "uSpeed",
    "uPulse",
    "uLegibility",
    "uMaxWarp",
    "uIncludeBackground",
    "uBackgroundColor",
    "uInkColor",
    "uAccentColor",
    "uGlowColor"
  ].reduce<UniformMap>((uniforms, name) => {
    uniforms[name] = gl.getUniformLocation(program, name);
    return uniforms;
  }, {});
}

function createDrawResources(gl: WebGL2RenderingContext): DrawResources {
  const program = createProgram(gl);
  const uniforms = getUniforms(gl, program);
  const texture = gl.createTexture();
  const vertexBuffer = gl.createBuffer();
  const vao = gl.createVertexArray();

  if (!texture || !vertexBuffer || !vao) {
    throw new Error("Could not create WebGL resources.");
  }

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW
  );

  const positionLocation = gl.getAttribLocation(program, "aPosition");
  gl.enableVertexAttribArray(positionLocation);
  gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(program);
  gl.uniform1i(uniforms.uMask, 0);

  return {
    program,
    texture,
    uniforms,
    vao,
    vertexBuffer
  };
}

function destroyDrawResources(
  gl: WebGL2RenderingContext,
  resources: DrawResources | null
) {
  if (!resources) {
    return;
  }

  gl.deleteTexture(resources.texture);
  gl.deleteBuffer(resources.vertexBuffer);
  gl.deleteVertexArray(resources.vao);
  gl.deleteProgram(resources.program);
}

function resizeCanvas(canvas: HTMLCanvasElement, renderScale: number): boolean {
  const rect = canvas.getBoundingClientRect();
  const ratio = Math.min((window.devicePixelRatio || 1) * renderScale, 3);
  const width = Math.max(320, Math.floor((rect.width || 640) * ratio));
  const height = Math.max(320, Math.floor((rect.height || 640) * ratio));

  if (canvas.width === width && canvas.height === height) {
    return false;
  }

  canvas.width = width;
  canvas.height = height;
  return true;
}

function createMaskCanvas(genome: GlyphGenome, size: number): HTMLCanvasElement {
  const mask = document.createElement("canvas");
  mask.width = size;
  mask.height = size;

  const context = mask.getContext("2d");
  if (!context) {
    return mask;
  }

  context.clearRect(0, 0, size, size);
  context.fillStyle = "#000000";
  context.fillRect(0, 0, size, size);
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineJoin = "round";

  const fontWeight = Math.round(260 + genome.shape.weight * 640);
  const fontSize = Math.round(size * (0.66 + genome.shape.contrast * 0.1));
  const fontStack = `${genome.baseFont}, Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const baselineOffset = genome.constraints.baselineLock
    ? -size * 0.035
    : (genome.noise.flow - 0.5) * size * 0.08;

  context.font = `${fontWeight} ${fontSize}px ${fontStack}`;
  context.fillText(genome.char, size / 2, size / 2 + baselineOffset);

  if (genome.shape.weight > 0.58) {
    context.strokeStyle = "#ffffff";
    context.lineWidth = (genome.shape.weight - 0.58) * size * 0.055;
    context.strokeText(genome.char, size / 2, size / 2 + baselineOffset);
  }

  return mask;
}

function drawFallback(
  canvas: HTMLCanvasElement,
  genome: GlyphGenome,
  options: DrawOptions
) {
  const context = canvas.getContext("2d");

  if (!context) {
    return;
  }

  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);

  if (options.includeBackground) {
    context.fillStyle = options.backgroundColor;
    context.fillRect(0, 0, width, height);
  }

  context.fillStyle = genome.palette.ink;
  context.shadowColor = genome.palette.glow;
  context.shadowBlur = 28 + genome.motion.pulse * 60;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `${Math.round(260 + genome.shape.weight * 640)} ${Math.round(
    Math.min(width, height) * 0.68
  )}px ${genome.baseFont}, Inter, system-ui, sans-serif`;
  context.fillText(genome.char, width / 2, height / 2 - height * 0.035);
}

function uploadMaskTexture(
  gl: WebGL2RenderingContext,
  texture: WebGLTexture,
  genome: GlyphGenome,
  canvas: HTMLCanvasElement
) {
  const size = Math.max(512, Math.min(1800, Math.max(canvas.width, canvas.height)));
  const mask = createMaskCanvas(genome, size);

  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    mask
  );
}

function setColorUniform(
  gl: WebGL2RenderingContext,
  location: WebGLUniformLocation | null,
  hex: string
) {
  gl.uniform3fv(location, hexToRgb(hex));
}

function drawWebGlFrame(
  gl: WebGL2RenderingContext,
  resources: DrawResources,
  genome: GlyphGenome,
  options: DrawOptions
) {
  const { uniforms } = resources;

  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  gl.clearColor(0, 0, 0, options.includeBackground ? 1 : 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(resources.program);
  gl.bindVertexArray(resources.vao);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, resources.texture);

  gl.uniform2f(uniforms.uResolution, gl.canvas.width, gl.canvas.height);
  gl.uniform1f(uniforms.uTime, options.time);
  gl.uniform1f(uniforms.uSeed, genome.seed);
  gl.uniform1f(uniforms.uNoiseScale, genome.noise.scale);
  gl.uniform1f(uniforms.uNoiseStrength, genome.noise.strength);
  gl.uniform1f(uniforms.uNoiseFlow, genome.noise.flow);
  gl.uniform1f(uniforms.uWeight, genome.shape.weight);
  gl.uniform1f(uniforms.uContrast, genome.shape.contrast);
  gl.uniform1f(uniforms.uSpikes, genome.shape.spikes);
  gl.uniform1f(uniforms.uSpeed, genome.motion.speed);
  gl.uniform1f(uniforms.uPulse, genome.motion.pulse);
  gl.uniform1f(uniforms.uLegibility, genome.constraints.legibility);
  gl.uniform1f(uniforms.uMaxWarp, genome.constraints.maxWarp);
  gl.uniform1f(uniforms.uIncludeBackground, options.includeBackground ? 1 : 0);
  setColorUniform(gl, uniforms.uBackgroundColor, options.backgroundColor);
  setColorUniform(gl, uniforms.uInkColor, genome.palette.ink);
  setColorUniform(gl, uniforms.uAccentColor, genome.palette.accent);
  setColorUniform(gl, uniforms.uGlowColor, genome.palette.glow);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

function renderGlyphFrame(
  canvas: HTMLCanvasElement,
  genome: GlyphGenome,
  options: DrawOptions
): boolean {
  let gl: WebGL2RenderingContext | null = null;
  let resources: DrawResources | null = null;

  try {
    gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true
    });

    if (!gl) {
      return false;
    }

    resources = createDrawResources(gl);
    uploadMaskTexture(gl, resources.texture, genome, canvas);
    drawWebGlFrame(gl, resources, genome, options);
    return true;
  } catch (error) {
    console.error(error);
    return false;
  } finally {
    if (gl) {
      destroyDrawResources(gl, resources);
    }
  }
}

function getExportDimensions(
  outputSize: OutputSettings["canvas"],
  resolution: ImageExportResolution
) {
  const longEdge = exportLongEdges[resolution];
  const ratio = outputSize.width / outputSize.height;

  if (ratio >= 1) {
    return {
      width: longEdge,
      height: Math.max(1, Math.round(longEdge / ratio))
    };
  }

  return {
    width: Math.max(1, Math.round(longEdge * ratio)),
    height: longEdge
  };
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: ImageExportFormat
): Promise<Blob> {
  const mime = format === "jpg" ? "image/jpeg" : "image/png";

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Could not encode image export."));
        }
      },
      mime,
      format === "jpg" ? 0.92 : undefined
    );
  });
}

function GlyphRenderer(
  {
    backgroundColor,
    className,
    frozen,
    genome,
    includeBackground,
    renderScale
  }: GlyphRendererProps,
  ref: Ref<GlyphRendererHandle>
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const elapsedRef = useRef(0);
  const startRef = useRef(performance.now());

  useImperativeHandle(ref, () => ({
    async exportImage({
      backgroundColor: exportBackgroundColor,
      fileName,
      format,
      includeBackground: exportIncludeBackground,
      outputSize,
      resolution
    }) {
      const dimensions = getExportDimensions(outputSize, resolution);
      const exportCanvas = document.createElement("canvas");
      const actualIncludeBackground = format === "jpg" ? true : exportIncludeBackground;
      exportCanvas.width = dimensions.width;
      exportCanvas.height = dimensions.height;

      const rendered = renderGlyphFrame(exportCanvas, genome, {
        backgroundColor: exportBackgroundColor,
        includeBackground: actualIncludeBackground,
        time: elapsedRef.current
      });

      if (!rendered) {
        drawFallback(exportCanvas, genome, {
          backgroundColor: exportBackgroundColor,
          includeBackground: actualIncludeBackground,
          time: elapsedRef.current
        });
      }

      const blob = await canvasToBlob(exportCanvas, format);
      const extension = format === "jpg" ? "jpg" : "png";
      downloadBlob(
        blob,
        fileName ?? `glyph-${genome.char}-${genome.seed}-${resolution}.${extension}`
      );
    },
    getCanvas() {
      return canvasRef.current;
    }
  }));

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    let gl: WebGL2RenderingContext | null = null;

    try {
      gl = canvas.getContext("webgl2", {
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true
      });
    } catch {
      gl = null;
    }

    if (!gl) {
      resizeCanvas(canvas, renderScale);
      drawFallback(canvas, genome, {
        backgroundColor,
        includeBackground,
        time: elapsedRef.current
      });
      return;
    }

    let frame = 0;
    let cancelled = false;
    let resources: DrawResources | null = null;

    try {
      resources = createDrawResources(gl);

      const render = (now: number) => {
        if (cancelled || !resources || !gl) {
          return;
        }

        const resized = resizeCanvas(canvas, renderScale);
        if (resized) {
          uploadMaskTexture(gl, resources.texture, genome, canvas);
        }

        if (!frozen) {
          elapsedRef.current = (now - startRef.current) / 1000;
        }

        drawWebGlFrame(gl, resources, genome, {
          backgroundColor,
          includeBackground,
          time: elapsedRef.current
        });

        frame = window.requestAnimationFrame(render);
      };

      resizeCanvas(canvas, renderScale);
      uploadMaskTexture(gl, resources.texture, genome, canvas);
      frame = window.requestAnimationFrame(render);
    } catch (error) {
      console.error(error);
      resizeCanvas(canvas, renderScale);
      drawFallback(canvas, genome, {
        backgroundColor,
        includeBackground,
        time: elapsedRef.current
      });
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);

      if (gl) {
        destroyDrawResources(gl, resources);
      }
    };
  }, [backgroundColor, genome, frozen, includeBackground, renderScale]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      aria-label="Live glyph renderer"
      data-testid="glyph-canvas"
    />
  );
}

export default forwardRef(GlyphRenderer);
