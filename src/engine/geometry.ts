import type { Mode, Params, ParamKey } from "../glyph-core";
export type Mask = { data: Uint8ClampedArray; w: number; h: number };
export interface RendererDefinition {
  genes: ParamKey[];
}
const common: ParamKey[] = [
  "scale",
  "strength",
  "flow",
  "density",
  "weight",
  "contrast",
  "maxwarp",
  "speed",
  "pulse",
];
export const definitions: Record<Mode, RendererDefinition> = {
  dots: { genes: [...common, "spikes", "legibility"] },
  scan: { genes: common },
  ribbon: { genes: common },
  hatch: { genes: common },
  contour: { genes: [...common, "spikes"] },
};
export type FrameInput = {
  mode: Mode;
  params: Params;
  seed: number;
  duration: number;
  loop: boolean;
  ink: string;
  accent: string;
};
export type Primitive = { points: number[]; size: number; alpha: number; color: string };
export type RenderFrame = Primitive[];
// Self-contained functions also form the portable embed runtime. Units are 1/1024 of the square.
export function geometry(
  input: FrameInput,
  mask: Mask,
  time: number,
  mouse?: { x: number; y: number; active: boolean },
): RenderFrame {
  const { params: p, mode, seed, loop, duration, ink, accent } = input;
  const frame: RenderFrame = [];
  const tau = 2 * Math.PI,
    phase = ((time % duration) / duration) * tau,
    rate = 0.15 + 1.5 * p.speed;
  const t = loop ? Math.sin(phase) * rate : time * rate;
  const drift = loop ? (1 - Math.cos(phase)) * rate : 0;
  const pulse = 1 + 0.12 * p.pulse * Math.sin(loop ? phase : time * rate * 3);
  const box = 800,
    origin = 112;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= box || y >= box
      ? 0
      : mask.data[4 * (Math.floor((y / box) * mask.h) * mask.w + Math.floor((x / box) * mask.w)) + 3];
  const hash = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 0.001) * 43758.5453;
    return n - Math.floor(n);
  };
  function noise(x: number, y: number) {
    const scale = 0.008 + p.scale * 0.03;
    x = x * scale + t * (0.3 + p.flow);
    y = y * scale + drift - t * 0.12 * p.flow;
    const i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    return (
      (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) +
      (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
    );
  }
  function place(x: number, y: number) {
    x += origin;
    y += origin;
    if (mouse?.active) {
      const dx = x - mouse.x,
        dy = y - mouse.y,
        r = Math.hypot(dx, dy),
        a = Math.max(0, 1 - r / 175) ** 2 * 2 * p.maxwarp;
      x += dx * a;
      y += dy * a;
    }
    return [x, y];
  }
  const threshold = 34 + (1 - p.weight) * 120;
  const amp = (4 + p.strength * 78) * (0.35 + p.maxwarp) * pulse;
  const alpha = 0.48 + p.contrast * 0.51;
  const lineWidth = (1 + 4 * p.weight) * pulse;
  if (mode === "scan" || mode === "ribbon") {
    const vertical = mode === "ribbon";
    for (let row = 0, s = 0; s < box; row++, s += 16 - p.density * 10) {
      let points: number[] = [];
      function end() {
        if (points.length > 2) frame.push({ points, size: lineWidth, alpha, color: row % 6 ? ink : accent });
        points = [];
      }
      for (let q = 0; q < box; q += 4) {
        const x = vertical ? s : q,
          y = vertical ? q : s;
        if (at(x, y) < threshold) {
          end();
          continue;
        }
        const off = (noise(x, y) - 0.5) * amp * 1.3;
        points.push(...place(vertical ? x + off : x, vertical ? y : y + off));
      }
      end();
    }
    return frame;
  }
  const step = mode === "dots" ? 19 - 5 * p.legibility - 7 * p.density : 15 - 7 * p.density;
  for (let y = 0; y < box; y += step)
    for (let x = 0; x < box; x += step) {
      const a = at(x, y);
      if (a < threshold) continue;
      const n = noise(x, y),
        angle = n * tau;
      const off = (n - 0.5) * 2 * amp;
      const color = n > (mode === "contour" ? 0.61 : 0.81) ? accent : ink;
      if (mode === "hatch") {
        const theta = angle + t * (0.2 + p.speed) + p.contrast * 3;
        const len = (4 + 10 * p.weight) * pulse;
        const dx = Math.cos(theta) * len,
          dy = Math.sin(theta) * len;
        const [cx, cy] = place(x + off * 0.35, y + off * 0.35);
        frame.push({ points: [cx - dx, cy - dy, cx + dx, cy + dy], alpha, size: lineWidth * 0.78, color });
        continue;
      }
      if (
        mode === "contour" &&
        Math.min(at(x - step, y), at(x + step, y), at(x, y - step), at(x, y + step)) >= threshold
      ) {
        if (n > 0.78) frame.push({ points: place(x, y), alpha: alpha * 0.29, color: ink, size: 1.35 });
        continue;
      }
      const radius = (1.6 + p.weight * 4) * (1 + p.spikes * (Math.abs(n - 0.5) * 2 + 0.3)) * pulse;
      frame.push({
        points: place(x + Math.cos(angle) * off, y + Math.sin(angle) * off),
        size: radius,
        color,
        alpha: (alpha * a) / 255,
      });
    }
  return frame;
}
export function paint(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  frame: RenderFrame,
  size: number,
  bg: string | null,
) {
  ctx.save();
  try {
    ctx.clearRect(0, 0, size, size);
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);
    }
    ctx.scale(size / 1024, size / 1024);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const { points: p, size: w, alpha, color } of frame) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      if (p.length === 2) {
        ctx.arc(p[0], p[1], w, 0, 2 * Math.PI);
        ctx.fillStyle = color;
        ctx.fill();
      } else {
        ctx.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.stroke();
      }
    }
  } finally {
    ctx.restore();
  }
}
