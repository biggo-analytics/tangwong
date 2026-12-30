import type { MeetChat } from '@tangwong/meeting';
import { expect, it } from 'vitest';
import fixture from '../../asr/benchmarks/synthetic.json' with { type: 'json' };
import { assistDraft, reviewEvidence, standupDraft } from '../src/standup-report';

function clip(second: number, text: string, uid = 'first'): MeetChat {
  return { id: second + 100, uid, name: uid, at: second * 1000, text };
}

async function preview(rows: MeetChat[], recap: unknown[] = []) {
  const batches: { id: number; speaker: number; text: string }[][] = [];
  const result = await assistDraft(
    {
      fetch: async (_url, init) => {
        // a thin answer is asked for once more, with the same passages
        const clips = JSON.parse(String(init?.body)).clips;
        if (!batches.some((b) => JSON.stringify(b) === JSON.stringify(clips))) batches.push(clips);
        return Response.json({ partial: false, recap });
      },
    },
    rows,
  );
  return { result, sent: batches.flat(), batches };
}

it('keeps a repeated completion after a new subject but removes consecutive ASR echoes', async () => {
  const { result, sent } = await preview(
    [clip(0, 'ตรวจเอกสาร'), clip(1, 'เสร็จแล้ว'), clip(2, 'เสร็จแล้วครับ'), clip(3, 'ทำรายงาน'), clip(4, 'เสร็จแล้ว')],
    [
      { clips: [1, 2], kind: 'done', text: 'ตรวจเอกสาร' },
      { clips: [3, 4], kind: 'done', text: 'ทำรายงาน' },
    ],
  );
  expect(sent.map((c) => c.text)).toEqual(['ตรวจเอกสาร', 'เสร็จแล้ว', 'ทำรายงาน', 'เสร็จแล้ว']);
  expect(result.points.get('first')?.map((p) => p.clips)).toEqual([
    [100, 101],
    [103, 104],
  ]);
});

it('never infers completion from an unrelated turn by the same speaker', async () => {
  const { result } = await preview(
    [clip(1, 'ตรวจเอกสาร'), clip(900, 'เสร็จแล้ว')],
    [{ clips: [1, 2], kind: 'done', text: 'ตรวจเอกสาร' }],
  );
  expect(result).toMatchObject({ ai: 'empty', partial: true });
});

it('reads all distinct subjects across a long round in order without displacing a second microphone', async () => {
  const topics = new Map([
    [40, 'ช่วยเปิดสิทธิ์หน่อย'],
    [50, 'ติดปัญหาใบเสนอราคา'],
    [60, 'พรุ่งนี้จะส่งรายงาน'],
    [70, 'ตรวจข้อมูลเสร็จแล้ว'],
  ]);
  const rows = Array.from({ length: 180 }, (_, i) => clip(i * 20, topics.get(i) ?? `อัปเดตงานเลขที่ ${i}`));
  rows.splice(90, 0, clip(1799, 'ตรวจสัญญา', 'second'));
  const { result, sent } = await preview(rows);
  expect(result.partial).toBe(false);
  expect(result.coverage).toEqual({ eligible: 181, total: 181, processed: 181 });
  expect(sent).toHaveLength(181);
  expect(sent.filter((c) => c.speaker === 2).map((c) => c.text)).toEqual(['ตรวจสัญญา']);
  const texts = sent.map((c) => c.text);
  expect(texts).toEqual(expect.arrayContaining([...topics.values(), rows[0]!.text, rows.at(-1)!.text]));
  expect(texts).toEqual(rows.map((c) => c.text).filter((value) => texts.includes(value)));
});

it('keeps separate packed turns and the original clip IDs when the request still fits', async () => {
  const rows = [
    clip(0, 'ตรวจเอกสาร'),
    clip(1, 'เสร็จแล้ว'),
    ...Array.from({ length: 100 }, (_, i) => clip(200 + i, `ตรวจรายการ ${i}`)),
  ];
  const { result, sent } = await preview(rows, [{ clips: [1], kind: 'done', text: 'ตรวจเอกสาร' }]);
  expect(result.partial).toBe(false);
  expect(sent[0]?.text).toBe('ตรวจเอกสาร เสร็จแล้ว');
  expect(result.points.get('first')?.[0]?.clips).toEqual([100, 101]);
});

