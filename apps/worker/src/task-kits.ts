import type { TkAct, TkFieldType, TkKit, TkStage, TkTrigger } from '@tangwong/protocol';
import { TK_KIT_INFO } from '@tangwong/protocol/task-logic';
import { addChecklist, newBatch } from './task-ops';
import { spread } from './task-pos';
import { addRule } from './task-rules';
import { ensureSprint } from './task-sprints';
import type { TaskBoards } from './tasks';

/*
 * What is in the ready-made boards (ADR 0050). Their names, colours and columns are in `TK_KIT_INFO`, which the picker
 * shows; here is what each column is for, and the labels, fields, rules and template cards that come with it.
 */

type KitCard = {
  title: string;
  /** Its column, counted from 0. */
  list?: number;
  desc?: string;
  /** Labels by their place in the kit. */
  labels?: number[];
  checks?: [title: string, items: string[]][];
  pts?: number;
  /** An ordinary card, not a template. */
  plain?: true;
};
type Kit = {
  /** One per column of `TK_KIT_INFO`: what it is for, and the most cards it should hold. */
  stages: (TkStage | [TkStage, number])[];
  agile?: true;
  labels?: [name: string, color: string][];
  fields?: { name: string; type: TkFieldType; opts?: string[]; front?: true }[];
  rules?: (list: (n: number) => number, label: (n: number) => number) => [string, TkTrigger, TkAct[]][];
  cards?: KitCard[];
};

const BLUE = '#3a8fd8';
const VIOLET = '#9a62d6';
const RED = '#e5484d';
const AMBER = '#e9a23b';
const GREEN = '#2c9d6a';
const CORAL = '#e0745a';
const GREY = '#5b6472';
const PINK = '#d6458f';
const TEAL = '#14a3a3';

const BUG: KitCard = {
  title: 'แจ้งบั๊ก',
  labels: [1],
  desc: '**เกิดอะไรขึ้น**\n\n**ที่ควรเป็น**\n\n**ทำซ้ำอย่างไร**\n1. \n2. \n\n**เครื่องและเวอร์ชันที่ใช้**\n',
  checks: [['ก่อนปิด', ['ทำซ้ำได้และรู้สาเหตุ', 'แก้แล้วลองซ้ำอีกครั้ง', 'มีเทสต์กันไม่ให้กลับมาอีก']]],
};
const DONE_BOX = 'ติ๊กเสร็จแล้วย้ายไปคอลัมน์สุดท้าย';

