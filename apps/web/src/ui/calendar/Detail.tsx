import type { CalEntry, CalItem, CalReply, CalScope, Member } from '@tangwong/protocol';
import { calHours, calRemindText, calRuleText, calWhen } from '@tangwong/protocol/calendar-words';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { linkify } from '../../lib/chat-links';
import type { HouseSession, LeaveGoal } from '../../lib/house';
import type { NoticeTarget } from '../../lib/notices';
import { toast } from '../../lib/store';
import { ConfirmButton, Icon, Modal } from '../common';
import { act, openItem } from './data';
import { iconOf, keyOf, kindName, layerOf, meets, openOf, whenOf } from './look';
import { type Anchor, Pop } from './Pop';

/** Ways from the calendar to where something lives. */
export interface Ways {
  go: (to: NoticeTarget) => void;
  openTab: (tab: string) => void;
  openLeave: (at: LeaveGoal) => void;
  enter: (zone: string) => void;
}
const ANSWERS: [CalReply, string, string][] = [
  ['yes', 'มา', 'check'],
  ['maybe', 'อาจจะมา', 'help'],
  ['no', 'ไม่มา', 'close'],
];
const SAID: Record<CalReply, string> = { yes: 'จะมา', maybe: 'อาจจะมา', no: 'ไม่มา' };
/** Names that stand there before the rest folds away. */
const NAMES = 6;
/** Several changes in a row are one question here too, but a shorter pause: my own answer shows after it. */
const AFTER_CHANGE = 80;

const Line = (p: { icon: string; label: string; children: ComponentChildren }) => (
  <div class="cal-line">
    <Icon name={p.icon} />
    <span class="sr-only">{p.label}</span>
    <div>{p.children}</div>
  </div>
);
/** Text of a member with its links, built as elements. */
const Linked = ({ text }: { text: string }) => (
  <>
    {linkify(text).map((part) =>
      typeof part === 'string' ? (
        part
      ) : (
        <a href={part.url} target="_blank" rel="noopener noreferrer">
          {part.url}
        </a>
      ),
    )}
  </>
);

/** The same day and time as Google's form wants them. */
function googleLink(item: CalItem, room: string, page: string) {
  const { title, day, days, t1, mins, place, note } = item.one ?? item;
  const stamp = (at: number) => new Date(at).toISOString().replace(/[-:]|\.000/g, '');
  const date = (at: number) => stamp(at).slice(0, 8);
  const midnight = Date.parse(day);
  const start = midnight + ((t1 ?? 0) - 420) * 60_000;
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates:
      t1 === undefined
        ? `${date(midnight)}/${date(midnight + (days ?? 1) * 86_400_000)}`
        : `${stamp(start)}/${stamp(start + (mins ?? 0) * 60_000)}`,
    location: [room, place].filter(Boolean).join(' · '),
    details: [note, page].filter(Boolean).join('\n\n'),
  });
  return `https://calendar.google.com/calendar/render?${query}`;
}

function People({ item, members }: { item: CalItem; members: Member[] }) {
  const [open, setOpen] = useState(false);
  const said = (answer?: CalReply) => item.guests.filter((g) => g.answer === answer);
  const waiting = item.all ? members.filter((m) => m.uid !== item.uid).length - item.guests.length : said().length;
  const count = [
    said('yes').length && `มา ${said('yes').length}`,
    said('maybe').length && `อาจจะมา ${said('maybe').length}`,
    said('no').length && `ไม่มา ${said('no').length}`,
    waiting > 0 && `ยังไม่ตอบ ${waiting}`,
  ].filter(Boolean);
  const shown = open ? item.guests : item.guests.slice(0, NAMES);
  return (
    <Line icon="friends" label="คนในนัด">
      <b>{item.all ? 'ชวนทั้งบ้าน' : `${item.guests.length + 1} คน`}</b>
      {(item.all || item.guests.length > 0) && <small>{count.join(' · ')}</small>}
      <ul class="cal-who">
        <li>
          {item.name} <small>คนสร้าง</small>
        </li>
        {shown.map((g) => (
          <li key={g.uid} class={g.answer ?? ''}>
            {g.name} <small>{g.answer ? SAID[g.answer] : 'ยังไม่ตอบ'}</small>
          </li>
        ))}
        {!open && item.guests.length > NAMES && (
          <li>
            <button type="button" class="lnk" onClick={() => setOpen(true)}>
              อีก {item.guests.length - NAMES} คน
            </button>
          </li>
        )}
      </ul>
    </Line>
  );
}

