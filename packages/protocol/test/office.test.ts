import { safeParse } from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  type ActivityContext,
  applyOffice,
  eraseOffice,
  initialOffice,
  type OfficeAction,
  type OfficeState,
  officePhase,
  SpaceClientSchema,
  viewOffice,
} from '../src';

const now = Date.UTC(2026, 11, 12);
const M = 60000;
const owner: ActivityContext = {
  uid: 'first',
  name: 'เจ้าของ',
  members: ['first', 'second'],
  online: ['first', 'second'],
  staff: true,
  owner: true,
  zone: 'meet',
  meetingZones: ['meet', 'rm1'],
  tables: [],
  looks: {},
  now,
};
const other = { ...owner, uid: 'second', name: 'ผู้ร่วม', owner: false, staff: false };
function run(s: OfficeState, a: OfficeAction, ctx = owner): OfficeState {
  const res = applyOffice(s, a, ctx);
  if (typeof res === 'string') throw new Error(res);
  return res;
}
const init = initialOffice();
const start = { kind: 'start', work: 25, rest: 5, rounds: 2 } as const;
const book = { kind: 'book', zone: 'meet', start: now + 30 * M, end: now + 60 * M, title: 'หัวข้อ' } as const;
const present = { kind: 'present', title: 'เรียนรู้ด้วยกัน' } as const;
const ask = { kind: 'ask', id: 1, text: 'ถามได้ไหม' } as const;
const answer = { kind: 'answer', id: 1, question: 2, text: 'ได้เลย' } as const;

