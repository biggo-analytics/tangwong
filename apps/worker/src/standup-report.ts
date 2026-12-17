import {
  bangkokClock,
  dayKey,
  type MeetPerson,
  type Summary,
  thaiDay,
  type Update,
  type WorkItem,
} from '@tangwong/meeting';

const date = (day: string) => `${thaiDay(day)} ${day.slice(0, 4)}`;
const morning = (at: number) => bangkokClock(at) < '12:00';
// Keep user-entered text on its own line, including pasted multi-line standup drafts.
const plain = (value: string) => value.replace(/\s+/gu, ' ').trim();

function closed(item: WorkItem, summary: Summary): item is WorkItem & { closedAt: number } {
  return (
    item.status === 'done' &&
    item.closedAt !== undefined &&
    Number.isFinite(item.closedAt) &&
    item.closedAt <= summary.endedAt &&
    dayKey(item.closedAt) === summary.day
  );
}

function taskLines(item: WorkItem, summary: Summary, evening: boolean) {
  const time = item.dueTime ? ` ${item.dueTime} น.` : '';
  const due = item.due ? `กำหนดส่ง ${date(item.due)}${time}` : 'ยังไม่ระบุกำหนดส่ง';
  const title = `• ${item.incident ? 'เหตุขัดข้อง · ' : ''}${plain(item.title)} · ${due}`;
  if (closed(item, summary)) {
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
  update?: Update;
  blocker?: string;
}

/** One completed standup and the caller's room-scoped open work plus today's closures. */
export function standupReport(summary: Summary, updates: Update[], items: WorkItem[]): string {
  const { day, startedAt, endedAt } = summary;
  const evening = !morning(startedAt);
  const endDate = dayKey(endedAt);
  const end = `${endDate === day ? '' : `${date(endDate)} `}${bangkokClock(endedAt)}`;
  const lines = [
    `สรุปสแตนด์อัปรอบ${evening ? 'เย็น' : 'เช้า'} · ${date(day)} · ${bangkokClock(startedAt)}–${end} น. (เวลาไทย)`,
  ];
  if (items.length) {
    const count = items.filter((item) => closed(item, summary)).length;
    lines.push(`ปิดแล้ว ${count} งาน · ยังไม่ปิด ${items.length - count} งาน`);
  }

  // Preserve turn order. Include people who wrote an update or own work even if they missed the meeting.
  const people = new Map<string, PersonReport>();
  function person({ uid, name }: MeetPerson) {
    let report = people.get(uid);
    if (!report) {
      report = { name, items: [] };
      people.set(uid, report);
    }
    return report;
  }
  for (const turn of summary.turns) person(turn);
  for (const update of updates) {
    if (update.day !== day || update.at > endedAt) continue;
    const row = person(update);
    if (!row.update || row.update.at < update.at) row.update = update;
  }
  for (const blocker of summary.blockers) person(blocker).blocker = blocker.text;
  for (const item of items) person(item.owner).items.push(item);

  for (const row of people.values()) {
    lines.push('', plain(row.name));
    const u = row.update;
    if (u) {
      const stale = evening && morning(u.at);
      if (stale) {
        const allClosed = row.items.length && row.items.every((item) => closed(item, summary));
        const label = allClosed ? 'ดูผลปิดงานด้านล่าง' : 'ยังไม่มีอัปเดตรอบเย็นในแบบฟอร์มสแตนด์อัป';
        lines.push(`อัปเดตช่วงเช้า ${bangkokClock(u.at)} น. · ${label}`);
      } else lines.push(`อัปเดต ${bangkokClock(u.at)} น.`);
      if (u.yesterday) lines.push(`  แจ้งว่าทำแล้ว · ${plain(u.yesterday)}`);
      if (u.today) lines.push(`  แผนวันนี้ · ${plain(u.today)}`);
      if (u.blockers) lines.push(`  ${stale ? 'ปัญหาที่แจ้งช่วงเช้า' : 'ติดอยู่'} · ${plain(u.blockers)}`);
    } else if (row.blocker) lines.push(`ปัญหาที่แจ้งไว้ · ${plain(row.blocker)}`);
    else if (!row.items.length) lines.push('ยังไม่มีอัปเดตวันนี้');
    for (const item of row.items) lines.push(...taskLines(item, summary, evening));
  }
  if (!people.size) lines.push('ยังไม่มีรายการงานหรืออัปเดตวันนี้');
  return lines.join('\n');
}
