import { GAME_CATALOG } from '@tangwong/games';
import type { MonitorCloud, MonitorPeople, MonitorPerson } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  FEATURE_NAMES,
  hm,
  hours,
  KINDS,
  newcomers,
  PATHS,
  PEOPLE_MEASURES,
  peopleDays,
  ranked,
  SORTS,
  type SortKey,
  showPeople,
  size,
  sortPeople,
  sum,
  total,
  traffic,
  users,
  ZONE_NAMES,
} from '../lib/monitor-people';
import { cloudDays, num, scaleTop } from '../lib/monitor-status';
import { Chart } from './MonitorChart';
import { Bar, date, Head, Pending } from './MonitorKit';

const utcDate = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const gameNames = new Map(GAME_CATALOG.map((g) => [g.id, g.name]));
const game = (id: string) => gameNames.get(id) ?? id;
const feature = (id: string) => FEATURE_NAMES[id] ?? id;
export const PEOPLE_RANGES = [7, 30, 90] as const;
/** People shown before "show more". */
const PAGE = 30;

function Ranking({
  rows,
  name,
  unit,
}: {
  rows: [string, number][];
  name: (k: string) => string;
  unit: 'count' | 'sec';
}) {
  if (!rows.length) return <p class="mon-empty">ยังไม่มีข้อมูล</p>;
  const max = rows[0]![1];
  return (
    <>
      {rows.map(([k, v]) => (
        <Bar key={k} label={name(k)} value={v} max={max} text={unit === 'sec' ? hm(v) : num(v)} />
      ))}
    </>
  );
}

