import { daysBetween, plusDays } from '@tangwong/protocol/task-logic';

/*
 * Thai words for a due date, as people say them in a meeting, to a day (ADR 0051). The assistant only copies the words;
 * the day is worked out here, so the same words always give the same day. `today` is the day they were said in Bangkok.
 */

export interface SaidDay {
  day: string;
  /** Said loosely ("ต้นเดือนหน้า"): the day is a fair guess, and a person should look at it. */
  rough?: true;
}

const ONES = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
/** 1 to 99 in Thai words. */
export function thaiWords(n: number): string {
  const tens = Math.floor(n / 10);
  const one = n % 10;
  const ten = tens === 0 ? '' : tens === 1 ? 'สิบ' : tens === 2 ? 'ยี่สิบ' : `${ONES[tens]}สิบ`;
  return ten + (one === 1 && tens ? 'เอ็ด' : ONES[one]!);
}
/** Longest first, so "ยี่สิบเอ็ด" is not read as "ยี่สิบ". */
const NUMBERS = Array.from({ length: 99 }, (_, i) => [thaiWords(i + 1), i + 1] as const).sort(
  (a, b) => b[0].length - a[0].length,
);
const COUNT = `(\\d{1,2}|${NUMBERS.map(([w]) => w).join('|')})`;
const count = (s: string) => (/^\d/.test(s) ? Number(s) : (NUMBERS.find(([w]) => w === s)?.[1] ?? 0));

const MONTHS: [RegExp, number][] = [
  [/^(?:มกรา(?:คม)?|ม\.?ค\.?)/, 1],
  [/^(?:กุมภา(?:พันธ์)?|ก\.?พ\.?)/, 2],
  [/^(?:มีนา(?:คม)?|มี\.?ค\.?)/, 3],
  [/^(?:เมษา(?:ยน)?|เม\.?ย\.?)/, 4],
  [/^(?:พฤษภา(?:คม)?|พ\.?ค\.?)/, 5],
  [/^(?:มิถุนา(?:ยน)?|มิ\.?ย\.?)/, 6],
  [/^(?:กรกฎา(?:คม)?|ก\.?ค\.?)/, 7],
  [/^(?:สิงหา(?:คม)?|ส\.?ค\.?)/, 8],
  [/^(?:กันยา(?:ยน)?|ก\.?ย\.?)/, 9],
  [/^(?:ตุลา(?:คม)?|ต\.?ค\.?)/, 10],
  [/^(?:พฤศจิกา(?:ยน)?|พ\.?ย\.?)/, 11],
  [/^(?:ธันวา(?:คม)?|ธ\.?ค\.?)/, 12],
];
const monthOf = (s: string) => MONTHS.find(([re]) => re.test(s))?.[1] ?? 0;

/** Sunday is 0. "อาทิตย์" alone usually means a week, so Sunday needs "วัน" in front. */
const WEEKDAYS: [RegExp, number][] = [
  [/วันอาทิตย์/, 0],
  [/จันทร์?/, 1],
  [/อังคาร/, 2],
  [/พุธ/, 3],
  [/พฤหัส(?:บดี|ฯ)?/, 4],
  [/ศุกร์?/, 5],
  [/เสาร์?/, 6],
];

const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const lastOf = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
const make = (year: number, month: number, date: number): string | null => {
  const d = new Date(Date.UTC(year, month - 1, date));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === date ? d.toISOString().slice(0, 10) : null;
};
/** Monday of the week a day is in: weeks start on Monday when people say "อาทิตย์หน้า". */
const monday = (day: string) => plusDays(day, -((weekday(day) + 6) % 7));

/** The words with the spaces, the polite endings and Thai digits out of the way. */
const tidy = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50))
    .replace(/\s+/g, '')
    .replace(/พรุงนี้|พรุ่งนี่/g, 'พรุ่งนี้')
    .replace(/อาทิต(?!ย)/g, 'อาทิตย์')
    .replace(/(?:นะ)?(?:ครับ|ค่ะ|คะ|คับ|จ้ะ|จ้า|นะ|เลย)+$/g, '');

