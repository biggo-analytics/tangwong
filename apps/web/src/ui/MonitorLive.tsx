import type { MonitorAnalytics, MonitorLive } from '@tangwong/protocol';
import { MEASURES, quality, scaleTop, series } from '../lib/monitor-status';
import { MetricRow, Spark } from './MonitorChart';
import { Badge, clock, Head } from './MonitorKit';

type Props = {
  live: MonitorLive | null;
  analytics?: MonitorAnalytics | null;
  range: string;
  pick: (key: string) => void;
};

/**
 * Service quality in the last finished five-minute window, judged by the thresholds in monitor-status.ts. Each value
 * has a line for the chosen range and opens its full history in the trends chart.
 */
export function Quality({ live, analytics, range, pick }: Props) {
  const spark = (key?: string) => {
    const m = MEASURES.find((x) => x.key === key);
    if (!analytics || !m) return undefined;
    const points = series(analytics, m);
    return (
      <Spark
        points={points}
        top={scaleTop(
          points.map((p) => p.value),
          m,
        )}
      />
    );
  };
  return (
    <section class="mon-section" id="quality" aria-labelledby="quality-title">
      <Head
        id="quality-title"
        title="คุณภาพบริการ"
        note={
          live
            ? `ช่วง 5 นาทีล่าสุด ${clock.format(live.until - 300000)}–${clock.format(live.until)} น. เวลาไทย · เส้นเล็กคือ ${range} ที่ผ่านมา กดค่าใดก็ได้เพื่อดูกราฟย้อนหลัง`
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
                <MetricRow key={m.label} m={m} pick={pick} spark={spark(m.key)} />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <p class="mon-alert is-warn">อ่านข้อมูลสดไม่ได้ ส่วนอื่นของหน้ายังใช้งานได้</p>
      )}
      <p class="mon-note">
        เบราว์เซอร์ฝั่งผู้ฟังตรวจสายเสียงสูงสุดนาทีละครั้งต่อไมค์ นับเฉพาะไมค์ที่เปิดอยู่และควรได้ยิน สายที่เชื่อมต่อไม่ได้ ไม่ได้รับข้อมูลเสียงต่อเนื่อง
        หรือเบราว์เซอร์เล่นเสียงไม่ได้ จะนับเป็นสายเสียงที่รับไม่ได้ เมื่อพบปัญหาจากการตรวจอย่างน้อย 10 ตัวอย่าง
        หน้านี้จะแจ้งเตือนโดยไม่เปิดเหตุอัตโนมัติ เวลาเฉลี่ยวัดตั้งแต่เริ่มตรวจพบปัญหาจนถึงเวลาที่เก็บตัวอย่าง เฉพาะสายที่ยังรับไม่ได้ สูงสุด 24
        ชั่วโมงต่อสายต่อครั้ง
      </p>
      <p class="mon-note">
        เกณฑ์เปิดเหตุของระบบ: 5xx เกิน 1% จาก 20 ตัวอย่างขึ้นไป · jitter เกิน 30 ms มากกว่า 20% ของตัวอย่างเสียง · หลุดผิดปกติมากกว่า 20%
        ของการออก ส่วนเวลาตอบ 500 ms, RTT 300 ms และแพ็กเก็ตหาย 2% เป็นเกณฑ์ช่วยอ่านเท่านั้น ตัวอย่างจากอุปกรณ์อาจไม่ครบ และ —
        หมายถึงไม่มีตัวอย่าง ตัวนับเก็บย้อนหลัง 7 วัน
      </p>
    </section>
  );
}
