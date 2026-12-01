// Ember Isle — a small seeded random generator. The island, the weather and the
// wolves all draw from this, so one seed replays the same world exactly.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  const random = mulberry32(seed);
  return {
    next() {
      return random();
    },
    /** Integer in [min, max). */
    int(min, max) {
      return min + Math.floor(random() * (max - min));
    },
    /** Float in [min, max). */
    range(min, max) {
      return min + random() * (max - min);
    },
    /** Pick one element of an array. */
    pick(items) {
      return items[Math.floor(random() * items.length)];
    },
    /** True with probability p. */
    chance(p) {
      return random() < p;
    },
  };
}
