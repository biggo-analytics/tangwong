import {
  bangkokClock,
  dayKey,
  type Item,
  type MeetChat,
  type MeetPerson,
  type Summary,
  thaiDay,
  type Update,
  type WorkItem,
} from '@tangwong/meeting';
import { clipsInRound, type Highlight, highlightGroups, type RoundNote, reportRound } from './reports-rust';
import { assist, type Selection } from './standup-ai';

const date = (day: string) => `${thaiDay(day)} ${day.slice(0, 4)}`;
const morning = (at: number) => bangkokClock(at) < '12:00';
// Keep user-entered text on its own line, including pasted multi-line standup drafts.
const plain = (value: string) => value.replace(/\s+/gu, ' ').trim();

type Round = Pick<Summary, 'day' | 'startedAt' | 'endedAt' | 'turns' | 'blockers'>;

function taskLines(item: WorkItem, summary: Round, evening: boolean, closed: boolean) {
  const time = item.dueTime ? ` ${item.dueTime} น.` : '';
  const due = item.due ? `กำหนดส่ง ${date(item.due)}${time}` : 'ยังไม่ระบุกำหนดส่ง';
  const title = `• ${item.incident ? 'เหตุขัดข้อง · ' : ''}${plain(item.title)} · ${due}`;
  if (closed && item.closedAt !== undefined) {
    const seconds = new Date(item.closedAt).toISOString().slice(17, 19);
    const result = item.result ? ` · ผลงาน ${plain(item.result)}` : '';
    return [title, `  ปิดงานแล้ว ${bangkokClock(item.closedAt)}:${seconds} น.${result}`];
  }

  const status = {
    planned: 'อยู่ในแผน',
    working: 'กำลังทำ',
    blocked: 'ติดปัญหา',
    done: 'รอยืนยันการปิดงาน',
  };
  const lines = [title];
  const state = [status[item.status]];
  if (evening && item.status !== 'done') state.unshift('ยังไม่ปิด');
  if (item.result) state.push(`ผลล่าสุด ${plain(item.result)}`);
  // A helper can accept a request in the afternoon without the owner reporting progress.
  if (evening) {
    if (item.reportDay !== summary.day) state.push('ยังไม่มีรายงานความคืบหน้าวันนี้');
    else if (item.reportedAt === undefined) state.push('ไม่ทราบเวลารายงาน');
    else if (morning(item.reportedAt)) state.push(`รายงานเมื่อ ${bangkokClock(item.reportedAt)} น. · ยังไม่มีอัปเดตรอบเย็น`);
  }
  lines.push(`  ${state.join(' · ')}`);
  if (item.blocker) lines.push(`  ${item.incident ? 'ผลกระทบ' : 'ปัญหา'} · ${plain(item.blocker)}`);
  if (item.remaining || evening || item.planDay > summary.day) {
    const next = item.planDay > summary.day ? `ทำต่อ ${date(item.planDay)}` : 'ขั้นต่อไป';
    lines.push(`  ${next} · ${plain(item.remaining) || 'รอยืนยัน'}`);
  }
  if (item.help) {
    const helper = item.helper
      ? `${plain(item.helper.name)} รับช่วยแล้ว`
      : item.target
        ? `รอ ${plain(item.target.name)} ตอบรับ`
        : 'รอคนช่วย';
    lines.push(`  ${helper} · ${plain(item.help)}`);
  }
  if (item.handoff) lines.push(`  รอ ${plain(item.handoff.target.name)} รับช่วงต่อ · ${plain(item.handoff.note)}`);
  return lines;
}

interface PersonReport {
  name: string;
  items: WorkItem[];
  speech: MeetChat[];
  note?: RoundNote;
  blocker?: string;
}

// Use keywords only to select excerpts. Do not infer task status or turn a question into a decision.
const topics = [
  /ติดปัญหา|ติดที่|ปัญหา|ยังไม่ได้|ทำไม่ได้|ไม่ผ่าน|ต้องรอ|รอ(?:สิทธิ์|ข้อมูล|อนุมัติ)|ขอช่วย|บล็อก|\b(?:blocked|blocker|waiting)\b/i,
  /ตกลง|ข้อสรุป|ตัดสินใจ|ยืนยัน|อนุมัติ|มอบหมาย|\b(?:agreed|decided|approved)\b/i,
  /แผน|จะทำ|จะส่ง|ทำต่อ|ต่อไป|พรุ่งนี้|กำหนด|ภายใน|\b(?:plan|next|tomorrow|deadline)\b/i,
  /งาน|เสร็จ|เรียบร้อย|อัปเดต|แก้|ตรวจ|ทดสอบ|กำลังทำ|ส่งแล้ว|\b(?:done|fixed|review|deploy|testing)\b/i,
];
const fillers = /ครับผม|ครับ|ค่ะ|คะ|อืม+|เอ่อ+|อ่า+|อ๋อ|โอเค|สวัสดี|ฮัลโหล|ได้ยินไหม|ขอบคุณ|รับทราบ|okay|ok|hello|thanks/gu;

