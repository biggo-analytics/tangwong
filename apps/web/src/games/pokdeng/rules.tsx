import { checkRules, DEFAULT_RULES, type HouseRules } from '@tangwong/games';
import { DAILY_CHIPS, START_CHIPS } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { fmt, Mult, NumField, type RulesFormProps, Seg, Stepper, Toggle } from '../kit';

export const POK_DEFAULTS: HouseRules = DEFAULT_RULES;

/** One-tap stake levels. The middle one is the default table. Chips have no cash value. */
export const STAKES = [
  { id: 'small', label: 'เล็ก', hint: 'เล่นขำ ๆ', buyIn: 500, minBet: 5, maxBet: 100 },
  { id: 'mid', label: 'กลาง', hint: 'มาตรฐาน', buyIn: 1000, minBet: 10, maxBet: 500 },
  { id: 'big', label: 'ใหญ่', hint: 'เดิมพันสูง', buyIn: 5000, minBet: 50, maxBet: 2000 },
] as const;
export type StakeId = (typeof STAKES)[number]['id'] | 'custom';

export function stakeOf(r: Pick<HouseRules, 'buyIn' | 'minBet' | 'maxBet'>): StakeId {
  return STAKES.find((p) => p.buyIn === r.buyIn && p.minBet === r.minBet && p.maxBet === r.maxBet)?.id ?? 'custom';
}

/** Number ranges the server accepts (packages/games HouseRulesSchema). */
const LIMITS = {
  buyIn: [10, 1_000_000],
  minBet: [1, 10_000],
  maxBet: [1, 100_000],
} as const;
const LIMIT_TEXT = { buyIn: 'ชิปที่ใช้นั่ง', minBet: 'ลงต่ำสุด', maxBet: 'ลงสูงสุด' } as const;

/** What is wrong with these Pok Deng rules, in Thai, or null when the server will take them. */
export function pokError(r: HouseRules): string | null {
  for (const k of ['buyIn', 'minBet', 'maxBet'] as const) {
    const [lo, hi] = LIMITS[k];
    const n = r[k];
    if (!Number.isInteger(n) || n < lo || n > hi) return `${LIMIT_TEXT[k]}ต้องเป็นเลข ${fmt(lo)}–${fmt(hi)}`;
  }
  const bad = checkRules(r);
  if (bad === 'bet_order') return 'ลงต่ำสุดต้องไม่มากกว่าลงสูงสุด';
  if (bad === 'bet_over_buyin') return 'ลงสูงสุดต้องไม่เกินชิปที่ใช้นั่ง';
  return null;
}

/**
 * Bet buttons for a table: the minimum, round numbers in between (1-2-5 steps) and the maximum,
 * at most `count` of them, leaving out what the player cannot afford.
 */
export function betSteps(min: number, max: number, chips: number, count = 6): number[] {
  const nice: number[] = [];
  for (let p = 1; p <= 100_000; p *= 10)
    for (const k of [1, 2, 5]) {
      const n = k * p;
      if (n > min && n < max) nice.push(n);
    }
  const room = Math.max(0, count - 2);
  const mids =
    nice.length <= room
      ? nice
      : Array.from({ length: room }, (_, i) => nice[Math.round(((i + 1) * (nice.length + 1)) / (room + 1)) - 1]!);
  return [...new Set([min, ...mids, max])].filter((b) => b >= min && b <= max && b <= chips);
}

export const stakeText = (r: HouseRules) => `ลง ${fmt(r.minBet)}–${fmt(r.maxBet)} · นั่ง ${fmt(r.buyIn)} ชิป`;

export const ACE_TEXT: Record<HouseRules['aceStraight'], string> = {
  both: 'A-2-3 และ Q-K-A',
  high: 'Q-K-A เท่านั้น',
  low: 'A-2-3 เท่านั้น',
};
export const dealerText = (n: number) => (n === 0 ? 'ไม่เปลี่ยน' : n === 1 ? 'ทุกตา' : `ทุก ${n} ตา`);

/** Every Pok Deng rule as [label, value] lines, for the read-only sheet and change notices. */
export function pokLines(r: HouseRules): [string, string][] {
  const lines: [string, string][] = [
    ['ลงต่อตา', `${fmt(r.minBet)}–${fmt(r.maxBet)} ชิป`],
    ['ชิปที่ใช้นั่ง', `${fmt(r.buyIn)} ชิป`],
    ['ที่นั่ง', `${r.maxSeats} ที่ (รวมเจ้ามือ)`],
    ['เวลาคิดต่อตา', `${r.turnSeconds} วินาที`],
    ['เปลี่ยนเจ้ามือ', dealerText(r.rotateDealerEvery)],
    ['เจ้ามือจับ', r.dealerCatch ? 'ได้' : 'ไม่ได้'],
    ['ตัดไพ่ก่อนแจก', r.cut ? `ได้ · ขอสับใหม่ได้ ${r.reshufflePerRound} ครั้ง` : 'ไม่ตัด'],
    ['สองเด้ง / สามเด้ง', `×${r.dengTwo} / ×${r.dengThree}`],
    ['ตอง', `×${r.tong}`],
    ['สเตรทฟลัช', `×${r.straightFlush}`],
    ['เรียง', `×${r.straight} · นับ ${ACE_TEXT[r.aceStraight]}`],
    ['สามเหลือง', `×${r.sian}`],
  ];
  return lines;
}

