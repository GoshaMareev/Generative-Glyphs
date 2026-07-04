export const vertexShaderSource = `#version 300 es
in vec2 aPosition;
out vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const fragmentShaderSource = `#version 300 es
precision highp float;

uniform sampler2D uMask;
uniform vec2 uResolution;
uniform float uTime;
uniform float uSeed;
uniform float uNoiseScale;
uniform float uNoiseStrength;
uniform float uNoiseFlow;
uniform float uWeight;
uniform float uContrast;
uniform float uSpikes;
uniform float uSpeed;
uniform float uPulse;
uniform float uLegibility;
uniform float uMaxWarp;
uniform float uIncludeBackground;
uniform vec3 uBackgroundColor;
uniform vec3 uInkColor;
uniform vec3 uAccentColor;
uniform vec3 uGlowColor;

in vec2 vUv;
out vec4 outColor;

float hash(vec2 point) {
  point = fract(point * vec2(123.34, 456.21));
  point += dot(point, point + 45.32 + uSeed * 0.00001);
  return fract(point.x * point.y);
}

float valueNoise(vec2 point) {
  vec2 cell = floor(point);
  vec2 local = fract(point);
  vec2 blend = local * local * (3.0 - 2.0 * local);

  float a = hash(cell);
  float b = hash(cell + vec2(1.0, 0.0));
  float c = hash(cell + vec2(0.0, 1.0));
  float d = hash(cell + vec2(1.0, 1.0));

  return mix(mix(a, b, blend.x), mix(c, d, blend.x), blend.y);
}

float fbm(vec2 point) {
  float value = 0.0;
  float amplitude = 0.5;

  for (int octave = 0; octave < 5; octave++) {
    value += valueNoise(point) * amplitude;
    point *= 2.02;
    amplitude *= 0.5;
  }

  return value;
}

void main() {
  vec2 uv = vUv;
  vec2 glyphUv = uv;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  if (aspect > 1.0) {
    glyphUv.x = (uv.x - 0.5) * aspect + 0.5;
  } else {
    glyphUv.y = (uv.y - 0.5) / max(aspect, 0.0001) + 0.5;
  }
  vec2 pixel = 1.0 / max(uResolution, vec2(1.0));
  float time = uTime * mix(0.15, 2.5, uSpeed);
  float scale = mix(1.25, 9.5, uNoiseScale);
  vec2 centered = glyphUv - 0.5;
  float radial = 1.0 - smoothstep(0.05, 0.72, length(centered));

  float n1 = fbm(glyphUv * scale + vec2(time * uNoiseFlow, -time * 0.13) + uSeed * 0.0007);
  float n2 = fbm(glyphUv.yx * (scale * 1.37) + vec2(-time * 0.18, time * uNoiseFlow) + uSeed * 0.0011);
  float legibleWarp = mix(1.0, 0.32, uLegibility);
  vec2 warp = vec2(n1 - 0.5, n2 - 0.5) * uNoiseStrength * uMaxWarp * 0.42 * legibleWarp;

  float angle = atan(centered.y, centered.x);
  float spikeWave = sin(angle * mix(6.0, 48.0, uSpikes) + n1 * 8.0 + time);
  warp += normalize(centered + vec2(0.0001)) * spikeWave * uSpikes * radial * 0.022 * (1.0 - uLegibility * 0.45);

  vec2 warpedUv = glyphUv + warp;
  float mask = texture(uMask, warpedUv).r;
  float pulse = (sin(time * 3.2) * 0.5 + 0.5) * uPulse;
  float threshold = mix(0.58, 0.22, uWeight);
  float softness = mix(0.21, 0.035, uContrast);
  float edgeBreakup = (n1 - 0.5) * mix(0.03, 0.2, uContrast) * (1.0 - uLegibility * 0.45);
  float ink = smoothstep(threshold - softness, threshold + softness, mask + edgeBreakup + pulse * 0.045);

  float glow = 0.0;
  float radius = mix(3.0, 14.0, uPulse + uNoiseStrength * 0.5);
  for (int i = 0; i < 10; i++) {
    float ray = float(i) * 0.6283185;
    vec2 offset = vec2(cos(ray), sin(ray)) * pixel * radius;
    glow += texture(uMask, warpedUv + offset).r;
  }
  glow /= 10.0;

  float halo = clamp(smoothstep(0.02, 0.38, glow) - ink * 0.35, 0.0, 1.0);
  float accentEdge = clamp(halo * uSpikes * 1.3 + (1.0 - ink) * pulse * 0.09, 0.0, 1.0);
  vec3 background = mix(uBackgroundColor, uAccentColor, 0.045 + n2 * 0.055);
  vec3 color = mix(background, uGlowColor, halo * (0.26 + uPulse * 0.3));
  color = mix(color, uAccentColor, accentEdge * 0.45);
  color = mix(color, uInkColor, ink);
  float productAlpha = clamp(ink + halo * 0.7 + accentEdge * 0.32, 0.0, 1.0);
  float alpha = mix(productAlpha, 1.0, uIncludeBackground);

  outColor = vec4(color, alpha);
}
`;
