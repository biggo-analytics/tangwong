import { beforeEach, describe, expect, it, vi } from 'vitest';

async function fresh() {
  vi.resetModules();
  return import('../src/lib/mixer');
}
const levels = (m: Awaited<ReturnType<typeof fresh>>) => [
  m.effectsVolume.value,
  m.alertsVolume.value,
  m.houseVolume.value,
  m.ringVolume.value,
  m.inviteVolume.value,
];

describe('volume mixer', () => {
  beforeEach(() => localStorage.clear());

  it('starts the friends at normal and each sound row at 50%, and keeps each level in this browser', async () => {
    let m = await fresh();
    expect(m.friendsVolume.value).toBe(1);
    expect(levels(m)).toEqual([0.5, 0.5, 0.5, 0.5, 0.5]);
    m.setFriendsVolume(0.4);
    m.setEffectsVolume(0.9);
    m.setAlertsVolume(0);
    m.setHouseVolume(0.25);
    m.setRingVolume(1);
    m.setInviteVolume(0.75);
    m = await fresh();
    expect(m.friendsVolume.value).toBe(0.4);
    expect(levels(m)).toEqual([0.9, 0, 0.25, 1, 0.75]);
  });

  it('keeps friends within gain 0 to 2, the sound rows within 0 to 1, and ignores a damaged saved value', async () => {
    localStorage.setItem('tw-vol-friends', '"loud"');
    localStorage.setItem('tw-snd-fx', '9');
    localStorage.setItem('tw-snd-ring', '"x"');
    const m = await fresh();
    expect(m.friendsVolume.value).toBe(1);
    expect(m.effectsVolume.value).toBe(1);
    expect(m.ringVolume.value).toBe(0.5);
    m.setAlertsVolume(-3);
    expect(m.alertsVolume.value).toBe(0);
    m.setAlertsVolume(Number.NaN);
    expect(m.alertsVolume.value).toBe(0.5);
    m.setFriendsVolume(7);
    expect(m.friendsVolume.value).toBe(2);
  });

  it('never carries a level saved on the old scale over: everybody starts at 50% and the old keys go', async () => {
    localStorage.setItem('tw-vol-fx', '2');
    localStorage.setItem('tw-vol-alert', '2');
    localStorage.setItem('tw-vol-ring', '2');
    localStorage.setItem('tw-vol-friends', '1.5');
    const m = await fresh();
    expect(levels(m)).toEqual([0.5, 0.5, 0.5, 0.5, 0.5]);
    for (const k of ['tw-vol-fx', 'tw-vol-alert', 'tw-vol-ring']) expect(localStorage.getItem(k)).toBeNull();
    // the friends' voices keep their scale and their saved level
    expect(m.friendsVolume.value).toBe(1.5);
  });

  it('resets every level and every chosen sound', async () => {
    const m = await fresh();
    const s = await import('../src/lib/sounds');
    m.setFriendsVolume(0.1);
    for (const set of [m.setEffectsVolume, m.setAlertsVolume, m.setHouseVolume, m.setRingVolume, m.setInviteVolume])
      set(0.9);
    s.setPick('ring', 'knock');
    m.resetMixer();
    expect(m.friendsVolume.value).toBe(1);
    expect(levels(m)).toEqual([0.5, 0.5, 0.5, 0.5, 0.5]);
    expect(s.picks.ring.value).toBe('ring_trill');
  });

  it('shows gain 1 (how loud it always was) as 50% and 2 as 100%', async () => {
    const m = await fresh();
    expect([0, 0.5, 1, 1.5, 2].map(m.gainToPercent)).toEqual([0, 25, 50, 75, 100]);
    expect([0, 25, 50, 100].map(m.percentToGain)).toEqual([0, 0.5, 1, 2]);
    expect(m.percentToGain(500)).toBe(2);
  });

  it('pushes the levels and chosen sounds into the sound engine and follows changes', async () => {
    const m = await fresh();
    const s = await import('../src/lib/sounds');
    const picked: Record<string, string> = {};
    const sfx = {
      volume: 0,
      alertVolume: 0,
      houseVolume: 0,
      ringVolume: 0,
      inviteVolume: 0,
      setPick: (bus: string, id: string) => {
        picked[bus] = id;
      },
    };
    m.setEffectsVolume(0.3);
    const stop = m.bindSfx(sfx);
    expect(sfx).toMatchObject({ volume: 0.3, alertVolume: 0.5, houseVolume: 0.5, ringVolume: 0.5, inviteVolume: 0.5 });
    expect(picked).toEqual({ alert: 'chime_strong', house: 'pop', ring: 'ring_trill', invite: 'ring_strong' });
    m.setHouseVolume(0.6);
    m.setInviteVolume(1);
    s.setPick('invite', 'knock');
    expect(sfx).toMatchObject({ houseVolume: 0.6, inviteVolume: 1 });
    expect(picked.invite).toBe('knock');
    stop();
    m.setAlertsVolume(0.1);
    expect(sfx.alertVolume).toBe(0.5);
  });
});
