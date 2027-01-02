import type { CalEntry, CalNoticeKind } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { type CalFacts, calMail, calText, morning, shortWhen } from '../src/calendar-words';

/* What the calendar says in the bell, on a lock screen and in a mail (ADR 0057). */

const facts: CalFacts = {
  id: 7,
  kind: 'meet',
  time: { title: 'ประชุมทีม', day: '2027-01-04', t1: 570, mins: 45, note: 'เรื่องเงินเดือน' },
  where: 'ห้องประชุม',
  first: '2027-01-04',
};
const whole: CalFacts = { ...facts, kind: 'day', time: { title: 'ส่งภาษี', day: '2027-01-29' }, where: '' };

it('says when something is in as few words as possible', () => {
  expect(shortWhen(facts.time)).toBe('จ. 4 ม.ค. 09:30 น.');
  expect(shortWhen(whole.time)).toBe('ศ. 29 ม.ค.');
  expect(shortWhen({ ...whole.time, days: 3 })).toBe('ศ. 29 ม.ค.–31 ม.ค.');
});

it('has one sentence for each thing that happens', () => {
  const say = (kind: CalNoticeKind, f = facts) => calText(kind, f, 'มด');
  expect(say('new')).toBe('มด ชวนคุณ: ประชุมทีม · จ. 4 ม.ค. 09:30 น.');
  expect(say('edit')).toBe('มด เปลี่ยนนัด ประชุมทีม เป็น จ. 4 ม.ค. 09:30 น. ที่ห้องประชุม');
  expect(say('edit', { ...facts, where: '' })).toBe('มด เปลี่ยนนัด ประชุมทีม เป็น จ. 4 ม.ค. 09:30 น.');
  expect(say('gone')).toBe('มด ยกเลิกนัด ประชุมทีม · จ. 4 ม.ค. 09:30 น.');
  expect(say('yes')).toBe('มด จะมา ประชุมทีม · จ. 4 ม.ค. 09:30 น.');
  expect(say('maybe')).toBe('มด อาจจะมา ประชุมทีม · จ. 4 ม.ค. 09:30 น.');
  expect(say('no')).toBe('มด มาไม่ได้: ประชุมทีม · จ. 4 ม.ค. 09:30 น.');
  const soon = (left: number, f = facts) => calText('soon', f, '', left).split(':')[0];
  expect(calText('soon', facts, '', 15)).toBe('อีก 15 นาที: ประชุมทีม · 09:30 น. · ห้องประชุม');
  expect([0, 59, 60, 1440].map((left) => soon(left))).toEqual(['ถึงเวลา', 'อีก 59 นาที', 'อีก 1 ชั่วโมง', 'อีก 1 วัน']);
  expect(calText('soon', whole, '', 0)).toBe('วันนี้: ส่งภาษี');
  expect([1440, 2880].map((left) => soon(left, whole))).toEqual(['พรุ่งนี้', 'อีก 2 วัน']);
});

it('sends by mail what somebody has to know in time, without the note', () => {
  for (const kind of ['yes', 'maybe', 'no', 'soon'] as const) expect(calMail(kind, facts, 'มด')).toBeNull();
  const invite = calMail('new', { ...facts, rule: { unit: 'week', every: 1 } }, 'มด')!;
  expect(invite).toMatchObject({ about: 'calendar', title: 'มีคนชวนคุณ', button: 'ดูและตอบนัด' });
  expect(invite.facts).toEqual([
    ['เรื่อง', 'ประชุมทีม'],
    ['เวลา', 'จันทร์ 4 ม.ค. 2570 · 09:30–10:15 น.'],
    ['ซ้ำ', 'ทุกสัปดาห์ วันจันทร์'],
    ['ที่', 'ห้องประชุม'],
    ['ผู้ชวน', 'มด'],
  ]);
  expect(JSON.stringify(invite)).not.toContain('เงินเดือน');
  expect(calMail('edit', whole, 'มด')).toMatchObject({ title: 'นัดของคุณเปลี่ยน', button: 'เปิดนัด' });
  const gone = calMail('gone', whole, 'มด')!;
  expect(gone).toMatchObject({ title: 'นัดของคุณถูกยกเลิก', button: 'เปิดปฏิทิน' });
  expect(gone.facts).toEqual([
    ['เรื่อง', 'ส่งภาษี'],
    ['เวลา', 'ศุกร์ 29 ม.ค. 2570'],
    ['ผู้แจ้ง', 'มด'],
  ]);
});

