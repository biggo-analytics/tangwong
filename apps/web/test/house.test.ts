import { meetApply, meetInitial, meetView } from '@tangwong/meeting';
import {
  decodeTable,
  encodeEmoteRelay,
  encodeMoveBatch,
  encodePenRelay,
  encodeRelay,
  encodeThrowRelay,
  OP_PEN,
  OP_TABLE,
  type PeerInfo,
  type SpaceServerMsg,
} from '@tangwong/protocol';
import { DEFAULT_FEED } from '@tangwong/protocol/team';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceId, fightExtraOf, HouseSession, takeOverNext } from '../src/lib/house';
import { pollWhileVisible } from '../src/lib/poll';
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
  label: '',
  ring: 112,
  pair: 0,
  pose: '',
  carry: '',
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
  it('has the chips asked for when the house says they changed, and polled only without a house that says so', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const ask = vi.fn(async () => {});
    const stop = pollWhileVisible(ask, 30_000);
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    /** How often it was asked, after a minute with an answered ping. */
    const minute = async () => {
      for (let i = 0; i < 3; i++) {
        await vi.advanceTimersByTimeAsync(20_000);
        ws.receive('pong');
      }
      return ask.mock.calls.length;
    };
    // an older server says nothing of it
    ws.receive(welcome);
    expect(await minute()).toBe(3);
    ws.receive({ ...welcome, chips: true });
    expect(await minute()).toBe(4);
    expect(await minute()).toBe(4);
    ws.receive({ v: 1, t: 'chips' });
    expect(ask).toHaveBeenCalledTimes(5);
    expect(await minute()).toBe(6);
    expect(await minute()).toBe(6);
    h.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ask).toHaveBeenCalledTimes(8);
    stop();
    hidden.mockRestore();
  });

  it('limits transcript pages to the active room and sorts by speech time instead of request completion', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    h.loadTranscript('meet');
    expect(h.speechEnabled.value).toBe(false);
    ws.receive({ ...welcome, speech: true });
    h.loadTranscript('meet');
    const row = { at: Date.now(), id: 4, name: 'ต้น', text: 'ทดสอบ', uid: 'me' };
    const day = 86_400_000;
    ws.receive({ t: 'mt.transcript', v: 1, msgs: [row, { ...row, id: 1, at: row.at - 90 * day }], more: true });
    expect(h.moreTranscript.value).toBe(true);
    ws.receive({ t: 'mt.speech', v: 1, msg: { ...row, id: 5, at: row.at - 200 } });
    ws.receive({ t: 'mt.speech', v: 1, zone: 'rm1', msg: { ...row, id: 11 } });
    expect(h.transcript.value.map((m) => m.id)).toEqual([5, 4]);
    h.loadTranscript();
    expect(JSON.parse(ws.sent.at(-1) as string)).toMatchObject({ t: 'mt.transcript.sync', before: 4, room: 'meet' });
    ws.receive({
      t: 'mt.transcript',
      v: 1,
      msgs: [
        { ...row, id: 3, at: row.at - 2 * day },
        { ...row, id: 2, at: row.at - 90 * day + 1 },
      ],
      older: true,
    });
    expect(h.transcript.value.map((m) => m.id)).toEqual([2, 3, 5, 4]);
    vi.advanceTimersByTime(25_000);
    expect(h.transcript.value.map((m) => m.id)).toEqual([3, 5, 4]);
    expect(h.moreTranscript.value).toBe(false);
    ws.receive({ v: 1, t: 'purge', uid: 'me' });
    expect(h.transcript.value).toEqual([]);
    h.clearMeetingContent();
    ws.receive({ t: 'mt.speech', v: 1, msg: row });
    expect(h.transcript.value).toEqual([]);
    h.close();
  });
  it('sends audio by default, sends text in device mode, and retries only the same clip', async () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive({ ...welcome, speech: true });
    h.loadTranscript('meet');
    const controller = new AbortController();
    const send = vi.fn().mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', send);
    expect(h.speechMode.value).toBe('cloud');
    const bytes = new ArrayBuffer(3200);
    const req = h.submitSpeech('meet', 1, bytes, controller.signal, Date.now());
    await vi.advanceTimersByTimeAsync(500);
    await req;
    expect(send).toHaveBeenCalledTimes(2);
    const prev = send.mock.calls[0]![1];
    expect(prev.body).toBe(bytes);
    expect(prev.headers['X-Meeting-ASR']).toBe('gpu-v1');
    expect(send.mock.calls[1]![1].headers['X-Meeting-ASR']).toBe('gpu-v1');
    expect(send.mock.calls[1]![1].headers['X-Meeting-Clip']).toBe(prev.headers['X-Meeting-Clip']);
    h.setSpeechMode('local');
    await h.submitSpeech('meet', 1, 'งาน', controller.signal, Date.now());
    expect(send.mock.calls[2]![1].body).toBe(JSON.stringify({ text: 'งาน' }));
    expect(send.mock.calls[2]![1].headers).not.toHaveProperty('X-Meeting-ASR');
    send.mockResolvedValueOnce({ ok: false, status: 409 });
    await expect(h.submitSpeech('meet', 1, bytes, controller.signal, Date.now())).rejects.toThrow('speech_quota');
    send.mockResolvedValueOnce({ ok: false, status: 403 });
    await expect(h.submitSpeech('meet', 1, 'งาน', controller.signal, Date.now())).rejects.toThrow('speech_failed');
    h.clearMeetingContent();
    await expect(h.submitSpeech('meet', 1, bytes, controller.signal, Date.now())).rejects.toThrow('speech_closed');
    h.setSpeechMode('cloud');
    h.close();
  });
  it('keeps the private journal distinct from displayed badges and resets both on older welcomes', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    expect(h.journal.value).toBeUndefined();
    ws.receive({ ...welcome, journal: {}, memberBadges: { other: 'kind' } });
    expect(h.journal.value).toEqual({});
    expect(h.memberBadges.value).toEqual({ other: 'kind' });
    ws.receive({ v: 1, t: 'journal', journal: { kind: { days: 1, last: 4 } }, notice: 'received' });
    expect(h.notices.value[0]?.text).toContain('คำขอบคุณ');
    ws.receive({ v: 1, t: 'journal', journal: { earned: { first: 5, thanks: 5 }, lastThanks: 5 }, notice: 'sent' });
    expect(h.notices.value[0]?.text).toContain('เข็มกลัดใหม่');
    expect(h.journal.value).toMatchObject({ lastThanks: 5 });
    ws.receive({ v: 1, t: 'journal.pin', uid: 'me', badge: 'first' });
    expect(h.memberBadges.value).toEqual({ other: 'kind', me: 'first' });
    ws.receive({ v: 1, t: 'journal.pin', uid: 'me', badge: null });
    expect(h.memberBadges.value).toEqual({ other: 'kind' });
    ws.receive({ v: 1, t: 'purge', uid: 'other' });
    expect(h.memberBadges.value).toEqual({});
    ws.receive({ ...welcome, journal: {}, memberBadges: { other: 'host' } });
    ws.receive(welcome);
    expect(h.journal.value).toBeUndefined();
    expect(h.memberBadges.value).toEqual({});
    h.close();
  });
  it('keeps the leave badge and notices, counts them in the bell and replaces a card in place', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    // the badge is asked for when the house opens
    expect(ws.sent.some((m) => typeof m === 'string' && m.includes('"op":"badge"'))).toBe(true);
    ws.receive({ v: 1, t: 'lv.badge', on: true, wait: 2, news: 1 });
    expect(h.lvBadge.value).toMatchObject({ on: true, wait: 2, news: 1 });
    // leave somebody wants taken back waits for an answer too
    ws.receive({ v: 1, t: 'lv.badge', on: true, wait: 2, news: 1, undo: 1 });
    expect(h.lvBadge.value.wait).toBe(3);
    // one request with everything about it, and the members I may file for
    const req = { id: 5, uid: 'other', name: 'มด', type: 1, status: 'wait' };
    ws.receive({ v: 1, t: 'lv.req', req, log: [], way: [], files: [] });
    expect(h.lvReq.value).toMatchObject({ req: { id: 5 }, log: [] });
    ws.receive({ v: 1, t: 'lv.people', rows: [{ uid: 'other', file: true }] });
    expect(h.lvPeople.value).toEqual([{ uid: 'other', file: true }]);
    const item = { id: 1, kind: 'wait', req: 5, actor: 'มด', text: 'มด ขอลา', at: 1, read: false };
    ws.receive({ v: 1, t: 'lv.notices', items: [item], unread: 1 });
    expect(h.lvNotices.value.items).toHaveLength(1);
    expect(h.unseen.value).toBeGreaterThanOrEqual(1);
    ws.receive({ v: 1, t: 'lv.notices', items: [{ ...item, read: true }], unread: 0 });
    // a card of a room that is not loaded is ignored; error codes of leave are kept apart
    ws.receive({
      v: 1,
      t: 'lv.card',
      msg: { id: 9, ch: 3, uid: 'sys:leave', name: 'ลางาน', text: 'x', at: 1, lv: { id: 5, status: 'ok' } },
    });
    expect(h.roomChat.value[3]).toBeUndefined();
    ws.receive({ v: 1, t: 'error', code: 'lv_balance' });
    expect(h.lvError.value?.code).toBe('lv_balance');
    h.close();
  });

  it('keeps what the calendar says and gives each answer to the one who asked', async () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    const asks = () =>
      ws.sent.flatMap((m) => {
        const msg = typeof m === 'string' && m !== 'ping' ? JSON.parse(m) : {};
        return msg.t === 'cal' ? [msg] : [];
      });
    // what the bell has to say is asked for when the house opens
    expect(asks()).toEqual([{ v: 1, t: 'cal', req: 0, action: { op: 'notices' } }]);
    const item = { id: 1, kind: 'new', item: 7, text: 'มด ชวนคุณ ประชุมทีม', at: 1, read: false };
    const before = h.unseen.value;
    ws.receive({ v: 1, t: 'cal.notices', items: [item], unread: 1 });
    expect(h.calNotices.value.items).toEqual([item]);
    expect(h.unseen.value).toBe(before + 1);
    ws.receive({ v: 1, t: 'cal.moved' });
    expect(h.calMoved.value).toBe(1);
    // who is on leave comes by itself: every list of it is the whole of it (ADR 0058)
    const days = [{ day: '2027-01-04', away: [{ uid: 'mod' }] }];
    ws.receive({ v: 1, t: 'cal.off', days });
    expect(h.offDays.value).toEqual(days);
    ws.receive({ v: 1, t: 'cal.off', days: [] });
    expect(h.offDays.value).toEqual([]);
    // the answers may come in another order than the questions
    const first = h.ask<'cal'>({ t: 'cal', action: { op: 'open', id: 7 } });
    const second = h.ask<'cal'>({ t: 'cal', action: { op: 'open', id: 8 } });
    const [a, b] = asks()
      .slice(1)
      .map((m) => m.req);
    ws.receive({ v: 1, t: 'cal', req: b, is: 'no', no: 'gone' });
    ws.receive({ v: 1, t: 'cal', req: a, is: 'done', id: 7 });
    expect(await first).toMatchObject({ is: 'done', id: 7 });
    expect(await second).toMatchObject({ is: 'no', no: 'gone' });
    h.close();
    // without a line there is nothing to wait for
    expect(await h.ask<'cal'>({ t: 'cal', action: { op: 'notices' } })).toBeNull();
  });

  it('tells the map of every message the house sends (its idle frame loop looks at once), but not of a pong', () => {
    const h = new HouseSession('abcdefghij', 'me');
    let told = 0;
    h.onTraffic = () => told++;
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    expect(told).toBe(1);
    ws.receive('pong');
    expect(told).toBe(1);
    ws.receive(encodeRelay(2, { x: 120, y: 100, dir: 'left' }).buffer);
    expect(told).toBe(2);
    expect(h.peer(2)).toMatchObject({ tx: 120, ty: 100 });
  });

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

    // action items and task boards: what may be chosen, where the sent ones are, and when to ask again
    const boards = [{ id: 1, name: 'ทดสอบ', lists: [], members: [] }];
    ws.receive({ v: 1, t: 'mt.targets', boards: [], zone: 'rm3' });
    expect(h.meetTargets.value).toBeNull();
    ws.receive({ v: 1, t: 'mt.targets', boards });
    expect(h.meetTargets.value).toEqual(boards);
    const link = { item: 1, board: 1, card: 2, boardName: 'ทดสอบ', listName: 'รอทำ' };
    ws.receive({ v: 1, t: 'mt.links', links: [link] });
    expect(h.meetLinks.value).toEqual({ zone: 'meet', links: [link] });
    ws.receive({ v: 1, t: 'mt.links', links: [], zone: 'rm3' });
    expect(h.meetLinks.value).toEqual({ zone: 'rm3', links: [] });
    ws.receive({ v: 1, t: 'mt.links.stale' });
    expect(h.meetStale.value).toBe(1);
    // the assistant has something new for the board: only that, and for which room
    expect(h.meetPlanned.value).toBeNull();
    ws.receive({ v: 1, t: 'mt.plan' });
    ws.receive({ v: 1, t: 'mt.plan', zone: 'rm3' });
    expect(h.meetPlanned.value).toEqual({ zone: 'rm3', n: 2 });

    // the meeting chat: history, live messages, unread count and erasure
    const msg = (id: number, uid: string, text: string) => ({ id, uid, name: uid, text, at: id });
    ws.receive({ v: 1, t: 'mt.chats', msgs: [msg(1, 'ux', 'เริ่มกันเลย')] });
    ws.receive({ v: 1, t: 'mt.chat', msg: msg(2, 'ux', 'แชร์จอให้ดูนะ') });
    ws.receive({ v: 1, t: 'mt.chat', msg: msg(3, 'me', 'โอเค') });
    expect(h.meetChat.value.map((c) => c.text)).toEqual(['เริ่มกันเลย', 'แชร์จอให้ดูนะ', 'โอเค']);
    expect(h.meetUnread.value).toBe(1);
    // an older page goes in front, a newer message does not trim anything (nothing is capped)
    ws.receive({ v: 1, t: 'mt.chats', msgs: [msg(0, 'ux', 'ก่อนหน้านั้น')], older: true, more: false });
    expect(h.meetChat.value.map((c) => c.text)).toEqual(['ก่อนหน้านั้น', 'เริ่มกันเลย', 'แชร์จอให้ดูนะ', 'โอเค']);
    expect(h.meetChatMore.value).toBe(false);
    ws.receive({ v: 1, t: 'purge', uid: 'ux' });
    expect(h.meetChat.value.map((c) => c.text)).toEqual(['โอเค']);

    const emotes: string[] = [];
    h.onEmote = (_sid, e) => emotes.push(e);
    ws.receive({ v: 1, t: 'emote', sid: 2, e: 'clap' });
    expect(emotes).toEqual(['clap']);
  });

  it('shows a GitHub card in the meeting chat, replaces it in place without an unread count, and keeps the room feed settings', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    const card = (state: 'run' | 'bad', lines?: string[]) => ({
      id: 5,
      uid: 'sys:github',
      name: 'GitHub',
      text: 'CI',
      at: 5,
      card: { kind: 'ci' as const, state, ref: 'ci:1', title: 'CI', links: [], ...(lines ? { lines } : {}) },
    });
    ws.receive({ v: 1, t: 'mt.chat.card', msg: card('run') });
    ws.receive({ v: 1, t: 'mt.chat', msg: { id: 6, uid: 'ux', name: 'ux', text: 'ดูแล้ว', at: 6 } });
    ws.receive({ v: 1, t: 'mt.chat.card', msg: card('bad', ['a.spec']) });
    expect(h.meetChat.value.map((c) => [c.id, c.card?.state ?? 'text'])).toEqual([
      [5, 'bad'],
      [6, 'text'],
    ]);
    expect(h.meetUnread.value).toBe(1);
    ws.receive({ v: 1, t: 'mt.feed', on: true, cfg: DEFAULT_FEED, level: 'fail', admin: false });
    expect(h.feeds.value.meet).toMatchObject({ on: true, level: 'fail', admin: false, member: true });
    ws.receive({ v: 1, t: 'feed.notice', zone: 'meet', ref: 'ci:1', title: 'CI ล้ม · PR #3' });
    expect(h.notices.value[0]?.text).toBe('CI ล้ม · PR #3');
  });

  it('keeps each built meeting room apart: its state, board, chat, knocks and pass are its own', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    const a = meetView(meetInitial(), 0);
    ws.receive({ ...welcome, meets: { rm3: a } });
    expect(Object.keys(h.meets.value)).toEqual(['rm3']);
    expect(h.viewOf('rm3')).toBe(h.meets.value.rm3);
    expect(h.viewOf('meet')).toBe(h.meet.value);
    expect(h.viewOf('rm9')).toBeNull();

    // a room's state arrives as mt.room and leaves the built-in room alone; a locked room tells who locked it
    const lock = { by: { uid: 'ux', name: 'แพรว' }, at: 5 };
    const before = h.meet.value;
    ws.receive({ v: 1, t: 'mt.room', zone: 'rm3', meet: { ...a, locked: lock } });
    expect(h.viewOf('rm3')?.locked).toEqual(lock);
    expect(h.meet.value).toBe(before);

    // a standup someone else starts in a room is announced
    const ctx = { now: 1000, rng: { int: () => 0 }, inRoom: true, staff: false };
    const r = meetApply(
      meetInitial(),
      { t: 'start', by: { uid: 'ux', name: 'แพรว' }, present: [], shuffle: false, secs: 90 },
      ctx,
    );
    if (!r.ok) throw new Error(r.code);
    ws.receive({ v: 1, t: 'mt.room', zone: 'rm3', meet: meetView(r.state, 1000) });
    expect(h.notices.value[0]?.text).toBe('แพรว เริ่ม Daily standup ในห้องประชุม');

    // only what is for the room I am in is shown: board and chat of another room are ignored
    const st = { c: 0, w: 2, e: false, p: [1, 2, 3, 4] };
    h.meetAt.value = 'rm3';
    ws.receive({ v: 1, t: 'mt.stroke', stroke: st, zone: 'rm3' });
    ws.receive({ v: 1, t: 'mt.stroke', stroke: st });
    ws.receive({ v: 1, t: 'mt.stroke', stroke: st, zone: 'rm4' });
    expect(h.meetStrokes).toHaveLength(1);
    const msg = (id: number, text: string) => ({ id, uid: 'ux', name: 'แพรว', text, at: id });
    ws.receive({ v: 1, t: 'mt.chat', msg: msg(1, 'ห้องสาม'), zone: 'rm3' });
    ws.receive({ v: 1, t: 'mt.chat', msg: msg(2, 'ห้องเดิม') });
    expect(h.meetChat.value.map((c) => c.text)).toEqual(['ห้องสาม']);

    // meeting messages without a room go to the room I am in; the built-in room needs no name
    ws.sent.length = 0;
    h.send({ t: 'mt.chat', text: 'สวัสดี' });
    h.send({ t: 'mt.knock', room: 'meet' });
    h.meetChatMore.value = true;
    h.onMeetStroke = vi.fn();
    h.meetAt.value = 'meet';
    // No stale material on the board or in the recap before the new room synchronizes.
    expect(h.meetChat.value).toEqual([]);
    expect(h.meetChatMore.value).toBe(false);
    expect(h.meetUnread.value).toBe(0);
    expect(h.onMeetStroke).toHaveBeenCalledWith(null);
    ws.receive({ v: 1, t: 'mt.chats', zone: 'rm3', msgs: [msg(3, 'แผนผังเดิม')], more: true });
    ws.receive({ v: 1, t: 'mt.strokes', zone: 'rm3', strokes: [st] });
    expect(h.meetChat.value).toEqual([]);
    expect(h.meetChatMore.value).toBe(false);
    expect(h.meetStrokes).toEqual([]);
    h.send({ t: 'mt.chat', text: 'ห้องเดิม' });
    expect(ws.sent.map((x) => JSON.parse(String(x)))).toEqual([
      { v: 1, t: 'mt.chat', text: 'สวัสดี', room: 'rm3' },
      { v: 1, t: 'mt.knock', room: 'meet' },
      { v: 1, t: 'mt.chat', text: 'ห้องเดิม' },
    ]);

    // knocks and passes are per room
    ws.receive({ v: 1, t: 'mt.knock', from: 7, name: 'บอย', zone: 'rm3' });
    ws.receive({ v: 1, t: 'mt.knock', from: 7, name: 'บอย' });
    expect(h.meetKnocks.value.map((k) => k.zone)).toEqual(['rm3', 'meet']);
    ws.receive({ v: 1, t: 'mt.knock.end', from: 7, zone: 'rm3' });
    expect(h.meetKnocks.value.map((k) => k.zone)).toEqual(['meet']);
    ws.receive({ v: 1, t: 'mt.reply', result: 'allow', name: 'แพรว', ms: 60_000, zone: 'rm3' });
    expect(h.meetKnocked.value).toMatchObject({ result: 'allow', zone: 'rm3' });
    expect(h.hasMeetPass('rm3')).toBe(true);
    expect(h.hasMeetPass('meet')).toBe(false);
    ws.receive({ v: 1, t: 'mt.pass', ms: 30_000 });
    expect(h.hasMeetPass('meet')).toBe(true);
    // the room opening takes its pass away, and the other room's pass stays
    ws.receive({ v: 1, t: 'mt.room', zone: 'rm3', meet: a });
    expect(h.hasMeetPass('rm3')).toBe(false);
    expect(h.hasMeetPass('meet')).toBe(true);
    // refused at a locked room: the pass goes and the room is named
    const denied: string[] = [];
    h.onMeetDenied = (z) => denied.push(z);
    ws.receive({ v: 1, t: 'mt.denied', zone: 'rm3' });
    ws.receive({ v: 1, t: 'mt.denied' });
    expect(denied).toEqual(['rm3', 'meet']);
    expect(h.hasMeetPass('meet')).toBe(false);
  });

  it('keeps the room builder layout, hides and brings back furniture in batches, and reports refusals', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    expect(h.layout.value).toMatchObject({ land: [], rooms: [], corridors: [] });
    const layout = {
      ver: 3,
      land: [{ id: 1, x: -8, y: 0, w: 8, h: 8 }],
      rooms: [{ id: 1, name: 'ห้องทดลอง', x: -8, y: 0, w: 8, h: 8, floor: 0, wall: 0 }],
      corridors: [],
    };
    const seen: (string | undefined)[] = [];
    h.onLayout = (m) => seen.push(m.did);
    ws.receive({ v: 1, t: 'layout', layout, did: 'room', room: 1 });
    expect(h.layout.value).toEqual(layout);
    expect(seen).toEqual(['room']);
    const d = (id: number) => ({ id, item: 'lamp-1', x: -100, y: 40, by: 'u', at: 1 });
    ws.receive({ v: 1, t: 'decor', decor: d(1) });
    ws.receive({ v: 1, t: 'decor', decor: d(2) });
    ws.receive({ v: 1, t: 'decor.batch', decor: [], gone: [1, 2] });
    expect(h.decor.value).toEqual([]);
    ws.receive({ v: 1, t: 'decor.batch', decor: [d(2), d(1)], gone: [] });
    expect(h.decor.value.map((x) => x.id)).toEqual([1, 2]);
    const why: string[] = [];
    h.onLayoutError = (r) => why.push(r);
    ws.receive({ v: 1, t: 'error', code: 'layout_invalid', reason: 'overlap' });
    ws.receive({ v: 1, t: 'error', code: 'not_allowed' });
    expect(why).toEqual(['overlap']);
    // reconnecting sends the whole layout again (and an old server sends none)
    ws.receive({ ...welcome, layout });
    expect(h.layout.value.rooms).toHaveLength(1);
    ws.receive(welcome);
    expect(h.layout.value.rooms).toEqual([]);
  });

  it('keeps messages to the people nearby apart from the house chat, in this tab only', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    ws.receive({
      v: 1,
      t: 'chat',
      msg: { id: -5, uid: 'x', name: 'x', text: 'ใกล้ๆ', scope: 'near', at: 1, to: ['me', 'y'] },
    });
    expect(h.nearChat.value.map((m) => m.text)).toEqual(['ใกล้ๆ']);
    expect(h.nearChat.value[0]?.to).toEqual(['me', 'y']);
    expect(h.chat.value).toHaveLength(0);
    expect(h.unread.value).toBe(0);
  });

  it('forgets a member who erased their data from the near chat, and clears it when removed', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    const near = (id: number, uid: string, to: string[]) =>
      ws.receive({ v: 1, t: 'chat', msg: { id, uid, name: uid, text: uid, scope: 'near', at: 1, to } });
    near(-1, 'x', ['me', 'y']);
    near(-2, 'y', ['me', 'x']);
    ws.receive({ v: 1, t: 'purge', uid: 'x' });
    expect(h.nearChat.value.map((m) => m.uid)).toEqual(['y']);
    expect(h.nearChat.value[0]?.to).toEqual(['me']);
    ws.receive({ v: 1, t: 'kicked' });
    expect(h.nearChat.value).toEqual([]);
  });

  it('starts the near chat clean after a reconnect, since a purge could have been missed meanwhile', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    ws.receive({
      v: 1,
      t: 'chat',
      msg: { id: -1, uid: 'x', name: 'x', text: 'x', scope: 'near', at: 1, to: ['me'] },
    });
    expect(h.nearChat.value).toHaveLength(1);
    ws.close(1006);
    vi.advanceTimersByTime(2000);
    const ws2 = FakeWebSocket.instances[1]!;
    ws2.open();
    ws2.receive(welcome);
    expect(h.nearChat.value).toEqual([]);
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

  it('keeps a join out of the bell and its count while join notices are off, and still adds the person', () => {
    localStorage.clear();
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    h.setJoinNotices(false);
    ws.receive({ v: 1, t: 'join', peer: peer(3, 'บอย') });
    expect(h.roster.value).toHaveLength(2);
    expect(h.notices.value).toEqual([]);
    expect(h.unseen.value).toBe(0);
    h.setJoinNotices(true);
    ws.receive({ v: 1, t: 'join', peer: peer(4, 'ฝน') });
    expect(h.unseen.value).toBe(1);
    h.close();
    localStorage.clear();
  });

  it('builds state from the welcome and keeps it current', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    expect(ws.url).toMatch(/\/api\/houses\/abcdefghij\/ws\?tab=[A-Za-z0-9_-]+&dev=[A-Za-z0-9_-]+&bin=1&batch=1$/);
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
    ws.receive(encodeMoveBatch([frame, encodeRelay(3, { x: -10, y: 13, dir: 'up' })]).buffer);
    expect(h.ents.get(3)).toMatchObject({ tx: -10, ty: 13, dir: 'up', x: 100 });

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

describe('HouseSession one device per account', () => {
  const query = (ws: FakeWebSocket) => new URL(ws.url, 'http://x').searchParams;

  it('keeps a random device id in localStorage and sends it, tabs and reconnects alike', () => {
    localStorage.removeItem('tw-device');
    const id = deviceId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{8,40}$/);
    expect(deviceId()).toBe(id);
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    expect(query(FakeWebSocket.instances[0]!).get('dev')).toBe(id);
    expect(query(FakeWebSocket.instances[0]!).get('take')).toBeNull();
    FakeWebSocket.instances[0]!.open();
    FakeWebSocket.instances[0]!.close(1006);
    vi.advanceTimersByTime(2000);
    expect(query(FakeWebSocket.instances[1]!).get('dev')).toBe(id);
  });

  it('asks to take over once, after the person chose to', () => {
    takeOverNext('abcdefghij');
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    expect(query(FakeWebSocket.instances[0]!).get('take')).toBe('1');
    FakeWebSocket.instances[0]!.open();
    FakeWebSocket.instances[0]!.close(1006);
    vi.advanceTimersByTime(2000);
    expect(query(FakeWebSocket.instances[1]!).get('take')).toBeNull();
  });

  it('stops for good when refused (busy) or let go (displaced), and wake does not reconnect', () => {
    for (const [t, code] of [
      ['busy', 4009],
      ['displaced', 4010],
    ] as const) {
      FakeWebSocket.instances.length = 0;
      const h = new HouseSession('abcdefghij', 'me');
      h.connect();
      FakeWebSocket.instances[0]!.open();
      FakeWebSocket.instances[0]!.receive({ v: 1, t });
      FakeWebSocket.instances[0]!.close(code);
      vi.advanceTimersByTime(60_000);
      h.wake(60_000);
      expect(h.status.value).toBe(t);
      expect(FakeWebSocket.instances).toHaveLength(1);
    }
  });

  it('a close code alone is enough', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    FakeWebSocket.instances[0]!.open();
    FakeWebSocket.instances[0]!.close(4010);
    expect(h.status.value).toBe('displaced');
  });
});

