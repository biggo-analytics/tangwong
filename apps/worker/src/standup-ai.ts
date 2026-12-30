import * as v from 'valibot';
import vocabulary from '../../../packages/meeting/vocabulary.json' with { type: 'json' };
import { doneReading, invented } from './meet-plan-words';

const kinds = ['work', 'done', 'pending', 'next', 'help', 'important'] as const;
type Kind = (typeof kinds)[number];
/** `asked`: what somebody else asked just before, when the point takes its subject from there. */
type Evidence = { clips: number[]; text: string; kind: Kind; asked?: number[] };
export type Selection = Map<string, Evidence[]>;
export interface Assistance {
  ai: 'ready' | 'empty' | 'unavailable';
  partial: boolean;
  points: Selection;
  coverage?: { total: number; eligible: number; processed: number };
  corrections?: Map<number, string[]>;
}

const answer = v.strictObject({
  partial: v.boolean(),
  skipped: v.optional(v.pipe(v.array(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(96))), v.maxLength(96))),
  edits: v.optional(
    v.pipe(
      v.array(
        v.strictObject({
          clip: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(96)),
          alias: v.string(),
          term: v.string(),
        }),
      ),
      v.maxLength(96),
    ),
  ),
  recap: v.pipe(
    v.array(
      v.strictObject({
        clips: v.pipe(
          v.array(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(96))),
          v.minLength(1),
          v.maxLength(6),
        ),
        kind: v.picklist(kinds),
        text: v.pipe(
          v.string(),
          v.regex(/^[^\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]+$/u),
          v.trim(),
          v.minLength(1),
          v.maxLength(180),
        ),
      }),
    ),
    v.maxLength(48),
  ),
});

// Check sensitive claims against individual source clauses, not the model's wording.
const subjects = {
  done: /เสร็จ|เรียบร้อย|สำเร็จ|แก้แล้ว|ส่งแล้ว|ผ่านแล้ว|ผ่านหมด|ปิดงาน|ปิดเรื่อง|\b(done|finished|fixed|completed|shipped)\b/i,
  pending:
    /ยังไม่|ยัง.{1,30}ไม่ได้|ไม่ผ่าน|ไม่สำเร็จ|ไม่เสร็จ|ไม่ได้|ไม่ทัน|ไม่ครบ|ไม่พอ|ไม่ไหว|ติด(?!ต่อ|ตั้ง|ตาม)|ปัญหา|เหลือ|รอ|ค้าง|ขาด|หมด(?!แล้ว)|เสีย(?!ง)|พัง|แตก|ระงับ|ตีกลับ|\b(blocked|waiting|pending|failed|incomplete|not)\b/i,
  next: /เดี๋ยว|จะ|แผน|ต่อไป|ถัดไป|พรุ่งนี้|ทำต่อ|\b(next|plan|tomorrow|will)\b/i,
  help: /ให้.{1,25}ให้หน่อย|รบกวน|ขอ(?:สิทธิ์?|ให้|คน)|ขอ.{0,30}ช่วย|ต้องการ.{0,15}ช่วย|ช่วย.{1,40}(ที(?![่ม])|หน่อย|ด้วย|ได้ไหม|ได้มั้ย)|.{2,}ให้หน่อย|ฝาก.{0,40}(?:หน่อย|ด้วย|นะ)|ใคร.{1,60}ให้ได้|ขอ.{1,60}(?:ได้ไหม|ได้มั้ย)|\b(need help|please help|help me)\b/i,
};
const uncertain =
  /[?？]|ไหม|หรือยัง|หรือเปล่า|หรือไม่|มั้ย|น่าจะ|อาจจะ|ถ้า|เสร็จยัง|เสร็จหรือ|เหรอ|ใช่หรือ|\b(if|maybe|possibly|could|would)\b/i;
const negative =
  /ไม่|มิได้|(?<!ไป|มา)ยัง|อย่า(?!ง)|ห้าม|ยกเลิก|เกือบ|บางส่วน|ครึ่ง|แค่|เพียง|เหลือ|ติดปัญหา|รอผล|รออยู่|ควร|คาด|ตั้งใจ|เดี๋ยว|\b(no|not|never|isn't|wasn't|haven't|hasn't|didn't|don't)\b/i;
