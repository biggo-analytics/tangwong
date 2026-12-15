import { useEffect, useState } from 'preact/hooks';
import { type RulesFormProps, Seg } from '../kit';

interface MatchRules {
  target: number;
  turnSeconds: number;
}

/** The time per move written for people: 0 = no limit, 45 วิ, 90 → 1:30, 180 → 3 นาที. */
export function turnLabel(seconds: number): string {
  if (seconds === 0) return 'ไม่จำกัดเวลา';
  if (seconds < 60) return `${seconds} วิ`;
  if (seconds % 60 === 0) return `${seconds / 60} นาที`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const matchLines = (r: MatchRules): [string, string][] => [
  ['ชนะแมตช์', `ชนะก่อน ${r.target} กระดาน`],
  ['เวลาต่อตา', r.turnSeconds === 0 ? 'ไม่จำกัดเวลา' : `${r.turnSeconds} วินาที`],
];

export const matchSummary = (r: MatchRules) => `ชนะก่อน ${r.target} กระดาน · ไม่ใช้ชิป`;

/** The time per move may be typed by hand within these seconds. */
export const CUSTOM_TURN = { min: 10, max: 600 } as const;

/** A number of seconds typed by hand: the rules change only while the box holds a whole number in range. */
function CustomTurn({ value, set }: { value: number; set: (seconds: number) => void }) {
  const [text, setText] = useState(value === 0 ? '' : String(value));
  // another button was pressed: the box follows the rule
  useEffect(() => setText(value === 0 ? '' : String(value)), [value]);
  const n = Number(text);
  const bad = text !== '' && !(Number.isInteger(n) && n >= CUSTOM_TURN.min && n <= CUSTOM_TURN.max);
  return (
    <label class="field">
      <span>
        พิมพ์เวลาต่อตาเอง (วินาที {CUSTOM_TURN.min}–{CUSTOM_TURN.max})
      </span>
      <input
        type="number"
        inputMode="numeric"
        min={CUSTOM_TURN.min}
        max={CUSTOM_TURN.max}
        value={text}
        aria-invalid={bad}
        onInput={(e) => {
          const raw = (e.currentTarget as HTMLInputElement).value;
          setText(raw);
          const v = Number(raw);
          if (raw !== '' && Number.isInteger(v) && v >= CUSTOM_TURN.min && v <= CUSTOM_TURN.max) set(v);
        }}
        onBlur={() => setText(value === 0 ? '' : String(value))}
      />
      {bad && (
        <small role="alert">
          ใส่เลขเต็มตั้งแต่ {CUSTOM_TURN.min} ถึง {CUSTOM_TURN.max} วินาที
        </small>
      )}
    </label>
  );
}

export function MatchFields({
  r,
  set,
  times = [30, 60, 120, 180],
  timeoutHint = 'หมดเวลาแล้วระบบเดินให้ด้วยตาแรกที่เดินได้',
  unlimited = false,
  custom = false,
}: RulesFormProps<MatchRules> & {
  times?: readonly number[];
  timeoutHint?: string;
  /** Offer "ไม่จำกัด" (turnSeconds 0) and a box to type the seconds. */
  unlimited?: boolean;
  custom?: boolean;
}) {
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
        hint={r.turnSeconds === 0 ? 'ไม่จับเวลา ถ้าอีกฝ่ายหายเกิน 5 นาที กด "ขอชนะ" ได้' : timeoutHint}
        value={r.turnSeconds}
        options={unlimited ? [...times, 0] : times}
        label={(v) => (v === 0 ? 'ไม่จำกัด' : turnLabel(v))}
        onChange={(v) => set({ turnSeconds: v })}
      />
      {custom && <CustomTurn value={r.turnSeconds} set={(turnSeconds) => set({ turnSeconds })} />}
    </>
  );
}