describe('HouseSession taken over', () => {
  it('knows whether the other side is a tab of this device or another device', () => {
    for (const [t, by] of [
      ['busy', 'tab'],
      ['displaced', 'tab'],
      ['displaced', undefined],
    ] as const) {
      FakeWebSocket.instances.length = 0;
      const h = new HouseSession('abcdefghij', 'me');
      h.connect();
      FakeWebSocket.instances[0]!.open();
      FakeWebSocket.instances[0]!.receive({ v: 1, t, ...(by ? { by } : {}) });
      expect(h.status.value).toBe(t);
      expect(h.otherTab).toBe(by === 'tab');
    }
  });
});

describe('HouseSession keep-alive and tab id', () => {
  const tabOf = (ws: FakeWebSocket) => new URL(ws.url, 'http://x').searchParams.get('tab');

  it('puts one tab id on the socket URL and keeps it across reconnects', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const first = FakeWebSocket.instances[0]!;
    expect(tabOf(first)).toMatch(/^[A-Za-z0-9_-]{8,40}$/);
    first.open();
    first.close(1006);
    vi.advanceTimersByTime(2000);
    const second = FakeWebSocket.instances[1]!;
    expect(tabOf(second)).toBe(tabOf(first));
    // a wake after a long absence opens a fresh socket with the same id too
    second.open();
    h.wake(60_000);
    expect(tabOf(FakeWebSocket.instances[2]!)).toBe(tabOf(first));
    // a new session object in the same tab (a reload of the page state) keeps it as well
    const again = new HouseSession('abcdefghij', 'me');
    again.connect();
    expect(tabOf(FakeWebSocket.instances[3]!)).toBe(tabOf(first));
  });

  it('replaces a silently dead socket only after several unanswered heartbeats', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    vi.advanceTimersByTime(100_000);
    expect(h.open).toBe(true);
    ws.receive('pong');
    vi.advanceTimersByTime(100_000);
    expect(h.open).toBe(true);
    vi.advanceTimersByTime(25_000);
    expect(h.status.value).toBe('retrying');
    expect(ws.readyState).toBe(FakeWebSocket.CLOSED);
    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    h.close();
  });

  it('pings on an interval while open, stops after close, and ignores the pong', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    const pings = () => ws.sent.filter((m) => m === 'ping').length;
    expect(pings()).toBe(1);
    vi.advanceTimersByTime(25_000);
    expect(pings()).toBe(2);
    vi.advanceTimersByTime(50_000);
    expect(pings()).toBe(4);
    expect(() => ws.receive('pong')).not.toThrow();
    expect(h.roster.value.map((p) => p.sid)).toEqual([2]);
    ws.close(4003);
    vi.advanceTimersByTime(100_000);
    expect(pings()).toBe(4);
  });
});

