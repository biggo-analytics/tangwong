import {
  GAME_LABELS,
  HOUSE_GIFTS,
  type HouseGift,
  type Member,
  type PhotoPose,
  type PhotoScene,
  type SocialAction,
  seatsNeeded,
} from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { clock, day } from '../lib/util';
import { useVisibleTick } from '../lib/visible-tick';
import '../styles/social.css';
import { ConfirmButton } from './common';
import { GroupPhoto, photoScenes } from './GroupPhoto';
import { lastVisit } from './SocialNotices';
import { VotesPane } from './Votes';

interface Props {
  house: HouseSession;
  tab: string;
  close: () => void;
  members: Member[];
  enterTable: (table: string) => void;
  presetTo?: string;
  openTab: (tab: string) => void;
}

const dateText = (time: number) => `${day(time)} ${clock(time)} น.`;
const localTime = (at: number) => new Date(at + 7 * 3_600_000).toISOString().slice(0, 16);
const fromLocal = (input: string) => Date.parse(`${input}+07:00`);
const send = (house: HouseSession, action: SocialAction) => {
  if (house.status.peek() !== 'open') return toast('รอเชื่อมต่อบ้านอีกครั้ง');
  house.send({ t: 'social', action });
};

function Remove({
  house,
  section,
  id,
  label = 'ลบ',
}: {
  house: HouseSession;
  section: Extract<SocialAction, { kind: 'remove' }>['section'];
  id: number;
  label?: string;
}) {
  return (
    <ConfirmButton
      label={label}
      confirm={`ยืนยัน${label}`}
      onConfirm={() => send(house, { kind: 'remove', section, id })}
    />
  );
}

