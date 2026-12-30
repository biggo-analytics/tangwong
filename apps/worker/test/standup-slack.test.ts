import { env, runInDurableObject } from 'cloudflare:test';
import { REPORT_AI_NOTE, REPORT_MARKS, STALE_STANDUP_MS, type Summary } from '@tangwong/meeting';
import { roomZone, type SpaceServerMsg, STANDUP_REVIEW_MAX, type StandupPreview } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { postStandup, slackRoute } from '../src/standup-slack';
import { api, type Client, connect, inviteAndJoin, newHouse, signup } from './helpers';

const route = { house: 'fakehouse1', room: 'rm2', channel: 'C0000000000', token: `xoxb-${crypto.randomUUID()}` };
const receipt = () => Response.json({ ok: true, ts: '100.123', channel: route.channel });
const clients: Client<SpaceServerMsg>[] = [];
afterEach(() => {
  for (const c of clients.splice(0)) c.ws.close();
  vi.restoreAllMocks();
});

it('requires an explicit single-house, single-room bot route', () => {
  for (const bad of [
    undefined,
    '{',
    'null',
    '{}',
    ...[{ house: '*' }, { room: '' }, { room: 'rm0' }, { channel: '@everyone' }, { token: 'invalid' }].map((r) =>
      JSON.stringify({ ...route, ...r }),
    ),
  ])
    expect(slackRoute(bad)).toBeUndefined();
  expect(slackRoute(JSON.stringify(route))).toEqual(route);
});

it('lays out title, people, marks, points and details, leaving reviewer text inert in blocks and notifications', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => receipt());
  const report = [
    'สรุปสแตนด์อัปรอบเย็น · 2 ม.ค. 2027 · 17:30–17:55 น. (เวลาไทย)',
    `${REPORT_AI_NOTE}\n⚠️ งานค้างหรือปัญหา · เมฆ\n🙋 ขอความช่วยเหลือ · เมฆ`,
    'ต้น <@U123>\n✅ ทำแล้ว\n• ตรวจระบบ — แก้ *หน้ารายงาน* :tada:\n• ส่งไฟล์ <https://other.invalid|ดู>',
    'เมฆ\n📋 รายการงาน\n• A & B — กำหนดส่ง 3 ม.ค. 2027\n  ปัญหา · <!channel>\n  ทำต่อ\n• ตรวจสิทธิ์\n🎉 จบ',
    'แก้โดยผู้ตรวจ',
  ].join('\n\n');
  expect(await postStandup(route, report)).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
  const body = JSON.parse(String(request.mock.calls[0]?.[1]?.body));
  expect(body).toMatchObject({
    mrkdwn: false,
    link_names: false,
    parse: 'none',
    unfurl_media: false,
    unfurl_links: false,
    text: report
      .replace('<@U123>', '&lt;@U123&gt;')
      .replace('<https://other.invalid|ดู>', '&lt;https://other.invalid|ดู&gt;')
      .replace('& B', '&amp; B')
      .replace('<!channel>', '&lt;!channel&gt;'),
  });
  const plain = (text: string) => ({ type: 'plain_text', text, emoji: false });
  const text = (text: string, bold = false) => ({ type: 'text', text, ...(bold && { style: { bold } }) });
  const emoji = (name: string) => ({ type: 'emoji', name });
  const line = (...elements: object[]) => ({ type: 'rich_text_section', elements });
  const list = (indent: number, ...elements: object[]) => ({
    type: 'rich_text_list',
    style: 'bullet',
    indent,
    elements,
  });
  expect(body.blocks).toEqual([
    { type: 'header', text: plain('สรุปสแตนด์อัปรอบเย็น · 2 ม.ค. 2027') },
    { type: 'context', elements: [plain(`17:30–17:55 น. (เวลาไทย) · ${REPORT_AI_NOTE}`)] },
    {
      type: 'rich_text',
      elements: [
        line(
          emoji('warning'),
          text(' งานค้างหรือปัญหา · เมฆ'),
          text('\n'),
          emoji('raising_hand'),
          text(' ขอความช่วยเหลือ · เมฆ'),
        ),
      ],
    },
    { type: 'divider' },
    {
      type: 'rich_text',
      elements: [
        line(text('ต้น <@U123>', true), text('\n'), emoji('white_check_mark'), text(' ทำแล้ว')),
        list(
          0,
          line(text('ตรวจระบบ', true), text(' แก้ *หน้ารายงาน* :tada:')),
          line(text('ส่งไฟล์ <https://other.invalid|ดู>')),
        ),
      ],
    },
    { type: 'divider' },
    {
      type: 'rich_text',
      elements: [
        line(text('เมฆ', true), text('\n'), emoji('clipboard'), text(' รายการงาน')),
        list(0, line(text('A & B', true), text(' กำหนดส่ง 3 ม.ค. 2027'))),
        list(1, line(text('ปัญหา · <!channel>')), line(text('ทำต่อ'))),
        list(0, line(text('ตรวจสิทธิ์'))),
        line(text('🎉 จบ')),
      ],
    },
    { type: 'section', text: plain('แก้โดยผู้ตรวจ') },
  ]);
});

