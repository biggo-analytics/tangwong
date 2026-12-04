import { describe, expect, it } from 'vitest';
import { hearsByPlace } from '../src/world/hearing';

const rule = (myZone: string, theirZone: string, inCircle: boolean, nearRoom: boolean) =>
  hearsByPlace({ myZone, theirZone, inCircle, nearRoom });

describe('who hears whom by place', () => {
  it('a whole-room room: everyone inside hears each other at any distance, nobody outside', () => {
    expect(rule('rm1', 'rm1', true, false)).toBe(true);
    expect(rule('rm1', 'rm1', false, false)).toBe(true);
    expect(rule('rm1', 'yard', true, false)).toBe(false);
    expect(rule('yard', 'rm1', true, false)).toBe(false);
    expect(rule('rm1', 'rm2', true, false)).toBe(false);
  });
  it('a "near" room: same room and inside the circle hears; same room outside the circle does not; outside the room does not', () => {
    expect(rule('rm1', 'rm1', true, true)).toBe(true);
    expect(rule('rm1', 'rm1', false, true)).toBe(false);
    expect(rule('rm1', 'yard', true, true)).toBe(false);
    expect(rule('yard', 'rm1', true, true)).toBe(false);
  });
  it('the open house and the whisper and meeting rooms are as before', () => {
    expect(rule('yard', 'yard', true, false)).toBe(true);
    expect(rule('yard', 'yard', false, false)).toBe(false);
    expect(rule('whisper', 'whisper', false, false)).toBe(true);
    expect(rule('meet', 'meet', false, false)).toBe(true);
    expect(rule('meet', 'yard', true, false)).toBe(false);
  });
});
