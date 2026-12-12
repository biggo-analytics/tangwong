import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import '../../styles/board.css';
import { paintFloor } from './pixel';

/** How big the board may be: one art pixel is `K` screen pixels, and the board may use `maxArt` art pixels a side. */
export interface Fit {
  K: number;
  maxArt: number;
}

/** What a board wants from the stage: `min` art px a side, `lift` art px of room above; `alt` is a smaller fallback tried at scale 3 before dropping to 2. */
export interface Want {
  min: number;
  lift: number;
  alt?: { min: number; lift: number };
}

/**
 * The stage of a board-game table: a pixel-art floor, the opponent on top, the board on a wooden table in the
 * middle, you at the bottom. It measures itself and hands the board its size, favouring whole-pixel scales
 * when there is room. The card tables keep their own stage.
 */
export function BoardStage(p: {
  top: ComponentChildren;
  bottom: ComponentChildren;
  banner?: ComponentChildren;
  board: (fit: Fit) => ComponentChildren;
  /**
   * A board that wants a certain size (chess: tall pieces need `min` art px a side) takes the biggest scale that
   * gives it that, down to a fractional scale on small phones, and keeps `lift` art px for pieces that stand taller
   * than their square. Without it the scale is 3, or 4 on a big stage. On a wide stage the seats (in the corners) may
   * float over the floor instead of taking rows, so the board gets the full height.
   */
  want?: Want;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const floor = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<Fit | null>(null);
  const [side, setSide] = useState(false);
  useLayoutEffect(() => {
    const el = stage.current;
    const t = top.current;
    const b = bottom.current;
    if (!el || !t || !b) return;
    let last = '';
    let frame: number | undefined;
    const measure = () => {
      frame = undefined;
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (!W || !H) return;
      if (floor.current && last !== `${W}x${H}`) paintFloor(floor.current, W, H, 3);
      last = `${W}x${H}`;
      // Short screens need room for the full grid, its tallest pieces and both seats.
      // Use the same scale for the canvas and its hit targets, even below the 2× pixel-art minimum.
      const compact = H < 540 || W < 370;
      el.toggleAttribute('data-compact', compact);
      if (compact) {
        const side = W >= 470 && W > H;
        // Keep the full chess cell. At 14 art pixels the next rank's tall pieces cover the preceding row's taps.
        const { min, lift } = p.want ?? { min: 82, lift: 0 };
        const width = W - (side ? 2 * 140 : 20);
        const height = H - (side ? 20 : 32 + t.offsetHeight + b.offsetHeight);
        const K = Math.max(0.5, Math.min(p.want ? 2 : 3, width / (min + 6), height / (min + 9 + lift)));
        const maxArt = Math.max(min, Math.floor(Math.min(width / K - 6, height / K - 9 - lift)));
        el.style.setProperty('--lift', `${lift * K}px`);
        setSide(side);
        setFit((old) => (old && old.K === K && old.maxArt === maxArt ? old : { K, maxArt }));
        return;
      }
      // the thin wood rim (3 art px each side) and the floor around it
      const room = (k: number, lift: number) =>
        Math.min(W - 30 - 6 * k, H - 48 - t.offsetHeight - b.offsetHeight - 24 - 6 * k - 3 * k - 22 - lift * k);
      let K = W >= 560 && H >= 640 ? 4 : 3;
      let sideMode = false;
      if (p.want) {
        const w = p.want;
        // seats in the corners, out of the flow: the board has the whole height when no seat would sit on it
        const roomSide = (k: number, lift: number) => Math.min(W - 30 - 6 * k, H - 48 - 24 - 9 * k - lift * k - 22);
        const seatsClear = (k: number, art: number, lift: number) => {
          const bw = (art + 6) * k;
          const bh = (art + 6) * k;
          const x0 = (W - bw) / 2;
          const above = (H - bh) / 2 - lift * k - 12;
          const below = (H - bh) / 2 - 3 * k - 12;
          const free = (seat: HTMLElement, gap: number) => x0 >= seat.offsetWidth + 30 || gap >= seat.offsetHeight + 28;
          return free(t, above) && free(b, below);
        };
        const tries: { k: number; min: number; lift: number }[] = [
          { k: 4, ...w },
          { k: 3, ...w },
          ...(w.alt ? [{ k: 3, ...w.alt }] : []),
        ];
        const stacked = tries.find((x) => room(x.k, x.lift) / x.k >= x.min);
        const floating = tries.find(
          (x) => roomSide(x.k, x.lift) / x.k >= x.min && W >= 640 && seatsClear(x.k, x.min, x.lift),
        );
        // the bigger scale wins; at the same scale and size keep the seats in their rows
        const pick =
          floating && (!stacked || floating.k > stacked.k || (floating.k === stacked.k && floating.min > stacked.min))
            ? floating
            : stacked;
        sideMode = !!pick && pick === floating && pick !== stacked;
        K = pick?.k ?? 2;
        const lift = pick?.lift ?? w.lift;
        const r = sideMode ? roomSide(K, lift) : room(K, lift);
        const maxArt = Math.max(30, Math.floor(r / K));
        setSide(sideMode);
        setFit((old) => (old && old.K === K && old.maxArt === maxArt ? old : { K, maxArt }));
        return;
      }
      setSide(false);
      const maxArt = Math.max(30, Math.floor(room(K, 0) / K));
      setFit((old) => (old && old.K === K && old.maxArt === maxArt ? old : { K, maxArt }));
    };
    measure();
    // Compact padding and seat placement resize the observed boxes. Apply changes after observer delivery.
    const ro = new ResizeObserver(() => {
      frame ??= requestAnimationFrame(measure);
    });
    ro.observe(el);
    ro.observe(t);
    ro.observe(b);
    return () => {
      ro.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div class={side ? 'bk-stage bk-floating' : 'bk-stage'} ref={stage} style={{ '--k': fit?.K ?? 3 }}>
      <canvas class="bk-floor" ref={floor} />
      {/* the bottom seat comes first in the DOM (a spectator reads seat 0 first); CSS puts it at the bottom */}
      <div class="bk-bot" ref={bottom}>
        {p.bottom}
      </div>
      <div class="bk-top" ref={top}>
        {p.top}
      </div>
      <div class="bk-mat">{fit && p.board(fit)}</div>
      {p.banner}
    </div>
  );
}