it('knows the Slack name of every mark', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => receipt());
  const marks = Object.values(REPORT_MARKS);
  expect(await postStandup(route, marks.map((mark) => `${mark} หัวข้อ`).join('\n'))).toBe(true);
  const [block] = JSON.parse(String(request.mock.calls[0]?.[1]?.body)).blocks;
  const names = block.elements[0].elements.flatMap((e: { type: string; name?: string }) =>
    e.type === 'emoji' ? [e.name] : [],
  );
  expect(names).toEqual([
    'white_check_mark',
    'arrows_counterclockwise',
    'warning',
    'arrow_right',
    'raising_hand',
    'pushpin',
    'memo',
    'clipboard',
    'repeat',
    'studio_microphone',
  ]);
  expect(names).toHaveLength(marks.length);
});

it('starts no page with a line and no page part with a name, however long one person talks', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => receipt());
  const said = `✅ ทำแล้ว\n${`• ${'ตรวจ'.repeat(24)}\n`.repeat(80)}`;
  const report = ['สรุป', ...Array.from({ length: 5 }, (_, i) => `คนที่ ${i + 1}\n${said}`)].join('\n\n');
  expect(await postStandup(route, report)).toBe(true);
  const pages = request.mock.calls.map(([, opts]) => JSON.parse(String(opts?.body)).blocks);
  expect(pages.length).toBeGreaterThan(1);
  for (const blocks of pages) expect(blocks[0].type).not.toBe('divider');
  const blocks = pages.flat();
  const bold = JSON.stringify(blocks).match(/"text":"[^"]+","style":\{"bold":true\}/g);
  expect(bold).toEqual([1, 2, 3, 4, 5].map((n) => `"text":"คนที่ ${n}","style":{"bold":true}`));
  const words = JSON.stringify(blocks).match(/(?:ตรวจ){24}/g);
  expect(words).toHaveLength(400);
});

it('posts a page once more as plain text only when Slack refused its layout', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(scheduler, 'wait').mockResolvedValue(undefined);
  const refuse = (error: string) => async () => Response.json({ ok: false, error });
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => receipt());
  const sent = () => request.mock.calls.map(([, opts]) => JSON.parse(String(opts?.body)));
  const report = 'สรุป\n\nต้น\n✅ ทำแล้ว\n• ตรวจระบบ';
  for (const error of ['invalid_blocks', 'invalid_blocks_format', 'msg_blocks_too_long']) {
    request.mockClear().mockImplementationOnce(refuse(error));
    expect(await postStandup(route, report)).toBe(true);
    const [first, second, ...more] = sent();
    expect(more).toEqual([]);
    expect(first.blocks.map((b: { type: string }) => b.type)).toEqual(['header', 'divider', 'rich_text']);
    expect(second).toEqual({
      ...first,
      blocks: [
        { type: 'section', text: { type: 'plain_text', text: 'สรุป\n\nต้น\n✅ ทำแล้ว\n• ตรวจระบบ', emoji: false } },
      ],
    });
    expect(log.mock.calls.at(-1)![0]).toBe(JSON.stringify({ msg: 'standup_slack_failed', code: error }));
  }
  // never a third time, and never after an answer that leaves open whether it was posted
  request.mockClear().mockImplementationOnce(refuse('invalid_blocks')).mockImplementationOnce(refuse('invalid_blocks'));
  expect(await postStandup(route, report)).toBe(false);
  expect(request).toHaveBeenCalledTimes(2);
  for (const response of [new Response(null, { status: 500 }), new Response('invalid_blocks')]) {
    request.mockClear().mockImplementationOnce(async () => response);
    expect(await postStandup(route, report)).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  }
  // a later page is repeated in its thread, not the pages before it
  const long = ['สรุป', ...Array.from({ length: 60 }, (_, i) => `คนที่ ${i + 1}\n• สรุปงาน`)].join('\n\n');
  request
    .mockClear()
    .mockImplementationOnce(async () => receipt())
    .mockImplementationOnce(refuse('invalid_blocks'));
  expect(await postStandup(route, long)).toBe(true);
  const pages = sent();
  expect(pages.map((p) => p.thread_ts)).toEqual([undefined, '100.123', '100.123']);
  expect(pages[2].text).toBe(pages[1].text);
  expect(pages[0].text + pages[2].text).toBe(long);
});

