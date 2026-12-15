import type { MonitorLive, MonitorOverview } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  ago,
  bytes,
  environment,
  findings,
  type Level,
  num,
  overall,
  percent,
  type Section,
  type Snapshot,
  verdicts,
} from '../lib/monitor-status';
import { Analytics } from './MonitorAnalytics';
import { Houses } from './MonitorHouses';
import { Badge, Bar, clock, Head, seconds, stamp } from './MonitorKit';
import { Quality } from './MonitorLive';
import { Operations } from './MonitorOperations';
import '../styles/monitor.css';

const categories: Record<string, string> = { bug: 'ปัญหาการใช้งาน', abuse: 'พฤติกรรมไม่เหมาะสม', privacy: 'ความเป็นส่วนตัว' };
const sections: [Section, string][] = [
  ['overview', 'ภาพรวม'],
  ['quality', 'คุณภาพบริการ'],
  ['incidents', 'เหตุผิดปกติ'],
  ['trends', 'แนวโน้ม'],
  ['houses', 'บ้าน'],
  ['system', 'ระบบ'],
];
type Query = { path: string[]; id: string; revision: number };
type Status = 'disabled' | 'denied' | 'busy' | 'error' | 'expired';
const messages: Record<Status, string> = {
  disabled: 'ยังไม่ได้เปิดใช้งานหน้าติดตามระบบ',
  denied: 'ต้องใช้บัญชีผู้ดูแลที่ได้รับสิทธิ์ผ่าน Cloudflare Access',
  busy: 'มีคำขอมากเกินไป กรุณาลองใหม่ในอีกหนึ่งนาที',
  error: 'อ่านข้อมูลไม่ได้ โปรดตรวจสอบการเชื่อมต่อแล้วลองใหม่',
  expired: 'หมดเวลาการแสดงข้อมูล กรุณาตรวจสอบสิทธิ์อีกครั้ง',
};
// Only the operator's own choice to refresh every minute is remembered on this device. No monitor data is stored.
const AUTO = 'tw-monitor-auto';
const remembered = () => {
  try {
    return localStorage.getItem(AUTO) === '1';
  } catch {
    return false;
  }
};

function Overview({ snapshot, now }: { snapshot: Snapshot; now: number }) {
  const { data, live } = snapshot;
  const list = findings(snapshot, now);
  const state = overall(list);
  const serious = list.filter((f) => f.level === 'warn' || f.level === 'bad').length;
  const floor = live && live.sampled < live.known ? '≥ ' : '';
  const value = (n: number | undefined) => (live ? `${floor}${num(n ?? 0)}` : '—');
  const tiles: [string, string, string][] = [
    ['ผู้ใช้ออนไลน์', value(live?.users), live ? `บัญชีไม่ซ้ำ · ${value(live.connections)} การเชื่อมต่อ` : 'ไม่มีข้อมูลสด'],
    ['บ้านที่มีคนอยู่', value(live?.homes), `จาก ${num(data.total)} บ้านในทะเบียน`],
    ['อยู่ในห้องประชุม', value(live?.meeting), live ? `${value(live.rooms)} ห้องที่ใช้อยู่` : 'ไม่มีข้อมูลสด'],
    ['โต๊ะเกมที่เล่นอยู่', value(live?.games), 'นับโต๊ะที่มีรอบกำลังเล่น'],
  ];
  return (
    <section class="mon-section" id="overview" aria-labelledby="overview-title">
      <div class="mon-title">
        <h1 id="overview-title">ภาพรวมระบบ</h1>
        <p>
          {location.host} · ข้อมูล ณ {stamp.format(data.at)} น. เวลาไทย
        </p>
      </div>
      <div class={`mon-status is-${state}`}>
        <div class="mon-verdict">
          <span class="mon-light" aria-hidden="true" />
          <div>
            <strong>{verdicts[state]}</strong>
            <p>{serious ? `พบ ${serious} จุดที่ควรดูจากข้อมูลล่าสุด` : 'ไม่พบสิ่งผิดปกติจากข้อมูลล่าสุด'}</p>
          </div>
        </div>
        <ul class="mon-findings" aria-label="สิ่งที่ตรวจพบ">
          {list.map((f) => (
            <li key={f.text} class={`is-${f.level}`}>
              <a href={`#${f.section}`}>{f.text}</a>
            </li>
          ))}
          {!list.length && <li class="is-ok">API ตอบสนอง ไม่มีเหตุรอตรวจ และคุณภาพบริการ 5 นาทีล่าสุดอยู่ในเกณฑ์</li>}
        </ul>
      </div>
      <div class="mon-tiles">
        {tiles.map(([label, n, note]) => (
          <div class="mon-card mon-tile" key={label}>
            <span>{label}</span>
            <strong>{n}</strong>
            <small>{note}</small>
          </div>
        ))}
      </div>
      <div class="mon-media">
        <span>สื่อที่เปิดอยู่</span>
        <span>
          ไมค์ <b>{value(live?.microphones)}</b>
        </span>
        <span>
          กล้อง <b>{value(live?.cameras)}</b>
        </span>
        <span>
          แชร์จอ <b>{value(live?.shares)}</b>
        </span>
        {live && (
          <small>
            อ่านสดจาก {live.sampled} จาก {live.known} บ้านที่แจ้งว่ามีคนอยู่ (สูงสุด 40 หลังต่อครั้ง) · นับตามการเชื่อมต่อ
          </small>
        )}
      </div>
    </section>
  );
}

