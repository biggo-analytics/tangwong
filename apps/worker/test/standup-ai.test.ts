import type { Item, MeetChat, MeetPerson, Summary, Update, WorkItem } from '@tangwong/meeting';
import { expect, it, vi } from 'vitest';
import type { Selection } from '../src/standup-ai';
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
  expect(draft.text).toBe(
    [
      '📋 งานที่เพิ่มในที่ประชุม (สถานะปัจจุบัน)',
      '• ยังไม่ระบุผู้รับผิดชอบ — ตรวจเอกสาร · ทำแล้ว · เพิ่มเมื่อ 09:00 น.',
      '• ทีมงาน — งานถัดไป · ยังไม่เสร็จ · เพิ่มเมื่อ 09:00 น.',
      '',
      'คนแรก',
      '🎙️ จากเสียง',
      '• 09:00 น. · รอไฟล์',
    ].join('\n'),
  );
  const points: Selection = new Map([[owner.uid, [{ clips: [1], kind: 'pending', text: 'รอไฟล์' }]]]);
  expect(meetingDraft(startedAt, round.endedAt, [clip(1, 'รอไฟล์')], [task], points).text).toBe(
    [
      'AI สรุปจากคำพูดในที่ประชุม',
      '',
      '📋 งานที่เพิ่มในที่ประชุม (สถานะปัจจุบัน)',
      '• ยังไม่ระบุผู้รับผิดชอบ — ตรวจเอกสาร · ทำแล้ว · เพิ่มเมื่อ 09:00 น.',
      '',
      'คนแรก',
      '⚠️ งานค้างหรือปัญหา',
      '• รอไฟล์',
    ].join('\n'),
  );
  expect(meetingDraft(startedAt, startedAt + 86400000, [], []).header).toContain('3 ม.ค. 2027');
});

it('names at the top everybody with an open problem or a request, from speech, forms and tasks alike', () => {
  const [kong, pim, may, oat, fon] = ['ก้อง', 'พิม', 'เมย์', 'โอ๊ต', 'ฝน'].map((name, i) => ({ name, uid: `p${i}` })) as [
    MeetPerson,
    MeetPerson,
    MeetPerson,
    MeetPerson,
    MeetPerson,
  ];
  const rows = [kong, pim, may].map((by, i) => clip(i, 'ตรวจเอกสาร', by));
  const points: Selection = new Map([
    [
      kong.uid,
      [
        { clips: [100], kind: 'pending', text: 'รอไฟล์จากลูกค้า' },
        { clips: [100], kind: 'pending', text: 'รอสิทธิ์เข้าระบบ' },
      ],
    ],
    [pim.uid, [{ clips: [101], kind: 'done', text: 'ตรวจเอกสารแล้ว' }]],
    [may.uid, [{ clips: [102], kind: 'help', text: 'ขอคนช่วยถ่ายรูป' }]],
  ]);
  const form = (by: MeetPerson, blockers: string): Update => ({
    ...by,
    day,
    at: startedAt - 1000,
    yesterday: 'ตรวจบัญชี',
    today: '',
    blockers,
  });
  const updates = [form(pim, 'ไม่มี'), form(oat, 'เครื่องพิมพ์เสีย')];
  const items = [{ ...task, owner: fon }];
  const { text } = standupDraft(round, updates, items, rows, points);
  expect(text.split('\n\n')[0]).toBe(
    [
      'AI สรุปจากคำพูดในที่ประชุม',
      '📋 ปิดแล้ว 0 งาน · ยังไม่ปิด 1 งาน',
      '⚠️ งานค้างหรือปัญหา · ก้อง, โอ๊ต, ฝน',
      '🙋 ขอความช่วยเหลือ · เมย์, ฝน',
    ].join('\n'),
  );
  for (const said of ['รอไฟล์จากลูกค้า', 'รอสิทธิ์เข้าระบบ', 'ตรวจเอกสารแล้ว', 'ขอคนช่วยถ่ายรูป', 'เครื่องพิมพ์เสีย', 'รอข้อมูล'])
    expect(text.split(said)).toHaveLength(2);

  // in the evening a problem from the morning is history, and a request somebody took up or that is closed is none
  const evening = { ...round, startedAt: startedAt + 8 * 3_600_000, endedAt: startedAt + 9 * 3_600_000 };
  const settled: WorkItem[] = [
    { ...task, status: 'working', helper: peer },
    { ...task, status: 'done', closedAt: startedAt + 60_000 },
  ];
  const later = rows.map((row) => ({ ...row, at: row.at + 8 * 3_600_000 }));
  const top = (some: Selection) => standupDraft(evening, updates, settled, later, some).text.split('\n\n')[0];
  expect(top(points)).toBe(
    ['AI สรุปจากคำพูดในที่ประชุม', '📋 ปิดแล้ว 1 งาน · ยังไม่ปิด 1 งาน', '⚠️ งานค้างหรือปัญหา · ก้อง', '🙋 ขอความช่วยเหลือ · เมย์'].join(
      '\n',
    ),
  );
  // two people are in sight without it
  points.delete(may.uid);
  expect(top(points)).not.toMatch(/ก้อง|⚠️/u);
});