it('threads whole groups after 50 blocks without dropping approved edits', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => receipt());
  const groups = Array.from({ length: 51 }, (_, i) => `คนที่ ${i + 1}\n• สรุปงาน`);
  const report = ['สรุป', ...groups].join('\n\n');
  expect(await postStandup(route, report)).toBe(true);
  const pages = request.mock.calls.map(([, opts]) => JSON.parse(String(opts?.body)));
  expect(pages).toHaveLength(2);
  expect(pages[0].blocks).toHaveLength(50);
  expect(pages[1].blocks).toHaveLength(2);
  expect(pages[1].thread_ts).toBe('100.123');
  expect(pages[1].text).toBe(groups.slice(49).join('\n\n'));
  expect(pages.map(({ text }) => text).join('')).toBe(report);
});

it('bounds Slack requests for pasted paragraphs and never posts an empty block', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => receipt());
  for (const line of ['แก้ไข', '• ข้อ']) {
    const report = `สรุป\n\n${`${line}\n\n`.repeat(500)}ตรวจแล้ว`;
    request.mockClear();
    expect(await postStandup(route, report)).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(request.mock.calls[0]?.[1]?.body));
    expect(body.text).toBe(report);
    expect(body.blocks).toHaveLength(2);
    expect(body.blocks.map((b: { text: { text: string } }) => b.text.text).join('')).toBe(report);
  }
  expect(await postStandup(route, '   \n    ')).toBe(false);
  expect(request).toHaveBeenCalledTimes(1);
});

it('sends long summaries as safe plain text in order and threads continuation messages', async () => {
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    // Exercise workerd's RequestInit validation even though Slack itself is offline.
    const outbound = new Request(url, init);
    expect(outbound.redirect).toBe('manual');
    return receipt();
  });
  const text = `${'ก'.repeat(2799)}🦊 <!channel> <@U123>\n${'งานของทีม\n'.repeat(3300)}`;
  expect(await postStandup(route, text)).toBe(true);
  expect(request).toHaveBeenCalledTimes(2);
  const all: string[] = [];
  for (const [index, [url, opts]] of request.mock.calls.entries()) {
    expect(url).toBe('https://slack.com/api/chat.postMessage');
    expect(opts?.redirect).toBe('manual');
    expect(new Headers(opts?.headers).get('Authorization')).toBe(`Bearer ${route.token}`);
    const body = JSON.parse(String(opts?.body));
    expect(body.thread_ts).toBe(index ? '100.123' : undefined);
    expect(body.channel).toBe(route.channel);
    expect(body.text).toBeUndefined();
    expect(body.unfurl_links).toBe(false);
    for (const block of body.blocks) {
      expect(block.text.type).toBe('plain_text');
      expect(block.text.text.length).toBeLessThanOrEqual(2800);
      expect(block.text.text).not.toMatch(/[\uD800-\uDBFF]$/);
      all.push(block.text.text);
    }
  }
  expect(all.join('')).toBe(text);
});

it('rejects redirects without forwarding the bot token and logs only safe failure categories', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const request = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.redirect('https://other.invalid/', 307))
    .mockResolvedValueOnce(Response.json({ ok: false, error: 'missing_scope' }))
    .mockResolvedValueOnce(Response.json({ ok: false, error: route.token }))
    .mockRejectedValueOnce(new Error(route.token));
  for (const code of ['http', 'missing_scope', 'rejected', 'transport']) {
    expect(await postStandup(route, 'private report')).toBe(false);
    expect(JSON.parse(log.mock.calls.at(-1)![0])).toMatchObject({ msg: 'standup_slack_failed', code });
  }
  expect(request).toHaveBeenCalledTimes(4);
  const logged = JSON.stringify(log.mock.calls);
  for (const value of [route.token, route.channel, 'private report', 'other.invalid'])
    expect(logged).not.toContain(value);
});

