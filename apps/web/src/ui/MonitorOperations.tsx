import type {
  IncidentState,
  MonitorChange,
  MonitorHistory,
  MonitorIncident,
  MonitorOverview,
} from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { featureNames, incidentSlots, type Level, num, percent, scaleTop } from '../lib/monitor-status';
import { Chart } from './MonitorChart';
import { Badge, clock, date, Head, Pending, stamp } from './MonitorKit';

const states: Record<IncidentState, { text: string; level: Level }> = {
  open: { text: 'รอตรวจ', level: 'bad' },
  acknowledged: { text: 'รับทราบแล้ว', level: 'warn' },
  resolved: { text: 'ปิดเหตุแล้ว', level: 'ok' },
};
const actions = { open: 'เปิดเหตุอีกครั้ง', acknowledged: 'รับทราบเหตุ', resolved: 'ปิดเหตุ' };
const PAGE = 6;

function describe(c: MonitorChange) {
  if (c.kind === 'incident') return `${actions[c.state]} · ช่วง ${stamp.format(c.at)} น.`;
  return `${c.enabled ? 'เปิด' : 'พัก'}ฟีเจอร์ “${featureNames[c.name]}” ทั้งระบบ`;
}

const share = (x: { n: number; total: number }) => `${num(x.n)} จาก ${num(x.total)}`;
function causes(i: MonitorIncident): [string, string][] {
  const out: [string, string][] = [];
  if (i.slow) out.push(['API ช้า', `เฉลี่ย ${num(i.slow.ms)} ms · ชั่วโมงก่อนหน้า ${num(i.slow.baseline)} ms`]);
  if (i.failures)
    out.push(['API ผิดพลาด', `5xx ${share(i.failures)} ตัวอย่าง (${percent(i.failures.n / i.failures.total)})`]);
  if (i.jitter)
    out.push(['เสียงกระตุก', `jitter เกิน 30 ms ${share(i.jitter)} ตัวอย่าง (${percent(i.jitter.n / i.jitter.total)})`]);
  if (i.disconnect)
    out.push(['หลุดผิดปกติ', `${share(i.disconnect)} การออก (${percent(i.disconnect.n / i.disconnect.total)})`]);
  if (i.full) out.push(['บ้านเต็ม', `ปฏิเสธการเชื่อมต่อ ${num(i.full)} ครั้ง`]);
  return out;
}

type Props = {
  data: MonitorOverview;
  history: MonitorHistory | null | undefined;
  now: number;
  refresh: () => void;
  denied: () => void;
  busy: boolean;
};
const HOUR = 3600000;
const spans = { day: { text: '24 ชม.', step: HOUR, count: 24 }, week: { text: '7 วัน', step: 6 * HOUR, count: 28 } };

