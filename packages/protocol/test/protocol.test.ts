import { pokdeng, tableMessageSchema } from '@tangwong/games';
import * as fc from 'fast-check';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  BOARD_NOTE_MAX,
  classifyLink,
  DESK_NOTE_MAX,
  DIRS,
  decodeMove,
  decodeRelay,
  encodeMove,
  encodeRelay,
  extractLinks,
  isEmoji,
  LookSchema,
  MAX_MESSAGE_BYTES,
  MAX_SPACE_MESSAGE_BYTES,
  NameSchema,
  parseMessage,
  SpaceClientSchema,
} from '../src/index';

/** Pok Deng's table messages: core table messages plus the game's own, in the `v` envelope. */
const TableClientSchema = tableMessageSchema(pokdeng.messages);

describe('JSON messages', () => {
  it('accepts valid table and space messages', () => {
    expect(parseMessage(TableClientSchema, '{"v":1,"t":"cut","at":17}')).toEqual({
      ok: true,
      msg: { v: 1, t: 'cut', at: 17 },
    });
    expect(parseMessage(TableClientSchema, '{"v":1,"t":"addBot","seat":4,"style":"hard"}').ok).toBe(true);
    const chat = parseMessage(SpaceClientSchema, '{"v":1,"t":"chat","text":"  สวัสดี  ","scope":"all"}');
    expect(chat.ok && chat.msg.t === 'chat' && chat.msg.text).toBe('สวัสดี');
    const state = {
      v: 1,
      t: 'state',
      zone: 'whisper',
      status: 'free',
      mic: true,
      cam: false,
      share: false,
      sit: false,
      lock: true,
      call: false,
    };
    expect(parseMessage(SpaceClientSchema, JSON.stringify(state)).ok).toBe(true);
    // pose and carry are optional (older clients) and checked when present
    const withPose = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ ...state, ...o }));
    expect(withPose({ pose: 'phone', carry: 'plant-small' }).ok).toBe(true);
    // ownStatus is optional (older clients do not send it, and then it is false) and must be a boolean
    const own = parseMessage(SpaceClientSchema, JSON.stringify(state));
    expect(own.ok && own.msg.t === 'state' && own.msg.ownStatus).toBe(false);
    expect(withPose({ ownStatus: true, status: 'work' }).ok).toBe(true);
    expect(withPose({ ownStatus: 'yes' }).ok).toBe(false);
    // mt.start: the picked order is optional (older clients) and a list of uids
    const mt = (o: object) =>
      parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, t: 'mt.start', shuffle: true, secs: 60, ...o })).ok;
    expect(mt({})).toBe(true);
    expect(mt({ first: ['u1', 'u2'] })).toBe(true);
    expect(mt({ first: [1] })).toBe(false);
    expect(mt({ first: Array.from({ length: 65 }, (_, i) => `u${i}`) })).toBe(false);
    expect(withPose({ pose: '', carry: '' }).ok).toBe(true);
    expect(withPose({ pose: 'punch' }).ok).toBe(false);
    expect(withPose({ carry: 'Bad Id!' }).ok).toBe(false);
    // what is held in a hand is optional too, and is an icon id
    expect(withPose({ hold: 'carrot' }).ok).toBe(true);
    expect(withPose({ pose: 'sip' }).ok).toBe(false);
    expect(withPose({ pose: 'grab' }).ok).toBe(false);
    expect(withPose({ grabbing: true }).ok).toBe(true);
    expect(withPose({ grabbing: 'yes' }).ok).toBe(false);
    expect(withPose({ hold: 'coffee', sipping: true }).ok).toBe(true);
    expect(withPose({ sipping: 'yes' }).ok).toBe(false);
    expect(withPose({ hold: '' }).ok).toBe(true);
    expect(withPose({ hold: 'Bad Id!' }).ok).toBe(false);
    expect(withPose({ hold: 'a'.repeat(25) }).ok).toBe(false);
    const parsed = withPose({});
    expect(parsed.ok && parsed.msg).toMatchObject({ pose: '', carry: '', hold: '', sipping: false, grabbing: false });
    const stroke = { v: 1, t: 'wb.stroke', stroke: { c: 1, w: 4, e: false, p: [0, 0, 500, 1000] } };
    expect(parseMessage(SpaceClientSchema, JSON.stringify(stroke)).ok).toBe(true);
    // the drawing palette has 24 colours; a colour past it is refused
    const colour = (c: number) => ({ v: 1, t: 'dg.stroke', stroke: { c, w: 4, e: false, p: [0, 0, 5, 5] } });
    expect(parseMessage(SpaceClientSchema, JSON.stringify(colour(23))).ok).toBe(true);
    expect(parseMessage(SpaceClientSchema, JSON.stringify(colour(24))).ok).toBe(false);
  });

  it('validates meeting room messages', () => {
    const ok = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o })).ok;
    expect(ok({ t: 'mt.start', shuffle: true, secs: 90 })).toBe(true);
    expect(ok({ t: 'mt.start', shuffle: true, secs: 45 })).toBe(false);
    for (const t of ['mt.next', 'mt.skip', 'mt.join', 'mt.end', 'mt.hands.clear', 'mt.wb.clear', 'mt.wb.sync'])
      expect(ok({ t })).toBe(true);
    // updates are several lines and may leave fields empty, but no other control characters
    expect(ok({ t: 'mt.update', yesterday: 'ทำ A\nทำ B', today: '', blockers: '' })).toBe(true);
    expect(ok({ t: 'mt.update', yesterday: 'a\u0007', today: '', blockers: '' })).toBe(false);
    expect(ok({ t: 'mt.update', yesterday: 'x'.repeat(301), today: '', blockers: '' })).toBe(false);
    expect(ok({ t: 'mt.add', list: 'todo', text: 'แก้บั๊ก', who: 'บอย' })).toBe(true);
    expect(ok({ t: 'mt.add', list: 'notes', text: 'แก้บั๊ก', who: '' })).toBe(false);
    expect(ok({ t: 'mt.add', list: 'agenda', text: ' ', who: '' })).toBe(false);
    expect(ok({ t: 'mt.done', id: 3, done: true })).toBe(true);
    expect(ok({ t: 'mt.del', id: 0 })).toBe(false);
    expect(ok({ t: 'mt.hand', up: true })).toBe(true);
    expect(ok({ t: 'mt.config', daily: '09:30', days: [1, 2, 3, 4, 5], turnSecs: 120 })).toBe(true);
    expect(ok({ t: 'mt.config', daily: '', days: [], turnSecs: 60 })).toBe(true);
    expect(ok({ t: 'mt.config', daily: '9:30', days: [], turnSecs: 60 })).toBe(false);
    expect(ok({ t: 'mt.config', daily: '09:30', days: [7], turnSecs: 60 })).toBe(false);
    expect(ok({ t: 'mt.stroke', stroke: { c: 0, w: 2, e: false, p: [1, 2] } })).toBe(true);
    expect(ok({ t: 'mt.chat', text: 'สวัสดีทุกคน' })).toBe(true);
    expect(ok({ t: 'mt.chat', text: '  ' })).toBe(false);
    expect(ok({ t: 'mt.chat', text: 'x'.repeat(501) })).toBe(false);
    expect(ok({ t: 'mt.chat.sync' })).toBe(true);
    // the lock on the door and knocking
    expect(ok({ t: 'mt.lock', on: true })).toBe(true);
    expect(ok({ t: 'mt.lock' })).toBe(false);
    expect(ok({ t: 'mt.knock' })).toBe(true);
    expect(ok({ t: 'mt.answer', sid: 4, allow: false })).toBe(true);
    expect(ok({ t: 'mt.answer', sid: 0, allow: true })).toBe(false);
    expect(ok({ t: 'mt.answer', sid: 4 })).toBe(false);
  });

  it('accepts WebRTC signals up to the house frame limit', () => {
    const sdp = `v=0\r\n${'a=x\r\n'.repeat(2000)}`;
    const msg = JSON.stringify({ v: 1, t: 'rtc', to: 3, data: { kind: 'sdp', type: 'offer', sdp } });
    expect(msg.length).toBeGreaterThan(MAX_MESSAGE_BYTES);
    expect(parseMessage(SpaceClientSchema, msg, MAX_SPACE_MESSAGE_BYTES).ok).toBe(true);
    expect(parseMessage(SpaceClientSchema, msg).ok).toBe(false);
    const ice = { v: 1, t: 'rtc', to: 3, data: { kind: 'ice', candidate: { candidate: 'candidate:1', sdpMid: '0' } } };
    expect(parseMessage(SpaceClientSchema, JSON.stringify(ice)).ok).toBe(true);
  });

  it('rejects wrong versions, unknown types, bad ranges, bad JSON, control characters and oversized frames', () => {
    expect(parseMessage(TableClientSchema, '{"v":2,"t":"draw"}').ok).toBe(false);
    expect(parseMessage(TableClientSchema, '{"v":1,"t":"hack"}').ok).toBe(false);
    expect(parseMessage(TableClientSchema, '{"v":1,"t":"cut","at":52}').ok).toBe(false);
    expect(parseMessage(TableClientSchema, '{"v":1,"t":"bet","amount":1.5}').ok).toBe(false);
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"chat","text":"   ","scope":"all"}').ok).toBe(false);
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"chat","text":"a\\u0000b","scope":"all"}').ok).toBe(false);
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"state","zone":"<script>"}').ok).toBe(false);
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"throw","item":"egg","to":0}').ok).toBe(false);
    const big = { v: 1, t: 'wb.stroke', stroke: { c: 1, w: 4, e: false, p: Array(402).fill(1) } };
    expect(parseMessage(SpaceClientSchema, JSON.stringify(big), MAX_SPACE_MESSAGE_BYTES).ok).toBe(false);
    expect(parseMessage(SpaceClientSchema, 'not json')).toEqual({ ok: false, error: 'bad_json' });
    expect(parseMessage(SpaceClientSchema, 'x'.repeat(MAX_MESSAGE_BYTES + 1))).toEqual({
      ok: false,
      error: 'too_large',
    });
  });
});

