import type { TkStage } from '@tangwong/protocol';
import { MEET_OPS, MEET_TEXT_MAX, type MeetOp, type MeetWhy } from '@tangwong/protocol/meet-plan';
import { dayOf } from '@tangwong/protocol/task-logic';
import * as v from 'valibot';
import { type SaidDay, saidDays, thaiDue } from './meet-plan-date';
import { alike, called, invented, keys, overlap, plain, same } from './meet-plan-words';

/*
 * What the assistant proposed, checked against the words it cites (ADR 0051). It runs on a small model, so nothing it
 * says is trusted: each proposal must point at real passages, name a card and a person that were heard there, and say
 * something the words support. A proposal that passes everything is `sure`; the others go to a person with the reason.
 * Pure: the same words and the same proposals always give the same plan.
 */

/** One passage as it was sent: the words of one microphone, with the ids of the clips it is made of. */
export interface Passage {
  uid: string;
  at: number;
  text: string;
  ids: number[];
}
/** A card the assistant was told about. Below 0: a new card of this same plan, not made yet. */
export interface PlanCard {
  id: number;
  title: string;
  who: string[];
  stage: TkStage;
  due: string;
}
export interface PlanPerson {
  uid: string;
  name: string;
  /** On the board, so a card can be theirs. */
  member: boolean;
}

const text = (max: number) =>
  v.pipe(v.string(), v.maxLength(max), v.regex(/^[^\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]*$/u), v.trim());
const n = (max: number) => v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(max));
export const ProposalSchema = v.strictObject({
  clips: v.pipe(v.array(v.pipe(n(96), v.minValue(1))), v.minLength(1), v.maxLength(6)),
  op: v.picklist(MEET_OPS),
  card: n(200),
  name: text(40),
  who: v.pipe(v.array(v.pipe(n(96), v.minValue(1))), v.maxLength(4)),
  title: text(120),
  text: v.pipe(text(240), v.minLength(1)),
  due: text(60),
  stage: v.picklist(['', 'backlog', 'todo', 'doing', 'review', 'done']),
  verdict: v.picklist(['ok', 'maybe', 'no']),
});
export type Proposal = v.InferOutput<typeof ProposalSchema>;

/** One line of a plan while it is being made. */
export interface Found {
  op: MeetOp;
  card: number;
  title: string;
  text: string;
  uid: string;
  who: string[];
  /** Who hands the card over (`assign`). */
  drop?: string[];
  call?: string;
  due?: string;
  said?: string;
  stage?: TkStage;
  like?: number;
  why: MeetWhy[];
  /** The clips behind it. */
  ids: number[];
  /** When it was said, to know which of two things came last. */
  at: number;
}

export interface Heard {
  clips: Passage[];
  cards: PlanCard[];
  people: PlanPerson[];
}

const DONE =
  /เสร็จ|เรียบร้อย|สำเร็จ|ปิดงาน|ปิดการ์ด|ปิดได้|ผ่าน(?:แล้ว|เลย|หมด)|ครบ(?:แล้ว|ทุก|หมด)|ใช้ได้(?:เลย|แล้ว)|ขึ้นระบบ|ขึ้นเว็บ|ขึ้นโปรด|(?:แก้|ส่ง|จอง|ทำ|โอน|อัปเดต|อัพเดต|อัปโหลด|อัพโหลด|ปล่อย|ซื้อ|จ่าย|เขียน|โทร|ติดต่อ|นัด|เคลียร์|เปลี่ยน|ลง|ติดตั้ง|ย้าย|แพ็ก|แพ็ค|สั่ง|ประกาศ|เก็บ|พิมพ์|ตรวจ|ทดสอบ|เทสต์?|ดีพลอย|เมิร์จ|เมิร์ช|คุย|ปิด|สรุป|จัด|ถ่าย|อบรม|วาด|ออกแบบ|ต่อ|เช็ก|เช็ค|เช่า|จ้าง|ล้าง|ซ่อม|เซ็น|สมัคร|ยื่น|แปล|อัด|สร้าง|คืน).{0,40}แล้ว(?!กัน|ก็|ค่อย|จะ)|\b(?:done|finished|fixed|completed|shipped|merged|deployed)\b/i;