function Answer({ house, item }: { house: HouseSession; item: CalItem }) {
  const [busy, setBusy] = useState(false);
  // whoever has not answered at all does it for every time
  const [one, setOne] = useState(item.my !== 'ask');
  const reply = async (answer: CalReply) => {
    setBusy(true);
    const own = item.one && one ? { own: item.one.own } : {};
    if (await act(house, { op: 'answer', id: item.id, answer, ...own })) toast(`ตอบแล้วว่า${SAID[answer]}`);
    setBusy(false);
  };
  return (
    <div class="cal-ans">
      <b>{item.my === 'ask' ? 'คุณจะมาไหม' : 'คำตอบของคุณ'}</b>
      {item.one && (
        <fieldset class="tabs" aria-label="ตอบสำหรับ">
          <button type="button" aria-pressed={!one} onClick={() => setOne(false)}>
            ทุกครั้ง
          </button>
          <button type="button" aria-pressed={one} onClick={() => setOne(true)}>
            ครั้งนี้
          </button>
        </fieldset>
      )}
      <div class="cal-ansb">
        {ANSWERS.map(([answer, name, icon]) => (
          <button
            type="button"
            key={answer}
            class={`btn sm ${answer}`}
            aria-pressed={item.my === answer}
            disabled={busy}
            onClick={() => reply(answer)}
          >
            <Icon name={icon} />
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The tool of a team room that an entry comes from; of its tasks the very one. */
const teamTab = (e: CalEntry) =>
  `team:${e.team}${e.k === 'job' ? `:${e.id.slice(e.team!.length + 1)}` : `/${e.k === 'team' ? (e.list ? 'content' : 'calendar') : e.k}`}`;

/** The one way to where an entry lives. A meeting room has its own beside its name. */
function wayOf(e: CalEntry, { go, openTab, openLeave }: Ways): [name: string, open: () => void] | null {
  const [board = 0, card = 0] = e.id.split('.').map(Number);
  if (e.k === 'card' || e.k === 'check') return ['เปิดการ์ด', () => go({ k: 'task', board, card })];
  if (e.k === 'sprint') return ['เปิดบอร์ด', () => go({ k: 'task', board, card: 0 })];
  if (e.k === 'event') return ['เปิดนัดวง', () => go({ k: 'events', id: Number(e.id) })];
  if (e.k === 'room' && !e.busy) return ['ดูการจองห้อง', () => openTab('booking')];
  if (e.team) return ['เปิดพื้นที่ทีม', () => openTab(teamTab(e))];
  const { req } = e;
  if (req !== undefined) return [e.wait && !e.mine ? 'ตรวจใบลา' : 'เปิดใบลา', () => openLeave(req)];
  if (e.k === 'leave' && e.mine) return ['ดูใบลาของฉัน', () => openLeave('form')];
  return null;
}

/** What is off while an appointment or a task is on: a holiday, or somebody in it who is on leave. */
function Off({ e, item, rows }: { e: CalEntry; item: CalItem | null; rows: readonly CalEntry[] }) {
  if (e.k === 'leave' || e.k === 'holiday') return null;
  const who = item ? [item.uid, ...item.guests.filter((g) => g.answer !== 'no').map((g) => g.uid)] : (e.who ?? []);
  const all = item?.all ?? e.all;
  const off = rows.filter(
    (x) =>
      (x.k === 'holiday' || (x.k === 'leave' && !x.wait && !!x.uid && (all || who.includes(x.uid)))) && meets(e, x),
  );
  if (!off.length) return null;
  return (
    <Line icon="sun" label="วันหยุดและคนลา">
      {off.slice(0, NAMES).map((x) => (
        <p key={keyOf(x)}>
          {x.k === 'holiday' ? `ตรงกับวันหยุด ${x.title}` : x.title}
          {x.t1 !== undefined && ` ${calHours(x.t1, x.mins ?? 0)}`}
        </p>
      ))}
      {off.length > NAMES && <small>และลาอีก {off.length - NAMES} คน</small>}
    </Line>
  );
}

/** What one entry is about, beside it. An appointment is asked for in full; the rest says where it lives. */
export function Detail(
  p: {
    house: HouseSession;
    e: CalEntry;
    at: Anchor;
    sheet: boolean;
    /** Everything in the days that are shown. */
    rows: readonly CalEntry[];
    members: Member[];
    rooms: ReadonlyMap<string, string>;
    onEdit: (item: CalItem) => void;
    onCopy: (item: CalItem) => void;
    onDelete: (item: CalItem) => void;
    onClose: () => void;
  } & Ways,
) {
  const { house, e } = p;
  const mineToKeep = e.k === 'meet' || e.k === 'day';
  const [item, setItem] = useState<CalItem | null>(null);
  const moved = house.calMoved.value;
  const seen = useRef(moved);
  const online = house.status.value === 'open';
  useEffect(() => {
    if (!mineToKeep || !online) return;
    let live = true;
    const load = async () => {
      const got = await openItem(house, Number(e.id), e.own);
      if (!live) return;
      if (got) setItem(got);
      else p.onClose();
    };
    const timer = setTimeout(load, seen.current === moved ? 0 : AFTER_CHANGE);
    seen.current = moved;
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [moved, online]);

  const time = item?.one ?? item ?? e;
  const zone = time.zone ?? e.team;
  const names = (e.who ?? []).map((uid) => p.members.find((m) => m.uid === uid)?.name).filter(Boolean);
  const page = `${location.origin}/h/${house.id}?cal=${e.id}`;
  const file = `/api/houses/${house.id}/cal/${e.id}${e.own ? `?own=${e.own}` : ''}`;
  const way = wayOf(e, p);

  return (
    <Pop at={p.at} sheet={p.sheet} label={time.title} class="cal-detail" onClose={p.onClose}>
      <header data-l={layerOf(e)}>
        <i class="cal-edge" />
        <div>
          <h3>{time.title}</h3>
          <small>
            <Icon name={iconOf(e)} />
            {/* the room of a team has a line of its own */}
            {[kindName(e), (!e.team || e.k === 'trello') && e.board, e.list, e.done && 'เสร็จแล้ว', e.wait && openOf(e)]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
        {item?.can && (
          <>
            <button type="button" class="icon-btn" aria-label="แก้ไข" title="แก้ไข" onClick={() => p.onEdit(item)}>
              <Icon name="pencil" />
            </button>
            {item.rule ? (
              <button type="button" class="icon-btn" aria-label="ลบ" title="ลบ" onClick={() => p.onDelete(item)}>
                <Icon name="trash" />
              </button>
            ) : (
              <ConfirmButton
                class="icon-btn cal-del"
                icon="trash"
                label=""
                aria="ลบ"
                confirm="ลบเลย"
                onConfirm={() => p.onDelete(item)}
              />
            )}
          </>
        )}
        <button type="button" class="icon-btn" aria-label="ปิด" onClick={p.onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div class="cal-body">
        <Line icon="clock" label="เวลา">
          {item ? calWhen(time) : whenOf(e)}
        </Line>
        {item?.rule && (
          <Line icon="replay" label="ซ้ำ">
            {calRuleText(item.rule, item.day)}
            {item.one?.moved && <small>ครั้งนี้แก้แยกจากครั้งอื่น</small>}
          </Line>
        )}
        {zone && (
          <Line icon="meet" label="ห้อง">
            {p.rooms.get(zone) ?? 'ห้องประชุมที่ถูกรื้อไปแล้ว'}
            {p.rooms.has(zone) && !e.busy && (time.zone || e.k === 'team') && (
              <button type="button" class="btn sm" onClick={() => p.enter(zone)}>
                เข้าห้อง
              </button>
            )}
          </Line>
        )}
        {time.place && (
          <Line icon="pin" label="สถานที่">
            <Linked text={time.place} />
          </Line>
        )}
        <Off e={e} item={item} rows={p.rows} />
        {item?.kind === 'meet' && <People item={item} members={p.members} />}
        {!mineToKeep && names.length > 0 && (
          <Line icon="friends" label="คนที่เกี่ยวข้อง">
            {names.slice(0, 12).join(', ')}
            {names.length > 12 && ` และอีก ${names.length - 12} คน`}
          </Line>
        )}
        {item?.remind !== undefined && (
          <Line icon="bell" label="เตือน">
            เตือน{calRemindText(item.remind, item.t1 === undefined)}
          </Line>
        )}
        {(item ? item.vis === 'guests' : e.closed) && (
          <Line icon="lock" label="ใครเห็น">
            เห็นเฉพาะคนในนัด
          </Line>
        )}
        {item?.note && (
          <Line icon="note" label="รายละเอียด">
            <p class="cal-note">
              <Linked text={(item.one ?? item).note ?? ''} />
            </p>
          </Line>
        )}
        {e.busy && <p class="muted">คนที่นัดเลือกให้เห็นเฉพาะคนในนัด</p>}
        {mineToKeep && !item && <p class="muted">กำลังเปิด…</p>}
      </div>
      {item?.my && <Answer key={item.my} house={house} item={item} />}
      {e.url && (
        <a class="btn primary cal-way" href={e.url} target="_blank" rel="noopener noreferrer">
          {e.url.startsWith('https://trello.com/') ? 'เปิดใน Trello' : 'เปิดลิงก์'}
        </a>
      )}
      {way && (
        <button type="button" class={`btn${e.url ? '' : ' primary'} cal-way`} onClick={way[1]}>
          {way[0]}
        </button>
      )}
      {item && (
        <footer>
          <a href={googleLink(item, (zone && p.rooms.get(zone)) || '', page)} target="_blank" rel="noopener noreferrer">
            <Icon name="calendar" />
            Google
          </a>
          <a href={file} download>
            <Icon name="download" />
            ไฟล์ .ics
          </a>
          <button
            type="button"
            onClick={() => {
              const done = () => toast('คัดลอกลิงก์แล้ว');
              // a page that may not write there shows the link to be copied by hand
              if (navigator.clipboard) navigator.clipboard.writeText(page).then(done, () => toast(page, 8000));
              else toast(page, 8000);
            }}
          >
            <Icon name="link" />
            คัดลอกลิงก์
          </button>
          {item.kind === 'meet' && (
            <button type="button" onClick={() => p.onCopy(item)}>
              <Icon name="copy" />
              ทำซ้ำ
            </button>
          )}
        </footer>
      )}
    </Pop>
  );
}

const SCOPES: { id: CalScope; name: string; hint: string }[] = [
  { id: 'one', name: 'เฉพาะครั้งนี้', hint: 'ครั้งอื่นยังเหมือนเดิม' },
  { id: 'next', name: 'ครั้งนี้และหลังจากนี้', hint: 'ครั้งก่อนหน้ายังเหมือนเดิม' },
  { id: 'all', name: 'ทุกครั้ง', hint: 'รวมครั้งที่ผ่านไปแล้ว' },
];
/** Which times of something that repeats are meant. It is asked before a form opens, since one time has less to change. */
export function ScopeAsk(p: {
  title: string;
  danger?: boolean;
  onPick: (scope: CalScope) => void;
  onClose: () => void;
}) {
  return (
    <Modal open title={p.title} icon="replay" size="sm" sheet onClose={p.onClose}>
      <div class="cal-scope">
        {SCOPES.map(({ id, name, hint }) => (
          <button type="button" key={id} class={p.danger ? 'warn' : ''} onClick={() => p.onPick(id)}>
            <b>{name}</b>
            <small>{hint}</small>
          </button>
        ))}
      </div>
    </Modal>
  );
}