it('leaves room for each microphone when dense turns exceed the text budget', async () => {
  const rows = Array.from({ length: 32 * 4 }, (_, i) =>
    clip(i, `ทดสอบงาน ${i} ${'ก'.repeat(90)}`, `speaker${Math.floor(i / 4)}`),
  );
  const { result, sent, batches } = await preview(rows);
  expect(result.partial).toBe(false);
  expect(result.coverage).toEqual({ eligible: 128, total: 128, processed: 128 });
  expect(batches.length).toBeGreaterThan(1);
  for (const batch of batches) {
    expect(batch.reduce((sum, c) => sum + c.text.length, 0)).toBeLessThanOrEqual(12_000);
    expect(batch.map((c) => c.id)).toEqual(batch.map((_, i) => i + 1));
  }
  expect(sent.every((c) => !c.text.includes('speaker'))).toBe(true);
});

it('keeps surviving batches when one fails and counts split context only once', async () => {
  const rows = Array.from({ length: 101 }, (_, i) => clip(i * 20, `ตรวจเอกสารเลข ${i}`));
  let batch = 0;
  const result = await assistDraft(
    {
      fetch: async (_, init) => {
        if (++batch === 2) return new Response(null, { status: 503 });
        const clips = JSON.parse(String(init?.body)).clips;
        return Response.json({ partial: false, recap: [{ clips: [1], kind: 'work', text: clips[0].text }] });
      },
    },
    rows,
  );
  expect(result).toMatchObject({ ai: 'ready', partial: true, coverage: { total: 101, eligible: 101, processed: 53 } });
  expect(result.points.get('first')?.map((p) => p.clips)).toEqual([[100], [2020]]);
  let calls = 0;
  const busy = await assistDraft(
    {
      fetch: async () => {
        calls++;
        return new Response(null, { status: 429 });
      },
    },
    rows,
  );
  expect(calls).toBe(1);
  expect(busy).toMatchObject({ ai: 'unavailable', partial: true, coverage: { processed: 0 } });
});

it('checks dictionary edits twice, retains verbatim evidence and never accepts a new term from the VM', async () => {
  const rows = [clip(1, 'เรียกเอพีไอไม่ได้ ยังรอสิทธิ์'), clip(2, 'ครับ'), clip(3, 'ล็อกประตู')];
  const result = await assistDraft(
    {
      fetch: async () =>
        Response.json({
          partial: false,
          edits: [
            { clip: 1, alias: 'เอพีไอ', term: 'API' },
            { clip: 2, alias: 'ล็อก', term: 'log' },
            { clip: 1, alias: 'สิทธิ์', term: 'Fake' },
          ],
          recap: [
            { clips: [1], kind: 'pending', text: 'ยังรอสิทธิ์เรียก API' },
            { clips: [2], kind: 'work', text: 'ตรวจ log' },
            { clips: [1], kind: 'work', text: 'เรียก Fake' },
          ],
        }),
    },
    rows,
  );
  expect(result).toMatchObject({ partial: true, coverage: { total: 3, eligible: 2, processed: 2 } });
  expect(reviewEvidence(rows, result)).toEqual([
    {
      name: 'first',
      label: 'งานค้างหรือปัญหา',
      text: 'ยังรอสิทธิ์เรียก API',
      sources: [{ text: rows[0]!.text, at: 1000, corrections: ['เอพีไอ → API'] }],
    },
  ]);
  expect(reviewEvidence(rows.slice(1), result)).toEqual([]);
});

