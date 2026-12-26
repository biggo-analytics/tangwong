import { env, runDurableObjectAlarm, runInDurableObject, SELF } from 'cloudflare:test';
import { SITE_FILE_STOP, SITE_FILE_WARN, type SpaceServerMsg, TK_HOUSE_QUOTA, type TkFile } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { byteRange } from '../src/task-file-routes';
import { api, connect, inviteAndJoin, json, newHouse, ORIGIN, signup, waitFor } from './helpers';

type M = SpaceServerMsg;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const mp4 = (size: number) => {
  const out = new Uint8Array(size);
  out.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]);
  for (let i = 8; i < size; i += 4096) out[i] = i % 251;
  return out;
};

const space = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const store = (id: string) => env.FILES.get(env.FILES.idFromName(id));
const ledger = () => env.DIRECTORY.get(env.DIRECTORY.idFromName('directory'));

function send(house: string, cookie: string, board: number, data: BodyInit, type = 'image/png', name = 'a.png') {
  const q = new URLSearchParams({ board: String(board), name, type });
  return SELF.fetch(`${ORIGIN}/api/houses/${house}/task-files?${q}`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
    body: data,
  });
}
const uploaded = async (res: Promise<Response>) => (await json<{ file: TkFile }>(res)).file;

/** A house of two, a private board of the owner with the friend as member, one list and one card. */
async function setup(members = true) {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านไฟล์แนบ');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  await ca.next('welcome');
  ca.send({ t: 'tk.board.add', name: 'งาน', members: members ? [b.uid] : [] });
  const board = (await ca.next('tk.boards', (m) => m.boards.length === 1)).boards[0]!.id;
  ca.send({ t: 'tk.open', board });
  await ca.next('tk.board');
  ca.send({ t: 'tk.list.add', board, name: 'ต้องทำ' });
  const list = (await ca.next('tk.list')).list.id;
  ca.send({ t: 'tk.card.add', list, title: 'การ์ด' });
  const card = (await ca.next('tk.card')).card.id;
  return { a, b, house: house.id, ca, board, card };
}

const stored = (house: string) => store(house).totalBytes();