/** "สั่งไปแล้ว", "ได้ช่างแล้ว": finished work told without the word for it. The work is named up to the "แล้ว". */
const didIt =
  /(?:แก้|ส่ง|จอง|ทำ|โอน|ซื้อ|จ่าย|เขียน|โทร|ติดต่อ|นัด|เปลี่ยน|ติด|ย้าย|สั่ง|ประกาศ|เก็บ|พิมพ์|ตรวจ|ทดสอบ|เทส|คุย|สรุป|จัด|ถ่าย|ออกแบบ|เช่า|จ้าง|ล้าง|ซ่อม|สมัคร|ยื่น|ลอง|ขอ|หา|มัดจำ|ตกลง|รับ|ได้).{0,40}?แล้ว(?!กัน|ก็|ค่อย|จะ)/;
/** "ช่วยดูให้หน่อยได้ไหม" asks for help. It is polite, not uncertain. */
const polite = /(?:ได้|ให้|หน่อย)(?:ไหม|มั้ย|บ้าง)|[?？]/g;
const offer = /ให้(?:ผม|ฉัน|หนู|เรา|พี่|น้อง)?ช่วย.{0,20}(?:ไหม|มั้ย)/;
const firm = (text: string) => text.replace(polite, '');
/** Finished only in a plan or a condition: "ต้องเสร็จก่อน", "ขอหลังเขียนเสร็จ". */
const owed = /ต้อง(?!การ)|(?:หลัง|พอ|เมื่อ|รอ|ขอ|อยาก|ให้).{0,30}(?:เสร็จ|เรียบร้อย|สำเร็จ)(?!.{0,6}แล้ว)/;
function classify(kind: Kind, text: string): Kind {
  if (kind === 'work' || kind === 'important' || !subjects[kind].test(text)) return 'work';
  if (uncertain.test(kind === 'help' && !offer.test(text) ? firm(text) : text)) return 'work';
  if (
    kind === 'done' &&
    (negative.test(text) ||
      owed.test(text) ||
      subjects.next.test(text) ||
      /\b(almost|partially|partly|failed|pending|blocked)\b/i.test(text))
  )
    return 'work';
  if (
    kind === 'help' &&
    /ไม่\s*(?:ต้อง|ขอ|อยาก|จำเป็น|ได้ต้องการ)|ไม่ติด|ไม่มีอะไรให้ช่วย|ใครต้องการ|\b(no|don't|not)\b/i.test(text)
  )
    return 'work';
  if (kind === 'pending' && /ไม่ติด|ไม่มีปัญหา|ไม่ต้องรอ|ไม่ต้องการ(?:คน|ให้)?ช่วย|\bnot (blocked|waiting)\b/i.test(text))
    return 'work';
  if (kind === 'next' && /ไม่(?:ต้อง|ทำ|ได้|มีแผน)|ยกเลิก|\bnot\b/i.test(text)) return 'work';
  return kind;
}

// Preserve negations even in unpunctuated speech containing several different tasks.
const boundary =
  /[\n\r;。]+|(?<=[.!?]|ครับ|ค่ะ|คะ|ไหม|มั้ย|เหรอ)\s+|(?=เดี๋ยว|งั้น|อีกเรื่อง|อีกอย่าง)|(?<=แล้ว)(?=พรุ่งนี้|วันนี้|ต่อไป|ตอนนี้|แต่|จากนั้น|จะ|ยัง)|(?=พรุ่งนี้|สัปดาห์หน้า|ขั้นตอนต่อไป|ขั้นถัดไป|งานถัดไป|หลังจากนี้|ต่อจากนี้|แต่ตอนนี้|แต่ยัง|รบกวนช่วย|ขอให้ช่วย|ขอความช่วยเหลือ|อยากให้ช่วย|ต้องการ(?:คน|ให้|ความ)ช่วย)/gu;
function clauses(source: string) {
  const result: string[] = [];
  let start = 0;
  for (const match of source.matchAll(boundary)) {
    const prefix = source.slice(start, match.index).trim();
    if (
      /(?:ไม่|ไม่ต้อง|ไม่ได้|ไม่อยาก|ไม่จำเป็น|ไม่จำเป็นต้อง|อย่า|ห้าม)$/.test(prefix) ||
      /^(?:แต่|แต่ยัง|แล้ว|และ|ยัง|ก็|หรือ|ไม่ต้องการ)$/.test(prefix)
    )
      continue;
    if (prefix) result.push(prefix);
    start = match.index + match[0].length;
  }
  const tail = source.slice(start).trim();
  if (tail) result.push(tail);
  return result;
}

type Candidate = { uid: string; at: number; lastAt?: number; text: string; ids: number[] };
const turnGap = 15_000;

// Only pack when needed. Short ASR windows often cut a sentence in half. Preserve
// microphone boundaries and gaps between turns, including in the reference count.
function passages(candidates: Candidate[]) {
  if (candidates.length <= 96) return candidates;
  const rows: Candidate[] = [];
  for (const clip of candidates) {
    const last = rows.at(-1);
    // Prefer short windows so a few dense turns cannot consume the entire text budget.
    if (
      last?.uid === clip.uid &&
      clip.at - (last.lastAt ?? last.at) <= turnGap &&
      last.text.length + clip.text.length < 260
    ) {
      last.text += ` ${clip.text}`;
      last.lastAt = clip.at;
      last.ids.push(...clip.ids);
    } else rows.push({ ...clip, ids: [...clip.ids] });
  }
  return rows;
}

// A late "finished" on the same microphone cannot complete a sentence from an earlier turn.
function citedText(entries: Candidate[]) {
  return entries
    .map((entry, i) => {
      const previous = entries[i - 1];
      const gap = previous && entry.at - (previous.lastAt ?? previous.at) > turnGap;
      return (gap ? '\n' : i ? ' ' : '') + entry.text;
    })
    .join('');
}

const words = new Intl.Segmenter('th', { granularity: 'word' });
const generic =
  /^(หน่อย|ครั้ง|เพื่อ|ต่อไป|ต้องการ|อย่าง|เวลา|เมื่อ|ตัว|งาน|แล้ว|ทำ|ตรวจ|การ|แก้|ปรับ|อยู่|ต้อง|ช่วย|วันนี้|พรุ่งนี้|กำลัง|เสร็จ|สำเร็จ|เรียบร้อย|ยัง|ไม่|และ|เรื่อง|ด้วย|ครับ|ค่ะ|ของ|จาก|ปัญหา|ขอ|ต่อ|รอ|แต่|ให้|ได้|ข้อมูล|อีก|ก่อน|ใหม่|ร่วม|ขั้นตอน|สำหรับ|ระบบ|หน้า|อันนี้|อันนั้น)$/u;
function anchors(text: string) {
  return Array.from(words.segment(text.toLowerCase()))
    .filter(({ segment, isWordLike }) => isWordLike && segment.length >= 3 && !generic.test(segment))
    .map(({ segment }) => segment);
}

/** Words that fit any work: another person using them too says nothing about whose work it is. */
const common =
  /^(?:ทดสอบ|ตรวจสอบ|เพิ่ม|เลื่อน|เหลือ|ยืนยัน|ไม่มี|ไม่ใช่|เครื่อง|เปลี่ยน|เตรียม|เริ่ม|ทั้งหมด|ประมาณ|ติดต่อ|จัดการ|สอบถาม|กำหนด|ตัดสินใจ|เกี่ยวกับ|เนื่องจาก|เพราะ|ภายใน|หลังจาก|หนึ่ง|สี่สิบ|ห้าสิบ|หกสิบ|เจ็ดสิบ|แปดสิบ|เก้าสิบ|ยี่สิบ|สามสิบ|วันจันทร์|วันอังคาร|วันพุธ|วันพฤหัส|วันศุกร์|วันเสาร์|วันอาทิตย์|จันทร์|อังคาร|พฤหัส|พฤหัสบดี|ศุกร์|เสาร์|อาทิตย์)$/u;

// People answer in half sentences: "ช่างนัดวันศุกร์บ่ายครับ" says what for only with the question before it.
const question =
  /[?？]|ไหม|มั้ย|หรือยัง|หรือเปล่า|ล่ะ|ละ(?:คะ|ครับ|จ๊ะ|จ้ะ)?\s*$|เหรอ|วันไหน|ใคร|เมื่อไ|เท่าไ|ยังไง|อย่างไร|ถึงไหน|กี่|อะไร|ทำไม|บ้าง|หน่อย|ฝาก|ช่วย|\b(who|when|what|how|status)\b/i;
const answering =
  /^(?:ได้|ครับ|ค่ะ|คะ|โห|เออ|โอเค|ตกลง|อ๋อ|อ้าว|จริง|งั้น|จ้ะ|จ้า|ใช่|รับทราบ)|เดี๋ยว.*ให้|ให้(?:ครับ|ค่ะ|คะ|นะ|เอง|เลย|พี่|$)/;
const lookBack = 30_000;
/** What somebody else asked in the few passages before this one, when it is their answer. */
function askedBefore(source: Candidate[], entry: Candidate) {
  const at = source.indexOf(entry);
  const asked: Candidate[] = [];
  for (let i = at - 1; i >= 0 && i >= at - 4 && asked.length < 2; i--) {
    const row = source[i]!;
    if (entry.at - (row.lastAt ?? row.at) > lookBack) break;
    if (row.uid === entry.uid) continue;
    if (question.test(row.text) || (i === at - 1 && answering.test(entry.text))) asked.unshift(row);
    // the talk before a question is about something else
    if (question.test(row.text)) break;
  }
  return asked;
}

// Keep the explanatory sentence if a generated heading invents a subject.
// A repeated title can use an earlier passage cited by the same microphone,
// or the question it answers.
function contextualPoint(kind: Kind, text: string, source: string, asked = '') {
  const cut = text.indexOf(' — ');
  if (cut > 0) {
    const title = text.slice(0, cut);
    const known = `${source}\n${asked}`.toLowerCase();
    if (!anchors(title).some((word) => known.includes(word))) text = text.slice(cut + 3);
  }
  text = text.replace(/(?:นะครับ|ครับ|ค่ะ|นะคะ|คะ)$/u, '').trim();
  if (kind === 'next' && /ขอให้|ขอคน|รบกวน/.test(text) && classify('help', source) === 'help') kind = 'help';
  if (kind === 'work' && /ยังไม่ได้|ยังไม่เสร็จ|ยังติด|ยังรอ|ยังเหลือ/.test(text) && subjects.pending.test(source))
    kind = 'pending';
  return { kind, text };
}

const denied = /(?<!หรือ)ไม่(?!ต้องห่วง|เป็นไร|กี่|เกิน|รีบ)|(?<!ไป|มา)ยัง(?!ไง)|อย่า(?!ง)|ห้าม|เลิก|\b(no|not|never)\b|n't\b/i;
const reported = /ถาม|สงสัย|หารือ|ข้อสรุป|พิจารณา/;
const requested = /ขอ(?!ง|บ)|ฝาก|รบกวน|ช่วย|อยาก|ต้องการ|ให้หน่อย|ให้ได้บ้าง/;
/** The same yes or no, and no more certain than it was said. */
function sameSense(text: string, part: string, source = part) {
  const asks = requested.test(text) && requested.test(part) && !uncertain.test(firm(part));
  if (uncertain.test(part) && !uncertain.test(text) && !reported.test(text) && !asks) return false;
  return denied.test(text) === denied.test(part) || (asks && denied.test(text) && denied.test(source));
}
/** Words that say nothing by themselves about what is done or not done. */
const helper =
  /^(?:ได้|ให้|ไม่|ยัง|แล้ว|ต้อง|เป็น|ว่า|ที่|และ|หรือ|กับ|ของ|ไว้|อยู่|เลย|ด้วย|กัน|ก่อน|หลัง|อีก|นะ|ครับ|ค่ะ|คะ|แต่|เพราะ|จาก|โดย|เพื่อ|เมื่อ|ถ้า|น่า|เคย|ควร|อยาก|ผม|ฉัน|เขา|เรา|พี่|น้อง|คุณ|วันนี้|พรุ่งนี้|ตอนนี้|เรื่อง|งาน|เสร็จ|เรียบร้อย|สำเร็จ|ปัญหา)$/u;
const deniedBefore = /(?:(?<!หรือ)ไม่|มิได้|อย่า(?!ง)|ห้าม|งด|เลิก)(?:ได้|เคย|ค่อย|ต้อง|อยาก|ควร|สามารถ|จำเป็น|น่า|จะ|มี|ช่วย|\s)*$/;
const planBefore = /(?:เดี๋ยว|จะ|ช่วย|ฝาก|รบกวน|พรุ่งนี้|งั้น|(?<!ไม่)ต้อง|ขอ(?!ง|บ))\S{0,24}$/;
/** Not done yet: the same thing as still to do. */
const yetBefore = /ยังไม่(?:ได้)?\s*$/;
const openBefore = /(?:เดี๋ยว|จะ|ช่วย|ฝาก|รบกวน|พรุ่งนี้|งั้น|(?<!ไม่)ต้อง|ขอ(?!ง|บ)|รอ|เหลือ|ค้าง)\S{0,24}$/;
const doneAfter = /^(?:(?!จะ|เดี๋ยว|ยัง|เหลือ|แต่|[\n]).){0,60}?(?:แล้ว(?!ก็|กัน|ค่อย|จะ)|เสร็จ|เรียบร้อย|สำเร็จ)/;
/** Where `word` stands in `text`. */
function* places(text: string, word: string) {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) yield at;
}
/** "เด้ง" where only "ไม่เด้ง" was said, or "คอนเฟิร์มแล้ว" where only "เดี๋ยวคอนเฟิร์ม" was. */
function contradicts(text: string, source: string) {
  const own = text.toLowerCase();
  const said = source.toLowerCase();
  const before = (rule: RegExp, all: string, at: number) => rule.test(all.slice(Math.max(0, at - 30), at));
  const is = (all: string, at: number) => before(deniedBefore, all, at);
  // "ยังไม่ได้ส่ง" and "จะส่ง" say the same
  const same = (a: string, i: number, b: string, j: number) =>
    is(a, i) === is(b, j) ||
    (before(yetBefore, a, i) && before(openBefore, b, j)) ||
    (before(yetBefore, b, j) && before(openBefore, a, i));
  let left = 3;
  for (const { segment: word, isWordLike } of words.segment(own)) {
    if (!isWordLike || word.length < 3 || helper.test(word) || /^\d/.test(word)) continue;
    const heard = [...places(said, word)];
    if (!heard.length) continue;
    const here = [...places(own, word)];
    if (!here.some((at) => heard.some((then) => same(own, at, said, then)))) return true;
    // the first words that were said at all carry the claim: "จองช่างติดป้ายแล้ว" is about the booking
    if (left-- <= 0) continue;
    const done = (all: string, at: number) => doneAfter.test(all.slice(at + word.length));
    const plan = (all: string, at: number) => before(planBefore, all, at);
    if (here.every((at) => done(own, at) && !plan(own, at)) && heard.every((at) => plan(said, at) && !done(said, at)))
      return true;
  }
  return false;
}
const finishing = /เสร็จ|เรียบร้อย|สำเร็จ|ทัน/;
/** Claims that are not in the words: finished work, a deadline for it, or somebody else having said it. */
function overstated(text: string, source: string) {
  if (/ต้อง.{0,60}(?:เสร็จ|เรียบร้อย|สำเร็จ)/.test(text) && !finishing.test(source)) return true;
  // "สั่งลูกโป่งให้ค่ะ" is a promise; "สั่งลูกโป่งให้แล้ว" is not what was said
  if (
    didIt.test(text) &&
    !/ตัดสินใจ|ครึ่ง|บางส่วน|%/.test(text) &&
    !/แล้ว|เสร็จ|เรียบร้อย|เมื่อวาน|เมื่อเช้า|เพิ่ง|มาจาก|หมด/.test(source)
  )
    return true;
  return /[^\s—]{2,}(?:ระบุ|แจ้ง|บอก)ว่า/.test(text) && !/ระบุ|แจ้ง|บอก|ว่า/.test(source);
}