const NOT_DONE =
  /ยังไม่|ไม่เสร็จ|ไม่ผ่าน|ไม่สำเร็จ|ไม่เรียบร้อย|ไม่ได้(?:กด|ทำ|ส่ง|เริ่ม|แก้)|เกือบ|บ้างแล้ว|บางส่วน|ครึ่ง|(?<!ช่วย)เหลือ|ใกล้เสร็จ|ใกล้แล้ว|รอผล|รอตรวจ|รอทดสอบ|รอรีวิว|น่าจะ|คาดว่า|คงจะ|อาจจะ|ถ้า|จะเสร็จ|ให้เสร็จ|ต้องเสร็จ|ให้เรียบร้อย|\b(?:not|almost|partly|pending)\b/i;
/** "เดี๋ยวลดลงนิดนึงแล้วปิดเลย": a promise, not a report. */
const LATER = /เดี๋ยว(?!นี้).*(?:แล้ว|เสร็จ|ปิด|ครบ|เรียบร้อย)/;
/** Finished beyond doubt: people use it already. */
const LIVE = /ขึ้นโปรด|ขึ้นระบบ|ขึ้นเว็บ|ขึ้นจริง|ใช้งานจริง|ปล่อยแล้ว|ปิดงาน|ใช้ได้(?:เลย|แล้ว)|\b(?:shipped|deployed|released|live)\b/i;
const ASKED = /[?？]|ไหม|มั้ย|หรือยัง|หรือเปล่า|รึเปล่า|หรือไม่|ใช่ไหม|เสร็จยัง|เหรอ|หรอ|\b(?:is it|did you|have you)\b/i;
const STUCK =
  /ติด|ปัญหา|รอ|ค้าง|พัง|ล่ม|ไม่ได้|ไม่ผ่าน|ไม่มี|ไม่ทัน|ไม่ไหว|ไม่พอ|ไม่ส่ง|ไม่ขึ้น|ไม่ตอบ|เสีย|เพี้ยน|ขาด|ช่วย|ขอคน|ต้องการ|บั๊ก|เออเรอร์|เอเรอร์|\b(?:blocked|waiting|stuck|error|fail\w*|bug|need)\b/i;
const NOT_STUCK = /ไม่ติด|ไม่ได้ติด|ไม่มีปัญหา|ไม่ต้องรอ|หายแล้ว|\bnot blocked\b/i;
const REVIEW = /ตรวจ|รีวิว|พีอาร์|\bpr\b|ทดสอบ|เทส|อนุมัติ|ให้ดู|ดูแล้ว|รอฟีดแบ็ก|รอเลือก|เลือกแบบ|คิวเอ|\breview\b|\bqa\b|\btest/i;
const PARKED =
  /พัก|เลื่อน|ไว้ก่อน|ไว้สปรินต์|สปรินต์หน้า|รอบหน้า|รอบนี้|ยังไม่ทำ|ไว้ทีหลัง|เดือนหน้า|อาทิตย์หน้า|สัปดาห์หน้า|ไม่ด่วน|อย่าเพิ่ง|ยังไม่ต้อง|ค่อยทำ/;
const REFUSED = /ไม่ว่าง|ไม่สะดวก|ไม่ไหว|ไม่ทัน|ขอผ่าน|ไม่ได้(?:ครับ|ค่ะ|คะ|เลย)|ทำไม่ได้|ไปไม่ได้|ติดประชุม|(?<!จะได้)ไม่ต้อง(?!ห่วง|กังวล)/;
/** "ใครก็ได้ช่วยจองห้องหน่อย": whoever asks for anybody has not taken it, unless they add that they will. */
const ANYONE =
  /ใคร(?:ก็ได้|ก้ได้|ว่าง|พอ|จะ|ช่วย|สะดวก|อยาก|รับ|สนใจ|ทำ|ไป|มีเวลา|ไหว|ถนัด)|มีใคร|หาคน|ขอคน|ขออาสา|\b(?:anyone|anybody|somebody|someone)\b/i;
const TAKEN = /เอง|เดี๋ยว|(?:ผม|หนู|พี่|เรา|ฉัน)(?:จะ)?(?:ทำ|จัดการ|รับ|ดู|ไป)|รับ(?:ไว้|ไป)|\bi'?ll\b/i;
const HANDED =
  /แทน|ฝาก|รับไป|รับต่อ|รับช่วง|ทำต่อ|ส่งต่อ|โอน|เปลี่ยนให้|เปลี่ยนเป็น|ย้ายให้|ยกให้|ให้.{1,20}(?:ทำ|จัดการ|ดูแล|รับ)|รับ(?:ครับ|ค่ะ|เอง|ไว้)|เอาเอง|ทำเอง/;
