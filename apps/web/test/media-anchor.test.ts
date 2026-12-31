import { afterEach, describe, expect, it, vi } from 'vitest';
import { MediaAnchor, monoWav, silentWav } from '../src/lib/media-anchor';

describe('silentWav', () => {
  it('is a 10 second 8 kHz mono WAV of pure silence', async () => {
    const blob = silentWav();
    expect(blob.type).toBe('audio/wav');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes.length).toBe(44 + 80_000);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('WAVE');
    const v = new DataView(bytes.buffer);
    expect(v.getUint32(24, true)).toBe(8000);
    expect(v.getUint32(40, true)).toBe(80_000);
    expect(bytes.slice(44).every((b) => b === 128)).toBe(true);
  });
});

describe('MediaAnchor', () => {
  afterEach(() => vi.restoreAllMocks());

  it('plays a looped clip and lets go of it on stop', () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const a = new MediaAnchor();
    a.start();
    a.start();
    expect(play).toHaveBeenCalledTimes(2);
    a.stop();
    expect(revoke).toHaveBeenCalledTimes(1);
    a.stop();
    expect(revoke).toHaveBeenCalledTimes(1);
  });
});

it('preserves mono 16-bit clip samples and duration in the WAV header', async () => {
  const blob = monoWav([new Uint8Array([1, 2]).buffer, new Uint8Array([3, 4]).buffer], 4, 16000, 2);
  const wave = new DataView(await blob.arrayBuffer());
  expect(wave.getUint32(24, true)).toBe(16000);
  expect(wave.getUint32(28, true)).toBe(32000);
  expect(wave.getUint16(32, true)).toBe(2);
  expect(wave.getUint16(34, true)).toBe(16);
  expect(wave.getUint32(40, true)).toBe(4);
  expect([...new Uint8Array(wave.buffer, 44)]).toEqual([1, 2, 3, 4]);
});
