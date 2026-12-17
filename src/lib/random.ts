/** Small deterministic PRNG. The same seed always returns the same sequence. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Map any finite (or non-finite) number to a stable unsigned 32-bit seed. */
export function toSeed(value: number, fallback = 1): number {
  if (!Number.isFinite(value)) return fallback >>> 0;
  return Math.abs(Math.trunc(value)) >>> 0 || fallback >>> 0;
}
