import { env, runInDurableObject } from 'cloudflare:test';
import { NOTE_COMMENTS_MAX, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, signup } from './helpers';

const open = (id: string, cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);

async function trio() {
  const a = await signup('เจ้าบ้าน');
  const b = await signup('บอย');
  const c = await signup('แพรว');
  const { id } = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, id);
  await inviteAndJoin(a.cookie, c.cookie, id);
  const ca = await open(id, a.cookie);
  const cb = await open(id, b.cookie);
  const cc = await open(id, c.cookie);
  for (const x of [ca, cb, cc]) await x.next('welcome');
  cb.send({ t: 'note.add', text: 'โน้ตของบอย', color: 0 });
  const note = (await ca.next('note')).note;
  await cc.next('note');
  return { a, b, c, id, ca, cb, cc, note };
}

it('hearts a note once per person and takes it back', async () => {
  const { a, c, id, ca, cc, note } = await trio();
  expect(note.hearts).toBeUndefined();
  ca.send({ t: 'note.heart', id: note.id, on: true });
  ca.send({ t: 'note.heart', id: note.id, on: true });
  cc.send({ t: 'note.heart', id: note.id, on: true });
  const both = await ca.next('note', (m) => m.note.hearts?.length === 2);
  expect([...(both.note.hearts ?? [])].sort()).toEqual([a.uid, c.uid].sort());
  ca.send({ t: 'note.heart', id: note.id, on: false });
  // earlier broadcasts are still queued, so wait for the one that leaves only the other person's heart
  const left = await cc.next('note', (m) => m.note.hearts?.length === 1 && m.note.hearts[0] === c.uid);
  expect(left.note.hearts).toEqual([c.uid]);
  ca.send({ t: 'note.heart', id: 999_999, on: true });
  expect((await ca.next('error')).code).toBe('no_note');
  // the hearts come with the next welcome
  const w = await (await open(id, a.cookie)).next('welcome');
  expect(w.notes.find((n) => n.id === note.id)?.hearts).toEqual([c.uid]);
});

it('comments, replies one level deep, and tells the right people', async () => {
  const { a, b, c, ca, cb, cc, note } = await trio();
  cc.send({ t: 'note.comment.add', id: note.id, text: 'ดีมาก\nบรรทัดสอง' });
  const first = (await ca.next('note.comment')).c;
  expect(first).toMatchObject({ note: note.id, uid: c.uid, text: 'ดีมาก\nบรรทัดสอง' });
  expect(first.replyTo).toBeUndefined();
  const told = await cb.next('note.notice');
  expect(told).toMatchObject({ kind: 'comment', note: note.id, name: 'แพรว' });
  expect((await ca.next('note', (m) => m.note.comments === 1)).note.comments).toBe(1);
  // the owner replies: the comment's writer hears a reply, the note's writer hears a comment
  ca.send({ t: 'note.comment.add', id: note.id, text: 'ขอบคุณ', replyTo: first.id });
  const reply = (await cc.next('note.comment', (m) => m.c.text === 'ขอบคุณ')).c;
  expect(reply.replyTo).toBe(first.id);
  expect((await cc.next('note.notice')).kind).toBe('reply');
  expect((await cb.next('note.notice')).kind).toBe('comment');
  // a reply to a reply hangs under the same comment
  cb.send({ t: 'note.comment.add', id: note.id, text: 'ตอบซ้อน', replyTo: reply.id });
  expect((await ca.next('note.comment', (m) => m.c.text === 'ตอบซ้อน')).c.replyTo).toBe(first.id);
  // someone who comments on their own note hears nothing
  cb.send({ t: 'note.comment.add', id: note.id, text: 'ของฉันเอง' });
  await cb.next('note.comment', (m) => m.c.text === 'ของฉันเอง');
  cb.send({ t: 'note.comment.add', id: 999_999, text: 'ไม่มี' });
  expect((await cb.next('error')).code).toBe('no_note');
  cb.send({ t: 'note.comment.add', id: note.id, text: 'ผิด', replyTo: 999_999 });
  expect((await cb.next('error')).code).toBe('no_comment');
  // the thread comes in order
  ca.send({ t: 'note.comments', id: note.id });
  const thread = await ca.next('note.thread');
  expect(thread.items.map((x) => x.text)).toEqual(['ดีมาก\nบรรทัดสอง', 'ขอบคุณ', 'ตอบซ้อน', 'ของฉันเอง']);
  expect(a.uid).not.toBe(b.uid);
});

