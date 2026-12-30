import { CLOSE_SIGNED_OUT } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { GameConnection } from '../src/lib/table';
import { FakeWebSocket } from './fake-ws';

const table = () => new GameConnection<number, { t: string }>('abcdefghij', 'pok-1');
const house = () => new HouseSession('abcdefghij', 'me');
const latest = () => FakeWebSocket.instances.at(-1)!;

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('house and table socket recovery', () => {
  it('waits offline, wakes once, and never sends a move made during an outage', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const t = table();
    t.connect();
    vi.advanceTimersByTime(120_000);
    expect(FakeWebSocket.instances).toHaveLength(0);
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(1);
    latest().open();

    online.mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(t.online.value).toBe(false);
    expect(latest().readyState).toBe(FakeWebSocket.CLOSED);
    expect(vi.getTimerCount()).toBe(0);
    t.send({ t: 'start' });

    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    latest().open();
    expect(latest().sent).toEqual([]);
    t.close();
    expect(t.online.value).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('avoids a second retry when the house UI wakes on the same online event', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const h = house();
    h.connect();
    expect(h.status.value).toBe('retrying');
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    h.wake(Infinity);
    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(1);
    h.close();
  });

  it('does not revive a closed table, even after going back online', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const t = table();
    t.connect();
    t.close();
    online.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('closes a stalled handshake and retries without waiting for the browser to emit close', () => {
    const h = house();
    h.connect();
    const ws = latest();
    vi.advanceTimersByTime(25_000);
    expect(ws.readyState).toBe(FakeWebSocket.CLOSED);
    expect(h.status.value).toBe('retrying');
    vi.advanceTimersByTime(800);
    expect(FakeWebSocket.instances).toHaveLength(2);
    latest().open();
    // Transport came up, but a house that never sent its welcome cannot be used.
    vi.advanceTimersByTime(25_000);
    expect(latest().readyState).toBe(FakeWebSocket.CLOSED);
    vi.advanceTimersByTime(1600);
    expect(FakeWebSocket.instances).toHaveLength(3);
    h.close();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('replaces a stalled table upgrade until the server sends a welcome', () => {
    const t = table();
    t.connect();
    latest().open();
    vi.advanceTimersByTime(25_000);
    expect(latest().readyState).toBe(FakeWebSocket.CLOSED);
    expect(t.online.value).toBe(false);
    vi.advanceTimersByTime(600);
    latest().open();
    latest().receive({ v: 1, t: 'welcome', you: 'u1' });
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(t.online.value).toBe(true);
    t.close();
  });

  it('ignores invalid JSON and incompatible envelopes without losing the current view', () => {
    const t = table();
    t.connect();
    const ws = latest();
    ws.open();
    ws.receive({ v: 1, t: 'state', view: 3 });
    ws.receive('<html>unavailable</html>');
    ws.receive('null');
    ws.receive({ v: 2, t: 'state', view: 4 });
    expect(t.view.value).toBe(3);
    t.close();
  });

  it('bounds retries including jitter, even after a prolonged outage', () => {
    vi.mocked(Math.random).mockReturnValue(0.999);
    const t = table();
    t.connect();
    for (let i = 0; i < 12; i++) {
      latest().close(1006);
      vi.advanceTimersByTime(10_000);
      expect(FakeWebSocket.instances).toHaveLength(i + 2);
    }
    t.close();
  });

  it('recovers from a synchronous WebSocket creation failure and cancels a pending retry on replacement', () => {
    vi.stubGlobal(
      'WebSocket',
      class {
        constructor() {
          throw new Error('not available');
        }
      },
    );
    const t = table();
    t.connect();
    expect(vi.getTimerCount()).toBe(1);
    vi.stubGlobal('WebSocket', FakeWebSocket);
    vi.advanceTimersByTime(600);
    latest().close(1006);
    t.connect();
    latest().open();
    latest().receive({ v: 1, t: 'welcome', you: 'u1' });
    vi.advanceTimersByTime(30_000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    t.close();
  });

  it('drops queued events from the old table without affecting the live welcome or view', () => {
    const t = table();
    t.onClosed = vi.fn();
    t.connect();
    const old = latest();
    const { onmessage, onopen, onclose } = old;
    t.connect();
    expect(old.readyState).toBe(FakeWebSocket.CLOSED);
    const fresh = latest();
    fresh.open();
    fresh.receive({ v: 1, t: 'welcome', you: 'u2', bin: true });
    fresh.receive({ v: 1, t: 'state', view: 3 });
    onopen?.();
    for (const event of [{ t: 'state', view: 2 }, { t: 'deleted' }])
      onmessage?.({ data: JSON.stringify({ v: 1, ...event }) });
    onclose?.({ code: 1006 });
    expect(t.online.value).toBe(true);
    expect(t.onClosed).not.toHaveBeenCalled();
    expect(t.view.value).toBe(3);
    t.send({ t: 'start' });
    expect(fresh.sent.at(-1)).toBeInstanceOf(Uint8Array);
    t.close();
  });

  it('releases house requests on disconnect and ignores a queued kick from before the reconnect', async () => {
    const h = house();
    h.connect();
    const old = latest();
    const { onmessage } = old;
    old.open();
    const search = h.ask<'search'>({ t: 'search', q: 'ประชุม' });
    const jump = h.loadAround('room:0', 10);
    expect(await h.loadAround('room:0', 12)).toBe(false);
    old.close(1006);
    expect(await search).toBeNull();
    expect(await jump).toBe(false);
    expect(h.histMeta.value['room:0']?.loading).toBe(false);
    expect(await h.loadAround('room:0', 13)).toBe(false);
    h.wake(0);
    latest().open();
    onmessage?.({ data: JSON.stringify({ v: 1, t: 'kicked' }) });
    expect(h.open).toBe(true);
    expect(h.status.value).toBe('connecting');
    h.close();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    [4003, 'kicked'],
    [4004, 'deleted'],
    [CLOSE_SIGNED_OUT, 'signedout'],
  ] as const)('stops for house code %i with no final message', (code, status) => {
    const h = house();
    h.connect();
    latest().close(code);
    h.wake(Infinity);
    expect(h.status.value).toBe(status);
    expect(vi.getTimerCount()).toBe(0);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});
