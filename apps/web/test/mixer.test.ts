import { beforeEach, describe, expect, it, vi } from 'vitest';

async function fresh() {
  vi.resetModules();
  return import('../src/lib/mixer');
}

describe('volume mixer', () => {
  beforeEach(() => localStorage.clear());

  it('starts at full volume and keeps each level in this browser', async () => {
    let m = await fresh();
    expect([m.friendsVolume.value, m.effectsVolume.value, m.alertsVolume.value, m.ringVolume.value]).toEqual([
      1, 1, 1, 1,
    ]);
    m.setFriendsVolume(0.4);
    m.setEffectsVolume(1.5);
    m.setAlertsVolume(0);
    m.setRingVolume(2);
    m = await fresh();
    expect([m.friendsVolume.value, m.effectsVolume.value, m.alertsVolume.value, m.ringVolume.value]).toEqual([
      0.4, 1.5, 0, 2,
    ]);
  });

  it('keeps a gain within 0 to 2 and ignores a damaged saved value', async () => {
    localStorage.setItem('tw-vol-friends', '"loud"');
    localStorage.setItem('tw-vol-fx', '9');
    const m = await fresh();
    expect(m.friendsVolume.value).toBe(1);
    expect(m.effectsVolume.value).toBe(2);
    m.setAlertsVolume(-3);
    expect(m.alertsVolume.value).toBe(0);
    m.setAlertsVolume(Number.NaN);
    expect(m.alertsVolume.value).toBe(1);
  });

  it('resets every level it owns', async () => {
    const m = await fresh();
    m.setFriendsVolume(0.1);
    m.setEffectsVolume(0.1);
    m.setAlertsVolume(0.1);
    m.setRingVolume(1.9);
    m.resetMixer();
    expect([m.friendsVolume.value, m.effectsVolume.value, m.alertsVolume.value, m.ringVolume.value]).toEqual([
      1, 1, 1, 1,
    ]);
  });

  it('shows gain 1 (how loud it always was) as 50% and 2 as 100%', async () => {
    const m = await fresh();
    expect([0, 0.5, 1, 1.5, 2].map(m.gainToPercent)).toEqual([0, 25, 50, 75, 100]);
    expect([0, 25, 50, 100].map(m.percentToGain)).toEqual([0, 0.5, 1, 2]);
    expect(m.percentToGain(500)).toBe(2);
  });

  it('carries the old alerts level over to the ring once, then keeps them apart', async () => {
    localStorage.setItem('tw-vol-alert', '0.3');
    let m = await fresh();
    expect([m.alertsVolume.value, m.ringVolume.value]).toEqual([0.3, 0.3]);
    m.setAlertsVolume(1.2);
    m = await fresh();
    expect([m.alertsVolume.value, m.ringVolume.value]).toEqual([1.2, 0.3]);
  });

  it('pushes the effect and alert levels into the sound effects and follows changes', async () => {
    const m = await fresh();
    const sfx = { volume: 1, alertVolume: 1, ringVolume: 1 };
    m.setEffectsVolume(0.3);
    const stop = m.bindSfx(sfx);
    expect(sfx).toEqual({ volume: 0.3, alertVolume: 1, ringVolume: 1 });
    m.setAlertsVolume(0.6);
    m.setRingVolume(1.8);
    expect(sfx).toEqual({ volume: 0.3, alertVolume: 0.6, ringVolume: 1.8 });
    stop();
    m.setAlertsVolume(0.1);
    expect(sfx.alertVolume).toBe(0.6);
  });
});