const KITS: Record<TkKit, Kit> = {
  agile: {
    agile: true,
    stages: ['backlog', 'todo', ['doing', 5], ['review', 5], 'done'],
    labels: [
      ['Story', GREEN],
      ['Bug', RED],
      ['Task', BLUE],
      ['Spike', VIOLET],
      ['Epic', PINK],
      ['ติดปัญหา', AMBER],
    ],
    fields: [{ name: 'ความสำคัญ', type: 'drop', opts: ['ด่วนมาก', 'สูง', 'กลาง', 'ต่ำ'], front: true }],
    rules: (list, label) => [
      [DONE_BOX, { on: 'done' }, [{ do: 'move', list: list(4), top: true }]],
      [
        'รับงานนี้',
        { on: 'button' },
        [
          { do: 'who', uid: 'me', on: true },
          { do: 'move', list: list(2) },
        ],
      ],
      ['ติดปัญหา', { on: 'button' }, [{ do: 'label', label: label(5), on: true }]],
      ['แก้ปัญหาแล้ว', { on: 'button' }, [{ do: 'label', label: label(5), on: false }]],
    ],
    cards: [
      {
        plain: true,
        title: 'เริ่มใช้บอร์ด Sprint นี้',
        labels: [2],
        desc: 'ลองทำตามเช็กลิสต์นี้หนึ่งรอบ แล้วเก็บการ์ดนี้เข้าคลังได้เลย\n\n**Backlog** คืองานทั้งหมดที่ยังไม่ถึงคิว เรียงงานสำคัญไว้บนสุด\n**Sprint** คือรอบทำงานสั้นๆ ที่ทีมตกลงกันว่าจะทำอะไรให้เสร็จ\n**แต้ม** บอกว่างานหนักแค่ไหนเมื่อเทียบกัน (1, 2, 3, 5, 8) ไม่ใช่จำนวนชั่วโมง',
        checks: [
          [
            'เริ่มต้น 5 ขั้น',
            [
              'เพิ่มงานลงคอลัมน์ Backlog (วางหลายบรรทัดได้ จะได้หลายการ์ด)',
              'ใส่แต้มและคนรับผิดชอบให้งานที่จะทำก่อน',
              'กด "วางแผน Sprint" ที่แถบด้านบน เลือกงาน แล้วเริ่ม Sprint',
              'ลากการ์ดไปตามคอลัมน์เมื่องานคืบหน้า',
              'จบรอบแล้วกด "จบ Sprint" งานที่ค้างจะย้ายไปรอบถัดไปให้เอง',
            ],
          ],
        ],
      },
      {
        title: 'User story',
        labels: [0],
        desc: '**ในฐานะ** \n**ฉันต้องการ** \n**เพื่อที่จะ** \n',
        checks: [
          ['เงื่อนไขที่ถือว่าผ่าน', ['ใช้งานตามที่เขียนไว้ได้จริง']],
          ['Definition of Done', ['ทำเสร็จและลองเองแล้ว', 'มีคนอื่นตรวจแล้ว', 'ทดสอบผ่าน', 'บอกทีมหรือผู้ใช้แล้ว']],
        ],
      },
      { ...BUG, pts: 1 },
      {
        title: 'Spike: หาคำตอบ',
        labels: [3],
        desc: '**คำถามที่ต้องตอบ**\n\n**ให้เวลาไม่เกิน**\n\n**สรุปที่ได้**\n',
      },
      {
        title: 'Sprint retrospective',
        labels: [2],
        desc: 'คุยกันสั้นๆ หลังจบรอบ',
        checks: [
          ['อะไรไปได้ดี', []],
          ['อะไรควรปรับ', []],
          ['รอบหน้าจะลองทำอะไร', []],
        ],
      },
    ],
  },
  kanban: {
    stages: ['todo', ['doing', 5], 'review', 'done'],
    labels: [
      ['ด่วน', RED],
      ['สำคัญ', AMBER],
      ['ทั่วไป', BLUE],
      ['ติดปัญหา', PINK],
    ],
    rules: (list) => [[DONE_BOX, { on: 'done' }, [{ do: 'move', list: list(3), top: true }]]],
  },
  bugs: {
    stages: ['backlog', 'todo', ['doing', 5], 'review', 'done'],
    labels: [
      ['ร้ายแรง', RED],
      ['บั๊ก', CORAL],
      ['เล็กน้อย', AMBER],
      ['ทำซ้ำไม่ได้', GREY],
      ['ซ้ำกับใบอื่น', VIOLET],
    ],
    fields: [{ name: 'พบในเวอร์ชัน', type: 'text', front: true }],
    rules: (list) => [
      [DONE_BOX, { on: 'done' }, [{ do: 'move', list: list(4), top: true }]],
      [
        'รับไปแก้',
        { on: 'button' },
        [
          { do: 'who', uid: 'me', on: true },
          { do: 'move', list: list(2) },
        ],
      ],
    ],
    cards: [BUG],
  },
  retro: {
    stages: ['', '', '', 'todo'],
    labels: [
      ['ทีม', BLUE],
      ['กระบวนการ', VIOLET],
      ['เครื่องมือ', TEAL],
    ],
  },
  roadmap: {
    stages: ['backlog', 'todo', 'todo', 'doing', 'done'],
    labels: [
      ['ฟีเจอร์ใหม่', GREEN],
      ['ปรับปรุง', BLUE],
      ['ระบบเบื้องหลัง', GREY],
      ['ประชาสัมพันธ์', PINK],
    ],
    rules: (list) => [[DONE_BOX, { on: 'done' }, [{ do: 'move', list: list(4), top: true }]]],
  },
  event: {
    stages: ['todo', 'doing', 'review', 'done'],
    labels: [
      ['สถานที่', TEAL],
      ['อาหาร', AMBER],
      ['โปรแกรม', VIOLET],
      ['ประชาสัมพันธ์', PINK],
      ['งบประมาณ', GREEN],
    ],
    fields: [{ name: 'งบ (บาท)', type: 'number', front: true }],
    rules: (list) => [[DONE_BOX, { on: 'done' }, [{ do: 'move', list: list(3), top: true }]]],
    cards: [
      {
        title: 'จัดหาผู้ให้บริการ',
        checks: [['ขั้นตอน', ['ขอใบเสนอราคา 2-3 เจ้า', 'เทียบราคาและเลือก', 'ยืนยันวันและเวลา', 'จดเบอร์ติดต่อวันจริง']]],
      },
    ],
  },
  week: {
    stages: ['todo', '', '', '', '', '', 'done'],
    labels: [
      ['ด่วน', RED],
      ['ประชุม', VIOLET],
      ['งานเดี่ยว', BLUE],
    ],
    rules: (list) => [
      [DONE_BOX, { on: 'done' }, [{ do: 'move', list: list(6), top: true }]],
      ['เริ่มสัปดาห์ใหม่ (เก็บงานที่เสร็จ)', { on: 'board' }, [{ do: 'clear', list: list(6) }]],
    ],
  },
  blank: { stages: [] },
};

