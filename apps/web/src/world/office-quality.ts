// How much the 3D office draws. A first guess from what the machine says about itself, then real frames decide: the first
// ones are timed, and a machine that needs too long gets a lighter picture instead of a slow one.

/** 0: light (software and old phones) · 1: grain and soft shadows · 2: everything. */
export type Quality = 0 | 1 | 2;

export interface Machine {
  /** What the graphics driver calls itself, or an empty string. */
  renderer: string;
  /** A finger instead of a mouse: a phone or a tablet. */
  touch: boolean;
  cores?: number;
  /** Memory in GB, where the browser tells. */
  memory?: number;
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|virgl|paravirtual/i;
const OLD =
  /mali-(4|t[67])|adreno \(tm\) [2345]\d\d|powervr (sgx|rogue g6[12])|tegra [234]|intel.* hd graphics( [2-5]\d00)?\b(?! \d)|geforce [6-9]\d00|gma/i;

export function firstQuality(m: Machine): Quality {
  if (SOFTWARE.test(m.renderer)) return 0;
  if (OLD.test(m.renderer) || (m.memory ?? 8) <= 2 || (m.cores ?? 8) <= 2) return m.touch ? 0 : 1;
  return m.touch && ((m.memory ?? 8) <= 4 || (m.cores ?? 8) <= 4) ? 1 : 2;
}

/**
 * What each step costs in detail. `most` is the most pixels a frame may paint, `pixels` how many of them may go into being
 * sharper than one for each CSS pixel; `map` (heights toward the sun), `shade` (the shadows made from it) and `open` (light from
 * the sky) are the sides of the light maps, `taps` how many points each spot of them looks at.
 */
export const LEVELS = [
  { most: 800_000, pixels: 800_000, map: 1024, shade: 768, open: 384, taps: 12, people: false, detail: 0 },
  { most: 1_700_000, pixels: 1_300_000, map: 1536, shade: 1024, open: 640, taps: 18, people: true, detail: 1 },
  { most: 3_200_000, pixels: 1_800_000, map: 2048, shade: 2048, open: 1024, taps: 24, people: true, detail: 2 },
] as const;

/**
 * Longest time (ms) a frame may take on each level before the next lighter one takes over. The heaviest may use half of what a
 * screen gives a frame, so that a weak graphics card is not kept busy all the time for a little more detail.
 */
const LIMIT = [Number.POSITIVE_INFINITY, 16, 8];
const TIMED = 5;
/** A first frame may take this long (ms) for the shaders and the uploads; beyond it there is no graphics card behind it. */
const START = 2500;

/**
 * Times the first frames of a level and says when it is too heavy. Reading a frame back makes the GPU finish it, which holds up
 * the page, so only a few are timed. The very first hardly counts: it also pays for the shaders and the uploads.
 */
export class Pace {
  private seen = 0;
  private best = Number.POSITIVE_INFINITY;
  /** `settled`: this level already proved itself on this visit. */
  constructor(
    public quality: Quality,
    private settled = false,
  ) {}

  /** Is the next frame one to time? */
  get timing() {
    return !this.settled && this.quality > 0;
  }

  /** A timed frame took this long. True: the level just went down, draw again with the new one. */
  took(ms: number): boolean {
    const limit = LIMIT[this.quality]!;
    if (!this.seen++) return ms > START && this.to(0);
    this.best = Math.min(this.best, ms);
    // hopeless: do not try the level between, nor time more of these
    if (ms > limit * 8) return this.to(0);
    if (this.seen < TIMED) return false;
    if (this.best > limit) return this.to((this.quality - 1) as Quality);
    this.settled = true;
    return false;
  }

  private to(quality: Quality) {
    this.quality = quality;
    this.settled = quality === 0;
    this.seen = 0;
    this.best = Number.POSITIVE_INFINITY;
    return true;
  }
}

/** The canvas pixels for each CSS pixel: as sharp as the screen, within what the engine and this level allow. */
export const pixelRatio = (quality: Quality, w: number, h: number, cap: number, screen: number) => {
  const { most, pixels } = LEVELS[quality];
  const fits = (n: number) => Math.sqrt(n / (w * h));
  return Math.min(cap, screen || 1, Math.max(Math.min(1, fits(most)), fits(pixels)));
};
