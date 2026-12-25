import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import {
  type Notice,
  type NoticeFilter,
  type NoticeKind,
  type NoticeTarget,
  noticeAgo,
  noticeDay,
  noticeInFilter,
  writeRoomNotices,
} from '../lib/notices';
import { Icon } from './common';
import { PushSwitch, SettingGroup, SettingRow } from './Push';
import { RemindList } from './Remind';

const FILTERS: [NoticeFilter, string][] = [
  ['all', 'ทั้งหมด'],
  ['msg', 'ข้อความ'],
  ['at', '@ถึงฉัน'],
  ['call', 'เรียกและชวน'],
];

/** The icon and the tile colour of each kind of notice. */
const LOOK: Record<NoticeKind, [icon: string, tone: string]> = {
  dm: ['chat', 'sky'],
  room: ['chat', 'sky'],
  mention: ['at', 'lav'],
  reply: ['reply', 'lav'],
  knock: ['knock', 'peach'],
  missed: ['phoneOff', 'peach'],
  invite: ['cards', 'peach'],
  event: ['calendar', 'mint'],
  join: ['userplus', 'mint'],
  info: ['bell', 'sky'],
};

/** Bold name first, then what happened; a notice with no name is one bold line. */
function noticeLines(n: Notice): [string, string] {
  if (n.who && n.text.startsWith(n.who)) return [n.who, n.text.slice(n.who.length).trim()];
  return [n.text, ''];
}

/**
 * The bell: what happened while I was here (kept on this device), newest first by day, with filters; a gear opens
 * the settings (Web Push while away, which kinds, and whether room messages come here too).
 */
export function BellPanel(props: {
  house: HouseSession;
  onGo: (t: NoticeTarget) => void;
  onClose: () => void;
  /** The "ระหว่างที่คุณไม่อยู่" card of this visit, when there is one: a line at the top opens it again. */
  away?: { count: number; since: string } | null;
  onAway?: () => void;
}) {
  const { house, onGo, onClose, away, onAway } = props;
  const [settings, setSettings] = useState(false);
  const [reminders, setReminders] = useState(false);
  const [filter, setFilter] = useState<NoticeFilter>('all');
  const all = house.visibleNotices.value;
  const unread = house.unseen.value;
  // what was new at this opening keeps its dot until the bell is closed, though it counts as read once shown
  const fresh = useRef(new Set<number>());
  for (const n of all) if (!n.read) fresh.current.add(n.id);
  const [, redraw] = useState(0);
  useEffect(() => {
    if (unread && !settings) house.readNotices('all');
  }, [unread, settings]);
  const now = Date.now();
  const list = all.filter((n) => noticeInFilter(n, filter));
  const open = (n: Notice) => {
    house.readNotices(n.id);
    if (!n.target) return;
    onClose();
    onGo(n.target);
  };
  if (settings)
    return (
      <div class="bellpop px bp">
        <div class="bp-h">
          <button type="button" class="icon-btn" aria-label="กลับไปรายการแจ้งเตือน" onClick={() => setSettings(false)}>
            <Icon name="back" />
          </button>
          <b>ตั้งค่าแจ้งเตือน</b>
        </div>
        <div class="bp-set">
          <PushSwitch house={house.id} />
          <SettingGroup title="ในกระดิ่ง">
            <SettingRow
              icon="bell"
              label="รวมข้อความในห้องไว้ในกระดิ่ง"
              hint="ห้องละหนึ่งบรรทัด ห้องที่ตั้งเป็น &quot;ตามค่าเริ่มต้น&quot; จะแสดงไว้ที่นี่"
              checked={house.roomNotices.value}
              onChange={(on) => {
                writeRoomNotices(on);
                house.roomNotices.value = on;
              }}
            />
          </SettingGroup>
        </div>
      </div>
    );
  if (reminders)
    return (
      <div class="bellpop px bp">
        <div class="bp-h">
          <button type="button" class="icon-btn" aria-label="กลับไปรายการแจ้งเตือน" onClick={() => setReminders(false)}>
            <Icon name="back" />
          </button>
          <b>เตือนไว้</b>
        </div>
        <RemindList
          house={house}
          onGo={(r) => {
            onClose();
            onGo({ k: 'conv', ...(r.with !== undefined ? { dm: r.with } : { ch: r.ch ?? 0 }), id: r.msg!.id });
          }}
        />
      </div>
    );
  let day = '';
  return (
    <div class="bellpop px bp">
      <div class="bp-h">
        <b>แจ้งเตือน</b>
        <button
          type="button"
          class="bp-read"
          disabled={!all.some((n) => fresh.current.has(n.id))}
          onClick={() => {
            house.readNotices('all');
            fresh.current.clear();
            redraw((x) => x + 1);
          }}
        >
          อ่านทั้งหมด
        </button>
        <button
          type="button"
          class="bp-read"
          onClick={() => {
            house.send({ t: 'remind.list' });
            setReminders(true);
          }}
        >
          เตือนไว้
        </button>
        <button type="button" class="icon-btn" aria-label="ตั้งค่าแจ้งเตือน" onClick={() => setSettings(true)}>
          <Icon name="cog" />
        </button>
      </div>
      <div class="bp-filt">
        {FILTERS.map(([k, label]) => (
          <button type="button" key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>
      {away && onAway && (
        <button
          type="button"
          class="bp-item bp-away"
          onClick={() => {
            onClose();
            onAway();
          }}
        >
          <span class="bp-ic t-mint">
            <Icon name="clock" />
          </span>
          <span class="bp-t">
            <b>ระหว่างที่คุณไม่อยู่</b>
            <small>
              {away.count} เรื่อง · ตั้งแต่ {away.since}
            </small>
          </span>
        </button>
      )}
      <ul class="bp-list">
        {list.map((n) => {
          const d = noticeDay(n.at, now);
          const head = d !== day;
          day = d;
          const [icon, tone] = LOOK[n.kind];
          const [title, sub] = noticeLines(n);
          const isNew = fresh.current.has(n.id);
          return (
            <li key={n.id} class={head ? 'bp-first' : undefined}>
              {head && <h4>{d}</h4>}
              <button type="button" class={`bp-item${isNew ? ' new' : ''}`} onClick={() => open(n)}>
                <span class={`bp-ic t-${tone}`}>
                  <Icon name={icon} />
                </span>
                <span class="bp-t">
                  <b>{title}</b>
                  {sub && <small>{sub}</small>}
                </span>
                <time>{noticeAgo(n.at, now)}</time>
                {isNew && <i class="bp-dot" role="img" aria-label="ยังไม่อ่าน" />}
              </button>
            </li>
          );
        })}
        {!list.length && <li class="bp-empty">{all.length ? 'ยังไม่มีแจ้งเตือนประเภทนี้' : 'ยังไม่มีแจ้งเตือน'}</li>}
      </ul>
    </div>
  );
}
