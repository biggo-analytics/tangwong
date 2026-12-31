import { dayKey, MEET_ZONE, mmss, nextDaily, thaiDay } from '@tangwong/meeting';
import {
  type Member,
  type OfficeAction,
  type OfficeBooking,
  officeOverlap,
  officePhase,
  roomZone,
} from '@tangwong/protocol';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { SFX } from '../art/art.js';
import type { HouseSession } from '../lib/house';
import type { LocalMedia } from '../lib/media';
import { me, toast } from '../lib/store';
import { clock, day } from '../lib/util';
import { useVisibleTick } from '../lib/visible-tick';
import { ConfirmButton } from './common';
import { DailyWork } from './DailyWork';
import { GoogleCalendarSync } from './GoogleCalendarSync';
import { EndStage, liveStage, Seminar } from './Seminar';
import '../styles/office-activities.css';

type Props = {
  members: Member[];
  house: HouseSession;
  tab: string;
  close: () => void;
  talk: (sid: number) => void;
  zone: string;
  enter: (zone: string) => void;
  openTab?: (tab: string) => void;
  openCard?: (board: number, card: number) => void;
};
type Action = Extract<OfficeAction, { kind: 'start' }>;
type Room = { zone: string; name: string };
const MINUTE = 60000;
function send(house: HouseSession, action: OfficeAction) {
  house.send({ t: 'office', action });
}
function rooms(house: HouseSession): Room[] {
  return [
    ...(house.map.value === 'v1' ? [{ zone: MEET_ZONE, name: 'ห้องประชุม' }] : []),
    ...house.layout.value.rooms.filter((r) => r.meet).map((r) => ({ zone: roomZone(r.id), name: r.name })),
  ];
}

/** Always mounted in the house. Never reopen a viewer's devices on leaving the stage. */
export function OfficeStatus({
  house,
  media,
  zone,
  open,
}: {
  house: HouseSession;
  media: LocalMedia;
  zone: string;
  open: () => void;
}) {
  const timer = house.office.value.timer;
  const joined = timer?.participants.some((p) => p.uid === house.uid);
  const phase = officePhase(timer, house.serverNow());
  const stage = liveStage(house, zone);
  const viewer = !!stage && stage.uid !== house.uid;
  useVisibleTick(joined && phase ? 1000 : stage ? 10000 : null);
  useLayoutEffect(() => {
    media.setAudience(viewer);
    return () => media.setAudience(false);
  }, [viewer, media]);
  const previous = useRef<number | null>(null);
  useEffect(() => {
    if (joined && previous.current !== null && previous.current !== phase?.until) {
      SFX.pop();
      toast(!phase ? 'ครบรอบทำงานแล้ว' : phase.resting ? 'ได้เวลาพักพร้อมกัน' : 'เริ่มรอบทำงานกันต่อ');
    }
    previous.current = joined && phase ? phase.until : null;
  }, [joined, phase?.until]);
  if (!joined || !phase) return null;
  return (
    <button type="button" class="oa-clock" onClick={open}>
      {phase.resting ? 'พัก' : 'ทำงาน'} · {mmss(phase.seconds)}
    </button>
  );
}