const mock = (recap: unknown, partial = false) => ({ fetch: vi.fn(async () => Response.json({ recap, partial })) });

it('summarizes across clips, with opaque microphone indices and several tasks per person', async () => {
  const rows = [
    clip(0, 'อืมครับ'),
    clip(1, 'เอ่อ คือผมทำรายงาน'),
    clip(2, 'ขอช่วยทดสอบระบบหน่อย', peer),
    clip(3, 'ส่งมอบเสร็จแล้วครับ'),
    clip(4, 'ตรวจเอกสารเสร็จแล้ว'),
    clip(5, 'ตรวจเอกสารเสร็จแล้วครับ'),
    clip(6, 'ยังไม่ได้คุยกับต้นทางครับ'),
    clip(7, 'ตกลงใช้ไฟล์ CSV', peer),
    clip(8, 'เดี๋ยวไปตรวจหน้าเว็บใหม่ครับ'),
  ];
  const service = mock([
    { clips: [5], kind: 'pending', text: 'ยังไม่ได้สอบถามต้นทาง' },
    { clips: [1, 3], kind: 'done', text: 'จัดทำรายงานส่งมอบ' },
    { clips: [4], kind: 'done', text: 'ตรวจเอกสาร' },
    { clips: [4], kind: 'done', text: 'ตรวจเอกสาร' },
    { clips: [2], kind: 'help', text: 'ขอให้ช่วยทดสอบระบบ' },
    { clips: [6], kind: 'important', text: 'ตกลงใช้ไฟล์ CSV' },
    { clips: [7], kind: 'next', text: 'ตรวจหน้าเว็บอีกครั้ง' },
  ]);
  const result = await assistDraft(service, rows);
  expect(service.fetch).toHaveBeenCalledWith(
    'https://speech.internal/summarize',
    expect.objectContaining({
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        format: 'recap',
        clips: [1, 2, 3, 4, 6, 7, 8].map((n, i) => ({
          id: i + 1,
          speaker: rows[n]!.uid === owner.uid ? 1 : 2,
          text: rows[n]!.text,
        })),
      }),
    }),
  );
  expect(result).toMatchObject({ ai: 'ready', partial: false });
  const draft = standupDraft(round, [], [], rows, result.points);
  expect(draft).toMatchObject({ speakers: 2, clips: 7 });
  expect(draft.text).toBe(
    [
      'AI สรุปจากคำพูดในที่ประชุม',
      '',
      'คนแรก',
      '✅ ทำแล้ว',
      '• จัดทำรายงานส่งมอบ',
      '• ตรวจเอกสาร',
      '⚠️ งานค้างหรือปัญหา',
      '• ยังไม่ได้สอบถามต้นทาง',
      '➡️ ทำต่อ',
      '• ตรวจหน้าเว็บอีกครั้ง',
      '',
      'คนถัดไป',
      '🙋 ขอความช่วยเหลือ',
      '• ขอให้ช่วยทดสอบระบบ',
      '📌 ประเด็นสำคัญ',
      '• ตกลงใช้ไฟล์ CSV',
    ].join('\n'),
  );
  const withTasks = standupDraft(round, [], [task], rows, result.points);
  expect(withTasks.text).toContain('AI สรุปจากคำพูดในที่ประชุม\n📋 ปิดแล้ว 0 งาน · ยังไม่ปิด 1 งาน\n\nคนแรก');
  expect(withTasks.text).toContain('รอ คนถัดไป ตอบรับ · ตรวจซ้ำ');
  expect(withTasks.text).not.toMatch(/user1|user2|เอ่อ|ปิดงานแล้ว|จากเสียง|ยังไม่ได้ตรวจยืนยัน/);
});

