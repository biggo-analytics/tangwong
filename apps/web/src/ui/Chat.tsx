import {
  type Channel,
  type ChatMsg,
  type DmMsg,
  GROUP_DEFAULT_NAME,
  MAX_GROUP_MEMBERS,
  MAX_MSG_CHARS,
  MENTION_HERE,
  type Member,
  MIN_GROUP_MEMBERS,
  type Pin,
  type Reactions,
  roleMention,
  type SavedItem,
  type ThreadSummary,
} from '@tangwong/protocol';
import { type ComponentChildren, Fragment } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { forwardText, msgLink, parseMsgParam } from '../lib/chat-links';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { plain, setMentionNames, setMentionRoles } from '../lib/markdown';
import { chatRoom, me, toast } from '../lib/store';
import '../styles/votes.css';
import { dayKey } from '../lib/day-label';
import { blockFrom, inOrder, joinsBlock } from '../lib/gh-block';
import { clock, storeGet, storeSet } from '../lib/util';
import { imagesOf } from '../lib/viewer';
import { STATUS_HEX, STATUS_TEXT } from '../world/engine';
import { ensurePerson } from '../world/people';
import '../styles/near-chat.css';
import { EmojiPicker, Ico, type MenuItem, MessageMenu, PinBar, quote, ReactionBar } from './ChatActions';
import { Composer, type ComposerApi } from './ChatComposer';
import { SchedBar } from './SchedBar';
import '../styles/chat-sched.css';
import { FilesLinks, SearchPane, SearchResults, useSearch } from './ChatFind';
import { ActivityPane, ThreadsPane } from './ChatOverview';
import '../styles/chat-edit.css';
import { HELP } from '../lib/manual';
import { followLatestOnResize, Md, ThreadPanel, ThreadSum } from './ChatThread';
import { HelpButton, Icon, Modal, Portrait } from './common';
import { DayLine, useCurrentDay, useDayTick } from './DayLine';
import { DeskWork, deskBody } from './DeskNote';
import { FeedGroup } from './FeedCard';
import { FileCard, FilesPane } from './Files';
import { RemindDialog, remindWhen } from './Remind';
import { DmNotifyMenu, RoomNotifyMenu } from './RoomNotify';

const VoteCard = lazyOf(() => import('./Votes').then((m) => m.VoteCard));
const LeaveCardRow = lazyOf(() => import('./LeaveForms').then((m) => m.LeaveCardRow), null);
const GithubRoomFeeds = lazyOf(() => import('./GithubRooms').then((m) => m.GithubRoomFeeds));

