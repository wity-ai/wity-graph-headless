/**
 * Seeded chance — one generator (mulberry32) for everything that must come out the same twice: the same seed, the same
 * draws, on every machine. Whoever runs something makes one from its seed and hands it on; nothing here is global.
 */

/** A generator of numbers in [0, 1) from a whole-number seed. */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A seed made from several (a run's seed, the step, the rule): the same parts, the same seed; parts that differ by
 * one give seeds that have nothing in common. So a run continued from where it was kept draws what it would have drawn.
 */
export function seedFrom(...parts) {
  let h = 0x811c9dc5;
  for (const part of parts) {
    h = Math.imul(h ^ (part >>> 0), 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h ^= h >>> 13;
  }
  return h >>> 0;
}