function Quick({ house, close, enterTable }: Props) {
  const { invites } = house.social.value;
  const uid = house.uid;
  const tables = house.tables.value;
  const [choice, setChoice] = useState('');
  const [target, setTarget] = useState(0);
  const available = tables.filter(
    (t) => !t.live && !invites.some((i) => i.table === t.table) && seatsNeeded({ uid, target: t.seats }, t) > 0,
  );
  const table = available.find((t) => t.table === choice) ?? available[0];
  const min = table
    ? Math.max(table.game === 'spy' ? 3 : 2, table.seats - seatsNeeded({ uid, target: table.seats }, table) + 1)
    : 2;
  const count = table ? Math.max(min, Math.min(target || table.seats, table.seats)) : 0;
  return (
    <>
      <p class="muted">ชวนเพื่อนที่ออนไลน์เข้าวงได้ทันที คำชวนอยู่ 5 นาที นับคุณรวมในวงแล้ว กดเข้าวงเพื่อเลือกที่นั่ง</p>
      {invites.map((i) => {
        const t = tables.find((t) => t.table === i.table);
        const n = t ? seatsNeeded(i, t) : 0;
        return (
          <article key={i.id}>
            <h4>
              {t?.name ?? 'ปิดวงแล้ว'} · {t?.live ? 'เริ่มเกมแล้ว' : n ? `ขาดอีก ${n} คน` : 'ครบแล้ว'}
            </h4>
            <small>
              ชวนโดย {i.name} · ถึง {clock(i.until)} น.
            </small>
            <div class="social-line">
              {t && (
                <button
                  type="button"
                  class="btn sm primary"
                  onClick={() => {
                    close();
                    enterTable(i.table);
                  }}
                >
                  เข้าวงเลย
                </button>
              )}
              {(i.uid === uid || house.can('board')) && (
                <Remove house={house} section="invites" id={i.id} label="ยกเลิกคำชวน" />
              )}
            </div>
          </article>
        );
      })}
      {!invites.some((i) => i.uid === uid) &&
        (table ? (
          <article>
            <label>
              เลือกวงเกม
              <select
                value={table.table}
                onChange={(e) => {
                  setChoice(e.currentTarget.value);
                  setTarget(0);
                }}
              >
                {available.map((t) => (
                  <option key={t.table} value={t.table}>
                    {t.name} · {t.players.length}/{t.seats} ที่นั่ง
                  </option>
                ))}
              </select>
            </label>
            <label>
              เล่นทั้งหมดกี่คน
              <select value={count} onChange={(e) => setTarget(Number(e.currentTarget.value))}>
                {Array.from({ length: table.seats - min + 1 }, (_, i) => (
                  <option key={min + i} value={min + i}>
                    {min + i} คน
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              class="btn primary"
              onClick={() => send(house, { kind: 'invite', table: table.table, target: count })}
            >
              ชวนคนในบ้าน
            </button>
          </article>
        ) : (
          <p class="muted">ยังไม่มีวงว่าง ลองจัดวงเพิ่มหรือรอให้เกมจบก่อน</p>
        ))}
    </>
  );
}

function TimePolls({ house }: Props) {
  const { polls } = house.social.value;
  const [title, setTitle] = useState('');
  const [times, setTimes] = useState(() => [1, 2].map((n) => localTime(house.serverNow() + n * 86_400_000)));
  const [submitted, setSubmitted] = useState<number | null>(null);
  const now = house.serverNow();
  useVisibleTick(30_000);
  useEffect(() => {
    if (submitted !== null && polls.some((p) => p.uid === house.uid && p.id > submitted)) {
      setTitle('');
      setSubmitted(null);
    }
  }, [polls, submitted, house]);
  return (
    <>
      <p class="muted">เลือกเวลาว่างได้หลายช่วง แตะอีกครั้งเพื่อถอนเสียง คนสร้างโหวตลงนัดในบ้านได้จากช่วงที่ว่างตรงกันมากที่สุด</p>
      {polls.map((p) => {
        const slots = p.slots.filter((t) => t.time > now);
        const top = Math.max(1, ...slots.map((t) => t.count));
        const own = p.uid === house.uid;
        return (
          <article key={p.id}>
            <h4>{p.title}</h4>
            <small>โดย {p.name} · เวลาไทย</small>
            {slots.map((t) => (
              <div key={t.time} class="social-line">
                <button
                  type="button"
                  aria-pressed={t.voted}
                  onClick={() => send(house, { kind: 'vote', id: p.id, time: t.time, yes: !t.voted })}
                  class="social-option"
                >
                  {t.voted ? '✓ ' : ''}
                  {dateText(t.time)} <b>{t.count} คน</b>
                </button>
                {t.count === top &&
                  (own ? (
                    <ConfirmButton
                      label="ลงนัด"
                      confirm="ยืนยันลงนัด"
                      onConfirm={() => send(house, { kind: 'schedule', id: p.id, time: t.time })}
                    />
                  ) : (
                    <small>ว่างมากที่สุด</small>
                  ))}
              </div>
            ))}
            {(own || house.can('board')) && <Remove house={house} section="polls" id={p.id} label="ยกเลิกโหวต" />}
          </article>
        );
      })}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const values = times.map(fromLocal);
          if (
            values.some((t) => !Number.isFinite(t) || t <= house.serverNow()) ||
            new Set(values).size !== times.length
          )
            return toast('เลือกเวลาที่ไม่ซ้ำกันในอนาคต');
          setSubmitted(Math.max(0, ...polls.map((p) => p.id)));
          send(house, { kind: 'poll', title, times: values });
        }}
      >
        <label>
          หัวข้อนัด
          <input
            required
            maxLength={80}
            placeholder="เช่น เล่นเกมหลังเลิกงาน"
            value={title}
            onInput={(e) => setTitle(e.currentTarget.value)}
          />
        </label>
        <small>เลือก 2–6 เวลา ภายใน 60 วันข้างหน้า ตามเวลาไทย</small>
        {times.map((t, i) => (
          <div class="social-line" key={i}>
            <input
              type="datetime-local"
              min={localTime(now)}
              max={localTime(now + 60 * 86_400_000)}
              required
              aria-label={`เวลาที่ ${i + 1}`}
              value={t}
              onInput={(e) => {
                const value = e.currentTarget.value;
                setTimes(times.map((x, j) => (j === i ? value : x)));
              }}
            />
            {times.length > 2 && (
              <button
                type="button"
                class="btn sm"
                aria-label={`ลบเวลาที่ ${i + 1}`}
                onClick={() => setTimes(times.filter((_, j) => j !== i))}
              >
                ลบ
              </button>
            )}
          </div>
        ))}
        <div class="social-line">
          {times.length < 6 && (
            <button
              type="button"
              class="btn sm"
              onClick={() =>
                setTimes([
                  ...times,
                  localTime(
                    Math.min(
                      house.serverNow() + 60 * 86_400_000,
                      Math.max(...times.map(fromLocal).filter(Number.isFinite), house.serverNow()) + 86_400_000,
                    ),
                  ),
                ])
              }
            >
              เพิ่มเวลา
            </button>
          )}
          <button type="submit" disabled={!title.trim()} class="btn primary">
            สร้างโหวต
          </button>
        </div>
      </form>
    </>
  );
}

const giftIcon: Record<HouseGift, string> = { coffee: '☕', flower: '🌷', letter: '✉️', present: '🎁' };

function Deliveries({ house, tab, members, presetTo }: Props) {
  const mine = house.uid;
  const friends = members.filter((m) => m.uid !== mine);
  const name = (uid: string | null) =>
    uid === null ? 'ทุกคนในบ้าน' : (friends.find((f) => f.uid === uid)?.name ?? 'เพื่อน');
  const { gifts, capsules } = house.social.value;
  const timed = tab === 'capsules';
  const [to, choose] = useState(presetTo ?? '');
  const [note, write] = useState('');
  const [item, pick] = useState<HouseGift>('coffee');
  const [opens, setOpens] = useState(() => localTime(house.serverNow() + 86_400_000));
  const [submitted, setSubmitted] = useState<number | null>(null);
  const inbox = gifts.filter((g) => g.to === mine);
  const sent = gifts.filter((g) => g.uid === mine);
  const desk = house.desks.value.some((d) => d.owner === to);
  const latest = Math.max(0, ...(timed ? capsules : gifts).filter((g) => g.uid === mine).map((g) => g.id));
  useEffect(() => {
    if (submitted !== null && latest > submitted) {
      write('');
      setSubmitted(null);
      toast(timed ? 'ปิดผนึกแคปซูลแล้ว' : 'ฝากของไว้แล้ว');
    }
  }, [submitted, latest, timed]);
  return (
    <>
      {timed && <p class="muted">ส่งถึงเพื่อนคนเดียวหรือทั้งบ้าน ข้อความจะเปิดพร้อมกันตามเวลาที่เลือกและเก็บไว้อีก 30 วัน</p>}
      {!timed &&
        inbox.map((g) => (
          <article key={g.id}>
            <h4>
              {giftIcon[g.item]} {HOUSE_GIFTS[g.item]} จาก {g.name}
            </h4>
            <small>{dateText(g.at)}</small>
            {g.read ? (
              <p>{g.note}</p>
            ) : (
              <button type="button" class="btn primary" onClick={() => send(house, { kind: 'unwrap', id: g.id })}>
                เปิดของฝาก
              </button>
            )}
            <Remove house={house} section="gifts" id={g.id} />
          </article>
        ))}
      {timed || friends.length > 0 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (timed && (!Number.isFinite(fromLocal(opens)) || fromLocal(opens) <= house.serverNow()))
              return toast('เลือกเวลาเปิดในอนาคต');
            setSubmitted(latest);
            send(
              house,
              timed
                ? { kind: 'capsule', note, to: to || null, at: fromLocal(opens) }
                : { kind: 'gift', note, item, to },
            );
          }}
        >
          <label>
            ส่งถึง
            <select required={!timed} value={to} onChange={(e) => choose(e.currentTarget.value)}>
              <option value="">{timed ? 'ทุกคนในบ้าน' : 'เลือกเพื่อน'}</option>
              {friends.map((m) => (
                <option value={m.uid} key={m.uid}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          {timed ? (
            <label>
              เวลาเปิด (เวลาไทย ภายใน 366 วัน)
              <input
                type="datetime-local"
                min={localTime(house.serverNow())}
                max={localTime(house.serverNow() + 366 * 86_400_000)}
                required
                value={opens}
                onInput={(e) => setOpens(e.currentTarget.value)}
              />
            </label>
          ) : (
            <>
              <div class="social-line">
                {(Object.keys(HOUSE_GIFTS) as HouseGift[]).map((key) => (
                  <button
                    type="button"
                    key={key}
                    class="social-option"
                    aria-pressed={key === item}
                    onClick={() => pick(key)}
                  >
                    {giftIcon[key]} {HOUSE_GIFTS[key]}
                  </button>
                ))}
              </div>
              <small>
                {to ? (desk ? 'วางบนโต๊ะประจำของเพื่อน' : 'เพื่อนยังไม่มีโต๊ะ ส่งเข้ากล่องของฝากแทน') : 'ฝากไว้ได้แม้เพื่อนไม่ออนไลน์'} ·
                มีเพียงคุณกับเพื่อนที่เห็น
              </small>
            </>
          )}
          <label>
            {timed ? 'ข้อความในแคปซูล' : 'ข้อความแนบ'}
            <input
              maxLength={timed ? 400 : 120}
              value={note}
              required={timed}
              onInput={(e) => write(e.currentTarget.value)}
            />
          </label>
          <button type="submit" class="btn primary" disabled={timed ? !note.trim() : !to}>
            {timed ? 'ปิดผนึกแคปซูล' : 'ส่งของฝาก'}
          </button>
        </form>
      ) : (
        <p class="muted">ชวนเพื่อนเข้าบ้านก่อน แล้วฝากของไว้ให้กันได้เลย</p>
      )}
      {timed
        ? capsules.map((c) => (
            <article key={c.id}>
              <h4>{c.to === mine ? `จาก ${c.name}` : `${c.name} → ${name(c.to)}`}</h4>
              <small>
                {c.note ? 'เปิดแล้ว' : 'รอเปิด'} · {dateText(c.opens)}
              </small>
              {c.note && <p>{c.note}</p>}
              {(c.uid === mine || c.to === mine || (c.to === null && house.can('board'))) && (
                <Remove house={house} section="capsules" id={c.id} label={c.opened ? 'ลบ' : 'ยกเลิกแคปซูล'} />
              )}
            </article>
          ))
        : sent.length > 0 && (
            <details>
              <summary>ของที่ส่งไปแล้ว ({sent.length})</summary>
              {sent.map((g) => (
                <article key={g.id}>
                  <b>
                    {giftIcon[g.item]} ถึง {name(g.to)} · {g.read ? 'เปิดแล้ว' : 'รอเปิด'}
                  </b>
                  <p>{g.note}</p>
                  <Remove house={house} section="gifts" id={g.id} />
                </article>
              ))}
            </details>
          )}
    </>
  );
}

const missions = [
  { key: 'bloom', name: 'แบ่งปันของฝาก', task: 'ส่งของฝากให้เพื่อน', tab: 'gifts' },
  { key: 'sea', name: 'จัดทริปด้วยกัน', task: 'โหวตเวลาที่ว่าง', tab: 'poll' },
  { key: 'night', name: 'ความทรงจำของเรา', task: 'อยู่ในรูปที่ถ่ายสำเร็จ', tab: 'photos' },
] as const;

function Missions({ house, openTab }: Props) {
  const rewards = house.social.value.rewards;
  return (
    <>
      <p class="muted">แต่ละภารกิจนับคนละ 1 ครั้ง เมื่อครบแล้วทุกคนในบ้านเลือกใช้ฉากใหม่ได้ตอนตั้งกล้อง</p>
      {missions.map((m) => {
        const r = rewards[m.key];
        const done = r.progress >= r.goal;
        return (
          <article key={m.key}>
            <h4>
              {m.name} · {r.progress}/{r.goal} คน
            </h4>
            <progress aria-label={m.name} value={r.progress} max={r.goal} />
            <p>
              {m.task} · {done ? 'ปลดล็อกแล้ว' : 'รางวัล'} «{photoScenes[m.key]}»
            </p>
            <button type="button" class="btn sm" onClick={() => openTab(done ? 'photos' : m.tab)}>
              {done ? 'ไปถ่ายรูป' : 'ร่วมภารกิจ'}
            </button>
          </article>
        );
      })}
    </>
  );
}

const poses: Record<PhotoPose, string> = { stand: 'ยืน', jump: 'กระโดด', sit: 'นั่ง', left: 'หันซ้าย', right: 'หันขวา' };
function Photos({ house, openTab }: Props) {
  const { camera, album, rewards } = house.social.value;
  const [scene, setScene] = useState<PhotoScene>('park');
  const [pose, setPose] = useState<PhotoPose>('stand');
  const current = camera?.people.find((p) => p.uid === house.uid);
  const own = camera?.uid === house.uid;
  useVisibleTick(camera?.snapAt ? 250 : null);
  return (
    <>
      <p class="muted">เข้ากล้องเฉพาะคนที่กดร่วมถ่าย ใช้ตัวละครในเกม สูงสุด 10 คน รูปจะอยู่ในอัลบั้มของบ้าน</p>
      <article>
        {camera ? (
          <>
            <h4>
              {camera.name} ตั้งกล้อง · {photoScenes[camera.scene]}
            </h4>
            <GroupPhoto photo={camera} />
            {camera.snapAt > 0 ? (
              <b role="status" class="social-count">
                ถ่ายใน {Math.max(0, Math.ceil((camera.snapAt - house.serverNow()) / 1000))} วินาที
              </b>
            ) : (
              <small>ให้คนตั้งกล้องกดนับถอยหลังภายใน 5 นาที</small>
            )}
          </>
        ) : (
          <>
            <label>
              เลือกฉาก
              <select value={scene} onChange={(e) => setScene(e.currentTarget.value as PhotoScene)}>
                {(Object.keys(photoScenes) as PhotoScene[]).map((s) => {
                  const locked = s !== 'park' && rewards[s].progress < rewards[s].goal;
                  return (
                    <option value={s} key={s} disabled={locked}>
                      {photoScenes[s]}
                      {locked ? ' · รอปลดล็อก' : ''}
                    </option>
                  );
                })}
              </select>
            </label>
            <button type="button" class="btn sm" onClick={() => openTab('missions')}>
              ดูภารกิจปลดล็อกฉาก
            </button>
          </>
        )}
        <div class="social-line">
          {(Object.keys(poses) as PhotoPose[]).map((key) => (
            <button
              type="button"
              class="social-option"
              key={key}
              aria-pressed={key === (current?.pose ?? pose)}
              onClick={() => {
                setPose(key);
                if (camera && current) send(house, { kind: 'pose', id: camera.id, pose: key });
              }}
            >
              {poses[key]}
            </button>
          ))}
        </div>
        <div class="social-line">
          {!camera ? (
            <button type="button" class="btn primary" onClick={() => send(house, { kind: 'photo', pose, scene })}>
              ตั้งกล้องชวนเพื่อน
            </button>
          ) : (
            <>
              {own ? (
                !camera.snapAt && (
                  <button
                    type="button"
                    class="btn primary"
                    onClick={() => send(house, { kind: 'snap', id: camera.id })}
                  >
                    นับถอยหลัง 5 วินาที
                  </button>
                )
              ) : (
                <button
                  type="button"
                  class="btn primary"
                  onClick={() => send(house, { kind: 'pose', id: camera.id, pose: current ? null : pose })}
                >
                  {current ? 'ออกจากรูป' : 'ร่วมถ่ายรูป'}
                </button>
              )}
              {(own || house.can('board')) && (
                <Remove house={house} section="camera" id={camera.id} label="ยกเลิกกล้อง" />
              )}
            </>
          )}
        </div>
      </article>
      <h4>อัลบั้มบ้าน · เก็บ 12 รูปล่าสุด</h4>
      {album.map((p) => (
        <article key={p.id}>
          <GroupPhoto photo={p} />
          <small>
            {photoScenes[p.scene]} · {dateText(p.at)}
          </small>
          {(p.people.some((person) => person.uid === house.uid) || house.can('board')) && (
            <Remove house={house} section="album" id={p.id} label="ลบรูป" />
          )}
        </article>
      ))}
    </>
  );
}

function Polls(props: Props) {
  return <VotesPane house={props.house} timePoll={() => <TimePolls {...props} />} />;
}

function Catchup({ house, openTab, members }: Props) {
  const since = lastVisit(house);
  const now = house.serverNow();
  const { gifts, album, capsules, polls, votes = [] } = house.social.value;
  const important = [
    ...house.act.value.items
      .filter((a) => !a.read)
      .map((a) => ({
        at: a.at,
        title: a.type === 'mention' ? 'กล่าวถึงคุณ' : a.type === 'rx' ? 'แสดงความรู้สึก' : 'ตอบกลับ',
        body: a.msg.text,
      })),
    ...Object.values(house.pins.value)
      .flat()
      .map((p) => ({ at: p.at, title: 'ปักหมุด', body: p.msg.text })),
    ...house.chat.value
      .filter((c) => c.uid !== house.uid && c.scope === 'all')
      .map((c) => ({ at: c.at, title: c.name, body: c.text })),
    ...house.notes.value.map((n) => ({ at: n.at, title: 'โน้ตบนบอร์ด', body: n.text })),
  ]
    .filter((entry) => entry.at > since)
    .sort((a, b) => b.at - a.at)
    .slice(0, 8);
  const visitors = [
    ...house.notices.value.filter((n) => n.kind === 'knock' && n.at > since).map((n) => n.text),
    ...gifts.filter((g) => g.to === house.uid && g.at > since).map((g) => `${g.name} ฝาก${HOUSE_GIFTS[g.item]}ไว้ให้`),
    ...house.dms.value
      .filter((d) => d.unread > 0 && d.last.at > since)
      .map((d) => `${members.find((m) => m.uid === d.peer)?.name ?? 'เพื่อน'} ส่งข้อความส่วนตัว ${d.unread} ข้อความ`),
  ];
  const upcoming = [
    ...house.events.value
      .filter((e) => e.at > now && e.rsvp[house.uid] !== 'no')
      .map((e) => ({ at: e.at, title: e.note || GAME_LABELS[e.game] })),
    ...house.office.value.bookings
      .filter((b) => b.start > now && b.attendees.includes(house.uid))
      .map((b) => ({ at: b.start, title: b.title })),
  ]
    .sort((a, b) => a.at - b.at)
    .slice(0, 5);
  const news = [
    { tab: 'gifts', title: 'ของฝากรอเปิด', count: gifts.filter((g) => g.to === house.uid && !g.read).length },
    {
      tab: 'poll',
      title: 'โหวตใหม่',
      count: polls.filter((p) => p.at > since).length + votes.filter((x) => x.at > since).length,
    },
    { tab: 'photos', title: 'รูปหมู่ใหม่', count: album.filter((p) => p.at > since).length },
    { tab: 'capsules', title: 'แคปซูลที่เปิดแล้ว', count: capsules.filter((c) => c.opened && c.opens > since).length },
  ].filter((n) => n.count > 0);
  return (
    <>
      <p class="muted">
        {since ? `ตั้งแต่เข้าบ้านครั้งก่อนบนเครื่องนี้ · ${dateText(since)}` : 'ครั้งแรกที่นี่บนเครื่องนี้ ดูความเคลื่อนไหวล่าสุดได้เลย'}
      </p>
      <div class="social-line">
        {news.map((n) => (
          <button class="btn sm" type="button" key={n.tab} onClick={() => openTab(n.tab)}>
            {n.title} · {n.count}
          </button>
        ))}
      </div>
      {visitors.length > 0 && (
        <article>
          <h4>เพื่อนที่มาหา</h4>
          {visitors.slice(0, 5).map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </article>
      )}
      {upcoming.length > 0 && (
        <article>
          <h4>นัดที่กำลังจะถึง</h4>
          {upcoming.map((e, i) => (
            <p key={i}>
              {dateText(e.at)} · {e.title}
            </p>
          ))}
        </article>
      )}
      <article>
        <h4>ข้อความสำคัญและความเคลื่อนไหว</h4>
        {important.length === 0 && <small>ยังไม่มีข้อความใหม่</small>}
        {important.map((item, i) => (
          <p key={i}>
            <small>
              {dateText(item.at)} · {item.title}
            </small>
            <br />
            {item.body.slice(0, 160)}
          </p>
        ))}
      </article>
    </>
  );
}

export function SocialActivities(props: Props) {
  const Panel =
    props.tab === 'quick'
      ? Quick
      : props.tab === 'poll'
        ? Polls
        : props.tab === 'missions'
          ? Missions
          : props.tab === 'photos'
            ? Photos
            : props.tab === 'catchup'
              ? Catchup
              : Deliveries;
  return (
    <section class="social-pane">
      <Panel key={props.tab} {...props} />
    </section>
  );
}
