// What the map remembers about a drop while decorating: which piece to look for in the house's answer, and the warning
// that is up. Small and always loaded; the check itself (walkway-drop.ts) arrives with the first drop.

import { signal } from '@preact/signals';
import type { PlacedDecor } from './engine';
import type { WalkResult } from './walkway';
import type { WalkScene } from './walkway-drop';

/** A drop that was sent: the piece as the house should answer with it. No id: a new piece. */
export interface Drop {
  id?: number;
  item: string;
  x: number;
  y: number;
  turn?: number;
  w?: number;
  h?: number;
}

export interface WalkHost {
  pieces(): PlacedDecor[];
  scene(): WalkScene;
  /** May this piece stand here? (the same rules as placing it by hand) */
  mayStand(p: PlacedDecor, x: number, y: number): boolean;
  /** Send the move. */
  move(p: PlacedDecor, x: number, y: number): void;
  /** Test hook: "doors,seats" cut off, or empty. */
  mark(value: string): void;
}

const same = (a: PlacedDecor, b: PlacedDecor) =>
  a.x === b.x && a.y === b.y && (a.turn ?? 0) === (b.turn ?? 0) && a.w === b.w && a.h === b.h;

export class WalkWatch {
  /** How many doors and seats the last drop cut off, while the warning is up. */
  readonly warning = signal<{ doors: number; seats: number } | null>(null);
  result: WalkResult | null = null;
  private sent: { drop: Drop; old?: PlacedDecor; had: Set<number> } | null = null;
  private held: { piece: PlacedDecor; old?: PlacedDecor } | null = null;

  constructor(private host: WalkHost) {}

  /** A piece is on its way to the house. Call before the list is changed. */
  watch(drop: Drop) {
    const list = this.host.pieces();
    this.clear();
    this.sent = { drop, old: list.find((p) => p.id === drop.id), had: new Set(list.map((p) => p.id)) };
  }

  /** The house's list changed. */
  settle(list: readonly PlacedDecor[]) {
    const held = this.held;
    if (held && !list.some((p) => p.id === held.piece.id && same(p, held.piece))) this.clear();
    const s = this.sent;
    if (!s) return;
    const { drop, old, had } = s;
    const piece = list.find(
      (p) =>
        (drop.id === undefined ? !had.has(p.id) : p.id === drop.id) &&
        p.item === drop.item &&
        p.x === drop.x &&
        p.y === drop.y &&
        (p.turn ?? 0) === (drop.turn ?? old?.turn ?? 0) &&
        (drop.w === undefined || p.w === drop.w) &&
        (drop.h === undefined || p.h === drop.h),
    );
    if (!piece) return;
    this.sent = null;
    this.held = { piece, old };
    void this.check(this.held);
  }

  clear() {
    this.sent = null;
    this.held = null;
    this.show(null);
  }

  private show(result: WalkResult | null) {
    this.result = result;
    let doors = 0;
    let seats = 0;
    for (const l of result?.lost ?? [])
      if (l.kind === 'door') doors += l.n;
      else seats += l.n;
    this.warning.value = result ? { doors, seats } : null;
    this.host.mark(result ? `${doors},${seats}` : '');
  }

  private before({ piece, old }: { piece: PlacedDecor; old?: PlacedDecor }) {
    const list = this.host.pieces();
    return old ? list.map((p) => (p.id === piece.id ? old : p)) : list.filter((p) => p.id !== piece.id);
  }

  private async check(held: { piece: PlacedDecor; old?: PlacedDecor }) {
    // (a build that could not load it just gives no warning)
    const m = await import('./walkway-drop').catch(() => null);
    if (!m || this.held !== held) return;
    const result = m.checkDrop(this.host.scene(), this.before(held), this.host.pieces());
    if (result.lost.length) this.show(result);
    else this.clear();
  }

  /** "ย้ายไปที่ว่างใกล้สุด". False when there is no such spot (the warning stays). */
  async moveAway(): Promise<boolean> {
    const held = this.held;
    const m = await import('./walkway-drop');
    if (!held || this.held !== held) return true;
    const spot = m.openSpot(this.host.scene(), this.before(held), this.host.pieces(), held.piece, (x, y) =>
      this.host.mayStand(held.piece, x, y),
    );
    if (!spot) return false;
    this.clear();
    this.host.move(held.piece, spot.x, spot.y);
    return true;
  }
}