/** An answer that agrees. */
const YES = /^(?:ครับ|ค่ะ|คะ|อืม|เออ)|ได้(?:เลย|ครับ|ค่ะ|คะ|สิ|$)|โอเค|ตกลง|รับทราบ|จัดให้|\b(?:ok|okay|sure|yes|will do)\b/i;
const MAYBE = /น่าจะ|คิดว่า|อาจ|คง|ประมาณ|ราวๆ|ราว ๆ|ถ้าทัน/;
/** Words about when work is due. Without them a day is only mentioned ("สัญญาหมดสิ้นเดือน"), or due for a part of it. */
const DEADLINE = /เลื่อน|ขยับ|กำหนด|เดดไลน์|เส้นตาย|ให้?เสร็จ|ไม่รอ|เปลี่ยนเป็นวัน/;
/** Just before a day: that is when it starts, not when it is due. In the spelling of `plain`. */
const STARTS = /เริม(?!ไป|แลว|ได)(?!.*(?:เสรจ|สง|แลว|ครับ|คะ)).{0,30}$/u;
const MOVED = /แล้ว|เริ่ม|กำลัง|ไป(?:ครึ่ง|ได้)|ได้.{0,12}(?:เจ้า|ตัว|บท|หน้า|ข้อ|อัน)|เหลือ|ถึง|คืบ|จะ|เดี๋ยว|ทำ|อยู่|วันนี้|ยัง|เวอร์ชัน|เพิ่ม/;

/** Speech has no commas: cut it where people move to the next thing. */
const CUT =
  /[\n\r;。]+|(?<=[.!?])\s+|(?=แต่(?!ละ|ง))|(?=ส่วน(?!ใหญ่|ตัว|ลด|ประกอบ))|(?=แล้วก็|หลังจากนั้น|จากนั้น|อีกเรื่อง|เหลือแค่|เหลือ(?=อีก|ทำ|ส่วน|ปุ่ม|หน้า))|(?<=(?:ครับ|ค่ะ|นะคะ))(?=\S)/gu;
const clauses = (s: string) =>
  s
    .split(CUT)
    .map((p) => p.trim())
    .filter(Boolean);

/** Whether the words say that this card is finished, in one clause of their own. */
function finished(words: string, card: PlanCard, cards: PlanCard[]): boolean {
  let subject = false;
  return clauses(words).some((part) => {
    const here = overlap(card.title, part);
    const other = cards.some((c) => c.id !== card.id && overlap(c.title, part).hit > here.hit);
    if (here.hit) subject = !other;
    else if (other) subject = false;
    // an answer without a subject ("เสร็จแล้วค่ะ") goes with the card named before it
    const over = DONE.test(part) && !NOT_DONE.test(part) && !LATER.test(part) && !ASKED.test(part);
    return over && !other && (here.hit > 0 || subject);
  });
}

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
/** Without the person in front, as the board writes the name or as it was heard. */
const nameless = (s: string, names: string[]) =>
  names.reduce(
    (t, name) => (name && t.startsWith(name) && t.length > name.length + 3 ? t.slice(name.length).trim() : t),
    s,
  );
/** A title as a card has it: no person in front, no polite word at the end. */
function tidyTitle(title: string, names: string[]): string {
  const t = nameless(title.replace(/^[-•*\s]+/, '').trim(), names).replace(/^(?:ช่วย|รบกวน|เดี๋ยว|จะ|ต้อง)(?=\S{4})/u, '');
  // each ending once: with "นะคะ" beside "นะ" and "คะ" a model that repeats itself would keep this busy for a minute
  return t.replace(/(?:(?:ให้)?หน่อย|ด้วย|ครับ|ค่ะ|คะ|นะ)+$/u, '').trim() || title;
}

/**
 * The day a phrase means, from the passage it was said in (`by`, when that is known). `guess`: read from the words, not
 * from the assistant. Null: no day to finish by.
 */