/** Make or change a chat room: its name and who may see it (staff always can). */
function RoomEditor(props: {
  house: HouseSession;
  room: Channel | null;
  members: Member[];
  self: string;
  /** Does this member see every room anyway (the seeall permission)? */
  seesAll: (uid: string) => boolean;
  /** May this person make a private room? Without it, a new room is always an open one. */
  canPrivate: boolean;
  onSave: (name: string, members: string[], open: boolean, about: string) => void;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(props.room?.name ?? '');
  const [picked, setPicked] = useState(new Set(props.room?.members ?? [props.self]));
  const [sure, setSure] = useState(false);
  const [about, setAbout] = useState(props.room?.about ?? '');
  // an existing room keeps its kind; a new one is private for whoever may make private rooms (as before) and open for everyone else
  const [open, setOpen] = useState(props.room ? !!props.room.open : !props.canPrivate);
  const toggle = (uid: string) => {
    const next = new Set(picked);
    if (next.has(uid)) next.delete(uid);
    else next.add(uid);
    setPicked(next);
  };
  return (
    <form
      class="roomedit"
      aria-label={props.room ? `ตั้งค่าห้อง ${props.room.name}` : 'สร้างห้องแชท'}
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) props.onSave(name.trim(), [...picked], open, about.trim());
      }}
    >
      <label>
        ชื่อห้อง
        <input
          value={name}
          maxLength={30}
          placeholder="เช่น ทีมออกแบบ"
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
        />
      </label>
      <label>
        ห้องนี้ไว้ทำอะไร (ไม่บังคับ)
        <input
          value={about}
          maxLength={120}
          placeholder="เช่น คุยเรื่องงานออกแบบ"
          onInput={(e) => setAbout((e.target as HTMLInputElement).value)}
        />
      </label>
      {!props.room && props.canPrivate && (
        <fieldset class="roomkind">
          <legend>ประเภทห้อง</legend>
          <label>
            <input type="radio" name="roomkind" checked={open} onChange={() => setOpen(true)} />
            ห้องเปิด ทุกคนในบ้านเข้าร่วมได้
          </label>
          <label>
            <input type="radio" name="roomkind" checked={!open} onChange={() => setOpen(false)} />
            ห้องส่วนตัว เลือกสมาชิกเอง
          </label>
        </fieldset>
      )}
      {open ? (
        <p class="hint">ทุกคนในบ้านอ่านย้อนหลังได้ก่อนเข้าร่วม ต้องเข้าร่วมก่อนส่งข้อความ</p>
      ) : (
        <fieldset>
          <legend>ใครเห็นห้องนี้ได้บ้าง</legend>
          <ul>
            {props.members.map((m) => (
              <li key={m.uid}>
                <label>
                  <input type="checkbox" checked={picked.has(m.uid)} onChange={() => toggle(m.uid)} />
                  {m.uid === props.self ? `${m.name} (คุณ)` : m.name}
                  {props.seesAll(m.uid) && <small>เห็นทุกห้อง</small>}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      {!open && <p class="hint">เจ้าของบ้านและคนที่มีสิทธิ์อ่านทุกห้องจะเห็นห้องนี้เสมอ คนอื่นที่ไม่ได้เลือกจะไม่เห็นชื่อห้อง</p>}
      {props.room && <GithubRoomFeeds house={props.house} room={props.room} />}
      <div class="roomedit-acts">
        {props.room &&
          (sure ? (
            <button type="button" class="btn sm stop" onClick={props.onDelete}>
              ยืนยันลบห้องและข้อความทั้งหมด
            </button>
          ) : (
            <button type="button" class="btn sm" onClick={() => setSure(true)}>
              ลบห้อง
            </button>
          ))}
        <span />
        <button type="button" class="btn sm" onClick={props.onCancel}>
          ยกเลิก
        </button>
        <button type="submit" class="btn sm primary" disabled={!name.trim()}>
          {props.room ? 'บันทึก' : 'สร้างห้อง'}
        </button>
      </div>
    </form>
  );
}

/** A group chat's settings: rename it, add people (up to 8), or leave. Nobody removes another person. */
function GroupEditor(props: {
  room: Channel;
  members: Member[];
  self: string;
  onSave: (name: string, added: string[]) => void;
  onLeave: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(props.room.name);
  const [added, setAdded] = useState<string[]>([]);
  const [sure, setSure] = useState(false);
  const inGroup = new Set(props.room.members);
  const room = MAX_GROUP_MEMBERS - props.room.members.length;
  return (
    <form
      class="roomedit"
      aria-label="ตั้งค่ากลุ่ม"
      onSubmit={(e) => {
        e.preventDefault();
        props.onSave(name.trim() || GROUP_DEFAULT_NAME, added);
      }}
    >
      <label>
        ชื่อกลุ่ม
        <input value={name} maxLength={30} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
      </label>
      <fieldset>
        <legend>
          คนในกลุ่ม {props.room.members.length} คน (เพิ่มได้อีก {room} คน)
        </legend>
        <ul>
          {props.members.map((m) => (
            <li key={m.uid}>
              <label>
                <input
                  type="checkbox"
                  checked={inGroup.has(m.uid) || added.includes(m.uid)}
                  disabled={inGroup.has(m.uid) || (!added.includes(m.uid) && added.length >= room)}
                  onChange={() =>
                    setAdded(added.includes(m.uid) ? added.filter((u) => u !== m.uid) : [...added, m.uid])
                  }
                />
                {m.uid === props.self ? `${m.name} (คุณ)` : m.name}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <p class="hint">สมาชิกใหม่อ่านย้อนหลังได้ เจ้าของบ้านและผู้ดูแลอ่านได้เฉพาะเมื่ออยู่ในกลุ่ม</p>
      <div class="roomedit-acts">
        {sure ? (
          <button type="button" class="btn sm stop" onClick={props.onLeave}>
            ยืนยันออกจากกลุ่ม
          </button>
        ) : (
          <button type="button" class="btn sm" onClick={() => setSure(true)}>
            ออกจากกลุ่ม
          </button>
        )}
        <span />
        <button type="button" class="btn sm" onClick={props.onCancel}>
          ยกเลิก
        </button>
        <button type="submit" class="btn sm primary">
          บันทึก
        </button>
      </div>
    </form>
  );
}

type Sel =
  | { k: 'room'; id: number }
  | { k: 'dm'; uid: string }
  | { k: 'pick' }
  | { k: 'browse' }
  | { k: 'files' }
  | { k: 'saved' }
  | { k: 'threads' }
  | { k: 'activity' }
  | null;

/** Width of the chat panel on a computer: the old fixed 640px is the least, 70% of the window the most. */
const CHAT_MIN_W = 640;
const CHAT_W_KEY = 'tw.chat.w';
/** The four message sizes (px) the font picker offers; the first is how the chat always looked. Kept on this device. */
export const CHAT_FONT_SIZES = [13, 15, 17, 19] as const;
const CHAT_FS_KEY = 'tw.chat.fs';
/** Below this window width the full page chat shows the middle column only, as the phone chat does. */
const FULL_MIN_W = 700;
const chatMaxW = () => Math.max(CHAT_MIN_W, Math.round(window.innerWidth * 0.7));
const clampW = (w: number) => Math.round(Math.min(chatMaxW(), Math.max(CHAT_MIN_W, w)));

type Line = Pick<DmMsg, 'id' | 'uid' | 'text' | 'at'> & {
  name?: string;
  scope?: string;
  file?: ChatMsg['file'];
  vote?: number;
  rx?: Reactions;
  parent?: number;
  also?: boolean;
  th?: ThreadSummary;
  edited?: number;
};
const OFFLINE_HEX = '#C7C3D6';
/** A phone, or a chat panel too narrow for two columns, shows one pane at a time. */
const isNarrow = (panelWidth: number) => window.innerWidth <= 860 || panelWidth < 520;

const preview = (m: { uid: string; text: string; file?: unknown } | undefined, self: string) =>
  m ? `${m.uid === self ? 'คุณ: ' : ''}${m.file ? `แนบไฟล์ ${m.text}` : plain(m.text)}` : '';

/** Four message sizes, in a small menu: the conversation header has no room for them in a row. */
function FontSizePicker(props: { index: number; onPick: (i: number) => void }) {
  const [open, setOpen] = useState(false);
  const sizes = (
    <fieldset class="fsz" aria-label="ขนาดตัวอักษร">
      {CHAT_FONT_SIZES.map((px, i) => (
        <button
          type="button"
          key={px}
          aria-pressed={props.index === i}
          aria-label={`ตัวอักษรขนาด ${i + 1} จาก ${CHAT_FONT_SIZES.length}`}
          style={{ fontSize: `${11 + i * 2}px` }}
          onClick={() => {
            props.onPick(i);
            setOpen(false);
          }}
        >
          ก
        </button>
      ))}
    </fieldset>
  );
  return (
    <span class="fszwrap">
      <button
        type="button"
        class="icon-btn"
        aria-label="ขนาดตัวอักษร"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">Aa</span>
      </button>
      {open && sizes}
    </span>
  );
}

/** Pick where to send a quoted copy of a message: a room or a person. */
function ForwardDialog(props: {
  line: { text: string; file?: unknown };
  fromDm: boolean;
  rooms: Channel[];
  people: Member[];
  onSend: (to: { k: 'room'; id: number } | { k: 'dm'; uid: string }) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const rooms = [{ id: 0, name: 'ห้องรวม' }, ...props.rooms].filter((r) => r.name.toLowerCase().includes(needle));
  const people = props.people.filter((p) => p.name.toLowerCase().includes(needle));
  return (
    <Modal open onClose={props.onClose} title="ส่งต่อข้อความ" icon="send" size="sm">
      <div class="fwd">
        <blockquote>{props.line.file ? `แนบไฟล์ ${props.line.text}` : props.line.text}</blockquote>
        {props.fromDm && <p class="hint">ข้อความนี้เป็นข้อความส่วนตัว ถ้าส่งต่อ ผู้รับจะอ่านได้</p>}
        <input
          data-initial-focus
          aria-label="ค้นหาห้องหรือชื่อ"
          placeholder="ค้นหาห้องหรือชื่อ"
          value={q}
          autoComplete="off"
          onInput={(e) => setQ((e.target as HTMLInputElement).value)}
        />
        <div class="fwd-list">
          <p class="csec2">ห้องแชท</p>
          {rooms.map((r) => (
            <button type="button" key={`r${r.id}`} class="citem" onClick={() => props.onSend({ k: 'room', id: r.id })}>
              <span class="chash">#</span>
              <span class="ctx">
                <b>{r.name}</b>
              </span>
            </button>
          ))}
          <p class="csec2">ข้อความส่วนตัว</p>
          {people.length === 0 && <p class="cnone">ไม่พบใคร</p>}
          {people.map((p) => (
            <button type="button" key={p.uid} class="citem" onClick={() => props.onSend({ k: 'dm', uid: p.uid })}>
              <span class="chash">@</span>
              <span class="ctx">
                <b>{p.name}</b>
              </span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/** "ส่งถึง: [face] ตุ่น … (2 คน)", live as people walk in and out of range; red when nobody is near. */
function NearTo({
  people,
  pid,
}: {
  people: { uid: string; name: string; sid: number }[];
  pid: (uid: string, name: string) => string;
}) {
  if (!people.length)
    return (
      <p class="near-to none" role="status">
        ไม่มีใครอยู่ใกล้คุณ ข้อความจะไม่ถึงใคร
      </p>
    );
  return (
    <p class="near-to" role="status">
      <span>ส่งถึง:</span>
      {people.map((p) => (
        <span class="nwho" key={p.sid}>
          <Portrait pid={pid(p.uid, p.name)} />
          {p.name}
        </span>
      ))}
      <span>({people.length} คน)</span>
    </p>
  );
}

/** "ถึง N คน" on a message to the people nearby; a tap shows who got it. */
function NearReach({ to, self, nameOf }: { uid: string; to: string[]; self: string; nameOf: (uid: string) => string }) {
  const [open, setOpen] = useState(false);
  const names = to.map((u) => (u === self ? 'คุณ' : nameOf(u)));
  return (
    <>
      <button type="button" class="near-reach" aria-expanded={open} onClick={() => setOpen(!open)}>
        ถึง {to.length} คน
      </button>
      {open && <div class="near-reached">{names.length ? `ส่งถึง: ${names.join(', ')}` : 'ไม่มีใครได้รับ'}</div>}
    </>
  );
}

export function ChatPanel({
  house,
  members: everyone,
  staff,
  onClose,
  onSent,
  onLeave,
}: {
  house: HouseSession;
  /** Everyone in the house, for picking who sees a room and who to message. */
  members: Member[];
  /** People with the chat permission make, change and delete rooms and others' messages. */
  staff: boolean;
  onClose: () => void;
  onSent: (t: string) => void;
  /** The house uses the leave form: `/ลา` opens it. */
  onLeave?: (() => void) | undefined;
}) {
  const root = useRef<HTMLElement>(null);
  const [full, setFull] = useState(false);
  const fullRef = useRef(false);
  fullRef.current = full;
  const [fs, setFs] = useState(() => {
    const i = Number(storeGet<unknown>(CHAT_FS_KEY, 0));
    return Number.isInteger(i) && i >= 0 && i < CHAT_FONT_SIZES.length ? i : 0;
  });
  const [narrow, setNarrow] = useState(() => isNarrow(window.innerWidth - 28));
  // two columns open on the whole-house chat; one pane starts on the list
  const [sel, setSel] = useState<Sel>(() => (isNarrow(window.innerWidth - 28) ? null : { k: 'room', id: 0 }));
  const [scope, setScope] = useState<'all' | 'near'>('all');
  const [editing, setEditing] = useState<'new' | number | null>(null);
  // "new message" can pick several people for a group chat
  const [grpPick, setGrpPick] = useState<string[] | null>(null);
  const [grpName, setGrpName] = useState('');
  const [find, setFind] = useState('');
  const [over, setOver] = useState(false);
  // files chosen, pasted or dropped wait here (per conversation) until Send
  const [menu, setMenu] = useState<{ m: Line; x: number; y: number; inThread: boolean } | null>(null);
  const [picking, setPicking] = useState<{ m: Line; x: number; y: number } | null>(null);
  const [forwardOf, setForwardOf] = useState<Line | null>(null);
  /** The message of mine being edited in place, and what is typed so far. */
  const [editMsg, setEditMsg] = useState<{ id: number; text: string } | null>(null);
  const [remindOf, setRemindOf] = useState<Line | null>(null);
  const [flash, setFlash] = useState(0);
  const [tab, setTab] = useState<'msgs' | 'files'>('msgs');
  const [convSearch, setConvSearch] = useState(false);
  const [filesManage, setFilesManage] = useState(false);
  const gsearch = useSearch(house, null);
  const [dividerId, setDividerId] = useState(0);
  const [wide, setWide] = useState(() => clampW(storeGet(CHAT_W_KEY, CHAT_MIN_W)));
  const composerApi = useRef<ComposerApi | null>(null);
  const [thread, setThread] = useState<{ key: string; parent: number } | null>(null);
  const foldKey = `tw.chat.fold.${me.value?.uid ?? ''}`;
  const [fold, setFold] = useState<Record<string, boolean>>(() => storeGet(foldKey, {}));
  const toggleFold = (k: string) => {
    const next = { ...fold, [k]: !fold[k] };
    setFold(next);
    storeSet(foldKey, next);
  };
  const list = useRef<HTMLOListElement>(null);
  const findBox = useRef<HTMLInputElement>(null);
  const allRooms = house.channels.value;
  // group chats sit with the private messages, not in the list of rooms
  const rooms = allRooms.filter((c) => !c.group);
  const groups = allRooms.filter((c) => c.group);
  const roomId = sel?.k === 'room' ? sel.id : -1;
  useEffect(() => {
    chatRoom.value = Math.max(0, roomId);
  }, [roomId]);
  const current = allRooms.find((c) => c.id === roomId);
  const peerUid = sel?.k === 'dm' ? sel.uid : '';
  const self = me.value!;
  const byUid = new Map(everyone.map((m) => [m.uid, m]));
  const online = new Map(house.roster.value.map((p) => [p.uid, p]));
  const dms = house.dms.value;
  const rosterOf = (uid: string) => online.get(uid);
  const nameOf = (uid: string) => byUid.get(uid)?.name ?? rosterOf(uid)?.name ?? 'อดีตสมาชิก';
  const pidOf = (uid: string, name: string) =>
    ensurePerson(
      uid,
      name,
      byUid.get(uid)?.look ??
        rosterOf(uid)?.look ??
        (uid === self.uid ? self.look : { skin: 2, hair: 1, style: 'short', shirt: 7, pattern: 'none' }),
    );
  const markOf = (k: string) =>
    house.marks.value.find((x) =>
      k.startsWith('room:') ? x.with === undefined && (x.ch ?? 0) === Number(k.slice(5)) : x.with === k.slice(3),
    );
  const key = sel?.k === 'room' ? `room:${sel.id}` : sel?.k === 'dm' ? `dm:${sel.uid}` : null;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const docEl = document.documentElement;
    const check = () => {
      // the full page chat is one column only on a small window, and the panel's own width does not count
      const narrow = fullRef.current ? window.innerWidth < FULL_MIN_W : isNarrow(el.clientWidth);
      setNarrow(narrow);
      // on a computer the toasts move to the left of the panel, so they never cover its search box
      if (narrow) docEl.classList.remove('chat-docked');
      else {
        docEl.style.setProperty('--chat-left', `${Math.round(el.getBoundingClientRect().left)}px`);
        docEl.classList.add('chat-docked');
      }
    };
    const ro = new ResizeObserver(check);
    ro.observe(el);
    window.addEventListener('resize', check);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', check);
      docEl.classList.remove('chat-docked');
    };
  }, []);
  // going in or out of the full page changes how many columns fit
  useEffect(() => {
    const el = root.current;
    setNarrow(full ? window.innerWidth < FULL_MIN_W : isNarrow(el?.clientWidth ?? window.innerWidth - 28));
  }, [full]);
  // Esc goes back from the full page to the panel over the map (a menu or dialog that is open takes the key first)
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (menu || picking || forwardOf || document.querySelector('[role=dialog], .imgv')) return;
      setFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full, menu, picking, forwardOf]);
  // widening the panel with nothing open shows the whole-house chat
  useEffect(() => {
    if (!narrow && !sel) setSel({ k: 'room', id: 0 });
  }, [narrow, sel]);
  // a room that was deleted (or hidden from us) falls back
  useEffect(() => {
    if (roomId > 0 && !current) setSel(narrow ? null : { k: 'room', id: 0 });
  }, [roomId, current, narrow]);
  // Histories load when a conversation opens; every room once, so the list can show its last message. A live message
  // that arrived before (a GitHub card while the chat was closed) is not a history: only `histMeta` says one was loaded.
  useEffect(() => {
    for (const c of rooms) if (!house.histMeta.value[`room:${c.id}`]) house.send({ t: 'ch.sync', id: c.id });
  }, [rooms.length, house.status.value, house.sid.value]);
  // Fetch a group's history when opened, even if a live message arrived before the first sync.
  useEffect(() => {
    if (current?.group && key && !house.histMeta.value[key]) house.send({ t: 'ch.sync', id: current.id });
  }, [current?.group, key, house.status.value, house.sid.value]);
  useEffect(() => {
    if (peerUid && !house.dmChat.value[peerUid]) house.send({ t: 'dm.sync', with: peerUid });
  }, [peerUid, !!house.dmChat.value[peerUid]]);
  // what is on screen counts as read
  useEffect(() => {
    house.chatOpen = true;
    if (!key) return;
    // keep the "unread from here" line on screen while this conversation is open, then forget the marker
    setDividerId(markOf(key)?.id ?? 0);
    house.viewing = key;
    house.markRead(key);
    return () => {
      house.viewing = null;
    };
  }, [key]);
  useEffect(
    () => () => {
      house.viewing = null;
    },
    [],
  );
  useEffect(() => {
    if (sel?.k === 'pick') findBox.current?.focus();
  }, [key]);

  useDayTick();
  useCurrentDay(list);
  const lines: Line[] =
    sel?.k === 'dm'
      ? (house.dmChat.value[sel.uid] ?? [])
      : sel?.k === 'room'
        ? sel.id
          ? (house.roomChat.value[sel.id] ?? [])
          : scope === 'near'
            ? house.nearChat.value
            : house.chat.value.filter((m) => m.scope !== 'near')
        : [];
  const nearView = sel?.k === 'room' && !sel.id && scope === 'near';
  /** The lines as drawn: an old updated GitHub card does not claim a later day than what follows it. */
  const shown = inOrder(lines as ChatMsg[]);
  const reach = house.nearTo.value;
  useEffect(() => {
    house.nearAim.value = nearView;
    return () => {
      house.nearAim.value = false;
    };
  }, [nearView]);
  // to the bottom when a conversation opens or a newer message arrives; not when older pages are added above
  const lastShown = useRef<{ key: string | null; id: number; paged: boolean }>({ key: null, id: 0, paged: false });
  const anchor = useRef<{ h: number; top: number } | null>(null);
  const rememberScroll = useRef<(() => void) | null>(null);
  const meta = key ? house.histMeta.value[key] : undefined;
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const tail = lines.at(-1)?.id ?? 0;
    if (anchor.current && lastShown.current.key === key && lastShown.current.id === tail) {
      el.scrollTop = el.scrollHeight - anchor.current.h + anchor.current.top;
      rememberScroll.current?.();
    } else if (
      lastShown.current.key !== key ||
      // a newer message, or the history arriving under the few live messages that were already shown
      (!meta?.newer && (lastShown.current.id !== tail || (!lastShown.current.paged && !!meta)))
    ) {
      el.scrollTo({ top: el.scrollHeight });
    }
    anchor.current = null;
    lastShown.current = { key, id: tail, paged: !!meta };
  }, [lines.length, lines[0]?.id, lines.at(-1)?.id, !meta, key, tab, convSearch]);
  useEffect(() => followLatestOnResize(list.current, rememberScroll), [key, tab, convSearch, editing]);
  const more = () => {
    const el = list.current;
    if (!el || !key) return;
    if (el.scrollTop < 120 && meta?.older && !meta.loading) {
      anchor.current = { h: el.scrollHeight, top: el.scrollTop };
      rememberScroll.current?.();
      house.loadOlder(key);
    } else if (el.scrollHeight - el.scrollTop - el.clientHeight < 120 && meta?.newer && !meta.loading) {
      house.loadNewer(key);
    }
  };
  // a short page that does not fill the window cannot be scrolled: fetch the next one
  useEffect(() => {
    const el = list.current;
    if (el && key && meta?.older && !meta.loading && el.scrollHeight <= el.clientHeight + 4 && lines.length > 0) {
      anchor.current = { h: el.scrollHeight, top: el.scrollTop };
      house.loadOlder(key);
    }
  }, [lines.length, meta?.older, meta?.loading, key, tab, convSearch]);
  useEffect(() => {
    setTab('msgs');
    setConvSearch(false);
    setEditMsg(null);
    setRemindOf(null);
    setThread((t) => (t && t.key === key ? t : null));
  }, [key]);
  setMentionNames((uid) => nameOf(uid));
  /** The "กลุ่ม" choices after @: who is online, and the roles the owner let everyone mention. */
  const groupChoices = [
    { uid: MENTION_HERE, name: 'ออนไลน์', sub: 'คนที่ออนไลน์ตอนนี้' },
    ...house.roleDefs.value
      .filter((r) => r.mentionable)
      .map((r) => ({
        uid: roleMention(r.id),
        name: r.name,
        sub: `${Object.values(house.memberRoles.value).filter((held) => held.includes(r.id)).length} คน`,
      })),
  ];
  setMentionRoles(
    (id) => house.roleDefs.value.find((r) => r.id === id)?.name,
    () => house.memberRoles.value[self.uid] ?? [],
  );

  // ---- message actions
  const isDmView = sel?.k === 'dm';
  const target = (): { ch: number } | { dm: string } =>
    sel?.k === 'dm' ? { dm: sel.uid } : { ch: sel?.k === 'room' ? sel.id : 0 };
  const pinsHere = (key && house.pins.value[key]) || [];
  const pinnedIds = new Set(pinsHere.map((p) => p.msg.id));
  const savedIds = new Set(
    house.saved.value
      .filter((i) => (sel?.k === 'dm' ? i.with === sel.uid : i.ch === (sel?.k === 'room' ? sel.id : -1)))
      .map((i) => i.msg.id),
  );
  const curMark = key ? markOf(key) : undefined;
  // marking the open conversation unread draws the line at once
  useEffect(() => {
    if (curMark) setDividerId(curMark.id);
  }, [curMark?.id]);
  const react = (m: Line, emoji: string, on: boolean) => house.send({ t: 'msg.rx', ...target(), id: m.id, emoji, on });
  const myReacted = (m: Line, e: string) => !!m.rx?.[e]?.includes(self.uid);
  const canUnpin = (p: Pin) => isDmView || staff || p.by === self.uid;
  const unpin = (p: Pin) => house.send({ t: 'msg.pin', ...target(), id: p.msg.id, on: false });
  const linkTo = (id: number) => {
    const place =
      sel?.k === 'dm' ? { dm: [self.uid, sel.uid] as [string, string] } : { ch: sel?.k === 'room' ? sel.id : 0 };
    return msgLink(location.origin, house.id, place, id);
  };
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(done);
    } catch {
      toast('คัดลอกไม่ได้ ลองเลือกข้อความแล้วกดคัดลอก');
    }
  };
  const menuItems = (m: Line, inThread: boolean): MenuItem[] => {
    const real = m.scope !== 'near'; // "near" messages are not kept, so there is nothing to react to or pin
    const t = target();
    const items: MenuItem[] = [];
    if (real) {
      items.push({
        id: 'react',
        label: 'เพิ่มรีแอ็กชัน',
        icon: 'smile',
        run: () => setPicking({ m, x: menu?.x ?? 0, y: menu?.y ?? 0 }),
      });
      if (!inThread) items.push({ id: 'thread', label: 'ตอบในเธรด', icon: 'thread', run: () => openThread(m) });
      items.push({ id: 'fwd', label: 'ส่งต่อข้อความ', icon: 'forward', run: () => setForwardOf(m) });
      items.push({
        id: 'unread',
        label: 'ทำเครื่องหมายว่ายังไม่ได้อ่าน',
        icon: 'unread',
        run: () => house.send({ t: 'msg.unread', ...t, id: m.id }),
      });
      items.push({ id: 'remind', label: 'เตือนฉันทีหลัง', icon: 'bell', run: () => setRemindOf(m) });
      const saved = savedIds.has(m.id);
      items.push({
        id: 'save',
        label: saved ? 'เลิกบันทึก' : 'บันทึกไว้',
        icon: saved ? 'bookmarkOn' : 'bookmark',
        run: () => house.send({ t: 'msg.save', ...t, id: m.id, on: !saved }),
      });
      if (m.th || m.parent) {
        const on = followed(m);
        items.push({
          id: 'follow',
          label: on ? 'เลิกรับแจ้งเตือนเธรดนี้' : 'รับแจ้งเตือนเมื่อมีคำตอบใหม่',
          icon: on ? 'bellOff' : 'bell',
          run: () => house.send({ t: 'thr.follow', ...t, parent: m.parent ?? m.id, on: !on }),
        });
      }
      const pin = pinsHere.find((p) => p.msg.id === m.id);
      if (!pin)
        items.push({
          id: 'pin',
          label: isDmView ? 'ปักหมุดไว้ในแชทนี้' : 'ปักหมุดไว้ในห้อง',
          icon: 'pin',
          run: () => house.send({ t: 'msg.pin', ...t, id: m.id, on: true }),
        });
      else if (canUnpin(pin)) items.push({ id: 'pin', label: 'เลิกปักหมุด', icon: 'pin', run: () => unpin(pin) });
      items.push({ id: 'link', label: 'คัดลอกลิงก์', icon: 'link', run: () => void copy(linkTo(m.id), 'คัดลอกลิงก์แล้ว') });
    }
    if (real && m.uid === self.uid && !m.file && !m.vote && !m.text.startsWith('📌 ฝากที่โต๊ะ'))
      items.push({ id: 'edit', label: 'แก้ไข', icon: 'edit', run: () => setEditMsg({ id: m.id, text: m.text }) });
    items.push({ id: 'copy', label: 'คัดลอกข้อความ', icon: 'copy', run: () => void copy(m.text, 'คัดลอกข้อความแล้ว') });
    if (real && (m.uid === self.uid || (staff && !isDmView)))
      items.push({
        id: 'del',
        label: 'ลบข้อความ',
        icon: 'trash',
        danger: true,
        confirm: 'ลบเลย?',
        run: () => house.send({ t: 'msg.del', ...t, id: m.id }),
      });
    return items;
  };
  const openMenu = (m: Line, x: number, y: number, inThread = false) => {
    setPicking(null);
    setMenu({ m, x, y, inThread });
  };
  /** Open a link that points at a message of this house inside the app. */
  const followLink = (url: string): boolean => {
    try {
      const u = new URL(url);
      if (u.origin !== location.origin || !u.pathname.startsWith(`/h/${house.id}`)) return false;
      const ref = parseMsgParam(u.searchParams.get('m'), self.uid);
      if (!ref) return false;
      house.jump.value = ref;
      return true;
    } catch {
      return false;
    }
  };
  // jump to a message (from a link, the pin bar or the saved list): open its conversation, wait for its history, scroll, flash
  const jump = house.jump.value;
  const jumpKey = jump ? (jump.dm !== undefined ? `dm:${jump.dm}` : `room:${jump.ch ?? 0}`) : null;
  useEffect(() => {
    if (!jump || !jumpKey || house.status.value !== 'open') return;
    const done = (note?: string) => {
      if (note) toast(note);
      aroundTried.current = '';
      house.jump.value = null;
    };
    if (jump.dm === undefined && jump.ch && !rooms.some((c) => c.id === jump.ch))
      return done('ไม่พบห้องนี้หรือคุณไม่ได้เป็นสมาชิก');
    if (key !== jumpKey || editing !== null) {
      setEditing(null);
      setSel(jump.dm !== undefined ? { k: 'dm', uid: jump.dm } : { k: 'room', id: jump.ch ?? 0 });
      return;
    }
    const loaded =
      jump.dm !== undefined ? !!house.dmChat.value[jump.dm] : jump.ch ? !!house.roomChat.value[jump.ch] : true;
    if (!loaded) return;
    if (tab !== 'msgs' || convSearch) {
      setTab('msgs');
      setConvSearch(false);
    }
    // a jump without a message (from the bell) only opens the conversation
    if (jump.id === undefined) return done();
    if (!lines.some((l) => l.id === jump.id)) {
      // not in the loaded pages: fetch the page around it (once per jump)
      const tag = `${jumpKey}:${jump.id}`;
      if (aroundTried.current !== tag) {
        aroundTried.current = tag;
        void house.loadAround(jumpKey, jump.id).then((found) => {
          if (!found) done('ไม่พบข้อความนี้ (อาจถูกลบแล้ว)');
        });
      }
      return;
    }
    setFlash(jump.id);
    const t = setTimeout(() => {
      list.current?.querySelector(`[data-mid="${jump.id}"]`)?.scrollIntoView({ block: 'center' });
      done();
    }, 30);
    const off = setTimeout(() => setFlash(0), 2200);
    return () => {
      clearTimeout(t);
      clearTimeout(off);
    };
  }, [
    jump?.id,
    jump?.ch,
    jump?.dm,
    key,
    lines.length,
    !!house.dmChat.value[jump?.dm ?? ''],
    !!house.roomChat.value[jump?.ch ?? 0],
    rooms.length,
  ]);
  const aroundTried = useRef('');
  const jumpHere = (id: number) => {
    house.jump.value = sel?.k === 'dm' ? { dm: sel.uid, id } : { ch: sel?.k === 'room' ? sel.id : 0, id };
  };
  // long press on a phone opens the menu
  const press = useRef<{ t: ReturnType<typeof setTimeout>; x: number; y: number; fired: boolean } | null>(null);
  const cancelPress = () => {
    if (press.current) clearTimeout(press.current.t);
    press.current = null;
  };

  const stage = (list: FileList | File[] | null | undefined) => composerApi.current?.stage(list);
  const sendText = (t: string) => {
    if (onLeave && t.trim() === '/ลา') return onLeave();
    if (sel?.k === 'dm') {
      house.send({ t: 'dm', to: sel.uid, text: t });
    } else if (sel?.k === 'room') {
      house.send({ t: 'chat', text: t, scope: sel.id ? 'all' : scope, ch: sel.id });
      // a private message must never show above anyone's head, so only chat does this
      if (!current?.group) onSent(plain(t));
    }
  };
  /** Who may be mentioned in this room: the people who can see it (a mention of anyone else tells them nothing). */
  const mentionable = (p: Member) =>
    !current || current.members.includes(p.uid) || (!current.group && house.permsOf(p.uid).has('seeall'));
  const openThread = (m: Line) => {
    if (!key) return;
    const parent = m.parent ?? m.id;
    setThread({ key, parent });
    house.send({ t: 'thr', ...target(), parent });
  };
  const followed = (m: Line) => {
    const root = m.parent ?? m.id;
    return house.followed.value.some(
      (t) =>
        t.parent.id === root &&
        (sel?.k === 'dm'
          ? t.with === sel.uid
          : t.with === undefined && (t.ch ?? 0) === (sel?.k === 'room' ? sel.id : 0)),
    );
  };

  const open = (s: Sel) => {
    setEditing(null);
    setFind('');
    setSel(s);
  };
  const back = () => {
    setEditing(null);
    setSel(null);
  };

  // ---- the list pane
  const houseLast = house.chat.value.at(-1);
  const item = (props: {
    id: string;
    active: boolean;
    onPick: () => void;
    icon: ComponentChildren;
    title: string;
    sub: string;
    unread: number;
    mark?: number;
  }) => (
    <button
      type="button"
      key={props.id}
      class="citem"
      aria-current={props.active ? 'true' : undefined}
      onClick={props.onPick}
    >
      {props.icon}
      <span class="ctx">
        <b>{props.title}</b>
        <small>{props.sub}</small>
      </span>
      {Math.max(props.unread, props.mark ?? 0) > 0 && (
        <span class="cbadge">
          {Math.max(props.unread, props.mark ?? 0) > 99 ? '99+' : Math.max(props.unread, props.mark ?? 0)}
          <span class="sr-only"> ใหม่</span>
        </span>
      )}
    </button>
  );
  const sec = (k: string, label: string, plus?: ComponentChildren) => (
    <div class="csec">
      <button type="button" class="fold" aria-expanded={!fold[k]} onClick={() => toggleFold(k)}>
        <span class={fold[k] ? 'chev shut' : 'chev'}>
          <Icon name="down" />
        </span>
        {label}
      </button>
      {plus && <span class="csec-acts">{plus}</span>}
    </div>
  );
  /** What a group is called: its own name, or the other people when it has none. */
  const groupName = (c: Channel) => {
    if (c.name !== GROUP_DEFAULT_NAME) return c.name;
    const others = c.members.filter((u) => u !== self.uid).map(nameOf);
    if (!others.length) return GROUP_DEFAULT_NAME;
    return others.length > 3 ? `${others.slice(0, 3).join(', ')} +${others.length - 3}` : others.join(', ');
  };
  const groupOrRoomLabel = (id: number) => {
    const c = allRooms.find((r) => r.id === id);
    return c?.group ? `กลุ่ม · ${groupName(c)}` : `# ${c?.name ?? 'ห้อง'}`;
  };
  const convLabel = (h: { ch?: number; with?: string }) =>
    h.with !== undefined ? `ส่วนตัว · ${nameOf(h.with)}` : h.ch ? groupOrRoomLabel(h.ch) : '# ห้องรวม';
  const pickHit = (h: { ch?: number; with?: string; msg: { id: number } }) => {
    gsearch.setQ('');
    setConvSearch(false);
    const parent = (h.msg as { parent?: number }).parent;
    if (parent) return openThreadAt(h, parent);
    house.jump.value = h.with !== undefined ? { dm: h.with, id: h.msg.id } : { ch: h.ch ?? 0, id: h.msg.id };
  };
  /** Open a conversation with one of its threads on the right. */
  const openThreadAt = (c: { ch?: number; with?: string }, parent: number) => {
    const s: Sel = c.with !== undefined ? { k: 'dm', uid: c.with } : { k: 'room', id: c.ch ?? 0 };
    const k = c.with !== undefined ? `dm:${c.with}` : `room:${c.ch ?? 0}`;
    setEditing(null);
    setSel(s);
    setThread({ key: k, parent });
    house.send({ t: 'thr', ...(c.with !== undefined ? { dm: c.with } : { ch: c.ch ?? 0 }), parent });
  };
  const listPane = (
    <div class="chat-list">
      <header>
        <h3>แชท</h3>
        <HelpButton at={HELP.chat} />
        <button type="button" class="icon-btn" aria-label="ปิดแชท" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div class="csearch">
        <Ico n="search" />
        <input
          aria-label="ค้นหาแชท"
          placeholder="ค้นหาในแชททั้งหมด"
          value={gsearch.q}
          autoComplete="off"
          onInput={(e) => gsearch.setQ((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === 'Escape' && gsearch.setQ('')}
        />
        {gsearch.q && (
          <button type="button" class="icon-btn" aria-label="ล้างคำค้น" onClick={() => gsearch.setQ('')}>
            <Ico n="close" />
          </button>
        )}
      </div>
      <div class="chat-scroll">
        {gsearch.q.trim() ? (
          <SearchResults
            hits={gsearch.hits}
            q={gsearch.done || gsearch.q.trim()}
            busy={gsearch.busy}
            label={convLabel}
            nameOf={nameOf}
            onPick={pickHit}
          />
        ) : (
          <>
            {sec('over', 'ภาพรวม')}
            {!fold.over &&
              item({
                id: 'threads',
                active: sel?.k === 'threads',
                onPick: () => open({ k: 'threads' }),
                icon: (
                  <span class="chash">
                    <Ico n="thread" />
                  </span>
                ),
                title: 'เธรด',
                sub: house.followed.value.length ? `${house.followed.value.length} เธรดที่ติดตาม` : 'เธรดที่คุณตอบหรือติดตาม',
                unread: house.followed.value.reduce((n, t) => n + t.unread, 0),
              })}
            {!fold.over &&
              item({
                id: 'activity',
                active: sel?.k === 'activity',
                onPick: () => open({ k: 'activity' }),
                icon: (
                  <span class="chash">
                    <Ico n="bell" />
                  </span>
                ),
                title: 'กิจกรรม',
                sub: 'กล่าวถึง ตอบในเธรด รีแอ็กชัน',
                unread: house.act.value.unread,
              })}
            {!fold.over &&
              item({
                id: 'files',
                active: sel?.k === 'files',
                onPick: () => open({ k: 'files' }),
                icon: (
                  <span class="chash">
                    <Icon name="folder" />
                  </span>
                ),
                title: 'ไฟล์และลิงก์',
                sub: 'จากทุกห้องที่คุณเห็น',
                unread: 0,
              })}
            {!fold.over &&
              item({
                id: 'saved',
                active: sel?.k === 'saved',
                onPick: () => open({ k: 'saved' }),
                icon: (
                  <span class="chash">
                    <Ico n="bookmark" />
                  </span>
                ),
                title: 'บันทึกไว้',
                sub: house.saved.value.length ? `${house.saved.value.length} ข้อความ` : 'ข้อความที่คุณเก็บไว้ดูทีหลัง',
                unread: 0,
              })}
            {sec(
              'rooms',
              'ห้องแชท',
              <>
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="ดูห้องแชททั้งหมด"
                  title="ดูห้องแชททั้งหมด"
                  onClick={() => {
                    house.send({ t: 'ch.browse' });
                    open({ k: 'browse' });
                  }}
                >
                  <Ico n="search" />
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="สร้างห้องแชท"
                  onClick={() => {
                    setEditing('new');
                    if (narrow) setSel(null);
                  }}
                >
                  <Icon name="plus" />
                </button>
              </>,
            )}
            {!fold.rooms && (
              <>
                {item({
                  id: 'room:0',
                  active: roomId === 0,
                  onPick: () => open({ k: 'room', id: 0 }),
                  icon: <span class="chash">#</span>,
                  title: 'ห้องรวม',
                  sub: preview(houseLast, self.uid) || 'ทุกคนในบ้าน',
                  unread: house.roomUnread.value[0] ?? 0,
                  mark: markOf('room:0')?.n,
                })}
                {rooms.map((c) =>
                  item({
                    id: `room:${c.id}`,
                    active: roomId === c.id,
                    onPick: () => open({ k: 'room', id: c.id }),
                    icon: <span class="chash">#</span>,
                    title: c.name,
                    sub: preview(house.roomChat.value[c.id]?.at(-1), self.uid) || `${c.members.length} คน`,
                    unread: house.roomUnread.value[c.id] ?? 0,
                    mark: markOf(`room:${c.id}`)?.n,
                  }),
                )}
              </>
            )}
            {sec(
              'dms',
              'ข้อความส่วนตัว',
              <button type="button" class="icon-btn" aria-label="คุยส่วนตัวกับคนใหม่" onClick={() => open({ k: 'pick' })}>
                <Icon name="plus" />
              </button>,
            )}
            {!fold.dms &&
              groups.map((g) =>
                item({
                  id: `grp:${g.id}`,
                  active: roomId === g.id,
                  onPick: () => open({ k: 'room', id: g.id }),
                  icon: (
                    <span class="cav gstack">
                      {g.members
                        .filter((u) => u !== self.uid)
                        .slice(0, 3)
                        .map((u) => (
                          <Portrait key={u} pid={pidOf(u, nameOf(u))} />
                        ))}
                    </span>
                  ),
                  title: groupName(g),
                  sub: preview(house.roomChat.value[g.id]?.at(-1), self.uid) || `กลุ่ม ${g.members.length} คน`,
                  unread: house.roomUnread.value[g.id] ?? 0,
                  mark: markOf(`room:${g.id}`)?.n,
                }),
              )}
            {!fold.dms && dms.length === 0 && groups.length === 0 && <p class="cnone">ยังไม่มีแชทส่วนตัว กด ＋ เพื่อเริ่ม</p>}
            {!fold.dms &&
              dms.map((d) => {
                const name = nameOf(d.peer);
                const st = rosterOf(d.peer)?.status;
                return item({
                  id: `dm:${d.peer}`,
                  active: peerUid === d.peer,
                  onPick: () => open({ k: 'dm', uid: d.peer }),
                  icon: (
                    <span class="cav">
                      <Portrait pid={pidOf(d.peer, name)} />
                      <i class="sdot" style={{ background: st ? STATUS_HEX[st] : OFFLINE_HEX }} />
                    </span>
                  ),
                  title: name,
                  sub: preview(d.last, self.uid),
                  unread: d.unread,
                  mark: markOf(`dm:${d.peer}`)?.n,
                });
              })}
          </>
        )}
      </div>
    </div>
  );

  const focusOnce = (el: HTMLTextAreaElement | null) => {
    if (el && !el.dataset.f) {
      el.dataset.f = '1';
      el.focus();
    }
  };
  /** Send the edited text; an empty or unchanged text only closes the box. */
  const saveEdit = (m: Line) => {
    const text = editMsg?.text.trim() ?? '';
    setEditMsg(null);
    if (!text || text === m.text) return;
    house.send({ t: 'msg.edit', ...target(), id: m.id, text });
  };
  /** ↑ in an empty message box: edit my latest message of this conversation. */
  const editLast = () => {
    for (let i = lines.length - 1; i >= 0; i--) {
      const m = lines[i]!;
      if (
        m.uid === self.uid &&
        m.scope !== 'near' &&
        !m.file &&
        !m.vote &&
        !m.parent &&
        !m.text.startsWith('📌 ฝากที่โต๊ะ')
      ) {
        setEditMsg({ id: m.id, text: m.text });
        return;
      }
    }
  };

  const renderLine = (m: Line, inThread = false, peers: Line[] = lines) => {
    // a card from GitHub is never a person: no avatar, no menu
    const gh = (m as ChatMsg).gh;
    if (gh) return <FeedGroup key={m.id} repo={gh.repo} items={[{ m, card: gh.card }]} />;
    // a leave card (ADR 0043) is the house speaking, like a GitHub card: no avatar, no menu
    const lv = (m as ChatMsg).lv;
    if (lv) return <LeaveCardRow key={m.id} at={m.at} text={m.text} status={lv.status} />;
    const name = m.name ?? nameOf(m.uid);
    const real = m.scope !== 'near';
    return (
      <li
        data-mid={m.id}
        class={`${flash === m.id ? 'flash ' : ''}${menu?.m.id === m.id && menu.inThread === inThread ? 'menuon' : ''}`}
        onContextMenu={(e) => {
          if ((e.target as HTMLElement).closest('a')) return;
          e.preventDefault();
          openMenu(m, e.clientX, e.clientY, inThread);
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch' || (e.target as HTMLElement).closest('a,button')) return;
          cancelPress();
          const x = e.clientX;
          const y = e.clientY;
          press.current = {
            x,
            y,
            fired: false,
            t: setTimeout(() => {
              if (press.current) press.current.fired = true;
              openMenu(m, x, y, inThread);
            }, 450),
          };
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) cancelPress();
        }}
        onPointerUp={() => {
          // a long press already opened the menu: do not let the lift of the finger count as a tap
          if (press.current?.fired) setTimeout(cancelPress, 0);
          else cancelPress();
        }}
        onPointerCancel={cancelPress}
      >
        <Portrait pid={pidOf(m.uid, name)} />
        <div>
          <b>{m.uid === self.uid ? 'คุณ' : name}</b>
          {m.uid !== self.uid && house.chatArea.has(m.id) && <span class="chat-area">{house.chatArea.get(m.id)}</span>}
          <time>{clock(m.at)}</time>
          {m.scope === 'near' && 'to' in m && Array.isArray(m.to) && (
            <NearReach uid={m.uid} to={m.to} self={self.uid} nameOf={nameOf} />
          )}
          {pinnedIds.has(m.id) && (
            <span class="pinned" title="ปักหมุดไว้">
              <Ico n="pin" />
            </span>
          )}
          {m.vote ? (
            <VoteCard house={house} id={m.vote} title={m.text} />
          ) : m.file ? (
            <FileCard
              house={house.id}
              file={m.file}
              gallery={imagesOf(house.id, peers, (p) => (p.uid === self.uid ? 'คุณ' : (p.name ?? nameOf(p.uid))))}
            />
          ) : editMsg?.id === m.id ? (
            <form
              class="editbox"
              onSubmit={(e) => {
                e.preventDefault();
                saveEdit(m);
              }}
            >
              <textarea
                aria-label="แก้ข้อความ"
                maxLength={MAX_MSG_CHARS}
                value={editMsg.text}
                ref={focusOnce}
                onInput={(e) => setEditMsg({ id: m.id, text: (e.target as HTMLTextAreaElement).value })}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setEditMsg(null);
                  } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                    e.preventDefault();
                    saveEdit(m);
                  }
                }}
              />
              <div class="r">
                <button type="button" class="btn sm" onClick={() => setEditMsg(null)}>
                  ยกเลิก
                </button>
                <button type="submit" class="btn sm primary">
                  บันทึก
                </button>
              </div>
            </form>
          ) : (
            <>
              <Md text={isDmView ? deskBody(m.text) : m.text} names={nameOf} self={self.uid} onLink={followLink} />
              {m.edited ? <small class="edited"> (แก้ไขแล้ว)</small> : null}
            </>
          )}
          {isDmView && m.text.startsWith('📌 ฝากที่โต๊ะ') && <DeskWork house={house} text={m.text} />}
          {real && (
            <ReactionBar
              rx={m.rx}
              self={self.uid}
              nameOf={nameOf}
              onToggle={(e, on) => react(m, e, on)}
              onAdd={(x, y) => setPicking({ m, x, y })}
            />
          )}
          {!inThread && m.th && <ThreadSum th={m.th} pidOf={(u) => pidOf(u, nameOf(u))} onOpen={() => openThread(m)} />}
          {m.also && m.parent && !inThread && (
            <button type="button" class="linkbtn alsotag" onClick={() => openThread(m)}>
              ตอบในเธรด
            </button>
          )}
        </div>
        <span class="mact">
          {real && (
            <button
              type="button"
              class="icon-btn"
              aria-label="เพิ่มรีแอ็กชัน"
              title="เพิ่มรีแอ็กชัน"
              onClick={(e) => {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setMenu(null);
                setPicking({ m, x: r.left - 280, y: r.bottom + 4 });
              }}
            >
              <Ico n="smile" />
            </button>
          )}
          <button
            type="button"
            class="icon-btn"
            aria-label="ตัวเลือกเพิ่มเติม"
            title="ตัวเลือกเพิ่มเติม"
            aria-haspopup="menu"
            onClick={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              openMenu(m, r.left - 210, r.bottom + 4, inThread);
            }}
          >
            <Ico n="more" />
          </button>
        </span>
      </li>
    );
  };

  // ---- the conversation pane
  const backBtn = narrow && (
    <button type="button" class="icon-btn" aria-label="กลับไปรายการแชท" onClick={back}>
      <Icon name="back" />
    </button>
  );
  const closeBtn = narrow && (
    <button type="button" class="icon-btn" aria-label="ปิดแชท" onClick={onClose}>
      <Icon name="close" />
    </button>
  );
  let conv: ComponentChildren;
  if (editing !== null) {
    const room = editing === 'new' ? null : (allRooms.find((c) => c.id === editing) ?? null);
    conv = room?.group ? (
      <div class="chat-conv">
        <header>
          {backBtn}
          <h3>ตั้งค่ากลุ่ม</h3>
          {closeBtn}
        </header>
        <GroupEditor
          key={String(editing)}
          room={room}
          members={everyone}
          self={self.uid}
          onCancel={() => setEditing(null)}
          onSave={(name, added) => {
            house.send({ t: 'ch.edit', id: room.id, name, members: added });
            setEditing(null);
          }}
          onLeave={() => {
            house.send({ t: 'ch.leave', id: room.id });
            setEditing(null);
            setSel(narrow ? null : { k: 'room', id: 0 });
          }}
        />
      </div>
    ) : (
      <div class="chat-conv">
        <header>
          {backBtn}
          <h3>{room ? `# ${room.name}` : 'ห้องแชทใหม่'}</h3>
          {closeBtn}
        </header>
        <RoomEditor
          key={String(editing)}
          house={house}
          room={room}
          members={everyone}
          self={self.uid}
          seesAll={(uid) => house.permsOf(uid).has('seeall')}
          canPrivate={house.can('channels.private')}
          onCancel={() => setEditing(null)}
          onSave={(name, picked, isOpen, about) => {
            if (editing === 'new')
              house.send({
                t: 'ch.add',
                name,
                members: isOpen ? [] : picked,
                ...(isOpen ? { open: true } : {}),
                ...(about ? { about } : {}),
              });
            else house.send({ t: 'ch.edit', id: editing, name, members: picked, about });
            setEditing(null);
          }}
          onDelete={() => {
            if (typeof editing === 'number') house.send({ t: 'ch.del', id: editing });
            setEditing(null);
            setSel(narrow ? null : { k: 'room', id: 0 });
          }}
        />
      </div>
    );
  } else if (sel?.k === 'pick') {
    const q = find.trim().toLowerCase();
    const people = everyone
      .filter((m) => m.uid !== self.uid && m.name.toLowerCase().includes(q))
      .sort(
        (x, y) =>
          Number(online.has(y.uid) || false) - Number(online.has(x.uid) || false) || x.name.localeCompare(y.name, 'th'),
      );
    conv = (
      <div class="chat-conv">
        <header>
          {backBtn}
          <h3>{grpPick ? 'กลุ่มส่วนตัวใหม่' : 'ข้อความส่วนตัวใหม่'}</h3>
          <button type="button" class="btn sm" aria-pressed={!!grpPick} onClick={() => setGrpPick(grpPick ? null : [])}>
            {grpPick ? 'คุยทีละคน' : 'สร้างกลุ่ม'}
          </button>
          {closeBtn}
        </header>
        <div class="cpick">
          <input
            ref={findBox}
            aria-label="ค้นหาชื่อเพื่อน"
            placeholder="ค้นหาชื่อ"
            value={find}
            autoComplete="off"
            onInput={(e) => setFind((e.target as HTMLInputElement).value)}
          />
          <div class="chat-scroll">
            {people.length === 0 && <p class="cnone">ไม่พบใคร</p>}
            {people.map((m) => {
              const st = rosterOf(m.uid)?.status;
              return item({
                id: m.uid,
                active: false,
                onPick: () =>
                  grpPick
                    ? setGrpPick(
                        grpPick.includes(m.uid)
                          ? grpPick.filter((u) => u !== m.uid)
                          : grpPick.length < MAX_GROUP_MEMBERS - 1
                            ? [...grpPick, m.uid]
                            : grpPick,
                      )
                    : open({ k: 'dm', uid: m.uid }),
                icon: (
                  <span class="cav">
                    <Portrait pid={pidOf(m.uid, m.name)} />
                    <i class="sdot" style={{ background: st ? STATUS_HEX[st] : OFFLINE_HEX }} />
                  </span>
                ),
                title: grpPick?.includes(m.uid) ? `✓ ${m.name}` : m.name,
                sub: st ? STATUS_TEXT[st] : 'ไม่ได้อยู่ในบ้านตอนนี้',
                unread: 0,
              });
            })}
          </div>
          {grpPick && (
            <form
              class="gbar"
              onSubmit={(e) => {
                e.preventDefault();
                if (grpPick.length + 1 < MIN_GROUP_MEMBERS) return;
                house.send({ t: 'ch.add', name: grpName.trim() || GROUP_DEFAULT_NAME, members: grpPick, group: true });
                setGrpPick(null);
                setGrpName('');
                back();
              }}
            >
              <input
                aria-label="ชื่อกลุ่ม (ไม่บังคับ)"
                placeholder="ชื่อกลุ่ม (ไม่บังคับ)"
                maxLength={30}
                value={grpName}
                onInput={(e) => setGrpName((e.target as HTMLInputElement).value)}
              />
              <span class="hint">
                เลือกแล้ว {grpPick.length} คน · เลือกได้ {MIN_GROUP_MEMBERS - 1}–{MAX_GROUP_MEMBERS - 1} คน ·
                เจ้าของบ้านและผู้ดูแลอ่านได้เฉพาะเมื่ออยู่ในกลุ่ม
              </span>
              <button type="submit" class="btn sm primary" disabled={grpPick.length + 1 < MIN_GROUP_MEMBERS}>
                สร้างกลุ่ม
              </button>
            </form>
          )}
        </div>
      </div>
    );
  } else if (sel?.k === 'browse') {
    const list = house.openRooms.value;
    const mine = new Set(house.channels.value.filter((c) => c.members.includes(self.uid)).map((c) => c.id));
    conv = (
      <div class="chat-conv">
        <header>
          {backBtn}
          <h3>ห้องแชททั้งหมด</h3>
          {closeBtn}
        </header>
        <div class="cpick">
          <div class="chat-scroll">
            {list === null && <p class="cnone">กำลังโหลด…</p>}
            {list?.length === 0 && <p class="cnone">ยังไม่มีห้องเปิด กด + เพื่อสร้างห้องแรก</p>}
            {list?.map((r) => {
              const joined = mine.has(r.id);
              return (
                <div class="citem openroom" key={r.id}>
                  <span class="chash">#</span>
                  <span class="ctx">
                    <b>{r.name}</b>
                    <small>{[r.about, `${r.count} คน`].filter(Boolean).join(' · ')}</small>
                  </span>
                  {joined && (
                    <button type="button" class="btn sm" onClick={() => open({ k: 'room', id: r.id })}>
                      เปิด
                    </button>
                  )}
                  <button
                    type="button"
                    class={joined ? 'btn sm' : 'btn sm primary'}
                    onClick={() => {
                      house.send({ t: joined ? 'ch.leave' : 'ch.join', id: r.id });
                      house.send({ t: 'ch.browse' });
                    }}
                  >
                    {joined ? 'ออก' : 'เข้าร่วม'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  } else if (sel?.k === 'threads') {
    conv = (
      <div class="chat-conv">
        <header>
          {backBtn}
          <span class="ctitle">
            <span class="chash">
              <Ico n="thread" />
            </span>
            <span>
              <h3>เธรด</h3>
              <small>เธรดที่คุณติดตาม</small>
            </span>
          </span>
          {closeBtn}
        </header>
        <ThreadsPane house={house} label={convLabel} nameOf={nameOf} onOpen={(t) => openThreadAt(t, t.parent.id)} />
      </div>
    );
  } else if (sel?.k === 'activity') {
    conv = (
      <div class="chat-conv">
        <header>
          {backBtn}
          <span class="ctitle">
            <span class="chash">
              <Ico n="bell" />
            </span>
            <span>
              <h3>กิจกรรม</h3>
              <small>เฉพาะที่เกี่ยวกับคุณ</small>
            </span>
          </span>
          {closeBtn}
        </header>
        <ActivityPane
          house={house}
          label={convLabel}
          nameOf={(u) => (u === self.uid ? 'คุณ' : nameOf(u))}
          onPick={(a) => (a.msg.parent ? openThreadAt(a, a.msg.parent) : pickHit(a))}
        />
      </div>
    );
  } else if (sel?.k === 'saved') {
    const where = (i: SavedItem) =>
      i.with !== undefined ? `ส่วนตัว · ${nameOf(i.with)}` : i.ch ? groupOrRoomLabel(i.ch) : '# ห้องรวม';
    conv = (
      <div class="chat-conv">
        <header>
          {backBtn}
          <span class="ctitle">
            <span class="chash">
              <Ico n="bookmark" />
            </span>
            <span>
              <h3>บันทึกไว้</h3>
              <small>เฉพาะคุณที่เห็น</small>
            </span>
          </span>
          {closeBtn}
        </header>
        <div class="chat-scroll csaved">
          {house.saved.value.length === 0 && <p class="cnone">ยังไม่ได้บันทึกข้อความ กด ⋯ ที่ข้อความแล้วเลือก “บันทึกไว้”</p>}
          {house.saved.value.map((i) => (
            <div class="srow" key={`${i.with ?? i.ch}:${i.msg.id}`}>
              <button
                type="button"
                class="stxt"
                onClick={() => {
                  house.jump.value =
                    i.with !== undefined ? { dm: i.with, id: i.msg.id } : { ch: i.ch ?? 0, id: i.msg.id };
                }}
              >
                <small>
                  {where(i)} · {i.msg.uid === self.uid ? 'คุณ' : i.msg.name || nameOf(i.msg.uid)} · {clock(i.msg.at)}
                </small>
                <span>{quote(i.msg)}</span>
              </button>
              <button
                type="button"
                class="icon-btn"
                aria-label="เลิกบันทึก"
                title="เลิกบันทึก"
                onClick={() =>
                  house.send(
                    i.with !== undefined
                      ? { t: 'msg.save', dm: i.with, id: i.msg.id, on: false }
                      : { t: 'msg.save', ch: i.ch ?? 0, id: i.msg.id, on: false },
                  )
                }
              >
                <Ico n="close" />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  } else if (sel?.k === 'files') {
    conv = (
      <div class="chat-conv">
        <header>
          {backBtn}
          <span class="ctitle">
            <span class="chash">
              <Icon name="folder" />
            </span>
            <span>
              <h3>ไฟล์และลิงก์</h3>
              <small>จากทุกห้องที่คุณเห็น</small>
            </span>
          </span>
          <button type="button" class="btn sm" aria-pressed={filesManage} onClick={() => setFilesManage(!filesManage)}>
            {filesManage ? 'กลับ' : 'จัดการไฟล์'}
          </button>
          {closeBtn}
        </header>
        {filesManage ? (
          <div class="chat-scroll cfiles">
            <FilesPane house={house} />
          </div>
        ) : (
          <FilesLinks
            key="overview"
            house={house}
            scope={null}
            label={convLabel}
            nameOf={(u) => (u === self.uid ? 'คุณ' : nameOf(u))}
            onJump={(i) => pickHit(i)}
          />
        )}
      </div>
    );
  } else if (sel) {
    const isDm = sel.k === 'dm';
    const st = isDm ? rosterOf(sel.uid)?.status : undefined;
    const peerName = isDm ? nameOf(sel.uid) : '';
    const roomName =
      sel.k === 'room' ? (sel.id ? (current?.group ? groupName(current) : (current?.name ?? '')) : 'ห้องรวม') : '';
    conv = (
      <div class={`chat-conv${thread && thread.key === key ? ' hasthread' : ''}`}>
        <div class="chat-options">
          <header>
            {backBtn}
            {isDm ? (
              <span class="ctitle">
                <span class="cav">
                  <Portrait pid={pidOf(sel.uid, peerName)} />
                </span>
                <span>
                  <h3>{peerName}</h3>
                  <small>
                    <i class="sdot" style={{ background: st ? STATUS_HEX[st] : OFFLINE_HEX }} />
                    {st ? STATUS_TEXT[st] : 'ไม่ได้อยู่ในบ้านตอนนี้'}
                  </small>
                </span>
              </span>
            ) : (
              <span class="ctitle">
                <span class="chash">#</span>
                <span>
                  <h3>{roomName}</h3>
                  <small>
                    {current
                      ? current.group
                        ? `กลุ่มส่วนตัว · สมาชิก ${current.members.length} คน`
                        : `${current.open ? 'ห้องเปิด' : 'ห้องส่วนตัว'} · สมาชิก ${current.members.length} คน`
                      : 'ทุกคนในบ้าน'}
                  </small>
                </span>
              </span>
            )}
            <button
              type="button"
              class="icon-btn"
              aria-label="ค้นหาในการสนทนานี้"
              aria-pressed={convSearch}
              onClick={() => setConvSearch(!convSearch)}
            >
              <Ico n="search" />
            </button>
            {sel.k === 'room' && <RoomNotifyMenu house={house} ch={sel.id} />}
            {sel.k === 'dm' && <DmNotifyMenu house={house} peer={sel.uid} />}
            {current &&
              (current.group ||
                staff ||
                (current.by === self.uid && (current.open || house.can('channels.private')))) && (
                <button type="button" class="icon-btn" aria-label="ตั้งค่าห้องนี้" onClick={() => setEditing(current.id)}>
                  <Icon name="gear" />
                </button>
              )}
            <FontSizePicker
              index={fs}
              onPick={(i) => {
                setFs(i);
                storeSet(CHAT_FS_KEY, i);
              }}
            />
            {(full || window.innerWidth >= FULL_MIN_W) && (
              <button
                type="button"
                class="icon-btn"
                aria-label={full ? 'ย่อแชทกลับ' : 'ขยายเต็มหน้า'}
                title={full ? 'ย่อกลับ (Esc)' : 'ขยายเต็มหน้า'}
                aria-pressed={full}
                onClick={() => setFull(!full)}
              >
                <Icon name={full ? 'minimize' : 'maximize'} />
              </button>
            )}
            {narrow && <HelpButton at={HELP.chat} />}
            {closeBtn}
          </header>
          <div class="ctabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'msgs' && !convSearch}
              onClick={() => {
                setTab('msgs');
                setConvSearch(false);
              }}
            >
              ข้อความ
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'files' && !convSearch}
              onClick={() => {
                setTab('files');
                setConvSearch(false);
              }}
            >
              ไฟล์และลิงก์
            </button>
          </div>
          {!convSearch && tab === 'msgs' && (
            <>
              {sel.k === 'room' && !sel.id && (
                <fieldset class="scope" aria-label="ส่งถึง">
                  <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
                    ทั้งบ้าน
                  </button>
                  <button type="button" aria-pressed={scope === 'near'} onClick={() => setScope('near')}>
                    คนใกล้ ๆ · {reach.length}
                  </button>
                </fieldset>
              )}
              {nearView && <p class="near-note">ข้อความคนใกล้ ๆ ไม่ถูกเก็บ โหลดหน้าใหม่แล้วจะหาย คนที่มาทีหลังอ่านย้อนหลังไม่ได้</p>}
              <PinBar
                pins={pinsHere}
                nameOf={(u) => (u === self.uid ? 'คุณ' : nameOf(u))}
                canUnpin={canUnpin}
                onJump={jumpHere}
                onUnpin={unpin}
              />
            </>
          )}
        </div>
        {convSearch && (
          <SearchPane
            house={house}
            scope={sel.k === 'dm' ? { dm: sel.uid } : { ch: sel.k === 'room' ? sel.id : 0 }}
            label={convLabel}
            nameOf={(u) => (u === self.uid ? 'คุณ' : nameOf(u))}
            onPick={pickHit}
            onClose={() => setConvSearch(false)}
          />
        )}
        {!convSearch && tab === 'files' && (
          <FilesLinks
            key={key}
            house={house}
            scope={sel.k === 'dm' ? { dm: sel.uid } : { ch: sel.k === 'room' ? sel.id : 0 }}
            label={convLabel}
            nameOf={(u) => (u === self.uid ? 'คุณ' : nameOf(u))}
            onJump={(i) => pickHit(i)}
          />
        )}
        {!convSearch && tab === 'msgs' && (
          <>
            <ol ref={list} aria-live="polite" onScroll={more} class={nearView ? 'near' : undefined}>
              {meta?.loading && !meta.newer && (
                <li class="sys loading" aria-busy="true">
                  กำลังโหลด…
                </li>
              )}
              {lines.length === 0 && (
                <li class="sys">
                  {isDm
                    ? `ยังไม่มีข้อความ แชทนี้เห็นแค่คุณกับ ${peerName}`
                    : current
                      ? current.group
                        ? 'ยังไม่มีข้อความ เฉพาะสมาชิกกลุ่มที่อ่านได้'
                        : current.open
                          ? 'ยังไม่มีข้อความ ทุกคนในบ้านอ่านแชทนี้ได้'
                          : 'ยังไม่มีข้อความ สมาชิกห้องและคนที่มีสิทธิ์อ่านทุกห้องจะเห็นแชทนี้'
                      : nearView
                        ? 'ยังไม่มีข้อความคนใกล้ ๆ'
                        : 'ยังไม่มีข้อความ ทักทายเพื่อนในบ้านได้เลย'}
                </li>
              )}
              {shown.map((m, idx) => {
                const divider =
                  dividerId > 0 && m.id >= dividerId && (idx === 0 || (shown[idx - 1]?.id ?? 0) < dividerId);
                const newDay = idx === 0 || dayKey(shown[idx - 1]?.at ?? 0) !== dayKey(m.at);
                const news = (x: Line) => (x as ChatMsg).gh;
                // GitHub news in a row from one repository is one block; it is drawn at its first card
                if (joinsBlock(shown, idx, dividerId)) return null;
                const block = news(m) ? blockFrom(shown, idx, dividerId) : [m];
                return (
                  <Fragment key={m.id}>
                    {newDay && <DayLine at={m.at} />}
                    {divider && (
                      <li class="newline">
                        <span>ยังไม่ได้อ่าน</span>
                      </li>
                    )}
                    {news(m) ? (
                      <FeedGroup repo={news(m)!.repo} items={block.map((x) => ({ m: x, card: news(x)!.card }))} />
                    ) : (
                      renderLine(m)
                    )}
                  </Fragment>
                );
              })}
              {meta?.newer && (
                <li class="sys">
                  <button type="button" class="linkbtn" onClick={() => key && house.loadLatest(key)}>
                    {meta.loading ? 'กำลังโหลด…' : 'กลับไปข้อความล่าสุด'}
                  </button>
                </li>
              )}
            </ol>
            {nearView ? (
              <NearTo people={reach} pid={pidOf} />
            ) : (
              <SchedBar house={house} {...(isDm ? { dm: sel.uid } : { ch: sel.id })} />
            )}
            <Composer
              key={nearView ? 'room:0:near' : key}
              house={house}
              draftKey={nearView ? 'room:0:near' : (key ?? '')}
              label="ข้อความ"
              placeholder={
                isDm
                  ? `ข้อความถึง ${peerName}`
                  : sel.id
                    ? `ข้อความถึง # ${roomName}`
                    : scope === 'near'
                      ? reach.length
                        ? 'ข้อความถึงคนใกล้ ๆ'
                        : 'ไม่มีใครอยู่ใกล้'
                      : 'ข้อความถึง # ห้องรวม'
              }
              people={everyone.filter(
                (p) =>
                  p.uid !== self.uid &&
                  (nearView ? reach.some((r) => r.uid === p.uid) : isDm ? p.uid === sel.uid : mentionable(p)),
              )}
              all={!isDm && !nearView}
              groups={isDm || nearView ? undefined : groupChoices}
              attach={!nearView}
              blocked={nearView && reach.length === 0}
              where={isDm ? { dm: sel.uid } : sel.k === 'room' && sel.id ? { ch: sel.id } : undefined}
              onEditLast={nearView ? undefined : editLast}
              schedule={!nearView}
              autoFocus
              apiRef={composerApi}
              onSend={sendText}
            />
          </>
        )}
        {thread && thread.key === key && (
          <ThreadPanel
            house={house}
            storeKey={`${thread.key}:${thread.parent}`}
            label={convLabel(sel.k === 'dm' ? { with: sel.uid } : { ch: sel.k === 'room' ? sel.id : 0 })}
            people={everyone.filter((p) => p.uid !== self.uid && (isDm ? p.uid === sel.uid : mentionable(p)))}
            groups={isDm ? undefined : groupChoices}
            attach
            where={{
              ...(isDm ? { dm: sel.uid } : sel.k === 'room' && sel.id ? { ch: sel.id } : {}),
              parent: thread.parent,
            }}
            following={house.followed.value.some(
              (t) =>
                t.parent.id === thread.parent &&
                (sel.k === 'dm'
                  ? t.with === sel.uid
                  : t.with === undefined && (t.ch ?? 0) === (sel.k === 'room' ? sel.id : 0)),
            )}
            renderMsg={(m, all) => renderLine(m as Line, true, all as Line[])}
            onFollow={(on) => house.send({ t: 'thr.follow', ...target(), parent: thread.parent, on })}
            onRead={() => house.send({ t: 'thr.read', ...target(), parent: thread.parent })}
            onSend={(text, also) => {
              if (sel.k === 'dm') house.send({ t: 'dm', to: sel.uid, text, parent: thread.parent, also });
              else
                house.send({
                  t: 'chat',
                  text,
                  scope: 'all',
                  ch: sel.k === 'room' ? sel.id : 0,
                  parent: thread.parent,
                  also,
                });
            }}
            onClose={() => setThread(null)}
          />
        )}
      </div>
    );
  } else {
    conv = (
      <div class="chat-conv">
        <p class="cnone cempty">เลือกห้องหรือคนทางซ้าย</p>
      </div>
    );
  }
  const widen = (w: number, save: boolean) => {
    const v = clampW(w);
    setWide(v);
    if (save) storeSet(CHAT_W_KEY, v);
  };
  const grip = (
    // biome-ignore lint/a11y/useSemanticElements: a focusable, draggable window splitter is not an <hr>
    <div
      class="chat-grip"
      role="separator"
      aria-orientation="vertical"
      aria-label="ปรับความกว้างแชท (ดับเบิลคลิกเพื่อคืนค่า)"
      aria-valuemin={CHAT_MIN_W}
      aria-valuemax={chatMaxW()}
      aria-valuenow={wide}
      tabIndex={0}
      onPointerDown={(e) => {
        const el = e.currentTarget as HTMLElement;
        const x0 = e.clientX;
        const w0 = root.current?.getBoundingClientRect().width ?? wide;
        el.setPointerCapture(e.pointerId);
        let last = w0;
        const move = (m: PointerEvent) => {
          last = clampW(w0 + (x0 - m.clientX));
          setWide(last);
        };
        const up = () => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          storeSet(CHAT_W_KEY, last);
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      }}
      onDblClick={() => widen(CHAT_MIN_W, true)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          widen(wide + (e.key === 'ArrowLeft' ? 32 : -32), true);
        }
      }}
    />
  );
  const showConv = !narrow || sel !== null || editing !== null;
  const showList = !narrow || !showConv;

  const sendForward = (m: Line, to: { k: 'room'; id: number } | { k: 'dm'; uid: string }) => {
    const from = m.uid === self.uid ? self.name : (m.name ?? nameOf(m.uid));
    const text = forwardText(from, m.file ? `แนบไฟล์ ${m.text}` : plain(m.text), linkTo(m.id));
    if (to.k === 'dm') house.send({ t: 'dm', to: to.uid, text });
    else house.send({ t: 'chat', text, scope: 'all', ch: to.id });
    setForwardOf(null);
    toast('ส่งต่อข้อความแล้ว');
  };

  return (
    <>
      <section
        ref={root}
        class={`chat px${narrow ? ' narrow' : ''}${full ? ' full' : ''}${over ? ' dropping' : ''}`}
        aria-label="แชทในบ้าน"
        style={{ '--chat-w': `${wide}px`, '--chat-fs': `${CHAT_FONT_SIZES[fs]}px` }}
        onDragOver={(e) => {
          if (sel?.k === 'dm' || !e.dataTransfer?.types.includes('Files')) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (sel?.k === 'dm' || !e.dataTransfer?.files.length) return;
          e.preventDefault();
          setOver(false);
          stage(e.dataTransfer.files);
        }}
      >
        {grip}
        {showList && listPane}
        {showConv && conv}
        {menu && (
          <MessageMenu
            within={root.current?.getBoundingClientRect()}
            x={menu.x}
            y={menu.y}
            head={`ข้อความของ ${menu.m.uid === self.uid ? 'คุณ' : (menu.m.name ?? nameOf(menu.m.uid))} · ${clock(menu.m.at)}`}
            items={menuItems(menu.m, menu.inThread)}
            onClose={() => setMenu(null)}
          />
        )}
        {picking && (
          <EmojiPicker
            within={root.current?.getBoundingClientRect()}
            x={picking.x}
            y={picking.y}
            uid={self.uid}
            onClose={() => setPicking(null)}
            onPick={(e) => {
              const m = picking.m;
              setPicking(null);
              // picking the one you already gave takes it back, like tapping its chip
              react(m, e, !myReacted(m, e));
            }}
          />
        )}
      </section>
      {remindOf && (
        <RemindDialog
          onClose={() => setRemindOf(null)}
          onPick={(at) => {
            house.send({ t: 'msg.remind', ...target(), id: remindOf.id, at });
            setRemindOf(null);
            toast(`จะเตือน ${remindWhen(at)}`);
          }}
        />
      )}
      {forwardOf && (
        <ForwardDialog
          line={forwardOf}
          fromDm={sel?.k === 'dm'}
          rooms={rooms}
          people={everyone.filter((p) => p.uid !== self.uid)}
          onSend={(to) => sendForward(forwardOf, to)}
          onClose={() => setForwardOf(null)}
        />
      )}
    </>
  );
}
