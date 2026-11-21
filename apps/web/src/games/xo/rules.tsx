import type { XoRules } from '@tangwong/games';
import { type RulesFormProps, Seg } from '../kit';

export const xoLines = (r: XoRules): [string, string][] => [
  ['ชนะแมตช์', `ชนะก่อน ${r.target} กระดาน`],
  ['เวลาต่อตา', `${r.turnSeconds} วินาที`],
];

export const xoSummary = (r: XoRules) => `ชนะก่อน ${r.target} กระดาน · ไม่ใช้ชิป`;

/** The whole settings form: two choices, nothing folded away. */
export function XoForm({ r, set }: RulesFormProps<XoRules>) {
  return (
    <>
      <Seg
        legend="ชนะแมตช์"
        hint="ใครชนะครบก่อนได้แมตช์"
        value={r.target}
        options={[1, 2, 3, 5]}
        label={(v) => (v === 1 ? 'กระดานเดียว' : `${v} กระดาน`)}
        onChange={(v) => set({ target: v })}
      />
      <Seg
        legend="เวลาต่อตา"
        hint="หมดเวลาแล้วระบบลงช่องว่างแรกให้"
        value={r.turnSeconds}
        options={[10, 15, 30, 60]}
        label={(v) => `${v} วิ`}
        onChange={(v) => set({ turnSeconds: v })}
      />
    </>
  );
}