describe('HouseSession coming back to the tab', () => {
  it('keeps an open socket on a computer however long the tab was hidden, but starts fresh on a phone', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    FakeWebSocket.instances[0]!.open();
    // a computer: the hidden tab kept running, so the open socket is alive (a fresh one would drop the music)
    h.wake(10 * 60_000, false);
    expect(FakeWebSocket.instances).toHaveLength(1);
    // a short absence on a phone keeps it too
    h.wake(5_000, true);
    expect(FakeWebSocket.instances).toHaveLength(1);
    // a long absence on a phone: the socket may be silently dead, so a new one
    h.wake(60_000, true);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(FakeWebSocket.instances[0]!.readyState).toBe(FakeWebSocket.CLOSED);
  });

  it('reconnects at once on a computer when the socket is gone', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    FakeWebSocket.instances[0]!.close(1006);
    h.wake(60_000, false);
    expect(FakeWebSocket.instances).toHaveLength(2);
  });
});

describe('HouseSession history paging', () => {
  const m = (id: number) => ({ id, uid: 'ux', name: 'ต้น', text: `m${id}`, scope: 'all' as const, at: id });
  const open = () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    const first = Array.from({ length: 60 }, (_, i) => m(101 + i));
    ws.receive({ ...welcome, chat: first } as SpaceServerMsg);
    return { h, ws };
  };

  it('knows a full first page means older messages exist, and prepends older pages without duplicates', () => {
    const { h, ws } = open();
    expect(h.histMeta.value['room:0']).toEqual({ older: true, newer: false, loading: false });
    h.loadOlder('room:0');
    expect(h.histMeta.value['room:0']?.loading).toBe(true);
    expect(JSON.parse(String(ws.sent.at(-1)))).toMatchObject({ t: 'hist', ch: 0, before: 101 });
    // a second request while one is on its way is not sent
    const n = ws.sent.length;
    h.loadOlder('room:0');
    expect(ws.sent.length).toBe(n);
    ws.receive({ v: 1, t: 'hist', ch: 0, mode: 'before', msgs: [m(100), m(101)], before: false, after: true });
    expect(h.chat.value.map((c) => c.id).slice(0, 3)).toEqual([100, 101, 102]);
    expect(h.chat.value).toHaveLength(61);
    expect(h.histMeta.value['room:0']).toMatchObject({ older: false, loading: false });
  });

  it('a jump into the past replaces the page and holds back live messages until it is back at the end', async () => {
    const { h, ws } = open();
    const found = h.loadAround('room:0', 5);
    expect(JSON.parse(String(ws.sent.at(-1)))).toMatchObject({ t: 'hist', ch: 0, around: 5 });
    ws.receive({
      v: 1,
      t: 'hist',
      ch: 0,
      mode: 'around',
      msgs: [m(4), m(5), m(6)],
      before: true,
      after: true,
      found: true,
    });
    expect(await found).toBe(true);
    expect(h.chat.value.map((c) => c.id)).toEqual([4, 5, 6]);
    expect(h.histMeta.value['room:0']).toEqual({ older: true, newer: true, loading: false });
    ws.receive({ v: 1, t: 'chat', msg: m(200) });
    expect(h.chat.value.map((c) => c.id)).toEqual([4, 5, 6]);
    h.loadNewer('room:0');
    expect(JSON.parse(String(ws.sent.at(-1)))).toMatchObject({ t: 'hist', after: 6 });
    ws.receive({ v: 1, t: 'hist', ch: 0, mode: 'latest', msgs: [m(199), m(200)], before: true, after: false });
    expect(h.chat.value.map((c) => c.id)).toEqual([199, 200]);
    expect(h.histMeta.value['room:0']?.newer).toBe(false);
    ws.receive({ v: 1, t: 'chat', msg: m(201) });
    expect(h.chat.value.at(-1)?.id).toBe(201);
  });

  it('a jump to a message that is gone resolves false and keeps what was loaded', async () => {
    const { h, ws } = open();
    const found = h.loadAround('room:0', 9);
    ws.receive({ v: 1, t: 'hist', ch: 0, mode: 'around', msgs: [], before: false, after: false, found: false });
    expect(await found).toBe(false);
    expect(h.chat.value).toHaveLength(60);
  });

  it('answers to numbered asks reach only their caller', async () => {
    const { h, ws } = open();
    const a = h.ask<'search'>({ t: 'search', q: 'ประชุม' });
    const sent = JSON.parse(String(ws.sent.at(-1))) as { req: number };
    ws.receive({ v: 1, t: 'search', req: sent.req + 50, q: 'x', hits: [], more: false });
    ws.receive({ v: 1, t: 'search', req: sent.req, q: 'ประชุม', hits: [], more: false });
    expect((await a)?.q).toBe('ประชุม');
  });
  it('loads work only on demand and scopes an invalidation to a visible subscriber', async () => {
    const { h, ws } = open();
    const count = ws.sent.length;
    ws.receive({ v: 1, t: 'work.changed' });
    expect(ws.sent).toHaveLength(count);
    const change = vi.fn();
    h.workChanges.add(change);
    const reply = h.ask<'work'>({ t: 'work', action: { kind: 'list' } });
    const msg = JSON.parse(String(ws.sent.at(-1)));
    expect(msg.action).toEqual({ kind: 'list' });
    ws.receive({ v: 1, t: 'work.changed', id: 'a' });
    expect(change).toHaveBeenCalledWith('a');
    ws.receive({ v: 1, t: 'work', req: msg.req, items: [] });
    expect((await reply)?.items).toEqual([]);
  });
});

