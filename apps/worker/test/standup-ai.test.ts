import type { Item, MeetChat, Summary, WorkItem } from '@tangwong/meeting';
import { expect, it, vi } from 'vitest';
import { assistDraft, meetingDraft, standupDraft } from '../src/standup-report';

const day = '2027-01-02';
const startedAt = Date.parse(`${day}T09:00+07:00`);
const owner = { name: 'คนแรก', uid: 'user1' };
const peer = { name: 'คนถัดไป', uid: 'user2' };
const round: Summary = {
  day,
  startedAt,
  endedAt: startedAt + 600000,
  id: 1,
  by: owner,
  turns: [],
  blockers: [],
  turnSecs: 90,
};
function clip(i: number, text: string, by = owner): MeetChat {
  return { ...by, id: 100 + i, at: startedAt + 1000 * i, text };
}
const task: WorkItem = {
  id: 'task',
  zone: 'meet',
  owner,
  title: 'ทดสอบต้นแบบ',
  due: '',
  planDay: day,
  createdAt: startedAt,
  updatedAt: startedAt,
  revision: 1,
  status: 'blocked',
  blocker: 'รอข้อมูล',
  remaining: 'ทดสอบระบบ',
  result: 'ทดสอบรอบแรก',
  reportDay: day,
  help: 'ตรวจซ้ำ',
  target: peer,
};
const mock = (points: unknown) => ({ fetch: vi.fn(async () => Response.json({ points })) });

it('sends opaque local indices only, retaining source speaker, time and verified work ahead of AI labels', async () => {
  const rows = [
    clip(0, 'อืมครับ'),
    clip(1, 'งานแรกเสร็จแล้ว'),
    clip(2, 'งานถัดไปยังไม่เสร็จ'),
    clip(3, 'ขอช่วยทดสอบระบบหน่อย', peer),
    clip(4, 'พรุ่งนี้จะทำต่อ', peer),
    clip(5, 'พรุ่งนี้จะทำต่อครับ', peer),
  ];
  const service = mock([
    { clip: 1, kind: 'done', text: 'เสร็จแล้ว' },
    { clip: 2, kind: 'pending', text: 'ยังไม่เสร็จ' },
    { clip: 3, kind: 'help', text: 'ขอช่วยทดสอบระบบหน่อย' },
    { clip: 4, kind: 'next', text: 'พรุ่งนี้จะทำต่อ' },
  ]);
  const result = await assistDraft(service, rows);
  expect(service.fetch).toHaveBeenCalledWith(
    'https://speech.internal/summarize',
    expect.objectContaining({
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clips: [
          { id: 1, speaker: 1, text: rows[1]!.text },
          { id: 2, speaker: 1, text: rows[2]!.text },
          { id: 3, speaker: 2, text: rows[3]!.text },
          { id: 4, speaker: 2, text: rows[4]!.text },
        ],
      }),
    }),
  );
  expect(result).toMatchObject({ ai: 'ready', partial: false });
  const draft = standupDraft(round, [], [task], rows, result.points);
  expect(draft).toMatchObject({ speakers: 2, clips: 4 });
  expect(draft.text).toContain('ปิดแล้ว 0 งาน · ยังไม่ปิด 1 งาน');
  expect(draft.text).toContain('รอ คนถัดไป ตอบรับ · ตรวจซ้ำ');
  expect(draft.text).toContain('แจ้งว่าทำสำเร็จ · จากเสียง 09:00 น. · งานแรกเสร็จแล้ว');
  expect(draft.text).toContain('งานค้างหรือปัญหา · จากเสียง 09:00 น. · งานถัดไปยังไม่เสร็จ');
  expect(draft.text).toContain('คนถัดไป\n  ขอความช่วยเหลือ');
  expect(draft.text).toContain('แผนต่อไป');
  expect(draft.text).not.toMatch(/user1|user2|อืมครับ|ปิดงานแล้ว/);
});

