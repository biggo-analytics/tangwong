import { encodeRelay, type PeerInfo, type SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { TableConnection } from '../src/lib/table';
import { FakeWebSocket } from './fake-ws';

const peer = (sid: number, name: string): PeerInfo => ({
  sid,
  uid: `u${String(sid).padStart(20, '0')}`,
  name,
  look: { skin: 0, hair: 0, style: 'short', shirt: 0, pattern: 'none' },
  role: 'member',
  x: 100,
  y: 100,
  dir: 'down',
  zone: 'yard',
  status: 'free',
  mic: false,
  cam: false,
  share: false,
  sit: false,
  lock: false,
  call: false,
});

const welcome: SpaceServerMsg = {
  v: 1,
  t: 'welcome',
  sid: 1,
  house: { id: 'abcdefghij', name: 'บ้านทดสอบ', owner: 'u1', created: 0 },
  role: 'owner',
  peers: [peer(2, 'แพรว')],
  chat: [],
  notes: [],
  events: [],
  strokes: [],
  tables: [],
};

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('HouseSession', () => {
  it('builds state from the welcome and keeps it current', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    expect(ws.url).toMatch(/\/api\/houses\/abcdefghij\/ws$/);
    ws.open();
    ws.receive(welcome);
    expect(h.status.value).toBe('open');
    expect(h.role.value).toBe('owner');
    expect(h.roster.value.map((p) => p.name)).toEqual(['แพรว']);

    ws.receive({ v: 1, t: 'join', peer: peer(3, 'บอย') });
    expect(h.roster.value).toHaveLength(2);
    expect(h.notices.value[0]?.text).toContain('บอย');

    // binary movement updates the target position only (rendering glides there)
    const frame = encodeRelay(2, { x: 300, y: 250, dir: 'left' });
    ws.receive(frame.buffer.slice(frame.byteOffset, frame.byteOffset + frame.byteLength));
    expect(h.ents.get(2)).toMatchObject({ tx: 300, ty: 250, dir: 'left', x: 100 });

    ws.receive({
      v: 1,
      t: 'chat',
      msg: { id: 1, uid: peer(2, '').uid, name: 'แพรว', text: 'สวัสดี', scope: 'all', at: 1 },
    });
    expect(h.unread.value).toBe(1);
    expect(h.ents.get(2)?.say?.text).toBe('สวัสดี');

    ws.receive({ v: 1, t: 'note', note: { id: 9, uid: 'x', name: 'x', text: 'โน้ต', color: 0, at: 1 } });
    ws.receive({ v: 1, t: 'note.del', id: 9 });
    expect(h.notes.value).toEqual([]);

    ws.receive({ v: 1, t: 'leave', sid: 3 });
    expect(h.roster.value.map((p) => p.sid)).toEqual([2]);

    h.send({ t: 'say', text: 'เด้ง' });
    expect(JSON.parse(String(ws.sent.at(-1)))).toEqual({ v: 1, t: 'say', text: 'เด้ง' });
  });

  it('reconnects with backoff, but not after being kicked', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    FakeWebSocket.instances[0]!.open();
    FakeWebSocket.instances[0]!.close(1006);
    expect(h.status.value).toBe('retrying');
    vi.advanceTimersByTime(2000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    FakeWebSocket.instances[1]!.open();
    FakeWebSocket.instances[1]!.receive({ v: 1, t: 'kicked' });
    FakeWebSocket.instances[1]!.close(4003);
    vi.advanceTimersByTime(30_000);
    expect(h.status.value).toBe('kicked');
    expect(FakeWebSocket.instances).toHaveLength(2);
  });
});

describe('TableConnection', () => {
  it('mirrors the view and reports errors in Thai', () => {
    const t = new TableConnection('abcdefghij', 'pok-1');
    const errors: string[] = [];
    t.onError = (e) => errors.push(e);
    t.connect();
    const ws = FakeWebSocket.instances[0]!;
    t.send({ t: 'start' });
    expect(errors[0]).toContain('ต่อโต๊ะ');
    ws.open();
    ws.receive({ v: 1, t: 'welcome', you: 'u1' });
    ws.receive({ v: 1, t: 'error', code: 'not_your_turn', message: 'x' });
    expect(t.you.value).toBe('u1');
    expect(errors[1]).toBe('ยังไม่ถึงตาคุณ');
    t.send({ t: 'cut', at: 3 });
    expect(JSON.parse(String(ws.sent[0]))).toEqual({ v: 1, t: 'cut', at: 3 });
    t.close();
    vi.advanceTimersByTime(20_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});