describe('profiles', () => {
  it('validates names and looks', () => {
    expect(v.safeParse(NameSchema, '  ต้น  ').output).toBe('ต้น');
    expect(v.safeParse(NameSchema, '').success).toBe(false);
    expect(v.safeParse(NameSchema, 'x'.repeat(25)).success).toBe(false);
    expect(v.safeParse(NameSchema, 'a\u0007').success).toBe(false);
    expect(v.safeParse(LookSchema, { skin: 0, hair: 7, style: 'bun', shirt: 11, pattern: 'flower' }).success).toBe(
      true,
    );
    expect(v.safeParse(LookSchema, { skin: 6, hair: 0, style: 'bun', shirt: 0, pattern: 'none' }).success).toBe(false);
  });
});

describe('binary movement', () => {
  it('round-trips moves and relays', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4095 }),
        fc.integer({ min: 0, max: 4095 }),
        fc.constantFrom(...DIRS),
        fc.integer({ min: 0, max: 65535 }),
        (x, y, dir, sid) => {
          expect(decodeMove(encodeMove({ x, y, dir }))).toEqual({ x, y, dir });
          expect(decodeRelay(encodeRelay(sid, { x, y, dir }))).toEqual({ sid, x, y, dir });
        },
      ),
    );
  });

  it('clamps out-of-range coordinates and rejects malformed frames', () => {
    expect(decodeMove(encodeMove({ x: 5, y: 99_999.6, dir: 'up' }))).toEqual({ x: 5, y: 4095, dir: 'up' });
    // negative positions (land left of / above the first house) use a signed frame and clamp at WORLD_MIN
    expect(decodeMove(encodeMove({ x: -20, y: 7, dir: 'up' }))).toEqual({ x: -20, y: 7, dir: 'up' });
    expect(decodeMove(encodeMove({ x: -99_999, y: -3, dir: 'left' }))).toEqual({ x: -1024, y: -3, dir: 'left' });
    expect(decodeRelay(encodeRelay(9, { x: -300, y: -40, dir: 'down' }))).toEqual({
      sid: 9,
      x: -300,
      y: -40,
      dir: 'down',
    });
    expect(decodeMove(new Uint8Array([2, 0, 0, 0, 0, 0]))).toBeNull();
    expect(decodeMove(new Uint8Array([1, 0, 0, 0, 0, 9]))).toBeNull();
    expect(decodeRelay(new Uint8Array([1, 0, 0, 0]))).toBeNull();
  });
});

