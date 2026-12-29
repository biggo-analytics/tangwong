import { describe, expect, it } from 'vitest';
import { fightPoseFrame, hurtFrame, isGunItem, swingMove } from '../src/world/fight-pose';

describe('fight poses of the character sheet', () => {
  it('picks the move for what is swung', () => {
    expect(swingMove('hand')?.move).toBe('punch');
    expect(swingMove('pillow')?.move).toBe('hit');
    expect(swingMove('bat')?.move).toBe('hit');
    expect(swingMove('knife')?.move).toBe('stab');
    expect(swingMove('wgun')?.move).toBe('shoot');
    expect(swingMove('balloon')?.move).toBe('throw');
    expect(swingMove('potion')?.move).toBe('drink');
    expect(swingMove('speed')?.move).toBe('pick');
    expect(swingMove('shield')).toBeNull();
    expect(isGunItem('popper')).toBe(true);
  });

  it('walks through the frames of a swing in the facing direction, then stops', () => {
    const o = { item: 'hand', dir: 'right', moving: false, heldAt: 0, swing: { at: 1000, item: 'hand' } } as const;
    expect(fightPoseFrame({ ...o, now: 1000 })).toEqual({ row: 14, col: 0 });
    expect(fightPoseFrame({ ...o, now: 1000 + 359 })).toEqual({ row: 14, col: 5 });
    // up is the second block of six, down the fourth
    expect(fightPoseFrame({ ...o, dir: 'up', now: 1000 })).toEqual({ row: 14, col: 6 });
    expect(fightPoseFrame({ ...o, dir: 'down', now: 1000 })).toEqual({ row: 14, col: 18 });
    expect(fightPoseFrame({ ...o, now: 1000 + 361 })).toBeNull();
  });

  it('holds the arms-up frame of the lift row in every direction while a guard is up', () => {
    const o = { item: 'bat', moving: false, heldAt: 0, guard: true, now: 5000 } as const;
    // 14 frames a direction: right, up, left, down
    expect(fightPoseFrame({ ...o, dir: 'right' })).toEqual({ row: 11, col: 7 });
    expect(fightPoseFrame({ ...o, dir: 'up' })).toEqual({ row: 11, col: 21 });
    expect(fightPoseFrame({ ...o, dir: 'left' })).toEqual({ row: 11, col: 35 });
    expect(fightPoseFrame({ ...o, dir: 'down' })).toEqual({ row: 11, col: 49 });
    // walking under a guard keeps it, and it beats a swing that is still playing
    expect(fightPoseFrame({ ...o, dir: 'down', moving: true, swing: { at: 4900, item: 'bat' } })?.row).toBe(11);
  });

  it('a stab keeps its knife on the cells 24 columns on', () => {
    const f = fightPoseFrame({
      item: 'knife',
      dir: 'left',
      moving: false,
      now: 1000,
      heldAt: 0,
      swing: { at: 1000, item: 'knife' },
    });
    expect(f).toEqual({ row: 15, col: 12, eff: 36 });
  });

  it('holds a gun: grabs it, then idles; walking shows the ordinary picture', () => {
    const o = { item: 'gun', dir: 'down', moving: false, heldAt: 5000 } as const;
    expect(fightPoseFrame({ ...o, now: 5000 })).toEqual({ row: 16, col: 12 });
    expect(fightPoseFrame({ ...o, now: 5400 })?.row).toBe(17);
    expect(fightPoseFrame({ ...o, now: 5400, moving: true })).toBeNull();
    expect(fightPoseFrame({ ...o, item: 'pillow', now: 5400 })).toBeNull();
  });

  it('plays every frame of a move, in order', () => {
    const o = { dir: 'right', moving: false, heldAt: 0 } as const;
    for (const [item, row, per] of [
      ['hand', 14, 6],
      ['pillow', 13, 6],
      ['knife', 15, 6],
      ['balloon', 12, 14],
      ['wgun', 18, 3],
      ['potion', 6, 12],
      ['speed', 9, 12],
    ] as const) {
      const ms = swingMove(item)!.ms;
      const cols = new Set<number>();
      for (let t = 0; t < ms; t += 5) {
        const f = fightPoseFrame({ ...o, item, now: 1000 + t, swing: { at: 1000, item } });
        expect(f?.row).toBe(row);
        cols.add(f!.col);
      }
      expect([...cols].sort((a, b) => a - b)).toEqual(Array.from({ length: per }, (_, i) => i));
    }
  });

  it('picks a thing up from the stall table, all twelve frames, only standing still', () => {
    const o = { item: 'hand', dir: 'down', moving: false, now: 0, heldAt: 0, pickAt: 5000 } as const;
    expect(fightPoseFrame({ ...o, now: 5000 })).toEqual({ row: 9, col: 36 });
    expect(fightPoseFrame({ ...o, now: 5000 + 719 })).toEqual({ row: 9, col: 47 });
    expect(fightPoseFrame({ ...o, now: 5000 + 721 })).toBeNull();
    expect(fightPoseFrame({ ...o, now: 5100, moving: true })).toBeNull();
  });

  it('hurt frames stay inside the block of the direction', () => {
    expect(hurtFrame('right', 0, 300)).toEqual({ row: 19, col: 0 });
    expect(hurtFrame('left', 299, 300)).toEqual({ row: 19, col: 8 });
    expect(hurtFrame('down', 900, 300)).toEqual({ row: 19, col: 11 });
  });
});
