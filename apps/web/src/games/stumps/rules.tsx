import type { StumpsRules } from '@tangwong/games';
import { type RulesFormProps, Seg } from '../kit';

const secondsText = (s: number) => (s === 0 ? 'ไม่จำกัดเวลา' : `${s} วินาที`);

export const stumpsLines = (r: StumpsRules): [string, string][] => [['เวลาเลือกต่อรอบ', secondsText(r.seconds)]];

export const stumpsSummary = (r: StumpsRules) => `${secondsText(r.seconds)} · ไม่ใช้ชิป`;

/** The whole settings form: the time to choose each round (the table picks at random when it runs out). */
export function StumpsForm({ r, set }: RulesFormProps<StumpsRules>) {
  return (
    <Seg
      legend="เวลาเลือกต่อรอบ"
      hint="หมดเวลาแล้วระบบสุ่มให้คนที่ยังไม่เลือก"
      value={r.seconds}
      options={[10, 15, 30, 0]}
      label={secondsText}
      onChange={(v) => set({ seconds: v })}
    />
  );
}
