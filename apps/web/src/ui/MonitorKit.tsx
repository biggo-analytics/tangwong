import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { type Level, levelNames } from '../lib/monitor-status';

const zone = { timeZone: 'Asia/Bangkok' } as const;
export const clock = new Intl.DateTimeFormat('th-TH', { ...zone, hour: '2-digit', minute: '2-digit' });
export const seconds = new Intl.DateTimeFormat('th-TH', {
  ...zone,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
export const stamp = new Intl.DateTimeFormat('th-TH', {
  ...zone,
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
export const date = new Intl.DateTimeFormat('th-TH', { ...zone, day: 'numeric', month: 'short' });
export const day = new Intl.DateTimeFormat('th-TH', { ...zone, day: 'numeric', month: 'short', year: '2-digit' });

export function Badge({ level, children }: { level: Level; children?: ComponentChildren }) {
  return <span class={`mon-badge is-${level}`}>{children ?? levelNames[level]}</span>;
}

/** A section heading with an optional note under it and controls on the right. */
export function Head(props: { id?: string; title: string; note?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <div class="mon-head">
      <div>
        <h2 id={props.id}>{props.title}</h2>
        {props.note && <p>{props.note}</p>}
      </div>
      {props.children && <div class="mon-tools">{props.children}</div>}
    </div>
  );
}

export type Reading = { revision: number; denied: () => void };

/** Load one panel's data, drop obsolete responses, and clear the entire screen on a lost Access session. */
export function useReading<T>(path: string, { revision, denied }: Reading, fresh = false) {
  const [reading, set] = useState<{ path: string; revision: number; value: T | null }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => controller.abort(), 12000);
    fetch(`/api/monitor/${path}`, { cache: 'no-store', redirect: 'manual', signal: controller.signal })
      .then(async (r) => {
        if (!active) return;
        if ([0, 401, 403].includes(r.status) || (r.ok && !r.headers.get('content-type')?.includes('application/json')))
          return denied();
        const value = r.ok ? ((await r.json()) as T) : null;
        if (active) set({ path, revision, value });
      })
      .catch(() => {
        if (active) set({ path, revision, value: null });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, revision, denied]);
  // Keep showing the previous range while a refresh of the same path is on its way.
  return reading?.path === path && (!fresh || reading.revision === revision) ? reading.value : undefined;
}

export function Pending({ failed }: { failed: boolean }) {
  return (
    <p role="status" class={failed ? 'mon-alert is-warn' : 'mon-loading'}>
      {failed ? 'อ่านข้อมูลส่วนนี้ไม่ได้ ลองอัปเดตข้อมูลอีกครั้ง' : 'กำลังอ่านข้อมูล…'}
    </p>
  );
}

/** A cost estimate the operator types a rate into. Nothing is stored and no price is assumed. */
export function Estimate({ quantity, label, note }: { quantity: number; label: string; note: string }) {
  const [rate, set] = useState('');
  const value = Number(rate);
  return (
    <div class="mon-rate">
      <label>
        <span>{label}</span>
        <input
          type="number"
          step="any"
          min="0"
          max="1000000"
          placeholder="ระบุราคา"
          value={rate}
          onInput={(e) => set(e.currentTarget.value)}
        />
      </label>
      {rate !== '' && value >= 0 && value <= 1000000 && (
        <p>
          ประมาณ <b>{(quantity * value).toLocaleString('th-TH', { maximumFractionDigits: 6 })} บาท</b>
        </p>
      )}
      <p class="mon-note">{note} ยังไม่หักโควตาฟรี</p>
    </div>
  );
}

/** A labelled horizontal bar, for rankings and shares. */
export function Bar({
  label,
  value,
  max,
  text,
  level = 'ok',
}: {
  label: ComponentChildren;
  value: number;
  max: number;
  text: string;
  level?: Level;
}) {
  return (
    <div class={`mon-barrow is-${level}`}>
      <span>{label}</span>
      <b>{text}</b>
      <span class="mon-track">
        <span style={{ width: `${max ? Math.min(100, (100 * value) / max) : 0}%` }} />
      </span>
    </div>
  );
}
