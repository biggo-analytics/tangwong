import { GAME_CATALOG } from '@tangwong/games';
import type { MonitorAnalytics, MonitorDetail } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import {
  bytes,
  daily,
  gameMeasure,
  MEASURES,
  type Measure,
  num,
  percent,
  quality,
  scaleTop,
  series,
  show,
} from '../lib/monitor-status';
import { Chart, MetricRow, Spark } from './MonitorChart';
import { Badge, Bar, clock, date, Estimate, Head, Pending, type Reading, stamp, useReading } from './MonitorKit';

export const ranges = [
  ['1', '1 ชม.'],
  ['24', '24 ชม.'],
  ['168', '7 วัน'],
] as const;
const tiles = ['join', 'abnormalRate', 'httpMs', 'errorRate'];
const gameNames = new Map(GAME_CATALOG.map((g) => [g.id, g.name]));

/** The stored measures plus one per table game that has rounds in this range. */
export function measuresOf(data: MonitorAnalytics): Measure[] {
  const games = Object.keys(data.counts)
    .filter((k) => k.startsWith('game.'))
    .sort()
    .map((k) => gameMeasure(k, gameNames.get(k.slice(5)) ?? k.slice(5)));
  return [...MEASURES, ...games];
}

type TrendProps = { data: MonitorAnalytics; health: string | null; metric: string; pick: (key: string) => void };

