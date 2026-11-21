import { type DummyRules, parseDummyRules } from '@tangwong/games';
import { fmt, type RulesFormProps, Seg, Stepper, Toggle } from '../kit';

export const DUMMY_DEFAULTS: DummyRules = parseDummyRules({});

export function dummyLines(r: DummyRules): [string, string][] {
  return [
    ['เล่นถึง', `${fmt(r.target)} แต้ม`],
    ['ที่นั่ง', `${r.maxSeats} ที่`],
    ['เวลาคิดต่อตา', `${r.turnSeconds} วินาที`],
    ['ลงไพ่ก่อนเกิด', r.meldBeforeBorn ? 'ได้' : 'ไม่ได้ (ต้องเกิดก่อน)'],
    ['โบนัสน็อค', `${r.knockBonus} แต้ม`],
    ['โบนัสหัว', `${r.headBonus} แต้ม`],
    ['ค่าปรับ', `${r.penalty} แต้ม`],
  ];
}

export function DummyForm({ r, set }: RulesFormProps<DummyRules>) {
  const points = (v: number) => (v === 0 ? 'ไม่มี' : `${v}`);
  return (
    <>
      <Stepper label="ที่นั่ง" unit="ที่" value={r.maxSeats} min={2} max={4} onChange={(v) => set({ maxSeats: v })} />
      <Seg
        legend="เล่นถึง"
        hint="ใครถึงก่อนชนะแมตช์"
        value={r.target}
        options={[300, 500, 1000, 2000]}
        label={(v) => `${fmt(v)} แต้ม`}
        onChange={(v) => set({ target: v })}
      />
      <Seg
        legend="เวลาคิดต่อตา"
        value={r.turnSeconds}
        options={[30, 45, 60, 90]}
        label={(v) => `${v} วิ`}
        onChange={(v) => set({ turnSeconds: v })}
      />
      <div class="rtoggles">
        <Toggle label="ลงไพ่ก่อนเกิดได้" checked={r.meldBeforeBorn} onChange={(v) => set({ meldBeforeBorn: v })} />
      </div>
      <details class="rmore">
        <summary>โบนัสและค่าปรับ (แต้ม)</summary>
        <Seg
          legend="โบนัสน็อค"
          value={r.knockBonus}
          options={[0, 25, 50, 100]}
          label={points}
          onChange={(v) => set({ knockBonus: v })}
        />
        <Seg
          legend="โบนัสหัว"
          value={r.headBonus}
          options={[0, 25, 50, 100]}
          label={points}
          onChange={(v) => set({ headBonus: v })}
        />
        <Seg
          legend="ค่าปรับ"
          hint="ทิ้งให้คนอื่นเก็บน็อค ฯลฯ"
          value={r.penalty}
          options={[0, 25, 50, 100]}
          label={points}
          onChange={(v) => set({ penalty: v })}
        />
      </details>
    </>
  );
}