describe('poke', () => {
  it('accepts poke and poke.reply with a target and rejects a missing or bad one', () => {
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"poke","to":3}').ok).toBe(true);
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"poke.reply","to":3}').ok).toBe(true);
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"poke"}').ok).toBe(false);
    expect(parseMessage(SpaceClientSchema, '{"v":1,"t":"poke","to":-1}').ok).toBe(false);
  });
});

describe('chat message actions', () => {
  it('accepts real emoji (flags, keycaps, skin tones, ZWJ) and nothing else as a reaction', () => {
    for (const ok of ['👍', '❤️', '🙏', '🙇‍♀️', '🇹🇭', '1️⃣', '👍🏽', '🥭', '👨‍👩‍👧']) expect(isEmoji(ok), ok).toBe(true);
    for (const bad of ['', 'a', '<b>', '👍x', '😀😀', '😀'.repeat(13), ' 👍']) expect(isEmoji(bad), bad).toBe(false);
    const msg = (emoji: string) =>
      parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, t: 'msg.rx', id: 3, emoji, on: true })).ok;
    expect(msg('🥭')).toBe(true);
    expect(msg('x')).toBe(false);
  });

  it('names a message by room or private peer and id', () => {
    const ok = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o })).ok;
    expect(ok({ t: 'msg.pin', id: 1, on: true })).toBe(true);
    expect(ok({ t: 'msg.save', ch: 4, id: 1, on: false })).toBe(true);
    expect(ok({ t: 'msg.unread', dm: 'u1', id: 9 })).toBe(true);
    expect(ok({ t: 'msg.del', id: 0 })).toBe(false);
    expect(ok({ t: 'msg.read' })).toBe(true);
  });

  it('schedules, edits and cancels a message to post later', () => {
    const ok = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o })).ok;
    expect(ok({ t: 'sched.add', text: 'เช้า', at: 1_800_000_000_000 })).toBe(true);
    expect(ok({ t: 'sched.add', dm: 'u1', text: 'เช้า', at: 1 })).toBe(true);
    expect(ok({ t: 'sched.add', text: '  ', at: 1 })).toBe(false);
    expect(ok({ t: 'sched.add', text: 'x' })).toBe(false);
    expect(ok({ t: 'sched.edit', id: 3, at: 5 })).toBe(true);
    expect(ok({ t: 'sched.edit', id: 0 })).toBe(false);
    expect(ok({ t: 'sched.cancel', id: 3 })).toBe(true);
  });
});

