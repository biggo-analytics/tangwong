import * as v from 'valibot';

const kinds = ['work', 'done', 'pending', 'next', 'help'] as const;
type Kind = (typeof kinds)[number];
type Evidence = { clip: number; at: number; text: string; kind: Kind; focus?: number };
export type Selection = Map<string, Evidence[]>;
export interface Assistance {
  ai: 'ready' | 'empty' | 'unavailable';
  partial: boolean;
  points?: Selection;
}

const answer = v.strictObject({
  points: v.pipe(
    v.array(
      v.strictObject({
        clip: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(96)),
        kind: v.picklist(kinds),
        text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(180)),
      }),
    ),
    v.maxLength(48),
  ),
});

// The model can only point to speech in this request. Guard especially against losing a
// negation, treating questions as reports or turning an offer into a request for help.
const subjects = {
  done: /เสร็จ|เรียบร้อย|สำเร็จ|แก้แล้ว|ส่งแล้ว|ผ่านแล้ว|ปิดงาน|\b(done|finished|fixed|completed|shipped)\b/i,
  pending: /ยังไม่|ไม่ผ่าน|ไม่สำเร็จ|ไม่เสร็จ|ติด|ปัญหา|เหลือ|รอ|ค้าง|\b(blocked|waiting|pending|failed|incomplete|not)\b/i,
  next: /จะ|แผน|ต่อไป|ถัดไป|พรุ่งนี้|ทำต่อ|\b(next|plan|tomorrow|will)\b/i,
  help: /ขอ.{0,30}ช่วย|ต้องการ.{0,15}ช่วย|ช่วย.{1,40}(ที|หน่อย|ด้วย)|\b(need help|please help|help me)\b/i,
};
const uncertain =
  /[?？]|ไหม|หรือยัง|หรือเปล่า|หรือไม่|มั้ย|น่าจะ|อาจจะ|ถ้า|เสร็จยัง|เสร็จหรือ|เหรอ|ใช่หรือ|\b(if|maybe|possibly|could|would)\b/i;
const negative =
  /ไม่|มิได้|ยัง|อย่า|ห้าม|ยกเลิก|เกือบ|บางส่วน|ครึ่ง|แค่|เพียง|เหลือ|ติดปัญหา|รอผล|รออยู่|ควร|คาด|ตั้งใจ|เดี๋ยว|\b(no|not|never|isn't|wasn't|haven't|hasn't|didn't|don't)\b/i;
function classify(kind: Kind, text: string): Kind {
  if (kind === 'work' || uncertain.test(text) || !subjects[kind].test(text)) return 'work';
  if (
    kind === 'done' &&
    (negative.test(text) ||
      subjects.next.test(text) ||
      /\b(almost|partially|partly|failed|pending|blocked)\b/i.test(text))
  )
    return 'work';
  if (
    kind === 'help' &&
    /ไม่\s*(?:ต้อง|ขอ|อยาก|จำเป็น|ได้ต้องการ)|ไม่ติด|ไม่มีอะไรให้ช่วย|ใครต้องการ|\b(no|don't|not)\b/i.test(text)
  )
    return 'work';
  if (kind === 'pending' && /ไม่ติด|ไม่มีปัญหา|ไม่ต้องรอ|\bnot (blocked|waiting)\b/i.test(text)) return 'work';
  if (kind === 'next' && /ไม่(?:ต้อง|ทำ|ได้|มีแผน)|ยกเลิก|\bnot\b/i.test(text)) return 'work';
  return kind;
}

// Match the ASR gateway's clause boundaries, including Thai with no spaces. A model
// fragment is just a pointer. Recover the entire source clause, including its negation.
const boundary =
  /[\n\r;。]+|(?<=[.!?])\s+|(?<=แล้ว)(?=พรุ่งนี้|วันนี้|ต่อไป|ตอนนี้|แต่|จากนั้น|จะ|ยัง)|(?=พรุ่งนี้|สัปดาห์หน้า|ขั้นตอนต่อไป|ขั้นถัดไป|งานถัดไป|หลังจากนี้|ต่อจากนี้|แต่ตอนนี้|แต่ยัง|รบกวนช่วย|ขอให้ช่วย|ขอความช่วยเหลือ|อยากให้ช่วย|ต้องการ(?:คน|ให้|ความ)ช่วย)/gu;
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

type Candidate = { uid: string; at: number; text: string; topic: number };

// Prefer recent work evidence, but give each speaker a turn before taking a second clip.
// No transcript, speaker key, task metadata or Slack destination is stored on the model host.
function shortlist(candidates: Candidate[]) {
  const groups = new Map<string, Candidate[]>();
  for (const clip of candidates) {
    const group = groups.get(clip.uid) ?? [];
    group.push(clip);
    groups.set(clip.uid, group);
  }
  const picks: Candidate[] = [];
  let remaining = 12_000;
  for (const group of groups.values()) group.sort((a, b) => Number(a.topic < 0) - Number(b.topic < 0) || b.at - a.at);
  for (let i = 0; groups.size && remaining && picks.length < 96; i++) {
    for (const [uid, group] of groups) {
      const clip = group[i];
      if (!clip) groups.delete(uid);
      else if (clip.text.length <= remaining) {
        picks.push(clip);
        remaining -= clip.text.length;
        if (picks.length === 96) break;
      }
    }
  }
  return picks.sort((a, b) => a.at - b.at);
}

export async function assist(
  service: Pick<Fetcher, 'fetch'> | undefined,
  candidates: Candidate[],
): Promise<Assistance> {
  if (!candidates.length) return { ai: 'empty', partial: false };
  const unavailable: Assistance = { ai: 'unavailable', partial: false };
  if (!service) return unavailable;
  const source = shortlist(candidates);
  const speakers = new Map<string, number>();
  const clips = source.map(({ uid, text }, i) => {
    if (!speakers.has(uid)) speakers.set(uid, speakers.size + 1);
    return { id: i + 1, speaker: speakers.get(uid)!, text };
  });
  try {
    const response = await service.fetch('https://speech.internal/summarize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clips }),
      signal: AbortSignal.timeout(40_000),
      redirect: 'manual',
    });
    if (!response.ok || Number(response.headers.get('content-length')) > 65536) {
      await response.body?.cancel();
      return unavailable;
    }
    const result = v.safeParse(answer, await response.json());
    if (!result.success) return unavailable;
    let partial = source.length !== candidates.length;
    const points: Selection = new Map();
    const used = new Set<string>();
    for (const { clip, kind, text } of result.output.points) {
      const entry = source[clip - 1];
      if (!entry?.text.includes(text) || !/[\p{L}\p{N}]/u.test(text)) {
        partial = true;
        continue;
      }
      const matches = clauses(entry.text).filter((part) => part.includes(text));
      if (matches.length !== 1) {
        partial = true;
        continue;
      }
      const clause = matches[0]!;
      const ref = `${String(clip)}/${clause}`;
      if (used.has(ref)) continue;
      used.add(ref);
      // Distinct clauses may share a clip. Keep one recent excerpt per topic per microphone.
      const key = classify(kind, clause);
      const rows = points.get(entry.uid) ?? [];
      const previous = rows.find((p) => p.kind === key);
      const evidence = {
        clip,
        kind: key,
        at: entry.at,
        text: clause,
        ...(clause.length > 180 && { focus: clause.indexOf(text) }),
      };
      if (!previous) rows.push(evidence);
      else if (previous.at < entry.at) Object.assign(previous, evidence);
      points.set(entry.uid, rows);
    }
    if (!points.size) return unavailable;
    return { ai: 'ready', points, partial };
  } catch {
    return unavailable;
  }
}
