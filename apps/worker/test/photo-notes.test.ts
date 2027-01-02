import { env, runInDurableObject } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { api, setSchemaBefore } from './helpers';
import { fileStatus, open, picture, textFile, trio } from './note-kit';

it('posts a note that is a picture alone, and refuses one with nothing in it', async () => {
  const { a, b, id, ca, cb } = await trio();
  const p = await picture(id, b.cookie);
  cb.send({ t: 'note.add', color: 2, pics: [p] });
  const note = (await ca.next('note')).note;
  expect(note).toMatchObject({ text: '', pics: [p], uid: b.uid });
  const w = await (await open(id, a.cookie)).next('welcome');
  expect(w.notes.find((n) => n.id === note.id)).toMatchObject({ text: '', pics: [p] });
  // an old client always sends text, and still works
  cb.send({ t: 'note.add', text: 'ข้อความเดิม', color: 0 });
  expect((await ca.next('note', (m) => m.note.text === 'ข้อความเดิม')).note.pics).toBeUndefined();
  // blank text and no picture is nothing at all
  cb.send({ t: 'note.add', text: '   ', color: 0 });
  expect((await cb.next('error')).code).toBe('bad_message');
  cb.send({ t: 'note.add', color: 0, pics: [] });
  expect((await cb.next('error')).code).toBe('bad_message');
});

it('posts a comment that is a picture alone, in the thread and for a reply too', async () => {
  const { b, c, id, ca, cb, cc } = await trio();
  cb.send({ t: 'note.add', text: 'โน้ตของบอย', color: 0 });
  const note = (await ca.next('note')).note;
  const p = await picture(id, c.cookie);
  cc.send({ t: 'note.comment.add', id: note.id, pic: p });
  const first = (await ca.next('note.comment')).c;
  expect(first).toMatchObject({ text: '', pic: p, uid: c.uid });
  expect((await ca.next('note', (m) => m.note.comments === 1)).note.comments).toBe(1);
  expect((await cb.next('note.notice')).kind).toBe('comment');
  const q = await picture(id, b.cookie);
  cb.send({ t: 'note.comment.add', id: note.id, text: 'สวย', pic: q, replyTo: first.id });
  expect((await cc.next('note.comment', (m) => m.c.text === 'สวย')).c).toMatchObject({ pic: q, replyTo: first.id });
  ca.send({ t: 'note.comments', id: note.id });
  const thread = await ca.next('note.thread');
  expect(thread.items.map((x) => x.pic)).toEqual([p, q]);
  // nothing at all
  cc.send({ t: 'note.comment.add', id: note.id, text: ' ' });
  expect((await cc.next('error')).code).toBe('bad_message');
});

it("refuses a comment picture that is someone else's, private or not a picture", async () => {
  const { a, b, c, id, ca, cb, cc } = await trio();
  cb.send({ t: 'note.add', text: 'โน้ต', color: 0 });
  const note = (await ca.next('note')).note;
  const mine = await picture(id, a.cookie);
  cc.send({ t: 'note.comment.add', id: note.id, pic: mine });
  expect((await cc.next('error')).code).toBe('bad_pics');
  const dm = await picture(id, c.cookie, b.uid);
  cc.send({ t: 'note.comment.add', id: note.id, pic: dm });
  expect((await cc.next('error')).code).toBe('bad_pics');
  const txt = await textFile(id, c.cookie);
  cc.send({ t: 'note.comment.add', id: note.id, pic: txt });
  expect((await cc.next('error')).code).toBe('bad_pics');
  expect(ca.msgs.some((m) => m.t === 'note.comment')).toBe(false);
});

it('deletes the comment picture with the comment, unless a note still shows it', async () => {
  const { a, c, id, ca, cb, cc } = await trio();
  cb.send({ t: 'note.add', text: 'โน้ต', color: 0 });
  const note = (await ca.next('note')).note;
  const solo = await picture(id, c.cookie);
  const shared = await picture(id, c.cookie);
  cc.send({ t: 'note.comment.add', id: note.id, pic: solo });
  const one = (await ca.next('note.comment')).c;
  cc.send({ t: 'note.comment.add', id: note.id, pic: shared });
  const two = (await ca.next('note.comment', (m) => m.c.pic === shared)).c;
  // the same picture is also on one of their own notes
  cc.send({ t: 'note.add', color: 0, pics: [shared] });
  await ca.next('note', (m) => m.note.uid === c.uid);
  cc.send({ t: 'note.comment.del', id: one.id });
  await ca.next('note.comment.del', (m) => m.id === one.id);
  await expect.poll(() => fileStatus(id, a.cookie, solo)).toBe(404);
  cc.send({ t: 'note.comment.del', id: two.id });
  await ca.next('note.comment.del', (m) => m.id === two.id);
  await cb.next('note.comment.del', (m) => m.id === two.id);
  expect(await fileStatus(id, a.cookie, shared)).toBe(200);
});

