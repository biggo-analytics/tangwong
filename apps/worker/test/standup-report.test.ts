import type { Summary, Update, WorkItem } from '@tangwong/meeting';
import { expect, it } from 'vitest';
import { standupReport } from '../src/standup-report';

const day = '2027-01-02';
const at = (time: string) => Date.parse(`${day}T${time}+07:00`);
const owner = { uid: 'hidden-author', name: 'ข้าว' };
const peer = { uid: 'hidden-helper', name: 'ฟ้า' };
const turn = { ...owner, secs: 60, skipped: false };
const summary: Summary = {
  id: 1001,
  day,
  by: owner,
  startedAt: at('08:45'),
  endedAt: at('09:05'),
  turnSecs: 90,
  turns: [turn],
  blockers: [],
};
const evening = { ...summary, startedAt: at('17:30'), endedAt: at('17:55') };
const note: Update = {
  ...owner,
  day,
  at: at('08:40'),
  yesterday: 'เตรียมข้อมูล',
  today: 'ลองนำเข้า',
  blockers: 'ไฟล์ไม่ครบ',
};
const work: WorkItem = {
  owner,
  id: 'hidden-id',
  zone: 'hidden-room',
  title: 'ตรวจรายการ',
  due: '2027-01-09',
  planDay: day,
  createdAt: at('08:30'),
  updatedAt: at('08:30'),
  revision: 12345,
  status: 'planned',
  result: '',
  remaining: '',
  blocker: '',
  reportDay: '',
  help: '',
};

it('groups confirmed plans and the latest same-day update by person, including absent owners', () => {
  const meeting = { ...summary, turns: [turn, turn], chat: [{ text: 'hidden-chat' }] };
  const updates = [
    note,
    { ...note, at: at('07:00'), today: 'hidden-old' },
    { ...note, at: at('17:00'), today: 'hidden-later' },
    { ...note, day: '2027-01-01', at: at('00:00') - 1, today: 'hidden-yesterday' },
  ];
  const text = standupReport(meeting, updates, [
    work,
    { ...work, id: 'hidden-second', owner: peer, title: 'ทดสอบ\nรายงาน', due: '' },
  ]);
  expect(text).toContain('สรุปสแตนด์อัปรอบเช้า · 2 ม.ค. 2027 · 08:45–09:05 น. (เวลาไทย)');
  expect(text.match(/ข้าว/g)).toHaveLength(1);
  expect(text).toContain('แจ้งว่าทำแล้ว · เตรียมข้อมูล');
  expect(text).toContain('แผนวันนี้ · ลองนำเข้า');
  expect(text).toContain('ติดอยู่ · ไฟล์ไม่ครบ');
  expect(text).toContain('ตรวจรายการ · กำหนดส่ง 9 ม.ค. 2027');
  expect(text).toContain('ฟ้า\n• ทดสอบ รายงาน · ยังไม่ระบุกำหนดส่ง');
  expect(text).not.toMatch(/hidden|12345|รอบเย็น/);
});

it('shows the agreed Bangkok deadline time in both reports without inventing a time on date-only items', () => {
  const timed = { ...work, dueTime: '09:35' };
  expect(standupReport(summary, [], [timed])).toContain('กำหนดส่ง 9 ม.ค. 2027 09:35 น.');
  const text = standupReport(evening, [], [{ ...timed, status: 'done', closedAt: at('16:10:05') }]);
  expect(text).toContain('กำหนดส่ง 9 ม.ค. 2027 09:35 น.\n  ปิดงานแล้ว 16:10:05 น.');
  expect(standupReport(summary, [], [work])).toContain('กำหนดส่ง 9 ม.ค. 2027\n');
});

it('uses actual closure times separately from deadlines, while flagging unconfirmed morning notes', () => {
  const text = standupReport(
    evening,
    [note],
    [
      { ...work, status: 'done', result: 'ตรวจครบ', closedAt: at('15:08:07'), updatedAt: at('16:59') },
      {
        ...work,
        id: 'hidden-next',
        title: 'แก้ไฟล์',
        status: 'blocked',
        reportDay: day,
        result: 'แก้ได้ครึ่งหนึ่ง',
        remaining: 'ขอต้นฉบับใหม่',
        blocker: 'ข้อมูลหาย',
        planDay: '2027-01-03',
        help: 'ตรวจสำเนา',
        helper: peer,
        handoff: { target: { uid: 'hidden-new', name: 'ฝน' }, note: 'รับเอกสารที่ฝ่ายจัดซื้อ' },
      },
    ],
  );
  expect(text).toContain('สรุปสแตนด์อัปรอบเย็น · 2 ม.ค. 2027 · 17:30–17:55');
  expect(text).toContain('ปิดแล้ว 1 งาน · ยังไม่ปิด 1 งาน');
  expect(text).toContain('อัปเดตช่วงเช้า 08:40 น. · ยังไม่มีอัปเดตรอบเย็น');
  expect(text).toContain('ตรวจรายการ · กำหนดส่ง 9 ม.ค. 2027\n  ปิดงานแล้ว 15:08:07 น. · ผลงาน ตรวจครบ');
  expect(text).toContain('ยังไม่ปิด · ติดปัญหา · ผลล่าสุด แก้ได้ครึ่งหนึ่ง');
  expect(text).toContain('ปัญหา · ข้อมูลหาย');
  expect(text).toContain('ทำต่อ 3 ม.ค. 2027 · ขอต้นฉบับใหม่');
  expect(text).toContain('ฟ้า รับช่วยแล้ว · ตรวจสำเนา');
  expect(text).toContain('รอ ฝน รับช่วงต่อ · รับเอกสารที่ฝ่ายจัดซื้อ');
  expect(text).not.toMatch(/16:59|hidden/);
});

