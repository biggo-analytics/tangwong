/*
 * Comparing words a speech recogniser wrote with words people typed (ADR 0051): names of people, titles of cards and
 * numbers. Speech has no spaces, gets tone marks wrong, and writes foreign words the way they sound ("เอพีไอ" for
 * "API", "บอส" for "Boss"). Everything here is a plain comparison, never a guess of what was meant.
 */

const segments = new Intl.Segmenter('th', { granularity: 'word' });

/*
 * One stretch of a meeting is compared with every card and every name, and each card with every stretch. What depends on
 * one text alone is worked out once: without this, a board of 600 cards kept the house busy for half a second at a time.
 */
const remembered: Map<string, unknown>[] = [];
function once<T>(max: number, work: (s: string) => T, chars = Number.POSITIVE_INFINITY): (s: string) => T {
  const had = new Map<string, T>();
  let held = 0;
  remembered.push(had);
  return (s) => {
    if (had.has(s)) return had.get(s)!;
    if (!had.size) held = 0;
    if (had.size >= max || held + s.length > chars) {
      had.clear();
      held = 0;
    }
    const made = work(s);
    had.set(s, made);
    held += s.length;
    return made;
  };
}
/** The meeting was read: nothing of what was said stays behind here. */
export const doneReading = () => {
  for (const had of remembered) had.clear();
};
const FEW = 32;
const MANY = 2000;
/** A longer word than this many consonants is only found as it is, never by one wrong letter. */
const SOUND_MAX = 16;
/** The index below takes some hundred bytes for each character, so it is kept for this much text at a time. */
const INDEX_CHARS = 16_000;

/** Without tone marks, silent letters, spaces and signs, in lower case. */
export const plain = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[ก-ฮ][ิุ]?์/gu, '')
    .replace(/[็-๎]/gu, '')
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/** Edits between two short words, given up above `max`. */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next.push(Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]!;
}
const near = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && distance(a, b, 1) <= 1);

/** Consonants by how they sound, so that a Latin name can be compared with the Thai that was heard. */
const THAI: Record<string, string> = {
  ...Object.fromEntries([...'กขคฆ'].map((c) => [c, 'K'])),
  ...Object.fromEntries([...'จฉชฌ'].map((c) => [c, 'J'])),
  ...Object.fromEntries([...'ซสศษ'].map((c) => [c, 'S'])),
  ...Object.fromEntries([...'ดตฎฏทธถฐฑฒ'].map((c) => [c, 'T'])),
  ...Object.fromEntries([...'นณ'].map((c) => [c, 'N'])),
  ...Object.fromEntries([...'บปผพภฝฟ'].map((c) => [c, 'P'])),
  ...Object.fromEntries([...'รลฬ'].map((c) => [c, 'L'])),
  ...Object.fromEntries([...'ยญ'].map((c) => [c, 'Y'])),
  ง: 'G',
  ม: 'M',
  ว: 'W',
};
const LATIN: [RegExp, string][] = [
  // "worker", "dark": Thai writes this r with a silent mark, so it was dropped on the other side too
  [/(?<=[aeiou])r(?![aeiouy])/g, ''],
  [/ph|f/g, 'P'],
  [/th/g, 'T'],
  [/kh|ck|q/g, 'K'],
  [/ch|sh|j/g, 'J'],
  [/ng/g, 'G'],
  [/x/g, 'KS'],
  [/c(?=[eiy])/g, 'S'],
  [/[sz]/g, 'S'],
  [/[kcg]/g, 'K'],
  [/[dt]/g, 'T'],
  [/[bp]/g, 'P'],
  [/[rl]/g, 'L'],
  [/[wv]/g, 'W'],
  [/n/g, 'N'],
  [/m/g, 'M'],
  [/(?<=[aeou])y/g, 'Y'],
];
const squeeze = (s: string) => s.replace(/(.)\1+/g, '$1');
function sound(word: string): string {
  const w = plain(word);
  if (!/[a-z]/.test(w)) return squeeze([...w].map((c) => THAI[c] ?? '').join(''));
  return squeeze(LATIN.reduce((s, [re, to]) => s.replace(re, to), w).replace(/[^A-Z]/g, ''));
}

