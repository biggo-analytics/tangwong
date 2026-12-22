import { beforeEach, describe, expect, it, vi } from 'vitest';

async function fresh() {
  vi.resetModules();
  return import('../src/lib/mixer');
}

describe('volume mixer', () => {
  beforeEach(() => localStorage.clear());

  it('starts at full volume and keeps each level in this browser', async () => {
    let m = await fresh();
    expect([m.friendsVolume.value, m.effectsVolume.value, m.alertsVolume.value]).toEqual([1, 1, 1]);
    m.setFriendsVolume(0.4);
    m.setEffectsVolume(0.25);
    m.setAlertsVolume(0);
    m = await fresh();
    expect([m.friendsVolume.value, m.effectsVolume.value, m.alertsVolume.value]).toEqual([0.4, 0.25, 0]);
  });

  it('keeps a level within 0 to 1 and ignores a damaged saved value', async () => {
    localStorage.setItem('tw-vol-friends', '"loud"');
    localStorage.setItem('tw-vol-fx', '9');
    const m = await fresh();
    expect(m.friendsVolume.value).toBe(1);
    expect(m.effectsVolume.value).toBe(1);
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
    m.resetMixer();
    expect([m.friendsVolume.value, m.effectsVolume.value, m.alertsVolume.value]).toEqual([1, 1, 1]);
  });

  it('pushes the effect and alert levels into the sound effects and follows changes', async () => {
    const m = await fresh();
    const sfx = { volume: 1, alertVolume: 1 };
    m.setEffectsVolume(0.3);
    const stop = m.bindSfx(sfx);
    expect(sfx).toEqual({ volume: 0.3, alertVolume: 1 });
    m.setAlertsVolume(0.6);
    expect(sfx).toEqual({ volume: 0.3, alertVolume: 0.6 });
    stop();
    m.setAlertsVolume(0.1);
    expect(sfx.alertVolume).toBe(0.6);
  });
});
