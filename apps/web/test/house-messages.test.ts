import { meetInitial, meetView } from '@tangwong/meeting';
import {
  type Area,
  areaZone,
  type ChatMsg,
  type Decor,
  type DmMsg,
  decodeMove,
  encodeRelay,
  HIST_PAGE,
  type HouseEvent,
  type PeerInfo,
  type SpaceServerMsg,
} from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HouseSession, type PenEvent } from '../src/lib/house';
import { loadNotices, saveNotices } from '../src/lib/notices';
import { toasts } from '../src/lib/store';
import { FakeWebSocket } from './fake-ws';

/*
 * What a house connection does with each message the house sends (house.test.ts covers the meeting rooms, history
 * paging, threads and reconnecting; this file the rest of the switch).
 */

const uidOf = (sid: number) => `u${String(sid).padStart(20, '0')}`;
const peer = (sid: number, name: string): PeerInfo => ({
  sid,
  uid: uidOf(sid),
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
  label: '',
  ring: 112,
  pair: 0,
  pose: '',
  carry: '',
});

const welcome = (extra: Partial<Extract<SpaceServerMsg, { t: 'welcome' }>> = {}): SpaceServerMsg => ({
  v: 1,
  t: 'welcome',
  sid: 1,
  house: { id: 'abcdefghij', name: 'บ้านทดสอบ', owner: 'me', created: 0 },
  role: 'member',
  peers: [peer(2, 'แพรว'), peer(3, 'บอย')],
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
  ...extra,
});

const msg = (id: number, uid: string, text = `m${id}`, extra: Partial<ChatMsg> = {}): ChatMsg => ({
  id,
  uid,
  name: uid,
  text,
  scope: 'all',
  at: id,
  ...extra,
});
const dm = (id: number, uid: string, to: string, extra: Partial<DmMsg> = {}): DmMsg => ({
  id,
  uid,
  to,
  text: `d${id}`,
  at: id,
  ...extra,
});

