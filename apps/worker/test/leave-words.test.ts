import type { LvNoticeKind, LvNoticeMore } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import {
  type LeaveFacts,
  leaveMail,
  leaveWhat,
  noticeText,
  standWords,
  waitingMail,
  waitingText,
} from '../src/leave-words';

const facts: LeaveFacts = {
  id: 7,
  no: '2570/0007',
  name: 'มด',
  type: 'ลาพักร้อน',
  from: '2027-01-04',
  to: '2027-01-06',
  part: 'full',
  t1: '',
  t2: '',
  mins: 3 * 480,
};
const said = { actor: 'ตุ่น', note: false };
const fact = (f: LeaveFacts, name: string) =>
  leaveMail('wait', '', f, said)!.facts!.find(([label]) => label === name)?.[1];

it('says how long and when, with the year in a mail', () => {
  expect(leaveWhat(facts)).toBe('ลาพักร้อน 4–6 ม.ค. · 3 วัน');
  expect(leaveWhat({ ...facts, from: '2026-12-30' })).toBe('ลาพักร้อน 30 ธ.ค.–6 ม.ค. · 3 วัน');
  expect(leaveWhat({ ...facts, to: facts.from, mins: 240 })).toBe('ลาพักร้อน 4 ม.ค. · 0.5 วัน');
  expect(leaveWhat({ ...facts, to: facts.from, mins: 90 })).toBe('ลาพักร้อน 4 ม.ค. · 1.5 ชม.');
  const one = { ...facts, to: facts.from };
  expect(fact(facts, 'วันที่')).toBe('4 ม.ค. ถึง 6 ม.ค. 2570');
  expect(fact({ ...facts, part: 'pm' }, 'วันที่')).toBe('4 ม.ค. (ครึ่งบ่าย) ถึง 6 ม.ค. 2570');
  expect(fact({ ...facts, part: 'am' }, 'วันที่')).toBe('4 ม.ค. ถึง 6 ม.ค. 2570 (ครึ่งเช้า)');
  expect(fact({ ...facts, from: '2026-12-30' }, 'วันที่')).toBe('30 ธ.ค. 2569 ถึง 6 ม.ค. 2570');
  expect(fact(one, 'วันที่')).toBe('4 ม.ค. 2570');
  expect(fact({ ...one, part: 'am' }, 'วันที่')).toBe('4 ม.ค. 2570 ครึ่งเช้า');
  expect(fact({ ...one, part: 'hours', t1: '09:00', t2: '10:30' }, 'วันที่')).toBe('4 ม.ค. 2570 09:00–10:30 น.');
});

it('has a sentence and a mail for everything that is told', () => {
  const all: [LvNoticeKind, LvNoticeMore | ''][] = [
    ['wait', ''],
    ['wait', 'edit'],
    ['wait', 'undo'],
    ['wait', 'remind'],
    ['wait', 'nudge'],
    ['wait', 'rise'],
    ['ok', ''],
    ['no', ''],
    ['no', 'back'],
    ['no', 'kept'],
    ['cancelled', ''],
    ['cancelled', 'undone'],
    ['cancelled', 'cover'],
    ['auto', ''],
    ['auto', 'cover'],
    ['auto', 'filed'],
    ['auto', 'file'],
  ];
  const texts = all.map(([kind, more]) => noticeText(kind, more, facts, 'ตุ่น'));
  expect(new Set(texts).size).toBe(texts.length);
  for (const [i, [kind, more]] of all.entries()) {
    const mail = leaveMail(kind, more, facts, { ...said, note: true, step: '1 จาก 2', returns: '2027-01-07' });
    if (more === 'file') {
      expect(mail).toBeNull(); // the bell is enough for a document
      continue;
    }
    expect(mail).toMatchObject({
      about: 'leave',
      subject: texts[i],
      button: kind === 'wait' ? 'ดูและตอบคำขอ' : 'เปิดใบลา',
    });
    // that there is a message is said, and not what it says
    expect(mail!.lines[1]).toBe('ตุ่น เขียนข้อความถึงคุณด้วย เปิดอ่านได้ในบ้าน');
    const labels = mail!.facts!.map(([label]) => label);
    expect(labels.includes('ขั้นอนุมัติ')).toBe(kind === 'wait');
    expect(labels.includes('ผู้ตอบ')).toBe(['ok', 'no', 'undone', 'kept'].includes(more || kind));
    expect(labels.includes('กลับมาทำงาน')).toBe(kind === 'ok' || more === 'cover');
    // whoever looks after the work does not learn what kind of leave it is
    expect(JSON.stringify(mail).includes('ลาพักร้อน')).toBe(more !== 'cover');
  }
});

it('puts what waits into one mail, ten lines at most', () => {
  expect(waitingText(3)).toBe('มีคำขอลา 3 รายการรอคุณตอบ');
  const few = waitingMail([facts, { ...facts, id: 8, name: 'ต้น' }]);
  expect(few.facts).toEqual([
    ['มด', 'ลาพักร้อน 4–6 ม.ค. · 3 วัน'],
    ['ต้น', 'ลาพักร้อน 4–6 ม.ค. · 3 วัน'],
  ]);
  expect(few.notes).toBeUndefined();
  const many = waitingMail(Array.from({ length: 12 }, () => facts));
  expect(many.facts).toHaveLength(10);
  expect(many.notes).toEqual(['และอีก 2 รายการ']);
});

it('tells somebody that they answer in the place of another', () => {
  const { text, mail } = standWords('ตุ่น', '2027-01-04', '2027-01-04');
  expect(text).toBe('ตุ่น ให้คุณตอบคำขอลาแทน 4 ม.ค.');
  expect(mail.facts).toEqual([
    ['แทน', 'ตุ่น'],
    ['ตั้งแต่', '4 ม.ค. 2570'],
    ['ถึง', '4 ม.ค. 2570'],
  ]);
});
