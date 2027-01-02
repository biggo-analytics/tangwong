import { env, runInDurableObject } from 'cloudflare:test';
import { NOTE_PINS } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { migrateHouse } from '../src/space-schema';
import { api, setSchemaBefore } from './helpers';
import { fileStatus, open, picture, textFile, trio } from './note-kit';

it('posts a note with its own pictures, shows them to everyone and on the next welcome', async () => {
  const { b, id, ca, cb, a } = await trio();
  const p1 = await picture(id, b.cookie);
  const p2 = await picture(id, b.cookie);
  cb.send({ t: 'note.add', text: 'มีรูป', color: 1, pics: [p1, p2, p1] });
  const note = (await ca.next('note', (m) => m.note.text === 'มีรูป')).note;
  expect(note.pics).toEqual([p1, p2]);
  expect(note.pinned).toBeUndefined();
  expect(await fileStatus(id, a.cookie, p1)).toBe(200);
  const again = await (await open(id, a.cookie)).next('welcome');
  expect(again.notes.find((n) => n.id === note.id)?.pics).toEqual([p1, p2]);
});

it("refuses someone else's picture and a file that is not a picture", async () => {
  const { a, b, id, ca, cb } = await trio();
  const mine = await picture(id, a.cookie);
  cb.send({ t: 'note.add', text: 'ของคนอื่น', color: 0, pics: [mine] });
  expect((await cb.next('error')).code).toBe('bad_pics');
  const txt = await textFile(id, b.cookie);
  cb.send({ t: 'note.add', text: 'ไม่ใช่รูป', color: 0, pics: [txt] });
  expect((await cb.next('error')).code).toBe('bad_pics');
  expect(ca.msgs.some((m) => m.t === 'note')).toBe(false);
});

it('lets the writer or staff pin, refuses others, and caps the pins', async () => {
  const { id, ca, cb, cc } = await trio();
  cb.send({ t: 'note.add', text: 'โน้ตของบอย', color: 0 });
  const note = (await ca.next('note')).note;
  cc.send({ t: 'note.pin', id: note.id, on: true });
  expect((await cc.next('error')).code).toBe('not_allowed');
  cb.send({ t: 'note.pin', id: note.id, on: true });
  expect((await ca.next('note', (m) => m.note.id === note.id && m.note.pinned === true)).note.pinned).toBe(true);
  ca.send({ t: 'note.pin', id: note.id, on: false });
  expect((await cb.next('note', (m) => m.note.id === note.id && !m.note.pinned)).note.pinned).toBeUndefined();
  // the owner has the board permission: pin the writer's note
  ca.send({ t: 'note.pin', id: note.id, on: true });
  await cb.next('note', (m) => m.note.pinned === true);
  // up to NOTE_PINS stay pinned
  for (let i = 1; i < NOTE_PINS; i++) {
    cb.send({ t: 'note.add', text: `ติด ${i}`, color: 0 });
    const n = (await cb.next('note', (m) => m.note.text === `ติด ${i}`)).note;
    cb.send({ t: 'note.pin', id: n.id, on: true });
    await cb.next('note', (m) => m.note.id === n.id && m.note.pinned === true);
  }
  cb.send({ t: 'note.add', text: 'เกินโควตา', color: 0 });
  const extra = (await cb.next('note', (m) => m.note.text === 'เกินโควตา')).note;
  cb.send({ t: 'note.pin', id: extra.id, on: true });
  expect((await cb.next('error')).code).toBe('note_pins_full');
  cb.send({ t: 'note.pin', id: 999_999, on: true });
  expect((await cb.next('error')).code).toBe('no_note');
  expect(id).toBeTruthy();
});

it('deletes the pictures with the note, but keeps one another note still shows', async () => {
  const { a, b, id, ca, cb } = await trio();
  const shared = await picture(id, b.cookie);
  const solo = await picture(id, b.cookie);
  cb.send({ t: 'note.add', text: 'หนึ่ง', color: 0, pics: [shared, solo] });
  const one = (await ca.next('note', (m) => m.note.text === 'หนึ่ง')).note;
  cb.send({ t: 'note.add', text: 'สอง', color: 0, pics: [shared] });
  await ca.next('note', (m) => m.note.text === 'สอง');
  cb.send({ t: 'note.del', id: one.id });
  await ca.next('note.del');
  await expect.poll(() => fileStatus(id, a.cookie, solo)).toBe(404);
  expect(await fileStatus(id, a.cookie, shared)).toBe(200);
});

