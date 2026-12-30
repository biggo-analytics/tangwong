import type { MeetChat, MeetPerson, Summary, Update, WorkItem } from '@tangwong/meeting';
import { expect, it } from 'vitest';
import { reportClosures } from '../src/reports-rust';
import { standupDraft } from '../src/standup-report';

function standupReport(summary: Summary, updates: Update[], items: WorkItem[]) {
  const { header, text } = standupDraft(summary, updates, items, []);
  return [header, text].join('\n');
}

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
  expect(text).toContain('📝 อัปเดต 08:40 น.\n• แจ้งว่าทำแล้ว — เตรียมข้อมูล\n• แผนวันนี้ — ลองนำเข้า\n• ติดอยู่ — ไฟล์ไม่ครบ\n');
  expect(text).toContain('📋 รายการงาน\n• ตรวจรายการ — กำหนดส่ง 9 ม.ค. 2027');
  expect(text).toContain('ฟ้า\n📋 รายการงาน\n• ทดสอบ รายงาน — ยังไม่ระบุกำหนดส่ง');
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
  expect(text).toContain('📋 ปิดแล้ว 1 งาน · ยังไม่ปิด 1 งาน');
  expect(text).toContain('📝 อัปเดตช่วงเช้า 08:40 น. · ยังไม่มีอัปเดตรอบเย็น');
  expect(text).toContain('• ตรวจรายการ — กำหนดส่ง 9 ม.ค. 2027\n  ปิดงานแล้ว 15:08:07 น. · ผลงาน ตรวจครบ');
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
  expect(text).toContain('• ปัญหาที่แจ้งช่วงเช้า — ไฟล์ไม่ครบ');
  expect(text).toContain('ปิดงานแล้ว 17:42:00 น. · ผลงาน ได้ไฟล์ครบแล้ว');
  expect(text).not.toMatch(/ติดอยู่|ยังไม่มีอัปเดตรอบเย็น/);
});

it('matches the full fallback draft across midnight with late, tied and absent writers', () => {
  const meeting = { ...evening, turns: [], endedAt: at('00:00') + 86_400_000 + 60_000 };
  const updates = [
    { ...note, name: 'late', at: meeting.endedAt + 1 },
    { ...note, ...peer, at: at('11:59') },
    { ...note, at: at('12:00') },
    { ...note, name: 'changed', at: meeting.endedAt, today: 'ล่าสุด' },
    { ...note, at: meeting.endedAt, today: 'tie' },
  ];
  const items: WorkItem[] = [
    { ...work, owner: peer, status: 'done', closedAt: at('23:59') },
    { ...work, owner: { uid: 'third', name: 'ลม' }, status: 'done', closedAt: meeting.endedAt },
  ];
  const draft = standupDraft(meeting, updates, items, []);
  const previousDay = { ...note, day: '2027-01-01' };
  expect(draft).toEqual(standupDraft(meeting, [...updates, ...Array<Update>(4096).fill(previousDay)], items, []));
  expect(draft.text).toContain('ปิดแล้ว 1 งาน · ยังไม่ปิด 1 งาน');
  expect(draft.text.indexOf(peer.name)).toBeLessThan(draft.text.indexOf(owner.name));
  expect(draft.text.indexOf(owner.name)).toBeLessThan(draft.text.indexOf('ลม'));
  expect(draft.text).toContain('ดูผลปิดงานด้านล่าง');
  expect(draft.text).toContain('• แผนวันนี้ — ล่าสุด');
  expect(draft.text).not.toMatch(/late|changed|tie/);
});

function clip(by: MeetPerson, at: number, text: string): MeetChat {
  return { ...by, at, id: at, text };
}

it('keeps the date and time separate and leaves an empty evening draft blank even with seven queued people', () => {
  const turns = ['ข้าว', 'ฟ้า', 'ลม', 'ฝน', 'น้ำ', 'ไฟ', 'ดิน'].map((name, i) => ({
    uid: `hidden-${i}`,
    name,
    secs: i === 6 ? null : i === 5 ? 0 : 60,
    skipped: i === 5,
  }));
  const meeting = {
    ...evening,
    startedAt: at('16:29'),
    endedAt: at('16:47'),
    turns: [turns[0]!, ...turns],
  };
  const draft = standupDraft(
    meeting,
    [
      { ...note, ...turns[0], day: '2027-01-01', at: at('00:00') - 1 },
      { ...note, ...turns[1], at: meeting.endedAt + 1 },
    ],
    [],
    [
      clip(owner, meeting.startedAt - 1, 'ก่อนเริ่มงาน'),
      clip(owner, meeting.startedAt, '  '),
      clip(owner, meeting.startedAt + 1, 'อืม ครับ'),
      clip(peer, meeting.startedAt + 2, 'โอเคครับผม!'),
      clip(owner, meeting.endedAt, 'งานหลังจบรอบ'),
    ],
  );
  expect(draft).toEqual({
    header: 'สรุปสแตนด์อัปรอบเย็น · 2 ม.ค. 2027 · 16:29–16:47 น. (เวลาไทย)',
    text: '',
    speakers: 0,
    clips: 0,
  });
  expect(standupDraft({ ...summary, turns: [] }, [], [], []).text).toBe('');
});

