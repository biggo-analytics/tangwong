import * as v from 'valibot';
import vocabulary from '../../../packages/meeting/vocabulary.json' with { type: 'json' };

const kinds = ['work', 'done', 'pending', 'next', 'help', 'important'] as const;
type Kind = (typeof kinds)[number];
type Evidence = { clips: number[]; text: string; kind: Kind };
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
  done: /เสร็จ|เรียบร้อย|สำเร็จ|แก้แล้ว|ส่งแล้ว|ผ่านแล้ว|ปิดงาน|\b(done|finished|fixed|completed|shipped)\b/i,
  pending:
    /ยังไม่|ยัง.{1,30}ไม่ได้|ไม่ผ่าน|ไม่สำเร็จ|ไม่เสร็จ|ติด|ปัญหา|เหลือ|รอ|ค้าง|\b(blocked|waiting|pending|failed|incomplete|not)\b/i,
  next: /เดี๋ยว|จะ|แผน|ต่อไป|ถัดไป|พรุ่งนี้|ทำต่อ|\b(next|plan|tomorrow|will)\b/i,
  help: /ให้.{1,25}ให้หน่อย|รบกวน|ขอ(?:สิทธิ์?|ให้|คน)|ขอ.{0,30}ช่วย|ต้องการ.{0,15}ช่วย|ช่วย.{1,40}(ที|หน่อย|ด้วย)|\b(need help|please help|help me)\b/i,
};
const uncertain =
  /[?？]|ไหม|หรือยัง|หรือเปล่า|หรือไม่|มั้ย|น่าจะ|อาจจะ|ถ้า|เสร็จยัง|เสร็จหรือ|เหรอ|ใช่หรือ|\b(if|maybe|possibly|could|would)\b/i;
const negative =
  /ไม่|มิได้|ยัง|อย่า|ห้าม|ยกเลิก|เกือบ|บางส่วน|ครึ่ง|แค่|เพียง|เหลือ|ติดปัญหา|รอผล|รออยู่|ควร|คาด|ตั้งใจ|เดี๋ยว|\b(no|not|never|isn't|wasn't|haven't|hasn't|didn't|don't)\b/i;
function classify(kind: Kind, text: string): Kind {
  if (kind === 'work' || kind === 'important' || uncertain.test(text) || !subjects[kind].test(text)) return 'work';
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
  if (kind === 'pending' && /ไม่ติด|ไม่มีปัญหา|ไม่ต้องรอ|ไม่ต้องการ(?:คน|ให้)?ช่วย|\bnot (blocked|waiting)\b/i.test(text))
    return 'work';
  if (kind === 'next' && /ไม่(?:ต้อง|ทำ|ได้|มีแผน)|ยกเลิก|\bnot\b/i.test(text)) return 'work';
  return kind;
}

// Preserve negations even in unpunctuated speech containing several different tasks.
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

// Keep the explanatory sentence if a generated heading invents a subject.
// A repeated title can use an earlier passage cited by the same microphone.
function contextualPoint(kind: Kind, text: string, source: string) {
  const cut = text.indexOf(' — ');
  if (cut > 0) {
    const title = text.slice(0, cut);
    if (!anchors(title).some((word) => source.toLowerCase().includes(word))) text = text.slice(cut + 3);
  }
  text = text.replace(/(?:นะครับ|ครับ|ค่ะ|นะคะ|คะ)$/u, '').trim();
  if (kind === 'next' && /ขอให้|ขอคน|รบกวน/.test(text) && classify('help', source) === 'help') kind = 'help';
  if (kind === 'work' && /ยังไม่ได้|ยังไม่เสร็จ|ยังติด|ยังรอ|ยังเหลือ/.test(text) && subjects.pending.test(source))
    kind = 'pending';
  return { kind, text };
}

