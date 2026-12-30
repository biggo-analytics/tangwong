import type { MeetChat } from '@tangwong/meeting';
import { expect, it } from 'vitest';
import { assistDraft, reviewEvidence } from '../src/standup-report';

// What the checks on the model's summary keep and what they cut. All meetings here are made up.
const startedAt = Date.parse('2027-01-02T09:00+07:00');
type Line = [who: string, text: string];
const talk = (lines: Line[]): MeetChat[] =>
  lines.map(([name, text], i) => ({ uid: `u-${name}`, name, id: 100 + i, at: startedAt + 6000 * i, text }));
async function points(lines: Line[], recap: { clips: number[]; kind: string; text: string }[]) {
  const result = await assistDraft({ fetch: async () => Response.json({ recap, partial: false }) }, talk(lines));
  return [...result.points.values()].flat().map((p) => `${p.kind}: ${p.text}`);
}
const one = (source: string, kind: string, text: string) => points([['ก้อง', source]], [{ clips: [1], kind, text }]);

it('reads numbers and English names that speech has in Thai words', async () => {
  expect(await one('ส่งของไปได้สิบแปดกล่องแล้วครับ จากสามสิบกล่อง', 'work', 'ส่งของได้ 18 กล่องจาก 30 กล่อง')).toHaveLength(1);
  expect(await one('ผมต่อเอพีไอของคลังสินค้าอยู่ครับ', 'work', 'กำลังต่อ API ของคลังสินค้า')).toHaveLength(1);
  expect(await one('ส่งของไปได้สิบแปดกล่องแล้วครับ', 'work', 'ส่งของได้ 28 กล่อง')).toEqual([]);
  expect(await one('ผมต่อเอพีไอของคลังสินค้าอยู่ครับ', 'work', 'กำลังต่อ API ของคลังสินค้าใน Azure')).toEqual([]);
});

it('does not take "อย่าง" for "อย่า", nor a polite question for doubt', async () => {
  expect(await one('ป้ายราคาทำเสร็จแล้วค่ะ มีหกอย่าง', 'done', 'ทำป้ายราคาเสร็จแล้ว มี 6 อย่าง')).toEqual([
    'done: ทำป้ายราคาเสร็จแล้ว มี 6 อย่าง',
  ]);
  expect(await one('พี่ก้องช่วยเช็กสต็อกให้หน่อยได้ไหมคะ', 'help', 'ขอให้พี่ก้องช่วยเช็กสต็อก')).toEqual(['help: ขอให้พี่ก้องช่วยเช็กสต็อก']);
  expect(await one('ให้ผมช่วยเช็กสต็อกไหมครับ', 'help', 'ขอคนช่วยเช็กสต็อก')).toEqual([]);
  // an offer is not a request
  expect(await one('ผมช่วยเช็กสต็อกได้นะครับ', 'help', 'เสนอช่วยเช็กสต็อก')).toEqual(['important: เสนอช่วยเช็กสต็อก']);
});

it('takes the subject of a short answer from the question before it, and only from there', async () => {
  const lines: Line[] = [
    ['พิม', 'ใครโทรหาโรงพิมพ์ได้บ้าง'],
    ['ก้อง', 'ผมโทรให้ครับ'],
  ];
  const recap = [{ clips: [2], kind: 'next', text: 'จะโทรหาโรงพิมพ์ให้' }];
  expect(await points(lines, recap)).toEqual(['next: จะโทรหาโรงพิมพ์ให้']);
  const asked = await assistDraft({ fetch: async () => Response.json({ recap, partial: false }) }, talk(lines));
  expect(asked.points.get('u-ก้อง')).toMatchObject([{ clips: [101], asked: [100] }]);
  // somebody's news is not the next speaker's work
  expect(
    await points(
      [
        ['พิม', 'โรงพิมพ์ส่งตัวอย่างมาแล้วค่ะ'],
        ['ก้อง', 'วันนี้ผมจัดชั้นวางของ'],
      ],
      [{ clips: [2], kind: 'work', text: 'จัดชั้นวางของที่โรงพิมพ์' }],
    ),
  ).toEqual([]);
});

it('hears "เสร็จแล้ว" as the answer to what was asked', async () => {
  const lines: Line[] = [
    ['พิม', 'แผ่นพับเสร็จหรือยัง'],
    ['ก้อง', 'เสร็จแล้วครับ'],
  ];
  expect(await points(lines, [{ clips: [2], kind: 'done', text: 'ทำแผ่นพับเสร็จแล้ว' }])).toEqual(['done: ทำแผ่นพับเสร็จแล้ว']);
  expect(await points(lines, [{ clips: [2], kind: 'done', text: 'ทำโปสเตอร์เสร็จแล้ว' }])).toEqual([]);
});