/** The label that the cited words support for this text, or none when they do not support the text. */
function supported(kind: Kind, text: string, source: string, asked = ''): Kind | undefined {
  if (/อันนั้น|อันนี้|เรื่องนั้น|หน้านี้|[<>@]|https?:|^[-•]|^(?:เอ่อ|อ่า|โอเค)|(?:ครับ|ค่ะ|คะ|นะครับ|อะไรอย่างนี้)$|ปิดงานแล้ว/u.test(text))
    return;
  const original = source.toLowerCase();
  // Do not turn a planned contact into an outstanding reply, or a question
  // about how to combine fields into an implemented change.
  if (/ยังไม่ได้(?:ไป)?(?:ถาม|คุย|ติดต่อ)/.test(source) && /รอ(?:การ)?(?:ตอบ|ติดต่อ)|ยังไม่ได้รับคำตอบ/.test(text)) return;
  if (/ดีไหม|ดีมั้ย|อะไรดี|ไรดี/.test(source) && !/ถาม|หารือ|พิจารณา|ยังไม่ได้ข้อสรุป/.test(text)) {
    const discussion = source.split(/ดีไหม|ดีมั้ย|อะไรดี|ไรดี/)[0]!;
    if (anchors(text).some((key) => key.length >= 5 && discussion.toLowerCase().includes(key))) return;
  }
  for (const term of ['ภายนอก', 'เครื่องมือหลัก', 'ระบบหลัก', 'ปิดงานแล้ว']) {
    if (text.includes(term) && !source.includes(term)) return;
  }
  // Don't invent ticket IDs, English technical names, dates or counts. Speech has them in Thai words: "สิบสอง", "เอพีไอ".
  const made = invented(text, source, asked);
  if (made.number || made.word) return;
  const names = text.toLowerCase().match(/[a-z]+(?: +[a-z]+)+/g);
  if (names?.some((term) => term.split(/ +/).every((word) => original.includes(word)) && !original.includes(term)))
    return;
  if (overstated(text, source) || (!reported.test(text) && contradicts(text, source))) return;
  const keys = anchors(text);
  const matches = (part: string) => keys.some((key) => part.toLowerCase().includes(key));
  const parts = clauses(source);
  // "ใบปลิวเสร็จหรือยัง" — "เสร็จแล้วค่ะ"
  const reply = parts[0] !== undefined && classify('done', parts[0]) === 'done' && parts[0].search(subjects.done) <= 12;
  if (!matches(source)) return kind === 'done' && reply && matches(asked) && !negative.test(text) ? 'done' : undefined;
  const known = `${source}\n${asked}`.toLowerCase();
  if (keys.filter((key) => known.includes(key)).length * 3 < keys.length) return;
  const finished = subjects.done.test(text) && classify('done', text) === 'done';
  // "จองช่างแล้ว จะมาติดวันพุธ" is finished work and what follows from it. Only the first half has to be finished.
  const follows = kind === 'done' && !owed.test(text) ? text.search(subjects.next) : -1;
  if (kind === 'done' && owed.test(text)) kind = 'important';
  if (kind === 'done' || finished) {
    const claimed = follows > 0 ? text.slice(0, follows) : text;
    if (negative.test(claimed) || uncertain.test(text) || follows === 0) return;
    if (follows > 0 && !subjects.next.test(source)) return;
    const own = anchors(claimed);
    // A fragment like "finished, then started the report" says nothing about
    // finishing the report. Require the subject before the completion cue.
    const cue = (whole: string) => {
      const next = whole.search(subjects.next);
      let part = next < 0 ? whole : whole.slice(0, next);
      // "ทำแบบแรกเสร็จแล้ว พี่ดูหรือยัง" asks about the looking, not about the work
      const end = part.search(/แล้ว(?=\s+(?!ใช่|หรือ|ไหม|มั้ย|เหรอ))/);
      if (end >= 0) part = part.slice(0, end + 4);
      if (classify('done', part) === 'done') return part.slice(0, part.search(subjects.done));
      if (uncertain.test(part) || negative.test(part) || !didIt.test(part)) return '';
      return part.slice(0, part.lastIndexOf('แล้ว'));
    };
    if (parts.some((part) => own.some((key) => cue(part).toLowerCase().includes(key))))
      return follows > 0 ? 'work' : 'done';
    if (finished || follows > 0 || parts.some((part) => subjects.done.test(part) || subjects.next.test(part))) return;
    kind = 'work';
  } else if (kind !== 'work' && kind !== 'important') {
    const claim = kind;
    if (parts.some((part) => classify(claim, part) === claim && matches(part))) return claim;
    // what was said is right, only its label is not: "ฟ้าจองให้ค่ะ" is a promise without the word "จะ"
    if (claim === 'pending' && /ติดปัญหา|ติดขัด|มีปัญหา/.test(text) && !subjects.pending.test(source)) return;
    kind = claim === 'next' && answering.test(source) ? 'next' : 'important';
  }
  if (subjects.help.test(text) && !/เสนอ.{0,8}ช่วย/.test(text) && classify('help', source) !== 'help') return;
  if (kind === 'work' || kind === 'important') {
    if (parts.some((part) => !uncertain.test(part) && matches(part) && denied.test(text) === denied.test(part)))
      return kind;
  }
  return parts.some((part) => matches(part) && sameSense(text, part, source)) || sameSense(text, source)
    ? kind
    : undefined;
}

