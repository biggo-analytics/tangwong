import type { MonitorAnalytics, MonitorDetail } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';

type Props = { revision: number; denied: () => void };
const mb = (n: number) => (n / 1048576).toFixed(2);
const date = (at: number) =>
  new Date(at).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Bangkok',
  });

/** Load only expanded panels, drop obsolete responses, and clear the entire screen on a lost Access session. */
function useReading<T>(path: string, { revision, denied }: Props) {
  const [reading, set] = useState<{ path: string; value: T | null }>();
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
        if (active) set({ path, value });
      })
      .catch(() => {
        if (active) set({ path, value: null });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, revision, denied]);
  return reading?.path === path ? reading.value : undefined;
}

function Pending({ failed }: { failed: boolean }) {
  return (
    <p role="status" class={failed ? 'mon-warning' : 'mon-note'}>
      {failed ? 'อ่านข้อมูลส่วนนี้ไม่ได้ ลองอัปเดตข้อมูลอีกครั้ง' : 'กำลังอ่านข้อมูล…'}
    </p>
  );
}

export function HouseDetail(props: Props & { id: string; space: number }) {
  const data = useReading<MonitorDetail>(`houses/${props.id}`, props);
  if (!data) return <Pending failed={data === null} />;
  const { files, zones } = data;
  const areas = { yard: 'ลานบ้าน', common: 'ส่วนกลางอื่น', meeting: 'ห้องประชุม', private: 'พื้นที่ส่วนตัว' };
  const peak = Math.max(1, ...Object.values(zones));
  return (
    <div class="mon-sides mon-detail">
      <div>
        <h3>สมาชิกที่กลับมาวันนี้</h3>
        {[1, 7, 30].map((day) => {
          const group = data.cohorts.find((c) => c.age === day);
          return (
            <div class="mon-row mon-line" key={day}>
              เข้าร่วม {day} วันก่อน{' '}
              <b>
                {group
                  ? `${group.returned} / ${group.members} (${Math.round((100 * group.returned) / group.members)}%)`
                  : 'ไม่มีกลุ่มนี้'}
              </b>
            </div>
          );
        })}
        <p class="mon-note">นับสมาชิกปัจจุบันที่ไม่ถูกระงับ แบ่งวันตาม UTC</p>
      </div>
      <div>
        <h3>ไฟล์ที่แชร์ · {files.fileCount} ไฟล์</h3>
        <progress aria-label="โควตาไฟล์ที่ใช้" value={files.used} max={files.quota} />
        <p>
          {mb(files.used)} / {mb(files.quota)} MiB
        </p>
        <p class="mon-note">ฐานข้อมูลไฟล์รวมดัชนี {mb(files.storageBytes)} MiB</p>
        <Estimate
          quantity={(props.space + files.storageBytes) / 1e9}
          label="บาทต่อ GB ต่อเดือน"
          note="เฉพาะ SpaceDO และ FileDO หากขนาดคงที่ตลอดเดือน"
        />
      </div>
      <div>
        <h3>ความหนาแน่นขณะนี้</h3>
        <div class="mon-heat">
          {(Object.keys(areas) as Array<keyof typeof areas>).map((k) => (
            <div key={k} style={{ backgroundColor: `rgba(27, 162, 139, ${0.045 + (0.32 * zones[k]) / peak})` }}>
              <span>{areas[k]}</span>
              <b>{zones[k]}</b>
            </div>
          ))}
        </div>
        {data.meetingSizes.length > 0 && (
          <p>
            ห้องประชุมที่ใช้อยู่ {data.meetingSizes.length} ห้อง · จำนวนการเชื่อมต่อแต่ละห้อง {data.meetingSizes.join(' / ')}
          </p>
        )}
        <p class="mon-note">สีเข้มตามจำนวนการเชื่อมต่อเทียบกับพื้นที่ที่มีคนมากที่สุดในบ้าน รวมทุกห้องประเภทเดียวกัน</p>
      </div>
    </div>
  );
}

function Estimate({ quantity, label, note }: { quantity: number; label: string; note: string }) {
  const [rate, set] = useState('');
  return (
    <div class="mon-rate">
      <label>
        {label}{' '}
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
      {rate !== '' && Number(rate) >= 0 && Number(rate) <= 1000000 && (
        <p>ประมาณ {(quantity * Number(rate)).toLocaleString('th-TH', { maximumFractionDigits: 6 })} บาท</p>
      )}
      <p class="mon-note">{note} ยังไม่หักโควตาฟรี</p>
    </div>
  );
}