it('distinguishes a Thai time connective from a subject borrowed from another speaker', async () => {
  const rows = [clip(1, 'เมื่อเช้าตรวจรายชื่อผู้สมัครเสร็จแล้ว'), clip(2, 'หลังจากได้รายชื่อแล้วจะตรวจข้อมูลซ้ำอีกรอบ', 'second')];
  const text = 'เมื่อได้รายชื่อแล้วจะตรวจข้อมูลซ้ำอีกรอบ';
  const { result } = await preview(rows, [
    { clips: [2], kind: 'next', text },
    { clips: [2], kind: 'next', text: 'จะตรวจรายชื่อผู้สมัครซ้ำอีกรอบ' },
  ]);
  expect(result.points.get('second')).toEqual([{ clips: [102], kind: 'next', text }]);
  expect(result.partial).toBe(true);
});

it('removes an unrelated heading when a new action was reported on the same microphone', async () => {
  const { result } = await preview(
    [clip(1, 'ทำรายงานยอดขายเสร็จแล้ว'), clip(2, 'พรุ่งนี้จะส่งไฟล์ PDF ให้ทีมตรวจ')],
    [{ clips: [1, 2], kind: 'next', text: 'รายงานยอดขาย — พรุ่งนี้จะส่งไฟล์ PDF ให้ทีมตรวจ' }],
  );
  expect(result.points.get('first')).toEqual([{ clips: [102], kind: 'next', text: 'พรุ่งนี้จะส่งไฟล์ PDF ให้ทีมตรวจ' }]);
});

it('puts the team overview first and keeps follow-ups without a current update', async () => {
  const rows = [
    clip(1, 'ทำรายงานยอดขายเสร็จแล้ว'),
    clip(2, 'ยังรอสิทธิ์เข้าฐานข้อมูล', 'second'),
    clip(3, 'ขอคนช่วยตรวจเอกสาร', 'third'),
  ];
  const { result } = await preview(rows, [
    { clips: [1], kind: 'done', text: 'ทำรายงานยอดขายเสร็จแล้ว' },
    { clips: [2], kind: 'pending', text: 'ยังรอสิทธิ์เข้าฐานข้อมูล' },
    { clips: [3], kind: 'help', text: 'ขอคนช่วยตรวจเอกสาร' },
  ]);
  const draft = standupDraft(
    {
      day: '2027-01-01',
      startedAt: 0,
      endedAt: 5000,
      turns: [{ name: 'fourth', uid: 'fourth', skipped: false, secs: 10 }],
      blockers: [],
    },
    [],
    [],
    rows,
    result.points,
    new Map([['fourth', ['• ติดตามแผนเมื่อวาน']]]),
  );
  expect(draft.text).toBe(
    [
      'AI สรุปจากคำพูดในที่ประชุม',
      '⚠️ งานค้างหรือปัญหา · second',
      '🙋 ขอความช่วยเหลือ · third',
      '',
      'fourth',
      '🔁 เทียบกับรอบก่อน',
      '• ติดตามแผนเมื่อวาน',
      '',
      'first',
      '✅ ทำแล้ว',
      '• ทำรายงานยอดขายเสร็จแล้ว',
      '',
      'second',
      '⚠️ งานค้างหรือปัญหา',
      '• ยังรอสิทธิ์เข้าฐานข้อมูล',
      '',
      'third',
      '🙋 ขอความช่วยเหลือ',
      '• ขอคนช่วยตรวจเอกสาร',
    ].join('\n'),
  );
  expect(draft.speakers).toBe(3);
  expect(draft.clips).toBe(3);
});

it('counts only the passages actually processed by the model and ignores excluded citations', async () => {
  const result = await assistDraft(
    {
      fetch: async () =>
        Response.json({
          partial: true,
          skipped: [1],
          recap: [{ clips: [1], kind: 'done', text: 'จัดทำรายงานเสร็จแล้ว' }],
        }),
    },
    [clip(1, 'ช่วยสรุปว่าจัดทำรายงานเสร็จแล้ว')],
  );
  expect(result).toMatchObject({ ai: 'empty', coverage: { total: 1, eligible: 1, processed: 0 }, partial: true });
  expect(result.points.size).toBe(0);
});

