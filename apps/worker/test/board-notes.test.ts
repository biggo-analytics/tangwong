import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { NOTE_PINS, type SharedFile, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, ORIGIN, signup } from './helpers';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const open = (id: string, cookie: string) => connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);

/** A picture for a note: stored like a vote option picture (a quiet house file). */
async function picture(house: string, cookie: string): Promise<string> {
  const q = new URLSearchParams({ name: 'p.png', type: 'image/png', quiet: '1' });
  const r = await SELF.fetch(`${ORIGIN}/api/houses/${house}/files?${q}`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
    body: PNG,
  });
  expect(r.status).toBe(201);
  return ((await r.json()) as { file: SharedFile }).file.id;
}
const fileStatus = async (house: string, cookie: string, id: string) =>
  (await api(`/api/houses/${house}/files/${id}`, { cookie })).status;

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
  return { a, b, c, id, ca, cb, cc };
}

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
  const q = new URLSearchParams({ name: 'a.txt', type: 'text/plain', quiet: '1' });
  const up = await SELF.fetch(`${ORIGIN}/api/houses/${id}/files?${q}`, {
    method: 'POST',
    headers: { Cookie: b.cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
    body: 'hello',
  });
  const txt = ((await up.json()) as { file: SharedFile }).file.id;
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
    state.storage.sql.exec("INSERT INTO notes(uid, name, text, color, at) VALUES ('old', 'เก่า', 'โน้ตเก่า', 2, 1)");
  });
  const w = await (await open(id, a.cookie)).next('welcome');
  const old = w.notes.find((n) => n.text === 'โน้ตเก่า');
  expect(old).toEqual({ id: expect.any(Number), uid: 'old', name: 'เก่า', text: 'โน้ตเก่า', color: 2, at: 1 });
});
