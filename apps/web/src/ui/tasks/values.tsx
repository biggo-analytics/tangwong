import { type Card, type Field, type FieldValue, fmt, tk } from './data';
import { SavedText } from './parts';

/* The values of a board's own fields: how they are edited in the table and how they read on a card. */

/** A field value as the table edits it: text, number, date, tick box or a choice (an empty value clears it). */
export function FieldInput({ f, k, disabled }: { f: Field; k: Card; disabled?: boolean }) {
  const v = k.fields[f.id];
  const set = (x: FieldValue | null) => tk().setValue(Number(k.id), Number(f.id), x);
  if (f.type === 'check')
    return (
      <input
        type="checkbox"
        aria-label={f.name}
        checked={v === true}
        disabled={disabled}
        onChange={(e) => set(e.currentTarget.checked ? true : null)}
      />
    );
  if (f.type === 'drop')
    return (
      <select
        class="tk-in"
        aria-label={f.name}
        value={String(v ?? '')}
        disabled={disabled}
        onChange={(e) => set(e.currentTarget.value || null)}
      >
        <option value="">—</option>
        {f.opts.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    );
  return (
    <SavedText
      key={k.id}
      label={f.name}
      type={f.type === 'number' || f.type === 'date' ? f.type : 'text'}
      value={String(v ?? '')}
      disabled={disabled}
      onSave={(text) => {
        const raw = text.trim();
        set(raw === '' ? null : f.type === 'number' ? Number(raw) : raw);
      }}
    />
  );
}

/** The value alone, as text ('' = none). */
export function valueText(f: Field, k: Card): string {
  const v = k.fields[f.id];
  if (v === undefined || v === '' || v === false) return '';
  if (f.type === 'check') return '✓';
  if (f.type === 'date') return fmt(String(v));
  return String(v);
}
/** How a field value reads on the card front. */
export function fieldText(f: Field, k: Card): string {
  const v = valueText(f, k);
  return v && (f.type === 'check' ? `${f.name} ✓` : `${f.name}: ${v}`);
}