describe('history, files and search messages', () => {
  const ok = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o })).ok;
  it('validates page, items and search requests', () => {
    expect(ok({ t: 'hist' })).toBe(true);
    expect(ok({ t: 'hist', ch: 3, before: 10 })).toBe(true);
    expect(ok({ t: 'hist', dm: 'u1', around: 7 })).toBe(true);
    expect(ok({ t: 'hist', before: 0 })).toBe(false);
    expect(ok({ t: 'items', req: 1, kind: 'media', sort: 'new' })).toBe(true);
    expect(ok({ t: 'items', req: 1, kind: 'zip', sort: 'new' })).toBe(false);
    expect(ok({ t: 'search', req: 1, q: 'ประชุม' })).toBe(true);
    expect(ok({ t: 'search', req: 1, q: '   ' })).toBe(false);
    expect(ok({ t: 'search', req: 1, q: 'x'.repeat(81) })).toBe(false);
  });
  it('types links by where they point and extracts each once', () => {
    expect(classifyLink('https://docs.google.com/document/d/1/edit')).toBe('gdoc');
    expect(classifyLink('https://docs.google.com/spreadsheets/d/1')).toBe('gsheet');
    expect(classifyLink('https://docs.google.com/forms/d/1')).toBe('gform');
    expect(classifyLink('https://docs.google.com/presentation/d/1')).toBe('gslide');
    expect(classifyLink('https://www.figma.com/file/a')).toBe('figma');
    expect(classifyLink('https://youtu.be/abc')).toBe('youtube');
    expect(classifyLink('https://example.com')).toBe('link');
    expect(classifyLink('not a url')).toBe('link');
    const l = extractLinks('ดู https://www.example.com/a/b, และ https://www.example.com/a/b อีกที https://x.io');
    expect(l.map((i) => i.label)).toEqual(['example.com/a/b', 'x.io']);
  });
  it('trims sentence punctuation without changing the link path or query', () => {
    const url = 'https://example.com/a,b!c?lang=th';
    const links = extractLinks(`ดู (${url}).,!? หรือ ${url} แล้วไปที่ https://x.io/home`);
    expect(links.map((link) => link.url)).toEqual([url, 'https://x.io/home']);
  });
});