function Cowork({ house }: { house: HouseSession }) {
  const [work, setWork] = useState<Action['work']>(25);
  const [rest, setRest] = useState<Action['rest']>(5);
  const [rounds, setRounds] = useState<Action['rounds']>(4);
  const timer = house.office.value.timer;
  const phase = officePhase(timer, house.serverNow());
  useVisibleTick(phase ? 1000 : null);
  if (!timer || !phase)
    return (
      <>
        <h3>ทำงานด้วยกัน</h3>
        <p>กำหนดเวลาทำงานและพักต่อรอบ ทุกคนใช้เวลาเดียวกัน</p>
        <div class="oa-row oa-fields">
          <label>
            ทำงาน
            <select value={work} onChange={(e) => setWork(Number(e.currentTarget.value) as Action['work'])}>
              {[15, 25, 45].map((n) => (
                <option key={n} value={n}>
                  {n} นาที
                </option>
              ))}
            </select>
          </label>
          <label>
            พัก
            <select value={rest} onChange={(e) => setRest(Number(e.currentTarget.value) as Action['rest'])}>
              {[5, 10, 15].map((n) => (
                <option key={n} value={n}>
                  {n} นาที
                </option>
              ))}
            </select>
          </label>
          <label>
            จำนวนรอบ
            <select value={rounds} onChange={(e) => setRounds(Number(e.currentTarget.value) as Action['rounds'])}>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n} รอบ
                </option>
              ))}
            </select>
          </label>
        </div>
        <button type="button" class="btn primary" onClick={() => send(house, { kind: 'start', work, rest, rounds })}>
          เริ่มจับเวลา
        </button>
      </>
    );
  const joined = timer.participants.some((p) => p.uid === house.uid);
  return (
    <>
      <div class={`oa-dial ${phase.resting ? 'oa-rest' : ''}`}>
        <b>
          {phase.resting ? 'เวลาพัก' : 'ช่วงทำงาน'} · รอบ {phase.round}/{timer.rounds}
        </b>
        <output role="timer">{mmss(phase.seconds)}</output>
        <progress max={(phase.resting ? timer.rest : timer.work) * 60} value={phase.seconds} aria-label="เวลาที่เหลือ" />
        <small>
          {phase.resting ? 'พัก' : 'ทำงาน'}ถึง {clock(phase.until)} น. · เริ่มโดย {timer.name}
        </small>
      </div>
      <p>
        ร่วมรอบ {timer.participants.length} คน · {timer.participants.map((p) => p.name).join(' · ')}
      </p>
      <div class="oa-row">
        {timer.uid !== house.uid && (
          <button
            type="button"
            class={`btn ${joined ? '' : 'primary'}`}
            onClick={() => send(house, { kind: 'join', id: timer.id, on: !joined })}
          >
            {joined ? 'ออกจากรอบ' : 'เข้าร่วมรอบ'}
          </button>
        )}
        {(timer.uid === house.uid || house.can('build') || !house.roster.value.some((p) => p.uid === timer.uid)) && (
          <ConfirmButton
            label="หยุดจับเวลาทุกคน"
            confirm="ยืนยันหยุดจับเวลา"
            onConfirm={() => send(house, { kind: 'stop', id: timer.id })}
          />
        )}
      </div>
    </>
  );
}

function Help({ house, talk, close, members }: Props) {
  const [text, set] = useState('');
  const signs = house.office.value.help.filter((h) => h.until > house.serverNow());
  const mine = signs.some((h) => h.uid === house.uid);
  useVisibleTick(signs.length ? 10000 : null);
  return (
    <>
      <DailyWork house={house} members={members} requests />
      <h3>ขอความช่วยเหลือ</h3>
      <p>ป้ายจะอยู่เหนือหัว 30 นาที เพื่อนกดชวนคุยส่วนตัวได้</p>
      <form
        class="oa-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) {
            send(house, { kind: 'help', text: text.trim() });
            set('');
          }
        }}
      >
        <input
          placeholder="เช่น ช่วยดูโค้ดหน่อย"
          value={text}
          onInput={(e) => set(e.currentTarget.value)}
          maxLength={60}
          aria-label="ข้อความบนป้าย"
        />
        <button type="submit" class="btn sm primary" disabled={!text.trim()}>
          {mine ? 'เปลี่ยนป้าย' : 'ติดป้าย'}
        </button>
      </form>
      {signs.map((h) => {
        const peer = house.roster.value.find((p) => p.uid === h.uid);
        return (
          <article key={h.uid}>
            <b>{h.text}</b>
            <small>
              {h.name} · ถึง {clock(h.until)} น.
            </small>
            {h.uid === house.uid ? (
              <button type="button" class="btn sm" onClick={() => send(house, { kind: 'clear' })}>
                เก็บป้าย
              </button>
            ) : (
              <button
                type="button"
                class="btn sm"
                disabled={!peer}
                onClick={() => {
                  if (peer) {
                    close();
                    talk(peer.sid);
                  }
                }}
              >
                {peer ? 'เข้าไปช่วย' : 'ออฟไลน์'}
              </button>
            )}
          </article>
        );
      })}
    </>
  );
}

function Enter({
  zone,
  enter,
  close,
  label = 'เข้าห้องประชุม',
}: Pick<Props, 'enter' | 'close' | 'zone'> & { label?: string }) {
  return (
    <button
      type="button"
      class="btn sm"
      onClick={() => {
        close();
        enter(zone);
      }}
    >
      {label}
    </button>
  );
}

function BookingRow({ props, booking: b, room }: { props: Props; booking: OfficeBooking; room: string }) {
  const { house } = props;
  const joined = b.attendees.includes(house.uid);
  return (
    <article>
      <b>{b.title}</b>
      <small>
        {room} · {day(b.start)} {clock(b.start)}–{dayKey(b.end) !== dayKey(b.start) ? `${day(b.end)} ` : ''}
        {clock(b.end)} น.
      </small>
      <small>
        จองโดย {b.name} · เข้าร่วม {b.attendees.length} คน
      </small>
      <div class="oa-row">
        <Enter {...props} zone={b.zone} />
        {b.uid !== house.uid && (
          <button type="button" class="btn sm" onClick={() => send(house, { kind: 'attend', id: b.id, on: !joined })}>
            {joined ? 'ถอนชื่อ' : 'ลงชื่อเข้าร่วม'}
          </button>
        )}
        <GoogleCalendarSync house={house} booking={b} room={room} />
        {(b.uid === house.uid || house.can('build')) && (
          <ConfirmButton
            label="ยกเลิกการจอง"
            confirm="ยืนยันยกเลิกการจอง"
            onConfirm={() => send(house, { kind: 'cancel', id: b.id })}
          />
        )}
      </div>
    </article>
  );
}