it('groups excerpts by UID in turn order, including same names, skipped turns and late speakers', () => {
  const sameName = { uid: 'hidden-same', name: owner.name };
  const late = { uid: 'hidden-late', name: 'สาย\nลม' };
  const meeting = {
    ...summary,
    turns: [turn, { ...turn, ...sameName, secs: 0, skipped: true }, { ...turn, ...peer }, turn],
    chat: [{ text: 'hidden-chat' }],
  };
  const draft = standupDraft(
    meeting,
    [],
    [],
    [
      clip(late, summary.endedAt - 1, 'ทดสอบในมือถือแล้ว'),
      clip(owner, at('08:48'), 'พรุ่งนี้จะส่งรายงาน'),
      clip(sameName, summary.startedAt, 'ยังติดปัญหาสิทธิ์'),
      clip(owner, at('08:46'), 'ตรวจข้อมูล\nครบแล้ว'),
      clip(peer, at('08:47'), 'สวัสดีครับ'),
      clip(peer, summary.endedAt, 'hidden-next'),
    ],
  );
  expect(draft).toEqual({
    header: 'สรุปสแตนด์อัปรอบเช้า · 2 ม.ค. 2027 · 08:45–09:05 น. (เวลาไทย)',
    text: [
      'ข้าว',
      '🎙️ จากเสียง',
      '• 08:46 น. · ตรวจข้อมูล ครบแล้ว',
      '• 08:48 น. · พรุ่งนี้จะส่งรายงาน',
      '',
      'ข้าว',
      '🎙️ จากเสียง',
      '• 08:45 น. · ยังติดปัญหาสิทธิ์',
      '',
      'สาย ลม',
      '🎙️ จากเสียง',
      '• 09:04 น. · ทดสอบในมือถือแล้ว',
    ].join('\n'),
    speakers: 3,
    clips: 4,
  });
});

it('keeps saved details beside the excerpt, including work and blocker-only contributors without placeholders', () => {
  const blocked = { uid: 'hidden-third', name: 'ลม' };
  const assigned = { uid: 'hidden-fourth', name: 'ฝน' };
  const meeting = {
    ...summary,
    turns: [turn, { ...turn, uid: 'hidden-other', name: 'hidden-empty' }],
    blockers: [{ ...blocked, text: 'รออนุมัติ' }],
  };
  const draft = standupDraft(
    meeting,
    [note, { ...note, ...peer }],
    [work, { ...work, owner: assigned }],
    [clip(owner, at('08:53'), 'ได้ไฟล์เพิ่มแล้ว')],
  );
  expect(draft.text).toContain('ข้าว\n🎙️ จากเสียง\n• 08:53 น. · ได้ไฟล์เพิ่มแล้ว\n📝 อัปเดต 08:40 น.');
  expect(draft.text).toContain('• ติดอยู่ — ไฟล์ไม่ครบ\n📋 รายการงาน\n• ตรวจรายการ');
  expect(draft.text).toContain('ฟ้า\n📝 อัปเดต 08:40 น.');
  expect(draft.text).toContain('ลม\n⚠️ ปัญหาที่แจ้งไว้\n• รออนุมัติ');
  expect(draft.text).toContain('ฝน\n📋 รายการงาน\n• ตรวจรายการ');
  expect(draft.text).not.toMatch(/hidden|ยังไม่มีอัปเดตวันนี้|รายชื่อในคิว/);
  expect(draft).toMatchObject({ speakers: 1, clips: 1 });
});

it('keeps the lines of a written answer apart and does not report the absence of a problem', () => {
  const written = {
    ...note,
    yesterday: '- เตรียมข้อมูล\n\n• ตรวจ  ภาพ\n✅ ส่งแล้ว',
    today: ' ลองนำเข้า\n',
    blockers: 'ไม่มีครับ',
  };
  const blockers = [
    { ...peer, text: '-' },
    { uid: 'hidden-third', name: 'ลม', text: 'รอ\nอนุมัติ' },
  ];
  expect(standupDraft({ ...summary, blockers }, [written], [], []).text).toBe(
    [
      'ข้าว',
      '📝 อัปเดต 08:40 น.',
      '• แจ้งว่าทำแล้ว',
      '  เตรียมข้อมูล',
      '  ตรวจ ภาพ',
      '  ✅ ส่งแล้ว',
      '• แผนวันนี้ — ลองนำเข้า',
      '',
      'ลม',
      '⚠️ ปัญหาที่แจ้งไว้',
      '• รอ อนุมัติ',
    ].join('\n'),
  );
});