// Keep each request comfortably below the model's input and output limits.
// Continue a split turn with one passage of context, never another microphone.
function* batches(rows: Candidate[]) {
  let batch: Candidate[] = [];
  let length = 0;
  for (const row of rows) {
    if (batch.length >= 48 || length + row.text.length > 8000) {
      yield batch;
      const last = batch.at(-1)!;
      batch = last.uid === row.uid && row.at - (last.lastAt ?? last.at) <= turnGap ? [last] : [];
      length = batch[0]?.text.length ?? 0;
    }
    batch.push(row);
    length += row.text.length;
  }
  if (batch.length) yield batch;
}

async function summarize(service: Pick<Fetcher, 'fetch'>, source: Candidate[], timeout: number) {
  const speakers = new Map<string, number>();
  const clips = source.map(({ uid, text }, i) => {
    if (!speakers.has(uid)) speakers.set(uid, speakers.size + 1);
    return { id: i + 1, speaker: speakers.get(uid)!, text };
  });
  const response = await service.fetch('https://speech.internal/summarize', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ format: 'recap', clips }),
    signal: AbortSignal.timeout(timeout),
    redirect: 'manual',
  });
  if (!response.ok || Number(response.headers.get('content-length')) > 65536) {
    await response.body?.cancel();
    return response.status === 429 ? 'busy' : undefined;
  }
  const parsed = v.safeParse(answer, await response.json());
  return parsed.success ? parsed.output : undefined;
}