it('retries only a short explicit rate limit and checks Slack acknowledgements', async () => {
  const request = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementationOnce(async () => new Response(null, { status: 429, headers: { 'retry-after': '1' } }))
    .mockImplementationOnce(async () => receipt());
  expect(await postStandup(route, 'สรุป')).toBe(true);
  expect(request).toHaveBeenCalledTimes(2);
  for (const response of [
    new Response(null, { status: 429 }),
    new Response(null, { status: 500 }),
    Response.json({ ok: false }),
    Response.json({
      ok: true,
      ts: '2',
      channel: route.channel,
      response_metadata: { warnings: ['message_truncated'] },
    }),
    new Response('invalid'),
  ]) {
    request.mockClear().mockImplementationOnce(async () => response);
    expect(await postStandup(route, 'สรุป')).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  }
});

const state = {
  t: 'state',
  zone: 'meet',
  status: 'free',
  mic: false,
  cam: false,
  share: false,
  sit: true,
  lock: false,
  call: false,
};

async function setup() {
  const owner = await signup('ต้น');
  const { id } = await newHouse(owner.cookie);
  const stub = env.SPACE.get(env.SPACE.idFromName(id));
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => receipt());
  const socket = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, owner.cookie);
  clients.push(socket);
  const { sid, meet } = await socket.next('welcome');
  expect(meet.slackDaily).toBeUndefined();
  const configure = (room: string) =>
    runInDurableObject(stub, (obj: SpaceDO) => {
      Object.assign(obj, { dailySlack: { ...route, house: id, room } });
    });
  await configure('meet');
  socket.send(state);
  await socket.next('state', (m) => m.sid === sid);
  const start = async () => {
    socket.send({ t: 'mt.start', shuffle: false, secs: 90 });
    return (await socket.next('mt', (m) => !!m.meet.standup)).meet;
  };
  const close = async (t = 'mt.end') => {
    socket.send({ t });
    return (await socket.next('mt', (m) => !m.meet.standup && !!m.meet.history[0])).meet.history[0]!;
  };
  return { owner, id, stub, socket, request, configure, sid, start, close };
}

function reviewRound(house: string, cookie: string, sid: number, { id, startedAt }: Summary, room = 'meet') {
  const path = `/api/houses/${house}/standup-review`;
  const post = (fields: Record<string, unknown>) =>
    api(path, { cookie, body: { sid, room, id, startedAt, ...fields } });
  const preview = async () => {
    const res = await post({ action: 'preview' });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    return res.json<StandupPreview>();
  };
  const send = (revision: string, text = '  ตรวจแล้ว  ') => post({ action: 'send', revision, text });
  return { post, preview, send };
}

it('marks actual finishes in the configured room for review without sending, even on final next or skip', async () => {
  const { id, owner, socket, stub, request, configure, sid, start, close } = await setup();
  await configure('rm2');
  expect((await start()).slackDaily).toBeUndefined();
  const other = await close();
  expect(other.slackReview).toBeUndefined();
  expect(other.slack).toBeUndefined();
  await configure('meet');
  expect((await reviewRound(id, owner.cookie, sid, other).post({ action: 'preview' })).status).toBe(403);
  expect(await start()).toMatchObject({ slackDaily: true, slackReview: true });
  await runInDurableObject(stub, (_obj, ctx) => {
    ctx.storage.sql.exec(
      "UPDATE kv SET v=json_set(v,'$.standup.startedAt',?) WHERE k='meet'",
      Date.now() - STALE_STANDUP_MS - 1,
    );
  });
  const abandoned = (await start()).history[0]!;
  expect(abandoned.slackReview).toBeUndefined();
  expect(abandoned.slack).toBeUndefined();
  for (const action of ['mt.next', 'mt.skip', 'mt.end']) {
    if (action !== 'mt.next') await start();
    const round = await close(action);
    expect(round.slackReview).toBe(true);
    expect(round.slack).toBeUndefined();
  }
  socket.send({ t: 'mt.end' });
  await socket.next('error', (m) => m.code === 'mt_no_standup');
  expect(request).not.toHaveBeenCalled();
});

