import { meetApply, meetInitial, meetView } from '@tangwong/meeting';
import { encodeRelay, type PeerInfo, type SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { GameConnection } from '../src/lib/table';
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
  it('keeps the meeting room, its whiteboard and announces a standup someone else starts', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    expect(h.meet.value?.standup).toBeNull();
    const ctx = { now: 1000, rng: { int: () => 0 }, inRoom: true, staff: false };
    const r = meetApply(
      meetInitial(),
      { t: 'start', by: { uid: 'ux', name: 'แพรว' }, present: [], shuffle: false, secs: 90 },
      ctx,
    );
    if (!r.ok) throw new Error(r.code);
    ws.receive({ v: 1, t: 'mt', meet: meetView(r.state, 1000) });
    expect(h.meet.value?.standup?.order).toHaveLength(1);
    expect(h.notices.value[0]?.text).toBe('แพรว เริ่ม Daily standup ในห้องประชุม');

    const seen: unknown[] = [];
    h.onMeetStroke = (s) => seen.push(s);
    const st = { c: 0, w: 2, e: false, p: [1, 2, 3, 4] };
    ws.receive({ v: 1, t: 'mt.strokes', strokes: [st] });
    ws.receive({ v: 1, t: 'mt.stroke', stroke: st });
    expect(h.meetStrokes).toHaveLength(2);
    ws.receive({ v: 1, t: 'mt.wb.clear' });
    expect(h.meetStrokes).toEqual([]);
    expect(seen).toEqual([null, st, null]);

    // the meeting chat: history, live messages, unread count and erasure
    const msg = (id: number, uid: string, text: string) => ({ id, uid, name: uid, text, at: id });
    ws.receive({ v: 1, t: 'mt.chats', msgs: [msg(1, 'ux', 'เริ่มกันเลย')] });
    ws.receive({ v: 1, t: 'mt.chat', msg: msg(2, 'ux', 'แชร์จอให้ดูนะ') });
    ws.receive({ v: 1, t: 'mt.chat', msg: msg(3, 'me', 'โอเค') });
    expect(h.meetChat.value.map((c) => c.text)).toEqual(['เริ่มกันเลย', 'แชร์จอให้ดูนะ', 'โอเค']);
    expect(h.meetUnread.value).toBe(1);
    ws.receive({ v: 1, t: 'purge', uid: 'ux' });
    expect(h.meetChat.value.map((c) => c.text)).toEqual(['โอเค']);

    const emotes: string[] = [];
    h.onEmote = (_sid, e) => emotes.push(e);
    ws.receive({ v: 1, t: 'emote', sid: 2, e: 'clap' });
    expect(emotes).toEqual(['clap']);
  });

  it('tracks draw & guess and removes deleted files from chat', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    const file = { id: 'fAAAAAAAAAAAAAAA', name: 'a.png', type: 'image/png', size: 3, uid: 'x', by: 'x', at: 1 };
    ws.receive({ v: 1, t: 'chat', msg: { id: 5, uid: 'x', name: 'x', text: 'a.png', scope: 'all', at: 1, file } });
    expect(h.chat.value).toHaveLength(1);
    ws.receive({ v: 1, t: 'file.del', ids: [file.id] });
    expect(h.chat.value).toHaveLength(0);

    const strokes: unknown[] = [];
    h.onDgStroke = (s) => strokes.push(s);
    ws.receive({
      v: 1,
      t: 'dg',
      game: {
        ...(welcome as Extract<SpaceServerMsg, { t: 'welcome' }>).dg,
        phase: 'draw',
        round: 1,
        rounds: 2,
        drawer: { uid: 'me', name: 'ฉัน' },
        word: 'ช้าง',
        len: 3,
      },
    });
    expect(h.notices.value[0]?.text).toContain('ตาคุณวาด');
    ws.receive({ v: 1, t: 'dg.stroke', stroke: { c: 0, w: 2, e: false, p: [1, 2] } });
    ws.receive({ v: 1, t: 'dg.guess', uid: 'u2', name: 'บอย', text: 'ม้า', ok: false });
    expect(h.dgStrokes).toHaveLength(1);
    expect(h.dgLog.value.map((l) => l.text)).toEqual(['ม้า']);
    ws.receive({ v: 1, t: 'dg.clear' });
    expect(h.dgStrokes).toHaveLength(0);
    expect(strokes).toEqual([{ c: 0, w: 2, e: false, p: [1, 2] }, null]);
  });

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

describe('GameConnection', () => {
  it('mirrors the view and reports errors in Thai', () => {
    const t = new GameConnection<unknown, { t: string; at?: number }>('abcdefghij', 'pok-1');
    const errors: string[] = [];
    t.onError = (e: string) => errors.push(e);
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
