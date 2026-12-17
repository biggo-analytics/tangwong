import { expect, it } from 'vitest';
import { CHAT_POP_GAP_MS, chatSound } from '../src/lib/chat-sound';

const at = (now: number, lastPop = -1e9, focus = false) => ({ focus, now, lastPop });

it('pops for the house chat and rooms, at most once per gap for the whole house', () => {
  const first = chatSound('room', at(1000));
  expect(first).toEqual({ play: 'pop', lastPop: 1000 });
  expect(chatSound('room', at(1000 + CHAT_POP_GAP_MS - 1, first.lastPop))).toEqual({ play: null, lastPop: 1000 });
  expect(chatSound('room', at(1000 + CHAT_POP_GAP_MS, first.lastPop))).toEqual({
    play: 'pop',
    lastPop: 1000 + CHAT_POP_GAP_MS,
  });
});

it('chimes for a private message or an @mention, and a chime is never held back or holds back a pop', () => {
  expect(chatSound('dm', at(1000, 999)).play).toBe('chime');
  expect(chatSound('mention', at(1000, 999)).play).toBe('chime');
  expect(chatSound('mention', at(1000, 999)).lastPop).toBe(999);
  expect(chatSound('room', at(1000, 999)).play).toBeNull();
});

it('stays silent in focus mode, whatever the message', () => {
  for (const kind of ['room', 'mention', 'dm'] as const) expect(chatSound(kind, at(1e6, 0, true)).play).toBeNull();
});