/** Inputs and labels use Bangkok local time even when the device is abroad. */
function Booking(props: Props) {
  const { house } = props;
  const now = house.serverNow();
  const [date, setDate] = useState(() =>
    new Date((Math.floor(now / (15 * MINUTE)) + 2) * 15 * MINUTE + 7 * 3600000).toISOString().slice(0, 16),
  );
  const [minutes, setMinutes] = useState(60);
  const [title, setTitle] = useState('');
  const all = rooms(house);
  const [target, setTarget] = useState('');
  const room = all.find((r) => r.zone === target) ?? all[0];
  const start = Date.parse(`${date}:00+07:00`);
  const valid = Number.isFinite(start) && start > now && start <= now + 180 * 86400000;
  const end = start + minutes * MINUTE;
  const bookings = house.office.value.bookings.filter((b) => b.end > now);
  useVisibleTick(30000);
  if (!room) return <p>เพิ่มห้องประชุมในบ้านเพื่อเริ่มจอง</p>;
  const busy = officeOverlap(bookings, room.zone, start, end);
  const upcoming = bookings.filter((b) => b.zone === room.zone);
  return (
    <>
      <h3>จองห้องประชุม</h3>
      <form
        class="oa-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && !busy && title.trim())
            send(house, { kind: 'book', title: title.trim(), zone: room.zone, start, end });
        }}
      >
        <label>
          หัวข้อประชุม
          <input
            value={title}
            onInput={(e) => setTitle(e.currentTarget.value)}
            maxLength={80}
            required
            placeholder="เช่น ประชุมทีม"
          />
        </label>
        <div class="oa-row oa-fields">
          <label>
            เริ่มประชุม (เวลาไทย)
            <input type="datetime-local" value={date} required onInput={(e) => setDate(e.currentTarget.value)} />
          </label>
          <label>
            ระยะเวลา
            <select value={minutes} onChange={(e) => setMinutes(Number(e.currentTarget.value))}>
              {[15, 30, 45, 60, 90, 120, 180, 240].map((m) => (
                <option key={m} value={m}>
                  {m} นาที
                </option>
              ))}
            </select>
          </label>
        </div>
        {valid ? (
          <p>
            {day(start)} · {clock(start)}–{clock(end)} น. {dayKey(start) !== dayKey(end) ? 'วันถัดไป' : ''}
          </p>
        ) : (
          <p role="alert">เลือกเวลาในอนาคตไม่เกิน 180 วัน</p>
        )}
        <div class="oa-row">
          {all.map((r) => (
            <button
              key={r.zone}
              type="button"
              class="btn sm"
              aria-pressed={room.zone === r.zone}
              onClick={() => setTarget(r.zone)}
            >
              {r.name}
              {valid && (officeOverlap(bookings, r.zone, start, end) ? ' · ไม่ว่าง' : ' · ว่าง')}
            </button>
          ))}
        </div>
        <button type="submit" class="btn primary" disabled={busy || !valid || !title.trim()}>
          ยืนยันการจอง
        </button>
      </form>
      <h3>ตารางจอง · {room.name}</h3>
      {!upcoming.length && <p>ยังไม่มีการจอง</p>}
      {upcoming.map((b) => (
        <BookingRow key={b.id} props={props} booking={b} room={room.name} />
      ))}
    </>
  );
}