it('never makes a promise, a plan or a condition into finished work', async () => {
  for (const [source, text] of [
    ['ผมสั่งกระดาษให้ครับ', 'สั่งกระดาษให้แล้ว'],
    ['เดี๋ยวผมสั่งกระดาษให้ครับ', 'สั่งกระดาษแล้ว'],
    ['ขอหลังจัดชั้นวางของเสร็จนะครับ', 'จัดชั้นวางของเสร็จแล้ว'],
    ['ชั้นวางของต้องเสร็จก่อนวันเปิดนะ', 'จัดชั้นวางของเสร็จแล้ว'],
    ['ถ้าจัดชั้นวางของเสร็จแล้วค่อยถ่ายรูป', 'จัดชั้นวางของเสร็จแล้ว'],
    ['จัดชั้นวางของเสร็จไปครึ่งเดียวครับ', 'จัดชั้นวางของเสร็จแล้ว'],
  ] as const)
    for (const kind of ['done', 'work'] as const)
      expect(await one(source, kind, text), `${kind} ${source}`).toEqual([]);
  // a condition stays a condition, whatever label the model gave it
  expect(await one('ชั้นวางของต้องเสร็จก่อนวันเปิดนะ', 'done', 'ชั้นวางของต้องเสร็จก่อนวันเปิด')).toEqual([
    'important: ชั้นวางของต้องเสร็จก่อนวันเปิด',
  ]);
});

it('never turns a meaning around', async () => {
  for (const [source, text] of [
    ['ระบบแจ้งเตือนบนไอโฟนไม่เด้งครับ', 'ระบบแจ้งเตือนบนไอโฟนเด้ง'],
    ['เดี๋ยวผมร่างอีเมลให้ลูกค้าครับ', 'ไม่ต้องร่างอีเมลให้ลูกค้า'],
    ['ราคานี้ไม่รวมค่าติดตั้งนะครับ', 'ราคารวมค่าติดตั้ง'],
    ['ผมว่าที่จอดรถยังไม่จำเป็นครับ', 'เห็นว่าที่จอดรถจำเป็น'],
  ] as const)
    for (const kind of ['work', 'pending', 'next', 'important'] as const)
      expect(await one(source, kind, text), `${kind} ${source}`).toEqual([]);
  // not done yet is still to do
  expect(await one('ใบเสนอราคายังไม่ได้ส่งครับ เดี๋ยวจัดการให้วันศุกร์', 'next', 'จะส่งใบเสนอราคาวันศุกร์')).toHaveLength(1);
  expect(await one('ที่เหลือติดตรงร้านยังไม่ส่งรหัสมาให้ครับ', 'pending', 'รอร้านส่งรหัส')).toHaveLength(1);
  expect(await one('ใบเสนอราคายังไม่ได้ส่งครับ', 'work', 'ส่งใบเสนอราคาแล้ว')).toEqual([]);
  // said both ways, or asked one way and answered the other
  expect(await one('ถ้วยรางวัลยังไม่ได้สั่งครับ ผมจะสั่งวันนี้', 'pending', 'ยังไม่ได้สั่งถ้วยรางวัล จะสั่งวันนี้')).toHaveLength(1);
  expect(
    await points(
      [
        ['พิม', 'เก็บเงินค่าเสื้อครบหรือยัง'],
        ['ก้อง', 'ยังครับ เหลือห้องเดียว'],
      ],
      [{ clips: [2], kind: 'pending', text: 'เก็บเงินค่าเสื้อยังไม่ครบ เหลือห้องเดียว' }],
    ),
  ).toEqual(['pending: เก็บเงินค่าเสื้อยังไม่ครบ เหลือห้องเดียว']);
});

it('does not lend the "แล้ว" of one task to a promise in the same breath', async () => {
  const lines: Line[] = [
    ['ก้อง', 'ผมติดต่อร้านป้ายไว้แล้วครับ'],
    ['ก้อง', 'เดี๋ยวผมคอนเฟิร์มร้านวันนี้'],
  ];
  for (const kind of ['done', 'work'])
    expect(await points(lines, [{ clips: [1, 2], kind, text: 'คอนเฟิร์มร้านป้ายวันนี้แล้ว' }]), kind).toEqual([]);
  expect(await points(lines, [{ clips: [1, 2], kind: 'work', text: 'ติดต่อร้านป้ายแล้ว จะคอนเฟิร์มวันนี้' }])).toHaveLength(1);
});

it('keeps finished work with what follows from it, as progress', async () => {
  expect(await one('จองรถแล้วครับ เขาจะมารับวันพุธ', 'done', 'จองรถแล้ว จะมารับวันพุธ')).toEqual(['work: จองรถแล้ว จะมารับวันพุธ']);
  expect(await one('เขาจะมารับวันพุธครับ', 'done', 'จองรถแล้ว จะมารับวันพุธ')).toEqual([]);
});

