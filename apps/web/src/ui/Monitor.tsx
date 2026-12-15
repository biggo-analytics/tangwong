import type { MonitorHouse, MonitorLive, MonitorOverview } from '@tangwong/protocol';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { Analytics, HouseDetail } from './MonitorAnalytics';
import { LivePanel } from './MonitorLive';
import { featureNames as labels, Operations } from './MonitorOperations';
import '../styles/monitor.css';

const time = new Intl.DateTimeFormat('th-TH', {
  day: 'numeric',
  month: 'short',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  timeZone: 'Asia/Bangkok',
});
const amount = new Intl.NumberFormat('en-US');
const bytes = (value: number) =>
  value < 1048576 ? `${Math.ceil(value / 1024)} KiB` : `${(value / 1048576).toFixed(2)} MiB`;

const categories: Record<string, string> = { bug: 'ปัญหาการใช้งาน', abuse: 'พฤติกรรมไม่เหมาะสม', privacy: 'ความเป็นส่วนตัว' };
type Query = { path: string[]; id: string; revision: number };
type Status = 'disabled' | 'denied' | 'busy' | 'error' | 'expired';
const messages: Record<Status, string> = {
  disabled: 'ยังไม่ได้เปิดใช้งานหน้าติดตามระบบ',
  denied: 'ต้องใช้บัญชีผู้ดูแลที่ได้รับสิทธิ์ผ่าน Cloudflare Access',
  busy: 'มีคำขอมากเกินไป กรุณาลองใหม่ในอีกหนึ่งนาที',
  error: 'อ่านข้อมูลไม่ได้ โปรดตรวจสอบการเชื่อมต่อแล้วลองใหม่',
  expired: 'หมดเวลาการแสดงข้อมูล กรุณาตรวจสอบสิทธิ์อีกครั้ง',
};

function Houses({ data, denied }: { data: MonitorOverview; denied: () => void }) {
  const [selected, expand] = useState<string>();
  const [order, setOrder] = useState<'online' | 'storageBytes' | 'members'>('online');
  const list = [...data.houses].sort((a, b) => b[order] - a[order]);
  const sum = (k: keyof Pick<MonitorHouse, 'online' | 'daily' | 'storageBytes'>) => list.reduce((n, h) => n + h[k], 0);
  return (
    <>
      <div class="mon-row mon-line">
        <span>
          อ่านได้ {list.length} จาก {list.length + data.unavailable.length} หลังในหน้านี้
        </span>
        <label>
          เรียงตาม{' '}
          <select value={order} onChange={(e) => setOrder(e.currentTarget.value as typeof order)}>
            <option value="online">การเชื่อมต่อ</option>
            <option value="members">สมาชิก</option>
            <option value="storageBytes">พื้นที่ฐานข้อมูล</option>
          </select>
        </label>
      </div>
      {data.unavailable.length > 0 && (
        <p class="mon-warning" role="alert">
          อ่านไม่ได้ {data.unavailable.length} หลัง · {data.unavailable.join(', ')} · ไม่รวมในยอดด้านล่าง
        </p>
      )}
      {list.length > 0 && (
        <>
          <div class="mon-row mon-totals">
            <span>เฉพาะบ้านที่อ่านได้ในหน้านี้</span>
            <span>
              เชื่อมต่อ <b>{sum('online')}</b>
            </span>
            <span>
              ผู้เข้าบ้านวันนี้รวม <b>{sum('daily')}</b>
            </span>
            <span>
              SpaceDO <b>{bytes(sum('storageBytes'))}</b>
            </span>
          </div>
          <div class="mon-grid mon-cols" aria-hidden="true">
            <span>บ้าน / รหัส</span>
            <span>สมาชิก</span>
            <span>ออนไลน์</span>
            <span>การเชื่อมต่อ</span>
            <span>วันนี้</span>
            <span>SpaceDO</span>
            <span>ความจุ</span>
          </div>
          {list.map((h) => {
            const high = h.online >= data.capacity * 0.9;
            return (
              <details
                key={h.id}
                open={selected === h.id}
                onToggle={(e) => {
                  const open = e.currentTarget.open;
                  expand((previous) => (open ? h.id : previous === h.id ? undefined : previous));
                }}
              >
                <summary class="mon-grid">
                  <span>
                    <strong>
                      <bdi>{h.name}</bdi>
                    </strong>
                    <code>{h.id}</code>
                  </span>
                  <span>
                    <i>สมาชิก</i>
                    {h.members}
                  </span>
                  <span>
                    <i>ออนไลน์</i>
                    {h.onlineUsers}
                  </span>
                  <span>
                    <i>การเชื่อมต่อ</i>
                    {h.online} / {data.capacity}
                    <progress max={data.capacity} value={h.online} aria-label="การเชื่อมต่อที่ใช้" />
                  </span>
                  <span>
                    <i>วันนี้</i>
                    {h.daily}
                  </span>
                  <span>
                    <i>SpaceDO</i>
                    {bytes(h.storageBytes)}
                  </span>
                  <span class={high ? 'mon-warn' : 'mon-ok'}>
                    {h.online >= data.capacity ? 'เต็ม' : high ? 'ใกล้เต็ม' : h.online ? 'มีที่ว่าง' : 'ว่าง'}
                  </span>
                </summary>
                <div class="mon-extra">
                  <span>สร้างเมื่อ {time.format(h.created)}</span>
                  <span>กิจกรรมล่าสุดโดยประมาณ {time.format(h.active)}</span>
                  <span>ระงับสมาชิก {h.banned} บัญชี</span>
                </div>
                {selected === h.id && (
                  <HouseDetail id={h.id} revision={data.at} space={h.storageBytes} denied={denied} />
                )}
              </details>
            );
          })}
          <p class="mon-note">
            ออนไลน์และผู้เข้าวันนี้นับบัญชีไม่ซ้ำภายในบ้านเดียวกัน ผู้ใช้หลายบ้านจะถูกนับซ้ำ ยอดวันนี้เริ่ม 07:00 น. เวลาไทย ขนาด SpaceDO ไม่รวมไฟล์
            โต๊ะเกม และธนาคาร
          </p>
        </>
      )}
    </>
  );
}

