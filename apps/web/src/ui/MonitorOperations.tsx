import type { IncidentState, MonitorChange, MonitorOverview } from '@tangwong/protocol';
import { useState } from 'preact/hooks';

export const featureNames = { newHouses: 'สร้างบ้านใหม่', musicSearch: 'ค้นหาเพลง', reports: 'รับแจ้งปัญหา' };
const states = { open: 'รอตรวจ', acknowledged: 'รับทราบแล้ว', resolved: 'ปิดเหตุแล้ว' };
const actions = { open: 'เปิดเหตุอีกครั้ง', acknowledged: 'รับทราบเหตุ', resolved: 'ปิดเหตุ' };
const date = (at: number) =>
  new Date(at).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Bangkok',
  });
function describe(c: MonitorChange) {
  if (c.kind === 'incident') return `${actions[c.state]} · ${date(c.at)} น.`;
  return `${c.enabled ? 'เปิด' : 'พัก'}ฟีเจอร์ “${featureNames[c.name]}” ทั้งระบบ`;
}

type Props = { data: MonitorOverview; refresh: () => void; denied: () => void; busy: boolean };

export function Operations({ data, refresh, denied, busy }: Props) {
  const [pending, send] = useState(false);
  const [message, report] = useState('');
  const [page, select] = useState(0);
  const { incidents, changes } = data.operations;
  const active = Math.min(page, Math.max(0, Math.ceil(incidents.length / 6) - 1));
  const open = incidents.filter((i) => i.state === 'open').length;
  async function submit(change: MonitorChange) {
    if (pending || busy || !window.confirm(`ยืนยัน${describe(change)}\n${location.host}`)) return;
    send(true);
    report('');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12000);
    try {
      const r = await fetch('/api/monitor/actions', {
        method: 'POST',
        redirect: 'manual',
        cache: 'no-store',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(change),
      });
      if ([0, 401, 403].includes(r.status)) return denied();
      if (r.status === 204) report(`บันทึกแล้ว · ${describe(change)}`);
      else if (r.status === 409) report('ข้อมูลเปลี่ยนไปแล้ว ระบบไม่ได้ทำรายการ โปรดตรวจสถานะล่าสุด');
      else throw new Error();
    } catch {
      report('ยังยืนยันผลไม่ได้ โปรดตรวจสถานะและประวัติก่อนสั่งซ้ำ');
    } finally {
      clearTimeout(timer);
      send(false);
    }
    refresh();
  }
  return (
    <details class="mon-card mon-analysis mon-ops">
      <summary>
        <span>
          เหตุผิดปกติใน 24 ชั่วโมง{' '}
          <b class={open ? 'mon-warn' : 'mon-ok'}>
            · รอตรวจ {open} / {incidents.length}
          </b>
          {data.operator && ' · จัดการระบบ'}
        </span>
      </summary>
      {message && (
        <p role="status" class="mon-totals">
          {message}
        </p>
      )}
      <p class="mon-note">แต่ละเหตุครอบคลุม 5 นาที เวลาไทย การปิดเหตุใช้ติดตามงาน เมื่อพบปัญหาซ้ำในช่วงใหม่จะเปิดเหตุใหม่</p>
      {incidents.slice(active * 6, active * 6 + 6).map((i) => (
        <div class="mon-row mon-line" key={i.at}>
          <div>
            <b>
              {date(i.at)} น. · {states[i.state]}
            </b>
            {i.slow && (
              <p>
                API เฉลี่ย {i.slow.ms} ms · ชั่วโมงก่อนหน้า {i.slow.baseline} ms
              </p>
            )}
            {i.failures && (
              <p>
                API ตอบ 5xx จำนวน {i.failures.n} / {i.failures.total} ตัวอย่าง
              </p>
            )}
            {i.jitter && (
              <p>
                เสียงมี jitter เกิน 30 ms จำนวน {i.jitter.n} / {i.jitter.total} ตัวอย่าง
              </p>
            )}
            {i.disconnect && (
              <p>
                หลุดผิดปกติ {i.disconnect.n} / {i.disconnect.total} ครั้ง
              </p>
            )}
            {i.full && <p>บ้านเต็ม {i.full} ครั้ง</p>}
          </div>
          {data.operator && (
            <div class="mon-toolbar">
              {(['acknowledged', 'resolved', 'open'] as IncidentState[])
                .filter((s) => s !== i.state && (i.state === 'resolved' ? s === 'open' : s !== 'open'))
                .map((state) => (
                  <button
                    type="button"
                    key={state}
                    disabled={pending || busy}
                    onClick={() => submit({ kind: 'incident', at: i.at, expected: i.state, state })}
                  >
                    {actions[state]}
                  </button>
                ))}
            </div>
          )}
        </div>
      ))}
      {incidents.length > 6 && (
        <div class="mon-row">
          <button type="button" disabled={!active} onClick={() => select(active - 1)}>
            เหตุใหม่กว่า
          </button>
          <span>
            {active + 1} / {Math.ceil(incidents.length / 6)}
          </span>
          <button type="button" disabled={(active + 1) * 6 >= incidents.length} onClick={() => select(active + 1)}>
            เหตุเก่ากว่า
          </button>
        </div>
      )}
      {!incidents.length && <p>ยังไม่พบเหตุจากตัวอย่างที่มี</p>}
      {data.operator && (
        <>
          <h3>เปลี่ยนสถานะฟีเจอร์ทั้งระบบ</h3>
          <p class="mon-note">มีผลกับคำขอใหม่และคงอยู่หลังเปลี่ยนรุ่น ตรวจสอบโฮสต์ก่อนยืนยัน</p>
          <div class="mon-toolbar">
            {(Object.keys(featureNames) as Array<keyof typeof featureNames>).map((name) => (
              <button
                class="mon-light"
                type="button"
                key={name}
                disabled={pending || busy}
                onClick={() =>
                  submit({ kind: 'feature', name, expected: data.flags[name], enabled: !data.flags[name] })
                }
              >
                {data.flags[name] ? 'พัก' : 'เปิด'}
                {featureNames[name]}
              </button>
            ))}
          </div>
        </>
      )}
      <h3>ประวัติการสั่งงานผ่านหน้านี้ · 10 รายการล่าสุดใน 7 วัน</h3>
      {!changes.length && <p class="mon-note">ยังไม่มีรายการ</p>}
      {changes.map(({ at, change }, idx) => (
        <div class="mon-row mon-line" key={`${at}-${idx}`}>
          <span>{date(at)} น.</span>
          <span>{describe(change)}</span>
        </div>
      ))}
    </details>
  );
}
