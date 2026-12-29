import { type DecorItem, type DecorUse, decorPic, decorUse } from '../art/decor';
import { drawHeld } from '../art/held';
import type { PlacedDecor } from './engine';
import { type Appliance, applianceOf } from './life-scene';

/**
 * The pieces people use with E, and the food or drink in people's hands. A lazy chunk of its own (the engine loads it once the
 * house is open): the player's size budget has no room for it, and nothing here is needed before the first frame.
 */

/** What E does at a piece: the placed-piece uses, an appliance's panel, or a farm pose. */
export type UseKind = DecorUse | 'appliance' | 'chop' | 'fish' | 'arcade';
export interface UseHit {
  p: PlacedDecor;
  d: DecorItem;
  kind: UseKind;
  label: string;
}
/** What a person gets to do at each appliance, as the line on the E prompt. */
export const APPLIANCE_USE: Record<Appliance, string> = {
  fridge: 'เปิดตู้เย็น',
  coffee: 'ชงกาแฟ',
  jukebox: 'เปิดเพลง',
  tv: 'เปิดทีวี',
  bed: 'นอน',
};

/** Pieces that stand in for the game cabinet until it has its own picture. */
const ARCADE = /^(console-purple-table|tv-wall-game)$/;

/** How close (map px) my feet must be to a piece for E to use it. */
const REACH = 20;

/** What E does at a piece and the line the prompt shows, if it can be used. */
export function useOf(p: PlacedDecor, d: DecorItem): { kind: UseKind; label: string } | null {
  if (ARCADE.test(d.id)) return { kind: 'arcade', label: 'เล่นเกมสั้น' };
  const appliance = applianceOf(d.id);
  if (appliance) return { kind: 'appliance', label: APPLIANCE_USE[appliance] };
  // a tree is chopped for firewood (it stays), a fishing chair is where the rod comes out
  if (d.grow) return { kind: 'chop', label: 'ฟันไม้' };
  if (d.id.startsWith('fishing-chair')) return { kind: 'fish', label: 'ตกปลา' };
  const use = decorUse(d);
  if (!use) return null;
  const label = { sit: 'นั่ง', sleep: 'นอน', lamp: p.on ? 'ปิดไฟ' : 'เปิดไฟ', board: 'ดูบอร์ด', eat: 'กินผลไม้' }[use];
  return { kind: use, label };
}

/** The nearest usable piece within reach of my feet. */
export function nearestUse(pieces: { p: PlacedDecor; d: DecorItem }[], me: { x: number; y: number }): UseHit | null {
  let best: UseHit | null = null;
  let bestDist = REACH;
  for (const { p, d } of pieces) {
    if (d.boardSet || d.gameSet || d.stretch) continue;
    const use = useOf(p, d);
    if (!use) continue;
    const pic = decorPic(d, p.turn);
    // the foot of the piece: its bottom rows
    const dx = Math.max(p.x - me.x, 0, me.x - (p.x + pic.w));
    const dy = Math.max(p.y - 14 - me.y, 0, me.y - p.y);
    const dist = Math.hypot(dx, dy);
    if (dist < bestDist) {
      bestDist = dist;
      best = { p, d, ...use };
    }
  }
  return best;
}

/** Draw what each person holds in a hand; returns the ids held (a test hook). */
export function drawHolds(
  g: CanvasRenderingContext2D,
  people: { x: number; y: number; dir: string; held: string }[],
): string {
  const ids: string[] = [];
  for (const e of people) {
    ids.push(e.held);
    // facing away the hand is behind the body: nothing to show
    if (e.dir === 'up') continue;
    drawHeld(g, e.held, Math.round(e.x) + (e.dir === 'left' ? -8 : 8), Math.round(e.y), e.dir === 'left');
  }
  return ids.join(',');
}
