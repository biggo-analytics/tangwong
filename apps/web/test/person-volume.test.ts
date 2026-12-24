import { signal } from '@preact/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HouseSession } from '../src/lib/house';
import type { LocalMedia } from '../src/lib/media';
import { gainToPercent, percentToGain } from '../src/lib/mixer';
import { clearPersonVolumes, personGain, personPercent, personRev, setPersonPercent } from '../src/lib/person-volume';
import { Mesh } from '../src/lib/rtc';

beforeEach(() => {
  localStorage.clear();
  clearPersonVolumes();
});
afterEach(() => {
  localStorage.clear();
  clearPersonVolumes();
  vi.unstubAllGlobals();
});

describe('a person level', () => {
  it('maps 50% to how it always was, 100% to twice as loud and 0% to silence', () => {
    expect(percentToGain(50)).toBe(1);
    expect(percentToGain(100)).toBe(2);
    expect(percentToGain(0)).toBe(0);
    expect(gainToPercent(1)).toBe(50);
    setPersonPercent('amy', 100);
    expect(personGain('amy')).toBe(2);
    setPersonPercent('amy', 0);
    expect(personGain('amy')).toBe(0);
    expect(personPercent('nobody')).toBe(50);
  });

  it('is kept in this browser per person, and nothing is kept at 50%', () => {
    setPersonPercent('amy', 80);
    expect(localStorage.getItem('tw-pvol-amy')).toBe('1.6');
    expect(localStorage.getItem('tw-pvol-bob')).toBeNull();
    // read again from storage by a fresh page
    clearPersonVolumesCacheOnly();
    expect(personPercent('amy')).toBe(80);
    setPersonPercent('amy', 50);
    expect(localStorage.getItem('tw-pvol-amy')).toBeNull();
  });

  it('ignores a damaged saved value and removes only its own keys when cleared', () => {
    localStorage.setItem('tw-pvol-bad', '"loud"');
    localStorage.setItem('tw-pvol-big', '9');
    localStorage.setItem('tw-vol-friends', '1.5');
    expect(personGain('bad')).toBe(1);
    expect(personGain('big')).toBe(2);
    clearPersonVolumes();
    expect(localStorage.getItem('tw-pvol-big')).toBeNull();
    expect(localStorage.getItem('tw-vol-friends')).toBe('1.5');
  });

  it('tells followers when it changes', () => {
    const before = personRev.value;
    setPersonPercent('amy', 70);
    expect(personRev.value).toBe(before + 1);
  });
});

/** Drop the in-memory copy without touching storage, like a page reload. */
function clearPersonVolumesCacheOnly() {
  const keep = Object.entries(localStorage);
  clearPersonVolumes();
  for (const [k, v] of keep) localStorage.setItem(k, v);
}

describe('Mesh with a person level', () => {
  class FakePC {
    connectionState = 'new';
    signalingState = 'stable';
    localDescription = null;
    remoteDescription = null;
    onicecandidate = null;
    ontrack = null;
    onconnectionstatechange = null;
    onnegotiationneeded = null;
    addTransceiver() {
      return { direction: 'sendrecv', sender: { track: null, replaceTrack: async () => undefined }, receiver: {} };
    }
    getTransceivers() {
      return [];
    }
    createOffer = async () => ({ type: 'offer', sdp: '' });
    setLocalDescription = async () => undefined;
    getStats = async () => new Map();
    close() {}
  }
  const audios = (mesh: Mesh) =>
    [...(mesh as unknown as { allLinks(): Iterable<{ audio: HTMLAudioElement }> }).allLinks()].map((l) => l.audio);

  it('multiplies nearness, the friends master and the person level, and follows the slider at once', async () => {
    vi.stubGlobal('RTCPeerConnection', FakePC);
    const { friendsVolume } = await import('../src/lib/mixer');
    const house = {
      net: false,
      quality: false,
      sid: signal(1),
      peer: (sid: number) => (sid === 2 ? { uid: 'amy' } : undefined),
      send: () => {},
    };
    const media = { micTrack: null, camTrack: null, screenTrack: null };
    const mesh = new Mesh(house as unknown as HouseSession, media as unknown as LocalMedia);
    try {
      mesh.update(new Set([2, 3]), new Set([2, 3]));
      mesh.setVolume(2, 0.8);
      mesh.setVolume(3, 0.8);
      const [amy, other] = audios(mesh);
      // the default level (50%) changes nothing
      expect([amy!.volume, other!.volume]).toEqual([0.8, 0.8]);
      // 25% = gain 0.5, and the world setting the nearness again keeps it
      setPersonPercent('amy', 25);
      expect([amy!.volume, other!.volume]).toEqual([0.4, 0.8]);
      mesh.setVolume(2, 1);
      expect(amy!.volume).toBe(0.5);
      friendsVolume.value = 0.5;
      expect(amy!.volume).toBe(0.25);
      setPersonPercent('amy', 0);
      expect(amy!.volume).toBe(0);
      setPersonPercent('amy', 50);
      expect(amy!.volume).toBe(0.5);
    } finally {
      mesh.closeAll();
      friendsVolume.value = 1;
    }
  });
});
