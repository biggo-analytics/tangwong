import { CHAT_TEXT_MAX, type MeetChat } from '@tangwong/meeting';

const DIAGRAM = '[แผนผัง] ';
const GUIDE = '[คู่มือ] ';
export const MAX_STEPS = 30;
const clean = (line: string) => line.replace(/\p{Cc}/gu, ' ').trim();

/** Spoken connectors are hints. After splitting, a member can join or rewrite any line. */
export function steps(text: string, spoken = false) {
  const lines = spoken
    ? text.replace(
        /(?:หลัง)?จากนั้น|ถัดไป|ต่อด้วย|ขั้นต่อไป|สุดท้าย|ถึงจะ|แล้ว(?:ค่อย|ก็|จึง)|แล้ว(?=\s|กด|เลือก|เปิด|ปิด)|\bthen\b/gi,
        '\n',
      )
    : text;
  return lines
    .split(/\n|→|->/)
    .map(clean)
    .filter(Boolean);
}

/** Room chat accepts a single line. Keep both formats readable on older clients. */
export function shareSteps(lines: string[], guide: boolean) {
  return guide ? GUIDE + lines.map((line, i) => `${i + 1}) ${line}`).join(' · ') : DIAGRAM + lines.join(' → ');
}

export function diagram(text: string) {
  if (!text.startsWith(DIAGRAM) || text.length > CHAT_TEXT_MAX) return null;
  const lines = text.slice(DIAGRAM.length).split(' → ').map(clean);
  return lines.length >= 2 && lines.length <= MAX_STEPS && lines.every(Boolean) ? lines : null;
}

/** Group only loaded, recent messages. Always show the original text and identify the writer. */
export function recap(messages: MeetChat[], since: number) {
  const groups: Record<string, MeetChat[]> = {};
  for (const m of messages.slice(-40)) {
    if (m.at < since) continue;
    const label =
      m.text.startsWith(GUIDE) || diagram(m.text)
        ? 'แผนผังและคู่มือ'
        : /[?？]|ไหม|หรือเปล่า|เมื่อไร|เมื่อไหร่|อย่างไร|ยังไง|ไหน|กี่โมง/.test(m.text)
          ? 'คำถาม'
          : /^(มติ|ตกลง|สรุป|ตัดสินใจ|ยืนยัน)/.test(m.text)
            ? 'ข้อความที่อาจเป็นข้อสรุป'
            : 'บทสนทนา';
    groups[label] ??= [];
    groups[label].push(m);
  }
  return Object.entries(groups);
}