export function PokForm({ r, set }: RulesFormProps<HouseRules>) {
  const stake = stakeOf(r);
  const [custom, setCustom] = useState(stake === 'custom');
  const showNums = custom || stake === 'custom';
  const err = pokError(r);
  return (
    <>
      <fieldset class="rset">
        <legend>ระดับวง</legend>
        <div class="stakes">
          {STAKES.map((p) => (
            <button
              type="button"
              key={p.id}
              aria-pressed={!showNums && stake === p.id}
              onClick={() => {
                setCustom(false);
                set({ buyIn: p.buyIn, minBet: p.minBet, maxBet: p.maxBet });
              }}
            >
              <b>{p.label}</b>
              <small>{p.hint}</small>
              <span>
                ลง {fmt(p.minBet)}–{fmt(p.maxBet)}
              </span>
              <span>นั่ง {fmt(p.buyIn)}</span>
            </button>
          ))}
          <button type="button" aria-pressed={showNums} onClick={() => setCustom(true)}>
            <b>กำหนดเอง</b>
            <small>ใส่ตัวเลขเอง</small>
            {stake === 'custom' && !err ? (
              <>
                <span>
                  ลง {fmt(r.minBet)}–{fmt(r.maxBet)}
                </span>
                <span>นั่ง {fmt(r.buyIn)}</span>
              </>
            ) : (
              <span>ชิปที่นั่ง · ลงต่อตา</span>
            )}
          </button>
        </div>
        {showNums && (
          <div class="nums">
            <NumField label="ชิปที่ใช้นั่ง" value={r.buyIn} min={10} max={1_000_000} onChange={(n) => set({ buyIn: n })} />
            <NumField label="ลงต่ำสุดต่อตา" value={r.minBet} min={1} max={10_000} onChange={(n) => set({ minBet: n })} />
            <NumField label="ลงสูงสุดต่อตา" value={r.maxBet} min={1} max={100_000} onChange={(n) => set({ maxBet: n })} />
          </div>
        )}
        {err ? (
          <p class="rerr" role="alert">
            {err}
          </p>
        ) : (
          r.buyIn > START_CHIPS && (
            <p class="rwarn">
              สมาชิกใหม่มี {fmt(START_CHIPS)} ชิป และรับเงินเดือนได้วันละ {DAILY_CHIPS} ชิป คนที่มีไม่ถึง {fmt(r.buyIn)} จะยังนั่งวงนี้ไม่ได้
            </p>
          )
        )}
      </fieldset>
      <Stepper
        label="ที่นั่ง"
        hint="รวมเจ้ามือ"
        unit="ที่"
        value={r.maxSeats}
        min={2}
        max={9}
        onChange={(v) => set({ maxSeats: v })}
      />
      <Seg
        legend="เวลาคิดต่อตา"
        value={r.turnSeconds}
        options={[8, 12, 20, 30]}
        label={(v) => `${v} วิ`}
        onChange={(v) => set({ turnSeconds: v })}
      />
      <Seg
        legend="เปลี่ยนเจ้ามือ"
        value={r.rotateDealerEvery}
        options={[1, 3, 5, 10, 0]}
        label={dealerText}
        onChange={(v) => set({ rotateDealerEvery: v })}
      />
      <div class="rtoggles">
        <Toggle label="เจ้ามือจับสองใบ / สามใบได้" checked={r.dealerCatch} onChange={(v) => set({ dealerCatch: v })} />
        <Toggle label="ให้ตัดไพ่ก่อนแจก" checked={r.cut} onChange={(v) => set({ cut: v })} />
      </div>
      <details class="rmore">
        <summary>อัตราจ่ายและกติกาละเอียด</summary>
        <div class="rgrid">
          <Mult label="สองเด้ง" value={r.dengTwo} max={5} onChange={(v) => set({ dengTwo: v })} />
          <Mult label="สามเด้ง" value={r.dengThree} max={5} onChange={(v) => set({ dengThree: v })} />
          <Mult label="ตอง" value={r.tong} max={10} onChange={(v) => set({ tong: v })} />
          <Mult label="สเตรทฟลัช" value={r.straightFlush} max={10} onChange={(v) => set({ straightFlush: v })} />
          <Mult label="เรียง" value={r.straight} max={10} onChange={(v) => set({ straight: v })} />
          <Mult label="สามเหลือง" value={r.sian} max={10} onChange={(v) => set({ sian: v })} />
        </div>
        <Seg
          legend="นับเรียงที่มี A"
          value={r.aceStraight}
          options={['both', 'high', 'low'] as const}
          label={(v) => ACE_TEXT[v]}
          onChange={(v) => set({ aceStraight: v })}
        />
        {r.cut && (
          <>
            <Seg
              legend="คนตัดไพ่ขอสับใหม่ได้"
              value={r.reshufflePerRound}
              options={[0, 1, 2, 3]}
              label={(v) => (v === 0 ? 'ไม่ได้' : `${v} ครั้ง`)}
              onChange={(v) => set({ reshufflePerRound: v })}
            />
            <Seg
              legend="เวลาตัดไพ่"
              value={r.cutSeconds}
              options={[10, 15, 30]}
              label={(v) => `${v} วิ`}
              onChange={(v) => set({ cutSeconds: v })}
            />
          </>
        )}
      </details>
    </>
  );
}