it('selects up to three distinct highlights per speaker and keeps questions, negation and chronological order', () => {
  const draft = standupDraft(
    summary,
    [],
    [],
    [
      clip(owner, at('08:46'), 'รับทราบ'),
      clip(owner, at('08:47'), 'ตรวจงานเสร็จแล้ว'),
      clip(owner, at('08:48'), 'พรุ่งนี้จะส่งไฟล์ไหม?'),
      clip(owner, at('08:49'), 'ต้องรอเอกสาร'),
      clip(owner, at('08:50'), 'ต้องรอ เอกสารครับ'),
      clip(owner, at('08:51'), 'ยังไม่ตกลงวันส่ง'),
      clip(peer, at('08:52'), 'ต้องรอเอกสาร'),
    ],
  );
  expect(draft.text).toBe(
    [
      'ข้าว',
      '🎙️ จากเสียง',
      '• 08:48 น. · พรุ่งนี้จะส่งไฟล์ไหม?',
      '• 08:49 น. · ต้องรอเอกสาร',
      '• 08:51 น. · ยังไม่ตกลงวันส่ง',
      '',
      'ฟ้า',
      '🎙️ จากเสียง',
      '• 08:52 น. · ต้องรอเอกสาร',
    ].join('\n'),
  );
  expect(draft).toMatchObject({ speakers: 2, clips: 4 });
});

it('marks omissions around a salient phrase and keeps Thai accents and emoji intact', () => {
  const phrase = 'ยังไม่อนุมัติ';
  const text = `${'กี่🦊'.repeat(45)}${phrase}${'กี่🦊'.repeat(45)}`;
  const draft = standupDraft(summary, [], [], [clip(peer, summary.startedAt, text)]);
  const quote = draft.text.split(' · ')[1]!;
  expect(quote).toMatch(/^…(?:กี่|🦊)+ยังไม่อนุมัติ(?:กี่|🦊)+…$/u);
  expect(text).toContain(quote.slice(1, -1));
  expect(quote.length).toBeLessThan(190);
});

it('keeps one substantial excerpt when no keyword matches and leaves out filler-only speakers', () => {
  const draft = standupDraft(
    summary,
    [],
    [],
    [
      clip(owner, at('08:46'), 'ช่วงบ่าย'),
      clip(peer, at('08:47'), 'เอ่อ... สวัสดีครับ!'),
      clip(peer, at('08:48'), 'ได้ครับ'),
      clip(owner, at('08:49'), 'เปิดระบบใหม่วันจันทร์ช่วงบ่าย'),
    ],
  );
  expect(draft.text).toBe('ข้าว\n🎙️ จากเสียง\n• 08:49 น. · เปิดระบบใหม่วันจันทร์ช่วงบ่าย');
  expect(draft).toMatchObject({ speakers: 1, clips: 1 });
});

it('uses the standup day and inclusive closing instant for task results across scratch chunks', () => {
  const start = at('00:00'),
    next = start + 86400000;
  const times = [
    start - 1,
    start,
    summary.endedAt,
    summary.endedAt + 1,
    next - 1,
    next,
    undefined,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ];
  const items: WorkItem[] = Array.from({ length: 8195 }, (_, i) => ({
    ...work,
    id: String(i),
    status: i % 5 === 0 ? 'working' : 'done',
    closedAt: times[i % times.length],
  }));
  for (const end of [summary.endedAt, next + 60_000]) {
    const closed = items.filter(
      (item) =>
        item.status === 'done' &&
        item.closedAt !== undefined &&
        item.closedAt >= start &&
        item.closedAt < next &&
        item.closedAt <= end,
    );
    const result = reportClosures(items, day, end);
    expect(result.count).toBe(closed.length);
    expect([...result.confirmed]).toEqual(closed);
  }
  expect(reportClosures(items, 'invalid', next).count).toBe(0);
});

it('keeps capture order, exact end boundaries and duplicate filtering per speaker in a grouped draft', () => {
  const stamp = summary.startedAt;
  const clips = [
    { ...clip(peer, stamp, 'ตรวจงานแล้ว'), id: 7 },
    { ...clip(owner, stamp, 'ตรวจงานแล้ว'), id: 1 },
    { ...clip(owner, stamp, 'ตรวจงานแล้วครับ'), id: 2 },
    { ...clip(peer, stamp, 'ติดปัญหา'), id: 3 },
    clip(owner, summary.endedAt, 'hidden'),
  ];
  const result = standupDraft(summary, [], [], clips);
  expect(result).toMatchObject({ speakers: 2, clips: 3 });
  expect(result.text.split('\n')).toEqual([
    owner.name,
    '🎙️ จากเสียง',
    '• 08:45 น. · ตรวจงานแล้ว',
    '',
    peer.name,
    '🎙️ จากเสียง',
    '• 08:45 น. · ติดปัญหา',
    '• 08:45 น. · ตรวจงานแล้ว',
  ]);
});
