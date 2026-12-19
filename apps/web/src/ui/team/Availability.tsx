import { useState } from 'preact/hooks';
import { ConfirmButton } from '../common';
import type { TeamProps } from './OpenTeam';
import { External, type Panel, when } from './shared';

export function Availability({ view, house, send }: Panel & TeamProps) {
  const [auth, set] = useState('');
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const slots = view.availability;
  const start = async () => {
    if (busy) return;
    wait(true);
    fail('');
    set('');
    try {
      const res = await fetch(`/api/houses/${house.id}/team/${view.zone}/availability`, {
        method: 'POST',
        mode: 'same-origin',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: view.revision }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        fail(res.status === 404 ? 'ผู้ให้บริการยังไม่ได้เชื่อม Google Calendar' : 'โปรดโหลดห้องใหม่และตรวจสิทธิ์ก่อนลองอีกครั้ง');
        return;
      }
      const { url } = (await res.json()) as { url: string };
      if (new URL(url).origin !== 'https://accounts.google.com') throw new Error();
      set(url);
    } catch {
      fail('เชื่อมต่อไม่ได้ ลองอีกครั้ง');
    } finally {
      wait(false);
    }
  };
  return (
    <section class="th-stack">
      <div class="th-card">
        <h3>เลือกเวลาร่วมกัน · {slots?.count ?? 0} คนที่แชร์</h3>
        <p>ช่วงละ 30 นาที จันทร์ถึงศุกร์ 09.00–17.00 น. ตามเวลาไทย ใน 7 วันนับจากวันนี้ คำนวณจากปฏิทินหลักของผู้ที่ยินยอม ณ เวลาที่เชื่อม</p>
        <small>
          เก็บเฉพาะช่วงที่ว่างไม่เกิน 24 ชั่วโมง ทุกคนในทีมเห็นจำนวนผู้แชร์และเวลาที่ว่างตรงกันเมื่อมีผู้แชร์อย่างน้อย 2 คน
          ทีมขนาดเล็กอาจคาดเดาเวลาว่างของกันและกันได้
        </small>
        {slots?.sharedUntil && <p role="status">คุณแชร์ถึง {when(slots.sharedUntil)}</p>}
        <div class="th-row">
          <button type="button" disabled={busy} class="th-btn th-primary" onClick={start}>
            {busy ? 'กำลังเตรียม…' : slots?.sharedUntil ? 'ดึงเวลาว่างอีกครั้ง' : 'เตรียมแชร์เวลาว่าง'}
          </button>
          {slots?.sharedUntil && (
            <ConfirmButton
              class="th-btn"
              label="หยุดแชร์"
              confirm="ยืนยันลบช่วงของฉัน"
              onConfirm={() => void send({ kind: 'withdrawSlots' })}
            />
          )}
        </div>
        {auth && (
          <div class="th-stack">
            <External url={auth}>เปิด Google เพื่อยืนยันการแชร์ครั้งเดียว ↗</External>
            <small>หลังยืนยันแล้วให้กลับมาที่แท็บนี้แล้วกดโหลดใหม่</small>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      {(slots?.count ?? 0) < 2 ? (
        <p>รอผู้แชร์อย่างน้อย 2 คน</p>
      ) : slots?.common.length ? (
        <div class="th-grid">
          {slots.common.map((at) => (
            <div class="th-card" key={at}>
              {when(at)}
            </div>
          ))}
        </div>
      ) : (
        <p>ยังไม่มีช่วงเวลาว่างตรงกัน</p>
      )}
    </section>
  );
}