function Dashboard(props: Props) {
  const { house } = props;
  const now = house.serverNow();
  useVisibleTick(30000);
  const all = rooms(house);
  const booked = house.office.value.bookings.filter(
    (b) => b.end > now && b.attendees.includes(house.uid) && all.some((r) => r.zone === b.zone),
  );
  const events = house.events.value.filter(
    (e) => e.game === 'meeting' && e.at > now - 30 * MINUTE && (e.uid === house.uid || e.rsvp[house.uid] !== 'no'),
  );
  const tasks = all.flatMap((r) => {
    const meet = house.viewOf(r.zone);
    return (meet?.todo ?? [])
      .filter((i) => !i.done && !i.card && (i.assignee ? i.assignee === house.uid : i.who === me.value?.name))
      .map((i) => ({ ...r, item: i }));
  });
  const daily = all.flatMap((r) => {
    const meet = house.viewOf(r.zone);
    const update = meet?.updates.find((u) => u.uid === house.uid);
    const at = meet && nextDaily(meet.settings, now, meet.off);
    return at || update?.today || update?.blockers ? [{ ...r, at, update }] : [];
  });
  return (
    <>
      {props.openTab && (
        <button type="button" class="btn sm" onClick={() => props.openTab?.('team')}>
          เปิดพื้นที่ทีม
        </button>
      )}
      <DailyWork
        house={house}
        members={props.members}
        inbox={{ meetings: tasks, openTab: props.openTab, openCard: props.openCard }}
      />
      <h3>งานที่ได้รับมอบหมาย · {tasks.length}</h3>
      {!tasks.length && <p>ไม่มีงานค้างที่มอบหมายให้คุณ</p>}
      {tasks.map(({ zone, name, item }) => (
        <article key={`${zone}:${item.id}`}>
          <label class="oa-check">
            <input
              type="checkbox"
              checked={false}
              id={`assigned-${zone}-${item.id}`}
              onChange={() => house.send({ t: 'mt.done', room: zone, id: item.id, done: true })}
            />
            {item.text}
          </label>
          <small>
            {name} · มอบหมายโดย {item.name}
            {!item.assignee ? ' · ตรงกับชื่อของคุณ' : ''}
          </small>
        </article>
      ))}
      <h3>นัดประชุม</h3>
      {!booked.length && !events.length && <p>ยังไม่มีนัดประชุม</p>}
      {booked.map((b) => (
        <BookingRow key={b.id} props={props} booking={b} room={all.find((r) => r.zone === b.zone)!.name} />
      ))}
      {events.map((e) => (
        <article key={e.id}>
          <b>{e.note || 'นัดประชุม'}</b>
          <small>
            {day(e.at)} · {clock(e.at)} น. · {e.name}
          </small>
          <button
            type="button"
            class="btn sm"
            aria-pressed={e.rsvp[house.uid] === 'yes'}
            onClick={() =>
              house.send({ t: 'event.rsvp', id: e.id, rsvp: e.rsvp[house.uid] === 'yes' ? 'maybe' : 'yes' })
            }
          >
            {e.rsvp[house.uid] === 'yes' ? 'ยืนยันแล้ว' : 'ยืนยันเข้าร่วม'}
          </button>
        </article>
      ))}
      <h3>งานและอุปสรรคจาก Daily</h3>
      {!daily.length && <p>ยังไม่มีงานจาก Daily ในช่วง 3 วันที่ผ่านมา</p>}
      {daily.map(({ zone, name, at, update: u }) => (
        <article key={zone}>
          <b>{name}</b>
          {at && (
            <small>
              รอบถัดไป · {day(at)} {clock(at)} น.
            </small>
          )}
          {u && <small>อัปเดต {thaiDay(u.day)}</small>}
          {u?.today && <p>วางแผนไว้ · {u.today}</p>}
          {u?.blockers && <p>ติดขัด · {u.blockers}</p>}
          <Enter {...props} zone={zone} />
        </article>
      ))}
    </>
  );
}

function StageList(props: Props) {
  const { house, zone } = props;
  const all = rooms(house);
  useVisibleTick(10000);
  return (
    <>
      <h3>เวทีสัมมนา</h3>
      {!all.length && <p>เพิ่มห้องประชุมในบ้านเพื่อเปิดเวที</p>}
      {all.map((r) => {
        const stage = liveStage(house, r.zone);
        return (
          <article key={r.zone}>
            <b>{r.name}</b>
            {zone === r.zone ? (
              <Seminar house={house} zone={zone} />
            ) : stage ? (
              <>
                <p>
                  {stage.title} · {stage.name}
                </p>
                <EndStage house={house} stage={stage} zone={zone} />
              </>
            ) : (
              <p>เข้าห้องแล้วเปิดแท็บ “เวที” เพื่อเริ่มสัมมนา</p>
            )}
            <Enter {...props} zone={r.zone} label={stage ? 'เข้าเวที' : 'เข้าห้องประชุม'} />
          </article>
        );
      })}
    </>
  );
}

export function OfficeActivities(props: Props) {
  const { tab, house } = props;
  return (
    <section class="oa">
      {tab === 'cowork' ? (
        <Cowork house={house} />
      ) : tab === 'help' ? (
        <Help {...props} />
      ) : tab === 'booking' ? (
        <Booking {...props} />
      ) : tab === 'stage' ? (
        <StageList {...props} />
      ) : (
        <Dashboard {...props} />
      )}
    </section>
  );
}