/** The names of the letters, for "เอพีไอ". */
const LETTERS: Record<string, string> = Object.fromEntries(
  'a เอ b บี c ซี d ดี e อี f เอฟ g จี h เอช i ไอ j เจ k เค l แอล m เอ็ม n เอ็น o โอ p พี q คิว r อา s เอส t ที u ยู v วี w ดับเบิลยู x เอ็กซ y วาย z แซด'
    .split(' ')
    .reduce<[string, string][]>((all, v, i, src) => (i % 2 ? all.concat([[src[i - 1]!, plain(v)]]) : all), []),
);
const lowerOf = once(FEW, (text) => text.toLowerCase());
const plainOf = once(FEW, plain);
const plainWords = once(FEW, (text) => Array.from(segments.segment(text), (s) => plain(s.segment)));
const sounds = once(FEW, (text) => Array.from(segments.segment(text), (s) => sound(s.segment)));

/** A word with one letter left out, every way. */
const without = (w: string) => Array.from({ length: w.length }, (_, i) => w.slice(0, i) + w.slice(i + 1));
/**
 * Every run of up to five words by its sound, worked out once for a text. Looking each word of each card up in it, instead
 * of walking the text again, is what keeps a board of 600 cards from holding the house up.
 */
const runs = once(
  FEW,
  (text) => {
    const list = sounds(text);
    const all = new Set<string>();
    for (let i = 0; i < list.length; i++) {
      let run = '';
      for (let j = i; j < list.length && j < i + 5; j++) {
        run = squeeze(run + list[j]!);
        all.add(run);
      }
    }
    // most have one run, so a list only for those with more
    const near = new Map<string, string | string[]>();
    for (const run of all)
      if (run.length >= 3 && run.length <= SOUND_MAX)
        for (const w of new Set([run, ...without(run)])) {
          const had = near.get(w);
          if (had === undefined) near.set(w, run);
          else if (typeof had === 'string') near.set(w, [had, run]);
          else had.push(run);
        }
    return { all, near };
  },
  INDEX_CHARS,
);

/** Thai speech for a Latin word: spelt out, or by its consonants somewhere in the text. */
function spoken(term: string, text: string): boolean {
  const t = term.toLowerCase();
  if (t.length <= 5 && plainOf(text).includes([...t].map((c) => LETTERS[c] ?? c).join(''))) return true;
  const want = sound(t);
  if (want.length < 2) return false;
  const { all, near } = runs(text);
  if (all.has(want)) return true;
  if (want.length < 4 || want.length > SOUND_MAX) return false;
  return [want, ...without(want)].some((w) => {
    const had = near.get(w);
    return had !== undefined && (typeof had === 'string' ? [had] : had).some((run) => distance(run, want, 1) <= 1);
  });
}

/** Words that say nothing about which work is meant. */
const EMPTY =
  /^(?:หน่อย|ครั้ง|เพื่อ|ต่อไป|ต้องการ|อย่าง|เวลา|เมื่อ|ตัว|งาน|แล้ว|ทำ|การ|อยู่|ต้อง|ช่วย|วันนี้|พรุ่งนี้|กำลัง|เสร็จ|สำเร็จ|เรียบร้อย|ยัง|ไม่|และ|เรื่อง|ด้วย|ครับ|ค่ะ|ของ|จาก|ปัญหา|ขอ|ต่อ|รอ|แต่|ให้|ได้|อีก|ก่อน|ใหม่|ร่วม|สำหรับ|หน้า|อันนี้|อันนั้น|กับ|ที่|ใน|เป็น|จะ|ไป|มา|คน|วัน|เดือน|ปี|นี้|นั้น|เดี๋ยว|ส่วน|เลย|นะ|คะ|ผม|พี่|หนู|เรา|เขา|ไหม|มี|ว่า|ถึง|the|a|an|and|or|of|to|for|in|on|with|new)$/u;