/** The ways a day is named in the middle of other words. "วันศุกร์" needs its "วัน": a person may be called Chan. */
const NAMED_DAY = new RegExp(
  `(?:ก่อน(?:ถึง)?|ภายใน|ไม่เกิน)?(?:มะเรื่อง|มะรืน(?:นี้)?|พรุ่งนี้|เสาร์อาทิตย์(?:นี้|หน้า)?|` +
    `วัน(?:จันทร์|อังคาร|พุธ|พฤหัส(?:บดี)?|ศุกร์|เสาร์|อาทิตย์)(?:นี้|หน้า)?(?:ที่${COUNT})?|` +
    `(?:ต้น|กลาง|ปลาย|สิ้น)(?:อาทิตย์|สัปดาห์)(?:นี้|หน้า)?|(?:อาทิตย์|สัปดาห์)(?:นี้|หน้า)|` +
    `(?:วันที่|ที่)?${COUNT}(?:มกรา|กุมภา|มีนา|เมษา|พฤษภา|มิถุนา|กรกฎา|สิงหา|กันยา|ตุลา|พฤศจิกา|ธันวา)|` +
    `วันที่${COUNT}(?:เดือนหน้า)?|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|(?:อีก|ภายใน)${COUNT}(?:วัน|อาทิตย์|สัปดาห์|เดือน)|` +
    `(?:สิ้น|ต้น|กลาง|ปลาย)เดือน(?:นี้|หน้า|มกรา|กุมภา|มีนา|เมษา|พฤษภา|มิถุนา|กรกฎา|สิงหา|กันยา|ตุลา|พฤศจิกา|ธันวา)?|` +
    `สิ้นปี|ก่อนปีใหม่|(?:วัน|เย็น|บ่าย|เช้า|คืน)นี้)`,
  'gu',
);
/** Only an hour: that is today, unless a day was named with it ("พรุ่งนี้ … ก่อนเที่ยง"). */
const NAMED_HOUR = /ตอน(?:บ่าย|เย็น|ค่ำ)|ก่อนเที่ยง|ก่อนกลับ/;
/** Every day named in what was said: for a date the assistant did not copy the way it was spoken. */
export function saidDays(texts: string[], today: string): SaidDay[] {
  const out = new Map<string, SaidDay>();
  const all = texts.map(tidy);
  for (const [phrase] of all.flatMap((s) => [...s.matchAll(NAMED_DAY)])) {
    const day = thaiDue(phrase, today);
    if (day && !out.has(day.day)) out.set(day.day, day);
  }
  return out.size || !all.some((s) => NAMED_HOUR.test(s)) ? [...out.values()] : [{ day: today }];
}

export function thaiDue(words: string, today: string): SaidDay | null {
  const s = tidy(words);
  if (!s) return null;
  const iso = s.match(/\d{4}-\d\d-\d\d/)?.[0];
  if (iso) return make(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8))) ? { day: iso } : null;
  // "before Friday" is Thursday; "before noon" and "before the end of the month" are that day itself
  const before = /ก่อน(?:ถึง)?(?:วัน|จันทร์|อังคาร|พุธ|พฤหัส|ศุกร์|เสาร์|ที่\d)/.test(s) ? 1 : 0;
  const found = read(s, today);
  if (!found) return null;
  const day = before && !/ก่อน(?:ถึง)?วันนี้/.test(s) ? plusDays(found.day, -1) : found.day;
  // nobody plans for the past, nor for more than a year ahead: a misheard number, most likely
  const away = daysBetween(today, day);
  if (away < 0) return before ? { day: today, rough: true } : null;
  if (away > 400) return null;
  return found.rough ? { day, rough: true } : { day };
}