describe('threads, activity and long Markdown messages', () => {
  const ok = (o: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...o })).ok;
  it('takes several lines up to 4000 characters, with an optional thread parent', () => {
    expect(ok({ t: 'chat', text: 'บรรทัดหนึ่ง\nบรรทัดสอง\n```\ncode\n```', scope: 'all' })).toBe(true);
    expect(ok({ t: 'chat', text: 'ก'.repeat(4000), scope: 'all' })).toBe(true);
    expect(ok({ t: 'chat', text: 'ก'.repeat(4001), scope: 'all' })).toBe(false);
    expect(ok({ t: 'ch.add', name: 'คุย', members: [], open: true, about: 'ก'.repeat(120) })).toBe(true);
    expect(ok({ t: 'ch.add', name: 'คุย', members: [], open: true, about: 'ก'.repeat(121) })).toBe(false);
    expect(ok({ t: 'ch.browse' })).toBe(true);
    expect(ok({ t: 'ch.join', id: 3 })).toBe(true);
    expect(ok({ t: 'ch.leave', id: 0 })).toBe(false);
    expect(ok({ t: 'chat', text: 'ตอบ', scope: 'all', parent: 5, also: true })).toBe(true);
    expect(ok({ t: 'chat', text: 'ตอบ', scope: 'all', parent: 0 })).toBe(false);
    expect(ok({ t: 'dm', to: 'u1', text: 'ตอบ\nต่อ', parent: 9 })).toBe(true);
    expect(ok({ t: 'chat', text: 'a\u0000b', scope: 'all' })).toBe(false);
    expect(ok({ t: 'chat', text: '   ', scope: 'all' })).toBe(false);
  });
  it('validates thread and activity requests', () => {
    expect(ok({ t: 'thr', parent: 3 })).toBe(true);
    expect(ok({ t: 'thr', ch: 2, parent: 3 })).toBe(true);
    expect(ok({ t: 'thr', dm: 'u1' })).toBe(false);
    expect(ok({ t: 'thr.follow', parent: 3, on: true })).toBe(true);
    expect(ok({ t: 'thr.follow', parent: 3 })).toBe(false);
    expect(ok({ t: 'thr.read', dm: 'u1', parent: 3 })).toBe(true);
    expect(ok({ t: 'act.read' })).toBe(true);
  });
});