function when(
  p: Proposal,
  cited: Passage[],
): (SaidDay & { maybe: boolean; guess?: true; by?: Passage }) | 'unread' | null {
  if (!p.due) return null;
  const phrase = plain(p.due);
  if (!phrase) return null;
  // the last time it was said is what counts
  for (const c of [...cited].reverse()) {
    const words = plain(c.text);
    const at = words.lastIndexOf(phrase);
    if (at < 0) continue;
    const day = thaiDue(p.due, dayOf(c.at));
    if (!day) return 'unread';
    // "วันศุกร์ เอ้ย ไม่ใช่": taken back in the same breath
    if (/^(?:เอย|ไมใช|ไมสิ|หมายถึง)/.test(words.slice(at + phrase.length))) return 'unread';
    if (STARTS.test(words.slice(0, at))) return null;
    return {
      ...day,
      by: c,
      maybe: MAYBE.test(c.text.slice(Math.max(0, c.text.indexOf(p.due.slice(0, 4)) - 24), c.text.length)),
    };
  }
  // The assistant put it in its own words ("วันที่ 25") or misread it ("สิบมกรา" for "สิบห้ามกรา"). It must be a day that was
  // named. When only another one was, that is the one, and a person looks at it.
  const today = dayOf(cited.at(-1)!.at);
  const named = saidDays(
    cited.map((c) => c.text),
    today,
  );
  const meant = thaiDue(p.due, today);
  // a loose phrase ("กลางอาทิตย์") does not choose between days that were named plainly
  const day = named.find((d) => d.day === meant?.day && d.rough === meant.rough);
  if (day) return { ...day, maybe: false };
  return named.length === 1 ? { ...named[0]!, maybe: false, guess: true } : 'unread';
}

/** What a helper takes on, as the title of a card: without who, when and the polite words around it. */
function errand(p: Proposal, names: string[]): string {
  return nameless(p.text, names)
    .replace(p.due, '')
    .trim()
    .replace(
      /^(?:อาสา|รับปาก(?:ว่า)?|จะ|เดี๋ยว|ช่วย|รับ(?=ทำ|แก้|จอง|หา|ดู|เขียน|ซื้อ|สั่ง|โทร|ติดต่อ|เช็[กค]|ตรวจ|ออกแบบ|เตรียม|จัด|ไป|เป็น))+(?=\S{4})/u,
      '',
    )
    .replace(/\s*(?:กำหนด|ให้|เสร็จ|แล้ว|ภายใน|ก่อน)*\s*$/u, '')
    .trim();
}

const namesOf = (p: Proposal, h: Heard) => [...p.who.map((i) => h.people[i - 1]?.name ?? ''), p.name];

/** One proposal against its words. Null when nothing in them supports it. */
export function judge(proposal: Proposal, h: Heard): Found | null {
  let p = proposal;
  // work that was only reported on: the sentence stands in for a title, and starts with who did it
  if (p.op === 'new' && p.title === p.text && !p.who.length && !p.name) {
    const i = h.people.findIndex((x) => p.text.startsWith(x.name));
    if (i >= 0) p = { ...p, who: [i + 1], name: h.people[i]!.name };
  }
  const f = weigh(p, h);
  // Help with a card nobody named, by a day of its own, is a piece of work of its own: a bug found while testing.
  if (p.op !== 'help' || !p.due || p.who.length !== 1 || !f?.why.includes('card')) return f;
  const title = errand(p, namesOf(p, h));
  if (keys(title).length < 2) return f;
  const own = weigh({ ...p, op: 'new', card: 0, title, stage: 'todo' }, h);
  return own?.due && !own.why.some((w) => w === 'unsure' || w === 'due') ? own : f;
}

