import type { PlanDecision, SubscriptionView } from '@tangwong/protocol/plans';
import { useEffect, useRef, useState } from 'preact/hooks';
import { day, Pending, useReading } from './MonitorKit';
import { baht, offerName, period } from './plan-copy';

type Props = { id: string; denied: () => void };

/** Only mount for an Access operator after an explicit click. No customer state in local storage. */
export function MonitorPlan({ id, denied }: Props) {
  const [open, show] = useState(false);
  const [revision, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, report] = useState('');
  const [confirm, ask] = useState<PlanDecision>();
  const [amount, enter] = useState('');
  const controller = useRef<AbortController | undefined>(undefined);
  const path = `houses/${id}/subscription`;
  const data = useReading<SubscriptionView>(open ? path : '', { revision, denied }, true);
  useEffect(() => () => controller.current?.abort(), []);
  const reset = () => {
    ask(undefined);
    enter('');
    reload((n) => n + 1);
  };
  async function apply(cmd: PlanDecision) {
    if (busy) return;
    setBusy(true);
    const abort = new AbortController();
    controller.current = abort;
    const timer = setTimeout(() => abort.abort(), 12000);
    try {
      const response = await fetch(`/api/monitor/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cmd),
        cache: 'no-store',
        redirect: 'manual',
        signal: abort.signal,
      });
      if (
        [0, 401, 403].includes(response.status) ||
        (response.ok && !response.headers.get('content-type')?.includes('application/json'))
      )
        return denied();
      if (!response.ok) {
        const { error } = (await response.json()) as { error: string };
        report(
          error === 'plan_over_limit'
            ? 'การใช้งานเกินโควตา ตรวจจำนวนสมาชิก โครงการ และพื้นที่ไฟล์'
            : error === 'plan_conflict'
              ? 'คำขอมีการเปลี่ยนแปลง ตรวจข้อมูลล่าสุดอีกครั้ง'
              : 'บันทึกไม่ได้ ตรวจยอดและสิทธิ์อีกครั้ง',
        );
      } else report('บันทึกการเปลี่ยนแปลงแล้ว');
    } catch {
      report('ยังยืนยันผลไม่ได้ กรุณาตรวจสถานะล่าสุดก่อนทำซ้ำ');
    } finally {
      clearTimeout(timer);
      setBusy(false);
      reset();
    }
  }
  if (!open)
    return (
      <div class="mon-meta">
        <button type="button" class="mon-btn is-quiet" onClick={() => show(true)}>
          ตรวจแพ็กเกจและคำขอ
        </button>
      </div>
    );
  const pending = data?.pending;
  return (
    <section class="mon-card mon-plan" aria-label="จัดการแพ็กเกจ" aria-busy={busy}>
      <div class="mon-tools">
        <strong>แพ็กเกจบ้าน {id}</strong>
        <button
          type="button"
          class="mon-btn is-quiet"
          disabled={busy}
          onClick={() => {
            report('');
            reset();
          }}
        >
          โหลดใหม่
        </button>
      </div>
      {notice && (
        <p role="status" class="mon-alert is-info">
          {notice}
        </p>
      )}
      {!data ? (
        <Pending failed={data === null} />
      ) : !data.managed ? (
        <p class="mon-alert is-info">
          <strong>สิทธิ์เดิม · Full Option</strong> ทุกห้องเลือกใช้เครื่องมือได้ครบตามสิทธิ์และการตั้งค่าเดิม
        </p>
      ) : (
        <>
          <p>
            {offerName(data.current)}
            {data.trial && ' · ทดลองฟรี'}
            {data.until && ` · ถึง ${day.format(data.until)}`}
          </p>
          <p>
            สมาชิก {data.usage.members} คน · {data.usage.rooms} โครงการ · ไฟล์ {(data.usage.bytes / 1e6).toFixed(1)} MB ·
            ถอดเสียง {Math.ceil(data.usage.seconds / 60)} นาที
          </p>
          {data.next && (
            <p>
              รอบถัดไป {offerName(data.next.offer)} เริ่ม {day.format(data.next.from)}
            </p>
          )}
          {pending && (
            <p class="mon-alert is-warn">
              คำขอ {offerName(pending.offer)} · {baht(pending.offer.total)} ต่อ{period(pending.offer.cycle)} ·{' '}
              {day.format(pending.at)}
            </p>
          )}
          {confirm ? (
            <>
              <p>
                {confirm.action === 'approve'
                  ? `ตรวจรับเงิน ${baht(confirm.amount)} แล้วและยืนยันเปิดสิทธิ์ตามคำขอ`
                  : 'ยืนยันปฏิเสธคำขอนี้และคงสิทธิ์เดิม'}
              </p>
              <div class="mon-tools">
                <button type="button" class="mon-btn" disabled={busy} onClick={() => void apply(confirm)}>
                  ยืนยันรายการ
                </button>
                <button type="button" class="mon-btn is-quiet" disabled={busy} onClick={() => ask(undefined)}>
                  กลับ
                </button>
              </div>
            </>
          ) : pending ? (
            <div class="mon-tools">
              <label>
                ยอดที่ตรวจรับแล้ว (บาท){' '}
                <input
                  class="mon-input"
                  inputMode="numeric"
                  value={amount}
                  onInput={(e) => enter(e.currentTarget.value)}
                />
              </label>
              <button
                type="button"
                class="mon-btn"
                disabled={amount !== String(pending.offer.total)}
                onClick={() =>
                  ask({
                    action: 'approve',
                    id: pending.id,
                    revision: data.revision,
                    amount: pending.offer.total,
                    promo: pending.offer.total < pending.offer.regular,
                  })
                }
              >
                อนุมัติ
              </button>
              <button
                type="button"
                class="mon-btn is-quiet"
                onClick={() => ask({ action: 'decline', id: pending.id, revision: data.revision })}
              >
                ปฏิเสธ
              </button>
            </div>
          ) : (
            <p>ไม่มีคำขอรอตรวจ</p>
          )}
          {data.history
            .filter((e) => e.kind === 'approve')
            .slice(0, 3)
            .map((e) => (
              <p key={e.at}>
                รับแล้ว {baht(e.pricePaid ?? 0)} · {offerName(e.offer)} · {day.format(e.at)}
              </p>
            ))}
        </>
      )}
    </section>
  );
}
