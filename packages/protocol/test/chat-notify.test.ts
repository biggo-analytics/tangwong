import * as v from 'valibot';
import { expect, it } from 'vitest';
import { NOTIFY_MAX_MS, notifyNow, roomHears, SpaceClientSchema } from '../src';

it('a setting that has ended is the same as none', () => {
  expect(notifyNow(undefined, 5)).toBeUndefined();
  expect(notifyNow({ mode: 'mute' }, 5)).toBe('mute');
  expect(notifyNow({ mode: 'mute', until: 10 }, 5)).toBe('mute');
  expect(notifyNow({ mode: 'mute', until: 10 }, 10)).toBeUndefined();
});

it('what each setting lets through', () => {
  for (const kind of ['plain', 'tag'] as const) {
    expect(roomHears(undefined, kind)).toBe(true);
    expect(roomHears('all', kind)).toBe(true);
    expect(roomHears('mute', kind)).toBe(false);
  }
  expect(roomHears('mentions', 'plain')).toBe(false);
  expect(roomHears('mentions', 'tag')).toBe(true);
  expect(NOTIFY_MAX_MS).toBe(36 * 3600_000);
});

it('chat.notify is a new message with checked fields', () => {
  const ok = (m: object) => v.safeParse(SpaceClientSchema, { v: 1, t: 'chat.notify', ...m }).success;
  expect(ok({ ch: 0, mode: 'all' })).toBe(true);
  expect(ok({ ch: 3, mode: 'mute', until: 1_800_000_000_000 })).toBe(true);
  expect(ok({ ch: 3, mode: 'default' })).toBe(true);
  expect(ok({ ch: -1, mode: 'all' })).toBe(false);
  expect(ok({ ch: 3, mode: 'loud' })).toBe(false);
  expect(ok({ ch: 3, mode: 'mute', until: 0 })).toBe(false);
});

it('chat.notify for a private chat names the other person instead of a room', () => {
  const ok = (m: object) => v.safeParse(SpaceClientSchema, { v: 1, t: 'chat.notify', ...m }).success;
  expect(ok({ dm: 'u_friend', mode: 'mute', until: 1_800_000_000_000 })).toBe(true);
  expect(ok({ dm: 'u_friend', mode: 'default' })).toBe(true);
  expect(ok({ dm: '', mode: 'mute' })).toBe(false);
  expect(ok({ mode: 'mute' })).toBe(true); // the server answers bad_request: one of ch and dm is required
});