function Summary({ data, health }: { data: MonitorOverview; health: string | null }) {
  const pending = data.queue.reduce((n, r) => n + r.count, 0);
  const share = Math.round((100 * data.musicUnits) / data.musicLimit);
  return (
    <>
      <section class="mon-kpis" aria-label="ทั้งระบบ">
        {[
          ['บ้านในทะเบียน', amount.format(data.total), 'ทุกหน้า'],
          [
            'สถานะ API',
            health === null ? 'ตรวจไม่ได้' : 'ตอบสนอง',
            health === null ? 'ตรวจ /api/health ไม่สำเร็จ' : health ? `รุ่น ${health.slice(0, 12)}` : 'ไม่มีป้ายรุ่น',
          ],
          [
            'เรื่องที่รอตรวจ',
            amount.format(pending),
            data.queue[0] ? `เก่าสุด ${time.format(data.queue[0].oldest)}` : 'ไม่มีเรื่องค้าง',
          ],
          ['โควตาค้นเพลง', `${share}%`, `${amount.format(data.musicUnits)} / ${amount.format(data.musicLimit)} หน่วย`],
        ].map(([label, value, note]) => (
          <div class="mon-card" key={label}>
            <span>{label}</span>
            <strong class={value === 'ตรวจไม่ได้' || (label === 'โควตาค้นเพลง' && share >= 80) ? 'mon-warn' : ''}>
              {value}
            </strong>
            <small>{note}</small>
          </div>
        ))}
      </section>
      <section class="mon-sides">
        <div class="mon-card">
          <h2>สถานะฟีเจอร์</h2>
          {(Object.keys(labels) as Array<keyof typeof labels>).map((k) => (
            <div key={k} class="mon-row mon-line">
              <span>{labels[k]}</span>
              <b class={data.flags[k] ? 'mon-ok' : 'mon-warn'}>{data.flags[k] ? 'เปิด' : 'พักชั่วคราว'}</b>
            </div>
          ))}
        </div>
        <div class="mon-card">
          <h2>เรื่องค้างแยกตามประเภท</h2>
          {Object.entries(categories).map(([k, label]) => (
            <div key={k} class="mon-row mon-line">
              <span>{label}</span>
              <b>{data.queue.find((r) => r.category === k)?.count ?? 0}</b>
            </div>
          ))}
        </div>
        <div class="mon-card">
          <h2>ข้อมูลระบบ</h2>
          <div class="mon-row mon-line">
            <span>บัญชีที่ผูกช่องทางเข้าสู่ระบบ</span>
            <b>{data.linkedAccounts === null ? 'อ่านไม่ได้' : amount.format(data.linkedAccounts)}</b>
          </div>
          <div class="mon-row mon-line">
            <span>ฐานทะเบียนบ้าน</span>
            <b>{bytes(data.directoryBytes)}</b>
          </div>
          <div class="mon-row mon-line">
            <span>ขีดจำกัดต่อบ้าน</span>
            <b>{data.capacity} การเชื่อมต่อ</b>
          </div>
          <div class="mon-row mon-line">
            <span>เริ่มนับโควตาใหม่</span>
            <b>07:00 น. ไทย</b>
          </div>
        </div>
      </section>
    </>
  );
}

