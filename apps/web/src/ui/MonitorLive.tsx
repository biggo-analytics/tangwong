import type { MonitorLive } from '@tangwong/protocol';

export function LivePanel({ live }: { live: MonitorLive | null }) {
  if (!live) return <p class="mon-warning">ไม่มีข้อมูลสด ข้อมูลบ้านด้านล่างยังดูได้</p>;
  const { counts: c } = live;
  const partial = live.sampled < live.known;
  const average = (sum: number | undefined, n: number | undefined) => (n ? `${Math.round((sum ?? 0) / n)} ms` : '—');
  const alerts: string[] = [];
  if (partial) alerts.push('อ่านบ้านที่มีการเชื่อมต่อได้ไม่ครบ ยอดที่แสดงเป็นจำนวนขั้นต่ำ');
  if (c.full) alerts.push(`บ้านเต็ม ปฏิเสธการเชื่อมต่อ ${c.full} ครั้ง`);
  if ((c.http ?? 0) >= 20 && (c.http5xx ?? 0) / (c.http ?? 1) > 0.01) alerts.push('ตัวอย่าง API ตอบ 5xx เกิน 1%');
  if ((c.voice ?? 0) >= 10 && (c.jitterHigh ?? 0) / (c.voice ?? 1) > 0.2)
    alerts.push('ตัวอย่างเสียงกว่า 20% มี jitter เกิน 30 ms');
  return (
    <section class="mon-card mon-live">
      <div class="mon-row">
        <h2>กำลังใช้งาน</h2>
        <span>
          อ่านได้ {live.sampled} จาก {live.known} บ้านที่แจ้งสถานะออนไลน์
        </span>
      </div>
      {alerts.map((a) => (
        <p key={a} class="mon-warning" role="alert">
          {a}
        </p>
      ))}
      <div class="mon-numbers">
        {[
          ['บัญชีไม่ซ้ำ', live.users],
          ['บ้าน', live.homes],
          ['การเชื่อมต่อ', live.connections],
          ['ห้องประชุม', live.rooms],
          ['เข้าประชุม', live.meeting],
          ['เปิดไมค์', live.microphones],
          ['เปิดกล้อง', live.cameras],
          ['แชร์จอ', live.shares],
          ['โต๊ะที่เล่น', live.games],
        ].map(([label, value]) => (
          <span key={label}>
            <b>
              {partial ? '≥ ' : ''}
              {value}
            </b>
            {label}
          </span>
        ))}
      </div>
      <details>
        <summary>
          คุณภาพการใช้งาน · 5 นาทีสิ้นสุด {new Date(live.until).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok' })} น.
          ไทย
        </summary>
        <div class="mon-sides">
          <div>
            <h3>การเชื่อมต่อบ้าน</h3>
            <p>
              เชื่อมต่อสำเร็จ {c.join ?? 0} · บ้านเต็ม {c.full ?? 0} ครั้ง
            </p>
            <p>
              ออก {c.leave ?? 0} · หลุดผิดปกติ {c.abnormal ?? 0} ครั้ง
            </p>
            <p>รอ welcome เฉลี่ย {average(c.readyMs, c.ready)}</p>
            <p>
              ตัวอย่าง {c.ready ?? 0} ครั้ง · ต่อใหม่ {c.reconnect ?? 0} ครั้ง
            </p>
          </div>
          <div>
            <h3>API · สุ่ม 10%</h3>
            <p>เวลาเฉลี่ย {average(c.httpMs, c.http)}</p>
            <p>ช้ากว่า 1 วินาที {c.httpSlow ?? 0} ครั้ง</p>
            <p>
              5xx {c.http5xx ?? 0} จาก {c.http ?? 0} ตัวอย่าง
            </p>
          </div>
          <div>
            <h3>เสียงจากฝั่งรับ</h3>
            <p>
              RTT เฉลี่ย {average(c.rttMs, c.rtt)} · {c.rtt ?? 0} ตัวอย่าง
            </p>
            <p>
              แพ็กเก็ตหายสะสมเฉลี่ย {c.loss ? `${((c.lossBps ?? 0) / c.loss / 100).toFixed(2)}%` : '—'} · {c.loss ?? 0}{' '}
              ตัวอย่าง
            </p>
            <p>Jitter เฉลี่ย {average(c.jitterMs, c.voice)}</p>
            <p>
              เกิน 30 ms {c.jitterHigh ?? 0} จาก {c.voice ?? 0} ตัวอย่าง
            </p>
            <p>
              Mesh {c.mesh ?? 0} · SFU {c.sfu ?? 0} ตัวอย่าง
            </p>
          </div>
        </div>
        <p class="mon-note">
          จำนวนประชุม ไมค์ กล้อง และแชร์จอนับตามการเชื่อมต่อ อ่านบ้านที่แจ้งสถานะได้สูงสุด 40 หลังต่อครั้ง ตัวอย่างจากอุปกรณ์อาจไม่ครบ เครื่องหมาย
          — หมายถึงไม่มีตัวอย่าง
        </p>
      </details>
    </section>
  );
}