describe('HouseSession threads and activity', () => {
  const m = (id: number, extra: object = {}) => ({
    id,
    uid: 'ux',
    name: 'ต้น',
    text: `m${id}`,
    scope: 'all' as const,
    at: id,
    ...extra,
  });
  const open = () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive({ ...welcome, chat: [m(1), m(2)] } as SpaceServerMsg);
    return { h, ws };
  };
  it('keeps replies in their thread, away from the room list and its unread count', () => {
    const { h, ws } = open();
    ws.receive({ v: 1, t: 'thr', ch: 0, parent: 1, root: m(1), msgs: [], th: undefined });
    ws.receive({ v: 1, t: 'chat', msg: m(3, { parent: 1 }) });
    expect(h.chat.value.map((x) => x.id)).toEqual([1, 2]);
    expect(h.roomUnread.value[0] ?? 0).toBe(0);
    expect(h.threadStore.value['room:0:1']?.msgs.map((x) => x.id)).toEqual([3]);
    // a reply also sent to the room shows in both
    ws.receive({ v: 1, t: 'chat', msg: m(4, { parent: 1, also: true }) });
    expect(h.chat.value.map((x) => x.id)).toEqual([1, 2, 4]);
    expect(h.threadStore.value['room:0:1']?.msgs.map((x) => x.id)).toEqual([3, 4]);
    // the summary lands on the parent, in the list and in the open thread
    ws.receive({ v: 1, t: 'thr.sum', ch: 0, parent: 1, th: { n: 2, last: 4, by: ['ux'] } });
    expect(h.chat.value[0]?.th?.n).toBe(2);
    expect(h.threadStore.value['room:0:1']?.root?.th?.n).toBe(2);
    // a reaction on a reply shows inside the thread; deleting the parent closes it
    ws.receive({ v: 1, t: 'msg.rx', ch: 0, id: 3, rx: { '👍': ['me'] } });
    expect(h.threadStore.value['room:0:1']?.msgs[0]?.rx).toEqual({ '👍': ['me'] });
    ws.receive({ v: 1, t: 'msg.gone', ch: 0, id: 1 });
    expect(h.threadStore.value['room:0:1']).toBeUndefined();
  });
  it('keeps a GitHub card of a chat room as one line, replaces it in place, and never counts it unread', () => {
    const { h, ws } = open();
    ws.receive({ v: 1, t: 'ch', channel: { id: 4, name: 'dev', members: ['me'], by: 'me', at: 1, open: true } });
    const card = (state: 'run' | 'bad') => ({
      id: 9,
      uid: 'sys:github',
      name: 'GitHub',
      text: 'CI',
      scope: 'all' as const,
      at: 5,
      ch: 4,
      gh: { repo: 'acme/web', card: { kind: 'ci' as const, state, ref: 'ci:1', title: 'CI', links: [] } },
    });
    ws.receive({ v: 1, t: 'chat', msg: card('run') });
    ws.receive({ v: 1, t: 'gh.card', msg: card('bad') });
    expect(h.roomChat.value[4]?.map((m) => [m.id, m.gh?.card.state])).toEqual([[9, 'bad']]);
    expect(h.roomUnread.value[4] ?? 0).toBe(0);
    // a card for a message this screen never loaded is not invented
    ws.receive({ v: 1, t: 'gh.card', msg: { ...card('bad'), id: 10 } });
    expect(h.roomChat.value[4]).toHaveLength(1);
    ws.receive({
      v: 1,
      t: 'gh.state',
      state: { repos: [{ repo: 'acme/web', rooms: 1 }], canConnect: true },
    });
    expect(h.gh.value?.repos[0]?.repo).toBe('acme/web');
    ws.receive({
      v: 1,
      t: 'gh.meet',
      meet: { room: 'meet', chs: [4], rooms: [{ ch: 4, name: 'dev' }], admin: true },
    });
    expect(h.ghMeet.value.meet?.chs).toEqual([4]);
  });
  it('holds the followed threads and the feed, and counts them as unread', () => {
    const { h, ws } = open();
    ws.receive({
      v: 1,
      t: 'threads',
      items: [
        { ch: 0, parent: { id: 1, uid: 'ux', name: 'ต้น', text: 'x', at: 1 }, th: { n: 2, last: 5, by: [] }, unread: 2 },
      ],
    });
    expect(h.unread.value).toBe(2);
    const item = {
      id: 7,
      type: 'mention' as const,
      ch: 0,
      msg: { id: 2, uid: 'ux', name: 'ต้น', text: 'ดู <@me>', at: 2 },
      actor: 'ux',
      at: 2,
      read: false,
    };
    ws.receive({ v: 1, t: 'act', items: [item], unread: 1, fresh: [item] });
    expect(h.act.value.unread).toBe(1);
    expect(h.unread.value).toBe(3);
    expect(h.notices.value[0]?.text).toContain('กล่าวถึงคุณ');
    ws.receive({ v: 1, t: 'act', items: [{ ...item, read: true }], unread: 0 });
    expect(h.unread.value).toBe(2);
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

describe('binary frames', () => {
  const buf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

  it('sends pen, throw and emote as bytes only after the server said it understands them', () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    // before the welcome (or from an older server that does not say bin) everything is JSON
    h.send({ t: 'emote', e: 'wave' });
    ws.receive(welcome);
    h.send({ t: 'pen', at: 2, id: 1, c: [1, 2] });
    expect(ws.sent.filter((x) => typeof x !== 'string' || x !== 'ping').every((x) => typeof x === 'string')).toBe(true);

    ws.receive({ ...welcome, bin: true });
    ws.sent.length = 0;
    h.send({ t: 'pen', at: 2, id: 1, c: [1, 2] });
    h.send({ t: 'throw', item: 'egg', to: 3 });
    h.send({ t: 'emote', e: 'fire' });
    h.send({ t: 'chat', text: 'hi', scope: 'all' } as never);
    expect(ws.sent.map((x) => typeof x)).toEqual(['object', 'object', 'object', 'string']);
    expect((ws.sent[0] as Uint8Array)[0]).toBe(OP_PEN);

    // a new connection starts back at JSON until its own welcome
    ws.close(1006);
    vi.advanceTimersByTime(20_000);
    const ws2 = FakeWebSocket.instances[1]!;
    ws2.open();
    h.send({ t: 'emote', e: 'wave' });
    expect(typeof ws2.sent.at(-1)).toBe('string');
  });

  it('reads binary throws, emotes and pen strokes like their JSON forms', () => {
    const h = new HouseSession('abcdefghij', 'me');
    const thrown: unknown[] = [];
    const emoted: unknown[] = [];
    const pens: unknown[] = [];
    h.onThrow = (...a) => thrown.push(a);
    h.onEmote = (...a) => emoted.push(a);
    h.penSubs.add((e) => pens.push(e));
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    ws.receive(buf(encodeThrowRelay({ from: 2, to: 1, item: 'slipper' })));
    ws.receive(buf(encodeEmoteRelay(2, 'clap')));
    ws.receive(buf(encodePenRelay(2, { at: 3, id: 9, c: [5, 6, 7, 8], keep: true, col: 4 })));
    expect(thrown).toEqual([[2, 1, 'slipper']]);
    expect(emoted).toEqual([[2, 'clap']]);
    expect(pens).toEqual([{ kind: 'stroke', sid: 2, at: 3, id: 9, c: [5, 6, 7, 8], end: false, keep: true, col: 4 }]);
  });

  it('the table connection sends game messages as table frames once its welcome says bin', () => {
    const t = new GameConnection<unknown, { t: string }>('abcdefghij', 'xo-1');
    t.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    t.send({ t: 'start' });
    expect(typeof ws.sent[0]).toBe('string');
    ws.receive({ v: 1, t: 'welcome', you: 'u', bin: true });
    t.send({ t: 'sit', seat: 1, extra: [1] } as never);
    expect((ws.sent[1] as Uint8Array)[0]).toBe(OP_TABLE);
    expect(decodeTable(ws.sent[1] as Uint8Array)).toEqual({ t: 'sit', seat: 1, extra: [1] });
  });
});

it('paginates a bounded download in capture order without mixing it into the live transcript', async () => {
  const h = new HouseSession('abcdefghij', 'me');
  h.connect();
  const ws = FakeWebSocket.instances[0]!;
  ws.open();
  ws.receive({ ...welcome, speech: true });
  h.loadTranscript('meet');
  h.liveCaptions.value = true;
  const until = Date.now();
  const from = until - 3000;
  const line = { id: 8, at: until, name: 'ต้น', uid: 'me', text: 'สด' };
  ws.receive({ v: 1, t: 'mt.speech', msg: line });
  expect(h.liveLine.value).toEqual(line);
  const progress = vi.fn();
  const get = () => JSON.parse(ws.sent.at(-1) as string);
  const run = () => h.downloadTranscript(from, until, new AbortController().signal, progress);
  const pending = run();
  expect(get()).toMatchObject({ room: 'meet', t: 'mt.transcript.sync', download: { from, until } });
  const token = get().download.token;
  ws.receive({ v: 1, t: 'mt.transcript', token, zone: 'rm2', msgs: [line] });
  ws.receive({ v: 1, t: 'mt.transcript', token, more: true, msgs: [{ ...line, id: 7, at: from }, line] });
  await vi.advanceTimersByTimeAsync(201);
  expect(get().before).toBe(7);
  expect(get().download.token).not.toBe(token);
  ws.receive({ v: 1, t: 'mt.transcript', token: get().download.token, msgs: [{ ...line, id: 6, at: from + 2000 }] });
  expect((await pending).map((r) => r.id)).toEqual([7, 6]);
  expect(h.transcript.value).toEqual([line]);
  expect(progress.mock.calls).toEqual([[1], [2]]);
  const purged = run();
  ws.receive({ v: 1, t: 'purge', uid: 'me' });
  await expect(purged).rejects.toThrow('speech_interrupted');
  expect(h.liveLine.value).toBeNull();
  const gone = run();
  h.clearMeetingContent();
  await expect(gone).rejects.toThrow('speech_interrupted');
  expect(h.liveCaptions.value).toBe(false);
  await expect(run()).rejects.toThrow('speech_closed');
  h.close();
});

it('keeps a stable clip ID across a lost response and an upstream timeout', async () => {
  const h = new HouseSession('abcdefghij', 'me');
  h.connect();
  const ws = FakeWebSocket.instances[0]!;
  ws.open();
  ws.receive({ ...welcome, speech: true });
  h.loadTranscript('meet');
  const send = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('lost response'))
    .mockResolvedValueOnce({ ok: false, status: 504 })
    .mockResolvedValueOnce({ ok: true });
  vi.stubGlobal('fetch', send);
  const pending = h.submitSpeech('meet', 1, new ArrayBuffer(3200), new AbortController().signal, Date.now());
  await vi.advanceTimersByTimeAsync(1500);
  await pending;
  expect(send).toHaveBeenCalledTimes(3);
  expect(new Set(send.mock.calls.map(([, req]) => req.headers['X-Meeting-Clip'])).size).toBe(1);
  h.close();
});

it('shows the rest after a guard expires without another peer event', () => {
  expect(fightExtraOf({ hp: 100, hurt: 0, down: 0, safe: 0, guard: 300 }, 500)).toMatchObject({
    guardUntil: 800,
    restUntil: 2800,
  });
  expect(fightExtraOf({ hp: 100, hurt: 0, down: 0, safe: 0, rest: 200 }, 500)).toMatchObject({
    guardUntil: 0,
    restUntil: 700,
  });
});

describe('HouseSession a blow in the air', () => {
  const view = (hp: number) => ({ hp, hurt: 1, down: 0, safe: 0 });
  const open = () => {
    const h = new HouseSession('abcdefghij', 'me');
    h.connect();
    const ws = FakeWebSocket.instances[0]!;
    ws.open();
    ws.receive(welcome);
    ws.receive({ v: 1, t: 'fight.peer', sid: 2, fighter: view(100) });
    return { h, ws };
  };
  const hit = (hp: number) => ({ v: 1, t: 'fight.hit', from: 1, to: 2, item: 'balloon', fighter: view(hp) }) as const;
  const hpOf = (s?: { hp: number }) => s?.hp;

  it('takes the latest state at once but shows the loss only when the thing arrives', () => {
    const { h, ws } = open();
    const felt = vi.fn();
    h.onFightHit = felt;
    h.fightHitDelay = () => 500;
    ws.receive(hit(80));
    expect(hpOf(h.ents.get(2)?.fight)).toBe(80);
    expect(hpOf(h.shownFight(2))).toBe(100);
    expect(felt).not.toHaveBeenCalled();
    vi.advanceTimersByTime(499);
    expect(hpOf(h.shownFight(2))).toBe(100);
    vi.advanceTimersByTime(2);
    expect(hpOf(h.shownFight(2))).toBe(80);
    expect(felt).toHaveBeenCalledTimes(1);
  });

  it('never writes an old state over a newer one that came while the blow was in the air', () => {
    const { h, ws } = open();
    h.fightHitDelay = () => 500;
    ws.receive(hit(80));
    vi.advanceTimersByTime(200);
    // a newer word from the house (another blow, 55) arrives before the first one lands
    ws.receive({ v: 1, t: 'fight.peer', sid: 2, fighter: view(55) });
    expect(hpOf(h.ents.get(2)?.fight)).toBe(55);
    expect(hpOf(h.shownFight(2))).toBe(100);
    vi.advanceTimersByTime(400);
    expect(hpOf(h.ents.get(2)?.fight)).toBe(55);
    expect(hpOf(h.shownFight(2))).toBe(55);
  });

  it('keeps the oldest bar for two blows in the air and a heal shows at once', () => {
    const { h, ws } = open();
    h.fightHitDelay = () => 400;
    ws.receive(hit(80));
    vi.advanceTimersByTime(100);
    ws.receive(hit(60));
    expect(hpOf(h.shownFight(2))).toBe(100);
    vi.advanceTimersByTime(399);
    expect(hpOf(h.shownFight(2))).toBe(100);
    vi.advanceTimersByTime(101);
    expect(hpOf(h.shownFight(2))).toBe(60);
    ws.receive(hit(40));
    ws.receive({ v: 1, t: 'fight.peer', sid: 2, fighter: view(100) });
    expect(hpOf(h.shownFight(2))).toBe(100);
  });

  it('shows a near blow at once', () => {
    const { h, ws } = open();
    ws.receive({ ...hit(90), item: 'bat' });
    expect(hpOf(h.shownFight(2))).toBe(90);
  });
});