function read(s: string, today: string): SaidDay | null {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  if (/มะเรื่อง/.test(s)) return { day: plusDays(today, 3) };
  if (/มะรืน/.test(s)) return { day: plusDays(today, 2) };
  if (/พรุ่งนี้|วันพรุ่ง/.test(s)) return { day: plusDays(today, 1) };

  // a date, with or without its month: "วันที่ 15", "วันศุกร์ที่สิบเก้า", "ยี่สิบมกรา", "15/1"
  const slash = s.match(/(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?/);
  if (slash && Number(slash[2]) <= 12) return ahead(year, Number(slash[2]), Number(slash[1]), slash[3], today);
  const at = s.match(new RegExp(`ที่${COUNT}(.*)$`)) ?? s.match(new RegExp(`${COUNT}((?:ม|ก|เ|พ|ส|ต|ธ).*)$`));
  if (at) {
    const date = count(at[1]!);
    const rest = at[2]!.replace(/^เดือน/, '');
    const named = monthOf(rest);
    if (named) return ahead(year, named, date, rest.match(/\d{2,4}/)?.[0], today);
    if (s.includes('ที่') && !/^(?:วัน|อาทิตย์|สัปดาห์|เดือน(?!หน้า|นี้)|ชั่วโมง|โมง|นาที)/.test(at[2]!)) {
      const next = /เดือนหน้า/.test(at[2]!);
      for (let add = next ? 1 : 0; add < 3; add++) {
        const m = ((month - 1 + add) % 12) + 1;
        const day = make(year + (month + add > 12 ? 1 : 0), m, date);
        if (day && day >= today) return { day };
      }
      return null;
    }
  }

  const many = s.match(new RegExp(`${COUNT}(วัน|อาทิตย์|สัปดาห์|เดือน)`));
  if (many) {
    const n = count(many[1]!);
    if (many[2] === 'วัน') return { day: plusDays(today, n) };
    if (many[2] !== 'เดือน') return { day: plusDays(today, n * 7) };
    const m = month + n;
    const last = lastOf(year + Math.floor((m - 1) / 12), ((m - 1) % 12) + 1);
    const same = `${last.slice(0, 8)}${today.slice(8)}`;
    return { day: same < last ? same : last };
  }

  if (/สิ้นปี|ปลายปี|ก่อนปีใหม่/.test(s)) return { day: `${year}-12-31` };
  if (/สิ้นไตรมาส/.test(s)) return { day: lastOf(year, Math.ceil(month / 3) * 3) };
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const named = s.match(/(?:เดือน|ภายใน|สิ้น|ต้น|กลาง|ปลาย)(.*)$/)?.[1]?.replace(/^เดือน/, '') ?? '';
  const other = monthOf(named) || monthOf(s.replace(/^.*เดือน/, ''));
  if (other || /เดือน/.test(s)) {
    const m = other || (/หน้า/.test(s) ? nextMonth : month);
    const y = other ? (other < month ? year + 1 : year) : /หน้า/.test(s) ? nextYear : year;
    if (/ต้น/.test(s)) return { day: make(y, m, 5)!, rough: true };
    if (/กลาง/.test(s)) return { day: make(y, m, 15)!, rough: true };
    if (/สิ้น|ปลาย|ภายใน|ก่อน|จบ|หมด/.test(s)) return { day: lastOf(y, m) };
    // "ทำเดือนหน้า" names a month, not a day in it
    return other || /หน้า|นี้/.test(s) ? { day: lastOf(y, m), rough: true } : null;
  }

  if (/เสาร์อาทิตย์/.test(s)) return { day: plusDays(monday(today), /หน้า/.test(s) ? 13 : 6) };
  for (const [re, day] of WEEKDAYS) {
    if (!re.test(s)) continue;
    const start = monday(today);
    const of = plusDays(start, (day + 6) % 7);
    if (/หน้า/.test(s)) return { day: plusDays(of, 7) };
    // on a Friday, "ศุกร์นี้" is today and "วันศุกร์" is the next one
    if (of > today || (of === today && /นี้/.test(s))) return { day: of };
    return { day: plusDays(of, 7) };
  }
  // a week: work is due on its Friday, or at its end once Friday is over
  if (/อาทิตย์|สัปดาห์|วีค/.test(s)) {
    const start = plusDays(monday(today), /หน้า/.test(s) ? 7 : 0);
    // its beginning or its middle is no day in particular
    if (/ต้น|กลาง/.test(s)) {
      const day = plusDays(start, /ต้น/.test(s) ? 1 : 2);
      return { day: day >= today ? day : plusDays(day, 7), rough: true };
    }
    const friday = plusDays(start, 4);
    return { day: friday >= today ? friday : plusDays(start, 6) };
  }
  if (/วันนี้|เย็นนี้|บ่ายนี้|เช้านี้|คืนนี้|ตอนนี้|เดี๋ยวนี้|เที่ยง|บ่าย|ตอนเย็น|ตอนค่ำ|ก่อนกลับ|เลิกงาน/.test(s)) return { day: today };
  return null;
}

/** A date with its month, in this year or the next one when it is over. A Buddhist year is turned into ours. */
function ahead(year: number, month: number, date: number, said: string | undefined, today: string): SaidDay | null {
  if (said) {
    let y = Number(said);
    if (y < 100) y += y >= 60 ? 2500 : 2000;
    if (y > 2400) y -= 543;
    const day = make(y, month, date);
    return day ? { day } : null;
  }
  const day = make(year, month, date);
  if (day && day >= today) return { day };
  const later = make(year + 1, month, date);
  return later ? { day: later } : null;
}
