import type { MonitorLive } from '@tangwong/protocol';
import { quality } from '../lib/monitor-status';
import { Badge, clock, Head } from './MonitorKit';

/** Service quality in the last finished five-minute window, judged by the thresholds in monitor-status.ts. */
export function Quality({ live }: { live: MonitorLive | null }) {
  return (
    <section class="mon-section" id="quality" aria-labelledby="quality-title">
      <Head
        id="quality-title"
        title="คุณภาพบริการ"
        note={
          live
            ? `ช่วง 5 นาทีล่าสุด ${clock.format(live.until - 300000)}–${clock.format(live.until)} น. เวลาไทย`
            : 'ไม่มีข้อมูลสดในรอบนี้'
        }
      >
        <span class="mon-legend">
          <Badge level="ok" />
          <Badge level="warn" />
          <Badge level="bad" />
        </span>
      </Head>
      {live ? (
        <div class="mon-groups">
          {quality(live.counts).map((g) => (
            <div class="mon-card mon-group" key={g.title}>
              <div class="mon-group-head">
                <h3>{g.title}</h3>
                <Badge level={g.level} />
              </div>
              {g.metrics.map((m) => (
                <div class={`mon-metric is-${m.level}`} key={m.label}>
                  <span>
                    {m.label}
                    {m.detail && <small>{m.detail}</small>}
                  </span>
                  <b>{m.value}</b>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <p class="mon-alert is-warn">อ่านข้อมูลสดไม่ได้ ส่วนอื่นของหน้ายังใช้งานได้</p>
      )}
      <p class="mon-note">
        เกณฑ์เปิดเหตุของระบบ: 5xx เกิน 1% จาก 20 ตัวอย่างขึ้นไป · jitter เกิน 30 ms มากกว่า 20% ของตัวอย่างเสียง · หลุดผิดปกติมากกว่า 20%
        ของการออก ส่วนเวลาตอบ 500 ms, RTT 300 ms และแพ็กเก็ตหาย 2% เป็นเกณฑ์ช่วยอ่านเท่านั้น ตัวอย่างจากอุปกรณ์อาจไม่ครบ และ —
        หมายถึงไม่มีตัวอย่าง
      </p>
    </section>
  );
}