// An earlier subject may clarify "but still waiting for..." but must not
// qualify an independent task simply because it came from the same person.
function separateTopic(point: Evidence, entries: Candidate[], asked: string) {
  const split = point.text.indexOf(' — ');
  if (split <= 0) return point.text;
  const title = point.text.slice(0, split);
  const detail = point.text.slice(split + 3);
  const last = entries.at(-1)!.text;
  const matches = (part: string, words: string) => anchors(part).some((word) => words.toLowerCase().includes(word));
  if (entries.length < 2 || matches(title, last) || matches(title, asked)) return point.text;
  if (!matches(detail, last) || /^(?:แต่|ซึ่ง|ส่วนนี้|เรื่องนี้|หลังจากนั้น|ยัง|แล้วก็)/.test(last)) return point.text;
  return detail;
}

/** Whether the last passage alone says all of it. */
function saysAll(text: string, last: string, all: string) {
  const made = invented(text, last, '');
  const known = all.toLowerCase();
  return (
    !made.number &&
    !made.word &&
    anchors(text).every((word) => !known.includes(word) || last.toLowerCase().includes(word))
  );
}

/** "ใบปลิวล่ะ" is no news. The answer to it stands under the name of whoever gave it. */
const roundCall =
  /^(?:.{1,45} — )?(?:สอบ|มีคำ)?ถาม(?:ถึง|เรื่อง|ว่า)?.{0,40}(?:คืบหน้า|สถานะ|ถึงไหน|หรือยัง|กำหนดการ|เป็นอย่างไร|เป็นยังไง)/;
