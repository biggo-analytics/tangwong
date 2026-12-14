import { type RulesFormProps, Seg } from '../kit';

interface MatchRules {
  target: number;
  turnSeconds: number;
}

export const matchLines = (r: MatchRules): [string, string][] => [
  ['ชนะแมตช์', `ชนะก่อน ${r.target} กระดาน`],
  ['เวลาต่อตา', `${r.turnSeconds} วินาที`],
];

export const matchSummary = (r: MatchRules) => `ชนะก่อน ${r.target} กระดาน · ไม่ใช้ชิป`;

export function MatchFields({
  r,
  set,
  times = [30, 60, 120, 180],
  timeoutHint = 'หมดเวลาแล้วระบบเดินให้ด้วยตาแรกที่เดินได้',
}: RulesFormProps<MatchRules> & { times?: readonly number[]; timeoutHint?: string }) {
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
        hint={timeoutHint}
        value={r.turnSeconds}
        options={times}
        label={(v) => `${v} วิ`}
        onChange={(v) => set({ turnSeconds: v })}
      />
    </>
  );
}