it('drops fabricated, out-of-bounds and duplicate evidence and retains negation or questions verbatim', async () => {
  const rows = [clip(0, 'ยังไม่เสร็จ'), clip(1, 'ส่งงานแล้วหรือยัง?', peer), clip(2, 'ข้อความจริง')];
  const result = await assistDraft(
    mock([
      { clip: 1, kind: 'done', text: 'เสร็จ' },
      { clip: 1, kind: 'pending', text: 'ยังไม่เสร็จ' },
      { clip: 2, kind: 'done', text: 'ส่งงานแล้ว' },
      { clip: 3, kind: 'next', text: '<!channel> ส่งรหัส' },
      { clip: 4, kind: 'done', text: 'งานที่ไม่มีจริง' },
    ]),
    rows,
  );
  expect(result.partial).toBe(true);
  const draft = standupDraft(round, [], [], rows, result.points);
  expect(draft.clips).toBe(2);
  expect(draft.text).toContain('ยังไม่เสร็จ');
  expect(draft.text).toContain('ส่งงานแล้วหรือยัง?');
  expect(draft.text).not.toMatch(/<!channel>|ส่งรหัส|แจ้งว่าทำสำเร็จ|ไม่มีจริง/);
});

it('keeps the latest evidence per category without turning negation into a status or a help request', async () => {
  for (const [kind, text] of [
    ['help', 'ไม่ต้องช่วยทีนี้'],
    ['pending', 'ไม่มีปัญหา'],
    ['next', 'พรุ่งนี้ยกเลิกแผน'],
    ['done', 'งานนี้เสร็จไหม'],
    ['done', 'ยังไม่เสร็จ'],
  ] as const) {
    const result = await assistDraft(mock([{ clip: 1, kind, text }]), [clip(1, text)]);
    expect(result.points?.get(owner.uid)?.[0]?.kind).toBe('work');
  }
  const a = 'ทดสอบระบบเสร็จแล้ว';
  const b = 'ตรวจข้อมูลเสร็จแล้ว';
  const result = await assistDraft(
    mock([
      { clip: 1, kind: 'done', text: a },
      { clip: 2, kind: 'done', text: b },
    ]),
    [clip(1, a), clip(2, b)],
  );
  expect(result.points?.get(owner.uid)).toEqual([{ clip: 2, at: startedAt + 2000, kind: 'done', text: b }]);
});

it('bounds a large request, samples across speakers and flags incomplete coverage', async () => {
  for (const length of [3, 495]) {
    const clips = [
      clip(1, 'งานผู้พูดคนที่สอง', peer),
      ...Array.from({ length: 300 }, (_, i) => clip(i + 2, `งาน${'ท'.repeat(length)}${i}`)),
    ];
    let sent: { id: number; speaker: number; text: string }[] = [];
    const service = {
      fetch: async (_: RequestInfo | URL, init?: RequestInit) => {
        sent = JSON.parse(String(init?.body)).clips;
        return Response.json({ points: [{ clip: 1, kind: 'work', text: sent[0]!.text }] });
      },
    };
    const result = await assistDraft(service, clips);
    expect(result).toMatchObject({ ai: 'ready', partial: true });
    expect(sent[0]?.text).toBe('งานผู้พูดคนที่สอง');
    expect(sent.length).toBeLessThanOrEqual(96);
    expect(sent.reduce((n, c) => n + c.text.length, 0)).toBeLessThanOrEqual(12000);
  }
});

it('skips empty requests and falls back to the ranked draft on unavailable, malformed or ungrounded output', async () => {
  const service = mock([]);
  expect((await assistDraft(service, [clip(1, 'ครับ')])).ai).toBe('empty');
  expect(service.fetch).not.toHaveBeenCalled();
  for (const backend of [
    undefined,
    service,
    mock([{ clip: 1, kind: 'other', text: 'งาน' }]),
    mock([{ clip: 1, kind: 'next', text: 'ผิด' }]),
    { fetch: async () => new Response(null, { status: 503 }) },
    {
      fetch: async () => {
        throw new Error('offline');
      },
    },
  ]) {
    const rows = [clip(1, 'จะทดสอบงาน')];
    const result = await assistDraft(backend, rows);
    expect(result.ai).toBe('unavailable');
    expect(standupDraft(round, [], [], rows, result.points)).toEqual(standupDraft(round, [], [], rows));
  }
});