/** "วันนี้จะเริ่มตั้งค่าเซิร์ฟเวอร์": the whole point is a plan, also when the model calls it progress. */
const planned = /^(?:[^—]{1,45} — )?(?:(?:วันนี้|พรุ่งนี้|เช้านี้|บ่ายนี้|เย็นนี้|คืนนี้|สัปดาห์หน้า|เดี๋ยว)\s*)*จะ/;
/** "ถามวันติดตั้งเครื่องคิดเงิน" is no progress either. */
const asking = /^(?:.{1,45} — )?(?:สอบ|มีคำ)?ถาม/;
/** "เดี๋ยวโทรถามวัดให้" tells of a question somewhere else, and that is news. */
const asksElsewhere = /ถาม|โทร|ติดต่อ|คุยกับ|เช็[กค]/;

export async function assist(
  service: Pick<Fetcher, 'fetch'> | undefined,
  candidates: Candidate[],
  total = candidates.length,
): Promise<Assistance> {
  const points: Selection = new Map();
  const coverage = { total, eligible: candidates.length, processed: 0 };
  const corrections = new Map<number, string[]>();
  if (!candidates.length) return { ai: 'empty', partial: false, points, coverage };
  if (!service) return { ai: 'unavailable', partial: true, points, coverage };
  const deadline = Date.now() + 105_000;
  const originals = new Map(candidates.map((row) => [row.ids[0]!, row.text]));
  const processed = new Set<number>();
  let partial = false;
  let received = false;
  // Group before packing so interleaved acknowledgements do not split a sentence.
  const packed = passages(candidates).sort((a, b) => a.at - b.at || a.ids[0]! - b.ids[0]!);
  const answers: { batch: Candidate[]; result: v.InferOutput<typeof answer> }[] = [];
  for (const batch of batches(packed)) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const result = await summarize(service, batch, Math.min(40_000, remaining)).catch(() => undefined);
    if (result === 'busy') break;
    if (!result) {
      partial = true;
      continue;
    }
    received = true;
    answers.push({ batch, result });
  }
  // The same meeting gives thirty points one time and five the next. Once all of it has been read,
  // ask again where the answer is far too short, and keep the fuller one.
  const thin = answers.filter(({ batch, result }) => batch.length >= 12 && result.recap.length * 3 < batch.length);
  for (const row of thin.slice(0, 2)) {
    if (deadline - Date.now() < 45_000) break;
    const again = await summarize(service, row.batch, 40_000).catch(() => undefined);
    if (again === 'busy') break;
    if (again && again.recap.length > row.result.recap.length) row.result = again;
  }
  for (const { batch, result } of answers) {
    const skipped = new Set(result.skipped);
    partial ||= result.partial || skipped.size > 0;
    const source = batch.map((row) => ({ ...row }));
    // Apply only dictionary entries selected by the VM and independently
    // supported here. A stale dictionary cannot authorize arbitrary rewrites.
    for (const { clip, alias, term } of result.edits ?? []) {
      const row = source[clip - 1];
      const id = row?.ids.find((id) => originals.get(id)?.includes(alias));
      if (
        !row ||
        id === undefined ||
        row.text.split(alias).length !== 2 ||
        !vocabulary.some(
          (rule) =>
            rule.term === term && rule.aliases.includes(alias) && rule.context.some((word) => row.text.includes(word)),
        )
      ) {
        partial = true;
        continue;
      }
      row.text = row.text.replace(alias, term);
      const edits = corrections.get(id) ?? [];
      const note = `${alias} → ${term}`;
      if (!edits.includes(note)) edits.push(note);
      corrections.set(id, edits);
    }
    const bySpeaker = new Map<string, string>();
    for (const [i, { uid, text, ids }] of source.entries()) {
      if (skipped.has(i + 1)) continue;
      for (const id of ids) processed.add(id);
      bySpeaker.set(uid, `${bySpeaker.get(uid) ?? ''} ${text.toLowerCase()}`);
    }
    for (const point of result.recap) {
      const refs = point.clips;
      const entries = [...refs].sort((a, b) => a - b).map((ref) => source[ref - 1]!);
      const uid = entries[0]?.uid;
      if (
        !uid ||
        refs.some((id) => skipped.has(id)) ||
        new Set(refs).size !== refs.length ||
        entries.some((e) => e?.uid !== uid)
      ) {
        partial = true;
        continue;
      }
      // Some drafts repeat the next step in the completion bullet. Split
      // only a future clause also reported separately on the same clip.
      let wording = point.text;
      if (
        point.kind === 'done' &&
        subjects.next.test(wording) &&
        result.recap.some((other) => other.kind === 'next' && other.clips.some((id) => refs.includes(id)))
      ) {
        const [first, second] = clauses(wording);
        if (first && second && subjects.done.test(first) && subjects.next.test(second)) wording = first;
      }
      const progress = point.kind === 'work' || point.kind === 'done';
      if (
        ((point.kind !== 'help' && roundCall.test(wording)) || (progress && asking.test(wording))) &&
        entries.every((e) => question.test(e.text) || !asksElsewhere.test(e.text))
      )
        continue;
      const questions = [...new Set(entries.flatMap((entry) => askedBefore(source, entry)))];
      const asked = questions.map((row) => row.text).join('\n');
      const original = separateTopic({ ...point, text: wording }, entries, asked);
      if (original !== wording && saysAll(original, entries.at(-1)!.text, citedText(entries)))
        entries.splice(0, entries.length - 1);
      const cited = citedText(entries);
      const context = contextualPoint(point.kind, original, cited, asked);
      const claim = context.kind;
      let text = context.text;
      // somebody else's subject, and not what this person was asked about
      const borrowed = (words: string) =>
        anchors(words).some(
          (word) =>
            word.length >= 5 &&
            !common.test(word) &&
            !bySpeaker.get(uid)!.includes(word) &&
            !asked.toLowerCase().includes(word) &&
            Array.from(bySpeaker.values()).some((other) => other.includes(word)),
        );
      const check = (words: string) => (borrowed(words) ? undefined : supported(claim, words, cited, asked));
      let kind = check(text);
      // the heading may be the model's own, while the sentence under it was said
      const heading = text.indexOf(' — ');
      if (!kind && heading > 0) {
        text = text.slice(heading + 3);
        kind = check(text);
      }
      if (!kind) {
        partial = true;
        continue;
      }
      if (kind === 'work' && planned.test(text) && supported('next', text, cited, asked) === 'next') kind = 'next';
      if (original !== wording || (original.includes(' — ') && !text.includes(' — '))) partial = true;
      const said = cited.toLowerCase();
      const from = questions.filter((row) =>
        anchors(text).some((word) => !said.includes(word) && row.text.toLowerCase().includes(word)),
      );
      const rows = points.get(uid) ?? [];
      if (rows.some((p) => p.text === text)) continue;
      rows.push({
        kind,
        text,
        clips: entries.flatMap((e) => e.ids),
        ...(from.length && { asked: from.flatMap((e) => e.ids) }),
      });
      points.set(uid, rows);
    }
  }
  // nothing of what was said stays behind in memory
  doneReading();
  coverage.processed = processed.size;
  return {
    ai: points.size ? 'ready' : received ? 'empty' : 'unavailable',
    points,
    coverage,
    corrections,
    partial: partial || coverage.processed < coverage.eligible,
  };
}