function weigh(p: Proposal, h: Heard, alone = false): Found | null {
  const cited = [...new Set(p.clips)].sort((a, b) => a - b).map((i) => h.clips[i - 1]);
  if (cited.some((c) => !c)) return null;
  const clips = cited as Passage[];
  const words = clips.map((c) => c.text).join('\n');
  const first = Math.min(...p.clips);
  const last = Math.max(...p.clips);
  // the question that named the card usually stands just before the answer
  const around = [...h.clips.slice(Math.max(0, first - 3), first - 1), ...clips].map((c) => c.text).join('\n');
  const card = p.op === 'new' ? undefined : h.cards[p.card - 1];
  if (p.op !== 'new' && !card) return null;
  const why = new Set<MeetWhy>();
  const onBoard = (uid: string) => h.people.some((x) => x.uid === uid && x.member);

  const known = `${h.cards.map((c) => c.title).join('\n')}\n${h.people.map((x) => x.name).join('\n')}`;
  const made = invented(`${p.title} ${p.text}`, around, known);
  // a new card can do without the sentence, and then nobody has to look at a number that nobody said
  const bare = made.number && p.op === 'new' && !invented(p.title, around, known).number;
  if (made.number && !bare) why.add('number');
  if (made.word) why.add('unsure');

  const names = namesOf(p, h);
  // a sentence in the place of a title: work that was reported on before anybody made a card
  const title = card?.title ?? tidyTitle((p.title === p.text && errand(p, names)) || p.title, names);
  if (card) {
    // The cited words must name the card. An answer to a question may leave it out ("เสร็จแล้วค่ะ"): then the passages
    // just before it, and the assistant's own wording, have to agree on it.
    const near = overlap(card.title, words);
    const scope = near.named ? words : around;
    const mine = near.named ? near : overlap(card.title, around);
    if (!mine.named || (!near.named && !overlap(card.title, p.text).named)) why.add('card');
    const speaks = (c: PlanCard) => c.who.some((u) => clips.some((x) => x.uid === u));
    const told = overlap(card.title, p.text);
    const rivals = h.cards.filter((c) => {
      if (c.id === card.id) return false;
      const it = overlap(c.title, scope);
      if (!it.named || it.hit < mine.hit) return false;
      // a word dropped in passing: the line is about this card, and says nothing of the other one
      if (near.named && told.named && it.hit === mine.hit && !overlap(c.title, p.text).hit) return false;
      // both were named in full: the passage is about both
      if (mine.share >= 0.99 && !(it.hit > mine.hit && mine.found.every((k) => it.found.includes(k)))) return false;
      return !(speaks(card) && !speaks(c));
    });
    if (rivals.length) why.add('card');
  } else if (overlap(title, around).share < 0.5) why.add('unsure');

  const out: Found = {
    op: p.op,
    card: card?.id ?? 0,
    title: cut(title, 200),
    text: cut(bare ? title : p.text.replace(/^[-•*\s]+/, ''), MEET_TEXT_MAX),
    uid: clips.at(-1)!.uid,
    who: [],
    why: [],
    ids: [...new Set(clips.flatMap((c) => c.ids))],
    at: clips.at(-1)!.at,
  };

  // when
  const due = when(p, clips);
  if (due === 'unread') {
    out.said = p.due;
    if (p.op === 'new' || p.op === 'due' || DEADLINE.test(words)) why.add('due');
  } else if (due && p.op === 'progress' && due.by && card?.who.length && !card.who.includes(due.by.uid)) {
    // somebody else's day is about their own part, unless they name the work with it
    if (overlap(card.title, due.by.text).share >= 0.5 && !due.maybe && !due.rough) out.due = due.day;
  } else if (due && (p.op === 'new' || p.op === 'due' || p.op === 'assign' || !(due.maybe || due.rough))) {
    // a helper's or a reporter's "tomorrow" is about their part, not a new date for the card
    if (p.op === 'new' || p.op === 'due' || (!due.rough && (p.op === 'assign' || p.op === 'progress')))
      out.due = due.day;
    if ((due.rough || due.guess) && out.due) why.add('due');
    // the card has a date already, and nobody said that this one takes its place
    if (p.op !== 'due' && out.due && card?.due && card.due !== out.due && !DEADLINE.test(words)) why.add('due');
  }
  if (p.op === 'due') {
    if (!out.due && !why.has('due')) {
      if (p.due) out.said = p.due;
      why.add('due');
    }
    out.stage = undefined as never;
  }

  // who
  if (p.op === 'new' || p.op === 'help' || p.op === 'assign') {
    const self = !p.name || p.name === 'ตัวเอง';
    const people = p.who.map((i) => h.people[i - 1]).filter((x) => x !== undefined);
    if (!people.length) {
      if (self) why.add('nobody');
      else {
        // the assistant heard a name it could not place; one clear match among the people is good enough to propose
        const fit = h.people.filter((x) => same(p.name, x.name) === 2);
        if (fit.length === 1) people.push(fit[0]!);
        else out.call = p.name;
        why.add('who');
      }
    }
    for (const person of people) {
      const speaks = clips.filter((c) => c.uid === person.uid);
      if (speaks.length && speaks.some((c) => ANYONE.test(c.text)) && !speaks.some((c) => TAKEN.test(c.text))) {
        why.add('nobody');
        continue;
      }
      const other = clips.filter((c) => c.uid !== person.uid);
      const named = !self && called(p.name, words) ? same(p.name, person.name) : called(person.name, words) ? 1 : 0;
      const rival = !self && h.people.some((x) => x !== person && same(p.name, x.name) > named);
      if (rival || (!named && !speaks.length)) {
        why.add('who');
        if (!self) out.call = p.name;
      }
      // their own words, right after: a refusal undoes it, and a question needs an answer
      const after = h.clips.slice(first - 1, last + 3).filter((c) => c.uid === person.uid);
      if (
        after.some((c) => REFUSED.test(c.text)) &&
        !after.some((c) => /ไปให้ก็ได้|ทำให้ก็ได้|ได้(?:เลย|ครับ|ค่ะ)$/.test(c.text))
      )
        why.add('open');
      const asked = other.some((c) => called(person.name, c.text) || (!self && called(p.name, c.text)));
      const question = other.some((c) => ASKED.test(c.text));
      if (asked && question && !after.length) why.add('open');
      if (p.op === 'help' && !after.length) why.add('open');
      // "ปิ่นทำดีไซน์ให้มายด์" is work of its own, more than a hand with this card
      if (p.op === 'help' && !/ช่วย|ดูให้|ไปด้วย|\bhelp\b/i.test(words)) why.add('unsure');
      if (!person.member) why.add('member');
      out.who.push(person.uid);
    }
    if (out.who.length) out.uid = out.who[0]!;
  } else if (card) {
    const own = card.who.filter((u) => clips.some((c) => c.uid === u));
    if (own.length) out.uid = own.at(-1)!;
    else if (card.who.length === 1) out.uid = card.who[0]!;
  }

  // what
  const stage = p.stage && p.stage !== card?.stage ? p.stage : undefined;
  if (p.op === 'new') {
    if (p.stage === 'done') {
      out.stage = 'done';
      why.add('finished');
    } else out.stage = p.stage === 'doing' ? 'doing' : 'todo';
  } else if (p.op === 'done' && card) {
    if (card.stage === 'done') return null;
    out.stage = 'done';
    const by = clips.filter((c) => DONE.test(c.text) && !ASKED.test(c.text));
    if (!finished(around, card, h.cards)) why.add('unsure');
    // somebody else's word is not enough, unless it closes the card ("ผ่านเลย ปิดการ์ดได้เลย")
    if (
      !by.some(
        (c) =>
          onBoard(c.uid) && (!card.who.length || card.who.includes(c.uid) || /ปิดการ์ด|ปิดได้|ปิดงาน|ผ่านเลย/.test(c.text)),
      )
    )
      why.add('other');
  } else if (p.op === 'progress' && card) {
    if (card.stage === 'done') why.add('conflict');
    else if (stage === 'done') out.stage = 'review';
    else if (stage === 'review' && !REVIEW.test(words)) why.add('unsure');
    else if (stage) out.stage = stage;
    if (stage === 'review') out.stage = 'review';
    if (stage === 'backlog' && !PARKED.test(words)) why.add('unsure');
    // a card in review does not go back because somebody talked about it
    if (card.stage === 'review' && stage === 'doing' && !/ไม่ผ่าน|ตีกลับ|แก้|กลับมา/.test(words)) delete out.stage;
    if (stage === 'todo') delete out.stage;
    if (!MOVED.test(words)) why.add('unsure');
    // "ขึ้นโปรดักชันแล้ว" by its own person, or by anybody once it is in review, is more than progress: let somebody look
    const reviewed = card.stage === 'review';
    if (
      card.stage !== 'done' &&
      (reviewed || p.stage === '' || p.stage === 'review' || p.stage === 'done') &&
      clips.some((c) => (reviewed || card.who.includes(c.uid)) && LIVE.test(c.text) && finished(c.text, card, h.cards))
    ) {
      out.op = 'done';
      out.stage = 'done';
      why.add('unsure');
    }
  } else if (p.op === 'blocked' && card) {
    if (card.stage === 'done') why.add('conflict');
    if (NOT_STUCK.test(words)) why.add('unsure');
    else if (!STUCK.test(words)) {
      // slow, but nothing stops it: news about the card
      out.op = 'progress';
      if (!MOVED.test(words)) why.add('unsure');
    }
  } else if (p.op === 'assign' && card) {
    if (out.who.length && out.who.every((u) => card.who.includes(u))) {
      if (!out.due || out.due === card.due) return null;
      out.op = 'due';
      out.who = [];
    } else if (card.who.length) {
      if (!HANDED.test(words)) why.add('who');
      out.drop = card.who.length === 1 ? card.who : card.who.filter((u) => clips.some((c) => c.uid === u));
    }
  } else if (p.op === 'help' && card) {
    out.who = out.who.filter((u) => !card.who.includes(u));
    if (!out.who.length && !out.call) {
      out.op = 'progress';
      why.delete('open');
      why.delete('nobody');
    }
  } else if (p.op === 'reopen' && card) {
    if (card.stage !== 'done') out.op = 'progress';
    out.stage = 'doing';
    if (!STUCK.test(words) && !/กลับมา|อีก|ใหม่/.test(words)) why.add('unsure');
  } else if (p.op === 'cancel') why.add('cancel');
  // who may not write on the board cannot do it by talking either: one of its members has to say so too
  if (!clips.some((c) => onBoard(c.uid))) why.add('other');
  if (out.op === 'due' && card && out.due && out.due === card.due) return null;
  if (card && out.due === card.due) delete out.due;
  if (out.stage === undefined) delete out.stage;

  // The second look is careful to a fault: its "maybe" counts unless the words name the work (and the person) plainly.
  // Its "no" stays only when every rule here says yes, and then a person decides.
  if (p.verdict === 'no') {
    if (why.size) return null;
    why.add('unsure');
  } else if (p.verdict === 'maybe') {
    const plainly = overlap(title, words).share >= 0.5;
    const person = !out.who.length || out.who.every((u) => clips.some((c) => c.uid === u));
    if (!plainly || !person) why.add('unsure');
  }
  // Saying so is a yes to what the others said, or words that are enough without theirs (of which only questions count).
  // A question of a member, or a remark about something else, is neither.
  const outside = clips.findIndex((c) => !onBoard(c.uid));
  const yes = clips.some(
    (c, i) =>
      i > outside &&
      onBoard(c.uid) &&
      !ASKED.test(c.text) &&
      !REFUSED.test(c.text) &&
      (YES.test(c.text) || TAKEN.test(c.text)),
  );
  if (!alone && !why.size && outside >= 0 && !yes) {
    const said = h.clips.map((c) => (onBoard(c.uid) || ASKED.test(c.text) ? c : { ...c, text: '' }));
    const same = weigh(p, { ...h, clips: said }, true);
    if (!same || same.why.length) why.add('other');
  }
  out.why = [...why];
  return out;
}