describe('task attachments', () => {
  it('uploads for a board member, keeps it private until a card names it, then serves the board only', async () => {
    const { a, b, house, ca, board, card } = await setup(false);
    const res = await send(house, a.cookie, board, PNG);
    expect(res.status).toBe(201);
    const { file } = await json<{ file: TkFile }>(res);
    expect(file.id).toMatch(/^t[a-z0-9]{20}$/);
    expect(file).toMatchObject({ name: 'a.png', type: 'image/png', size: PNG.length, uid: a.uid });
    expect((await ledger().fileSpace()).used).toBeGreaterThanOrEqual(PNG.length);

    const url = `/api/houses/${house}/task-files/${file.id}`;
    // a house member who is not on the board cannot fetch it, before or after it is attached
    expect((await api(url, { cookie: b.cookie })).status).toBe(404);
    expect((await send(house, b.cookie, board, PNG)).status).toBe(404);
    ca.send({ t: 'tk.card.open', id: card });
    await ca.next('tk.detail');
    ca.send({ t: 'tk.card.edit', id: card, att: [file.id] });
    expect((await ca.next('tk.card')).card.att).toEqual([file.id]);
    expect((await ca.next('tk.detail', (m) => !!m.files?.length)).files).toMatchObject([{ id: file.id }]);
    expect((await api(url, { cookie: b.cookie })).status).toBe(404);

    const got = await api(url, { cookie: a.cookie });
    expect(got.status).toBe(200);
    expect(got.headers.get('Content-Type')).toBe('image/png');
    expect(got.headers.get('Content-Disposition')).toMatch(/^inline/);
    expect(got.headers.get('Accept-Ranges')).toBe('bytes');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(PNG);
    const cached = await api(url, { cookie: a.cookie, headers: { 'If-None-Match': `"${file.id}"` } });
    expect(cached.status).toBe(304);
    // it is not in the chat file library
    expect((await json<{ files: unknown[] }>(api(`/api/houses/${house}/files`, { cookie: a.cookie }))).files).toEqual(
      [],
    );
  });

  it('serves a video by ranges across the 1 MB rows, and calls nothing else a video', async () => {
    const { a, house, ca, board, card } = await setup();
    const data = mp4(2_300_000);
    const file = await uploaded(send(house, a.cookie, board, data, 'video/mp4', 'v.mp4'));
    expect(file.type).toBe('video/mp4');
    ca.send({ t: 'tk.card.edit', id: card, att: [file.id] });
    await ca.next('tk.card');
    const url = `/api/houses/${house}/task-files/${file.id}`;
    const part = await api(url, { cookie: a.cookie, headers: { Range: 'bytes=999990-2000009' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('Content-Range')).toBe(`bytes 999990-2000009/${data.length}`);
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(data.slice(999_990, 2_000_010));
    const whole = await api(url, { cookie: a.cookie });
    expect(new Uint8Array(await whole.arrayBuffer())).toEqual(data);
    const past = await api(url, { cookie: a.cookie, headers: { Range: `bytes=${data.length}-` } });
    expect(past.status).toBe(416);
    expect((await api(url, { cookie: a.cookie, method: 'HEAD' })).status).toBe(200);

    const fake = await uploaded(send(house, a.cookie, board, PNG, 'video/webm', 'v.webm'));
    expect(fake.type).toBe('application/octet-stream');
  });

  it('refuses what is too big, a stranger, and a board that is not there', async () => {
    const { a, house, board } = await setup();
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    expect((await send(house, a.cookie, board, big, 'application/pdf', 'b.pdf')).status).toBe(413);
    // the same size is fine for a video, up to its own limit
    expect((await send(house, a.cookie, board, mp4(big.length), 'video/mp4', 'v.mp4')).status).toBe(201);
    expect((await send(house, a.cookie, board, mp4(25 * 1024 * 1024 + 1), 'video/mp4', 'v.mp4')).status).toBe(413);
    expect((await send(house, a.cookie, board, new Uint8Array(0))).status).toBe(400);
    expect((await send(house, a.cookie, 999, PNG)).status).toBe(404);
    expect((await send(house, a.cookie, Number.NaN, PNG)).status).toBe(400);
    const stranger = await signup('คนนอก');
    expect((await send(house, stranger.cookie, board, PNG)).status).toBe(403);
    expect((await api(`/api/houses/${house}/task-files/nope`, { cookie: a.cookie })).status).toBe(404);
  });

  it('lets an id be named once, on its own board, by the person who uploaded it', async () => {
    const { a, b, house, ca, board, card } = await setup();
    const theirs = await uploaded(send(house, b.cookie, board, PNG));
    ca.send({ t: 'tk.card.edit', id: card, att: [theirs.id] });
    expect((await ca.next('error')).code).toBe('tk_bad_target');
    ca.send({ t: 'tk.com.add', card, text: 'x', att: ['t-made-up-id-0000'] });
    expect((await ca.next('error')).code).toBe('tk_bad_target');
    const mine = await uploaded(send(house, a.cookie, board, PNG));
    ca.send({ t: 'tk.com.add', card, text: 'รูป', att: [mine.id] });
    await ca.next('tk.card', (m) => m.card.com === 1);
    ca.send({ t: 'tk.card.edit', id: card, att: [mine.id] });
    expect((await ca.next('error')).code).toBe('tk_bad_target');
  });

  it('deletes the bytes with the attachment, the comment, the card and the board', async () => {
    const { a, house, ca, board, card } = await setup();
    const [one, two, three] = [
      await uploaded(send(house, a.cookie, board, PNG)),
      await uploaded(send(house, a.cookie, board, PNG)),
      await uploaded(send(house, a.cookie, board, PNG)),
    ];
    await uploaded(send(house, a.cookie, board, PNG)); // never named
    expect(await stored(house)).toBe(PNG.length * 4);
    ca.send({ t: 'tk.card.edit', id: card, att: [one.id, two.id] });
    await ca.next('tk.card');
    ca.send({ t: 'tk.com.add', card, text: 'รูป', att: [three.id] });
    await ca.next('tk.card');
    ca.send({ t: 'tk.card.edit', id: card, att: [two.id] });
    await waitFor(async () => (await stored(house)) === PNG.length * 3);
    ca.send({ t: 'tk.board.del', board });
    await waitFor(async () => (await stored(house)) === 0);
    expect((await api(`/api/houses/${house}/task-files/${two.id}`, { cookie: a.cookie })).status).toBe(404);
    await waitFor(async () => (await ledger().fileSpace()).held === 0);
  });

  it('moves the files with a card to another board, and gives a copy none of them as attachments', async () => {
    const { a, house, ca, board, card } = await setup();
    const onCard = await uploaded(send(house, a.cookie, board, PNG));
    const onComment = await uploaded(send(house, a.cookie, board, PNG));
    await uploaded(send(house, a.cookie, board, PNG)); // never named: goes with the old board
    ca.send({ t: 'tk.card.edit', id: card, att: [onCard.id], cover: { type: 'img', val: onCard.id, size: 'full' } });
    await ca.next('tk.card');
    ca.send({ t: 'tk.com.add', card, text: 'รูป', att: [onComment.id] });
    await ca.next('tk.card', (m) => m.card.com === 1);
    ca.send({ t: 'tk.board.add', name: 'ใหม่', members: [] });
    const other = (await ca.next('tk.boards', (m) => m.boards.length === 2)).boards.find((b) => b.id !== board)!.id;
    ca.send({ t: 'tk.open', board: other });
    await ca.next('tk.board');
    ca.send({ t: 'tk.list.add', board: other, name: 'ต้องทำ' });
    const list = (await ca.next('tk.list', (m) => m.list.board === other)).list.id;

    ca.send({ t: 'tk.card.copy', id: card, list });
    const copy = (await ca.next('tk.card', (m) => m.card.id !== card)).card;
    expect(copy.att).toEqual([]);

    ca.send({ t: 'tk.card.move', id: card, list });
    await ca.next('tk.card', (m) => m.card.id === card && m.card.list === list);
    ca.send({ t: 'tk.board.del', board });
    await waitFor(async () => (await stored(house)) === PNG.length * 2);
    for (const file of [onCard, onComment])
      expect((await api(`/api/houses/${house}/task-files/${file.id}`, { cookie: a.cookie })).status).toBe(200);
    ca.send({ t: 'tk.board.del', board: other });
    await waitFor(async () => (await stored(house)) === 0);
  });

  it('copies a card with the parts the person chose, files and a picture cover together', async () => {
    const { a, house, ca, board, card } = await setup();
    const file = await uploaded(send(house, a.cookie, board, PNG, 'image/png', 'รูป.png'));
    ca.send({ t: 'tk.card.open', id: card });
    await ca.next('tk.detail');
    ca.send({
      t: 'tk.card.edit',
      id: card,
      att: [file.id],
      desc: `ดูรูป ![](${file.id})`,
      cover: { type: 'img', val: file.id, size: 'full' },
      due: '2026-12-31',
    });
    await ca.next('tk.card', (m) => m.card.att.length === 1);

    // nothing chosen: no description, no files, no cover
    ca.send({ t: 'tk.card.copy', id: card, title: 'เปล่า', with: {} });
    const bare = (await ca.next('tk.card', (m) => m.card.id !== card)).card;
    expect(bare).toMatchObject({ title: 'เปล่า', att: [], due: '' });
    expect(bare.cover).toBeFalsy();

    // files + cover: new rows and ids, and the bytes arrive
    ca.send({
      t: 'tk.card.copy',
      id: card,
      title: 'พร้อมไฟล์',
      with: { desc: true, files: true, cover: true, dates: true },
    });
    const full = (await ca.next('tk.card', (m) => m.card.title === 'พร้อมไฟล์')).card;
    expect(full.att).toHaveLength(1);
    expect(full.att[0]).not.toBe(file.id);
    expect(full.cover).toMatchObject({ type: 'img', val: full.att[0] });
    expect(full.due).toBe('2026-12-31');
    ca.send({ t: 'tk.card.open', id: full.id });
    const detail = await ca.next('tk.detail', (m) => m.card === full.id);
    expect(detail.desc).toBe(`ดูรูป ![](${full.att[0]})`);
    expect(detail.files).toMatchObject([{ id: full.att[0], name: 'รูป.png', size: PNG.length }]);
    const url = `/api/houses/${house}/task-files/${full.att[0]}`;
    await waitFor(async () => (await api(url, { cookie: a.cookie })).status === 200);
    expect(new Uint8Array(await (await api(url, { cookie: a.cookie })).arrayBuffer())).toEqual(PNG);
    // the original is untouched, and deleting the copy keeps it
    expect((await api(`/api/houses/${house}/task-files/${file.id}`, { cookie: a.cookie })).status).toBe(200);
    ca.send({ t: 'tk.card.edit', id: full.id, att: [] });
    await waitFor(async () => (await api(url, { cookie: a.cookie })).status === 404);
    expect((await api(`/api/houses/${house}/task-files/${file.id}`, { cookie: a.cookie })).status).toBe(200);

    // a picture cover without files is left behind
    ca.send({ t: 'tk.card.copy', id: card, title: 'ปกไม่มีไฟล์', with: { cover: true } });
    const nofile = (await ca.next('tk.card', (m) => m.card.title === 'ปกไม่มีไฟล์')).card;
    expect(nofile.cover).toBeFalsy();
  });

  it('renames an attachment for the board and tells it', async () => {
    const { a, b, house, ca, board, card } = await setup();
    const file = await uploaded(send(house, a.cookie, board, PNG, 'image/png', 'เก่า.png'));
    ca.send({ t: 'tk.file.rename', id: file.id, name: 'ใหม่.png' });
    ca.send({ t: 'tk.card.open', id: card });
    await ca.next('tk.detail');
    // an upload no card has named has nothing to rename on
    expect((await ca.next('error')).code).toBe('tk_not_found');
    ca.send({ t: 'tk.card.edit', id: card, att: [file.id] });
    await ca.next('tk.card');
    // another member who did not upload it may not rename it; the extension stays whatever is typed
    const cb = await connect<M>(`/api/houses/${house}/ws`, b.cookie);
    await cb.next('welcome');
    cb.send({ t: 'tk.file.rename', id: file.id, name: 'x.png' });
    expect((await cb.next('error')).code).toBe('tk_not_allowed');
    ca.send({ t: 'tk.file.rename', id: file.id, name: 'ใหม่.exe' });
    expect((await ca.next('tk.file')).file).toMatchObject({ id: file.id, name: 'ใหม่.exe.png' });
    // a very long name is cut before the extension, so the extension survives
    ca.send({ t: 'tk.file.rename', id: file.id, name: `${'ก'.repeat(114)}.exe` });
    const long = (await ca.next('tk.file')).file.name;
    expect(long).toHaveLength(120);
    expect(long.endsWith('.png')).toBe(true);
    ca.send({ t: 'tk.file.rename', id: file.id, name: 'ใหม่' });
    expect((await ca.next('tk.file')).file).toMatchObject({ id: file.id, name: 'ใหม่.png' });
    const got = await api(`/api/houses/${house}/task-files/${file.id}`, { cookie: a.cookie });
    expect(got.headers.get('Content-Disposition')).toContain(encodeURIComponent('ใหม่.png'));
  });

  it('drops an upload nothing named within a day', async () => {
    const { a, house, board } = await setup();
    await uploaded(send(house, a.cookie, board, PNG));
    await runInDurableObject(space(house), (_o, s) => {
      s.storage.sql.exec('UPDATE tk_files SET at = at - 90000000');
    });
    await runDurableObjectAlarm(space(house));
    await waitFor(async () => (await stored(house)) === 0);
  });

  it('keeps card and comment files when a member leaves, and deletes everything they uploaded on forget-me', async () => {
    const { a, b, house, ca, board, card } = await setup();
    const cb = await connect<M>(`/api/houses/${house}/ws`, b.cookie);
    await cb.next('welcome');
    const theirs = await uploaded(send(house, b.cookie, board, PNG));
    cb.send({ t: 'tk.open', board });
    await cb.next('tk.board');
    cb.send({ t: 'tk.card.edit', id: card, att: [theirs.id] });
    await cb.next('tk.card');
    const said = await uploaded(send(house, b.cookie, board, PNG));
    cb.send({ t: 'tk.com.add', card, text: 'รูป', att: [said.id] });
    await cb.next('tk.card', (m) => m.card.com === 1);
    await uploaded(send(house, b.cookie, board, PNG)); // never named: goes when they leave
    expect((await api(`/api/houses/${house}/leave`, { cookie: b.cookie, body: {} })).status).toBe(200);
    await waitFor(async () => (await stored(house)) === PNG.length * 2);

    await inviteAndJoin(a.cookie, b.cookie, house);
    expect((await api(`/api/houses/${house}/forget-me`, { cookie: b.cookie, body: {} })).status).toBe(200);
    expect(await stored(house)).toBe(0);
    ca.send({ t: 'tk.open', board });
    const snap = await ca.next('tk.board', (m) => m.cards.some((c) => c.id === card));
    expect(snap.cards.find((c) => c.id === card)!.att).toEqual([]);
  });

  it('stops at the house quota and says when it is nearly full', async () => {
    const { a, house, board } = await setup();
    await uploaded(send(house, a.cookie, board, PNG));
    const usage = () =>
      json<{ used: number; quota: number; warn: boolean }>(
        api(`/api/houses/${house}/task-files/usage`, { cookie: a.cookie }),
      );
    expect(await usage()).toEqual({ used: PNG.length, quota: TK_HOUSE_QUOTA, warn: false });
    const fill = (size: number) =>
      runInDurableObject(space(house), (_o, s) => {
        s.storage.sql.exec('UPDATE tk_files SET size = ?', size);
      });
    await fill(TK_HOUSE_QUOTA * 0.9 - 5);
    expect((await send(house, a.cookie, board, PNG)).status).toBe(201); // crosses nine tenths
    expect((await usage()).warn).toBe(true);
    await fill(TK_HOUSE_QUOTA);
    const res = await send(house, a.cookie, board, PNG);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'tk_quota_full' });
  });

  it('stops every upload, chat files too, at the site-wide limit and warns the monitor before it', async () => {
    const { a, house, board } = await setup();
    const level = () => json<{ level: number }>(api('/api/health/files'));
    await ledger().setFileUsage('otherhouse', SITE_FILE_WARN[0]);
    expect(await level()).toEqual({ level: 1 });
    await ledger().setFileUsage('otherhouse', SITE_FILE_WARN[1]);
    expect(await level()).toEqual({ level: 2 });
    await ledger().setFileUsage('otherhouse', SITE_FILE_STOP - 3);
    const res = await send(house, a.cookie, board, PNG);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'site_full' });
    const chat = await SELF.fetch(`${ORIGIN}/api/houses/${house}/files?name=a.png`, {
      method: 'POST',
      headers: { Cookie: a.cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
      body: PNG,
    });
    expect(chat.status).toBe(409);
    // the refused upload left nothing behind
    expect(await space(house).taskFileUsage()).toBe(0);
    await ledger().setFileUsage('otherhouse', 0);
    expect(await level()).toEqual({ level: 0 });
    expect((await send(house, a.cookie, board, PNG)).status).toBe(201);
  });

  it('recounts what houses already hold, and forgets a house that is deleted', async () => {
    const { a, house, board } = await setup();
    await uploaded(send(house, a.cookie, board, PNG));
    await ledger().setFileUsage(house, 0); // as before this feature: the counter knows nothing
    await runInDurableObject(ledger(), (_o, s) => {
      s.storage.sql.exec('UPDATE file_recount SET cursor = ?, at = 0', '');
    });
    await runDurableObjectAlarm(ledger());
    const bytes = () =>
      runInDurableObject(ledger(), (_o, s) =>
        s.storage.sql.exec<{ bytes: number }>('SELECT bytes FROM file_bytes WHERE house = ?', house).toArray(),
      );
    await waitFor(async () => (await bytes())[0]?.bytes === PNG.length);
    await space(house).adminErase();
    expect(await bytes()).toEqual([]);
    expect(await stored(house)).toBe(0);
  });

  it('reads one byte range and no other kind', () => {
    expect(byteRange(undefined, 10)).toBeNull();
    expect(byteRange('bytes=0-1,4-5', 10)).toBeNull();
    expect(byteRange('bytes=-', 10)).toBeNull();
    expect(byteRange('bytes=2-', 10)).toEqual({ from: 2, to: 9 });
    expect(byteRange('bytes=-4', 10)).toEqual({ from: 6, to: 9 });
    expect(byteRange('bytes=2-99', 10)).toEqual({ from: 2, to: 9 });
    expect(byteRange('bytes=5-2', 10)).toBe(false);
  });
});
