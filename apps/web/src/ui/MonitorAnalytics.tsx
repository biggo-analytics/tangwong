import { GAME_CATALOG } from '@tangwong/games';
import type { MonitorAnalytics, MonitorDetail } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { axisTop, bytes, num, percent, quality, series, type TrendKey } from '../lib/monitor-status';
import { Badge, Bar, clock, Estimate, Head, Pending, type Reading, stamp, useReading } from './MonitorKit';

const trends: { key: TrendKey; label: string; unit: string }[] = [
  { key: 'join', label: 'เข้าบ้าน', unit: 'ครั้ง' },
  { key: 'abnormal', label: 'หลุดผิดปกติ', unit: 'ครั้ง' },
  { key: 'http', label: 'ตัวอย่าง API', unit: 'ตัวอย่าง' },
  { key: 'http5xx', label: 'API ตอบ 5xx', unit: 'ครั้ง' },
];
const ranges = [
  ['1', '1 ชม.'],
  ['24', '24 ชม.'],
  ['168', '7 วัน'],
] as const;
const gameNames = new Map(GAME_CATALOG.map((g) => [g.id, g.name]));

/** A small line per metric. Gaps (no counters recorded) break the line instead of drawing zero. */
function Spark({ points, top }: { points: { value?: number }[]; top: number }) {
  let d = '';
  let pen = false;
  for (const [i, p] of points.entries()) {
    if (p.value === undefined) {
      pen = false;
      continue;
    }
    const x = points.length > 1 ? (100 * i) / (points.length - 1) : 50;
    d += `${pen ? 'L' : 'M'}${x.toFixed(1)} ${(30 - (28 * p.value) / top).toFixed(1)}`;
    pen = true;
  }
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function Trends({ data, health }: { data: MonitorAnalytics; health: string | null }) {
  const [metric, setMetric] = useState<TrendKey>('join');
  const [focus, select] = useState<number>();
  const points = series(data, metric);
  const top = axisTop(Math.max(0, ...points.map((p) => p.value ?? 0)));
  const active = points.find((p) => p.at === focus) ?? points.at(-1)!;
  const unit = trends.find((t) => t.key === metric)!.unit;
  const when = (at: number) => (data.step >= 21600000 ? stamp.format(at) : clock.format(at));
  const show = (v?: number) => (v === undefined ? 'ไม่มีข้อมูล' : `${num(v)} ${unit}`);
  const c = data.counts;
  const activity = (
    [
      ['join', 'เข้าบ้าน'],
      ['post', 'ส่งแชทส่วนกลางครั้งแรก¹'],
      ['music', 'เพิ่มเพลง'],
      ['notes', 'เขียนโน้ต'],
      ['upload', 'แชร์ไฟล์'],
    ] as const
  ).map(([k, label]) => [label, c[k] ?? 0] as const);
  const games = Object.entries(c)
    .filter(([k]) => k.startsWith('game.'))
    .map(([k, n]) => [gameNames.get(k.slice(5)) ?? k.slice(5), n ?? 0] as const)
    .sort((a, b) => b[1] - a[1]);
  const q = quality(c).flatMap((g) => g.metrics);
  const range = ['เวลาตอบเฉลี่ย', 'ตอบผิดพลาด (5xx)', 'หลุดผิดปกติ', 'Jitter เกิน 30 ms'].map(
    (label) => q.find((m) => m.label === label)!,
  );
  return (
    <>
      <div class="mon-trend-tiles">
        {trends.map((t) => {
          const p = series(data, t.key);
          return (
            <button type="button" key={t.key} aria-pressed={metric === t.key} onClick={() => setMetric(t.key)}>
              <span>{t.label}</span>
              <b>{num(c[t.key] ?? 0)}</b>
              <Spark points={p} top={axisTop(Math.max(0, ...p.map((x) => x.value ?? 0)))} />
            </button>
          );
        })}
      </div>
      <div class="mon-card mon-plot-card">
        <div class="mon-group-head">
          <h3>{trends.find((t) => t.key === metric)!.label}</h3>
          <span class="mon-readout" aria-live="polite">
            {stamp.format(active.at)}–{clock.format(active.at + data.step)} น. · <b>{show(active.value)}</b>
          </span>
        </div>
        <div class="mon-plot">
          <div class="mon-axis" aria-hidden="true">
            <span>{num(top)}</span>
            <span>{num(top / 2)}</span>
            <span>0</span>
          </div>
          <div class="mon-chart">
            {points.map((p) => (
              <button
                type="button"
                key={p.at}
                class={p.value === undefined ? 'is-gap' : ''}
                aria-label={`${stamp.format(p.at)} · ${show(p.value)}`}
                aria-pressed={active.at === p.at}
                onFocus={() => select(p.at)}
                onClick={() => select(p.at)}
                onMouseEnter={() => select(p.at)}
              >
                <span style={{ height: `${(100 * (p.value ?? 0)) / top}%` }} />
              </button>
            ))}
          </div>
        </div>
        <div class="mon-xaxis" aria-hidden="true">
          <span>{when(data.from)}</span>
          <span>{when(data.from + (data.until - data.from) / 2)}</span>
          <span>{when(data.until)} น.</span>
        </div>
        <p class="mon-note">ชี้หรือเลือกแท่งเพื่อดูค่าในช่วงนั้น · แท่งลายเส้นคือช่วงที่ไม่มีตัวนับบันทึก ไม่ใช่ศูนย์</p>
      </div>
      <div class="mon-groups">
        <div class="mon-card">
          <h3>กิจกรรมในช่วงนี้</h3>
          {activity.map(([label, n]) => (
            <Bar key={label} label={label} value={n} max={Math.max(1, ...activity.map((a) => a[1]))} text={num(n)} />
          ))}
          <p class="mon-note">¹ นับครั้งแรกต่อการเชื่อมต่อในแต่ละวัน</p>
        </div>
        <div class="mon-card">
          <h3>รอบที่เริ่มตามเกมโต๊ะ</h3>
          {!games.length && <p class="mon-empty">ยังไม่มีรอบที่บันทึก</p>}
          {games.map(([name, n]) => (
            <Bar key={name} label={name} value={n} max={games[0]?.[1] ?? 1} text={num(n)} />
          ))}
        </div>
        <div class="mon-card">
          <h3>คุณภาพตลอดช่วง</h3>
          {range.map((m) => (
            <div class={`mon-metric is-${m.level}`} key={m.label}>
              <span>
                {m.label}
                {m.detail && <small>{m.detail}</small>}
              </span>
              <b>{m.value}</b>
            </div>
          ))}
          {c.http ? (
            <Estimate
              label="บาทต่อล้านคำขอ"
              quantity={c.http / 100000}
              note={`คำขอทั้งหมดโดยประมาณ ≈ ${num(c.http * 10)} จากตัวอย่าง 10% ของ HTTP ที่มีเซสชัน`}
            />
          ) : (
            <p class="mon-note">ยังไม่มีตัวอย่าง API สำหรับประมาณการค่าใช้จ่าย</p>
          )}
        </div>
      </div>
      <div class="mon-card">
        <div class="mon-group-head">
          <h3>เปรียบเทียบรุ่น Worker</h3>
          <span class="mon-note-inline">5 รุ่นล่าสุดที่พบในตัวอย่าง API</span>
        </div>
        {data.versions.length ? (
          <div class="mon-scroll">
            <table class="mon-table">
              <thead>
                <tr>
                  <th scope="col">รุ่น</th>
                  <th scope="col">ตัวอย่าง</th>
                  <th scope="col">เวลาเฉลี่ย</th>
                  <th scope="col">5xx</th>
                  <th scope="col">พบล่าสุด</th>
                </tr>
              </thead>
              <tbody>
                {data.versions.map((v) => (
                  <tr key={v.version}>
                    <td>
                      <code title={v.version}>{v.version.slice(0, 12)}</code>
                      {health && (v.version.startsWith(health) || health.startsWith(v.version)) && (
                        <Badge level="ok">ให้บริการอยู่</Badge>
                      )}
                    </td>
                    <td>{num(v.requests)}</td>
                    <td>{num(v.ms / v.requests)} ms</td>
                    <td class={v.errors / v.requests > 0.01 ? 'is-warn' : ''}>
                      {num(v.errors)} ({percent(v.errors / v.requests)})
                    </td>
                    <td>{stamp.format(v.latest)} น.</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p class="mon-empty">ยังไม่มีตัวอย่างที่ระบุรุ่นได้</p>
        )}
      </div>
    </>
  );
}

export function Analytics(props: Reading & { health: string | null }) {
  const [hours, change] = useState('24');
  const data = useReading<MonitorAnalytics>(`analytics?hours=${hours}`, props);
  return (
    <section class="mon-section mon-analysis" id="trends" aria-labelledby="trends-title">
      <Head
        id="trends-title"
        title="แนวโน้มการใช้งาน"
        note={
          data
            ? `${stamp.format(data.from)} – ${stamp.format(data.until)} น. ถึงช่วง 5 นาทีล่าสุดที่จบแล้ว`
            : 'ตัวนับรายช่วง 5 นาที เก็บย้อนหลัง 7 วัน'
        }
      >
        <fieldset class="mon-seg">
          <legend class="mon-sr">ช่วงเวลา</legend>
          {ranges.map(([value, text]) => (
            <button type="button" key={value} aria-pressed={hours === value} onClick={() => change(value)}>
              {text}
            </button>
          ))}
        </fieldset>
      </Head>
      {data ? <Trends data={data} health={props.health} /> : <Pending failed={data === null} />}
    </section>
  );
}

const areas = { yard: 'ลานบ้าน', common: 'ส่วนกลางอื่น', meeting: 'ห้องประชุม', private: 'พื้นที่ส่วนตัว' };

export function HouseDetail(props: Reading & { id: string; space: number }) {
  const data = useReading<MonitorDetail>(`houses/${props.id}`, props);
  if (!data) return <Pending failed={data === null} />;
  const { files, zones } = data;
  const peak = Math.max(1, ...Object.values(zones));
  return (
    <div class="mon-detail">
      <div>
        <h4>สมาชิกที่กลับมาวันนี้</h4>
        {[1, 7, 30].map((age) => {
          const g = data.cohorts.find((c) => c.age === age);
          return (
            <Bar
              key={age}
              label={`เข้าร่วม ${age} วันก่อน`}
              value={g?.returned ?? 0}
              max={g?.members ?? 1}
              text={g ? `${g.returned} / ${g.members} (${Math.round((100 * g.returned) / g.members)}%)` : 'ไม่มีกลุ่มนี้'}
            />
          );
        })}
        <p class="mon-note">นับสมาชิกปัจจุบันที่ไม่ถูกระงับ แบ่งวันตาม UTC</p>
      </div>
      <div>
        <h4>ไฟล์ที่แชร์ · {num(files.fileCount)} ไฟล์</h4>
        <Bar
          label="โควตาไฟล์"
          value={files.used}
          max={files.quota}
          text={`${bytes(files.used)} / ${bytes(files.quota)}`}
        />
        <p class="mon-note">ฐานข้อมูลไฟล์รวมดัชนี {bytes(files.storageBytes)}</p>
        <Estimate
          quantity={(props.space + files.storageBytes) / 1e9}
          label="บาทต่อ GB ต่อเดือน"
          note="เฉพาะ SpaceDO และ FileDO หากขนาดคงที่ตลอดเดือน"
        />
      </div>
      <div>
        <h4>ความหนาแน่นขณะนี้</h4>
        <div class="mon-heat">
          {(Object.keys(areas) as Array<keyof typeof areas>).map((k) => (
            <div key={k} style={{ backgroundColor: `rgba(11, 122, 107, ${0.06 + (0.4 * zones[k]) / peak})` }}>
              <span>{areas[k]}</span>
              <b>{num(zones[k])}</b>
            </div>
          ))}
        </div>
        {data.meetingSizes.length > 0 && (
          <p class="mon-note">
            ห้องประชุมที่ใช้อยู่ {data.meetingSizes.length} ห้อง · จำนวนการเชื่อมต่อแต่ละห้อง {data.meetingSizes.join(' / ')}
          </p>
        )}
        <p class="mon-note">สีเข้มตามจำนวนการเชื่อมต่อเทียบกับพื้นที่ที่มีคนมากที่สุดในบ้าน รวมทุกห้องประเภทเดียวกัน</p>
      </div>
    </div>
  );
}