it('previews only this round, invalidates late speech and posts exactly the approved edits once', async () => {
  const { owner, id, stub, socket, request, sid, start, close } = await setup();
  await start();
  socket.send({ t: 'mt.chat', text: 'เฉพาะในแชท' });
  socket.send({ t: 'mt.update', yesterday: '', today: 'ตรวจมือถือ', blockers: 'รอสิทธิ์' });
  await socket.next('mt', (m) => m.meet.updates.length === 1);
  const round = await close('mt.next');
  const { startedAt, endedAt } = round;
  const speech = (text: string, at: number, room = 'meet') =>
    runInDurableObject(stub, (_obj, ctx) => {
      ctx.storage.sql.exec(
        'INSERT INTO meeting_speech(room,uid,name,text,at,clip) VALUES(?,?,?,?,?,?)',
        room,
        owner.uid,
        'ต้น',
        text,
        at,
        crypto.randomUUID(),
      );
    });
  await speech('ก่อนเริ่ม', startedAt - 1);
  await speech('วันนี้ทดสอบการประชุมแล้ว', startedAt);
  await speech('อีกห้อง', startedAt, 'rm2');
  await speech('หลังปิด', endedAt);
  const { preview, send } = reviewRound(id, owner.cookie, sid, round);
  const draft = await preview();
  expect(draft).toMatchObject({ clips: 1, speakers: 1, partial: false });
  expect(draft.header).toContain('สรุปสแตนด์อัป');
  expect(draft.text).toContain('ทดสอบการประชุม');
  expect(draft.text).toContain('ตรวจมือถือ');
  expect(draft.revision).toBeTruthy();
  expect(JSON.stringify(draft)).not.toMatch(/ก่อนเริ่ม|หลังปิด|อีกห้อง|เฉพาะในแชท/);
  expect(JSON.stringify(draft)).not.toContain(route.token);
  await speech('พรุ่งนี้จะตรวจการเชื่อมต่อ', endedAt - 1);
  expect((await send(draft.revision)).status).toBe(409);
  const updated = await preview();
  expect(updated).toMatchObject({ clips: 2, speakers: 1 });
  expect(updated.revision).not.toBe(draft.revision);
  expect(request).not.toHaveBeenCalled();
  const res = await send(updated.revision);
  expect(await res.json()).toEqual({ ok: true });
  const sent = await socket.next('mt', (m) => m.meet.history[0]?.slack === 'sent');
  expect(sent.meet.history[0]?.slackReview).toBeUndefined();
  expect(JSON.stringify(sent)).not.toMatch(/ทดสอบการประชุม|ตรวจการเชื่อมต่อ|ตรวจแล้ว/);
  expect(JSON.stringify(sent)).not.toContain(route.token);
  expect((await send(updated.revision)).status).toBe(403);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]?.[0]).toBe('https://slack.com/api/chat.postMessage');
  const body = JSON.parse(String(request.mock.calls[0]?.[1]?.body));
  expect(body.channel).toBe(route.channel);
  const [title, time, message, ...more] = body.blocks;
  expect(more).toEqual([]);
  expect(`${title.text.text} · ${time.elements[0].text}`).toBe(updated.header);
  expect(message.text.text).toBe('ตรวจแล้ว');
  expect(body.text).toBe(`${updated.header}\n\nตรวจแล้ว`);
});