it('switches at Bangkok noon and never treats notes or missing, stale or future closures as a confirmed result', () => {
  const meeting = { ...evening, startedAt: at('12:00'), blockers: [{ ...owner, text: 'ปัญหาเดิม' }] };
  const update = { ...note, at: at('12:00'), yesterday: 'ตรวจรายการเสร็จ', blockers: '' };
  for (const closedAt of [undefined, at('00:00') - 1, at('18:00')]) {
    const text = standupReport(meeting, [note, update], [{ ...work, status: 'done', closedAt }]);
    expect(text).toContain('สรุปสแตนด์อัปรอบเย็น');
    expect(text).toContain('อัปเดต 12:00 น.');
    expect(text).toContain('ปิดแล้ว 0 งาน');
    expect(text).toContain('รอยืนยันการปิดงาน');
    expect(text).not.toMatch(/ปิดงานแล้ว|ช่วงเช้า|ปัญหาเดิม|ไฟล์ไม่ครบ/);
  }
  expect(standupReport(meeting, [update], [{ ...work, status: 'working', closedAt: at('12:01') }])).not.toContain(
    'ปิดงานแล้ว',
  );
});

it('distinguishes a pending helper from an accepted request and marks missing progress', () => {
  const text = standupReport(
    evening,
    [],
    [
      { ...work, incident: true, blocker: 'ออกใบเสร็จไม่ได้', help: 'ตรวจสถานะระบบ', target: peer },
      { ...work, id: 'hidden-other', title: 'ทดสอบซ้ำ', help: 'ขออาสาสมัคร' },
    ],
  );
  expect(text).toContain('เหตุขัดข้อง · ตรวจรายการ');
  expect(text).toContain('ผลกระทบ · ออกใบเสร็จไม่ได้');
  expect(text).toContain('รอ ฟ้า ตอบรับ · ตรวจสถานะระบบ');
  expect(text).toContain('รอคนช่วย · ขออาสาสมัคร');
  expect(text).toContain('ยังไม่มีรายงานความคืบหน้าวันนี้');
  expect(text).toContain('ขั้นต่อไป · รอยืนยัน');
  expect(text).not.toMatch(/รับช่วยแล้ว|ปิดงานแล้ว/);
});

it('looks at the owner’s progress time even after a helper accepts in the afternoon', () => {
  const open: WorkItem = {
    ...work,
    status: 'working',
    reportDay: day,
    reportedAt: at('11:59'),
    updatedAt: at('16:30'),
    remaining: 'ตรวจจำนวน',
    help: 'ตรวจสำเนา',
    helper: peer,
  };
  const text = standupReport(evening, [], [open]);
  expect(text).toContain('รายงานเมื่อ 11:59 น. · ยังไม่มีอัปเดตรอบเย็น');
  expect(text).not.toContain('16:30');
  expect(standupReport(evening, [], [{ ...open, reportedAt: at('12:00') }])).not.toContain('ยังไม่มีอัปเดตรอบเย็น');
  expect(standupReport(evening, [], [{ ...open, reportedAt: undefined }])).toContain('ไม่ทราบเวลารายงาน');
});

it('retains a morning blocker as history when the owner has since closed every item', () => {
  const text = standupReport(
    evening,
    [note],
    [{ ...work, status: 'done', closedAt: at('17:42'), result: 'ได้ไฟล์ครบแล้ว' }],
  );
  expect(text).toContain('ปัญหาที่แจ้งช่วงเช้า · ไฟล์ไม่ครบ');
  expect(text).toContain('ปิดงานแล้ว 17:42:00 น. · ผลงาน ได้ไฟล์ครบแล้ว');
  expect(text).not.toMatch(/ติดอยู่|ยังไม่มีอัปเดตรอบเย็น/);
});

it('keeps a blocker snapshot and update-only contributors without inventing progress for silent attendees', () => {
  const meeting = { ...summary, blockers: [{ uid: 'hidden-third', name: 'ลม', text: 'รออนุมัติ' }] };
  const text = standupReport(meeting, [{ ...note, ...peer }], []);
  expect(text).toContain('ข้าว\nยังไม่มีอัปเดตวันนี้');
  expect(text).toContain('ฟ้า\nอัปเดต 08:40 น.');
  expect(text).toContain('ลม\nปัญหาที่แจ้งไว้ · รออนุมัติ');
  expect(standupReport({ ...summary, turns: [] }, [], [])).toContain('ยังไม่มีรายการงานหรืออัปเดตวันนี้');
});
