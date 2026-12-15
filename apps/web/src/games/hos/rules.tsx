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
      <MatchFields r={r} set={set} times={[15, 30, 45, 90, 180, 300]} unlimited custom />
      <details class="h-help">
        <summary>กติกาหมากฮอสไทยย่อ</summary>
        <ul>
          <li>กระดาน 8×8 เล่นบนช่องสีเข้ม แต่ละฝ่ายมีหมาก 8 ตัวบนสองแถวแรก ขาวเดินก่อนในกระดานแรก แล้วสลับกันเริ่ม</li>
          <li>หมากธรรมดาเดินเฉียงไปข้างหน้าทีละช่อง ห้ามถอย และกินได้เฉพาะข้างหน้า (กระโดดข้ามหมากอีกฝ่ายลงช่องว่างถัดไป)</li>
          <li>หมากที่ถึงแถวสุดท้ายของอีกฝั่งเป็น "ฮอส" (รูปหอมงกุฎ) และตานั้นจบทันที</li>
          <li>ฮอสเดินเฉียงได้ไกลกี่ช่องก็ได้ ทั้งหน้าและหลัง กินโดยข้ามหมากอีกฝ่ายหนึ่งตัว และต้องลงช่องที่อยู่ถัดจากหมากตัวนั้นทันที</li>
          <li>บังคับกิน: ถ้ากินได้ต้องกิน เลือกได้ว่าจะกินทางไหน และถ้ากินต่อได้ต้องกินต่อจนสุดทาง หมากที่ถูกกินจะออกจากกระดานเมื่อจบตา</li>
          <li>ชนะเมื่ออีกฝ่ายไม่มีหมากหรือไม่มีทางเดิน</li>
          <li>เสมอเมื่อเดินครบ 30 ตาติดโดยไม่มีใครกินและไม่มีใครเดินหมากธรรมดา (ฮอสเดินอย่างเดียว)</li>
        </ul>
      </details>
    </>
  );
}