it('puts the day of one person into a line and a mail', () => {
  const today = '2027-01-04';
  const entry = (k: CalEntry['k'], title: string, more: Partial<CalEntry> = {}): CalEntry => ({
    ...{ k, id: title, title, day: today },
    ...more,
  });
  expect(morning([], today)).toBeNull();
  // nothing of their own, and still good to know
  const quiet = morning([], today, ['มด', 'มด', 'ต้น'])!;
  expect(quiet.text).toBe('วันนี้: ลา 2 คน');
  expect(quiet.mail).toMatchObject({ title: 'วันนี้ไม่มีนัด', facts: [['ลา', 'มด, ต้น']] });
  expect(quiet.mail.subject).toBe('วันนี้ไม่มีนัด · จันทร์ 4 ม.ค. 2570');

  const rows = [
    entry('day', 'วันเปิดตัว', { day: '2027-01-03', days: 3 }),
    entry('card', 'ส่งแบบ', { t1: 1020, board: 'งานเปิดตัว' }),
    entry('card', 'เสร็จแล้ว', { done: true }),
    entry('check', 'เลือกรูป'),
    // what a team room has to do by today counts the same
    entry('trello', 'ตรวจงาน', { t1: 1080, board: 'งานลูกค้า' }),
    entry('job', 'เขียนสรุป'),
    entry('job', 'ส่งไปแล้ว', { done: true }),
    // it began yesterday evening and is over by now
    entry('meet', 'ดูดาว', { day: '2027-01-03', t1: 1380, mins: 120 }),
    entry('daily', 'สแตนด์อัป', { t1: 570 }),
    entry('meet', 'คุยแผนงาน', { t1: 600, place: 'ร้านกาแฟ' }),
  ];
  const day = morning(rows, today)!;
  expect(day.text).toBe('วันนี้: วันเปิดตัว · 09:30 สแตนด์อัป · 10:00 คุยแผนงาน · ครบกำหนด 4 งาน');
  expect(day.mail.title).toBe('วันนี้มี 7 เรื่อง');
  expect(day.mail.facts).toEqual([
    ['ทั้งวัน', 'วันเปิดตัว'],
    ['09:30 น.', 'สแตนด์อัป'],
    ['10:00 น.', 'คุยแผนงาน · ร้านกาแฟ'],
    ['ครบกำหนด', 'ส่งแบบ · งานเปิดตัว'],
    ['ครบกำหนด', 'เลือกรูป'],
    ['ครบกำหนด', 'ตรวจงาน · งานลูกค้า'],
    ['ครบกำหนด', 'เขียนสรุป'],
  ]);
  expect(day.mail.notes).toBeUndefined();

  // a full day: the lock screen gets the first of it, and the mail not all either
  const full = Array.from({ length: 11 }, (_, i) => entry('meet', `นัด ${i + 1}`, { t1: 540 + i * 30 }));
  const busy = morning(full, today, ['มด'])!;
  expect(busy.text).toBe('วันนี้: 09:00 นัด 1 · 09:30 นัด 2 · 10:00 นัด 3 · 10:30 นัด 4 · อีก 7 เรื่อง · ลา 1 คน');
  expect(busy.mail.facts).toHaveLength(9);
  expect(busy.mail.facts!.at(-1)).toEqual(['ลา', 'มด']);
  expect(busy.mail.notes).toEqual(['และอีก 3 เรื่อง']);
});
