/** "เตือนฉันทีหลัง": the times offered, on the Thai clock like the rest of the house. */
import { REMIND_MAX_AHEAD_MS } from '@tangwong/protocol';

const OFFSET = 7 * 3_600_000;
const DAY = 86_400_000;
/** `hour`:00 in Thailand, `days` after the Thai day of `now`. */
const thaiHour = (now: number, days: number, hour: number) =>
  Math.floor((now + OFFSET) / DAY) * DAY + days * DAY + hour * 3_600_000 - OFFSET;

export function remindChoices(now: number): { label: string; at: number }[] {
  const afternoon = thaiHour(now, 0, 14);
  return [
    { label: 'อีก 20 นาที', at: now + 20 * 60_000 },
    { label: 'อีก 1 ชั่วโมง', at: now + 3_600_000 },
    ...(afternoon > now ? [{ label: 'บ่ายนี้ 14:00', at: afternoon }] : []),
    { label: 'พรุ่งนี้ 09:00', at: thaiHour(now, 1, 9) },
  ];
}

/** The value of a `datetime-local` field showing Thai time. */
export const thaiInput = (at: number) => new Date(at + OFFSET).toISOString().slice(0, 16);

/** What a `datetime-local` value means, or why it cannot be used. */
export function customRemind(value: string, now: number): number | string {
  const at = Date.parse(`${value}+07:00`);
  if (!Number.isFinite(at)) return 'เลือกวันและเวลา';
  if (at <= now) return 'เลือกเวลาที่ยังมาไม่ถึง';
  if (at > now + REMIND_MAX_AHEAD_MS) return 'ตั้งล่วงหน้าได้ไม่เกิน 30 วัน';
  return at;
}