it('drops cross-microphone, invented, misleading and ungrounded claims without mixing in raw text', async () => {
  const rows = [clip(1, 'รอสิทธิ์เข้า API'), clip(2, 'กำลังทำเอกสาร', peer), clip(3, 'จะเปิด Go code สำหรับ API Google')];
  const result = await assistDraft(
    mock([
      { clips: [1, 2], kind: 'pending', text: 'รอสิทธิ์เข้า API พร้อมเอกสาร' },
      { clips: [1, 1], kind: 'work', text: 'กำลังเปิด API' },
      { clips: [4], kind: 'work', text: 'กำลังทำเอกสาร' },
      { clips: [1], kind: 'work', text: '<!channel> ส่ง API' },
      { clips: [1], kind: 'work', text: 'ตรวจ API 42' },
      { clips: [1], kind: 'work', text: 'ตรวจ API Gateway' },
      { clips: [3], kind: 'next', text: 'เปิด Google Code API' },
      { clips: [1], kind: 'work', text: 'ตรวจใบแจ้งหนี้' },
      { clips: [1], kind: 'pending', text: 'รอสิทธิ์ใช้ API' },
    ]),
    rows,
  );
  expect(standupDraft(round, [], [], rows, result.points).unresolvedSpeakers).toEqual([peer.name]);
  expect(result.partial).toBe(true);
  expect(standupDraft(round, [], [], rows, result.points).text).toBe(
    'AI สรุปจากคำพูดในที่ประชุม\n\nคนแรก\n⚠️ งานค้างหรือปัญหา\n• รอสิทธิ์ใช้ API',
  );
});

it('guards status, questions and lost negations even when the generated wording sounds certain', async () => {
  for (const [kind, source, text] of [
    ['done', 'ยังไม่เสร็จเรื่องเอกสาร', 'ตรวจเอกสาร'],
    ['done', 'ตรวจเอกสารเสร็จไหม', 'ตรวจเอกสาร'],
    ['done', 'ตรวจเอกสารเกือบเสร็จ', 'ตรวจเอกสาร'],
    ['done', 'พรุ่งนี้จะตรวจเอกสารเสร็จ', 'ตรวจเอกสาร'],
    ['done', 'อันนั้นเสร็จแล้วก็ไปดูเอกสาร', 'ตรวจเอกสาร'],
    ['work', 'ตรวจเอกสารยังไม่เสร็จ', 'ตรวจเอกสารเสร็จแล้ว'],
    ['next', 'ยกเลิกแผนตรวจเอกสาร', 'ตรวจเอกสาร'],
    ['help', 'ไม่ต้องการคนช่วยตรวจเอกสาร', 'ขอคนช่วยตรวจเอกสาร'],
    ['pending', 'ตรวจเอกสารไม่มีปัญหา', 'ติดปัญหาเอกสาร'],
    ['work', 'งานนั้นเสร็จแล้ว', 'เสร็จแล้ว'],
  ] as const) {
    const result = await assistDraft(mock([{ clips: [1], kind, text }]), [clip(1, source)]);
    expect(result, source).toMatchObject({ ai: 'empty', partial: true });
    expect(result.points.size).toBe(0);
  }
});

it('keeps three topics from one unpunctuated Thai source, counting it just once', async () => {
  const rows = [clip(1, 'วันนี้ทำระบบประชุมเสร็จแล้วพรุ่งนี้จะทดสอบอีกครั้งต้องการคนช่วยตรวจเอกสาร')];
  const result = await assistDraft(
    mock([
      { clips: [1], kind: 'done', text: 'จัดทำระบบประชุม' },
      { clips: [1], kind: 'next', text: 'ทดสอบระบบประชุมอีกครั้งพรุ่งนี้' },
      { clips: [1], kind: 'help', text: 'ขอให้ช่วยตรวจเอกสาร' },
    ]),
    rows,
  );
  const draft = meetingDraft(startedAt, round.endedAt, rows, [], result.points);
  expect(draft).toMatchObject({ speakers: 1, clips: 1 });
  expect(draft.text.match(/•/g)).toHaveLength(3);
});

it('packs adjacent fragments by speaker, then reads every batch within request limits', async () => {
  for (const length of [3, 494]) {
    const rows = [
      clip(1, 'กำลังตรวจเอกสาร', peer),
      ...Array.from({ length: 300 }, (_, i) => clip(i + 2, `งาน${'ท'.repeat(length)}${i}`)),
    ];
    const sent: { text: string; speaker: number }[] = [];
    const asked = new Set<string>();
    const result = await assistDraft(
      {
        fetch: async (_url, init) => {
          const batch = JSON.parse(String(init?.body)).clips;
          const first = !sent.length || JSON.stringify(batch[0]) === JSON.stringify(sent[0]);
          expect(batch.length).toBeLessThanOrEqual(96);
          expect(batch.reduce((n: number, x: { text: string }) => n + x.text.length, 0)).toBeLessThanOrEqual(12000);
          // a thin answer is asked for once more, with the same passages
          if (!asked.has(String(init?.body))) sent.push(...batch);
          asked.add(String(init?.body));
          return Response.json({
            partial: false,
            recap: first ? [{ clips: [1], kind: 'work', text: 'ตรวจเอกสาร' }] : [],
          });
        },
      },
      rows,
    );
    expect(result).toMatchObject({ ai: 'ready', partial: false, coverage: { processed: 301 } });
    expect(sent[0]?.text).toBe(rows[0]?.text);

    expect(sent.every((x) => x.text.length <= 500)).toBe(true);

    if (length === 3)
      expect(
        sent
          .slice(1)
          .map((x) => x.text)
          .join(' '),
      ).toEqual(
        rows
          .slice(1)
          .map((x) => x.text)
          .join(' '),
      );
  }
});