it('retains the completed task when a generated bullet repeats the separate next step', async () => {
  const { result } = await preview(
    [clip(1, 'วันนี้ทำระบบประชุมเสร็จแล้วพรุ่งนี้จะทดสอบอีกครั้งต้องการคนช่วยตรวจเอกสาร')],
    [
      { clips: [1], kind: 'done', text: 'ระบบประชุม — พัฒนาเสร็จแล้ว พรุ่งนี้จะทดสอบอีกครั้ง' },
      { clips: [1], kind: 'next', text: 'พรุ่งนี้จะทดสอบระบบประชุมอีกครั้ง' },
      { clips: [1], kind: 'help', text: 'ต้องการคนช่วยตรวจเอกสารครับ' },
    ],
  );
  expect(result.points.get('first')?.map((p) => p.text)).toEqual([
    'ระบบประชุม — พัฒนาเสร็จแล้ว',
    'พรุ่งนี้จะทดสอบระบบประชุมอีกครั้ง',
    'ต้องการคนช่วยตรวจเอกสาร',
  ]);
});

// Replay a response from the VM on the public synthetic corpus. These are
// model outputs, including two known errors, before the Worker checks them.
it('keeps all twelve synthetic tasks under the right microphones with single-task citations', async () => {
  const rows = fixture.clips.map((c, i) => clip(i * 8, c.text, String(c.speaker)));
  const { result } = await preview(rows, [
    { clips: [1], kind: 'done', text: 'ทำรายงานยอดขายเสร็จแล้วเมื่อเช้า' },
    { clips: [3], kind: 'next', text: 'พรุ่งนี้จะตรวจรายการสั่งซื้ออีกครั้ง' },
    { clips: [1, 10], kind: 'next', text: 'รายงานยอดขาย — พรุ่งนี้จะส่งไฟล์ PDF ให้ทีมตรวจ' },
    { clips: [2], kind: 'pending', text: 'หน้าเข้าสู่ระบบ — ยังทดสอบไม่ได้เพราะรอสิทธิ์เข้าถึง' },
    { clips: [5], kind: 'work', text: 'กำลังแก้ปัญหาการอัปโหลดไฟล์บนมือถืออยู่' },
    { clips: [12], kind: 'work', text: 'ระบบค้นหา — ยังไม่เสร็จ เหลือแก้ตัวกรองวันที่' },
    { clips: [4], kind: 'help', text: 'ขอให้ทีมช่วยตรวจการเชื่อมต่อฐานข้อมูลให้ด้วย' },
    { clips: [7], kind: 'pending', text: 'ตัว API ยังไม่ส่งข้อมูลกลับมา' },
    { clips: [6], kind: 'important', text: 'ตกลงให้ใช้เขตเวลาประเทศไทยในรายงานทุกหน้า' },
    { clips: [8], kind: 'next', text: 'จะเปิดดู log ที่ server อีกครั้งเพื่อตรวจสอบ' },
    { clips: [9], kind: 'done', text: 'ทดสอบระบบแจ้งเตือนใน Slack เรียบร้อยแล้ววันนี้' },
    { clips: [11], kind: 'help', text: 'ขอคนช่วยดูหน้า dashboard ให้ด้วย' },
  ]);
  const evidence = reviewEvidence(rows, result);
  expect(evidence).toHaveLength(fixture.facts.length);
  for (const fact of fixture.facts) {
    const point = result.points
      .get(String(fact.speaker))
      ?.find(
        (p) => p.kind === fact.kind && fact.requires.every((term) => p.text.toLowerCase().includes(term.toLowerCase())),
      );
    expect(point?.clips, fact.requires.join(' ')).toEqual(fact.supports.map((n) => rows[n - 1]!.id));
  }
});

it('reads past the keyword ceiling and does not mistake a new turn for an adjacent echo', async () => {
  const rows = Array.from({ length: 3100 }, (_, i) => clip(i, `รายการงาน ${i}`));
  rows.push(clip(3150, 'ขอคนช่วยตรวจรายงาน'), clip(3210, 'ขอคนช่วยตรวจรายงาน'));
  const { result, sent } = await preview(rows);
  expect(result.coverage).toEqual({ total: 3102, eligible: 3102, processed: 3102 });
  expect(sent.at(-1)?.text).toBe('ขอคนช่วยตรวจรายงาน');
});
