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
        เบราว์เซอร์ผู้ฟังตรวจไมค์ที่ควรได้ยินทุก 5 วินาทีเมื่อหน้าตั้งวงแสดงอยู่ และส่งผลรวมไม่เกินนาทีละครั้ง หากเชื่อมต่อไม่ได้ ข้อมูลเสียงขาดต่อเนื่อง
        หรือเล่นเสียงไม่ได้ จะนับว่ารับเสียงไม่ได้ เมื่อมีอย่างน้อย 10 ตัวอย่างและพบปัญหา หน้านี้จะแจ้งเตือนโดยไม่เปิดเหตุอัตโนมัติ
        เวลาเฉลี่ยนับเฉพาะสายที่ยังมีปัญหา ตั้งแต่เริ่มพบจนถึงเวลาตรวจ สูงสุด 24 ชั่วโมงต่อสายต่อครั้ง
      </p>
      <p class="mon-note">
        ระบบเปิดเหตุเมื่อ 5xx เกิน 1% จากอย่างน้อย 20 ตัวอย่าง หรือ jitter เกิน 30 ms ในตัวอย่างเสียงมากกว่า 20% หรือหลุดผิดปกติเกิน 20%
        ของการออก เกณฑ์เวลาตอบ 500 ms, RTT 300 ms และแพ็กเก็ตหาย 2% ใช้ประกอบการอ่านเท่านั้น ตัวอย่างจากอุปกรณ์อาจไม่ครบ เครื่องหมาย —
        หมายถึงไม่มีตัวอย่าง เก็บตัวนับ 7 วัน
      </p>
    </section>
  );
}