function Trends({ data }: { data: MonitorAnalytics }) {
  const [metric, setMetric] = useState<'join' | 'abnormal' | 'http' | 'http5xx'>('join');
  const [focus, select] = useState<number>();
  const times = Array.from({ length: (data.until - data.from) / data.step }, (_, i) => data.from + i * data.step);
  const buckets = new Map(data.bins.map((b) => [b.at, b.counts]));
  const peak = Math.max(1, ...data.bins.map((b) => b.counts[metric] ?? 0));
  const value = (at: number) => buckets.get(at)?.[metric] ?? '—';
  const active = focus !== undefined && times.includes(focus) ? focus : times.at(-1)!;
  const c = data.counts;
  const games = Object.entries(c)
    .filter(([k]) => k.startsWith('game.'))
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  return (
    <>
      <div class="mon-row mon-line">
        <select aria-label="ตัวชี้วัด" value={metric} onChange={(e) => setMetric(e.currentTarget.value as typeof metric)}>
          <option value="join">เชื่อมต่อบ้าน</option>
          <option value="abnormal">หลุดผิดปกติ</option>
          <option value="http">ตัวอย่าง API</option>
          <option value="http5xx">ตัวอย่าง 5xx</option>
        </select>
        <span>
          {date(active)} – {date(active + data.step)} · <b>{value(active)}</b>
        </span>
      </div>
      <div class="mon-chart">
        {times.map((at) => (
          <button
            type="button"
            key={at}
            aria-label={`${date(at)} · ${value(at)}`}
            aria-pressed={active === at}
            onFocus={() => select(at)}
            onClick={() => select(at)}
            onMouseEnter={() => select(at)}
          >
            <span style={{ height: `${((buckets.get(at)?.[metric] ?? 0) / peak) * 100}%` }} />
          </button>
        ))}
      </div>
      <div class="mon-row mon-note">
        <span>{date(data.from)}</span>
        <span>{date(data.until)} น. ไทย</span>
      </div>
      <p class="mon-note">เลือกแท่งเพื่อดูค่าในช่วงนั้น · — ไม่มีตัวอย่างที่บันทึก</p>
      <div class="mon-sides">
        <div>
          <h3>กิจกรรมที่บันทึก</h3>
          {Object.entries({
            join: 'เชื่อมต่อบ้าน',
            post: 'ส่งแชทส่วนกลางครั้งแรก¹',
            music: 'เพิ่มเพลง',
            notes: 'เขียนโน้ต',
            upload: 'แชร์ไฟล์',
          }).map(([k, text]) => (
            <div class="mon-row mon-line" key={k}>
              {text}
              <b>{c[k as keyof typeof c] ?? '—'}</b>
            </div>
          ))}
          <p class="mon-note">¹ ครั้งแรกต่อการเชื่อมต่อในแต่ละวัน</p>
        </div>
        <div>
          <h3>รอบที่เริ่มตามเกมโต๊ะ</h3>
          {games.length === 0 && <p class="mon-note">ยังไม่มีรอบที่บันทึก</p>}
          {games.map(([k, n]) => (
            <div key={k} class="mon-row mon-line">
              {k.slice(5)}
              <b>{n}</b>
            </div>
          ))}
        </div>
        <div>
          <h3>ประมาณการคำขอ API</h3>
          {c.http ? (
            <>
              <p>≈ {(c.http * 10).toLocaleString('en-US')} คำขอ</p>
              <Estimate
                label="บาทต่อล้านคำขอ"
                quantity={c.http / 100000}
                note="คำนวณจากตัวอย่าง 10% ของ HTTP ที่มีเซสชันในช่วงนี้"
              />
            </>
          ) : (
            <p class="mon-note">ยังไม่มีตัวอย่าง API</p>
          )}
        </div>
      </div>
      <h3>เปรียบเทียบรุ่น Worker · 5 รุ่นล่าสุดที่พบในตัวอย่าง API</h3>
      {data.versions.length === 0 && <p class="mon-note">ยังไม่มีตัวอย่างที่ระบุรุ่นได้</p>}
      {data.versions.map((v) => (
        <div class="mon-row mon-line" key={v.version}>
          <code title={v.version}>{v.version.slice(0, 12)}</code>
          <span>{v.requests} ตัวอย่าง</span>
          <span>เฉลี่ย {Math.round(v.ms / v.requests)} ms</span>
          <span>
            5xx {v.errors} ({((100 * v.errors) / v.requests).toFixed(1)}%)
          </span>
          <span>ล่าสุด {date(v.latest)}</span>
        </div>
      ))}
    </>
  );
}

export function Analytics(props: Props) {
  const [open, toggle] = useState(false);
  const [hours, change] = useState('24');
  const data = useReading<MonitorAnalytics>(open ? `analytics?hours=${hours}` : '', props);
  return (
    <details class="mon-card mon-analysis" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>แนวโน้มการใช้งาน เกม และรุ่นระบบ</summary>
      {open && (
        <>
          <div class="mon-row mon-line">
            <label>
              ช่วงเวลา{' '}
              <select value={hours} onChange={(e) => change(e.currentTarget.value)}>
                <option value="1">1 ชั่วโมง</option>
                <option value="24">24 ชั่วโมง</option>
                <option value="168">7 วัน</option>
              </select>
            </label>
            <span>ถึงช่วง 5 นาทีล่าสุดที่สิ้นสุดแล้ว</span>
          </div>
          {data ? <Trends data={data} /> : <Pending failed={data === null} />}
        </>
      )}
    </details>
  );
}
