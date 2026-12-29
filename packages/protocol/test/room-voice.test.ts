import { describe, expect, it } from 'vitest';
import { PREFABS, parseMessage, roomVoice, roomVoiceChips, roomVoiceLabel, SpaceClientSchema } from '../src/index';

const parse = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o }), 4000);

describe('room voice', () => {
  it('accepts both modes with the auto-mute flag and refuses anything else', () => {
    expect(parse({ t: 'room.voice', id: 3, voice: 'room', autoMute: false }).ok).toBe(true);
    expect(parse({ t: 'room.voice', id: 3, voice: 'near', autoMute: true }).ok).toBe(true);
    expect(parse({ t: 'room.voice', id: 3, voice: 'loud', autoMute: true }).ok).toBe(false);
    expect(parse({ t: 'room.voice', id: 3, voice: 'near' }).ok).toBe(false);
    expect(parse({ t: 'room.voice', id: 0, voice: 'near', autoMute: true }).ok).toBe(false);
    expect(parse({ t: 'room.voice', id: 3, voice: 'near', autoMute: 'yes' }).ok).toBe(false);
  });
  it('rooms without the fields (older servers) use the whole room', () => {
    expect(roomVoice(undefined)).toBe('room');
    expect(roomVoice({})).toBe('room');
    expect(roomVoice({ voice: 'near' })).toBe('near');
    expect(roomVoiceLabel({})).toBe('ได้ยินทั้งห้อง');
    expect(roomVoiceLabel({ voice: 'near' })).toBe('ได้ยินคนใกล้ ๆ');
  });
  it('only the bathroom prefabs mute on entering', () => {
    expect(PREFABS.filter((p) => p.autoMute && !/-cl?$/.test(p.id)).map((p) => p.id)).toEqual([
      'bath',
      'farm-bath',
      'space-bath',
    ]);
  });

  it('chips name only what differs from the default', () => {
    expect(roomVoiceChips({})).toEqual([]);
    expect(roomVoiceChips(undefined)).toEqual([]);
    expect(roomVoiceChips({ voice: 'room' })).toEqual([]);
    expect(roomVoiceChips({ voice: 'near' })).toEqual(['ได้ยินคนใกล้ ๆ']);
    expect(roomVoiceChips({ autoMute: true })).toEqual(['ปิดไมค์อัตโนมัติ']);
    expect(roomVoiceChips({ voice: 'near', autoMute: true })).toEqual(['ได้ยินคนใกล้ ๆ', 'ปิดไมค์อัตโนมัติ']);
  });
});