function excerpt(text: string, focus: number) {
  const limit = 180;
  if (text.length <= limit) return text;
  // Keep context before a keyword (including negation) and avoid cutting Thai marks or emoji in half.
  const start = Math.max(0, Math.min(focus - 70, text.length - limit));
  const segments = new Intl.Segmenter('th').segment(text);
  const from = segments.containing(start)!.index;
  const to = segments.containing(start + limit)?.index ?? text.length;
  return `${from ? '…' : ''}${text.slice(from, to).trim()}${to < text.length ? '…' : ''}`;
}

/** Filter and deduplicate text independently for each speaker before numeric ranking. */
function candidates(speech: MeetChat[]) {
  if (!speech.length) return [];
  const seen = new Set<string>();
  const choices: Highlight[] = [];
  for (const clip of speech) {
    const text = plain(clip.text);
    const key = text
      .normalize()
      .toLowerCase()
      .replace(/\s+|[.,!…]+$/gu, '')
      .replace(/(?:ครับผม|ครับ|ค่ะ|คะ)$/u, '');
    if (seen.has(key) || /^(?:ได้|ใช่|ลองไมค์|ทดสอบไมค์|hi|yes|yeah|thankyou)$/u.test(key)) continue;
    if (!/[\p{L}\p{N}]/u.test(key.replace(fillers, ''))) continue;
    seen.add(key);
    const topic = topics.findIndex((pattern) => pattern.test(text));
    choices.push({ at: clip.at, text, topic });
  }
  return choices;
}

function grouped(speech: MeetChat[]) {
  const groups = new Map<string, MeetChat[]>();
  for (const clip of speech) {
    const rows = groups.get(clip.uid) ?? [];
    rows.push(clip);
    groups.set(clip.uid, rows);
  }
  return groups;
}

/** Only call for an explicit preview. The service receives no display names or account identifiers. */
export function assistDraft(service: Pick<Fetcher, 'fetch'> | undefined, speech: MeetChat[]) {
  const rows = Array.from(grouped(speech), ([uid, clips]) => candidates(clips).map((clip) => ({ uid, ...clip })));
  return assist(service, rows.flat());
}

const labels = {
  work: 'สิ่งที่พูดถึง',
  done: 'แจ้งว่าทำสำเร็จ',
  pending: 'งานค้างหรือปัญหา',
  next: 'แผนต่อไป',
  help: 'ขอความช่วยเหลือ',
};

function highlights(picked: Highlight[]) {
  return picked.map(
    ({ at, text, topic }) =>
      `จากเสียง ${bangkokClock(at)} น. · ${excerpt(text, topic < 0 ? 0 : text.search(topics[topic]!))}`,
  );
}