/** Fill a new board, inside the transaction that made it. */
export function buildKit(t: TaskBoards, board: number, uid: string, kit: TkKit) {
  const k = KITS[kit];
  const { lists: names } = TK_KIT_INFO[kit];
  const now = t.h.now();
  if (k.agile) t.sql.exec('UPDATE tk_boards SET agile = 1 WHERE id = ?', board);
  const keys = spread(names.length);
  const lists = names.map((name, i) => {
    const s = k.stages[i] ?? '';
    const [stage, lim] = typeof s === 'string' ? [s, 0] : s;
    const id = t.addList(board, name, keys[i]!, { stage, lim });
    t.log(board, null, uid, 'list.add', { list: id });
    return id;
  });
  const labels = (k.labels ?? []).map(([name, color]) => t.addLabel(board, name, color));
  const order = spread(k.fields?.length ?? 0);
  for (const [i, f] of (k.fields ?? []).entries())
    t.sql.exec(
      'INSERT INTO tk_fields(board, name, type, opts, front, pos) VALUES (?, ?, ?, ?, ?, ?)',
      board,
      f.name,
      f.type,
      JSON.stringify(f.opts ?? []),
      f.front ? 1 : 0,
      order[i]!,
    );
  const rules =
    k.rules?.(
      (n) => lists[n]!,
      (n) => labels[n]!,
    ) ?? [];
  for (const [name, trig, acts] of rules) addRule(t, { board, name, trig, acts, by: uid });
  for (const [i, c] of (k.cards ?? []).entries()) {
    const id = t.sql
      .exec<{ id: number }>(
        `INSERT INTO tk_cards(board, list, title, descr, pos, tpl, by, created, active, pts)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        board,
        lists[c.list ?? 0]!,
        c.title,
        c.desc ?? '',
        spread(k.cards!.length)[i]!,
        c.plain ? 0 : 1,
        uid,
        now,
        now,
        c.pts ?? null,
      )
      .one().id;
    for (const l of c.labels ?? []) t.sql.exec('INSERT INTO tk_card_labels(card, label) VALUES (?, ?)', id, labels[l]!);
    // the board opens after this: nobody has to be told, so what the helper collects is dropped
    for (const [title, items] of c.checks ?? []) addChecklist(t, newBatch(board, uid), id, title, items);
  }
  if (k.agile) ensureSprint(t, board);
}