it('scopes ordinary meetings to the selected window and labels current task status without inferring the assignee', () => {
  const task: Item = { ...owner, id: 1, at: startedAt, text: 'ตรวจเอกสาร', done: true, who: '' };
  const draft = meetingDraft(
    startedAt,
    round.endedAt,
    [clip(-1, 'ก่อนประชุม'), clip(1, 'รอไฟล์'), clip(600, 'หลังประชุม')],
    [
      task,
      { ...task, id: 2, at: startedAt + 1, who: 'ทีมงาน', done: false, text: 'งานถัดไป' },
      { ...task, id: 3, at: round.endedAt, text: 'หลังประชุม' },
    ],
  );
  expect(draft.header).toContain('สรุปการประชุม');
  expect(draft.text).toContain('ยังไม่ระบุผู้รับผิดชอบ · ตรวจเอกสาร · ทำแล้ว');
  expect(draft.text).toContain('ทีมงาน · งานถัดไป · ยังไม่เสร็จ');
  expect(draft.text).toContain('รอไฟล์');
  expect(draft.text).not.toMatch(/ก่อนประชุม|หลังประชุม/);
  expect(meetingDraft(startedAt, startedAt + 86400000, [], []).header).toContain('3 ม.ค. 2027');
});

it('preserves three independently grounded topics in one real unpunctuated Thai ASR clip', async () => {
  const rows = [clip(1, 'วันนี้ทำระบบประชุมเสร็จแล้วพรุ่งนี้จะทดสอบอีกครั้งต้องการคนช่วยตรวจเอกสาร')];
  const result = await assistDraft(
    mock([
      { clip: 1, kind: 'done', text: 'วันนี้ทำระบบประชุมเสร็จแล้ว' },
      { clip: 1, kind: 'next', text: 'พรุ่งนี้จะทดสอบอีกครั้ง' },
      { clip: 1, kind: 'help', text: 'ต้องการคนช่วยตรวจเอกสาร' },
      { clip: 1, kind: 'work', text: 'ระบบประชุม' },
    ]),
    rows,
  );
  expect(result.points?.get(owner.uid)?.map((p) => p.kind)).toEqual(['done', 'next', 'help']);
  const draft = meetingDraft(startedAt, round.endedAt, rows, [], result.points);
  expect(draft).toMatchObject({ speakers: 1, clips: 1 });
  expect(draft.text).toContain('แจ้งว่าทำสำเร็จ · จากเสียง 09:00 น. · วันนี้ทำระบบประชุมเสร็จแล้ว');
  expect(draft.text).toContain('แผนต่อไป · จากเสียง 09:00 น. · พรุ่งนี้จะทดสอบอีกครั้ง');
  expect(draft.text).toContain('ขอความช่วยเหลือ · จากเสียง 09:00 น. · ต้องการคนช่วยตรวจเอกสาร');
  expect(draft.text.match(/จากเสียง 09:00/g)).toHaveLength(3);
});

it('never lets clause selection drop negation or questions from unpunctuated Thai', async () => {
  for (const prefix of ['ยังไม่เสร็จ', 'เกือบเสร็จ', 'เสร็จหรือยัง', 'เสร็จไหม']) {
    const rows = [clip(1, `ระบบประชุม${prefix}พรุ่งนี้จะทดสอบไม่ต้องการคนช่วยตรวจเอกสาร`)];
    const result = await assistDraft(
      mock([
        { clip: 1, kind: 'done', text: 'เสร็จ' },
        { clip: 1, kind: 'help', text: 'ต้องการคนช่วยตรวจเอกสาร' },
      ]),
      rows,
    );
    const draft = standupDraft(round, [], [], rows, result.points);
    expect(draft.text).toContain(prefix);
    expect(draft.text).not.toMatch(/แจ้งว่าทำสำเร็จ|ขอความช่วยเหลือ/);
  }
  const rows = [clip(1, 'ยังไม่เสร็จพรุ่งนี้จะทดสอบให้เสร็จ')];
  const ambiguous = await assistDraft(mock([{ clip: 1, kind: 'done', text: 'เสร็จ' }]), rows);
  expect(ambiguous.ai).toBe('unavailable');
});
