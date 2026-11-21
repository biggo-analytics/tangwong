/** Source of randomness injected into game reducers. Servers use {@link cryptoRng}; tests and bots may use {@link seededRng}. */
export interface Rng {
  /** Uniform integer in [0, n). */
  int(n: number): number;
}

function assertBound(n: number): void {
  if (!Number.isInteger(n) || n <= 0 || n > 0x100000000)
    throw new RangeError(`rng bound must be an integer in 1..2^32, got ${n}`);
}

/** Cryptographically secure RNG with rejection sampling (no modulo bias). */
export function cryptoRng(): Rng {
  const buf = new Uint32Array(1);
  return {
    int(n) {
      assertBound(n);
      const limit = Math.floor(0x100000000 / n) * n;
      for (;;) {
        crypto.getRandomValues(buf);
        const x = buf[0]!;
        if (x < limit) return x % n;
      }
    },
  };
}

/** Deterministic RNG (mulberry32) for tests, replays and bot personalities. Never use it to shuffle real decks. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int(n) {
      assertBound(n);
      return Math.floor(next() * n);
    },
  };
}

/** Random lowercase hex string of `bytes` bytes drawn from `rng`. */
export function randomHex(rng: Rng, bytes = 16): string {
  let out = '';
  for (let i = 0; i < bytes; i++) out += rng.int(256).toString(16).padStart(2, '0');
  return out;
}