const join = (a: string, b: string) => {
  if (!a || plain(b).includes(plain(a))) return b;
  if (!b || plain(a).includes(plain(b))) return a;
  return cut(`${a} · ${b}`, MEET_TEXT_MAX);
};
const both = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])];

/** A new card for work that already has one: say it on that card instead, or show both to a person. */
export function known(f: Found, cards: PlanCard[]): Found | null {
  if (f.op !== 'new') return f;
  let best: PlanCard | undefined;
  let score = 0;
  for (const c of cards) {
    const s = Math.max(alike(f.title, c.title), plain(f.title) === plain(c.title) ? 1 : 0);
    // one title inside the other ("ซื้อน้ำดื่ม" for "ซื้อน้ำดื่มสำหรับนักวิ่ง")
    const inside = keys(f.title).length >= 2 && keys(f.title).every((k) => keys(c.title).includes(k)) ? 0.8 : 0;
    const now = Math.max(s, inside);
    if (now > score) {
      score = now;
      best = c;
    }
  }
  if (!best || score < 0.62) return f;
  const it = best;
  const same = score >= 0.78;
  if (!same || (it.who.length && !f.who.some((u) => it.who.includes(u))) || it.stage === 'done')
    return { ...f, like: it.id, why: both(f.why, ['similar']) };
  const { like: _, ...rest } = f;
  const next: Found = { ...rest, op: 'assign', card: it.id, title: it.title };
  if (f.stage !== 'doing') delete next.stage;
  if (f.due && f.due === it.due) delete next.due;
  if (f.who.some((u) => it.who.includes(u))) {
    // their card already: at most a new date
    if (!next.due) return null;
    next.op = 'due';
    next.who = [];
  }
  return next;
}