export function Monitor() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState<Query>({ id: '', path: [''], revision: 0 });
  const [snapshot, setSnapshot] = useState<{
    data: MonitorOverview;
    health: string | null;
    live: MonitorLive | null;
  }>();
  const [error, setError] = useState<Status>();
  const [busy, setBusy] = useState(true);
  const [auto, setAuto] = useState(false);
  const active = useRef<AbortController | null>(null);
  const denied = useCallback(() => {
    active.current?.abort();
    setSnapshot(undefined);
    setError('denied');
    setAuto(false);
  }, []);
  const page = query.path.length;
  const refresh = () => setQuery((q) => ({ ...q, revision: q.revision + 1 }));
  useEffect(() => {
    document.title = 'ตั้งวง · ติดตามระบบ';
    const hide = () => {
      active.current?.abort();
      setSnapshot(undefined);
      setError('expired');
      setAuto(false);
    };
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', back);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', back);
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
      if (current) setSnapshot({ data, health: version, live: metrics });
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
    const expiry = window.setTimeout(() => {
      active.current?.abort();
      setSnapshot(undefined);
      setError('expired');
      setAuto(false);
    }, 300000);
    return () => clearTimeout(expiry);
  }, [snapshot]);
  useEffect(() => {
    if (!auto || busy || !snapshot) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 60000);
    return () => clearInterval(timer);
  }, [auto, busy, snapshot]);
  function go(id: string, path = ['']) {
    setSnapshot(undefined);
    setBusy(true);
    setSearch(id);
    setQuery({ id, path, revision: 0 });
  }
  const data = snapshot?.data;
  return (
    <div class="monitor">
      <header>
        <div class="mon-wrap mon-row">
          <div class="mon-brand">
            <img src="/icons/icon-192.png" width="36" height="36" alt="" />
            ตั้งวง <span>ติดตามระบบ</span>
          </div>
          <div class="mon-toolbar">
            <span>{data?.operator ? 'ผู้ดูแลระบบ' : 'อ่านอย่างเดียว'}</span>
            {snapshot && <a href="/cdn-cgi/access/logout">ออกจากระบบ</a>}
          </div>
        </div>
      </header>
      <main class="mon-wrap">
        <div class="mon-row mon-intro">
          <div>
            <h1>ภาพรวมระบบ</h1>
            <span>
              {location.host}
              {data && ` · อัปเดต ${time.format(data.at)} น. เวลาไทย`}
            </span>
          </div>
          {data && (
            <div class="mon-toolbar">
              <label>
                <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.currentTarget.checked)} /> ทุก 1 นาที
              </label>
              <button type="button" disabled={busy} onClick={refresh}>
                อัปเดตข้อมูล
              </button>
            </div>
          )}
        </div>
        {busy && <p role="status">กำลังตรวจสอบข้อมูล…</p>}
        {error && (
          <section class="mon-card mon-empty">
            <p role="alert">{messages[error]}</p>
            {error === 'denied' ? (
              <a href="/admin">เข้าสู่ระบบผ่าน Cloudflare Access</a>
            ) : (
              <button type="button" onClick={refresh}>
                ลองอีกครั้ง
              </button>
            )}
          </section>
        )}
        {snapshot && data && (
          <>
            <LivePanel live={snapshot.live} />
            <Summary {...snapshot} />
            <Operations data={data} refresh={refresh} denied={denied} busy={busy} />
            <Analytics revision={data.at} denied={denied} />
            <section class="mon-card mon-houses">
              <div class="mon-row">
                <h2>บ้านและการใช้งาน</h2>
                <form
                  class="mon-toolbar"
                  onSubmit={(e) => {
                    e.preventDefault();
                    go(search.trim().toLowerCase());
                  }}
                >
                  <input
                    aria-label="รหัสบ้าน"
                    placeholder="รหัสบ้าน 10 ตัว"
                    type="search"
                    value={search}
                    pattern="[a-zA-Z0-9]{10}"
                    maxLength={10}
                    required
                    onInput={(e) => setSearch(e.currentTarget.value)}
                  />
                  <button type="submit" disabled={busy}>
                    ค้นหา
                  </button>
                  {query.id && (
                    <button type="button" class="mon-light" onClick={() => go('')}>
                      ดูทั้งหมด
                    </button>
                  )}
                </form>
              </div>
              {data.houses.length + data.unavailable.length === 0 ? (
                <p class="mon-empty">
                  {query.id ? 'ไม่พบรหัสบ้านในทะเบียน' : page === 1 ? 'ยังไม่มีบ้านในทะเบียน' : 'ไม่มีบ้านเพิ่มเติม'}
                </p>
              ) : (
                <Houses data={data} denied={denied} />
              )}
              {!query.id && (
                <div class="mon-row mon-pages">
                  <button
                    class="mon-light"
                    type="button"
                    disabled={page === 1 || busy}
                    onClick={() => go('', query.path.slice(0, -1))}
                  >
                    ก่อนหน้า
                  </button>
                  <span>หน้า {page}</span>
                  <button
                    type="button"
                    class="mon-light"
                    disabled={!data.next || busy}
                    onClick={() => go('', [...query.path, data.next!])}
                  >
                    ถัดไป
                  </button>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
