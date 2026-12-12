/**
 * Adapt rendering without slowing simulation, input, or voice. Only consecutive rAF
 * callbacks can measure the cost of a frame. Background time and idle timers cannot.
 */
export class FrameBudget {
  private cost = 0;
  private slow = 0;
  private automaticCap = 2;
  private frameMs = 1000 / 60;
  constructor(public saving = false) {}

  get pixelRatioCap() {
    return this.saving ? 1 : this.automaticCap;
  }

  observe(step: number, painted: boolean) {
    if (step <= 0) return;
    // Track a fast screen quickly, and let the frame duration creep back up.
    if (step > 3 && step < 40) this.frameMs += (step - this.frameMs) * (step < this.frameMs ? 1 : 0.05);
    if (!painted) return;
    this.cost = this.cost * 0.6 + Math.min(step, 4000) * 0.4;
    // A single long GC pause must not permanently lower the map's resolution.
    this.slow = step > 80 && this.cost > 80 ? this.slow + 1 : 0;
    if (this.slow >= 6 && this.pixelRatioCap > 1) {
      // Lower resolution once per visit. Avoid expensive repeated probes on software renderers.
      this.automaticCap = 1;
      this.cost = 0;
      this.slow = 0;
    }
  }

  /** Drop paints on very slow renderers. In saver mode cap active rendering near 30 fps. */
  get paintGap() {
    if (this.slow >= 3 && this.cost > 150) return Math.min(1500, this.cost * 3);
    return this.saving ? 32 : 0;
  }

  /** Allow a little slack so a 60 Hz display paints every 2nd / 4th / 6th frame. */
  idleGap(focused: boolean, covered: boolean) {
    if (covered) return 96;
    if (this.saving) return focused ? 96 : 160;
    return focused ? 29 : 62;
  }

  /** Wake half a screen frame before the next idle update. */
  sleepUntil(now: number, handed: boolean, gap: number, elapsed: number) {
    // An animation may be due sooner than the next full idle interval.
    const remaining = elapsed >= gap ? gap : gap - elapsed;
    const f = this.frameMs;
    return now + (handed ? f : 0) + Math.ceil((remaining - 1) / f) * f - f / 2;
  }
}