/** The words of a title that tell it from others. */
export const keys: (title: string) => readonly string[] = once(MANY, (title) => {
  const out: string[] = [];
  for (const { segment, isWordLike } of segments.segment(title.toLowerCase())) {
    const w = segment.trim();
    if (!isWordLike || EMPTY.test(w)) continue;
    if (/[a-z]/.test(w) ? w.length >= 2 : /\p{N}/u.test(w) ? true : plain(w).length >= 2) out.push(w);
  }
  return out;
});

/** Whether a word of a title was said. */
export function said(key: string, text: string): boolean {
  if (lowerOf(text).includes(key)) return true;
  const k = plain(key);
  if (k.length >= 3 && plainOf(text).includes(k)) return true;
  if (/[a-z]/.test(key)) return spoken(key, text);
  if (/\p{N}/u.test(key)) return numbers(text).has(Number(key));
  return false;
}

/** Everyday verbs fit any card, so they never decide which one is meant. */
const VERB =
  /^(?:สั่ง|ซื้อ|ส่ง|แก้|แก้ไข|จอง|เขียน|ตรวจ|เช็ก|เช็ค|ติดต่อ|จัด|เตรียม|ปรับ|ดู|ดูแล|โทร|คุย|สรุป|เพิ่ม|ลบ|เปลี่ยน|ย้าย|ติดตั้ง|ทดสอบ|เทส|เทสต์|ออกแบบ|พิมพ์|อัปเดต|อัพเดต|หา|เอา|รับ|เก็บ|ปิด|เปิด|ลง|ขึ้น|วาด|ถ่าย|ตอบ|เลือก|เดิน|สร้าง|fix|add|update|make|write|send|check|test|setup|set|up)$/u;

export interface Overlap {
  /** How much was found, by the length of the words (a verb counts a quarter). */
  hit: number;
  /** What part of the title that is, 0 to 1. */
  share: number;
  found: string[];
  /** Something in it says which work is meant, not only what is done with it. */
  named: boolean;
}
/** How much of a title was said. */
export function overlap(title: string, text: string): Overlap {
  const all = keys(title);
  const found = all.filter((k) => said(k, text));
  const size = (list: readonly string[]) => list.reduce((n, k) => n + plain(k).length * (VERB.test(k) ? 0.25 : 1), 0);
  const share = all.length ? size(found) / size(all) : 0;
  return {
    hit: size(found),
    share,
    found,
    named: found.some((k) => !VERB.test(k)) || (all.every((k) => VERB.test(k)) && share >= 0.5),
  };
}

const pieces = once(MANY, (title): ReadonlySet<string> => {
  const p = keys(title)
    .map((k) => plain(k))
    .join('');
  return new Set(p.length < 3 ? [p] : Array.from({ length: p.length - 2 }, (_, i) => p.slice(i, i + 3)));
});
/** How alike two titles are, 0 to 1: shared pieces of three letters. */
export function alike(a: string, b: string): number {
  const x = pieces(a);
  const y = pieces(b);
  let both = 0;
  for (const g of x) if (y.has(g)) both++;
  return x.size + y.size ? (2 * both) / (x.size + y.size) : 0;
}

const TITLES = /^(?:พี่|น้อง|คุณ|ครู|อาจารย์|เฮีย|เจ๊|ป้า|ลุง|น้า|อา|หมอ|นาย|นางสาว|นาง|ผู้จัดการ|เจ้)(?=.{2})/u;
/** The ways a display name can be said: all of it, or one of its parts. */
function calls(name: string): string[] {
  const parts = name.split(/[\s._\-()[\]/|]+/u).filter((p) => plain(p).length >= 2);
  return [...new Set([name, ...parts].map((p) => p.replace(TITLES, '')).filter((p) => plain(p).length >= 2))];
}
/** Whether a spoken name can be this person: 2 the same, 1 close, 0 not. */
export function same(spokenName: string, name: string): 0 | 1 | 2 {
  const heard = [...new Set([spokenName, spokenName.replace(TITLES, '')])].map(plain).filter((h) => h.length >= 2);
  let best: 0 | 1 | 2 = 0;
  for (const call of calls(name))
    for (const h of heard) {
      const c = plain(call);
      if (h === c) return 2;
      if (near(h, c)) best = 1;
      else if (/[a-z]/.test(h) !== /[a-z]/.test(c)) {
        const [x, y] = [sound(h), sound(c)];
        if (x.length >= 2 && (x === y || (x.length >= 3 && y.length >= 3 && distance(x, y, 1) <= 1))) best = 1;
      }
    }
  return best;
}