/** Reasons about the person of a line. `due` is about its day, `finished` about its stage, the others about all of it. */
const PERSON: MeetWhy[] = ['nobody', 'who', 'member', 'open'];
const about = (f: Found, part: 'who' | 'due' | 'all') =>
  f.why.filter((w) => w !== 'finished' && part === (PERSON.includes(w) ? 'who' : w === 'due' ? 'due' : 'all'));
const firm = (f: Found) => !about(f, 'all').length;

/**
 * What a person has to look at when `from` adds to the card of `to`, which then has this day and these people. The day
 * and each person are as certain as the better of the lines that say them: a card that is certain takes nothing along
 * that nobody was sure of, or that was said by somebody who may not write on the board.
 */
function doubts(to: Found, from: Found, day: string | undefined, who: string[]): MeetWhy[] {
  const lines = [to, from];
  const out = new Set(about(to, 'all'));
  const add = (more: MeetWhy[]) => {
    for (const w of more) out.add(w);
  };
  // the same new card, and neither of the two is sure of it
  if (out.size && from.op === 'new') add(about(from, 'all'));
  if (from.why.includes('conflict')) add(['conflict']);
  const part = (kind: 'who' | 'due', said: Found[]) => {
    if (!said.some((x) => firm(x) && !about(x, kind).length))
      for (const x of said) add([...about(x, 'all'), ...about(x, kind)]);
  };
  if (day)
    part(
      'due',
      lines.filter((x) => x.due === day),
    );
  // no day at all: one that was said and could not be read still has to be put in
  else for (const x of lines) add(about(x, 'due'));
  for (const u of who)
    part(
      'who',
      lines.filter((x) => x.who.includes(u)),
    );
  if (!who.length) for (const x of lines) add(about(x, 'who'));
  return [...out];
}
/** Words nobody was sure of stay off a card that is certain. They are still among what was heard. */
const words = (to: Found, from: Found) => (firm(to) && !firm(from) ? to.text : join(to.text, from.text));

