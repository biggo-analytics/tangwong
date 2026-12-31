import { CLOSE_DISPLACED, CLOSE_SIGNED_OUT, type TableChat } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameConnection } from '../src/lib/table';
import { FakeWebSocket } from './fake-ws';

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const line = (id: number, text: string): TableChat => ({ id, uid: 'u1', name: 'ต้น', text, at: id });

function open() {
  const t = new GameConnection<{ round: number }, { t: string }>('abcdefghij', 'pok-1');
  t.connect();
  const ws = FakeWebSocket.instances.at(-1)!;
  ws.open();
  ws.receive({ v: 1, t: 'welcome', you: 'u1' });
  return { t, ws };
}

describe('GameConnection', () => {
  it('opens the table socket of its house and table', () => {
    const { t, ws } = open();
    expect(ws.url).toBe(`ws://${location.host}/api/houses/abcdefghij/tables/pok-1/ws?bin=1`);
    expect(t.online.value).toBe(true);
  });

  it('mirrors the view and passes table talk, throws and unknown errors on', () => {
    const { t, ws } = open();
    const said: [number, string][] = [];
    const thrown: unknown[] = [];
    const errors: string[] = [];
    t.onSay = (seat, text) => said.push([seat, text]);
    t.onThrow = (from, seat, item) => thrown.push([from, seat, item]);
    t.onError = (e) => errors.push(e);
    ws.receive({ v: 1, t: 'state', view: { round: 3 } });
    expect(t.view.value).toEqual({ round: 3 });
    ws.receive({ v: 1, t: 'say', seat: 2, text: 'ป๊อก!' });
    ws.receive({ v: 1, t: 'throw', from: 4, seat: 1, item: 'flower' });
    ws.receive({ v: 1, t: 'error', code: 'something_new', message: 'ข้อความจากโต๊ะ' });
    ws.receive({ v: 1, t: 'error', code: 'bots_off', message: 'x' });
    expect(said).toEqual([[2, 'ป๊อก!']]);
    expect(thrown).toEqual([[4, 1, 'flower']]);
    expect(errors).toEqual(['ข้อความจากโต๊ะ', 'วงนี้ให้คนเล่นเท่านั้น เพิ่มบอทไม่ได้']);
  });

  it('keeps the table chat: the history on connect, then each new line once, the last hundred', () => {
    const { t, ws } = open();
    ws.receive({ v: 1, t: 'chats', msgs: [line(1, 'a'), line(2, 'b')] });
    ws.receive({ v: 1, t: 'chat', msg: line(3, 'c') });
    ws.receive({ v: 1, t: 'chat', msg: line(3, 'c') });
    expect(t.chat.value.map((c) => c.id)).toEqual([1, 2, 3]);
    for (let i = 4; i <= 110; i++) ws.receive({ v: 1, t: 'chat', msg: line(i, `m${i}`) });
    expect(t.chat.value).toHaveLength(100);
    expect(t.chat.value[0]!.id).toBe(11);
    expect(t.chat.value.at(-1)!.id).toBe(110);
  });

  it('reconnects with a growing wait after the socket drops', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { t } = open();
    FakeWebSocket.instances[0]!.close(1006);
    expect(t.online.value).toBe(false);
    vi.advanceTimersByTime(599);
    expect(FakeWebSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances).toHaveLength(2);
    // not opened: the next wait doubles
    FakeWebSocket.instances[1]!.close(1006);
    vi.advanceTimersByTime(1199);
    expect(FakeWebSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances).toHaveLength(3);
    // once a welcome arrives the wait starts over
    FakeWebSocket.instances[2]!.open();
    FakeWebSocket.instances[2]!.receive({ v: 1, t: 'welcome', you: 'u1' });
    FakeWebSocket.instances[2]!.close(1006);
    vi.advanceTimersByTime(600);
    expect(FakeWebSocket.instances).toHaveLength(4);
    t.close();
  });

  it('never waits more than ten seconds between tries', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { t } = open();
    for (let i = 0; i < 8; i++) {
      FakeWebSocket.instances.at(-1)!.close(1006);
      vi.advanceTimersByTime(10_000);
    }
    expect(FakeWebSocket.instances).toHaveLength(9);
    t.close();
  });

  it('stops for good when the house closes or deletes the table, and says so once', () => {
    for (const t0 of ['closed', 'deleted'] as const) {
      FakeWebSocket.instances = [];
      const { t, ws } = open();
      const closed = vi.fn();
      t.onClosed = closed;
      ws.receive({ v: 1, t: t0 });
      ws.receive({ v: 1, t: t0 });
      expect(closed).toHaveBeenCalledOnce();
      expect(ws.readyState).toBe(FakeWebSocket.CLOSED);
      expect(t.online.value).toBe(false);
      vi.advanceTimersByTime(60_000);
      expect(FakeWebSocket.instances).toHaveLength(1);
    }
  });

  it('does not knock again once removed from the house or signed out, but does when only its place was needed', () => {
    for (const [code, sockets] of [
      [4003, 1],
      [CLOSE_SIGNED_OUT, 1],
      [CLOSE_DISPLACED, 2],
    ] as const) {
      FakeWebSocket.instances = [];
      const { t, ws } = open();
      ws.close(code);
      expect(t.online.value).toBe(false);
      vi.advanceTimersByTime(20_000);
      expect(FakeWebSocket.instances, `after ${code}`).toHaveLength(sockets);
      t.close();
    }
  });

  it('ignores the close of a socket it already replaced', () => {
    const { t, ws } = open();
    t.connect();
    const fresh = FakeWebSocket.instances[1]!;
    fresh.open();
    ws.close(1006);
    expect(t.online.value).toBe(true);
    vi.advanceTimersByTime(20_000);
    expect(FakeWebSocket.instances).toHaveLength(2);
  });
});
