import type { CalNoticeKind, LvNotice } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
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
import { TASK_KINDS, TASK_LOOK, taskNoticeLines, taskNoticeTarget } from '../lib/task-notices';
import { Icon } from './common';
import { PushSwitch, SettingGroup, SettingRow } from './Push';
import { RemindList } from './Remind';

const MailSettings = lazyOf(() => import('./MailSettings').then((m) => m.MailSettings));

const FILTERS: [NoticeFilter, string][] = [
  ['all', 'ทั้งหมด'],
  ['msg', 'ข้อความ'],
  ['at', '@ถึงฉัน'],
  ['call', 'เรียกและชวน'],
  ['task', 'งาน'],
];

/** The icon and the tile colour of each kind of notice. */
type Look = [icon: string, tone: string];
const LV_LOOK: Record<LvNotice['kind'], Look> = {
  wait: ['clock', 'peach'],
  ok: ['check', 'mint'],
  no: ['close', 'peach'],
  cancelled: ['close', 'sky'],
  auto: ['calendar', 'sky'],
};
const CAL_LOOK: Record<CalNoticeKind, Look> = {
  new: ['calendar', 'mint'],
  edit: ['pencil', 'sky'],
  gone: ['close', 'peach'],
  yes: ['check', 'mint'],
  maybe: ['help', 'sky'],
  no: ['close', 'peach'],
  soon: ['clock', 'peach'],
};
/** A notice of the server about leave or the calendar: words ready to show, and what it opens. */
type Told = { key: string; at: number; read: boolean; text: string; look: Look; open: () => void };