it('never presents excerpts as a generated summary on busy, malformed, old or empty responses', async () => {
  const empty = mock([]);
  expect((await assistDraft(empty, [clip(1, 'ครับ')])).ai).toBe('empty');
  expect(empty.fetch).not.toHaveBeenCalled();
  const rows = [clip(1, 'เอ่อ กำลังทดสอบเว็บครับ')];
  for (const service of [
    undefined,
    empty,
    mock([{ clips: [1], kind: 'other', text: 'ทดสอบเว็บ' }]),
    mock([{ clips: [1], kind: 'work', text: 'ทดสอบเว็บ\nปลอม' }]),
    { fetch: async () => Response.json({ points: [] }) },
    { fetch: async () => new Response(null, { status: 503 }) },
    {
      fetch: async () => {
        throw Error('offline');
      },
    },
  ]) {
    const result = await assistDraft(service, rows);
    expect(result.ai).toBe(service === empty ? 'empty' : 'unavailable');
    const draft = standupDraft(round, [], [task], rows, result.points);
    expect(draft.text).toContain(task.title);
    expect(draft.text).not.toMatch(/เอ่อ|จากเสียง|AI/);
  }
});

it('writes each status once and keeps the task with every point below it', async () => {
  const rows = [
    clip(1, 'ปรับหน้าค้นหาผลงานเสร็จแล้ว'),
    clip(2, 'แต่ยังทดสอบภาษาอังกฤษไม่ได้ เพราะรอไฟล์ตัวอย่างจากฝ่ายข้อมูล'),
    clip(3, 'พรุ่งนี้จะนัดฝ่ายข้อมูลทดสอบอีกครั้ง'),
    clip(4, 'ขอให้ทีม QA ช่วยเตรียมชื่อที่มีขีดกลาง'),
  ];
  const result = await assistDraft(
    mock([
      { clips: [1], kind: 'done', text: 'หน้าค้นหาผลงาน — ปรับการค้นหาเสร็จแล้ว' },
      { clips: [1, 2], kind: 'pending', text: 'หน้าค้นหาผลงาน — ยังทดสอบภาษาอังกฤษไม่ได้ เพราะรอไฟล์ตัวอย่างจากฝ่ายข้อมูล' },
      { clips: [1, 3], kind: 'next', text: 'หน้าค้นหาผลงาน — พรุ่งนี้จะนัดฝ่ายข้อมูลทดสอบอีกครั้ง' },
      { clips: [1, 4], kind: 'help', text: 'หน้าค้นหาผลงาน — ขอให้ทีม QA เตรียมชื่อที่มีขีดกลาง' },
    ]),
    rows,
  );
  const draft = standupDraft(round, [], [], rows, result.points);
  expect(draft.text).toContain(
    [
      '✅ ทำแล้ว',
      '• หน้าค้นหาผลงาน — ปรับการค้นหาเสร็จแล้ว',
      '⚠️ งานค้างหรือปัญหา',
      '• หน้าค้นหาผลงาน — ยังทดสอบภาษาอังกฤษไม่ได้ เพราะรอไฟล์ตัวอย่างจากฝ่ายข้อมูล',
      '➡️ ทำต่อ',
      '• พรุ่งนี้จะนัดฝ่ายข้อมูลทดสอบอีกครั้ง',
      '🙋 ขอความช่วยเหลือ',
      '• ขอให้ทีม QA เตรียมชื่อที่มีขีดกลาง',
    ].join('\n'),
  );
});

it('preserves the difference between a question, an action and an unanswered request', async () => {
  const rows = [
    clip(1, 'ยังไม่ได้ไปคุยกับต้นทางเรื่องคำตอบ'),
    clip(2, 'ชื่อหน่วยงานใหญ่กับชื่อย่อยรวมกันดีไหม แล้วก็ทำบันทึกเหตุการณ์ยังไม่เสร็จ'),
  ];
  const result = await assistDraft(
    mock([
      { clips: [1], kind: 'pending', text: 'ยังไม่ได้รับคำตอบจากต้นทาง' },
      { clips: [1], kind: 'work', text: 'ยังไม่ได้สอบถามต้นทางเรื่องคำตอบ' },
      { clips: [2], kind: 'work', text: 'รวมชื่อหน่วยงานใหญ่กับชื่อย่อยแล้ว' },
    ]),
    rows,
  );
  expect(result.points.get(owner.uid)).toEqual([{ kind: 'pending', text: 'ยังไม่ได้สอบถามต้นทางเรื่องคำตอบ', clips: [101] }]);
});