export function Operations({ data, history, now, refresh, denied, busy }: Props) {
  const [pending, send] = useState(false);
  const [message, report] = useState('');
  const [filter, choose] = useState<IncidentState | 'all'>('all');
  const [page, select] = useState(0);
  const [span, setSpan] = useState<keyof typeof spans>('day');
  const week = span === 'week';
  const incidents = week ? (history?.incidents ?? []) : data.operations.incidents;
  const current = new Set(data.operations.incidents.map((i) => i.at));
  const changes = history?.changes ?? data.operations.changes;
  const slots = incidentSlots(incidents, now, spans[span].step, spans[span].count);
  const tally = (key: keyof MonitorIncident) => incidents.filter((i) => i[key] !== undefined).length;
  const kinds: [string, number][] = [
    ['API ช้า', tally('slow')],
    ['API ผิดพลาด', tally('failures')],
    ['เสียงกระตุก', tally('jitter')],
    ['หลุดผิดปกติ', tally('disconnect')],
    ['บ้านเต็ม', tally('full')],
  ];
  const count = (s: IncidentState) => incidents.filter((i) => i.state === s).length;
  const shown = filter === 'all' ? incidents : incidents.filter((i) => i.state === filter);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const active = Math.min(page, pages - 1);
  async function submit(change: MonitorChange) {
    if (pending || busy || !window.confirm(`ยืนยัน${describe(change)}\n${location.host}`)) return;
    send(true);
    report('');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12000);
    try {
      const r = await fetch('/api/monitor/actions', {
        method: 'POST',
        redirect: 'manual',
        cache: 'no-store',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(change),
      });
      if ([0, 401, 403].includes(r.status)) return denied();
      if (r.status === 204) report(`บันทึกแล้ว · ${describe(change)}`);
      else if (r.status === 409) report('ข้อมูลเปลี่ยนไปแล้ว ระบบไม่ได้ทำรายการ โปรดตรวจสถานะล่าสุด');
      else throw new Error();
    } catch {
      report('ยังยืนยันผลไม่ได้ โปรดตรวจสถานะและประวัติก่อนสั่งซ้ำ');
    } finally {
      clearTimeout(timer);
      send(false);
    }
    refresh();
  }
  const filters: [IncidentState | 'all', string, number][] = [
    ['all', 'ทั้งหมด', incidents.length],
    ['open', 'รอตรวจ', count('open')],
    ['acknowledged', 'รับทราบแล้ว', count('acknowledged')],
    ['resolved', 'ปิดแล้ว', count('resolved')],
  ];
  return (
    <section class="mon-section mon-ops" id="incidents" aria-labelledby="incidents-title">
      <Head
        id="incidents-title"
        title="เหตุผิดปกติและการควบคุม"
        note="ระบบเปิดเหตุจากช่วง 5 นาทีที่จบแล้ว ดูย้อนหลังได้ 7 วันตามอายุตัวนับ รับทราบหรือปิดเหตุได้เฉพาะ 24 ชั่วโมงล่าสุด ถ้าพบปัญหาซ้ำในช่วงใหม่จะเปิดเหตุใหม่"
      >
        <fieldset class="mon-seg">
          <legend class="mon-sr">ช่วงของเหตุ</legend>
          {(Object.keys(spans) as Array<keyof typeof spans>).map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={span === key}
              onClick={() => {
                setSpan(key);
                select(0);
              }}
            >
              {spans[key].text}
            </button>
          ))}
        </fieldset>
      </Head>
      {message && (
        <p role="status" class="mon-alert is-info">
          {message}
        </p>
      )}
      <div class="mon-split">
        <div class="mon-card">
          {week && !history ? (
            <Pending failed={history === null} />
          ) : (
            <Chart
              small
              title={week ? 'เหตุต่อช่วง 6 ชั่วโมง' : 'เหตุต่อชั่วโมง'}
              points={slots}
              top={scaleTop(slots.map((p) => p.value))}
              format={num}
              when={(at) => `${stamp.format(at)}–${clock.format(at + spans[span].step)} น.`}
              tick={(at) => (week ? date.format(at) : clock.format(at))}
              legend={['รอตรวจ', 'รับทราบแล้ว', 'ปิดแล้ว']}
              tones={['is-bad', 'is-warn', 'is-ok']}
              note={`สาเหตุในช่วงนี้: ${kinds.map(([k, n]) => `${k} ${num(n)}`).join(' · ')} (เหตุหนึ่งมีได้หลายสาเหตุ)`}
            />
          )}
          <div class="mon-group-head">
            <h3>{week ? 'เหตุใน 7 วัน' : 'เหตุใน 24 ชั่วโมง'}</h3>
            <fieldset class="mon-seg">
              <legend class="mon-sr">กรองตามสถานะเหตุ</legend>
              {filters.map(([key, text, n]) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={filter === key}
                  onClick={() => {
                    choose(key);
                    select(0);
                  }}
                >
                  {text} <b>{n}</b>
                </button>
              ))}
            </fieldset>
          </div>
          {!shown.length && (
            <p class="mon-empty">
              {incidents.length ? 'ไม่มีเหตุในสถานะนี้' : `ไม่พบเหตุผิดปกติจากตัวอย่างใน${week ? ' 7 วัน' : ' 24 ชั่วโมง'}ที่ผ่านมา`}
            </p>
          )}
          <ol class="mon-incidents">
            {shown.slice(active * PAGE, active * PAGE + PAGE).map((i) => (
              <li key={i.at} class={`is-${states[i.state].level}`}>
                <div class="mon-incident-time">
                  <b>
                    {clock.format(i.at)}–{clock.format(i.at + 300000)} น.
                  </b>
                  <span>{date.format(i.at)}</span>
                </div>
                <div class="mon-incident-body">
                  <Badge level={states[i.state].level}>{states[i.state].text}</Badge>
                  {causes(i).map(([tag, text]) => (
                    <p key={tag}>
                      <b>{tag}</b> {text}
                    </p>
                  ))}
                </div>
                {data.operator && current.has(i.at) && (
                  <div class="mon-tools">
                    {(['acknowledged', 'resolved', 'open'] as IncidentState[])
                      .filter((s) => s !== i.state && (i.state === 'resolved' ? s === 'open' : s !== 'open'))
                      .map((state) => (
                        <button
                          type="button"
                          class={state === 'resolved' ? 'mon-btn' : 'mon-btn is-quiet'}
                          key={state}
                          disabled={pending || busy}
                          onClick={() => submit({ kind: 'incident', at: i.at, expected: i.state, state })}
                        >
                          {actions[state]}
                        </button>
                      ))}
                  </div>
                )}
              </li>
            ))}
          </ol>
          {shown.length > PAGE && (
            <div class="mon-pager">
              <button type="button" class="mon-btn is-quiet" disabled={!active} onClick={() => select(active - 1)}>
                เหตุใหม่กว่า
              </button>
              <span>
                {active + 1} / {pages}
              </span>
              <button
                type="button"
                class="mon-btn is-quiet"
                disabled={active + 1 >= pages}
                onClick={() => select(active + 1)}
              >
                เหตุเก่ากว่า
              </button>
            </div>
          )}
        </div>
        <div class="mon-stack">
          <div class="mon-card">
            <div class="mon-group-head">
              <h3>สวิตช์ฟีเจอร์ทั้งระบบ</h3>
              {!data.operator && <span class="mon-note-inline">อ่านอย่างเดียว</span>}
            </div>
            {(Object.keys(featureNames) as Array<keyof typeof featureNames>).map((name) => (
              <div class="mon-metric" key={name}>
                <span>{featureNames[name]}</span>
                <Badge level={data.flags[name] ? 'ok' : 'warn'}>{data.flags[name] ? 'เปิด' : 'พักชั่วคราว'}</Badge>
                {data.operator && (
                  <button
                    class="mon-btn is-quiet"
                    type="button"
                    disabled={pending || busy}
                    onClick={() =>
                      submit({ kind: 'feature', name, expected: data.flags[name], enabled: !data.flags[name] })
                    }
                  >
                    {data.flags[name] ? 'พัก' : 'เปิด'}
                    {featureNames[name]}
                  </button>
                )}
              </div>
            ))}
            <p class="mon-note">
              {data.operator
                ? 'มีผลกับคำขอใหม่และคงอยู่หลังเปลี่ยนรุ่น ตรวจสอบโฮสต์ในกล่องยืนยันก่อนกดตกลง'
                : 'การรับทราบเหตุและการเปลี่ยนสวิตช์ต้องใช้สิทธิ์ผู้ดูแลที่กำหนดแยก'}
            </p>
          </div>
          <div class="mon-card">
            <div class="mon-group-head">
              <h3>ประวัติการสั่งงาน</h3>
              <span class="mon-note-inline">
                {history ? `ทั้งหมด ${num(changes.length)} รายการใน 7 วัน` : '10 รายการล่าสุดใน 7 วัน'}
              </span>
            </div>
            {!changes.length && <p class="mon-empty">ยังไม่มีรายการ</p>}
            <ol class="mon-timeline is-scroll">
              {changes.map(({ at, change }, idx) => (
                <li key={`${at}-${idx}`}>
                  <time>{stamp.format(at)} น.</time>
                  <span>{describe(change)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