const LOOK: Record<NoticeKind, Look> = {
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

/** The tile colours of the bell as the settings rows name them. */
const TASK_TONE = { mint: 'leaf', lav: 'lav', peach: 'sun', sky: 'accent' } as const;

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
  /** A leave notice opens its request. */
  onLeave?: (req: number) => void;
  onClose: () => void;
  /** The "ระหว่างที่คุณไม่อยู่" card of this visit, when there is one: a line at the top opens it again. */
  away?: { count: number; since: string } | null;
  onAway?: () => void;
  /** A member's name by id, for task notices (the server sends ids only). */
  nameOf?: (uid: string) => string | undefined;
}) {
  const { house, onGo, onLeave, onClose, away, onAway, nameOf } = props;
  const [settings, setSettings] = useState(false);
  const [reminders, setReminders] = useState(false);
  const [filter, setFilter] = useState<NoticeFilter>('all');
  const all = house.visibleNotices.value;
  const unread = house.unseen.value;
  const tk = house.tasks.notices.value;
  const boards = house.tasks.boards.value;
  const lv = house.lvNotices.value;
  const cal = house.calNotices.value;
  const told: Told[] = [
    ...lv.items.map((n) => ({ ...n, key: `l${n.id}`, look: LV_LOOK[n.kind], open: () => onLeave?.(n.req) })),
    ...cal.items.map((n) => ({
      ...n,
      key: `c${n.id}`,
      look: CAL_LOOK[n.kind],
      open: () => onGo({ k: 'cal', id: n.item, own: n.own }),
    })),
  ];
  const freshTold = useRef(new Set<string>());
  for (const n of told) if (!n.read) freshTold.current.add(n.key);
  // the same for the server's task notices: they keep their dot until the bell is closed
  const freshTk = useRef(new Set<number>());
  for (const n of tk.items) if (!n.read) freshTk.current.add(n.id);
  // what was new at this opening keeps its dot until the bell is closed, though it counts as read once shown
  const fresh = useRef(new Set<number>());
  for (const n of all) if (!n.read) fresh.current.add(n.id);
  const [, redraw] = useState(0);
  useEffect(() => {
    if (unread && !settings) house.readNotices('all');
  }, [unread, settings]);
  useEffect(() => {
    house.tasks.loadNotices();
  }, []);
  // each line about a task ends with its board, whose name is not known before "งาน" was opened once
  const nameless = tk.items.length > 0 && !boards;
  useEffect(() => {
    if (nameless) house.tasks.loadBoards();
  }, [nameless]);
  useEffect(() => {
    if (lv.unread && !settings) house.send({ t: 'lv', action: { op: 'read' } });
  }, [lv.unread, settings]);
  useEffect(() => {
    if (cal.unread && !settings) house.send({ t: 'cal', req: 0, action: { op: 'read' } });
  }, [cal.unread, settings]);
  useEffect(() => {
    if (tk.unread && !settings) house.tasks.markRead();
  }, [tk.unread, settings]);
  const now = Date.now();
  type Row = {
    key: string;
    at: number;
    local?: Notice;
    task?: (typeof tk.items)[number];
    told?: Told;
  };
  const rows: Row[] = [
    ...all.filter((n) => noticeInFilter(n, filter)).map((n): Row => ({ key: `n${n.id}`, at: n.at, local: n })),
    ...(filter === 'all' || filter === 'task'
      ? tk.items.map((n): Row => ({ key: `t${n.id}`, at: n.at, task: n }))
      : []),
    ...(filter === 'all' ? told.map((n): Row => ({ key: n.key, at: n.at, told: n })) : []),
  ].sort((a, b) => b.at - a.at);
  const openTask = (n: (typeof tk.items)[number]) => {
    if (!n.read) house.tasks.markRead([n.id]);
    onClose();
    onGo(taskNoticeTarget(n));
  };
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
          <MailSettings house={house.id} />
          <SettingGroup title="งาน">
            {TASK_KINDS.map(([kind, label, hint]) => (
              <SettingRow
                key={kind}
                icon={TASK_LOOK[kind][0]}
                tone={TASK_TONE[TASK_LOOK[kind][1] as 'mint' | 'lav' | 'peach' | 'sky']}
                label={label}
                hint={hint}
                checked={!tk.off.includes(kind)}
                onChange={(on) => house.tasks.setNotify(kind, on)}
              />
            ))}
          </SettingGroup>
          <SettingGroup title="ในกระดิ่ง">
            <SettingRow
              icon="bell"
              label="รวมข้อความในห้องไว้ในกระดิ่ง"
              hint="แสดงห้องละหนึ่งบรรทัด สำหรับห้องที่เลือก “ตามค่าเริ่มต้น”"
              checked={house.roomNotices.value}
              onChange={(on) => {
                writeRoomNotices(on);
                house.roomNotices.value = on;
              }}
            />
            <SettingRow
              icon="userplus"
              label="แจ้งเมื่อมีคนเข้าบ้าน"
              hint="ปิดไว้ถ้าไม่อยากรู้ว่าใครเข้ามา"
              checked={house.joinNotices.value}
              onChange={(on) => house.setJoinNotices(on)}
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
          disabled={
            !all.some((n) => fresh.current.has(n.id)) &&
            !tk.items.some((n) => freshTk.current.has(n.id)) &&
            !freshTold.current.size
          }
          onClick={() => {
            house.readNotices('all');
            fresh.current.clear();
            freshTk.current.clear();
            freshTold.current.clear();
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
        {rows.map((r) => {
          const d = noticeDay(r.at, now);
          const head = d !== day;
          day = d;
          const t = r.task;
          const l = r.told;
          const [icon, tone] = l ? l.look : t ? TASK_LOOK[t.kind] : LOOK[r.local!.kind];
          const [title, sub] = l
            ? [l.text, '']
            : t
              ? taskNoticeLines(t, nameOf?.(t.actor), boards?.find((b) => b.id === t.board)?.name)
              : noticeLines(r.local!);
          const isNew = l
            ? freshTold.current.has(l.key)
            : t
              ? freshTk.current.has(t.id)
              : fresh.current.has(r.local!.id);
          return (
            <li key={r.key} class={head ? 'bp-first' : undefined}>
              {head && <h4>{d}</h4>}
              <button
                type="button"
                class={`bp-item${isNew ? ' new' : ''}`}
                onClick={() => {
                  if (l) {
                    onClose();
                    l.open();
                  } else if (t) openTask(t);
                  else open(r.local!);
                }}
              >
                <span class={`bp-ic t-${tone}`}>
                  <Icon name={icon} />
                </span>
                <span class="bp-t">
                  <b>{title}</b>
                  {sub && <small>{sub}</small>}
                </span>
                <time>{noticeAgo(r.at, now)}</time>
                {isNew && <i class="bp-dot" role="img" aria-label="ยังไม่อ่าน" />}
              </button>
            </li>
          );
        })}
        {!rows.length && (
          <li class="bp-empty">
            {all.length || tk.items.length || told.length ? 'ยังไม่มีการแจ้งเตือนประเภทนี้' : 'ยังไม่มีแจ้งเตือน'}
          </li>
        )}
      </ul>
    </div>
  );
}