describe('desknote.pin', () => {
  it('takes a note id and on/off, and nothing else', () => {
    const ok = (m: unknown) => parseMessage(SpaceClientSchema, JSON.stringify(m)).ok;
    expect(ok({ v: 1, t: 'desknote.pin', id: 3, on: true })).toBe(true);
    expect(ok({ v: 1, t: 'desknote.pin', id: 3, on: false })).toBe(true);
    expect(ok({ v: 1, t: 'desknote.pin', id: 3 })).toBe(false);
    expect(ok({ v: 1, t: 'desknote.pin', id: 0, on: true })).toBe(false);
    expect(ok({ v: 1, t: 'desknote.pin', id: 3, on: 'yes' })).toBe(false);
  });
});

describe('board note text', () => {
  const note = (text: string) =>
    parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, t: 'note.add', text, color: 1 }));
  const stored = (text: string) => {
    const r = note(text);
    return r.ok && r.msg.t === 'note.add' ? r.msg.text : null;
  };

  it('keeps line breaks, turns \\r\\n into \\n and trims the ends', () => {
    expect(stored('  หนึ่ง\r\nสอง\n\nสาม\r  ')).toBe('หนึ่ง\nสอง\n\nสาม');
  });

  it('accepts exactly 500 characters and rejects 501', () => {
    expect(stored('ก'.repeat(BOARD_NOTE_MAX))).toHaveLength(BOARD_NOTE_MAX);
    expect(note('ก'.repeat(BOARD_NOTE_MAX + 1)).ok).toBe(false);
    // Count the stored text after trimming and normalizing every CRLF.
    const wrapped = 'ก\r\n'.repeat(249);
    expect(stored(` ${wrapped}กก `)).toHaveLength(BOARD_NOTE_MAX);
    expect(note(` ${wrapped}กกก `).ok).toBe(false);
  });

  it('reads blank text as empty (the server wants a picture then) and rejects control characters except the line break', () => {
    expect(stored('   \n  ')).toBe('');
    for (const c of ['\t', '\u0000', '\u0007', '\u001b', '\u007f', '\u0085']) expect(note(`a${c}b`).ok).toBe(false);
  });
});

describe('desk note text', () => {
  const desk = (text: string) =>
    parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, t: 'desknote.add', chair: 3, text }));
  const stored = (text: string) => {
    const r = desk(text);
    return r.ok && r.msg.t === 'desknote.add' ? r.msg.text : null;
  };

  it('keeps line breaks, turns \\r\\n into \\n and trims', () => {
    expect(stored(' หนึ่ง\r\nสอง\n\nสาม ')).toBe('หนึ่ง\nสอง\n\nสาม');
  });

  it('stays at DESK_NOTE_MAX and rejects other control characters and empty text', () => {
    expect(stored('ก'.repeat(DESK_NOTE_MAX))).toHaveLength(DESK_NOTE_MAX);
    expect(desk('ก'.repeat(DESK_NOTE_MAX + 1)).ok).toBe(false);
    expect(desk(' \n ').ok).toBe(false);
    for (const c of ['\t', '\u0000', '\u001b', '\u0085']) expect(desk(`a${c}b`).ok).toBe(false);
  });
});

