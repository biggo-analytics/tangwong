import { type ColorCueRules, GOAL_MAX, GOAL_MIN, GOALS, WAYS, type Way } from '@tangwong/games';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useOutsideClose } from '../../ui/common';
import { Icon, type RulesFormProps } from '../kit';
import { WAY_NAMES } from './rules';
import '../../styles/colorcue.css';

const WAY_HINTS: Record<Way, string> = {
  type: 'คำใบ้ขึ้นบนจอทุกคน ระบบเช็คคำต้องห้ามให้',
  say: 'พูดในห้องเสียง แล้วกดใบ้แล้วเพื่อเริ่มจับเวลา',
};
const OWN = 'own';

interface Choice {
  value: string;
  name: string;
  hint?: string;
}

/** A row that opens a list of choices under it (never the system's own select). */
function PickRow(p: {
  label: string;
  hint: string;
  value: string;
  shown: string;
  choices: Choice[];
  disabled: boolean;
  onPick(value: string): void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLButtonElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }, [open]);
  const close = () => {
    setOpen(false);
    head.current?.focus();
  };
  const keys = (e: KeyboardEvent) => {
    if (!open) return;
    const items = [...(box.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: arrow keys and Escape for the list inside
    <div class="cue-dd" ref={box} onKeyDown={keys}>
      <button
        type="button"
        class="cue-row"
        ref={head}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={p.disabled}
        onClick={() => setOpen(!open)}
      >
        <span>
          {p.label}
          <small>{p.hint}</small>
        </span>
        <b>{p.shown}</b>
        {!p.disabled && <Icon name="down" />}
      </button>
      {open && (
        <div class="cue-menu" role="listbox" aria-label={p.label}>
          {p.choices.map((c) => (
            <button
              type="button"
              role="option"
              key={c.value}
              aria-selected={c.value === p.value}
              onClick={() => {
                close();
                p.onPick(c.value);
              }}
            >
              <span>
                {c.name}
                {c.hint && <small>{c.hint}</small>}
              </span>
              {c.value === p.value && <Icon name="check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const goalProblem = (text: string): string => {
  const n = Number(text);
  if (!text) return `ใส่ตัวเลข ${GOAL_MIN} ถึง ${GOAL_MAX}`;
  if (n < GOAL_MIN) return `น้อยสุด ${GOAL_MIN} แต้ม`;
  return n > GOAL_MAX ? `มากสุด ${GOAL_MAX} แต้ม` : '';
};
const digits = (text: string) =>
  text
    .replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50))
    .replace(/\D/g, '')
    .slice(0, 3);

/** The two settings of a table. `onValid` says whether a typed goal can be used, so that a game cannot start on it. */
export function SetupRows(p: {
  rules: ColorCueRules;
  disabled: boolean;
  set(patch: Partial<ColorCueRules>): void;
  onValid?(ok: boolean): void;
}) {
  const preset = (GOALS as readonly number[]).includes(p.rules.goal);
  const [own, setOwn] = useState<string | null>(preset ? null : String(p.rules.goal));
  const [touched, setTouched] = useState(false);
  const problem = own === null ? '' : goalProblem(own);
  const custom = own !== null || !preset;
  const shownOwn = own ?? String(p.rules.goal);
  useEffect(() => p.onValid?.(!problem), [problem]);
  const commit = () => {
    setTouched(true);
    if (own !== null && !problem && Number(own) !== p.rules.goal) p.set({ goal: Number(own) });
  };
  const error = problem && (touched || Number(own) > GOAL_MAX) ? problem : '';
  return (
    <div class="cue-set">
      <PickRow
        label="วิธีใบ้"
        hint={WAY_HINTS[p.rules.way]}
        value={p.rules.way}
        shown={WAY_NAMES[p.rules.way]}
        choices={WAYS.map((w) => ({ value: w, name: WAY_NAMES[w], hint: WAY_HINTS[w] }))}
        disabled={p.disabled}
        onPick={(v) => p.set({ way: v as Way })}
      />
      <PickRow
        label="แต้มเป้า"
        hint="ถึงเป้าแล้วเล่นจนทุกคนได้ใบ้เท่ากัน แต้มสูงสุดชนะ เสมอชนะร่วมกัน"
        value={custom ? OWN : String(p.rules.goal)}
        shown={custom ? (p.disabled ? `${p.rules.goal} แต้ม` : 'กำหนดเอง') : `${p.rules.goal} แต้ม`}
        choices={[
          ...GOALS.map((g) => ({ value: String(g), name: `${g} แต้ม` })),
          { value: OWN, name: 'กำหนดเอง', hint: `พิมพ์เลขเอง ${GOAL_MIN} ถึง ${GOAL_MAX}` },
        ]}
        disabled={p.disabled}
        onPick={(v) => {
          setTouched(false);
          if (v === OWN) return setOwn(String(p.rules.goal));
          setOwn(null);
          p.set({ goal: Number(v) });
        }}
      />
      {custom && !p.disabled && (
        <label class="cue-row cue-own">
          <span>
            แต้มเป้าที่กำหนดเอง
            <small class={error ? 'err' : ''} role="status">
              {error || `${GOAL_MIN} ถึง ${GOAL_MAX} แต้ม`}
            </small>
          </span>
          <input
            type="text"
            inputMode="numeric"
            enterkeyhint="done"
            autoComplete="off"
            aria-label="แต้มเป้าที่กำหนดเอง"
            aria-invalid={!!error}
            value={shownOwn}
            onInput={(e) => setOwn(digits(e.currentTarget.value))}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
          />
        </label>
      )}
    </div>
  );
}

/** The house's rules sheet for this game. */
export function ColorCueForm({ r, set }: RulesFormProps<ColorCueRules>) {
  return <SetupRows rules={r} disabled={false} set={set} />;
}
