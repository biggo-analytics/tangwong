import type { MonitorHouse, MonitorOverview } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { ago, bytes, capacity, num } from '../lib/monitor-status';
import { HouseDetail } from './MonitorAnalytics';
import { Badge, day, Head, stamp } from './MonitorKit';
import { MonitorPlan } from './MonitorPlan';

type Order = 'online' | 'onlineUsers' | 'members' | 'daily' | 'storageBytes' | 'active';
const orders: [Order, string][] = [
  ['online', 'การเชื่อมต่อ'],
  ['onlineUsers', 'ผู้ใช้ออนไลน์'],
  ['members', 'สมาชิก'],
  ['daily', 'ผู้เข้าวันนี้'],
  ['storageBytes', 'ขนาดข้อมูลบ้าน'],
  ['active', 'กิจกรรมล่าสุด'],
];
type Filter = 'all' | 'online' | 'crowded';

type Props = {
  data: MonitorOverview;
  busy: boolean;
  now: number;
  page: number;
  searched: string;
  search: (id: string) => void;
  previous: () => void;
  next: () => void;
  denied: () => void;
};

export function Houses({ data, busy, now, page, searched, search, previous, next, denied }: Props) {
  const [text, setText] = useState(searched);
  const [selected, expand] = useState<string>();
  const [order, setOrder] = useState<Order>('online');
  const [filter, setFilter] = useState<Filter>('all');
  const read = data.houses.length;
  const listed = read + data.unavailable.length;
  const level = (h: MonitorHouse) => capacity(h.online, data.capacity);
  const list = data.houses
    .filter((h) => filter === 'all' || (filter === 'online' ? h.online > 0 : h.online && level(h).level !== 'ok'))
    .sort((a, b) => b[order] - a[order]);
  const sum = (k: 'online' | 'onlineUsers' | 'daily' | 'storageBytes') => data.houses.reduce((n, h) => n + h[k], 0);
  const filters: [Filter, string, number][] = [
    ['all', 'ทั้งหมด', read],
    ['online', 'มีคนออนไลน์', data.houses.filter((h) => h.online > 0).length],
    ['crowded', 'เต็มหรือใกล้เต็ม', data.houses.filter((h) => h.online && level(h).level !== 'ok').length],
  ];
  return (
    <section class="mon-section mon-houses" id="houses" aria-labelledby="houses-title">
      <Head
        id="houses-title"
        title="บ้านและการใช้งาน"
        note={
          searched
            ? `ผลค้นหารหัส ${searched}`
            : `หน้า ${page} · อ่านได้ ${read} จาก ${listed} หลังในหน้านี้ · ทะเบียนทั้งหมด ${num(data.total)} หลัง`
        }
      >
        <form
          class="mon-search"
          onSubmit={(e) => {
            e.preventDefault();
            search(text.trim().toLowerCase());
          }}
        >
          <input
            aria-label="รหัสบ้าน"
            placeholder="ค้นหารหัสบ้าน 10 ตัว"
            type="search"
            value={text}
            pattern="[a-zA-Z0-9]{10}"
            maxLength={10}
            required
            onInput={(e) => setText(e.currentTarget.value)}
          />
          <button type="submit" class="mon-btn" disabled={busy}>
            ค้นหา
          </button>
          {searched && (
            <button
              type="button"
              class="mon-btn is-quiet"
              onClick={() => {
                setText('');
                search('');
              }}
            >
              ดูทั้งหมด
            </button>
          )}
        </form>
      </Head>
      <div class="mon-card">
        {listed === 0 ? (
          <p class="mon-empty">{searched ? 'ไม่พบรหัสบ้านในทะเบียน' : page === 1 ? 'ยังไม่มีบ้านในทะเบียน' : 'ไม่มีบ้านเพิ่มเติม'}</p>
        ) : (
          <>
            {data.unavailable.length > 0 && (
              <p class="mon-alert is-warn" role="alert">
                อ่านไม่ได้ {data.unavailable.length} หลัง · {data.unavailable.join(', ')} · ไม่รวมในยอดด้านล่าง
              </p>
            )}
            <div class="mon-sums">
              <span>
                การเชื่อมต่อ <b>{num(sum('online'))}</b>
              </span>
              <span>
                ผู้ใช้ออนไลน์ <b>{num(sum('onlineUsers'))}</b>
              </span>
              <span>
                ผู้เข้าวันนี้ <b>{num(sum('daily'))}</b>
              </span>
              <span>
                ข้อมูลบ้านรวม <b>{bytes(sum('storageBytes'))}</b>
              </span>
              <small>เฉพาะบ้านที่อ่านได้ในหน้านี้</small>
            </div>
            <div class="mon-filters">
              <fieldset class="mon-seg">
                <legend class="mon-sr">กรองบ้าน</legend>
                {filters.map(([key, label, n]) => (
                  <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                    {label} <b>{n}</b>
                  </button>
                ))}
              </fieldset>
              <label>
                เรียงตาม{' '}
                <select value={order} onChange={(e) => setOrder(e.currentTarget.value as Order)}>
                  {orders.map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {read > 0 && (
              <div class="mon-hrow mon-cols" aria-hidden="true">
                <span>บ้าน / รหัส</span>
                <span>สมาชิก</span>
                <span>ออนไลน์</span>
                <span>การเชื่อมต่อ</span>
                <span>วันนี้</span>
                <span>ข้อมูลบ้าน</span>
                <span>กิจกรรมล่าสุด</span>
                <span>สถานะ</span>
              </div>
            )}
            {read > 0 && !list.length && <p class="mon-empty">ไม่มีบ้านที่ตรงกับตัวกรองในหน้านี้</p>}
            {list.map((h) => {
              const cap = level(h);
              return (
                <details
                  key={h.id}
                  open={selected === h.id}
                  onToggle={(e) => {
                    const open = e.currentTarget.open;
                    expand((previous) => (open ? h.id : previous === h.id ? undefined : previous));
                  }}
                >
                  <summary class="mon-hrow">
                    <span class="mon-house">
                      <strong>
                        <bdi>{h.name}</bdi>
                      </strong>
                      <code>{h.id}</code>
                    </span>
                    <span>
                      <i>สมาชิก</i>
                      {num(h.members)}
                    </span>
                    <span>
                      <i>ออนไลน์</i>
                      {num(h.onlineUsers)}
                    </span>
                    <span class={`mon-cap is-${cap.level}`}>
                      <i>การเชื่อมต่อ</i>
                      {h.online} / {data.capacity}
                      <span class="mon-track" role="img" aria-label={`ใช้ ${h.online} จาก ${data.capacity} การเชื่อมต่อ`}>
                        <span style={{ width: `${Math.min(100, (100 * h.online) / data.capacity)}%` }} />
                      </span>
                    </span>
                    <span>
                      <i>วันนี้</i>
                      {num(h.daily)}
                    </span>
                    <span>
                      <i>ข้อมูลบ้าน</i>
                      {bytes(h.storageBytes)}
                    </span>
                    <span>
                      <i>กิจกรรมล่าสุด</i>
                      {h.online ? 'ตอนนี้' : ago(h.active, now)}
                    </span>
                    <span>
                      <Badge level={cap.level}>{cap.text}</Badge>
                    </span>
                  </summary>
                  <div class="mon-meta">
                    <span>สร้างเมื่อ {day.format(h.created)}</span>
                    <span>กิจกรรมล่าสุดโดยประมาณ {stamp.format(h.active)} น.</span>
                    <span>ระงับสมาชิก {h.banned} บัญชี</span>
                  </div>
                  {selected === h.id && data.operator && <MonitorPlan key={h.id} id={h.id} denied={denied} />}
                  {selected === h.id && (
                    <HouseDetail
                      id={h.id}
                      revision={data.at}
                      space={h.storageBytes}
                      members={h.members}
                      now={now}
                      denied={denied}
                    />
                  )}
                </details>
              );
            })}
          </>
        )}
        {!searched && (
          <div class="mon-pager">
            <button type="button" class="mon-btn is-quiet" disabled={page === 1 || busy} onClick={previous}>
              ก่อนหน้า
            </button>
            <span>หน้า {page}</span>
            <button type="button" class="mon-btn is-quiet" disabled={!data.next || busy} onClick={next}>
              ถัดไป
            </button>
          </div>
        )}
        <p class="mon-note">
          นับผู้ใช้ออนไลน์และผู้เข้าวันนี้ครั้งเดียวต่อบัญชีในแต่ละบ้าน บัญชีที่เข้าหลายบ้านจึงนับซ้ำ ยอดวันนี้เริ่ม 07:00 น. เวลาไทย ขนาดข้อมูลบ้านนับเฉพาะ
          SpaceDO ไม่รวมไฟล์ โต๊ะเกม และธนาคาร
        </p>
      </div>
    </section>
  );
}
