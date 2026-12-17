import { bangkokClock, dayKey, thaiDay, type WorkEvent, type WorkItem } from '@tangwong/meeting';

export const statusName = { planned: 'วางแผนแล้ว', working: 'กำลังทำ', blocked: 'ติดปัญหา', done: 'เสร็จแล้ว' };
const labels = {
  create: 'แผนเช้า',
  report: 'อัปเดตรอบเย็น',
  ask: 'ขอคนช่วย',
  accept: 'รับช่วย',
  release: 'ถอนตัวจากการช่วย',
  cancel: 'ปิดคำขอช่วย',
  carry: 'ทำต่อพรุ่งนี้',
  reopen: 'เปิดงานอีกครั้ง',
  handoff: 'ส่งต่องานก่อนลา',
  takeover: 'รับช่วงต่อ',
  decline: 'ปฏิเสธการรับช่วง',
  withdraw: 'ถอนการส่งต่อ',
  remove: 'ลบงาน',
};
export const when = (at: number) => `${thaiDay(dayKey(at))} ${bangkokClock(at)}`;
export const dueLabel = (item: WorkItem) =>
  item.due
    ? `ส่ง ${thaiDay(item.due)} ${item.due.slice(0, 4)}${item.dueTime ? ` ${item.dueTime} น.` : ''}`
    : 'รอยืนยันกำหนดส่ง';

export const pendingEvening = (i: WorkItem, today: string) =>
  !i.closedAt && (i.reportDay !== today || !i.reportedAt || bangkokClock(i.reportedAt) < '12:00');
export function eventLine({ kind, at, by, item: i }: WorkEvent) {
  const action =
    i.incident && kind === 'create' ? 'เปิดเหตุ' : i.incident && kind === 'report' ? 'บันทึกเหตุ' : labels[kind];
  const parts = [when(at), by.name, action];
  if (kind === 'create') parts.push(i.title);
  if (kind === 'report') parts.push(statusName[i.status], i.result, i.remaining && `เหลือ ${i.remaining}`);
  if (kind === 'create' || kind === 'report')
    parts.push(i.blocker && (i.incident ? 'ผลกระทบ ' : 'ติด ') + i.blocker, dueLabel(i));
  if (kind === 'ask') parts.push(i.target?.name ?? 'ทุกคน', i.help);
  if (kind === 'carry') parts.push(thaiDay(i.planDay));
  if (kind === 'handoff' && i.handoff) parts.push(i.handoff.target.name, i.handoff.note);
  return parts.filter(Boolean).join(' · ');
}
export function incidentDraft(i: WorkItem, events: WorkEvent[]) {
  return [
    `รายงานเหตุขัดข้อง · ${i.title}`,
    `ผู้รับผิดชอบ · ${i.owner.name} · ${statusName[i.status]}`,
    `เริ่มแจ้ง · ${when(i.createdAt)}`,
    `ผลกระทบเบื้องต้น · ${events[0]?.item.blocker || 'รอยืนยัน'}`,
    '',
    'ลำดับเหตุการณ์ที่บันทึกไว้',
    ...events.map(eventLine),
    '',
    `ผลล่าสุด · ${i.result || 'รอยืนยัน'}`,
    i.closedAt ? `ปิดเหตุ · ${when(i.closedAt)}` : `ขั้นต่อไป · ${i.remaining || 'รอยืนยัน'}`,
    'สาเหตุที่ยืนยันแล้ว · ',
    'แนวทางป้องกันซ้ำ · ',
  ].join('\n');
}
export function workBrief(items: WorkItem[], today: string) {
  const lines = items.map((i) =>
    [
      i.owner.name,
      i.title,
      dueLabel(i),
      statusName[i.status],
      i.closedAt && `ปิดงาน ${when(i.closedAt)} น.`,
      !i.closedAt && i.reportDay !== today && 'ยังไม่อัปเดตวันนี้',
      i.result,
      i.remaining && `เหลือ ${i.remaining}`,
      i.blocker && `ติด ${i.blocker}`,
      i.help && `${i.helper?.name ? `${i.helper.name} รับช่วย` : `รอ ${i.target?.name ?? 'คนช่วย'}`} · ${i.help}`,
      i.handoff && `รอ ${i.handoff.target.name} รับช่วง`,
      !i.closedAt && i.planDay > today && `ทำต่อ ${thaiDay(i.planDay)}`,
    ]
      .filter(Boolean)
      .join(' · '),
  );
  return [`สรุปงาน ${thaiDay(today)}`, ...lines].join('\n');
}
/** Interpret explicit Thai date and question words locally. No guesses about unrecorded resolutions. */
export function workQuery(text: string, today: string) {
  const previous = /เดือนก่อน|เดือนที่แล้ว/.test(text);
  const month = previous
    ? new Date(Date.parse(`${today.slice(0, 7)}-01`) - 1).toISOString().slice(0, 7)
    : text.includes('เดือนนี้')
      ? today.slice(0, 7)
      : undefined;
  const q = text
    .replace(
      /เดือนก่อน|เดือนที่แล้ว|เดือนนี้|(?:เรา)?เคย(?:เจอ|พบ)(?:ปัญหา(?:นี้)?)?|ปัญหานี้|(?:หรือเปล่า|ไหม|มั้ย)|ใคร(?:เป็นคน)?แก้(?:ให้)?|(?:และ)?(?:แก้(?:ไข)?)?(?:อย่างไร|ยังไง)|[?？]/gu,
      ' ',
    )
    .trim()
    .replace(/\s+/g, ' ');
  return { q, month };
}
