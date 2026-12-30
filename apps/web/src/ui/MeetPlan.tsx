import { signal } from '@preact/signals';
import { dayKey, thaiDay } from '@tangwong/meeting';
import type { MeetCardLine, MeetMode, MeetPlanHead, MeetPlanInfo } from '@tangwong/protocol/meet-plan';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ApiError, api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { toast } from '../lib/store';
import { clock } from '../lib/util';
import { Icon } from './common';
import '../styles/meet-plan.css';

// From a meeting to the task board (ADR 0051), as the people of the room see it: the strip with the linked board and
// what the assistant is doing, the cards of whoever speaks in a stand-up, and the note for those who already left.

const LinkDialog = lazyOf(() => import('./MeetPlanDialog').then((m) => m.MeetLinkDialog), null);

export const MODE_TEXT: Record<MeetMode, string> = { auto: 'ลงบอร์ดให้เลย', ask: 'ตรวจก่อน' };

const ERRORS: Record<string, string> = {
  not_allowed: 'ห้องประชุมนี้ไม่มีแล้ว',
  not_in_room: 'เข้าห้องประชุมก่อน แล้วลองใหม่',
  not_board_member: 'เฉพาะสมาชิกของบอร์ดนั้นที่ทำได้',
  not_board_admin: 'เฉพาะผู้ดูแลบอร์ดที่ทำได้',
  no_link: 'ห้องนี้ยังไม่ได้เชื่อมบอร์ด',
  no_plan: 'รายการชุดนี้ไม่มีแล้ว หรือคุณไม่ได้อยู่ในประชุมนั้น',
  no_speech: 'ยังไม่มีคำพูดใหม่ตั้งแต่ครั้งก่อน',
  plan_busy: 'ผู้ช่วยกำลังอ่านอยู่ รอสักครู่',
  board_full: 'บอร์ดเต็มแล้ว สร้างการ์ดเพิ่มไม่ได้',
  board_closed: 'บอร์ดนี้ปิดอยู่ เปิดบอร์ดก่อน',
};
export const planError = (e: unknown) => (e instanceof ApiError && ERRORS[e.code]) || errorText(e);

/** "14:02–14:31", with the day when it was not today. */
export function heardAt(p: { since: number; until: number }, now: number): string {
  const [from, to] = [clock(p.since), clock(p.until)];
  const time = from === to ? from : `${from}–${to}`;
  const day = dayKey(p.until);
  return day === dayKey(now) ? time : `${thaiDay(day)} ${time}`;
}

/** What the server last said about each room, shared by everything here that shows it. */
const rooms = signal<Readonly<Record<string, MeetPlanInfo>>>({});
/** The room whose strip is on the screen. */
const onStrip = signal('');
const keyOf = (house: HouseSession, of: string | number) => `${house.id}:${of}`;
/** Plans this person has already seen or put away here. */
const told = signal<readonly string[]>([]);
const tell = (house: HouseSession, plan: number) => {
  const key = keyOf(house, plan);
  if (!told.peek().includes(key)) told.value = [...told.peek(), key];
};

/** Changes whenever the house says something about this room; what it says about another one changes nothing here. */
function useTurn(house: HouseSession, room: string): number {
  const last = useRef(0);
  const planned = house.meetPlanned.value;
  if (planned?.zone === room) last.current = planned.n;
  return last.current;
}

