import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SOUND_IDS } from '../src/art/art.js';

async function fresh() {
  vi.resetModules();
  return import('../src/lib/sounds');
}

describe('sound library', () => {
  beforeEach(() => localStorage.clear());

  it('is one library: every id is a recipe of the sound engine and every name appears once', async () => {
    const s = await fresh();
    expect(s.SOUND_LIB.map((x) => x.id).sort()).toEqual([...SOUND_IDS].sort());
    expect(new Set(s.SOUND_LIB.map((x) => x.th)).size).toBe(s.SOUND_LIB.length);
    expect(s.SOUND_LIB.map((x) => x.th)).toEqual([
      'กริ่งมือถือ (สั่นรัว)',
      'กริ่งโทรศัพท์',
      'กริ่งนุ่ม (เสียงเดิม)',
      'ติ๊ง 3 โน้ต',
      'ติ๊ง 3 โน้ต แหลม',
      'ติ๊ง 3 โน้ต นุ่ม (เสียงเดิม)',
      'ป๊อป',
      'เคาะประตู',
    ]);
    expect(s.soundName('pop')).toBe('ป๊อป');
  });

  it('starts every row with its sound and keeps a choice in this browser only', async () => {
    let s = await fresh();
    expect(Object.fromEntries(Object.entries(s.picks).map(([k, v]) => [k, v.value]))).toEqual({
      alert: 'chime_strong',
      house: 'pop',
      ring: 'ring_trill',
      invite: 'ring_strong',
    });
    s.setPick('house', 'knock');
    s.setPick('invite', 'ring_soft');
    s = await fresh();
    expect([s.picks.house.value, s.picks.invite.value, s.picks.alert.value]).toEqual([
      'knock',
      'ring_soft',
      'chime_strong',
    ]);
  });

  it('ignores a saved choice that is not in the library', async () => {
    localStorage.setItem('tw-snd-pick-ring', '"gone"');
    localStorage.setItem('tw-snd-pick-alert', '7');
    const s = await fresh();
    expect(s.picks.ring.value).toBe('ring_trill');
    expect(s.picks.alert.value).toBe('chime_strong');
    expect(s.isSoundId('knock')).toBe(true);
    expect(s.isSoundId('nope')).toBe(false);
  });
});