function open(extra: Partial<Extract<SpaceServerMsg, { t: 'welcome' }>> = {}) {
  const h = new HouseSession('abcdefghij', 'me');
  h.connect();
  const ws = FakeWebSocket.instances.at(-1)!;
  ws.open();
  ws.receive(welcome(extra));
  ws.sent.length = 0;
  const sent = () => ws.sent.filter((s) => s !== 'ping').map((s) => JSON.parse(String(s)));
  return { h, ws, sent };
}

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.useFakeTimers();
  toasts.value = [];
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('HouseSession: people', () => {
  it('applies a state change to the person it names and ignores unknown people', () => {
    const { h, ws } = open();
    ws.receive({ v: 1, t: 'state', ...stateOf(2, { mic: true, zone: 'kitchen', label: 'ทำกับข้าว' }) });
    expect(h.peer(2)).toMatchObject({ mic: true, zone: 'kitchen', label: 'ทำกับข้าว', name: 'แพรว' });
    expect(h.roster.value.find((p) => p.sid === 2)).toMatchObject({ mic: true, zone: 'kitchen' });
    const before = h.roster.value;
    ws.receive({ v: 1, t: 'state', ...stateOf(9, { mic: true }) });
    expect(h.roster.value).toBe(before);
    // render-only fields never leak into the roster
    expect(Object.keys(h.roster.value[0]!)).not.toContain('tx');
  });

  it('shows what someone says and their emote over their head for a few seconds', () => {
    const { h, ws } = open();
    const emotes: [number, string][] = [];
    h.onEmote = (sid, e) => emotes.push([sid, e]);
    const t0 = performance.now();
    ws.receive({ v: 1, t: 'say', sid: 2, text: 'สวัสดี' });
    ws.receive({ v: 1, t: 'emote', sid: 3, e: 'clap' });
    ws.receive({ v: 1, t: 'say', sid: 9, text: 'ไม่มีใคร' });
    ws.receive({ v: 1, t: 'emote', sid: 9, e: 'wave' });
    expect(h.peer(2)?.say?.text).toBe('สวัสดี');
    expect(h.peer(2)!.say!.until - t0).toBeGreaterThanOrEqual(3500);
    expect(h.peer(3)?.emote?.e).toBe('clap');
    // the emote is still announced for someone not drawn here (the sound plays)
    expect(emotes).toEqual([
      [3, 'clap'],
      [9, 'wave'],
    ]);
  });

  it('follows role changes: mine, other people, and a new owner', () => {
    const { h, ws } = open();
    ws.receive({ v: 1, t: 'role', uid: uidOf(2), role: 'mod' });
    expect(h.peer(2)?.role).toBe('mod');
    expect(h.roster.value.find((p) => p.sid === 2)?.role).toBe('mod');
    expect(h.role.value).toBe('member');
    expect(h.notices.value[0]?.text).toBe('บทบาทในบ้านเปลี่ยนแล้ว');
    ws.receive({ v: 1, t: 'role', uid: 'me', role: 'owner' });
    expect(h.role.value).toBe('owner');
    expect(h.notices.value[0]?.text).toBe('บ้านนี้มีเจ้าของคนใหม่แล้ว');
    expect(h.unseen.value).toBe(2);
  });

  it('takes a renamed house and marks the connection deleted when the house is gone', () => {
    const { h, ws } = open();
    ws.receive({ v: 1, t: 'house', house: { id: 'abcdefghij', name: 'บ้านใหม่', owner: 'me', created: 0 } });
    expect(h.house.value?.name).toBe('บ้านใหม่');
    ws.receive({ v: 1, t: 'deleted' });
    expect(h.status.value).toBe('deleted');
    ws.close(1006);
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('keeps notices to the latest thirty', () => {
    const { h } = open();
    for (let i = 0; i < 35; i++) h.notify(`n${i}`);
    expect(h.notices.value).toHaveLength(30);
    expect(h.notices.value[0]?.text).toBe('n34');
    expect(h.notices.value.at(-1)?.text).toBe('n5');
  });
});

/** The fields of a state message for one person. */
function stateOf(sid: number, patch: Partial<PeerInfo>) {
  const { zone, status, mic, cam, share, sit, lock, call, label, ring, pair, pose, carry } = {
    ...peer(sid, ''),
    ...patch,
  };
  return { sid, zone, status, mic, cam, share, sit, lock, call, label, ring, pair, pose, carry };
}

describe('HouseSession: chat rooms', () => {
  const ch = (id: number, name: string) => ({ id, name, members: ['me', 'ux'], by: 'me', at: 1 });

  it('keeps the rooms in id order, replacing a changed one', () => {
    const { h, ws } = open({ channels: [ch(2, 'สอง')] });
    ws.receive({ v: 1, t: 'ch', channel: ch(1, 'หนึ่ง') });
    ws.receive({ v: 1, t: 'ch', channel: ch(2, 'สองใหม่') });
    expect(h.channels.value.map((c) => c.name)).toEqual(['หนึ่ง', 'สองใหม่']);
  });

  it('loads a room, adds its new messages, and counts them unread unless the room is on screen', () => {
    const { h, ws } = open({ channels: [ch(4, 'งาน')] });
    const page = Array.from({ length: HIST_PAGE }, (_, i) => msg(i + 1, 'ux', `m${i}`, { ch: 4 }));
    ws.receive({ v: 1, t: 'ch.chats', id: 4, msgs: page });
    expect(h.roomChat.value[4]).toHaveLength(HIST_PAGE);
    expect(h.histMeta.value['room:4']).toEqual({ older: true, newer: false, loading: false });
    ws.receive({ v: 1, t: 'chat', msg: msg(500, 'ux', 'ใหม่', { ch: 4 }) });
    ws.receive({ v: 1, t: 'chat', msg: msg(501, 'me', 'ของฉัน', { ch: 4 }) });
    expect(h.roomChat.value[4]!.at(-1)?.text).toBe('ของฉัน');
    expect(h.roomUnread.value).toEqual({ 4: 1 });
    expect(h.unread.value).toBe(1);
    h.viewing = 'room:4';
    ws.receive({ v: 1, t: 'chat', msg: msg(502, 'ux', 'เห็นแล้ว', { ch: 4 }) });
    expect(h.roomUnread.value).toEqual({ 4: 1 });
    h.markRead('room:4');
    expect(h.roomUnread.value).toEqual({ 4: 0 });
  });

  it('pages a room: older from its first message, newer from its last, and back to the latest', () => {
    const { h, ws, sent } = open();
    ws.receive({ v: 1, t: 'ch.chats', id: 4, msgs: Array.from({ length: HIST_PAGE }, (_, i) => msg(i + 10, 'ux')) });
    h.loadOlder('room:4');
    expect(sent().at(-1)).toEqual({ v: 1, t: 'hist', ch: 4, before: 10 });
    ws.receive({ v: 1, t: 'hist', ch: 4, mode: 'before', msgs: [msg(9, 'ux')], before: false, after: true });
    expect(h.roomChat.value[4]![0]!.id).toBe(9);
    // nothing newer to load until a jump into the past
    h.loadNewer('room:4');
    expect(sent()).toHaveLength(1);
    ws.receive({
      v: 1,
      t: 'hist',
      ch: 4,
      mode: 'around',
      msgs: [msg(3, 'ux'), msg(4, 'ux')],
      before: true,
      after: true,
    });
    h.loadNewer('room:4');
    expect(sent().at(-1)).toEqual({ v: 1, t: 'hist', ch: 4, after: 4 });
    h.loadLatest('room:4');
    expect(sent().at(-1)).toEqual({ v: 1, t: 'hist', ch: 4 });
    expect(h.histMeta.value['room:4']?.loading).toBe(true);
  });

  it('shows the new text and time of an edited message in a room and in a private chat', () => {
    const { h, ws } = open();
    ws.receive({ v: 1, t: 'ch.chats', id: 4, msgs: [msg(1, 'ux'), msg(2, 'ux')] });
    ws.receive({ v: 1, t: 'msg.edited', ch: 4, id: 2, text: 'ข้อความใหม่', edited: 1234 });
    expect(h.roomChat.value[4]![1]).toMatchObject({ id: 2, text: 'ข้อความใหม่', edited: 1234 });
    expect(h.roomChat.value[4]![0]).not.toHaveProperty('edited');
    // a message that is not loaded is left alone
    ws.receive({ v: 1, t: 'msg.edited', ch: 9, id: 2, text: 'x', edited: 1 });
    expect(h.roomChat.value[9]).toBeUndefined();
  });

  it('reacts to and removes messages in a room', () => {
    const { h, ws } = open();
    ws.receive({ v: 1, t: 'ch.chats', id: 4, msgs: [msg(1, 'ux'), msg(2, 'ux')] });
    ws.receive({ v: 1, t: 'msg.rx', ch: 4, id: 2, rx: { '❤️': ['me'] } });
    expect(h.roomChat.value[4]![1]!.rx).toEqual({ '❤️': ['me'] });
    // the last reaction taken back leaves no rx at all
    ws.receive({ v: 1, t: 'msg.rx', ch: 4, id: 2, rx: {} });
    expect(h.roomChat.value[4]![1]).not.toHaveProperty('rx');
    ws.receive({ v: 1, t: 'msg.gone', ch: 4, id: 1 });
    expect(h.roomChat.value[4]!.map((m) => m.id)).toEqual([2]);
    // a room that was never opened is left alone
    ws.receive({ v: 1, t: 'msg.gone', ch: 8, id: 1 });
    expect(h.roomChat.value[8]).toBeUndefined();
  });

  it('only displays cached room notices after membership is confirmed, and drops those no longer allowed', () => {
    const id = 'abcdefghij';
    const at = Date.now();
    const room = (ch: number) => ({
      id: ch,
      text: 'notice',
      at,
      kind: 'room' as const,
      target: { k: 'conv' as const, ch },
    });
    saveNotices(id, 'me', [room(4), room(5), room(0)]);
    const pending = new HouseSession(id, 'me');
    expect(pending.visibleNotices.value).toEqual([room(0)]);
    expect(pending.unseen.value).toBe(1);
    const { h, ws } = open({ channels: [ch(4, 'งาน')] });
    expect(h.visibleNotices.value).toEqual([room(4), room(0)]);
    expect(loadNotices(id, 'me')).toEqual(h.visibleNotices.value);
    ws.receive({ v: 1, t: 'ch.gone', id: 4 });
    expect(h.visibleNotices.value).toEqual([room(0)]);
    expect(loadNotices(id, 'me')).toEqual([room(0)]);
    ws.receive({ v: 1, t: 'kicked' });
    expect(h.unseen.value).toBe(0);
    expect(loadNotices(id, 'me')).toEqual([]);
  });

  it('a deleted room takes its messages and its unread count with it', () => {
    const { h, ws } = open({ channels: [ch(4, 'งาน'), ch(5, 'เล่น')] });
    ws.receive({ v: 1, t: 'ch.chats', id: 4, msgs: [msg(1, 'ux')] });
    ws.receive({ v: 1, t: 'chat', msg: msg(2, 'ux', 'x', { ch: 4 }) });
    ws.receive({ v: 1, t: 'ch.gone', id: 4 });
    expect(h.channels.value.map((c) => c.id)).toEqual([5]);
    expect(h.roomChat.value).toEqual({});
    expect(h.roomUnread.value).toEqual({});
  });

  it('marks read on the server only where an "unread from here" mark is', () => {
    const { h, ws, sent } = open({ marks: [{ ch: 4, id: 7, n: 2 }] });
    h.markRead('room:0');
    expect(sent()).toEqual([]);
    h.markRead('room:4');
    expect(sent()).toEqual([{ v: 1, t: 'msg.read', ch: 4 }]);
    expect(h.marks.value).toEqual([]);
    ws.receive({ v: 1, t: 'marks', marks: [{ with: 'ux', id: 3, n: 1 }] });
    h.markRead('dm:ux');
    expect(sent().at(-1)).toEqual({ v: 1, t: 'msg.read', dm: 'ux' });
  });

  it('keeps the pins of each conversation and my saved messages', () => {
    const { h, ws } = open({ pins: [] });
    const quoted = { id: 1, uid: 'ux', name: 'ต้น', text: 'สำคัญ', at: 1 };
    const pin = { msg: quoted, by: 'me', at: 2 };
    ws.receive({ v: 1, t: 'pins', ch: 4, pins: [pin] });
    ws.receive({ v: 1, t: 'pins', dm: 'ux', pins: [pin] });
    ws.receive({ v: 1, t: 'pins', pins: [] });
    expect(Object.keys(h.pins.value).sort()).toEqual(['dm:ux', 'room:0', 'room:4']);
    expect(h.pins.value['room:4']).toEqual([pin]);
    ws.receive({ v: 1, t: 'saved', items: [{ msg: quoted, ch: 4, at: 3 }] });
    expect(h.saved.value).toHaveLength(1);
  });

  it('keeps my waiting messages as the server lists them', () => {
    const { h, ws } = open();
    expect(h.sched.value).toEqual([]);
    ws.receive({ v: 1, t: 'sched', items: [{ id: 2, ch: 0, text: 'เช้า', at: 9 }] });
    expect(h.sched.value).toEqual([{ id: 2, ch: 0, text: 'เช้า', at: 9 }]);
    ws.receive({ v: 1, t: 'sched', items: [] });
    expect(h.sched.value).toEqual([]);
  });
});

describe('HouseSession: sound for a chat message', () => {
  const say = (id: number, uid: string, text: string, ch?: number) => ({
    v: 1 as const,
    t: 'chat' as const,
    msg: { id, uid, name: 'x', text, at: id, ...(ch ? { ch } : {}) },
  });

  it('tells the house chat and rooms about live messages from others, and whether they name me', () => {
    const { h, ws } = open();
    const got: [number, boolean][] = [];
    h.onRoomChat = ({ ch, mention }) => got.push([ch, mention]);
    ws.receive(say(1, 'ux', 'hi'));
    ws.receive(say(2, 'ux', `hey <@${h.uid}>`));
    ws.receive(say(3, 'ux', 'in a room', 4));
    expect(got).toEqual([
      [0, false],
      [0, true],
      [4, false],
    ]);
  });

  it('follows my setting for each room: tagged only, muted, an ended one, and the sent request', () => {
    const { h, ws } = open();
    const got: [number, boolean][] = [];
    h.onRoomChat = ({ ch, mention }) => got.push([ch, mention]);
    ws.receive({
      v: 1,
      t: 'chat.notify',
      items: [
        { ch: 4, mode: 'mentions' },
        { ch: 5, mode: 'mute' },
        { ch: 6, mode: 'mute', until: 1 },
      ],
    });
    ws.receive(say(1, 'ux', 'plain', 4));
    ws.receive(say(2, 'ux', `hey <@${h.uid}>`, 4));
    ws.receive(say(4, 'ux', `hey <@${h.uid}>`, 5));
    ws.receive(say(5, 'ux', 'ended', 6));
    expect(got).toEqual([
      [4, true],
      [6, false],
    ]);
    h.setRoomNotify(4, 'mute', 99);
    expect(JSON.parse(ws.sent.at(-1) as string)).toMatchObject({ t: 'chat.notify', ch: 4, mode: 'mute', until: 99 });
  });

  it('stays quiet for my own messages and for a room that is open on a tab being looked at', () => {
    const { h, ws } = open();
    const got: number[] = [];
    h.onRoomChat = ({ ch }) => got.push(ch);
    ws.receive(say(1, h.uid, 'mine'));
    h.chatOpen = true;
    h.viewing = 'room:4';
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    ws.receive(say(2, 'ux', 'seen', 4));
    expect(got).toEqual([]);
    // the same room, but the tab is not focused: it is news again
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    ws.receive(say(3, 'ux', 'away', 4));
    expect(got).toEqual([4]);
  });
});

describe('HouseSession: private messages', () => {
  it('counts a message from someone as unread, names them, and puts the conversation first', () => {
    const { h, ws } = open({ dms: [{ peer: 'zz', last: dm(1, 'zz', 'me'), unread: 0 }] });
    const got: [string, string][] = [];
    h.onDm = (name, text) => got.push([name, text]);
    ws.receive({ v: 1, t: 'dm', msg: dm(2, uidOf(2), 'me') });
    ws.receive({ v: 1, t: 'dm', msg: dm(3, uidOf(2), 'me') });
    ws.receive({ v: 1, t: 'dm', msg: dm(4, 'stranger', 'me') });
    expect(h.dms.value.map((d) => [d.peer, d.unread])).toEqual([
      ['stranger', 1],
      [uidOf(2), 2],
      ['zz', 0],
    ]);
    expect(got).toEqual([
      ['แพรว', 'd2'],
      ['แพรว', 'd3'],
      ['มีคน', 'd4'],
    ]);
    expect(h.unread.value).toBe(3);
  });

  it('my own messages and messages in the open conversation are not unread', () => {
    const { h, ws, sent } = open();
    ws.receive({ v: 1, t: 'dm.chats', with: 'ux', msgs: [dm(1, 'ux', 'me')] });
    expect(h.histMeta.value['dm:ux']).toEqual({ older: false, newer: false, loading: false });
    ws.receive({ v: 1, t: 'dm', msg: dm(2, 'me', 'ux') });
    expect(h.dms.value[0]).toMatchObject({ peer: 'ux', unread: 0 });
    expect(sent()).toEqual([]);
    h.viewing = 'dm:ux';
    ws.receive({ v: 1, t: 'dm', msg: dm(3, 'ux', 'me') });
    expect(h.dms.value[0]).toMatchObject({ peer: 'ux', unread: 0 });
    expect(sent()).toEqual([{ v: 1, t: 'dm.read', with: 'ux' }]);
    expect(h.dmChat.value.ux!.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('a deleted file takes the private message that announced it, in that conversation only', () => {
    const { h, ws } = open();
    const file = { id: 'fx', uid: 'ux', by: 'x', name: 'a.png', type: 'image/png', size: 4, at: 1 };
    ws.receive({ v: 1, t: 'dm.chats', with: 'ux', msgs: [dm(1, 'ux', 'me'), { ...dm(2, 'ux', 'me'), file }] });
    ws.receive({ v: 1, t: 'dm.chats', with: 'uy', msgs: [dm(3, 'uy', 'me')] });
    ws.receive({ v: 1, t: 'file.del', ids: ['fx'] });
    expect(h.dmChat.value.ux!.map((m) => m.id)).toEqual([1]);
    expect(h.dmChat.value.uy!.map((m) => m.id)).toEqual([3]);
  });

  it('opening a conversation clears its unread count and tells the house', () => {
    const { h, ws, sent } = open();
    ws.receive({ v: 1, t: 'dm', msg: dm(2, 'ux', 'me') });
    h.markRead('dm:ux');
    expect(h.dms.value[0]?.unread).toBe(0);
    expect(sent()).toEqual([{ v: 1, t: 'dm.read', with: 'ux' }]);
    // already read: nothing more to say
    h.markRead('dm:ux');
    expect(sent()).toHaveLength(1);
  });

  it('keeps a reply in its thread, and in the conversation too when it was also sent there', () => {
    const { h, ws } = open();
    ws.receive({ v: 1, t: 'dm.chats', with: 'ux', msgs: [dm(1, 'ux', 'me')] });
    ws.receive({ v: 1, t: 'thr', dm: 'ux', parent: 1, root: dm(1, 'ux', 'me'), msgs: [] });
    ws.receive({ v: 1, t: 'dm', msg: dm(2, 'ux', 'me', { parent: 1 }) });
    expect(h.threadStore.value['dm:ux:1']?.msgs.map((m) => m.id)).toEqual([2]);
    expect(h.dmChat.value.ux!.map((m) => m.id)).toEqual([1]);
    expect(h.dms.value).toEqual([]);
    ws.receive({ v: 1, t: 'dm', msg: dm(3, 'ux', 'me', { parent: 1, also: true }) });
    expect(h.threadStore.value['dm:ux:1']?.msgs.map((m) => m.id)).toEqual([2, 3]);
    expect(h.dmChat.value.ux!.map((m) => m.id)).toEqual([1, 3]);
    // a reaction and a removal reach the private conversation
    ws.receive({ v: 1, t: 'msg.rx', dm: 'ux', id: 3, rx: { '👍': ['me'] } });
    expect(h.dmChat.value.ux![1]!.rx).toEqual({ '👍': ['me'] });
    ws.receive({ v: 1, t: 'msg.gone', dm: 'ux', id: 1 });
    expect(h.dmChat.value.ux!.map((m) => m.id)).toEqual([3]);
    expect(h.threadStore.value['dm:ux:1']).toBeUndefined();
  });

  it('pages a private conversation by its own key', () => {
    const { h, ws, sent } = open();
    ws.receive({
      v: 1,
      t: 'dm.chats',
      with: 'ux',
      msgs: Array.from({ length: HIST_PAGE }, (_, i) => dm(i + 5, 'ux', 'me')),
    });
    h.loadOlder('dm:ux');
    expect(sent().at(-1)).toEqual({ v: 1, t: 'hist', dm: 'ux', before: 5 });
    ws.receive({ v: 1, t: 'hist', dm: 'ux', mode: 'before', msgs: [dm(4, 'ux', 'me')], before: false, after: true });
    expect(h.dmChat.value.ux![0]!.id).toBe(4);
  });

  it('erases everything of a member who left and asked to be forgotten', () => {
    const ev: HouseEvent = {
      id: 1,
      uid: 'me',
      name: 'ฉัน',
      game: 'pokdeng',
      at: 5,
      note: '',
      rsvp: { ux: 'yes', me: 'yes' },
    };
    const { h, ws } = open({
      channels: [{ id: 4, name: 'งาน', members: ['me', 'ux'], by: 'me', at: 1 }],
      dms: [{ peer: 'ux', last: dm(1, 'ux', 'me'), unread: 1 }],
      notes: [{ id: 1, uid: 'ux', name: 'ต้น', text: 'โน้ต', color: 0, at: 1 }],
      events: [ev, { ...ev, id: 2, uid: 'ux' }],
    });
    ws.receive({ v: 1, t: 'ch.chats', id: 4, msgs: [msg(1, 'ux'), msg(2, 'me')] });
    ws.receive({ v: 1, t: 'dm.chats', with: 'ux', msgs: [dm(1, 'ux', 'me')] });
    ws.receive({ v: 1, t: 'purge', uid: 'ux' });
    expect(h.roomChat.value[4]!.map((m) => m.uid)).toEqual(['me']);
    expect(h.channels.value[0]!.members).toEqual(['me']);
    expect(h.dms.value).toEqual([]);
    expect(h.dmChat.value).toEqual({});
    expect(h.notes.value).toEqual([]);
    expect(h.events.value.map((e) => [e.id, e.rsvp])).toEqual([[1, { me: 'yes' }]]);
  });
});

describe('HouseSession: furniture and desks', () => {
  const d = (id: number, item = 'lamp-1') => ({ id, item, x: 10 * id, y: 40, by: 'me', at: 1 });

  it('adds, replaces and removes pieces, kept in id order', () => {
    const { h, ws } = open({ decor: [d(3)] });
    ws.receive({ v: 1, t: 'decor', decor: d(1) });
    ws.receive({ v: 1, t: 'decor', decor: { ...d(3), x: 99 } });
    expect(h.decor.value.map((x) => [x.id, x.x])).toEqual([
      [1, 10],
      [3, 99],
    ]);
    ws.receive({ v: 1, t: 'decor.gone', id: 1 });
    expect(h.decor.value.map((x) => x.id)).toEqual([3]);
    const results: unknown[] = [];
    h.onDecorResult = (m) => results.push(m.done);
    ws.receive({ v: 1, t: 'decor.result', op: 'undo', done: [1], skipped: [] });
    expect(results).toEqual([[1]]);
  });

  it('keeps the deleted rooms that can still be brought back, as the house last listed them', () => {
    const { h, ws } = open();
    const r = { id: 4, name: 'ห้องทำงาน', x: 60, y: 1, w: 8, h: 8, floor: 0, wall: 0, pieces: 2, until: 5 };
    expect(h.roomsGone.value).toEqual([]);
    ws.receive({ v: 1, t: 'rooms.gone', rooms: [r] });
    expect(h.roomsGone.value).toEqual([r]);
    ws.receive({ v: 1, t: 'rooms.gone', rooms: [] });
    expect(h.roomsGone.value).toEqual([]);
  });

  it('tracks co-ownership at join, on grant and on revocation without becoming the primary owner', () => {
    const { h, ws } = open({
      house: { id: 'abcdefghij', name: 'บ้าน', owner: 'other', created: 0 },
      role: 'member',
      memberRoles: { me: ['co-owner'] },
    });
    expect(h.isCoOwner()).toBe(true);
    expect(h.role.value).toBe('member');
    expect(h.can('build')).toBe(true);
    expect(h.can('seeall')).toBe(false);
    ws.receive({ v: 1, t: 'mroles', uid: 'me', roles: [] });
    expect(h.isCoOwner()).toBe(false);
    expect(h.can('build')).toBe(false);
    ws.receive({ v: 1, t: 'mroles', uid: 'other-member', roles: ['co-owner'] });
    expect(h.isCoOwner('other-member')).toBe(true);
    expect(h.isCoOwner()).toBe(false);
  });

  it('lets a member decorate once a role with the decor permission is given to them', () => {
    const { h, ws } = open({ house: { id: 'abcdefghij', name: 'บ้านทดสอบ', owner: 'someone', created: 0 } });
    expect(h.can('decor')).toBe(false);
    ws.receive({ v: 1, t: 'roledefs', roles: [{ id: 'r1', name: 'ช่างตกแต่ง', color: '#aabbcc', perms: ['decor'] }] });
    ws.receive({ v: 1, t: 'mroles', uid: 'me', roles: ['r1'] });
    expect(h.can('decor')).toBe(true);
    expect(h.can('build')).toBe(false);
    ws.receive({ v: 1, t: 'mroles', uid: 'me', roles: [] });
    expect(h.can('decor')).toBe(false);
    ws.receive({ v: 1, t: 'role', uid: 'me', role: 'owner' });
    expect(h.can('decor')).toBe(true);
  });

  it('keeps the notes stuck on desks: from the welcome, added, and deleted', () => {
    const { h, ws } = open();
    const n = (id: number, priv?: true) => ({
      id,
      chair: 7,
      uid: 'u1',
      name: 'แพรว',
      text: `n${id}`,
      at: 1,
      ...(priv ? { priv } : {}),
    });
    ws.receive({ v: 1, t: 'desknote', note: n(1) });
    ws.receive({ v: 1, t: 'desknote', note: n(2, true) });
    ws.receive({ v: 1, t: 'desknote', note: n(1) });
    expect(h.deskNotes.value.map((x) => x.id)).toEqual([2, 1]);
    ws.receive({ v: 1, t: 'desknote.del', ids: [2] });
    expect(h.deskNotes.value.map((x) => x.id)).toEqual([1]);
  });

  it('follows the desks, my own desk, and desks offered or given to me', () => {
    const { h, ws } = open();
    const me: [number, string | undefined][] = [];
    h.onDeskMe = (id, out) => me.push([id, out]);
    ws.receive({ v: 1, t: 'desks', desks: [{ chair: 7, owner: 'me', ownerName: 'ฉัน' }] });
    expect(h.desks.value).toHaveLength(1);
    ws.receive({ v: 1, t: 'desk.me', id: 7 });
    ws.receive({ v: 1, t: 'desk.me', id: 0, out: 'แพรว' });
    expect(h.myDesk.value).toBe(0);
    expect(me).toEqual([
      [7, undefined],
      [0, 'แพรว'],
    ]);
    ws.receive({ v: 1, t: 'desk.given', id: 8, by: 'แพรว', offer: true });
    ws.receive({ v: 1, t: 'desk.given', id: 8, by: 'บอย', offer: true });
    expect(h.deskOffers.value).toEqual([{ id: 8, by: 'บอย' }]);
    ws.receive({ v: 1, t: 'desk.given', id: 9, by: 'บอย' });
    expect(h.notices.value[0]?.text).toBe('บอย ยกโต๊ะประจำให้คุณ');
  });
});

describe('HouseSession: rooms of my own', () => {
  it('lists knocks on my rooms once per person and room, and drops them when they end', () => {
    const { h, ws } = open();
    const knocked = vi.fn();
    h.onRoomKnock = knocked;
    ws.receive({ v: 1, t: 'room.knock', id: 5, from: 2, name: 'แพรว' });
    ws.receive({ v: 1, t: 'room.knock', id: 5, from: 2, name: 'แพรว' });
    ws.receive({ v: 1, t: 'room.knock', id: 6, from: 2, name: 'แพรว' });
    expect(h.knocks.value.map((k) => [k.id, k.from])).toEqual([
      [5, 2],
      [6, 2],
    ]);
    expect(knocked).toHaveBeenCalledTimes(3);
    expect(h.notices.value[0]).toMatchObject({ text: 'แพรว เคาะประตูห้องคุณ', kind: 'knock' });
    ws.receive({ v: 1, t: 'room.knock.end', id: 5, from: 2 });
    expect(h.knocks.value.map((k) => k.id)).toEqual([6]);
  });

  it('a "come in" gives a pass that runs out, and walking in or being sent back spends it', () => {
    const { h, ws } = open();
    ws.receive({ v: 1, t: 'room.reply', id: 5, result: 'deny', name: 'แพรว' });
    expect(h.knocked.value).toMatchObject({ id: 5, result: 'deny', name: 'แพรว' });
    expect(h.hasPass(5)).toBe(false);
    ws.receive({ v: 1, t: 'room.reply', id: 5, result: 'allow', name: 'แพรว', ms: 60_000 });
    expect(h.hasPass(5)).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(h.hasPass(5)).toBe(false);

    ws.receive({
      v: 1,
      t: 'room.passes',
      passes: [
        { id: 5, ms: 1000 },
        { id: 6, ms: 1000 },
      ],
    });
    expect([h.hasPass(5), h.hasPass(6)]).toEqual([true, true]);
    h.spendPass(5);
    h.spendPass(42);
    expect(h.hasPass(5)).toBe(false);
    const denied: number[] = [];
    h.onRoomDenied = (id) => denied.push(id);
    ws.receive({ v: 1, t: 'room.denied', id: 6 });
    expect(h.hasPass(6)).toBe(false);
    expect(denied).toEqual([6]);
    // the whisper room has no pass: only the news that it was shut
    const shut: string[] = [];
    ws.receive({ v: 1, t: 'zone.denied', zone: 'whisper' });
    h.onZoneDenied = (zone) => shut.push(zone);
    ws.receive({ v: 1, t: 'zone.denied', zone: 'whisper' });
    expect(shut).toEqual(['whisper']);
  });

  it('keeps rooms offered to me, and says when one was simply given', () => {
    const { h, ws } = open();
    ws.receive({ v: 1, t: 'room.given', id: 3, by: 'แพรว', offer: true });
    ws.receive({ v: 1, t: 'room.given', id: 3, by: 'แพรว', offer: true });
    expect(h.offers.value).toEqual([{ id: 3, by: 'แพรว' }]);
    ws.receive({ v: 1, t: 'room.given', id: 4, by: 'บอย' });
    expect(h.notices.value[0]?.text).toBe('บอย มอบห้องให้คุณ');
  });

  it('an empty built meeting room has a fresh meeting until the house tells about it', () => {
    const room = { id: 5, name: 'ประชุม', x: -8, y: 0, w: 8, h: 8, floor: 0, wall: 0, meet: true };
    const { h } = open({
      layout: { ver: 1, land: [], rooms: [room, { ...room, id: 6, meet: undefined }], corridors: [] },
    });
    expect(h.viewOf('rm5')).toMatchObject({ standup: null });
    expect(h.viewOf('rm6')).toBeNull();
  });
});

describe('HouseSession: pens, whiteboard and talk', () => {
  it('passes pen strokes and clears on a shared screen to whoever listens', () => {
    const { h, ws } = open();
    const seen: PenEvent[] = [];
    const sub = (e: PenEvent) => seen.push(e);
    h.penSubs.add(sub);
    ws.receive({ v: 1, t: 'pen', sid: 2, at: 3, id: 1, c: [1, 2, 3, 4] });
    ws.receive({ v: 1, t: 'pen', sid: 2, at: 3, id: 1, c: [5, 6], end: true, keep: true, col: 2 });
    ws.receive({ v: 1, t: 'pen.clear', sid: 2, at: 3 });
    h.penSubs.delete(sub);
    ws.receive({ v: 1, t: 'pen.clear', sid: 2, at: 3 });
    expect(seen).toEqual([
      { kind: 'stroke', sid: 2, at: 3, id: 1, c: [1, 2, 3, 4], end: false, keep: false, col: undefined },
      { kind: 'stroke', sid: 2, at: 3, id: 1, c: [5, 6], end: true, keep: true, col: 2 },
      { kind: 'clear', sid: 2, at: 3 },
    ]);
  });

  it('keeps the lines that stay until their drawer erases them, leaves, or the share ends', () => {
    const { h, ws } = open();
    const stay = (sid: number, at: number, id: number) =>
      ws.receive({ v: 1, t: 'pen', sid, at, id, c: [1, 2], keep: true, stay: true, end: true });
    const kept = (at: number) => (h.penKept.get(at) ?? []).map((k) => k.sid);
    stay(2, 3, 1);
    stay(4, 3, 1);
    ws.receive({ v: 1, t: 'pen', sid: 2, at: 3, id: 2, c: [1, 2], keep: true });
    expect(kept(3)).toEqual([2, 4]);
    ws.receive({ v: 1, t: 'pen.clear', sid: 2, at: 3 });
    expect(kept(3)).toEqual([4]);
    const sink = vi.fn();
    h.penSubs.add(sink);
    ws.receive({ v: 1, t: 'leave', sid: 4 });
    expect(sink).toHaveBeenCalledWith({ kind: 'clear', sid: 4, at: 3 });
    expect(kept(3)).toEqual([]);
    // an eraser path cuts its drawer's own lines; the sharer's cuts anyone's
    stay(2, 9, 1);
    ws.receive({ v: 1, t: 'pen.erase', sid: 4, at: 9, c: [1, 2], rx: 5, ry: 5 });
    expect(kept(9)).toEqual([2]);
    ws.receive({ v: 1, t: 'pen.erase', sid: 9, at: 9, c: [1, 2], rx: 5, ry: 5 });
    expect(kept(9)).toEqual([]);
    // only the person sharing can erase everyone's
    stay(2, 3, 4);
    stay(3, 3, 1);
    ws.receive({ v: 1, t: 'pen.clear', sid: 2, at: 3, all: true });
    expect(kept(3)).toEqual([3]);
    stay(2, 3, 5);
    ws.receive({ v: 1, t: 'pen.cfg', sid: 3, open: false });
    expect(kept(3)).toEqual([3]);
    ws.receive({ v: 1, t: 'pen.clear', sid: 3, at: 3, all: true });
    expect(kept(3)).toEqual([]);
    stay(2, 3, 3);
    ws.receive({ v: 1, t: 'leave', sid: 3 });
    expect(h.penKept.has(3)).toBe(false);
    expect(sink).toHaveBeenCalledWith({ kind: 'clear', sid: 3, at: 3, all: true });
  });

  it('remembers which sharers closed the pen and whose ink is already in the picture', () => {
    const { h, ws } = open({ penClosed: [4], penFull: [] });
    ws.receive({ v: 1, t: 'pen.cfg', sid: 2, open: false, full: true });
    expect([...h.penClosed.value].sort()).toEqual([2, 4]);
    expect([...h.penFull.value]).toEqual([2]);
    ws.receive({ v: 1, t: 'pen.cfg', sid: 2, open: true });
    ws.receive({ v: 1, t: 'pen.cfg', sid: 4, open: true });
    expect(h.penClosed.value.size).toBe(0);
    expect(h.penFull.value.size).toBe(0);
  });

  it('draws whiteboard strokes as they come and starts over on a clear', () => {
    const { h, ws } = open();
    const seen: unknown[] = [];
    h.onStroke = (s) => seen.push(s);
    const rev = h.strokeRev.value;
    const st = { c: 1, w: 3, e: false, p: [0, 0, 5, 5] };
    ws.receive({ v: 1, t: 'wb.stroke', stroke: st, sid: 2 });
    expect(h.strokes).toEqual([st]);
    ws.receive({ v: 1, t: 'wb.clear' });
    expect(h.strokes).toEqual([]);
    expect(h.strokeRev.value).toBe(rev + 1);
    expect(seen).toEqual([st, null]);
  });

  it('hands throws, talk, pokes, knocks and call signals to their handlers', () => {
    const { h, ws } = open();
    const log: unknown[] = [];
    h.onThrow = (from, to, item) => log.push(['throw', from, to, item]);
    h.onTalk = (from, op) => log.push(['talk', from, op]);
    h.onPoke = (from) => log.push(['poke', from]);
    h.onPokeReply = (from, ack) => log.push(['poke.reply', from, ack]);
    h.onKnock = (from) => log.push(['knock', from]);
    h.onRtc = (from, data) => log.push(['rtc', from, data.kind]);
    h.onGroupInvite = (m) => log.push(['invite', m]);
    ws.receive({ v: 1, t: 'throw', from: 2, to: 3, item: 'flower' });
    ws.receive({ v: 1, t: 'talk', from: 2, op: 'ask' });
    ws.receive({ v: 1, t: 'poke', from: 3 });
    ws.receive({ v: 1, t: 'poke.reply', from: 3 });
    ws.receive({ v: 1, t: 'poke.reply', from: 3, ack: true });
    ws.receive({ v: 1, t: 'knock', from: 2 });
    ws.receive({ v: 1, t: 'knock', from: 9 });
    ws.receive({ v: 1, t: 'rtc', from: 2, data: { kind: 'hi' } });
    ws.receive({ v: 1, t: 'grp.invite', id: 4, from: 2, members: [2, 3] });
    expect(log).toEqual([
      ['throw', 2, 3, 'flower'],
      ['talk', 2, 'ask'],
      ['poke', 3],
      ['poke.reply', 3, undefined],
      ['poke.reply', 3, true],
      ['knock', 2],
      ['knock', 9],
      ['rtc', 2, 'hi'],
      ['invite', { id: 4, from: 2, members: [2, 3] }],
    ]);
    expect(h.notices.value.slice(0, 2).map((n) => n.text)).toEqual(['มีคน เคาะประตูห้องกระซิบ', 'แพรว เคาะประตูห้องกระซิบ']);
  });

  it('tracks talk groups and finds the one I am in', () => {
    const { h, ws } = open({ groups: [{ id: 1, members: [2, 3] }] });
    expect(h.myGroup()).toBeNull();
    ws.receive({ v: 1, t: 'grp', id: 2, members: [1, 2] });
    expect(h.myGroup()).toEqual({ id: 2, members: [1, 2] });
    const snapshot = h.groupBySid.value;
    expect(snapshot.get(2)?.id).toBe(1);
    expect(snapshot.get(1)).toBe(h.myGroup());
    expect(h.groupBySid.value).toBe(snapshot);
    ws.receive({ v: 1, t: 'grp.end', id: 2 });
    expect(h.myGroup()).toBeNull();
    expect([...h.groups.value.keys()]).toEqual([1]);
    expect(h.groupBySid.value.has(1)).toBe(false);
    expect(h.groupBySid.value).not.toBe(snapshot);
  });
});

describe('HouseSession: music, schedule and tables', () => {
  it('keeps the music queue with the house clock offset, and says when a song was skipped', () => {
    vi.setSystemTime(10_000);
    const { h, ws } = open();
    const skipped = vi.fn();
    h.onMusicSkip = skipped;
    const st = {
      queue: [],
      cur: null,
      playing: false,
      pos: 0,
      at: 0,
      shuffle: false,
      repeat: false,
      seq: 0,
      done: [],
    };
    ws.receive({ v: 1, t: 'music', st, now: 12_500 });
    expect(h.music.value).toEqual({ st, now: 12_500 });
    expect(h.serverNow()).toBe(12_500);
    vi.advanceTimersByTime(1000);
    expect(h.serverNow()).toBe(13_500);
    expect(skipped).not.toHaveBeenCalled();
    ws.receive({ v: 1, t: 'music', st, now: 11_000, skip: 3 });
    expect(skipped).toHaveBeenCalledOnce();
    expect(h.serverNow()).toBe(11_000);
    ws.receive({ v: 1, t: 'music.who', uids: ['me', 'ux'] });
    expect(h.musicWho.value).toEqual(['me', 'ux']);
  });

  it('measures the house clock, which a message read late does not set back', async () => {
    const midnight = Date.UTC(2030, 11, 31, 17);
    vi.setSystemTime(midnight - 60_000);
    const { h, ws } = open();
    const st = {
      queue: [],
      cur: null,
      playing: false,
      pos: 0,
      at: 0,
      shuffle: false,
      repeat: false,
      seq: 0,
      done: [],
    };
    // written 8 seconds ago, read only now (a slow network, or a page that slept)
    const late = () => ws.receive({ v: 1, t: 'music', st, now: Date.now() - 8_000 });
    late();
    expect(h.serverNow()).toBe(Date.now() - 8_000);
    // this screen is 3 seconds slow, and the answer takes 400 ms
    const answer = (trip: number) =>
      vi.fn(async () => {
        const now = Date.now() + trip / 2 + 3_000;
        vi.advanceTimersByTime(trip);
        return new Response(JSON.stringify({ now }));
      });
    vi.stubGlobal('fetch', answer(400));
    expect(await h.syncClock()).toBe(true);
    expect(h.serverNow()).toBe(Date.now() + 3_000);
    late();
    expect(h.serverNow()).toBe(Date.now() + 3_000);
    // too slow an answer, none, or a strange one changes nothing
    for (const fetch of [
      answer(5_000),
      vi.fn().mockRejectedValue(new Error('offline')),
      vi.fn(async () => new Response('{}')),
      vi.fn(async () => new Response('', { status: 404 })),
    ]) {
      vi.stubGlobal('fetch', fetch);
      expect(await h.syncClock()).toBe(false);
      expect(h.serverNow()).toBe(Date.now() + 3_000);
    }
    // an old measurement gives way again
    const later = performance.now() + 11 * 60_000;
    const clock = vi.spyOn(performance, 'now').mockReturnValue(later);
    late();
    expect(h.serverNow()).toBe(Date.now() - 8_000);
    clock.mockRestore();
    vi.unstubAllGlobals();
  });

  it('keeps the schedule in time order and announces only new events by other people', () => {
    const ev = (id: number, uid: string, at: number): HouseEvent => ({
      id,
      uid,
      name: uid === 'me' ? 'ฉัน' : 'แพรว',
      game: 'pokdeng',
      at,
      note: '',
      rsvp: {},
    });
    const { h, ws } = open();
    ws.receive({ v: 1, t: 'event', event: ev(1, 'ux', 500) });
    ws.receive({ v: 1, t: 'event', event: ev(2, 'me', 100) });
    ws.receive({ v: 1, t: 'event', event: { ...ev(1, 'ux', 50), note: 'เลื่อน' } });
    expect(h.events.value.map((e) => [e.id, e.at])).toEqual([
      [1, 50],
      [2, 100],
    ]);
    expect(h.notices.value.map((n) => n.text)).toEqual(['แพรว นัดวงใหม่']);
    expect(h.notices.value[0]?.target).toEqual({ k: 'events', id: 1 });
    ws.receive({ v: 1, t: 'event.del', id: 1 });
    expect(h.events.value.map((e) => e.id)).toEqual([2]);
  });

  it('opens the promoted occurrence from the bell and removes erased members from cached queues', () => {
    const { h, ws } = open();
    const event: HouseEvent = {
      id: 28,
      uid: 'host',
      name: 'แพรว',
      game: 'meeting',
      at: Date.now() + 60000,
      note: '',
      capacity: 1,
      rsvp: { host: 'yes' },
      waiting: ['gone', 'me'],
      series: { id: 27, week: 2, weeks: 2 },
    };
    ws.receive({ v: 1, t: 'event', event });
    ws.receive({ v: 1, t: 'purge', uid: 'gone' });
    expect(h.events.value[0]?.waiting).toEqual(['me']);
    ws.receive({ v: 1, t: 'event', event: { ...event, rsvp: { me: 'yes' }, waiting: [] } });
    expect(h.notices.value).toHaveLength(1);
    expect(loadNotices(h.id, 'me')[0]?.target).toEqual({ k: 'events', id: 28 });
  });

  it('takes the list of tables as it is sent', () => {
    const { h, ws } = open();
    const tables = [{ id: 'pok-1', game: 'pokdeng', name: 'วงหลัก' }] as never;
    ws.receive({ v: 1, t: 'tables', tables });
    expect(h.tables.value).toEqual(tables);
  });
});

describe('HouseSession: loans and errors', () => {
  it('announces something that happened to one of my loans', () => {
    const { h, ws } = open();
    const got: unknown[] = [];
    h.onLoan = (n) => got.push(n);
    ws.receive({ v: 1, t: 'loan', ev: 'repay', id: 'L1', uid: 'ux', name: 'ต้น', amount: 100, left: 200 });
    expect(h.notices.value[0]?.text).toBe('ต้น คืน 100 ชิป เหลืออีก 200');
    expect(got).toEqual([{ ev: 'repay', id: 'L1', uid: 'ux', name: 'ต้น', amount: 100, left: 200 }]);
  });

  it('keeps the last error and hands each kind to the screen that words it', () => {
    const { h, ws } = open();
    const pokes: unknown[] = [];
    const own: unknown[] = [];
    h.onPokeError = (code, reason) => pokes.push([code, reason]);
    h.onOwnError = (code, reason) => own.push([code, reason]);
    ws.receive({ v: 1, t: 'error', code: 'poke_wait', reason: '12' });
    ws.receive({ v: 1, t: 'error', code: 'no_target' });
    ws.receive({ v: 1, t: 'error', code: 'room_taken' });
    ws.receive({ v: 1, t: 'error', code: 'knock_wait', reason: '30' });
    ws.receive({ v: 1, t: 'error', code: 'rate_limited' });
    expect(pokes).toEqual([
      ['poke_wait', '12'],
      ['no_target', undefined],
    ]);
    expect(own).toEqual([
      ['room_taken', undefined],
      ['knock_wait', '30'],
    ]);
    expect(h.lastError.value).toBe('rate_limited');
  });

  it('forgets my meeting-room knock when the house says to wait or the room is not locked', () => {
    const { h, ws } = open();
    for (const code of ['mt_knock_wait', 'mt_not_locked']) {
      ws.receive({ v: 1, t: 'mt.reply', result: 'busy', name: 'แพรว' });
      expect(h.meetKnocked.value).not.toBeNull();
      ws.receive({ v: 1, t: 'error', code });
      expect(h.meetKnocked.value).toBeNull();
    }
  });
});

describe('HouseSession: sending and asking', () => {
  it('sends nothing while the socket is not open, and an ask then answers null at once', async () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    expect(h.open).toBe(false);
    h.send({ t: 'say', text: 'x' });
    h.sendMove({ x: 1, y: 2, dir: 'down' });
    expect(ws.sent).toEqual([]);
    expect(await h.ask<'items'>({ t: 'items', kind: 'file' } as never)).toBeNull();
  });

  it('sends my moves as a small binary frame', () => {
    const { h, ws } = open();
    h.sendMove({ x: 120, y: 64, dir: 'left' });
    const frame = ws.sent.at(-1) as Uint8Array;
    expect(frame).toBeInstanceOf(Uint8Array);
    expect(decodeMove(frame)).toEqual({ x: 120, y: 64, dir: 'left' });
  });

  it('gives up on an ask that gets no answer, and a late answer goes nowhere', async () => {
    const { h, ws, sent } = open();
    const a = h.ask<'search'>({ t: 'search', q: 'นัด' });
    const { req } = sent().at(-1) as { req: number };
    vi.advanceTimersByTime(15_000);
    expect(await a).toBeNull();
    expect(() => ws.receive({ v: 1, t: 'search', req, q: 'นัด', hits: [], more: false })).not.toThrow();
  });

  it('answers numbered file lists to their caller', async () => {
    const { h, ws, sent } = open();
    const a = h.ask<'items'>({ t: 'items', kind: 'file' } as never);
    const { req } = sent().at(-1) as { req: number };
    ws.receive({ v: 1, t: 'items', req, items: [], more: true });
    expect((await a)?.more).toBe(true);
  });

  it('a jump to a message that never answers resolves false after a while', async () => {
    const { h } = open();
    const found = h.loadAround('room:0', 77);
    vi.advanceTimersByTime(15_000);
    expect(await found).toBe(false);
  });

  it('closing stops for good', () => {
    const { h, ws } = open();
    h.close();
    expect(h.status.value).toBe('closed');
    expect(ws.readyState).toBe(FakeWebSocket.CLOSED);
    h.wake(60_000);
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});

describe('HouseSession: the activity feed', () => {
  const item = (type: 'mention' | 'reply' | 'rx', extra: object = {}) => ({
    id: 7,
    type,
    ch: 0,
    msg: { id: 2, uid: uidOf(2), name: 'แพรว', text: 'ดู <@me> กับ <@someone>', at: 2 },
    actor: uidOf(2),
    at: 2,
    read: false,
    ...extra,
  });

  it('toasts a mention or reply with the names of the people in the text, but not a reaction', () => {
    const { ws } = open();
    ws.receive({ v: 1, t: 'act', items: [], unread: 1, fresh: [item('mention')] });
    expect(toasts.value.at(-1)?.text).toBe('แพรว กล่าวถึงคุณ: ดู @คุณ กับ @สมาชิก');
    ws.receive({ v: 1, t: 'act', items: [], unread: 1, fresh: [item('reply', { with: uidOf(3) })] });
    expect(toasts.value.at(-1)?.text).toMatch(/^แพรว ตอบในเธรดที่คุณติดตาม: /);
    const n = toasts.value.length;
    ws.receive({ v: 1, t: 'act', items: [], unread: 1, fresh: [item('rx', { emoji: '❤️' })] });
    expect(toasts.value).toHaveLength(n);
  });

  it('names someone who is not here from the message, and says "someone" when it is not theirs', () => {
    const { h, ws } = open();
    const away = (actor: string, uid: string) => ({
      ...item('rx', { emoji: '👍', actor }),
      msg: { id: 2, uid, name: 'ต้น', text: 'x', at: 2 },
    });
    ws.receive({ v: 1, t: 'act', items: [], unread: 1, fresh: [away('gone', 'gone')] });
    expect(h.notices.value[0]?.text).toBe('ต้น 👍 ข้อความของคุณ');
    ws.receive({ v: 1, t: 'act', items: [], unread: 1, fresh: [away('gone', 'me')] });
    expect(h.notices.value[0]?.text).toBe('มีคน 👍 ข้อความของคุณ');
  });

  it('does not toast what is already on screen', () => {
    const { h, ws } = open();
    h.chatOpen = true;
    h.viewing = 'room:0';
    ws.receive({ v: 1, t: 'act', items: [], unread: 1, fresh: [item('mention')] });
    expect(toasts.value).toEqual([]);
    expect(h.notices.value[0]?.text).toBe('แพรว กล่าวถึงคุณ');
  });
});

describe('cars', () => {
  it('keeps who sits where, follows a driven car, and tells the driver when the house refused a move', () => {
    const { h, ws } = open();
    ws.receive(welcome({ cars: [{ id: 5, seats: [2, null] }] }));
    expect(h.cars.value.get(5)?.seats).toEqual([2, null]);
    ws.receive({ v: 1, t: 'car.at', id: 5, x: 10, y: 20, turn: 1 });
    expect(h.cars.value.get(5)?.at).toEqual({ x: 10, y: 20, turn: 1 });
    expect(h.carBack.value).toBeNull();
    // a car nobody sits in is forgotten; a report about it is ignored
    ws.receive({ v: 1, t: 'car.seats', id: 5, seats: [null, null] });
    ws.receive({ v: 1, t: 'car.at', id: 5, x: 1, y: 2, turn: 0 });
    expect(h.cars.value.size).toBe(0);
    ws.receive({ v: 1, t: 'car.seats', id: 6, seats: [1, null] });
    ws.receive({ v: 1, t: 'car.at', id: 6, x: 3, y: 4, turn: 2 });
    expect(h.carBack.value).toEqual({ id: 6, x: 3, y: 4, turn: 2 });
  });
});

describe('areas', () => {
  const veg: Area = { id: 1, name: 'สวนผัก', icon: 'sprout', size: 's', door: 's', floor: 'grass', kind: 'empty' };
  const garden = areaZone(1);
  const mine = { id: 1_000_000_001, item: 'amp', x: 16, y: 32, by: 'me', at: 1 };
  const home = { id: 7, item: 'sofa', x: 200, y: 200, by: 'me', at: 1 };
  const enter = (
    id: number,
    decor: Decor[],
    at: Extract<SpaceServerMsg, { t: 'area.in' }>['at'] = [],
  ): SpaceServerMsg => ({ v: 1, t: 'area.in', id, decor, at });
  const inGarden = () => {
    const o = open({ areas: [veg], decor: [home] });
    o.ws.receive(enter(1, [mine]));
    return o;
  };
  /** The line drops and comes back; the house answers with this. */
  const again = (ws: FakeWebSocket, extra: Parameters<typeof welcome>[0]) => {
    ws.close(1006);
    vi.advanceTimersByTime(2000);
    const next = FakeWebSocket.instances.at(-1)!;
    next.open();
    next.receive(welcome(extra));
    return { ws: next, sent: next.sent.filter((s) => s !== 'ping').map((s) => JSON.parse(String(s))) };
  };

  it('keeps the list of areas, and on arriving in one takes its furniture and where people stand there', () => {
    const { h, ws } = open({ decor: [home] });
    ws.receive({ v: 1, t: 'areas', areas: [veg], gone: [], home: 'บ้านริมคลอง' });
    expect(h.areas.value).toEqual([veg]);
    expect(h.homeName.value).toBe('บ้านริมคลอง');
    ws.receive(enter(1, [mine], [{ sid: 2, x: 40, y: 50, dir: 'up' }]));
    expect(h.area.value).toBe(1);
    expect(h.decor.value).toEqual([mine]);
    expect(h.ents.get(2)).toMatchObject({ x: 40, y: 50, tx: 40, ty: 50, dir: 'up' });
    // what is asked for from afar is kept beside it
    ws.receive({ v: 1, t: 'area.look', id: 2, decor: [home] });
    expect(h.areaLooks.value).toEqual({ 2: [home] });
    ws.receive(enter(0, [home]));
    expect(h.decor.value).toEqual([home]);
    // the area I am in is deleted: back in the house
    ws.receive(enter(1, [mine]));
    ws.receive({ v: 1, t: 'areas', areas: [], gone: [], home: '' });
    expect([h.area.value, h.decor.value]).toEqual([0, [home]]);
  });

  it('keeps the furniture of the house and of the area apart, wherever I am', () => {
    const { h, ws } = inGarden();
    // someone at home moves the sofa and puts a lamp beside it: nothing of it shows here
    const moved = { ...home, x: 216 };
    const lamp = { ...home, id: 8, item: 'lamp' };
    ws.receive({ v: 1, t: 'decor', decor: moved });
    ws.receive({ v: 1, t: 'decor.batch', decor: [lamp], gone: [] });
    expect(h.decor.value).toEqual([mine]);
    expect(h.homeDecor.value).toEqual([moved, lamp]);
    // and a piece of the area is no piece of the house
    const second = { ...mine, id: mine.id + 1 };
    ws.receive({ v: 1, t: 'decor', decor: second });
    ws.receive({ v: 1, t: 'decor.gone', id: mine.id });
    expect(h.decor.value).toEqual([second]);
    expect(h.homeDecor.value).toEqual([moved, lamp]);
    // an empty change changes nothing
    ws.receive({ v: 1, t: 'decor.batch', decor: [], gone: [] });
    expect(h.decor.value).toEqual([second]);
  });

  it('asks the house before it goes, and stays when it is not let in or hears nothing', async () => {
    const { h, ws, sent } = open({ areas: [veg] });
    expect(await h.goArea(0)).toBe(true);
    expect(sent()).toEqual([]);

    let there = h.goArea(1);
    expect(sent()).toEqual([{ v: 1, t: 'area.go', id: 1 }]);
    ws.receive(enter(1, [mine]));
    expect(await there).toBe(true);

    // it was deleted a moment ago
    there = h.goArea(0);
    ws.receive({ v: 1, t: 'error', code: 'no_area' });
    expect(await there).toBe(false);
    expect(h.area.value).toBe(1);

    // no answer at all
    there = h.goArea(0);
    await vi.advanceTimersByTimeAsync(6000);
    expect(await there).toBe(false);

    // the line drops while I wait, and asking without a line is refused at once
    there = h.goArea(0);
    ws.close(1006);
    expect(await there).toBe(false);
    expect(await h.goArea(0)).toBe(false);
  });

  it('is still in the area after a reconnect, unless it was deleted meanwhile', async () => {
    const { h, ws } = inGarden();
    // the house takes a new connection for somebody at home, so I ask to be let in again
    const back = again(ws, { areas: [veg], decor: [home] });
    expect(h.area.value).toBe(1);
    expect(back.sent).toContainEqual({ v: 1, t: 'area.go', id: 1 });
    const fresh = { ...mine, x: 48 };
    back.ws.receive(enter(1, [fresh]));
    expect([h.area.value, h.decor.value]).toEqual([1, [fresh]]);

    // refused this time: it is gone, and I am at home
    const refused = again(back.ws, { areas: [veg], decor: [home] });
    refused.ws.receive({ v: 1, t: 'error', code: 'no_area' });
    await vi.advanceTimersByTimeAsync(0);
    expect([h.area.value, h.decor.value]).toEqual([0, [home]]);

    // the list already says so
    refused.ws.receive(enter(1, [mine]));
    const gone = again(refused.ws, { areas: [], decor: [home] });
    expect([h.area.value, h.decor.value]).toEqual([0, [home]]);
    expect(gone.sent.filter((m) => m.t === 'area.go')).toEqual([]);
  });

  it('shows someone who crossed to another map from their first step there, without gliding across it', () => {
    const { h, ws } = open({ areas: [veg] });
    const e = h.ents.get(2)!;
    // another room of the same map: nothing special
    ws.receive({ v: 1, t: 'state', sid: 2, zone: 'whisper' });
    expect(e.landing).toBeFalsy();
    ws.receive({ v: 1, t: 'state', sid: 2, zone: garden });
    expect(e.landing).toBeGreaterThan(performance.now());
    ws.receive(encodeRelay(2, { x: 300, y: 40, dir: 'down' }).buffer);
    expect(e).toMatchObject({ x: 300, y: 40, tx: 300, ty: 40, landing: 0 });
    // from here on they walk as everybody does
    ws.receive(encodeRelay(2, { x: 316, y: 40, dir: 'right' }).buffer);
    expect(e).toMatchObject({ x: 300, tx: 316 });
  });

  it('notes on a message where its writer was, when that was not my map', () => {
    const { h, ws } = inGarden();
    ws.receive({ v: 1, t: 'chat', msg: msg(1, uidOf(2)) });
    expect(h.chatArea.get(1)).toBe('ในบ้าน');
    ws.receive({ v: 1, t: 'areas', areas: [veg], gone: [], home: 'บ้านริมคลอง' });
    ws.receive({ v: 1, t: 'chat', msg: msg(2, uidOf(2)) });
    expect(h.chatArea.get(2)).toBe('บ้านริมคลอง');
    ws.receive({ v: 1, t: 'state', sid: 2, zone: garden });
    ws.receive({ v: 1, t: 'chat', msg: msg(3, uidOf(2)) });
    expect(h.chatArea.has(3)).toBe(false);
    ws.receive(enter(0, [home]));
    ws.receive({ v: 1, t: 'chat', msg: msg(4, uidOf(2)) });
    expect(h.chatArea.get(4)).toBe('สวนผัก');
  });
});