/** Asked when it is first shown, after a reconnect, and whenever the house says something changed. */
function useRoom(house: HouseSession, room: string): [MeetPlanInfo | undefined, (info: MeetPlanInfo) => void] {
  const key = keyOf(house, room);
  const open = house.status.value === 'open';
  const turn = useTurn(house, room);
  const keep = (info: MeetPlanInfo) => {
    rooms.value = { ...rooms.peek(), [key]: info };
  };
  useEffect(() => {
    if (!open || !room) return;
    let live = true;
    api.meetPlan(house.id, { action: 'info', room }).then(
      (info) => {
        if (live) keep(info);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [house, key, open, turn]);
  return [rooms.value[key], keep];
}

const shown = (p: MeetPlanHead) => p.state === 'ready' || p.state === 'done';

/** The strip at the top of the meeting's tools. Nothing where the assistant is not set up. */
export function MeetPlanStrip({ house }: { house: HouseSession }) {
  const room = house.meetAt.value;
  const key = keyOf(house, room);
  const [info, keep] = useRoom(house, room);
  const [linking, setLinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const plan = info?.plans[0];
  useEffect(() => {
    onStrip.value = key;
    return () => {
      if (onStrip.peek() === key) onStrip.value = '';
    };
  }, [key]);
  useEffect(() => {
    // what stands on the strip was told, also when a stand-up takes its place
    for (const p of info?.plans.filter(shown) ?? []) tell(house, p.id);
  }, [info]);
  if (!info?.on) return null;
  const { link } = info;
  const older = info.plans.slice(1).filter(shown);
  const reading = plan?.state === 'run' || plan?.state === 'wait';
  const run = async () => {
    setBusy(true);
    try {
      keep(await api.meetPlan(house.id, { action: 'run', room, sid: house.sid.value }));
    } catch (e) {
      toast(planError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section class="mp-strip" aria-label="งานจากประชุมเข้าบอร์ด">
      <div class="mp-link">
        <Icon name="kanban" />
        {link?.board ? (
          <span>
            <i class="mp-dot" style={{ background: link.board.color }} />
            <b>{link.board.name}</b>
            <small>{MODE_TEXT[link.mode]}</small>
          </span>
        ) : (
          <span>{link ? 'งานจากห้องนี้เข้าบอร์ดที่คุณไม่ได้อยู่' : 'ยังไม่ได้เชื่อมบอร์ดงาน'}</span>
        )}
        {link?.mine && (
          <button
            type="button"
            class="icon-btn"
            aria-haspopup="dialog"
            aria-label="ตั้งค่าบอร์ดของห้องประชุม"
            onClick={() => setLinking(true)}
          >
            <Icon name="cog" />
          </button>
        )}
        {!link && (
          <button type="button" class="btn xs" aria-haspopup="dialog" onClick={() => setLinking(true)}>
            เชื่อมบอร์ด
          </button>
        )}
      </div>
      {link?.board && (
        <div class="mp-now" role="status">
          <Latest house={house} plan={plan} />
          {link.mine && (plan?.state === 'fail' || plan?.again) ? (
            <button type="button" class="btn sm" disabled={busy} onClick={() => void run()}>
              ลองใหม่
            </button>
          ) : (
            plan &&
            shown(plan) && (
              <button
                type="button"
                class={plan.open ? 'btn sm primary' : 'btn sm'}
                aria-haspopup="dialog"
                onClick={() => {
                  house.openPlan.value = plan.id;
                }}
              >
                {plan.open ? `ตรวจ ${plan.open} รายการ` : 'ดูรายการ'}
              </button>
            )
          )}
        </div>
      )}
      {link?.mine && !reading && plan?.state !== 'fail' && (
        <button type="button" class="btn xs ghost mp-run" disabled={busy} onClick={() => void run()}>
          <Icon name="sparkle" />
          อัปเดตบอร์ดจากประชุมนี้
        </button>
      )}
      {older.length > 0 && (
        <details class="mp-old">
          <summary>ประชุมก่อนหน้า {older.length} ครั้ง</summary>
          {older.map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => {
                house.openPlan.value = p.id;
              }}
            >
              {heardAt(p, house.serverNow())}
              <small>
                {[p.on && `ลงบอร์ดแล้ว ${p.on}`, p.open && `รอตรวจ ${p.open}`].filter(Boolean).join(' · ') ||
                  'ไม่ได้ลงบอร์ด'}
              </small>
              <Icon name="chev" />
            </button>
          ))}
        </details>
      )}
      {linking && <LinkDialog house={house} info={info} onInfo={keep} onClose={() => setLinking(false)} />}
    </section>
  );
}

/** One line about the newest plan of the room. */
function Latest({ house, plan }: { house: HouseSession; plan: MeetPlanHead | undefined }) {
  if (!plan) return <p>จบ Daily หรือทุกคนออกจากห้องแล้ว ผู้ช่วยประชุมจะสรุปงานลงบอร์ดให้</p>;
  const when = `ประชุม ${heardAt(plan, house.serverNow())}`;
  if (plan.state === 'run' || (plan.state === 'wait' && !plan.again))
    return (
      <p class="mp-busy">
        <i class="mp-spin" aria-hidden="true" />
        <span>
          <b>ผู้ช่วยกำลังอ่านประชุม</b>
          <small>{when}</small>
        </span>
      </p>
    );
  const [head, more] =
    plan.state === 'wait'
      ? ['ผู้ช่วยยังไม่ว่าง', 'จะลองใหม่ให้เอง']
      : plan.state === 'fail'
        ? ['ผู้ช่วยยังไม่พร้อม', 'บอร์ดยังเหมือนเดิม']
        : plan.state === 'empty'
          ? ['ไม่พบเรื่องที่ต้องลงบอร์ด', when]
          : plan.on
            ? [`ลงบอร์ดแล้ว ${plan.on} รายการ`, plan.open ? `${when} · รอตรวจ ${plan.open}` : when]
            : plan.open
              ? [`พบ ${plan.open} เรื่องจากประชุม`, plan.check ? `${when} · ควรตรวจ ${plan.check}` : when]
              : ['ไม่มีรายการลงบอร์ด', when];
  return (
    <p>
      <b>{head}</b>
      <small>{more}</small>
    </p>
  );
}

/** What the person speaking in a stand-up has open on the linked board. */
export function SpeakerCards(props: {
  house: HouseSession;
  uid: string;
  onOpenCard?: ((board: number, card: number) => void) | undefined;
}) {
  const { house, uid } = props;
  const room = house.meetAt.value;
  const board = useRoom(house, room)[0]?.link?.board;
  const turn = useTurn(house, room);
  const [got, setGot] = useState<{ uid: string; cards: MeetCardLine[] } | null>(null);
  useEffect(() => {
    if (!board) return;
    let live = true;
    api.meetPlan(house.id, { action: 'info', room, who: uid }).then(
      (info) => {
        if (live) setGot({ uid, cards: info.cards ?? [] });
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [house, room, board?.id, uid, turn]);
  if (!board || got?.uid !== uid || !got.cards.length) return null;
  const today = dayKey(house.serverNow());
  return (
    <section class="mp-mine" aria-label="การ์ดของคนที่กำลังพูด">
      <h4>
        <Icon name="kanban" />
        การ์ดใน {board.name}
      </h4>
      <ul>
        {got.cards.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => props.onOpenCard?.(board.id, c.id)}>
              <span>{c.title}</span>
              <small>
                {c.list}
                {c.due && (
                  <time dateTime={c.due} class={c.due < today ? 'late' : ''}>
                    {c.due < today ? 'เลยกำหนด' : 'ส่ง'} {thaiDay(c.due)}
                  </time>
                )}
              </small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FRESH_MS = 30 * 60_000;

/** For people who left the room before the assistant was ready. */
export function MeetPlanNotice({ house }: { house: HouseSession }) {
  const room = house.meetPlanned.value?.zone ?? '';
  const hidden = onStrip.value === keyOf(house, room) || house.openPlan.value !== null;
  const [info] = useRoom(house, hidden ? '' : room);
  const seen = told.value;
  // only the newest: an older one was told when it was new
  const plan = hidden ? undefined : info?.plans.find(shown);
  if (!plan || !(plan.on + plan.open) || house.serverNow() - plan.at > FRESH_MS) return null;
  if (seen.includes(keyOf(house, plan.id))) return null;
  return (
    <div class="social-notice mp-notice" role="status">
      <span>
        {plan.on ? `ผู้ช่วยประชุมลงบอร์ดให้แล้ว ${plan.on} รายการ` : 'ผู้ช่วยประชุมสรุปงานแล้ว'}
        {plan.open > 0 && ` · รอตรวจ ${plan.open}`}
      </span>
      <button
        type="button"
        class="btn sm primary"
        onClick={() => {
          tell(house, plan.id);
          house.openPlan.value = plan.id;
        }}
      >
        {plan.open ? 'ตรวจ' : 'ดู'}
      </button>
      <button type="button" aria-label="ปิดการแจ้งงานจากประชุม" onClick={() => tell(house, plan.id)}>
        ×
      </button>
    </div>
  );
}