function supported(kind: Kind, text: string, source: string) {
  if (/อันนั้น|อันนี้|เรื่องนั้น|หน้านี้|[<>@]|https?:|^[-•]|^(?:เอ่อ|อ่า|โอเค)|(?:ครับ|ค่ะ|คะ|นะครับ|อะไรอย่างนี้)$|ปิดงานแล้ว/u.test(text))
    return false;
  const original = source.toLowerCase();
  // Do not turn a planned contact into an outstanding reply, or a question
  // about how to combine fields into an implemented change.
  if (/ยังไม่ได้(?:ไป)?(?:ถาม|คุย|ติดต่อ)/.test(source) && /รอ(?:การ)?(?:ตอบ|ติดต่อ)|ยังไม่ได้รับคำตอบ/.test(text)) return false;
  if (/ดีไหม|ดีมั้ย|อะไรดี|ไรดี/.test(source) && !/ถาม|หารือ|พิจารณา|ยังไม่ได้ข้อสรุป/.test(text)) {
    const discussion = source.split(/ดีไหม|ดีมั้ย|อะไรดี|ไรดี/)[0]!;
    if (anchors(text).some((key) => key.length >= 5 && discussion.toLowerCase().includes(key))) return false;
  }
  for (const term of ['ภายนอก', 'เครื่องมือหลัก', 'ระบบหลัก', 'ปิดงานแล้ว']) {
    if (text.includes(term) && !source.includes(term)) return false;
  }
  // Don't invent ticket IDs, English technical names, dates or counts.
  const terms = new Set(original.match(/[a-z]+|\p{N}+/gu));
  if (
    text
      .toLowerCase()
      .match(/[a-z]+|\p{N}+/gu)
      ?.some((term) => !terms.has(term))
  )
    return false;
  const names = text.toLowerCase().match(/[a-z]+(?: +[a-z]+)+/g);
  if (names?.some((term) => !original.includes(term))) return false;
  const keys = anchors(text);
  const matches = (part: string) => keys.some((key) => part.toLowerCase().includes(key));
  if (!matches(source)) return false;
  const claim = kind === 'done' || (subjects.done.test(text) && classify('done', text) === 'done') ? 'done' : kind;
  if (claim === 'work' || claim === 'important') {
    if (subjects.help.test(text) && classify('help', source) !== 'help') return false;
    return !uncertain.test(source) || clauses(source).some((part) => !uncertain.test(part) && matches(part));
  }
  if (claim === 'done' && (negative.test(text) || uncertain.test(text) || subjects.next.test(text))) return false;
  return clauses(source).some((part) => {
    if (classify(claim, part) !== claim) return false;
    // A fragment like "finished, then started the report" says nothing about
    // finishing the report. Require the subject before the completion cue.
    return matches(claim === 'done' ? part.slice(0, part.search(subjects.done)) : part);
  });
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
function separateTopic(point: Evidence, entries: Candidate[]) {
  const split = point.text.indexOf(' — ');
  if (split <= 0 || entries.length < 2) return point.text;
  const title = point.text.slice(0, split);
  const detail = point.text.slice(split + 3);
  const last = entries.at(-1)!.text;
  const matches = (part: string) => anchors(part).some((word) => last.toLowerCase().includes(word));
  if (matches(title) || !matches(detail) || /^(?:แต่|ซึ่ง|ส่วนนี้|เรื่องนี้|หลังจากนั้น|ยัง|แล้วก็)/.test(last)) return point.text;
  return detail;
}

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
      const original = separateTopic({ ...point, text: wording }, entries);
      if (original !== wording) entries.splice(0, entries.length - 1);
      const cited = citedText(entries);
      const { kind, text } = contextualPoint(point.kind, original, cited);
      if (
        anchors(text).some(
          (word) =>
            word.length >= 5 &&
            !bySpeaker.get(uid)!.includes(word) &&
            Array.from(bySpeaker.values()).some((other) => other.includes(word)),
        ) ||
        !supported(kind, text, cited)
      ) {
        partial = true;
        continue;
      }
      if (original !== wording || (original.includes(' — ') && !text.includes(' — '))) partial = true;
      const rows = points.get(uid) ?? [];
      if (rows.some((p) => p.text === text)) continue;
      rows.push({ kind, text, clips: entries.flatMap((e) => e.ids) });
      points.set(uid, rows);
    }
  }
  coverage.processed = processed.size;
  return {
    ai: points.size ? 'ready' : received ? 'empty' : 'unavailable',
    points,
    coverage,
    corrections,
    partial: partial || coverage.processed < coverage.eligible,
  };
}
