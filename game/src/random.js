// Seeded deterministic PRNG (Mulberry32) so ?seed=N produces repeatable matches and screenshots.

export function createRng(seedValue = 1) {
  let state = (Number(seedValue) | 0) || 1;
  if (state < 0) state = -state;
  state = (state ^ 0x6d2b79f5) >>> 0;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function range(min, max) {
    return min + (max - min) * next();
  }

  function int(min, maxInclusive) {
    return Math.floor(range(min, maxInclusive + 1));
  }

  function pick(items) {
    return items[Math.floor(next() * items.length)];
  }

  function chance(probability) {
    return next() < probability;
  }

  return { next, range, int, pick, chance };
}