it('puts a point that is only a plan under the next steps, also when the model calls it progress', async () => {
  expect(await one('วันนี้จะเริ่มจัดชั้นวางของในคลังครับ', 'work', 'วันนี้จะเริ่มจัดชั้นวางของในคลัง')).toEqual([
    'next: วันนี้จะเริ่มจัดชั้นวางของในคลัง',
  ]);
  expect(await one('เดี๋ยวผมขอราคาจากโรงพิมพ์ก่อนครับ', 'work', 'ใบปลิว — จะขอราคาจากโรงพิมพ์')).toEqual([
    'next: จะขอราคาจากโรงพิมพ์',
  ]);
  // progress with a plan behind it, somebody else's plan, a decision, and a plan that nobody spoke of
  for (const [source, kind, text] of [
    ['จัดชั้นวางของไปครึ่งหนึ่งแล้ว พรุ่งนี้จะทำต่อครับ', 'work', 'จัดชั้นวางของไปครึ่งหนึ่งแล้ว พรุ่งนี้จะทำต่อ'],
    ['ช่างจะมาจัดชั้นวางของพรุ่งนี้ครับ', 'work', 'ช่างจะมาจัดชั้นวางของพรุ่งนี้'],
    ['พรุ่งนี้จะปิดคลังนับของครับ', 'important', 'พรุ่งนี้จะปิดคลังนับของ'],
  ] as const)
    expect(await one(source, kind, text)).toEqual([`${kind}: ${text}`]);
  expect(await one('ผมจัดชั้นวางของอยู่ครับ', 'work', 'จะจัดชั้นวางของ')).not.toContain('next: จะจัดชั้นวางของ');
});

it('cuts deadlines and reported speech that nobody said', async () => {
  expect(await one('วันศุกร์ต้องมีคนอยู่คลังนะ', 'important', 'ต้องจัดคลังให้เสร็จก่อนวันศุกร์')).toEqual([]);
  expect(await one('วันพุธมันหลังวันเปิดแล้วนะ', 'important', 'พิมแจ้งว่าวันพุธอยู่หลังวันเปิด')).toEqual([]);
  expect(await one('เรื่องย้ายคลังยังไม่ทำรอบนี้ใช่ไหมครับ', 'important', 'ยืนยันว่ายังไม่ย้ายคลังรอบนี้')).toEqual([]);
  expect(await one('น่าจะส่งของวันจันทร์ครับ', 'work', 'ส่งของวันจันทร์')).toEqual([]);
});

it('leaves out rounds of "how is it going" without calling the summary incomplete', async () => {
  const result = await assistDraft(
    {
      fetch: async () =>
        Response.json({
          recap: [
            { clips: [1], kind: 'work', text: 'สอบถามความคืบหน้าแผ่นพับ' },
            { clips: [2], kind: 'pending', text: 'แผ่นพับ — ยังรอรูปจากช่างภาพ' },
          ],
          partial: false,
        }),
    },
    talk([
      ['พิม', 'แผ่นพับถึงไหนแล้ว'],
      ['ก้อง', 'ยังรอรูปจากช่างภาพครับ'],
    ]),
  );
  expect(result.partial).toBe(false);
  expect([...result.points.values()].flat().map((p) => p.text)).toEqual(['แผ่นพับ — ยังรอรูปจากช่างภาพ']);
  // any other plain question is no progress, but it may be worth a line of its own
  expect(await one('ร้านป้ายจะมาติดตั้งเมื่อไหร่', 'work', 'ถามวันติดตั้งป้าย')).toEqual([]);
  expect(await one('ร้านป้ายจะมาติดตั้งเมื่อไหร่', 'important', 'ถามวันติดตั้งป้าย')).toHaveLength(1);
});

it('gives no news from a question that was only asked in the meeting', async () => {
  for (const [source, text] of [
    // the transcriber often writes "ล่ะ" as "ละ"
    ['ดีมาก แล้วตู้แช่เค้กละ', 'ถามความคืบหน้าตู้แช่เค้กกับทีม'],
    ['พี่พิมครับ ป้ายหน้าร้านใช้ป้ายเดิม หรือทำใหม่', 'ป้ายหน้าร้าน — ถามพี่พิมว่าจะใช้ป้ายเดิมหรือทำใหม่'],
    ['แล้ววันเปิดร้านคือวันไหนคะ จะได้บอกลูกค้า', 'ถามวันเปิดร้านเพื่อจะได้บอกลูกค้า'],
  ] as const)
    expect(await one(source, 'work', text), source).toEqual([]);
  // a question to somebody outside is work, with its answer
  expect(await one('เมื่อเช้าโทรถามโรงพิมพ์แล้วครับ เขาขอเวลาอีกสองวัน', 'work', 'ถามโรงพิมพ์แล้ว เขาขอเวลาอีก 2 วัน')).toHaveLength(
    1,
  );
  // "which day" is a question too: the answer to it keeps the title that says of what
  expect(
    await points(
      [
        ['พิม', 'งานเลี้ยงปีใหม่วันไหนคะ'],
        ['ก้อง', 'วันอาทิตย์ที่สิบครับ ต้องจองร้านก่อนเจ็ดวัน'],
      ],
      [{ clips: [2], kind: 'important', text: 'งานเลี้ยงปีใหม่ — วันอาทิตย์ที่ 10 ต้องจองร้านก่อน 7 วัน' }],
    ),
  ).toEqual(['important: งานเลี้ยงปีใหม่ — วันอาทิตย์ที่ 10 ต้องจองร้านก่อน 7 วัน']);
});