function System({ snapshot, now }: { snapshot: Snapshot; now: number }) {
  const { data, health } = snapshot;
  const share = data.musicLimit ? data.musicUnits / data.musicLimit : 0;
  const music: Level = share >= 0.95 ? 'bad' : share >= 0.8 ? 'warn' : 'ok';
  const pending = data.queue.reduce((n, r) => n + r.count, 0);
  const row = (label: string, value: ComponentChildren, key = label) => (
    <div class="mon-metric" key={key}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
  return (
    <section class="mon-section" id="system" aria-labelledby="system-title">
      <Head id="system-title" title="ระบบและข้อมูล" note="ค่าทั้งระบบ ไม่ขึ้นกับหน้าของรายการบ้าน" />
      <div class="mon-groups is-four">
        <div class="mon-card">
          <div class="mon-group-head">
            <h3>บริการ</h3>
            <Badge level={health === null ? 'bad' : 'ok'}>{health === null ? 'ตรวจไม่ได้' : 'ตอบสนอง'}</Badge>
          </div>
          {row('API (/api/health)', health === null ? 'ตรวจไม่สำเร็จ' : 'ตอบสนอง')}
          {row('รุ่นที่ให้บริการ', health ? <code title={health}>{health.slice(0, 12)}</code> : 'ไม่มีป้ายรุ่น')}
          {row('ขีดจำกัดต่อบ้าน', `${num(data.capacity)} การเชื่อมต่อ`)}
        </div>
        <div class="mon-card">
          <h3>ข้อมูลและบัญชี</h3>
          {row('บ้านในทะเบียน', `${num(data.total)} หลัง`)}
          {row('บัญชีที่ผูกช่องทางเข้าสู่ระบบ', data.linkedAccounts === null ? 'อ่านไม่ได้' : num(data.linkedAccounts))}
          {row('ฐานทะเบียนบ้าน', bytes(data.directoryBytes))}
        </div>
        <div class="mon-card">
          <div class="mon-group-head">
            <h3>โควตาค้นเพลงวันนี้</h3>
            <Badge level={music}>{percent(share)}</Badge>
          </div>
          <Bar
            label="ใช้ไปแล้ว"
            value={data.musicUnits}
            max={data.musicLimit}
            level={music}
            text={`${num(data.musicUnits)} / ${num(data.musicLimit)} หน่วย`}
          />
          <p class="mon-note">เริ่มนับใหม่ทุกวัน 07:00 น. เวลาไทย</p>
        </div>
        <div class="mon-card">
          <div class="mon-group-head">
            <h3>เรื่องแจ้งเข้ามารอตรวจ</h3>
            <Badge level={pending ? 'warn' : 'ok'}>{num(pending)} เรื่อง</Badge>
          </div>
          {Object.entries(categories).map(([k, label]) => {
            const r = data.queue.find((q) => q.category === k);
            return row(label, r ? `${num(r.count)} · เก่าสุด ${ago(r.oldest, now)}` : '0', k);
          })}
          <p class="mon-note">หน้านี้เห็นเฉพาะจำนวน อ่านเนื้อหาเรื่องได้ผ่านเครื่องมือผู้ดูแลเท่านั้น</p>
        </div>
      </div>
    </section>
  );
}

export function Monitor() {
  const [query, setQuery] = useState<Query>({ id: '', path: [''], revision: 0 });
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState<Status>();
  const [busy, setBusy] = useState(true);
  const [auto, setAuto] = useState(remembered);
  const [now, setNow] = useState(Date.now);
  const active = useRef<AbortController | null>(null);
  const resume = useRef(() => {});
  const denied = useCallback(() => {
    active.current?.abort();
    setSnapshot(undefined);
    setError('denied');
  }, []);
  const page = query.path.length;
  const refresh = () => setQuery((q) => ({ ...q, revision: q.revision + 1 }));
  // Coming back to a tab that hid its data: reload only if the operator asked for automatic updates.
  resume.current = () => {
    if (auto && error === 'expired' && !document.hidden) refresh();
  };
  useEffect(() => {
    document.title = 'ตั้งวง · ติดตามระบบ';
    const hide = () => {
      active.current?.abort();
      setSnapshot(undefined);
      setError('expired');
    };
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    const visible = () => resume.current();
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', back);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', back);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    const options: RequestInit = { signal: controller.signal, cache: 'no-store', redirect: 'manual' };
    setBusy(true);
    setError(undefined);
    let current = true;
    controller.signal.onabort = () => {
      current = false;
      setBusy(false);
    };
    const timeout = window.setTimeout(() => {
      controller.abort();
      setSnapshot(undefined);
      setError('error');
    }, 15000);
    const params = new URLSearchParams(query.id ? { id: query.id } : { after: query.path.at(-1)! });
    async function load() {
      const health = fetch('/api/health', options)
        .then(async (r) => {
          if (!r.ok) return null;
          const h = (await r.json()) as { ok: boolean; version: { tag: string; id: string } };
          return h.ok ? h.version.tag || h.version.id : null;
        })
        .catch(() => null);
      const response = await fetch(`/api/monitor/overview?${params}`, options);
      if (!current) return;
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
        setSnapshot(undefined);
        const status = response.status;
        setError(
          status === 404
            ? 'disabled'
            : status === 429
              ? 'busy'
              : status === 401 || status === 403 || status === 0 || response.ok
                ? 'denied'
                : 'error',
        );
        return;
      }
      const data = (await response.json()) as MonitorOverview;
      if (!current) return;
      const live = await fetch('/api/monitor/live', options).catch(() => null);
      if (!current) return;
      if (live && [0, 401, 403].includes(live.status)) {
        setSnapshot(undefined);
        setError('denied');
        return;
      }
      const metrics = live?.ok ? ((await live.json().catch(() => null)) as MonitorLive | null) : null;
      const version = await health;
      if (current) {
        setSnapshot({ data, health: version, live: metrics });
        setNow(Date.now());
      }
    }
    load()
      .catch(() => {
        if (current) {
          setSnapshot(undefined);
          setError('error');
        }
      })
      .finally(() => {
        clearTimeout(timeout);
        if (current) setBusy(false);
      });
    return () => {
      current = false;
      controller.signal.onabort = null;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [query]);
  useEffect(() => {
    if (!snapshot) return;
    // Data that nobody refreshed for five minutes leaves the screen; the next look checks Access again.
    const expiry = window.setTimeout(() => {
      active.current?.abort();
      setSnapshot(undefined);
      setError('expired');
    }, 300000);
    const tick = window.setInterval(() => setNow(Date.now()), 15000);
    return () => {
      clearTimeout(expiry);
      clearInterval(tick);
    };
  }, [snapshot]);
  useEffect(() => {
    if (!auto || busy || !snapshot) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 60000);
    return () => clearInterval(timer);
  }, [auto, busy, snapshot]);
  function go(id: string, path = ['']) {
    setBusy(true);
    setQuery((q) => ({ id, path, revision: q.revision }));
  }
  function toggle(on: boolean) {
    setAuto(on);
    try {
      localStorage.setItem(AUTO, on ? '1' : '0');
    } catch {
      // Private browsing: the choice lasts for this page only.
    }
  }
  const data = snapshot?.data;
  const env = environment(location.host);
  const open = data?.operations.incidents.filter((i) => i.state === 'open').length ?? 0;
  const stale = data ? now - data.at > 120000 : false;
  return (
    <div class="monitor">
      <header class="mon-top">
        <div class="mon-wrap">
          <div class="mon-brand">
            <img src="/icons/icon-192.png" width="32" height="32" alt="" />
            ตั้งวง <span>ศูนย์ติดตามระบบ</span>
          </div>
          <div class="mon-who">
            <span class={`mon-env is-${env.kind}`}>{env.label}</span>
            {data && <span>{data.operator ? 'ผู้ดูแลระบบ' : 'อ่านอย่างเดียว'}</span>}
            {snapshot && <a href="/cdn-cgi/access/logout">ออกจากระบบ</a>}
          </div>
        </div>
      </header>
      {snapshot && data && (
        <div class="mon-bar">
          <div class="mon-wrap">
            <nav aria-label="ส่วนของหน้า">
              {sections.map(([id, label]) => (
                <a href={`#${id}`} key={id}>
                  {label}
                  {id === 'incidents' && open > 0 && <b title="เหตุรอตรวจ">{open}</b>}
                </a>
              ))}
            </nav>
            <div class="mon-refresh">
              <span class={stale ? 'is-stale' : ''} title={`อัปเดต ${seconds.format(data.at)} น.`}>
                อัปเดต {clock.format(data.at)} น. · {ago(data.at, now)}
              </span>
              <label class="mon-switch">
                <input type="checkbox" checked={auto} onChange={(e) => toggle(e.currentTarget.checked)} />
                ทุก 1 นาที
              </label>
              <button type="button" class="mon-btn" disabled={busy} onClick={refresh}>
                {busy ? 'กำลังอัปเดต…' : 'อัปเดตข้อมูล'}
              </button>
            </div>
          </div>
        </div>
      )}
      <main class="mon-wrap">
        {busy && !snapshot && (
          <p role="status" class="mon-loading">
            กำลังตรวจสอบข้อมูล…
          </p>
        )}
        {error && (
          <section class="mon-card mon-gate">
            <p role="alert">{messages[error]}</p>
            {error === 'denied' ? (
              <a class="mon-btn" href="/admin">
                เข้าสู่ระบบผ่าน Cloudflare Access
              </a>
            ) : (
              <button type="button" class="mon-btn" onClick={refresh}>
                ลองอีกครั้ง
              </button>
            )}
          </section>
        )}
        {snapshot && data && (
          <>
            <Overview snapshot={snapshot} now={now} />
            <Quality live={snapshot.live} />
            <Operations data={data} refresh={refresh} denied={denied} busy={busy} />
            <Analytics revision={query.revision} denied={denied} health={snapshot.health} />
            <Houses
              data={data}
              busy={busy}
              now={now}
              page={page}
              searched={query.id}
              search={(id) => go(id)}
              previous={() => go('', query.path.slice(0, -1))}
              next={() => go('', [...query.path, data.next!])}
              denied={denied}
            />
            <System snapshot={snapshot} now={now} />
            <footer class="mon-foot">
              หน้านี้แสดงเฉพาะตัวเลขรวม ไม่มีชื่อสมาชิก ข้อความที่แจ้งเข้ามา หรือพิกัดในบ้าน ข้อมูลจะถูกซ่อนเมื่อไม่ได้อัปเดตเกิน 5 นาที
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