describe('office', () => {
  it('validates each action, dropping spoofed identity fields, controls and oversized questions', () => {
    for (const action of [start, book, present, ask, answer, { kind: 'clear' }, { kind: 'attend', id: 3, on: true }])
      expect(safeParse(SpaceClientSchema, { v: 1, t: 'office', action }).success).toBe(true);
    for (const action of [
      { ...start, work: 0 },
      { ...book, zone: 'yard' },
      { ...book, uid: 'first' },
      { ...ask, text: '  ' },
      { ...ask, text: 'a\nb' },
      { ...ask, text: 'ก'.repeat(181) },
      { ...answer, question: -1 },
    ])
      expect(safeParse(SpaceClientSchema, { v: 1, t: 'office', action }).success).toBe(false);
  });
  it('shares the same phase across joins, breaks, reconnects and the final end', () => {
    const s = run(init, start);
    expect(applyOffice(s, start, other)).toBeTypeOf('string');
    const join = { kind: 'join', id: 1, on: true } as const;
    expect(applyOffice(init, join, other)).toBeTypeOf('string');
    const joined = run(run(s, join, other), join, other);
    expect(joined.timer!.participants).toHaveLength(2);
    expect(run(joined, { ...join, on: false }, other).timer).toEqual(s.timer);
    expect(applyOffice(joined, { ...join, on: false }, owner)).toBeTypeOf('string');
    expect(officePhase(joined.timer, now + 25 * M - 1)).toMatchObject({ round: 1, seconds: 1, resting: false });
    expect(officePhase(joined.timer, now + 25 * M)).toMatchObject({ round: 1, seconds: 300, resting: true });
    expect(officePhase(JSON.parse(JSON.stringify(joined.timer)), now + 30 * M)).toMatchObject({
      round: 2,
      resting: false,
    });
    expect(viewOffice(joined, other.uid, now + 60 * M).timer).toBeNull();
    expect(run(joined, start, { ...other, now: now + 60 * M }).timer?.id).toBe(2);
    const stop = { kind: 'stop', id: 1 } as const;
    expect(applyOffice(init, stop, owner)).toBeTypeOf('string');
    expect(applyOffice(joined, stop, other)).toBeTypeOf('string');
    expect(run(joined, stop, { ...other, online: [] }).timer).toBeNull();
    expect(eraseOffice(joined, 'first').timer).toBeNull();
    expect(eraseOffice(joined, 'second').timer).toEqual(s.timer);
  });
  it('limits each person to one help sign and removes expired signs', () => {
    const help = { kind: 'help', text: 'ช่วยดูหน่อย' } as const;
    const s = run(run(run(init, help), help, other), { ...help, text: 'แก้ไข' });
    expect(s.help.map((h) => h.text)).toEqual([help.text, 'แก้ไข']);
    expect(run(s, { kind: 'clear' }).help).toEqual(eraseOffice(s, owner.uid).help);
    expect(viewOffice(s, other.uid, now + 30 * M).help).toEqual([]);
  });
  it('checks the room on the server, rejects overlaps and lets adjacent reservations coexist', () => {
    const s = run(init, book);
    for (const a of [
      book,
      { ...book, start: now + 10 * M, end: now + 31 * M },
      { ...book, start: now + 59 * M, end: now + 90 * M },
      { ...book, zone: 'rm2' },
      { ...book, start: now - 1 },
      { ...book, end: now + 35 * M },
      { ...book, end: now + 300 * M },
    ]) {
      expect(applyOffice(s, a, other)).toBeTypeOf('string');
    }
    const adjacent = run(s, { ...book, start: book.end, end: book.end + 30 * M }, other);
    expect(run(adjacent, { ...book, zone: 'rm1' }, other).bookings).toHaveLength(3);
    expect(viewOffice(adjacent, owner.uid, book.end).bookings).toHaveLength(1);
    expect(run(s, { kind: 'clear' }, { ...owner, meetingZones: [] }).bookings).toEqual([]);
  });
  it('persists attendance, restricts cancellation, and erases authors and attendees', () => {
    const s = run(init, book);
    const attend = { kind: 'attend', id: 1, on: true } as const;
    const cancel = { kind: 'cancel', id: 1 } as const;
    expect(applyOffice(init, attend, owner)).toBeTypeOf('string');
    expect(applyOffice(s, attend, owner)).toBeTypeOf('string');
    const both = run(run(s, attend, other), attend, other);
    expect(both.bookings[0]?.attendees).toEqual(['first', 'second']);
    expect(eraseOffice(both, other.uid)).toEqual(s);
    expect(run(both, { ...attend, on: false }, other)).toEqual(s);
    expect(eraseOffice(both, owner.uid).bookings).toEqual([]);
    expect(applyOffice(both, cancel, other)).toBeTypeOf('string');
    expect(run(both, cancel).bookings).toEqual([]);
  });
  it('only a current organizer or builder can open a stage and only the speaker can answer', () => {
    expect(applyOffice(init, present, { ...owner, zone: 'yard' })).toBeTypeOf('string');
    expect(applyOffice(init, present, other)).toBeTypeOf('string');
    const b = run(init, book, other);
    expect(applyOffice(b, present, other)).toBeTypeOf('string');
    const hosted = run(b, present, { ...other, now: book.start });
    expect(hosted.stages[0]).toMatchObject({ uid: other.uid, until: book.end, booking: 1 });
    expect(run(hosted, { kind: 'cancel', id: 1 }, other).stages).toEqual([]);
    const s = run(init, present);
    expect(applyOffice(s, present, owner)).toBeTypeOf('string');
    expect(applyOffice(s, present, { ...owner, zone: 'rm1' })).toBeTypeOf('string');
    expect(applyOffice(s, ask, owner)).toBeTypeOf('string');
    expect(applyOffice(s, ask, { ...other, zone: 'rm1' })).toBeTypeOf('string');
    const q = run(s, ask, other);
    expect(viewOffice(q, 'second', now, 'rm1').stages[0]?.questions).toEqual([]);
    expect(viewOffice(q, 'second', now, 'meet').stages[0]?.questions[0]?.text).toBe(ask.text);
    expect(applyOffice(run(q, ask, other), ask, other)).toBeTypeOf('string');
    expect(applyOffice(q, answer, other)).toBeTypeOf('string');
    const answered = run(q, answer);
    expect(applyOffice(answered, answer, owner)).toBeTypeOf('string');
    expect(answered.stages[0]?.questions[0]?.answer).toBe(answer.text);
    expect(eraseOffice(answered, owner.uid).stages).toEqual([]);
    expect(eraseOffice(answered, other.uid).stages).toEqual(s.stages);
    expect(viewOffice(answered, 'second', now + 180 * M, 'meet').stages).toEqual([]);
    const end = { kind: 'end', id: 1 } as const;
    expect(applyOffice(init, end, other)).toBeTypeOf('string');
    expect(applyOffice(s, end, other)).toBeTypeOf('string');
    expect(run(s, end).stages).toEqual([]);
    expect(run(s, end, { ...other, online: [] }).stages).toEqual([]);
    expect(run(s, end, { ...other, inZone: [other.uid] }).stages).toEqual([]);
    expect(applyOffice(s, end, { ...other, zone: 'rm1', inZone: [other.uid] })).toBeTypeOf('string');
  });
  it('bounds the question queue and recycles answered slots first', () => {
    let s = run(init, present);
    for (let i = 0; i < 20; i++) s = run(s, ask, { ...other, uid: `participant${i}` });
    expect(applyOffice(s, ask, other)).toBeTypeOf('string');
    const next = run(run(s, answer), ask, other);
    expect(next.stages[0]?.questions).toHaveLength(20);
    expect(next.stages[0]?.questions[0]?.id).toBe(3);
  });
});