function Traffic({ values }: { values: Record<string, number> }) {
  const rows = PATHS.map(([p, label]) => [label, traffic(values, p)] as const).filter(([, t]) => Object.keys(t).length);
  if (!rows.length) return <p class="mon-empty">ยังไม่มีรายงานจากเบราว์เซอร์</p>;
  return (
    <table class="mon-table is-compact">
      <thead>
        <tr>
          <th>เส้นทาง</th>
          {KINDS.map(([, k]) => (
            <th key={k}>{k}</th>
          ))}
          <th>รวม</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, t]) => (
          <tr key={label}>
            <td>{label}</td>
            {KINDS.map(([k]) => (
              <td key={k} title="ส่ง / รับ">
                {t[k] ? `${size(t[k][0])} / ${size(t[k][1])}` : '–'}
              </td>
            ))}
            <td>{size(Object.values(t).reduce((n, [u, d]) => n + u + d, 0))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One person's detail: where their time went, what they used, their games and traffic. */
function Person({ p }: { p: MonitorPerson }) {
  const v = p.values;
  const games = ranked(v, 'g.');
  return (
    <div class="mon-detail">
      <div>
        <h4>เวลาตามพื้นที่</h4>
        <Ranking rows={ranked(v, 'z.')} name={(k) => ZONE_NAMES[k] ?? k} unit="sec" />
        <p class="mon-note">
          เปิดไมค์ {hm(v.mic ?? 0)} · กล้อง {hm(v.cam ?? 0)} · แชร์จอ {hm(v.share ?? 0)} · คุยในวงหรือสาย {hm(v.talk ?? 0)} ·
          ไม่อยู่หน้าจอ {hm(v.away ?? 0)}
        </p>
      </div>
      <div>
        <h4>ฟีเจอร์ที่ใช้</h4>
        <Ranking rows={ranked(v, 'f.')} name={feature} unit="count" />
      </div>
      <div>
        <h4>เกม</h4>
        {games.length ? (
          games.map(([g, n]) => (
            <Bar
              key={g}
              label={game(g)}
              value={n}
              max={games[0]![1]}
              text={`${num(n)} รอบ · ${hm(v[`gt.${g}`] ?? 0)}`}
            />
          ))
        ) : (
          <p class="mon-empty">ยังไม่ได้เล่นเกมโต๊ะ</p>
        )}
      </div>
      <div class="mon-detail-wide">
        <h4>Traffic เสียง วิดีโอ และจอ (ส่ง / รับ)</h4>
        <Traffic values={v} />
        <p class="mon-note">
          เข้าบ้าน {num(v.visits ?? 0)} ครั้ง · มือถือ {num(v['dev.m'] ?? 0)} · คอมพิวเตอร์ {num(v['dev.d'] ?? 0)} · วันที่เข้า{' '}
          {p.days.map((d) => date.format(d)).join(', ')}
        </p>
      </div>
    </div>
  );
}

function List({ people }: { people: MonitorPerson[] }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('online');
  const [more, setMore] = useState(false);
  const list = sortPeople(people, sort, query);
  const shown = more ? list : list.slice(0, PAGE);
  return (
    <div class="mon-card">
      <div class="mon-group-head">
        <h3>รายคน</h3>
        <div class="mon-tools">
          <input
            type="search"
            class="mon-input"
            placeholder="ค้นหาชื่อหรือบ้าน"
            aria-label="ค้นหาชื่อหรือบ้าน"
            value={query}
            onInput={(e) => setQuery(e.currentTarget.value)}
          />
          <label class="mon-pick">
            <span>เรียงตาม</span>
            <select value={sort} onChange={(e) => setSort(e.currentTarget.value as SortKey)}>
              {SORTS.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div class="mon-prow mon-cols" aria-hidden="true">
        <span>ชื่อ</span>
        <span>วันที่เข้า</span>
        <span>อยู่ในบ้าน</span>
        <span>คุย</span>
        <span>Traffic</span>
        <span>ใช้บ่อย</span>
      </div>
      {!shown.length && <p class="mon-empty">ไม่พบคนที่ตรงกับคำค้น</p>}
      {shown.map((p, i) => {
        const top = ranked(p.values, 'f.').slice(0, 3);
        return (
          <details class="mon-person" key={`${p.name}-${i}`}>
            <summary class="mon-prow">
              <span class="mon-who-name">
                <b>{p.name}</b>
                <small>{p.houses.join(', ')}</small>
              </span>
              <span data-label="วันที่เข้า">{num(p.days.length)} วัน</span>
              <span data-label="อยู่ในบ้าน">{hm(p.values.online ?? 0)}</span>
              <span data-label="คุย">{hm(p.values.talk ?? 0)}</span>
              <span data-label="Traffic">{size(sum(p.values, 'n.'))}</span>
              <span data-label="ใช้บ่อย">{top.length ? top.map(([k]) => feature(k)).join(', ') : '–'}</span>
            </summary>
            <Person p={p} />
          </details>
        );
      })}
      {list.length > PAGE && (
        <button type="button" class="mon-linkbtn" onClick={() => setMore(!more)}>
          {more ? 'แสดงน้อยลง' : `แสดงทั้งหมด ${num(list.length)} คน`}
        </button>
      )}
    </div>
  );
}

function Body({ data, now }: { data: MonitorPeople; now: number }) {
  const [metric, setMetric] = useState('people');
  const m = PEOPLE_MEASURES.find((x) => x.key === metric) ?? PEOPLE_MEASURES[0]!;
  const all = total(data.people);
  const points = peopleDays(data, m, now);
  const { fresh, back } = newcomers(data.people, data.from);
  const visits = all.visits ?? 0;
  const activeDays = data.people.reduce((n, p) => n + p.days.length, 0);
  const byHour = hours(all);
  const featureUsers = users(data.people, 'f.');
  const gameUsers = users(data.people, 'g.');
  const tiles: [string, string, string][] = [
    ['คนที่เข้ามา', num(data.people.length), `เฉลี่ยวันละ ${num(activeDays / Math.max(1, data.days))} คน`],
    ['เวลาอยู่ในบ้าน', hm(all.online ?? 0), `เฉลี่ยต่อคนต่อวันที่เข้า ${hm((all.online ?? 0) / Math.max(1, activeDays))}`],
    ['ครั้งที่เข้าบ้าน', num(visits), `ครั้งละ ${hm((all.online ?? 0) / Math.max(1, visits))}`],
    ['คนใหม่ในช่วงนี้', num(fresh), fresh ? `กลับมาอีกวัน ${num(back)} คน` : 'ไม่มีสมาชิกใหม่'],
  ];
  return (
    <>
      <div class="mon-trend-tiles is-static">
        {tiles.map(([label, value, note]) => (
          <div key={label}>
            <span>{label}</span>
            <b>{value}</b>
            <small>{note}</small>
          </div>
        ))}
      </div>
      <Chart
        title={m.label}
        points={points}
        top={scaleTop(points.map((p) => p.value))}
        format={(v) => showPeople(m, v)}
        when={(at) => date.format(at)}
        tick={(at) => date.format(at)}
        legend={m.parts?.names}
        extra={() =>
          `ทั้งช่วง ${showPeople(
            m,
            data.daily.reduce((n, d) => n + m.of(d), 0),
          )}`
        }
        tools={
          <label class="mon-pick">
            <span>ตัวชี้วัด</span>
            <select value={m.key} onChange={(e) => setMetric(e.currentTarget.value)}>
              {PEOPLE_MEASURES.map((x) => (
                <option value={x.key} key={x.key}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
        }
        note="รายวันตามเวลาไทย · แท่งลายเส้นคือวันก่อนเริ่มเก็บข้อมูล"
      />
      <div class="mon-groups">
        <div class="mon-card">
          <h3>การใช้ฟีเจอร์</h3>
          <Ranking
            rows={ranked(all, 'f.')}
            name={(k) => `${feature(k)} · ${num(featureUsers.get(k) ?? 0)} คน`}
            unit="count"
          />
        </div>
        <div class="mon-card">
          <h3>เวลาตามพื้นที่</h3>
          <Ranking rows={ranked(all, 'z.')} name={(k) => ZONE_NAMES[k] ?? k} unit="sec" />
          <p class="mon-note">
            เปิดไมค์ {hm(all.mic ?? 0)} · กล้อง {hm(all.cam ?? 0)} · แชร์จอ {hm(all.share ?? 0)} · คุยในวงหรือสาย{' '}
            {hm(all.talk ?? 0)} · นั่งโต๊ะทำงาน {hm(all.desk ?? 0)}
          </p>
        </div>
        <div class="mon-card">
          <h3>เกมโต๊ะ</h3>
          <Ranking
            rows={ranked(all, 'g.')}
            name={(k) => `${game(k)} · ${num(gameUsers.get(k) ?? 0)} คน · ${hm(all[`gt.${k}`] ?? 0)}`}
            unit="count"
          />
        </div>
      </div>
      <div class="mon-groups is-two">
        <Chart
          small
          title="ช่วงเวลาที่เข้าบ้าน"
          points={byHour.map((value, at) => ({ at, value }))}
          top={scaleTop(byHour)}
          format={num}
          when={(h) => `${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00 น. · ครั้งที่เข้า`}
          tick={(h) => `${String(h).padStart(2, '0')}:00`}
          note={`มือถือ ${num(all['dev.m'] ?? 0)} ครั้ง · คอมพิวเตอร์ ${num(all['dev.d'] ?? 0)} ครั้ง`}
        />
        <div class="mon-plot-card is-small">
          <div class="mon-group-head">
            <h4>Traffic เสียง วิดีโอ และจอ (ส่ง / รับ)</h4>
          </div>
          <Traffic values={all} />
          <p class="mon-note">ค่าประมาณจากสถิติ WebRTC ของเบราว์เซอร์ทุกนาที ยอดเรียกเก็บจริงอาจต่างออกไป</p>
        </div>
      </div>
      <List people={data.people} />
    </>
  );
}

export function People(props: {
  data: MonitorPeople | null | undefined;
  days: number;
  range: (d: number) => void;
  now: number;
  /** Called once the section comes near the screen: only then does the page read every house used in the range. */
  seen: () => void;
}) {
  const { data, seen } = props;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return seen();
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        watch.disconnect();
        seen();
      },
      { rootMargin: '400px 0px' },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [seen]);
  return (
    <section class="mon-section" id="people" aria-labelledby="people-title" ref={ref}>
      <Head
        id="people-title"
        title="ผู้ใช้และพฤติกรรม"
        note={
          data
            ? `รายคนตามชื่อสมาชิก จากบ้าน ${num(data.houses.read)} หลังที่ใช้งานในช่วงนี้${
                data.houses.partial ? ` (จาก ${num(data.houses.used)} หลัง)` : ''
              } · เก็บ 90 วัน · อัปเดตเมื่อกดอัปเดตข้อมูล`
            : 'รายคนตามชื่อสมาชิก เก็บ 90 วัน'
        }
      >
        <fieldset class="mon-seg">
          <legend class="mon-sr">ช่วงวันของผู้ใช้</legend>
          {PEOPLE_RANGES.map((d) => (
            <button type="button" key={d} aria-pressed={props.days === d} onClick={() => props.range(d)}>
              {d} วัน
            </button>
          ))}
        </fieldset>
      </Head>
      {data ? (
        data.people.length ? (
          <Body data={data} now={props.now} />
        ) : (
          <p class="mon-card mon-empty">ยังไม่มีข้อมูลการใช้งานในช่วงนี้</p>
        )
      ) : (
        <Pending failed={data === null} />
      )}
    </section>
  );
}

/** Cloudflare's own Realtime relay traffic for the account, when the Worker has an analytics token. */
export function Cloud({ data }: { data: MonitorCloud | null | undefined }) {
  if (data === undefined) return null;
  if (!data?.configured)
    return (
      <div class="mon-card mon-cloud">
        <h3>Traffic ที่ Cloudflare นับ (TURN และ SFU)</h3>
        <p class="mon-note">
          {data === null
            ? 'อ่านข้อมูลส่วนนี้ไม่ได้ในรอบนี้'
            : 'ยังไม่ได้ตั้งค่า ใส่ CF_ACCOUNT_ID และ CF_ANALYTICS_TOKEN (สิทธิ์ Account Analytics: Read) ที่ Worker เพื่อแสดงยอดจากบัญชี Cloudflare'}
        </p>
      </div>
    );
  const parts = [
    ['TURN', data.turn],
    ['SFU', data.sfu],
  ] as const;
  const month = parts.reduce((n, [, p]) => n + (p ? p.month.egress : 0), 0);
  const points = cloudDays(data, data.at);
  return (
    <div class="mon-card mon-cloud">
      <h3>Traffic ที่ Cloudflare นับ (TURN และ SFU)</h3>
      {parts.map(([name, p]) =>
        p ? (
          <Bar
            key={name}
            label={`${name} เดือนนี้ (ขาออก)`}
            value={p.month.egress}
            max={1e12}
            text={`${size(p.month.egress)} · ขาเข้า ${size(p.month.ingress)}`}
          />
        ) : (
          <p class="mon-note" key={name}>
            อ่านยอด {name} ไม่ได้
          </p>
        ),
      )}
      <p class="mon-note">
        ขาออกรวมเดือนนี้ {size(month)} จากโควตาฟรี 1,000 GB ต่อเดือนที่ TURN และ SFU ใช้ร่วมกัน (เกินคิด $0.05 ต่อ GB ตามราคาที่
        Cloudflare ประกาศ) · ตัวเลขจาก GraphQL Analytics ไม่ใช่ใบแจ้งหนี้ · เดือนตามเวลา UTC
      </p>
      <Chart
        small
        title="ขาออกรายวัน 30 วัน"
        points={points}
        top={scaleTop(points.map((p) => p.value))}
        format={size}
        when={(at) => `${utcDate.format(at)} (UTC)`}
        tick={(at) => utcDate.format(at)}
        legend={['TURN', 'SFU']}
      />
    </div>
  );
}