it('drops a heading that is not in the words and keeps the sentence under it', async () => {
  const lines: Line[] = [
    ['พิม', 'โปสเตอร์กับแผ่นพับใช้กระดาษเดิม'],
    ['ก้อง', 'วันนี้ผมจัดชั้นวางของในคลัง'],
  ];
  expect(await points(lines, [{ clips: [2], kind: 'work', text: 'โปสเตอร์ — จัดชั้นวางของในคลัง' }])).toEqual([
    'work: จัดชั้นวางของในคลัง',
  ]);
});

it('does not take "ไปยัง" for a denial, nor a question after finished work for doubt', async () => {
  expect(await one('ผมส่งจดหมายแจ้งไปแล้วเมื่อวันจันทร์', 'done', 'ส่งจดหมายไปยังลูกค้าแล้วเมื่อวันจันทร์')).toHaveLength(1);
  expect(await one('โปสเตอร์เสร็จสองแบบแล้ว พี่พิมดูหรือยังครับ', 'done', 'ทำโปสเตอร์เสร็จ 2 แบบแล้ว')).toHaveLength(1);
  expect(await one('โปสเตอร์เสร็จแล้ว ใช่ไหมครับ', 'done', 'ทำโปสเตอร์เสร็จแล้ว')).toEqual([]);
});

it('asks once more when the answer covers far too little, and keeps the fuller one', async () => {
  const lines: Line[] = Array.from({ length: 14 }, (_, i) => [i % 2 ? 'ก้อง' : 'พิม', `วันนี้จัดกล่องสินค้าชุดที่ ${i + 1}`]);
  const row = (i: number) => ({ clips: [i], kind: 'work', text: `จัดกล่องสินค้าชุดที่ ${i}` });
  const asks = async (...answers: ({ clips: number[] }[] | number)[]) => {
    let calls = 0;
    const service = {
      fetch: async () => {
        const recap = answers[calls++];
        return typeof recap === 'number'
          ? new Response(null, { status: recap })
          : Response.json({ recap: recap ?? [], partial: false });
      },
    };
    const result = await assistDraft(service, talk(lines));
    return { calls, ai: result.ai, kept: [...result.points.values()].flat().length };
  };
  const full = Array.from({ length: 10 }, (_, i) => row(i + 1));
  expect(await asks(full)).toEqual({ calls: 1, ai: 'ready', kept: 10 });
  expect(await asks([row(1)], full)).toEqual({ calls: 2, ai: 'ready', kept: 10 });
  expect(await asks([], full)).toEqual({ calls: 2, ai: 'ready', kept: 10 });
  // a second answer that is worse, busy or broken changes nothing
  expect(await asks([row(1), row(2)], [row(3)])).toEqual({ calls: 2, ai: 'ready', kept: 2 });
  expect(await asks([row(1), row(2)], 429)).toEqual({ calls: 2, ai: 'ready', kept: 2 });
  expect(await asks([row(1), row(2)], 500)).toEqual({ calls: 2, ai: 'ready', kept: 2 });
});

it('shows the question beside the answer that needs it', async () => {
  const rows = talk([
    ['พิม', 'ใครโทรหาโรงพิมพ์ได้บ้าง'],
    ['ก้อง', 'ผมโทรให้ครับ'],
    ['ก้อง', 'วันนี้ผมจัดชั้นวางของในคลัง'],
  ]);
  const recap = [
    { clips: [2], kind: 'next', text: 'จะโทรหาโรงพิมพ์ให้' },
    { clips: [3], kind: 'work', text: 'จัดชั้นวางของในคลัง' },
  ];
  const result = await assistDraft({ fetch: async () => Response.json({ recap, partial: false }) }, rows);
  const [first, second] = reviewEvidence(rows, result);
  expect(first).toMatchObject({ name: 'ก้อง', asked: [{ name: 'พิม', text: 'ใครโทรหาโรงพิมพ์ได้บ้าง' }] });
  expect(second).not.toHaveProperty('asked');
});
