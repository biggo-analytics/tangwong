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
    expect(swingMove('potion')).toBeNull();
    expect(isGunItem('popper')).toBe(true);
  });

  it('walks through the frames of a swing in the facing direction, then stops', () => {
    const o = { item: 'hand', dir: 'right', moving: false, heldAt: 0, swing: { at: 1000, item: 'hand' } } as const;
    expect(fightPoseFrame({ ...o, now: 1000 })).toEqual({ row: 14, col: 0 });
    expect(fightPoseFrame({ ...o, now: 1000 + 329 })).toEqual({ row: 14, col: 5 });
    // up is the second block of six, down the fourth
    expect(fightPoseFrame({ ...o, dir: 'up', now: 1000 })).toEqual({ row: 14, col: 6 });
    expect(fightPoseFrame({ ...o, dir: 'down', now: 1000 })).toEqual({ row: 14, col: 18 });
    expect(fightPoseFrame({ ...o, now: 1000 + 331 })).toBeNull();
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

  it('hurt frames stay inside the block of the direction', () => {
    expect(hurtFrame('right', 0, 300)).toEqual({ row: 19, col: 0 });
    expect(hurtFrame('left', 299, 300)).toEqual({ row: 19, col: 8 });
    expect(hurtFrame('down', 900, 300)).toEqual({ row: 19, col: 11 });
  });
});
