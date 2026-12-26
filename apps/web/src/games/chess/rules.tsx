import { CHESS_PAIRS, type ChessPair, type ChessRules } from '@tangwong/games';
import { MatchFields, matchLines, matchSummary } from '../board/MatchFields';
import { type RulesFormProps, Seg } from '../kit';
import { PAIR_SETS, SET_NAME } from './art';

/** "ขาว–น้ำเงิน": the side that moves first, then the other. */
export const pairLabel = (pair: ChessPair) => `${SET_NAME[PAIR_SETS[pair][0]]}–${SET_NAME[PAIR_SETS[pair][1]]}`;

export const chessLines = (r: ChessRules): [string, string][] => [
  ...matchLines(r),
  ['สีหมาก', pairLabel(r.pieces)],
  ['ใครเดินก่อน', 'ฝ่ายขาวเดินก่อน สลับสีกันทุกกระดาน'],
  ['เสมอ', 'ตกลงเสมอ อับ ไม่มีการกินหรือเดินเบี้ย 50 ตา ตำแหน่งซ้ำ 3 ครั้ง หรือหมากไม่พอรุกจน'],
];

export const chessSummary = matchSummary;

/** The settings form, and the short rules of chess for anyone who has not played. */
export function ChessForm({ r, set }: RulesFormProps<ChessRules>) {
  return (
    <>
      <MatchFields r={r} set={set} />
      <Seg
        legend="สีหมาก"
        hint="ตัวแรกคือฝ่ายที่เดินก่อน"
        value={r.pieces}
        options={CHESS_PAIRS}
        label={pairLabel}
        onChange={(v) => set({ pieces: v })}
      />
      <details class="h-help">
        <summary>กติกาหมากรุกสากลย่อ</summary>
        <ul>
          <li>กระดาน 8×8 คนละ 16 ตัว ขาวเดินก่อน สลับสีทุกกระดาน ชนะเมื่อรุกจน (ราชาถูกรุกและแก้ไม่ได้)</li>
          <li>ราชาเดินรอบตัว 1 ช่อง · ราชินีเดินทุกทิศ · เรือเดินตรง · บิชอปเดินเฉียง · ม้ากระโดดรูปตัว L</li>
          <li>เบี้ยเดินหน้า 1 ช่อง ตาแรกเดินได้ 2 ช่อง กินเฉียงไปข้างหน้า</li>
          <li>เข้าป้อมได้ถ้าราชาและเรือยังไม่เคยขยับ ช่องระหว่างกันว่าง ราชาต้องไม่ถูกรุกก่อน ระหว่าง และหลังเดิน</li>
          <li>อ็องปาซองต์ ถ้าเบี้ยคู่แข่งเดิน 2 ช่องมาข้างเบี้ยเรา เรากินเฉียงผ่านได้ในตาถัดไปเท่านั้น</li>
          <li>เบี้ยถึงแถวสุดท้ายเลื่อนขั้นเป็นราชินี เรือ บิชอป หรือม้า</li>
          <li>เสมอเมื่ออับ (เดินไม่ได้แต่ไม่ถูกรุก) ไม่มีการกินหรือเดินเบี้ย 50 ตา ตำแหน่งซ้ำ 3 ครั้ง หมากไม่พอรุกจน หรือตกลงเสมอ</li>
          <li class="h-credit">ตัวหมาก: ภาพโดย Rangersimi / DrSmev (r/PixelArt)</li>
        </ul>
      </details>
    </>
  );
}