it('deletes a comment: writer, note writer or staff; one with replies stays as deleted', async () => {
  const { c, ca, cb, cc, note } = await trio();
  cc.send({ t: 'note.comment.add', id: note.id, text: 'หนึ่ง' });
  const one = (await ca.next('note.comment')).c;
  ca.send({ t: 'note.comment.add', id: note.id, text: 'ตอบหนึ่ง', replyTo: one.id });
  const re = (await cc.next('note.comment', (m) => m.c.text === 'ตอบหนึ่ง')).c;
  // the comment's writer can delete it; with no reply it is simply gone
  cb.send({ t: 'note.comment.add', id: note.id, text: 'สอง' });
  const two = (await cc.next('note.comment', (m) => m.c.text === 'สอง')).c;
  cb.send({ t: 'note.comment.del', id: two.id });
  expect((await cc.next('note.comment.del', (m) => m.id === two.id)).gone).toBeUndefined();
  // a comment with a reply stays as "deleted"
  cc.send({ t: 'note.comment.del', id: one.id });
  expect((await ca.next('note.comment.del', (m) => m.id === one.id)).gone).toBe(true);
  expect((await cb.next('note.comment.del', (m) => m.id === one.id)).gone).toBe(true);
  cc.send({ t: 'note.comments', id: note.id });
  const gone = (await cc.next('note.thread')).items.find((x) => x.id === one.id);
  expect(gone).toMatchObject({ gone: true, text: '', uid: '', name: '' });
  expect(c.uid).toBeTruthy();
  // the note's writer (cb) may delete a reply; the deleted parent goes with its last reply
  cb.send({ t: 'note.comment.del', id: re.id });
  await cb.next('note.comment.del', (m) => m.id === re.id);
  expect((await cb.next('note.comment.del', (m) => m.id === one.id)).gone).toBeUndefined();
  // someone else's comment is refused for a member without the board permission
  cb.send({ t: 'note.comment.add', id: note.id, text: 'สาม' });
  const three = (await cc.next('note.comment', (m) => m.c.text === 'สาม')).c;
  cc.send({ t: 'note.comment.del', id: three.id });
  expect((await cc.next('error')).code).toBe('not_allowed');
  // the owner has the board permission
  ca.send({ t: 'note.comment.del', id: three.id });
  await cb.next('note.comment.del', (m) => m.id === three.id);
});

it('keeps at most NOTE_COMMENTS_MAX comments and limits how fast one person writes', async () => {
  const { id, ca, cb, note } = await trio();
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(id)), (_o, state) => {
    for (let i = 0; i < NOTE_COMMENTS_MAX; i++)
      state.storage.sql.exec(
        "INSERT INTO note_comments(note, uid, name, text, at) VALUES (?, 'x', 'x', 'c', 1)",
        note.id,
      );
  });
  ca.send({ t: 'note.comment.add', id: note.id, text: 'เกิน' });
  expect((await ca.next('error')).code).toBe('comments_full');
  cb.send({ t: 'note.add', text: 'อีกอัน', color: 1 });
  const other = (await cb.next('note', (m) => m.note.text === 'อีกอัน')).note;
  for (let i = 0; i < 8; i++) cb.send({ t: 'note.comment.add', id: other.id, text: `ถี่ ${i}` });
  for (let i = 0; i < 8; i++) await cb.next('note.comment');
  cb.send({ t: 'note.comment.add', id: other.id, text: 'เกินอัตรา' });
  expect((await cb.next('error')).code).toBe('rate_limited');
});

it('removes hearts and comments with the note, and a forgotten member’s own', async () => {
  const { a, b, c, id, ca, cb, cc, note } = await trio();
  cc.send({ t: 'note.heart', id: note.id, on: true });
  cc.send({ t: 'note.comment.add', id: note.id, text: 'ของแพรว' });
  const mine = (await ca.next('note.comment')).c;
  ca.send({ t: 'note.comment.add', id: note.id, text: 'ตอบแพรว', replyTo: mine.id });
  await ca.next('note.comment', (m) => m.c.text === 'ตอบแพรว');
  ca.send({ t: 'note.comment.add', id: note.id, text: 'ของเจ้าบ้าน' });
  await ca.next('note.comment', (m) => m.c.text === 'ของเจ้าบ้าน');
  expect((await api(`/api/houses/${id}/forget-me`, { body: {}, cookie: c.cookie })).status).toBe(200);
  await ca.next('purge');
  const rows = await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(id)), (_o, state) => ({
    hearts: state.storage.sql.exec('SELECT uid FROM note_hearts').toArray(),
    comments: state.storage.sql
      .exec<{ text: string; gone: number }>('SELECT text, gone FROM note_comments ORDER BY id')
      .toArray(),
  }));
  expect(rows.hearts).toEqual([]);
  // the comment with a reply stays as deleted, without the writer's words or name
  expect(rows.comments).toEqual([
    { text: '', gone: 1 },
    { text: 'ตอบแพรว', gone: 0 },
    { text: 'ของเจ้าบ้าน', gone: 0 },
  ]);
  // deleting the note deletes the rest
  cb.send({ t: 'note.del', id: note.id });
  await ca.next('note.del');
  const left = await runInDurableObject(
    env.SPACE.get(env.SPACE.idFromName(id)),
    (_o, state) => state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM note_comments').one().n,
  );
  expect(left).toBe(0);
  expect(a.uid).not.toBe(b.uid);
});