describe('board note pictures and pins', () => {
  const ok = (m: object) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...m })).ok;
  const id = (n: number) => `f${String(n).padStart(15, 'a')}`;

  it('takes up to three picture ids, and an old message without any', () => {
    expect(ok({ t: 'note.add', text: 'a', color: 1 })).toBe(true);
    expect(ok({ t: 'note.add', text: 'a', color: 1, pics: [] })).toBe(true);
    expect(ok({ t: 'note.add', text: 'a', color: 1, pics: [id(1), id(2), id(3)] })).toBe(true);
    expect(ok({ t: 'note.add', text: 'a', color: 1, pics: [id(1), id(2), id(3), id(4)] })).toBe(false);
  });

  it('lets a note or a comment leave the text out when it carries a picture', () => {
    expect(ok({ t: 'note.add', color: 1, pics: [id(1)] })).toBe(true);
    expect(ok({ t: 'note.add', text: '', color: 1, pics: [id(1)] })).toBe(true);
    expect(ok({ t: 'note.comment.add', id: 3, pic: id(2) })).toBe(true);
    expect(ok({ t: 'note.comment.add', id: 3, text: '', pic: id(2), replyTo: 4 })).toBe(true);
    expect(ok({ t: 'note.comment.add', id: 3, text: 'a' })).toBe(true);
  });

  it('takes one comment picture, and only a file id', () => {
    expect(ok({ t: 'note.comment.add', id: 3, text: 'a', pic: '../x' })).toBe(false);
    expect(ok({ t: 'note.comment.add', id: 3, text: 'a', pic: [id(1)] })).toBe(false);
    expect(ok({ t: 'note.comment.add', id: 3, text: 'a', pic: 'f123' })).toBe(false);
  });

  it('rejects anything that is not a file id', () => {
    expect(ok({ t: 'note.add', text: 'a', color: 1, pics: ['../x'] })).toBe(false);
    expect(ok({ t: 'note.add', text: 'a', color: 1, pics: ['f123'] })).toBe(false);
    expect(ok({ t: 'note.add', text: 'a', color: 1, pics: [5] })).toBe(false);
    expect(ok({ t: 'note.add', text: 'a', color: 1, pics: 'f'.padEnd(16, 'a') })).toBe(false);
  });

  it('pins by id with a yes or no', () => {
    expect(ok({ t: 'note.pin', id: 3, on: true })).toBe(true);
    expect(ok({ t: 'note.pin', id: 3, on: false })).toBe(true);
    expect(ok({ t: 'note.pin', id: 3 })).toBe(false);
    expect(ok({ t: 'note.pin', id: 0, on: true })).toBe(false);
    expect(ok({ t: 'note.pin', id: 3, on: 'yes' })).toBe(false);
  });
});

describe('board note hearts and comments', () => {
  const ok = (m: unknown) => parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, ...(m as object) })).ok;
  it('takes a heart on a note id, on or off', () => {
    expect(ok({ t: 'note.heart', id: 3, on: true })).toBe(true);
    expect(ok({ t: 'note.heart', id: 3 })).toBe(false);
    expect(ok({ t: 'note.heart', id: 0, on: true })).toBe(false);
  });
  it('asks for a thread and deletes a comment by id', () => {
    expect(ok({ t: 'note.comments', id: 2 })).toBe(true);
    expect(ok({ t: 'note.comment.del', id: 2 })).toBe(true);
    expect(ok({ t: 'note.comment.del', id: 'x' })).toBe(false);
  });
  it('keeps multiline comments up to 300 characters and an optional replyTo', () => {
    const add = (text: string, extra: object = {}) =>
      parseMessage(SpaceClientSchema, JSON.stringify({ v: 1, t: 'note.comment.add', id: 1, text, ...extra }));
    const r = add('  หนึ่ง\r\nสอง  ');
    expect(r.ok && r.msg.t === 'note.comment.add' ? r.msg.text : null).toBe('หนึ่ง\nสอง');
    expect(add('ก'.repeat(300)).ok).toBe(true);
    expect(add('ก'.repeat(301)).ok).toBe(false);
    // blank is empty: allowed by the schema, and the server then wants a picture
    const blank = add('   ');
    expect(blank.ok && blank.msg.t === 'note.comment.add' ? blank.msg.text : null).toBe('');
    expect(add('a\u0007b').ok).toBe(false);
    expect(add('ตอบ', { replyTo: 4 }).ok).toBe(true);
    expect(add('ตอบ', { replyTo: 0 }).ok).toBe(false);
  });
});