it('requires the live starter in the configured room and valid reviewed text for that exact round', async () => {
  const { owner, id, socket, request, sid, start, close, configure } = await setup();
  const guest = await signup('แพรว');
  await inviteAndJoin(owner.cookie, guest.cookie, id);
  const member = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, guest.cookie);
  clients.push(member);
  const peer = (await member.next('welcome')).sid;
  member.send(state);
  await member.next('state', (m) => m.sid === peer);
  await start();
  const round = await close();
  const { preview, send, post } = reviewRound(id, owner.cookie, sid, round);
  const { revision, clips, text } = await preview();
  expect(clips).toBe(0);
  expect(text).toBe('');
  const other = reviewRound(id, guest.cookie, peer, round);
  expect((await other.post({ action: 'preview' })).status).toBe(403);
  expect((await other.send(revision)).status).toBe(403);
  expect((await post({ action: 'preview', sid: peer })).status).toBe(403);
  expect((await post({ action: 'preview', room: 'rm2' })).status).toBe(403);
  expect((await post({ action: 'preview', startedAt: round.startedAt + 1 })).status).toBe(403);
  expect((await post({ action: 'send', text: 'ยังไม่ตรวจ' })).status).toBe(400);
  expect((await send(revision, '   ')).status).toBe(400);
  expect((await send('x'.repeat(43))).status).toBe(409);
  expect((await send(revision, 'ก'.repeat(STANDUP_REVIEW_MAX + 1))).status).toBe(400);
  expect((await post({ action: 'send', revision, text: 'ผ่าน', channel: 'C0000000001' })).status).toBe(400);
  expect((await api(`/api/houses/${id}/standup-review`, { body: {} })).status).toBe(401);
  await configure('rm2');
  expect((await send(revision)).status).toBe(403);
  await configure('meet');
  socket.send({ ...state, zone: 'yard', sit: false });
  await socket.next('state', (m) => m.sid === sid && m.zone === 'yard');
  expect((await post({ action: 'preview' })).status).toBe(403);
  expect((await send(revision)).status).toBe(403);
  expect(request).not.toHaveBeenCalled();
});

it('records a failed delivery without retrying a potentially public approval', async () => {
  const { owner, id, socket, request, sid, start, close } = await setup();
  await start();
  const review = reviewRound(id, owner.cookie, sid, await close());
  const { revision } = await review.preview();
  request.mockImplementationOnce(async () => Response.json({ ok: false }));
  await review.send(revision);
  await socket.next('mt', (m) => m.meet.history[0]?.slack === 'failed');
  expect((await review.send(revision)).status).toBe(403);
  expect(request).toHaveBeenCalledTimes(1);
});

it('keeps a delayed Slack receipt for undo without broadcasting the deleted room', async () => {
  const owner = await signup('ต้น');
  const house = await newHouse(owner.cookie);
  const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
  const socket = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, owner.cookie);
  clients.push(socket);
  const { sid } = await socket.next('welcome');
  socket.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await socket.next('layout', (m) => m.did === 'land');
  socket.send({ t: 'room.prefab', prefab: 'meeting', x: 61, y: 2 });
  const id = (await socket.next('layout', (m) => m.did === 'prefab')).room!;
  const room = roomZone(id);
  await runInDurableObject(stub, (obj: SpaceDO) => {
    Object.assign(obj, { dailySlack: { ...route, house: house.id, room } });
  });
  let reply!: () => void;
  const pending = new Promise<void>((resolve) => {
    reply = resolve;
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    await pending;
    return receipt();
  });
  socket.send({ ...state, zone: room, sit: false });
  socket.send({ t: 'mt.start', room, shuffle: false, secs: 90 });
  socket.send({ t: 'mt.end', room });
  const closed = await socket.next('mt.room', (m) => m.zone === room && !!m.meet.history[0]?.slackReview);
  const review = reviewRound(house.id, owner.cookie, sid, closed.meet.history[0]!, room);
  const { revision } = await review.preview();
  const result = review.send(revision);
  await socket.next('mt.room', (m) => m.zone === room && m.meet.history[0]?.slack === 'sending');
  expect((await review.send(revision)).status).toBe(403);
  socket.send({ ...state, zone: 'yard', sit: false });
  socket.send({ t: 'room.del', id });
  await socket.next('layout', (m) => m.did === 'room.del');
  reply();
  expect((await result).ok).toBe(true);
  await vi.waitFor(async () => {
    const status = await runInDurableObject(
      stub,
      (_obj: SpaceDO, state) =>
        state.storage.sql
          .exec<{ status: string }>(
            "SELECT json_extract(v, '$.history[0].slack') AS status FROM kv WHERE k=?",
            `meet:${room}`,
          )
          .one().status,
    );
    expect(status).toBe('sent');
  });
  // The rejected lookup confirms every earlier frame has arrived while the room is still hidden.
  socket.send({ t: 'mt.chat.sync', room });
  await socket.next('error', (m) => m.code === 'mt_no_room');
  expect(socket.msgs.some((m) => m.t === 'mt.room' && m.zone === room && m.meet.history[0]?.slack === 'sent')).toBe(
    false,
  );
  socket.send({ t: 'room.undo', id });
  await socket.next('layout', (m) => m.did === 'room.undo');
  await socket.next('mt.room', (m) => m.zone === room && m.meet.history[0]?.slack === 'sent');
});

