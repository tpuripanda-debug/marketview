// Deterministic seeded PRNG (mulberry32) so demos are exactly repeatable
// given the same SEED env var. Not cryptographic — used only for the
// simulated market feed.
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SeededRandom {
  private rand: () => number;
  constructor(seed: number) {
    this.rand = mulberry32(seed);
  }
  next(): number {
    return this.rand();
  }
  range(min: number, max: number): number {
    return min + this.rand() * (max - min);
  }
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }
  pick<T>(arr: T[]): T {
    return arr[this.int(0, arr.length - 1)];
  }
  bool(p = 0.5): boolean {
    return this.rand() < p;
  }
  // Box-Muller for approximately-normal price jitter
  gaussian(mean = 0, stdev = 1): number {
    const u1 = Math.max(this.rand(), 1e-9);
    const u2 = this.rand();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z * stdev;
  }
}
