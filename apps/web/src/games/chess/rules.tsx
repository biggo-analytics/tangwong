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
  ['เสมอ', 'เสนอเสมอ อับ เดิน 50 ตาไม่กินไม่เดินเบี้ย ตาซ้ำสามครั้ง หรือหมากไม่พอรุกจน'],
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
          <li>กระดาน 8×8 คนละ 16 ตัว ฝ่ายขาวเดินก่อน แล้วสลับสีกันทุกกระดาน ชนะเมื่อรุกจน (ราชาถูกรุกและไม่มีทางหนี)</li>
          <li>
            ราชาเดินรอบตัวหนึ่งช่อง ราชินีเดินได้ทุกทิศ เรือเดินตรง บิชอปเดินเฉียง ม้ากระโดดรูปตัว L เบี้ยเดินหน้าหนึ่งช่อง (ตาแรกสองช่องได้)
            กินเฉียงหน้า
          </li>
          <li>เข้าป้อม: ราชากับเรือที่ยังไม่เคยขยับ ช่องระหว่างว่าง และราชาไม่ถูกรุกทั้งก่อน ระหว่าง และหลังเดิน</li>
          <li>อ็องปาซองต์: เบี้ยที่เพิ่งเดินสองช่องข้างเบี้ยของเรา กินเฉียงผ่านไปได้ในตาถัดไปเท่านั้น</li>
          <li>เบี้ยถึงแถวสุดท้ายเลื่อนขั้นเป็นราชินี เรือ บิชอป หรือม้า</li>
          <li>
            เสมอเมื่อ: อับ (ไม่มีทางเดินแต่ไม่ถูกรุก) เดิน 50 ตาไม่มีใครกินหรือเดินเบี้ย ตำแหน่งเดิมซ้ำสามครั้ง หมากไม่พอรุกจน หรือสองฝ่ายตกลงเสมอ
          </li>
          <li class="h-credit">ตัวหมาก: ภาพโดย Rangersimi / DrSmev (r/PixelArt)</li>
        </ul>
      </details>
    </>
  );
}
