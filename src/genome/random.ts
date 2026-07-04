export type Rng = () => number;

export function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) {
    return 1;
  }

  const normalized = Math.floor(Math.abs(seed)) >>> 0;
  return normalized === 0 ? 1 : normalized;
}

export function hashString(input: string): number {
  let hash = 2166136261;

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return normalizeSeed(hash);
}

export function combineSeeds(...seeds: number[]): number {
  return normalizeSeed(
    seeds.reduce(
      (hash, seed) => Math.imul(hash ^ normalizeSeed(seed), 16777619),
      2166136261
    )
  );
}

export function createSeededRandom(seed: number): Rng {
  let state = normalizeSeed(seed);

  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function signedJitter(rng: Rng, amount: number): number {
  return (rng() * 2 - 1) * amount;
}