function Trends({ data, health, metric, pick }: TrendProps) {
  const all = measuresOf(data);
  const m = all.find((x) => x.key === metric) ?? all[0]!;
  const points = series(data, m);
  const long = data.step >= 21600000;
  const c = data.counts;
  const groups = [...new Set(all.map((x) => x.group))];
  const activity = (['join', 'post', 'music', 'notes', 'upload'] as const).map(
    (k) => [MEASURES.find((x) => x.key === k)!, c[k] ?? 0] as const,
  );
  const games = Object.entries(c)
    .filter(([k]) => k.startsWith('game.'))
    .map(([k, n]) => [k, gameNames.get(k.slice(5)) ?? k.slice(5), n ?? 0] as const)
    .sort((a, b) => b[2] - a[2]);
  const q = quality(c).flatMap((g) => g.metrics);
  const overall = ['httpMs', 'errorRate', 'abnormalRate', 'jitterRate', 'voiceMissingRate', 'voiceMissingMs'].map(
    (key) => q.find((x) => x.key === key)!,
  );
  const releases = data.releases ?? [];
  const names = data.versions.map((v) => v.version.slice(0, 7));
  const rollout = series(data, MEASURES[0]!).map(({ at }) => {
    const inside = releases.filter((r) => r.at === at);
    return {
      at,
      value: inside.length ? inside.reduce((n, r) => n + r.requests, 0) : undefined,
      parts: data.versions.map((v) => inside.find((r) => r.version === v.version)?.requests ?? 0),
    };
  });
  const slotName = (at: number) => `${stamp.format(at)}–${clock.format(at + data.step)} น.`;
  const tick = (at: number) => (long ? date.format(at) : clock.format(at));
  return (
    <>
      <div class="mon-trend-tiles">
        {tiles.map((key) => {
          const t = all.find((x) => x.key === key)!;
          const p = series(data, t);
          return (
            <button type="button" key={key} aria-pressed={m.key === key} onClick={() => pick(key)}>
              <span>{t.label}</span>
              <b>{show(t, t.of(c))}</b>
              <Spark
                points={p}
                top={scaleTop(
                  p.map((x) => x.value),
                  t,
                )}
              />
            </button>
          );
        })}
      </div>
      <Chart
        title={m.label}
        points={points}
        top={scaleTop(
          points.map((p) => p.value),
          m,
        )}
        format={(v) => show(m, v)}
        when={slotName}
        tick={tick}
        guide={m.warn === undefined ? undefined : { value: m.warn, label: `เกณฑ์เฝ้าระวัง ${show(m, m.warn)}` }}
        extra={() => `ทั้งช่วง ${show(m, m.of(c))}`}
        tools={
          <label class="mon-pick">
            <span>ตัวชี้วัด</span>
            <select value={m.key} onChange={(e) => pick(e.currentTarget.value)}>
              {groups.map((g) => (
                <optgroup label={g} key={g}>
                  {all
                    .filter((x) => x.group === g)
                    .map((x) => (
                      <option value={x.key} key={x.key}>
                        {x.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
        }
        note={`${m.group}${m.note ? ` · ${m.note}` : ''} · ชี้หรือเลือกแท่งเพื่อดูค่าในช่วงนั้น · แท่งลายเส้นคือช่วงที่ไม่มีตัวนับหรือไม่มีตัวอย่าง ไม่ใช่ศูนย์`}
      />
      <div class="mon-groups">
        <div class="mon-card">
          <h3>กิจกรรมในช่วงนี้</h3>
          {activity.map(([x, n]) => (
            <button type="button" class="mon-barlink" key={x.key} onClick={() => pick(x.key)}>
              <Bar label={x.label} value={n} max={Math.max(1, ...activity.map((a) => a[1]))} text={num(n)} />
            </button>
          ))}
          <p class="mon-note">กดรายการเพื่อดูกราฟ · ส่งแชทนับครั้งแรกต่อการเชื่อมต่อในแต่ละวัน</p>
        </div>
        <div class="mon-card">
          <h3>รอบที่เริ่มตามเกมโต๊ะ</h3>
          {!games.length && <p class="mon-empty">ยังไม่มีรอบที่บันทึก</p>}
          {games.map(([key, name, n]) => (
            <button type="button" class="mon-barlink" key={key} onClick={() => pick(key)}>
              <Bar label={name} value={n} max={games[0]?.[2] ?? 1} text={num(n)} />
            </button>
          ))}
        </div>
        <div class="mon-card">
          <h3>คุณภาพตลอดช่วง</h3>
          {overall.map((x) => (
            <MetricRow key={x.label} m={x} pick={pick} />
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
          <>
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
                  {data.versions.map((v, i) => (
                    <tr key={v.version}>
                      <td>
                        {releases.length > 0 && <i class={`mon-swatch is-s${i % 5}`} />}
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
            {releases.length > 0 && (
              <Chart
                small
                title="ตัวอย่าง API ตามรุ่นในแต่ละช่วง"
                points={rollout}
                top={scaleTop(rollout.map((p) => p.value))}
                format={num}
                when={slotName}
                tick={tick}
                legend={names}
                note="ดูช่วงที่รุ่นใหม่เริ่มรับคำขอและรุ่นเก่าหมดไป"
              />
            )}
          </>
        ) : (
          <p class="mon-empty">ยังไม่มีตัวอย่างที่ระบุรุ่นได้</p>
        )}
      </div>
    </>
  );
}

type Props = {
  data: MonitorAnalytics | null | undefined;
  hours: string;
  range: (hours: string) => void;
  health: string | null;
  metric: string;
  pick: (key: string) => void;
};

export function Analytics({ data, hours, range, ...rest }: Props) {
  return (
    <section class="mon-section mon-analysis" id="trends" aria-labelledby="trends-title">
      <Head
        id="trends-title"
        title="แนวโน้มการใช้งาน"
        note={
          data
            ? `${stamp.format(data.from)} – ${stamp.format(data.until)} น. ถึงช่วง 5 นาทีล่าสุดที่จบแล้ว · ตัวนับเก็บย้อนหลัง 7 วัน`
            : 'ตัวนับรายช่วง 5 นาที เก็บย้อนหลัง 7 วัน'
        }
      >
        <fieldset class="mon-seg">
          <legend class="mon-sr">ช่วงเวลา</legend>
          {ranges.map(([value, text]) => (
            <button type="button" key={value} aria-pressed={hours === value} onClick={() => range(value)}>
              {text}
            </button>
          ))}
        </fieldset>
      </Head>
      {data ? <Trends data={data} {...rest} /> : <Pending failed={data === null} />}
    </section>
  );
}

const areas = { yard: 'ลานบ้าน', common: 'ส่วนกลางอื่น', meeting: 'ห้องประชุม', private: 'พื้นที่ส่วนตัว' };

/** A chart of new items per Thai day, switchable to the running total, over 30 or 90 days. */
export function Growth(props: {
  title: string;
  rows: { day: number; count: number }[];
  total?: number | null;
  now: number;
  unit: string;
  note?: string;
  small?: boolean;
  extra?: (at: number) => string | undefined;
}) {
  const [span, setSpan] = useState(30);
  const [sum, setSum] = useState(false);
  const points = daily(props.rows, span, props.now, props.total).map((p) => (sum ? { ...p, value: p.total } : p));
  return (
    <Chart
      small={props.small}
      title={props.title}
      points={points}
      top={scaleTop(points.map((p) => p.value))}
      format={num}
      when={(at) => `${date.format(at)} · ${sum ? 'สะสม' : 'ใหม่'}`}
      tick={(at) => date.format(at)}
      extra={(p) =>
        [sum ? undefined : `สะสม ${num(p.total ?? 0)} ${props.unit}`, props.extra?.(p.at)].filter(Boolean).join(' · ')
      }
      tools={
        <div class="mon-tools">
          <fieldset class="mon-seg is-small">
            <legend class="mon-sr">{`มุมมอง${props.title}`}</legend>
            <button type="button" aria-pressed={!sum} onClick={() => setSum(false)}>
              รายวัน
            </button>
            <button type="button" aria-pressed={sum} onClick={() => setSum(true)}>
              สะสม
            </button>
          </fieldset>
          <fieldset class="mon-seg is-small">
            <legend class="mon-sr">{`ช่วงวันของ${props.title}`}</legend>
            {[30, 90].map((d) => (
              <button type="button" key={d} aria-pressed={span === d} onClick={() => setSpan(d)}>
                {d} วัน
              </button>
            ))}
          </fieldset>
        </div>
      }
      note={props.note}
    />
  );
}

export function HouseDetail(props: Reading & { id: string; space: number; members: number; now: number }) {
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
        <p class="mon-note">นับสมาชิกปัจจุบันที่ไม่ถูกระงับ แบ่งวันตาม UTC ระบบเก็บผู้เข้าเฉพาะวันนี้ จึงไม่มีประวัติรายวัน</p>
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
            <div
              key={k}
              style={{
                backgroundColor: `color-mix(in srgb, var(--accent) ${6 + (24 * zones[k]) / peak}%, var(--card))`,
              }}
            >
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
        <p class="mon-note">สีเด่นขึ้นตามจำนวนการเชื่อมต่อเทียบกับพื้นที่ที่มีคนมากที่สุดในบ้าน รวมทุกห้องประเภทเดียวกัน</p>
      </div>
      {data.joins && (
        <div class="mon-detail-wide">
          <Growth
            small
            title="สมาชิกเข้าร่วมตามวัน"
            rows={data.joins}
            total={props.members}
            now={props.now}
            unit="คน"
            note="นับสมาชิกปัจจุบันที่ไม่ถูกระงับตามวันที่เข้าร่วม (เวลาไทย) สมาชิกที่ออกหรือถูกลบไม่อยู่ในกราฟ"
          />
        </div>
      )}
    </div>
  );
}