/** Whether a name was called in the text, as words of its own ("มด" is not in "ทั้งหมด"). */
export function called(name: string, text: string): boolean {
  const list = plainWords(text);
  for (const call of calls(name)) {
    const c = plain(call);
    for (let i = 0; i < list.length; i++) {
      let run = '';
      for (let j = i; j < list.length && j < i + 4 && run.length <= c.length + 1; j++) {
        run += list[j]!;
        if (run && (run === c || near(run, c))) return true;
      }
    }
    if (/[a-z]/.test(c) && sound(c).length >= 2 && spoken(call, text)) return true;
  }
  return false;
}

const ONES: Record<string, number> = {
  หนึ่ง: 1,
  เอ็ด: 1,
  นึง: 1,
  สอง: 2,
  สาม: 3,
  สี่: 4,
  ห้า: 5,
  หก: 6,
  เจ็ด: 7,
  แปด: 8,
  เก้า: 9,
};
const PLACES: Record<string, number> = { สิบ: 10, ร้อย: 100, พัน: 1000, หมื่น: 10_000, แสน: 100_000, ล้าน: 1_000_000 };
const WORDS = new RegExp(`(?:ยี่(?=สิบ)|${[...Object.keys(ONES), ...Object.keys(PLACES)].join('|')})+`, 'gu');
const TOKEN = new RegExp(`ยี่|${[...Object.keys(ONES), ...Object.keys(PLACES)].join('|')}`, 'gu');

/** Every number in the text, in digits or in Thai words, and the parts it is made of. */
export const numbers: (text: string) => ReadonlySet<number> = once(FEW, (text) => {
  const out = new Set<number>();
  const s = text.replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50));
  for (const m of s.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?/g)) {
    out.add(Number(m[0].replaceAll(',', '')));
    for (const part of m[0].split(/[.,]/)) out.add(Number(part));
  }
  for (const m of s.matchAll(WORDS)) {
    let total = 0;
    let unit = 0;
    let place = 0;
    for (const [w] of m[0].matchAll(TOKEN)) {
      const p = PLACES[w];
      if (p === 1_000_000) {
        total = (total + unit || 1) * p;
        unit = 0;
      } else if (p) {
        total += (unit || 1) * p;
        unit = 0;
      } else {
        unit = w === 'ยี่' ? 2 : ONES[w]!;
        out.add(unit);
      }
      place = p ?? place;
    }
    out.add(total + unit);
    // "พันห้า" is 1,500: the last digit belongs to the next place down
    if (unit && place >= 100) out.add(total + (unit * place) / 10);
  }
  if (/โมงครึ่ง|ทุ่มครึ่ง|ชั่วโมงครึ่ง/.test(s)) out.add(30);
  if (/ครึ่ง/.test(s)) out.add(50);
  // the hours of a Thai day: "บ่ายสอง" is 14, "สองทุ่ม" 20, "สี่โมงเย็น" 16
  for (const n of [...out])
    if (n >= 1 && n <= 11 && /โมง|บ่าย|ทุ่ม|เย็น/.test(s)) for (const add of [12, 18]) out.add(n + add);
  return out;
});

/** Numbers and foreign words of `text` that nobody said (nor stand in `known`, the titles and names of the board). */
export function invented(text: string, source: string, known: string): { number: boolean; word: boolean } {
  const heard = numbers(`${source}\n${known}`);
  const number = [...text.replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50)).matchAll(/\d+(?:,\d{3})*/g)].some(
    (m) => !heard.has(Number(m[0].replaceAll(',', ''))),
  );
  const all = `${source}\n${known}`.toLowerCase();
  const word = (text.toLowerCase().match(/[a-z][a-z0-9]+/g) ?? []).some((w) => !all.includes(w) && !spoken(w, source));
  return { number, word };
}
