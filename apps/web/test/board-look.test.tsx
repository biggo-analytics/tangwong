import { meetInitial, meetView } from '@tangwong/meeting';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { h, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { me } from '../src/lib/store';
import { BoardModal } from '../src/ui/Board';
import { FakeWebSocket } from './fake-ws';

/* Draw & guess on the board: the tab tells the house it is open, and the faces of the others who watch show in it. */

let root: HTMLElement;
beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  root = document.createElement('div');
  document.body.append(root);
  me.value = { uid: 'me', name: 'ฉัน' } as never;
});
afterEach(async () => {
  await act(() => render(null, root));
  root.remove();
  me.value = undefined;
  vi.unstubAllGlobals();
});

const welcome: SpaceServerMsg = {
  v: 1,
  t: 'welcome',
  sid: 1,
  house: { id: 'abcdefghij', name: 'บ้านทดสอบ', owner: 'me', created: 0 },
  role: 'member',
  peers: [],
  chat: [],
  notes: [],
  events: [],
  strokes: [],
  tables: [],
  dg: {
    phase: 'idle',
    round: 0,
    rounds: 0,
    host: null,
    drawer: null,
    len: 0,
    hint: '',
    endsAt: 0,
    word: null,
    players: [],
    last: null,
  },
  dgStrokes: [],
  meet: meetView(meetInitial(), 0),
} as never;

async function board() {
  const house = new HouseSession('abcdefghij', 'me');
  house.connect();
  const ws = FakeWebSocket.instances.at(-1)!;
  ws.open();
  ws.receive(welcome);
  await act(() => {});
  ws.sent.length = 0;
  const sent = () => ws.sent.filter((s) => s !== 'ping').map((s) => JSON.parse(String(s)));
  await act(() => render(h(BoardModal, { open: true, house, onClose() {}, initial: 'dg' }), root));
  return { house, ws, sent };
}

it('says the board is open while draw & guess shows, and closed when it goes', async () => {
  const { sent } = await board();
  expect(sent()).toContainEqual({ v: 1, t: 'dg.look', on: true });
  await act(() => render(null, root));
  expect(sent()).toContainEqual({ v: 1, t: 'dg.look', on: false });
});

it('shows up to three faces of the others watching, and +N, but never me', async () => {
  const { ws } = await board();
  expect(root.querySelector('.t-watch')).toBeNull();
  const w = (n: number) => ({ uid: `u${n}`, name: `เพื่อน${n}` });
  await act(() => ws.receive({ v: 1, t: 'dg.watch', watchers: [{ uid: 'me', name: 'ฉัน' }, w(1), w(2), w(3), w(4)] }));
  expect(root.querySelectorAll('.t-w')).toHaveLength(3);
  expect(root.querySelector('.t-more')?.textContent).toBe('+1');
  await act(() => ws.receive({ v: 1, t: 'dg.watch', watchers: [{ uid: 'me', name: 'ฉัน' }] }));
  expect(root.querySelector('.t-watch')).toBeNull();
});