it('runs an explicitly requested Daily summary only for the starter, binding approval to that choice', async () => {
  const { owner, id, stub, socket, request, sid, start, close } = await setup();
  await start();
  socket.send({ t: 'mt.update', yesterday: 'ตรวจเอกสาร', today: 'ทดสอบระบบ', blockers: 'ยังรอข้อมูล' });
  await socket.next('mt', (m) => m.meet.updates.length === 1);
  const round = await close();
  const { post, preview, send } = reviewRound(id, owner.cookie, sid, round);
  const insert = (room: string, text: string, at: number) =>
    runInDurableObject(stub, (_obj, ctx) => {
      ctx.storage.sql.exec(
        'INSERT INTO meeting_speech(room,uid,name,text,at,clip) VALUES(?,?,?,?,?,?)',
        room,
        owner.uid,
        'ต้น',
        text,
        at,
        crypto.randomUUID(),
      );
    });
  expect(await (await post({ action: 'preview', ai: true })).json()).toMatchObject({ ai: 'empty', clips: 0 });
  await insert('meet', 'ทดสอบระบบเสร็จแล้ว', round.startedAt);
  await insert('meet', 'นอกเวลา', round.endedAt);
  await insert('rm2', 'อีกห้อง', round.startedAt);
  const plain = await preview();
  expect(plain.ai).toBeUndefined();
  const ai = await (await post({ action: 'preview', ai: true })).json<StandupPreview>();
  expect(ai).toMatchObject({ ai: 'ready', clips: 1, speakers: 1 });
  expect(ai.coverage).toEqual({ total: 1, eligible: 1, processed: 1 });
  expect(ai.evidence).toEqual([
    {
      name: 'ต้น',
      label: 'ทำแล้ว',
      text: 'ทดสอบระบบเสร็จแล้ว',
      sources: [{ text: 'ทดสอบระบบเสร็จแล้ว', at: round.startedAt }],
    },
  ]);
  expect(plain.evidence).toBeUndefined();
  expect(ai.text).toContain('✅ ทำแล้ว\n• ทดสอบระบบเสร็จแล้ว');
  expect(ai.text).toContain('ยังรอข้อมูล');
  expect(ai.text).not.toMatch(/อีกห้อง|นอกเวลา/);
  expect(ai.revision).not.toBe(plain.revision);
  expect((await send(ai.revision)).status).toBe(409);
  expect(request).not.toHaveBeenCalled();
  expect((await post({ action: 'send', ai: true, revision: ai.revision, text: 'แก้แล้ว' })).ok).toBe(true);
  await socket.next('mt', (m) => m.meet.history[0]?.slack === 'sent');
  expect(request).toHaveBeenCalledTimes(1);
  const report = JSON.parse(String(request.mock.calls[0]?.[1]?.body)).text;
  expect(report).toBe(`${ai.header}\n\nแก้แล้ว`);
});

