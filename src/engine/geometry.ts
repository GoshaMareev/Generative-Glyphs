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
  halftone: { genes: common },
  voronoi: { genes: common },
  particles: { genes: common },
  glitch: { genes: common },
  wireframe: { genes: common },
  stipple: { genes: common },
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
  gradient?: string;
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
  function finish() {
    if (!input.gradient) return frame;
    const rgb = (hex: string) => {
      const h =
        hex.length === 4
          ? hex
              .slice(1)
              .split("")
              .map((c) => c + c)
              .join("")
          : hex.slice(1);
      return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    };
    const stops = [rgb(ink), rgb(input.gradient), rgb(accent)];
    for (const item of frame) {
      const x = item.points[0],
        y = item.points[1];
      const f = Math.min(2, Math.max(0, (x + y - 360) / 660)),
        i = f >= 1 ? 1 : 0;
      item.color =
        "#" +
        stops[i]
          .map((v, j) =>
            Math.round(v + (stops[i + 1][j] - v) * (f - i))
              .toString(16)
              .padStart(2, "0"),
          )
          .join("");
    }
    return frame;
  }
  if (mode === "voronoi") {
    // Clip each site against the bisectors of nearby jittered lattice sites.
    const step = 44 - 28 * p.density;
    function site(i: number, j: number) {
      const x = (i + 0.5) * step,
        y = (j + 0.5) * step;
      const jitter = 0.28 + 0.5 * p.strength;
      return [
        x + (hash(i, j) - 0.5) * step * jitter + (noise(x, y) - 0.5) * step * (0.14 + p.maxwarp * 0.36),
        y + (hash(j, -i) - 0.5) * step * jitter + (noise(y, x) - 0.5) * step * (0.14 + p.maxwarp * 0.36),
      ];
    }
    for (let i = 0; i * step < box; i++)
      for (let j = 0; j * step < box; j++) {
        const [x, y] = site(i, j);
        if (at(x, y) < threshold) continue;
        let polygon = [
          [-step, -step],
          [step, -step],
          [step, step],
          [-step, step],
        ];
        for (let a = i - 2; a <= i + 2; a++)
          for (let b = j - 2; b <= j + 2; b++) {
            if (i === a && j === b) continue;
            const [u, v] = site(a, b),
              dx = u - x,
              dy = v - y,
              limit = (dx * dx + dy * dy) / 2;
            const next: number[][] = [];
            for (let k = 0; k < polygon.length; k++) {
              const r = polygon[k],
                s = polygon[(k + 1) % polygon.length],
                dr = r[0] * dx + r[1] * dy - limit,
                ds = s[0] * dx + s[1] * dy - limit;
              if (dr <= 0) next.push(r);
              if (dr > 0 !== ds > 0)
                next.push([r[0] + ((s[0] - r[0]) * dr) / (dr - ds), r[1] + ((s[1] - r[1]) * dr) / (dr - ds)]);
            }
            polygon = next;
          }
        if (polygon.length >= 3)
          frame.push({
            points: [...polygon, polygon[0]].flatMap(([u, v]) => place(x + u * 0.87, y + v * 0.87)),
            size: lineWidth * 0.64,
            alpha,
            color: noise(x, y) > 0.67 ? accent : ink,
          });
      }
    return finish();
  }
  if (mode === "glitch") {
    for (let y = 0; y < box; y += 17 - 13 * p.density) {
      const shift = (noise(0, y) - 0.5) * amp * 3;
      for (let x = 0; x < box; x += 3) {
        if (at(x, y) < threshold) continue;
        const left = x;
        while (x < box && at(x, y) >= threshold) x += 3;
        const off = shift + amp * (noise(left, y) - 0.5);
        for (const layer of [1, 0]) {
          const dx = off * (1 + layer * 0.64);
          frame.push({
            points: [...place(left + dx, y + layer), ...place(x + dx, y + layer)],
            color: layer ? accent : ink,
            size: lineWidth * (layer ? 2 : 1.7),
            alpha,
          });
        }
      }
    }
    return finish();
  }
  if (mode === "halftone" || mode === "particles" || mode === "stipple" || mode === "wireframe") {
    const step = (mode === "stipple" ? 10 : mode === "wireframe" ? 32 : 21) * (1 - p.density * 0.58);
    const point = (x: number, y: number) =>
      place(x + (noise(x, y) - 0.5) * amp * 0.6, y + (noise(y, x) - 0.5) * amp * 0.6);
    for (let j = 0; j * step < box; j++)
      for (let i = 0; i * step < box; i++) {
        const scatter = mode === "particles" || mode === "stipple";
        const x = (i + (scatter ? hash(i, j) : mode === "halftone" ? (j % 2) * 0.5 : 0)) * step,
          y = (j + (scatter ? hash(j, -i) : 0)) * step;
        if (at(x, y) < threshold) continue;
        const n = noise(x, y),
          color = n > 0.68 ? accent : ink;
        if (mode === "wireframe") {
          for (const [u, v] of [
            [x + step, y],
            [x, y + step],
            [x + step, y + step],
          ])
            if (at(u, v) >= threshold && at((x + u) / 2, (y + v) / 2) >= threshold)
              frame.push({ points: [...point(x, y), ...point(u, v)], size: lineWidth * 0.46, alpha, color });
        } else if (mode === "particles") {
          const theta = tau * n,
            dist = amp * (0.25 + hash(i, j));
          const pos = (r: number) => place(x + Math.cos(theta) * r, y + Math.sin(theta) * r);
          frame.push(
            {
              points: [...pos(dist * 0.55), ...pos(dist)],
              size: lineWidth * 0.45,
              alpha: alpha * 0.48,
              color,
            },
            { points: pos(dist), size: lineWidth * (0.45 + hash(i, -j)), alpha, color },
          );
        } else if (mode === "halftone") {
          frame.push({
            points: place(x, y),
            size: step * (0.12 + p.weight * 0.48) * Math.max(0.1, 0.75 + ((n - 0.5) * amp) / 32) * pulse,
            alpha,
            color,
          });
        } else if (hash(-i, j) < 0.32 + n * 0.85) {
          frame.push({
            points: place(x + (n - 0.5) * amp * 0.28, y),
            size: lineWidth * (0.23 + hash(j, i) * 0.54),
            alpha,
            color,
          });
        }
      }
    return finish();
  }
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
    return finish();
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
  return finish();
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
