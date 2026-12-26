import type { HosRules } from '@tangwong/games';
import { MatchFields, matchLines, matchSummary } from '../board/MatchFields';
import type { RulesFormProps } from '../kit';

export const hosLines = (r: HosRules): [string, string][] => [
  ...matchLines(r),
  ['ใครเดินก่อน', 'ขาวเดินก่อนในกระดานแรก แล้วสลับกันเริ่มทุกกระดาน'],
  ['เสมอ', 'เดินครบ 30 ตาติดโดยไม่มีใครกินหรือเดินหมากธรรมดา'],
];

export const hosSummary = matchSummary;

/** The settings form, and the short rules of Thai checkers for anyone who has not played. */
export function HosForm({ r, set }: RulesFormProps<HosRules>) {
  return (
    <>
      <MatchFields r={r} set={set} times={[15, 30, 45, 90, 180, 300]} unlimited />
      <details class="h-help">
        <summary>กติกาหมากฮอสไทยย่อ</summary>
        <ul>
          <li>กระดาน 8×8 ตั้งหมากคนละ 8 ตัวบนช่องเข้มสองแถวแรก เล่นเฉพาะช่องเข้ม ขาวเริ่มก่อนแล้วผลัดกันเริ่ม</li>
          <li>หมากธรรมดาเดินเฉียงไปข้างหน้า 1 ช่อง กินไปข้างหน้าโดยกระโดดข้ามหมากคู่แข่งลงช่องว่างถัดไป</li>
          <li>ถึงแถวสุดท้ายของอีกฝั่งจะเป็น “ฮอส” (รูปหอมงกุฎ) และจบตาทันที</li>
          <li>ฮอสเดินเฉียงได้ไกลทั้งหน้าและหลัง เวลากินให้ข้ามหมากคู่แข่ง 1 ตัว แล้วลงช่องถัดไปทันที</li>
          <li>กินได้ต้องกิน เลือกทางได้แต่ต้องกินต่อจนสุดทาง หมากที่ถูกกินจะออกจากกระดานเมื่อจบตา</li>
          <li>ชนะเมื่ออีกฝ่ายไม่มีหมากหรือไม่มีทางเดิน</li>
          <li>เสมอเมื่อเดินแต่ฮอสโดยไม่กิน 30 ตาติดกัน</li>
        </ul>
      </details>
    </>
  );
}