it('drops the picture of a deleted comment that stays as a place for its replies', async () => {
  const { a, c, id, ca, cb, cc } = await trio();
  cb.send({ t: 'note.add', text: 'โน้ต', color: 0 });
  const note = (await ca.next('note')).note;
  const p = await picture(id, c.cookie);
  cc.send({ t: 'note.comment.add', id: note.id, pic: p });
  const first = (await ca.next('note.comment')).c;
  ca.send({ t: 'note.comment.add', id: note.id, text: 'ตอบ', replyTo: first.id });
  await ca.next('note.comment', (m) => m.c.text === 'ตอบ');
  cc.send({ t: 'note.comment.del', id: first.id });
  expect((await ca.next('note.comment.del', (m) => m.id === first.id)).gone).toBe(true);
  await expect.poll(() => fileStatus(id, a.cookie, p)).toBe(404);
  ca.send({ t: 'note.comments', id: note.id });
  const gone = (await ca.next('note.thread')).items.find((x) => x.id === first.id);
  expect(gone).toMatchObject({ gone: true, text: '', uid: '' });
  expect(gone?.pic).toBeUndefined();
});

it('drops other people’s comment pictures when their note goes', async () => {
  const { a, id, ca, cb, cc, c } = await trio();
  cb.send({ t: 'note.add', text: 'โน้ต', color: 0 });
  const note = (await ca.next('note')).note;
  const p = await picture(id, c.cookie);
  cc.send({ t: 'note.comment.add', id: note.id, pic: p });
  await ca.next('note.comment');
  cb.send({ t: 'note.del', id: note.id });
  await ca.next('note.del');
  await expect.poll(() => fileStatus(id, a.cookie, p)).toBe(404);
});

it('erases a member’s comment pictures with the rest of their data', async () => {
  const { a, c, id, ca, cb, cc } = await trio();
  cb.send({ t: 'note.add', text: 'โน้ต', color: 0 });
  const note = (await ca.next('note')).note;
  const p = await picture(id, c.cookie);
  cc.send({ t: 'note.comment.add', id: note.id, pic: p });
  await ca.next('note.comment');
  expect((await api(`/api/houses/${id}/forget-me`, { body: {}, cookie: c.cookie })).status).toBe(200);
  expect((await ca.next('purge')).uid).toBe(c.uid);
  expect(await fileStatus(id, a.cookie, p)).toBe(404);
  const rows = await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(id)), (_o, state) =>
    state.storage.sql.exec("SELECT id FROM note_comments WHERE pic <> ''").toArray(),
  );
  expect(rows).toEqual([]);
});

it('still reads a comment stored before comments could carry a picture', async () => {
  const { id, a } = await trio();
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(id)), (_o, state) => {
    const sql = state.storage.sql;
    sql.exec('ALTER TABLE note_comments DROP COLUMN pic');
    setSchemaBefore(sql, 'commentPics');
    sql.exec("INSERT INTO notes(uid, name, text, color, at) VALUES ('old', 'เก่า', 'โน้ต', 0, 1)");
    sql.exec("INSERT INTO note_comments(note, uid, name, text, at) VALUES (1, 'old', 'เก่า', 'ความเห็นเก่า', 1)");
    migrateHouse(state.storage);
    migrateHouse(state.storage);
  });
  const ca = await open(id, a.cookie);
  await ca.next('welcome');
  ca.send({ t: 'note.comments', id: 1 });
  const items = (await ca.next('note.thread')).items;
  expect(items).toEqual([{ id: expect.any(Number), note: 1, uid: 'old', name: 'เก่า', text: 'ความเห็นเก่า', at: 1 }]);
});