/** One more thing about a card, put together with what the plan already has. */
export function gather(list: Found[], f: Found): void {
  // about a new card of this plan: it only fills that card in
  if (f.card < 0) {
    const to = list[-f.card - 1];
    if (!to) return;
    const handed = f.op === 'assign' && f.who.length > 0;
    const who = handed ? f.who : f.op === 'help' ? both(to.who, f.who) : to.who;
    const due = f.due ?? to.due;
    const why = doubts(to, f, due, who);
    if (f.op === 'done') to.stage = 'done';
    else if (f.op === 'cancel') why.push('conflict');
    else if (who === to.who) to.text = words(to, f);
    if (handed) to.uid = f.uid;
    if (due) to.due = due;
    else if (f.said) to.said = f.said;
    Object.assign(to, {
      who,
      why: both(why, to.stage === 'done' ? ['finished'] : []),
      ids: both(to.ids, f.ids),
      at: f.at,
    });
    return;
  }
  const i = list.findIndex((x) =>
    f.op === 'new'
      ? x.op === 'new' &&
        (plain(x.title) === plain(f.title) || (x.who.some((u) => f.who.includes(u)) && alike(x.title, f.title) >= 0.72))
      : x.op === f.op &&
        x.card === f.card &&
        // a line that may be about another card stays apart from one that is certain
        x.why.includes('card') === f.why.includes('card') &&
        (f.op !== 'help' || x.who.join() === f.who.join()),
  );
  const twin = list[i];
  if (!twin) {
    list.push(f);
    return;
  }
  const later = f.at >= twin.at ? f : twin;
  const due = later.due ?? f.due ?? twin.due;
  const call = twin.call ?? f.call;
  const said = twin.said ?? f.said;
  const rest = {
    ids: both(twin.ids, f.ids),
    at: later.at,
    ...(due ? { due } : {}),
    ...(call ? { call } : {}),
    ...(said ? { said } : {}),
  };
  if (f.op !== 'new') {
    if (f.op === 'assign' && twin.who.join() !== f.who.join()) Object.assign(twin, { who: later.who, uid: later.uid });
    Object.assign(twin, { text: join(twin.text, f.text), why: both(twin.why, f.why), ...rest });
    if (later.stage) twin.stage = later.stage;
    return;
  }
  // Said twice, a card is as certain as the better of the two, which also names it.
  const [to, from] = !firm(twin) && firm(f) ? [f, twin] : [twin, f];
  const who = both(to.who, from.who);
  const kept = later === from && firm(to) && !firm(from) && from.stage !== 'done';
  const stage = (kept ? undefined : later.stage) ?? to.stage;
  list[i] = {
    ...to,
    text: words(to, from),
    who,
    uid: who[0] ?? to.uid,
    why: both(doubts(to, from, due, who), stage === 'done' ? ['finished'] : []),
    ...rest,
    ...(stage ? { stage } : {}),
  };
}

/** After everything was heard: what was said about one card must agree with itself. */
export function agree(list: Found[]): Found[] {
  const drop = new Set<Found>();
  for (const done of list.filter((x) => x.op === 'done')) {
    for (const x of list) {
      if (x.card !== done.card || x === done || (x.op !== 'progress' && x.op !== 'blocked')) continue;
      // said before it was finished: that is how it got there
      if (x.at < done.at || (x.op === 'progress' && x.stage !== 'review' && x.at === done.at && x.why.length))
        drop.add(x);
      else done.why = both(done.why, ['conflict']);
    }
  }
  return list
    .filter((x) => !drop.has(x))
    .map((x) => {
      // the date of a card that is moved in the same breath belongs to one line only
      if (x.op !== 'due' || !x.due) return x;
      return list.some((y) => y !== x && !drop.has(y) && y.card === x.card && y.due === x.due && y.op !== 'due')
        ? null
        : x;
    })
    .filter((x) => x !== null);
}
