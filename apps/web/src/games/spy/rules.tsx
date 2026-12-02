import type { SpyRules } from '@tangwong/games';
import { type RulesFormProps, Seg } from '../kit';

export const spyLines = (r: SpyRules): [string, string][] => [
  ['สถานที่ในรอบ', r.locations === 40 ? 'ทั้งหมด (40 แห่ง)' : `${r.locations} แห่ง`],
  ['เวลาต่อรอบ', `${r.minutes} นาที`],
];

export const spySummary = (r: SpyRules) =>
  `${r.locations === 40 ? 'ทุกสถานที่' : `${r.locations} สถานที่`} · ${r.minutes} นาที · ไม่ใช้ชิป`;

/** The whole settings form: two choices, nothing folded away (players can also change them before each round). */
export function SpyForm({ r, set }: RulesFormProps<SpyRules>) {
  return (
    <>
      <Seg
        legend="สถานที่ในรอบ"
        hint="สุ่มจากคลัง 40 แห่งทุกรอบ น้อยลงสายลับเดาง่ายขึ้น"
        value={r.locations}
        options={[20, 30, 40]}
        label={(v) => (v === 40 ? 'ทั้งหมด (40)' : String(v))}
        onChange={(v) => set({ locations: v })}
      />
      <Seg
        legend="เวลาต่อรอบ"
        hint="หมดเวลาแล้วโหวตหาสายลับ"
        value={r.minutes}
        options={[5, 8, 10, 12]}
        label={(v) => `${v} นาที`}
        onChange={(v) => set({ minutes: v })}
      />
    </>
  );
}