it('allows a bounded in-room meeting preview but only the owner can approve one send of the same evidence', async () => {
  const { owner, id, stub, socket, request, sid, configure } = await setup();
  const guest = await signup('เมฆ');
  await inviteAndJoin(owner.cookie, guest.cookie, id);
  const member = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, guest.cookie);
  clients.push(member);
  const peer = (await member.next('welcome')).sid;
  member.send(state);
  await member.next('state', (m) => m.sid === peer);
  const end = Date.now(),
    start = end - 60_000;
  const path = `/api/houses/${id}/standup-review`;
  const review = (fields: Record<string, unknown> = {}, visitor = false) =>
    api(path, {
      cookie: visitor ? guest.cookie : owner.cookie,
      body: {
        action: 'meeting-preview',
        room: 'meet',
        sid: visitor ? peer : sid,
        startedAt: start,
        endedAt: end,
        ...fields,
      },
    });
  const preview = async (fields: Record<string, unknown> = {}, visitor = false) => {
    const res = await review(fields, visitor);
    expect(res.ok).toBe(true);
    return res.json<StandupPreview>();
  };
  const add = (text: string, at: number, room = 'meet') =>
    runInDurableObject(stub, (_obj, ctx) => {
      ctx.storage.sql.exec(
        'INSERT INTO meeting_speech(room,uid,name,text,at,clip) VALUES(?,?,?,?,?,?)',
        room,
        guest.uid,
        'เมฆ',
        text,
        at,
        crypto.randomUUID(),
      );
    });
  expect(await preview()).toMatchObject({ text: '', canSend: false });
  for (const fields of [
    { startedAt: end },
    { endedAt: end + 86400000 },
    { startedAt: start - 14_400_000 },
    { startedAt: 1, endedAt: 2 },
    { sid: peer },
    { room: 'rm2' },
  ]) {
    expect((await review(fields)).status).toBe(403);
  }
  await add('อีกห้อง', start, 'rm2');
  await add('นอกเวลา', start - 10);
  await add('ติดปัญหาตอนทดสอบ', start);
  await add('หลังประชุม', end);
  const limited = await preview({ ai: true }, true);
  expect(limited).toMatchObject({ ai: 'unavailable', canSend: false, clips: 0 });
  expect(limited.text).toBe('');
  expect(limited.text).not.toMatch(/อีกห้อง|นอกเวลา|หลังประชุม/);
  const send = { action: 'meeting-send', text: 'อนุมัติแล้ว <!channel>', revision: limited.revision, ai: true };
  expect((await review(send, true)).status).toBe(403);
  await configure('rm2');
  expect((await preview()).canSend).toBe(false);
  await configure('meet');
  const initial = await preview({ ai: true });
  expect(initial.canSend).toBe(true);
  await add('พรุ่งนี้จะทดสอบ', end - 1);
  expect((await review({ ...send, revision: initial.revision })).status).toBe(409);
  expect(request).not.toHaveBeenCalled();
  const draft = await preview({ ai: true });
  const approved = { ...send, revision: draft.revision };
  const responses = await Promise.all([review(approved), review(approved)]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(await responses.find((r) => r.ok)!.json()).toEqual({ ok: true, sent: true });
  const body = JSON.parse(String(request.mock.calls[0]?.[1]?.body));
  expect(body.channel).toBe(route.channel);
  const [title, time, message] = body.blocks;
  expect(`${title.text.text} · ${time.elements[0].text}`).toBe(draft.header);
  expect(message.text).toMatchObject({ type: 'plain_text', text: send.text });
  expect(body.text).toBe(`${draft.header}\n\nอนุมัติแล้ว &lt;!channel&gt;`);
  expect((await preview({ startedAt: start - 1 })).canSend).toBe(false);
  expect((await preview({ startedAt: start - 10 })).canSend).toBe(true);
  expect((await preview()).canSend).toBe(false);
  const fingerprints = await runInDurableObject(
    stub,
    (_obj, ctx) => ctx.storage.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k='meeting-slack-claims'").one().v,
  );
  expect(JSON.parse(fingerprints)).toEqual([expect.stringMatching(/^[\w-]{43}$/)]);
  socket.send({ ...state, zone: 'yard', sit: false });
  await socket.next('state', (m) => m.sid === sid && m.zone === 'yard');
  expect((await review(approved)).status).toBe(403);
  expect(request).toHaveBeenCalledTimes(1);
});

it('blocks the ordinary meeting send for a window overlapping a Daily round', async () => {
  const { owner, id, stub, request, sid, start, close } = await setup();
  const begun = await start();
  const startedAt = begun.standup!.startedAt - 1;
  await runInDurableObject(stub, (_obj, ctx) => {
    ctx.storage.sql.exec(
      'INSERT INTO meeting_speech(room,uid,name,text,at,clip) VALUES(?,?,?,?,?,?)',
      'meet',
      owner.uid,
      'ต้น',
      'งานของฉัน',
      startedAt,
      crypto.randomUUID(),
    );
  });
  const check = async () => {
    const res = await api(`/api/houses/${id}/standup-review`, {
      cookie: owner.cookie,
      body: { room: 'meet', sid, startedAt, endedAt: Date.now() + 1, action: 'meeting-preview' },
    });
    expect(await res.json()).toMatchObject({ canSend: false, clips: 1 });
  };
  await check();
  await close();
  await check();
  expect(request).not.toHaveBeenCalled();
});