/** Editable preview. The caller supplies work and speech from the configured meeting room only. */
export function standupDraft(
  summary: Round,
  updates: Update[],
  items: WorkItem[],
  speech: MeetChat[],
  points?: Selection,
) {
  const { day, startedAt, endedAt } = summary;
  const evening = !morning(startedAt);
  const endDate = dayKey(endedAt);
  const end = `${endDate === day ? '' : `${date(endDate)} `}${bangkokClock(endedAt)}`;
  const header = `สรุปสแตนด์อัปรอบ${evening ? 'เย็น' : 'เช้า'} · ${date(day)} · ${bangkokClock(startedAt)}–${end} น. (เวลาไทย)`;
  const lines: string[] = [];
  const { notes, confirmed, count } = reportRound(updates, items, day, endedAt);
  if (items.length) {
    lines.push(`ปิดแล้ว ${count} งาน · ยังไม่ปิด ${items.length - count} งาน`);
  }

  if (points?.size) lines.push('AI คัดประเด็นจากเสียง · ตรวจคำพูดกับผู้พูดอีกครั้ง สถานะปิดงานอ้างอิงจากรายการงาน');

  // Preserve turn order. Include people who wrote an update or own work even if they missed the meeting.
  const people = new Map<string, PersonReport>();
  function person({ uid, name }: MeetPerson) {
    let report = people.get(uid);
    if (!report) {
      report = { name, items: [], speech: [] };
      people.set(uid, report);
    }
    return report;
  }
  for (const turn of summary.turns) person(turn);
  for (const clip of clipsInRound(speech, startedAt, endedAt)) person(clip).speech.push(clip);
  for (const note of notes) person(note.first).note = note;
  for (const blocker of summary.blockers) person(blocker).blocker = blocker.text;
  for (const item of items) person(item.owner).items.push(item);

  let speakers = 0;
  let clips = 0;
  const selected = highlightGroups(Array.from(people.values(), (row) => candidates(row.speech)));
  let index = 0;
  for (const [uid, row] of people) {
    const u = row.note?.latest;
    const picked = selected[index++]!;
    const evidence = points?.get(uid);
    const quotes = evidence
      ? [...evidence]
          .sort((a, b) => a.at - b.at)
          .map(
            ({ at, text, kind, focus }) =>
              `  ${labels[kind]} · จากเสียง ${bangkokClock(at)} น. · ${excerpt(text, focus ?? 0)}`,
          )
      : highlights(picked);
    if (!u && !row.blocker && !row.items.length && !quotes.length) continue;
    if (lines.length) lines.push('');
    lines.push(plain(row.name));
    if (quotes.length) {
      speakers++;
      clips += evidence ? new Set(evidence.map((p) => p.clip)).size : quotes.length;
      if (!points) lines.push(...quotes);
    }
    if (u) {
      const stale = evening && row.note?.morning;
      if (stale) {
        const label = row.note?.allClosed ? 'ดูผลปิดงานด้านล่าง' : 'ยังไม่มีอัปเดตรอบเย็นในแบบฟอร์มสแตนด์อัป';
        lines.push(`อัปเดตช่วงเช้า ${bangkokClock(u.at)} น. · ${label}`);
      } else lines.push(`อัปเดต ${bangkokClock(u.at)} น.`);
      if (u.yesterday) lines.push(`  แจ้งว่าทำแล้ว · ${plain(u.yesterday)}`);
      if (u.today) lines.push(`  แผนวันนี้ · ${plain(u.today)}`);
      if (u.blockers) lines.push(`  ${stale ? 'ปัญหาที่แจ้งช่วงเช้า' : 'ติดอยู่'} · ${plain(u.blockers)}`);
    } else if (row.blocker) lines.push(`ปัญหาที่แจ้งไว้ · ${plain(row.blocker)}`);
    for (const item of row.items) lines.push(...taskLines(item, summary, evening, confirmed.has(item)));
    if (points && quotes.length) {
      lines.push(...quotes);
      if (!row.items.length) lines.push('  ผลที่แจ้งด้วยเสียงยังไม่ได้ตรวจยืนยัน');
    }
  }
  return { header, text: lines.join('\n'), speakers, clips };
}

/** A general meeting has no Daily roster. Only include tasks created within the selected window.
 * The checkbox is its current value, not a historical completion event. */
export function meetingDraft(
  startedAt: number,
  endedAt: number,
  speech: MeetChat[],
  todos: Item[],
  points?: Selection,
) {
  const day = dayKey(startedAt);
  const round = { day, startedAt, endedAt, turns: [], blockers: [] };
  const draft = standupDraft(round, [], [], speech, points);
  const end = dayKey(endedAt);
  const until = `${day === end ? '' : `${date(end)} `}${bangkokClock(endedAt)}`;
  const header = `สรุปการประชุม · ${date(day)} · ${bangkokClock(startedAt)}–${until} น. (เวลาไทย)`;
  const tasks = todos
    .filter((t) => t.at >= startedAt && t.at < endedAt)
    .map((t) => {
      const owner = plain(t.who) || 'ยังไม่ระบุผู้รับผิดชอบ';
      return `• ${owner} · ${plain(t.text)} · ${t.done ? 'ทำแล้ว' : 'ยังไม่เสร็จ'} · เพิ่มเมื่อ ${bangkokClock(t.at)} น.`;
    });
  const list = tasks.length ? ['งานที่เพิ่มในที่ประชุม (สถานะปัจจุบัน)', ...tasks].join('\n') : '';
  return { ...draft, header, text: [list, draft.text].filter(Boolean).join('\n\n') };
}
