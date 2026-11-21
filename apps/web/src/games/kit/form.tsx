import { Icon } from '../../ui/common';

/** One choice out of a few (rendered as pill buttons). A value not in `options` is shown too. */
export function Seg<T extends number | string>(p: {
  legend: string;
  hint?: string;
  value: T;
  options: readonly T[];
  label: (v: T) => string;
  onChange: (v: T) => void;
}) {
  const options = p.options.includes(p.value) ? p.options : [...p.options, p.value];
  return (
    <fieldset class="chipset rseg">
      <legend>
        {p.legend}
        {p.hint && <small> · {p.hint}</small>}
      </legend>
      {options.map((v) => (
        <button type="button" key={String(v)} aria-pressed={v === p.value} onClick={() => p.onChange(v)}>
          {p.label(v)}
        </button>
      ))}
    </fieldset>
  );
}

/** A small number with − and + buttons (seats, rounds). */
export function Stepper(p: {
  label: string;
  hint?: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <div class="rrow">
      <span class="rlabel">
        {p.label}
        {p.hint && <small> · {p.hint}</small>}
      </span>
      <fieldset class="stepper" aria-label={p.label}>
        <button
          type="button"
          aria-label={`ลด${p.label}`}
          disabled={p.value <= p.min}
          onClick={() => p.onChange(p.value - 1)}
        >
          <Icon name="minus" />
        </button>
        <output aria-live="polite">
          {p.value} {p.unit}
        </output>
        <button
          type="button"
          aria-label={`เพิ่ม${p.label}`}
          disabled={p.value >= p.max}
          onClick={() => p.onChange(p.value + 1)}
        >
          <Icon name="plus" />
        </button>
      </fieldset>
    </div>
  );
}

/** A whole number typed by hand. An empty box gives NaN so the form can say what is missing. */
export function NumField(p: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <label class="field">
      <span>{p.label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={p.min}
        max={p.max}
        value={Number.isFinite(p.value) ? p.value : ''}
        onInput={(e) => {
          const raw = (e.currentTarget as HTMLInputElement).value;
          p.onChange(raw === '' ? Number.NaN : Math.floor(Number(raw)));
        }}
      />
    </label>
  );
}

/** A payout multiplier ×1 … ×max. */
export function Mult(p: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <label class="field">
      <span>{p.label}</span>
      <select
        value={String(p.value)}
        onChange={(e) => p.onChange(Number((e.currentTarget as HTMLSelectElement).value))}
      >
        {Array.from({ length: p.max }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            ×{n}
          </option>
        ))}
      </select>
    </label>
  );
}