it('erases a member’s note pictures with the rest of their data', async () => {
  const { a, b, id, ca, cb } = await trio();
  const p = await picture(id, b.cookie);
  cb.send({ t: 'note.add', text: 'ลบฉัน', color: 0, pics: [p] });
  await ca.next('note', (m) => m.note.text === 'ลบฉัน');
  expect((await api(`/api/houses/${id}/forget-me`, { body: {}, cookie: b.cookie })).status).toBe(200);
  expect((await ca.next('purge')).uid).toBe(b.uid);
  expect(await fileStatus(id, a.cookie, p)).toBe(404);
});

it('still reads a note stored before pictures and pins existed', async () => {
  const { id, a } = await trio();
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(id)), (_o, state) => {
    const sql = state.storage.sql;
    sql.exec('ALTER TABLE notes DROP COLUMN pics');
    sql.exec('ALTER TABLE notes DROP COLUMN pinned');
    setSchemaBefore(sql, 'boardCards');
    sql.exec("INSERT INTO notes(uid, name, text, color, at) VALUES ('old', 'เก่า', 'โน้ตเก่า', 2, 1)");
    migrateHouse(state.storage);
    migrateHouse(state.storage);
  });
  const w = await (await open(id, a.cookie)).next('welcome');
  const old = w.notes.find((n) => n.text === 'โน้ตเก่า');
  expect(old).toEqual({ id: expect.any(Number), uid: 'old', name: 'เก่า', text: 'โน้ตเก่า', color: 2, at: 1 });
});

it('keeps a private picture private, even when the uploader tries to attach it', async () => {
  const { a, b, c, id, ca, cb } = await trio();
  const dm = await picture(id, b.cookie, c.uid);
  cb.send({ t: 'note.add', text: 'รูปส่วนตัว', color: 1, pics: [dm] });
  expect((await cb.next('error')).code).toBe('bad_pics');
  expect(ca.msgs.some((m) => m.t === 'note')).toBe(false);
  expect(await fileStatus(id, c.cookie, dm)).toBe(200);
  expect(await fileStatus(id, a.cookie, dm)).toBe(404);
});

it('retains 60 recent notes and older pins across gaps, and removes expired pictures from live sessions', async () => {
  const { a, b, id, ca, cb } = await trio();
  cb.send({ t: 'note.add', text: 'ปักหมุด', color: 0 });
  const pin = (await ca.next('note')).note;
  ca.send({ t: 'note.pin', id: pin.id, on: true });
  await ca.next('note', (m) => m.note.pinned === true);
  const img = await picture(id, b.cookie);
  cb.send({ t: 'note.add', text: 'รูปเก่า', color: 0, pics: [img] });
  const old = (await ca.next('note')).note;
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(id)), (_, state) => {
    const sql = state.storage.sql;
    for (let i = 0; i < 58; i++)
      sql.exec("INSERT INTO notes(id, uid, name, text, color, at) VALUES (?, 'u', 'เก่า', 'ข้อความ', 0, 1)", i + 100);
  });
  cb.send({ t: 'note.add', text: 'ก่อนครบ', color: 0 });
  await ca.next('note', (m) => m.note.text === 'ก่อนครบ');
  const full = await (await open(id, a.cookie)).next('welcome');
  expect(full.notes).toHaveLength(61);
  expect(full.notes[0]).toMatchObject({ id: pin.id, pinned: true });
  expect(full.notes.at(-1)).toEqual(old);
  cb.send({ t: 'note.add', text: 'ครบ', color: 0 });
  expect((await ca.next('note.del')).id).toBe(old.id);
  await expect.poll(() => fileStatus(id, a.cookie, img)).toBe(404);
  const again = await (await open(id, a.cookie)).next('welcome');
  expect(again.notes).toHaveLength(61);
  expect(again.notes[0]).toMatchObject({ id: pin.id, pinned: true });
  expect(again.notes.some((n) => n.id === old.id)).toBe(false);
});

it('retains a picture until both its vote and its note are gone', async () => {
  const { a, id, ca } = await trio();
  const pic = await picture(id, a.cookie);
  ca.send({ t: 'note.add', text: 'รูปในโหวต', color: 0, pics: [pic] });
  const note = (await ca.next('note')).note;
  ca.send({
    t: 'social',
    action: {
      kind: 'choice.new',
      title: 'เลือกแบบ',
      closeAt: Date.now() + 86_400_000,
      share: false,
      ch: 0,
      multi: false,
      named: true,
      options: [{ name: 'ก', pic }, { name: 'ข' }],
    },
  });
  const first = (await ca.next('social.view', (m) => !!m.view.votes?.length)).view.votes![0]!;
  ca.send({ t: 'social', action: { kind: 'vote.del', id: first.id } });
  await ca.next('social.view', (m) => !m.view.votes?.length);
  expect(await fileStatus(id, a.cookie, pic)).toBe(200);
  ca.send({ t: 'note.del', id: note.id });
  await ca.next('note.del');
  await expect.poll(() => fileStatus(id, a.cookie, pic)).toBe(404);
});
