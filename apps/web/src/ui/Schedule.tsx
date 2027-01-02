import { MEET_ZONE } from '@tangwong/meeting';
import {
  type EventTargetRef,
  GAME_LABELS,
  GAMES,
  type GameKind,
  type HouseEvent,
  type Member,
  type Rsvp,
  roomZone,
} from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { toLocalInput } from '../lib/sched';
import { me, toast } from '../lib/store';
import { clock, day, until } from '../lib/util';
import { ConfirmButton, Icon, Modal } from './common';
import { copyMemberLink, DestinationLinks, destinationUrl, eventShare } from './DestinationLinks';

const RSVP_TEXT: Record<Rsvp, string> = { yes: 'มา', maybe: 'อาจจะ', no: 'ไม่มา' };
type Destination = { key: string; game: GameKind; target: EventTargetRef; name: string };
type Props = {
  house: HouseSession;
  members: Member[];
  link: string;
  ready: boolean;
  onJoin: (target: EventTargetRef) => void;
  onClose: () => void;
};

function destinations(house: HouseSession, directTable: boolean): Destination[] {
  const rooms = [
    ...(house.map.value === 'v1' ? [{ id: MEET_ZONE, name: 'ห้องประชุม' }] : []),
    ...house.layout.value.rooms.filter((r) => r.meet).map((r) => ({ id: roomZone(r.id), name: r.name })),
  ];
  return [
    ...rooms.map(({ id, name }) => ({ key: id, game: 'meeting' as const, target: { meet: id }, name })),
    ...house.tables.value
      // A public table can become private after an event was created. Keep
      // its current name and direct link off the shared event card and LINE.
      .filter((t) => !t.locked && (directTable || !t.private))
      .map(
        ({ table, name, game }): Destination => ({
          key: table,
          game: game === 'pokdeng' || game === 'dummy' ? game : 'board',
          target: { table },
          name,
        }),
      ),
  ];
}

function lineText(ev: HouseEvent, house: string, houseName: string, room?: string) {
  return `นัดวง${GAME_LABELS[ev.game]} ที่ ${houseName}${room ? ` · ${room}` : ''} · ${day(ev.at)} ${clock(ev.at)} น.${ev.note ? ` · ${ev.note}` : ''} · ตอบรับนัด (สำหรับสมาชิกบ้าน) ${destinationUrl(house, { event: ev.id })}`;
}

export function ScheduleModal({ house, members, link, ready, onClose, onJoin }: Props) {
  const self = me.value!;
  const [game, setGame] = useState<GameKind>('pokdeng');
  const [selected, setSelected] = useState('');
  const [weeks, setWeeks] = useState(1);
  const [cap, setCap] = useState('');
  const [at, setAt] = useState(() => toLocalInput(Date.now() + 3 * 3_600_000));
  const [note, setNote] = useState('');
  const staff = house.can('board');
  const names = new Map([...members, ...house.roster.value].map((p) => [p.uid, p.name]));
  names.set(self.uid, 'คุณ');
  const houseName = house.house.value?.name ?? 'บ้าน';
  const params = new URLSearchParams(link);
  const focus = params.get('event');
  const meeting = params.get('meet');
  const table = params.get('table');
  const choices = destinations(house, table !== null);
  const join = (target: EventTargetRef) => {
    onClose();
    onJoin(target);
  };
  if (meeting !== null || table !== null) {
    const direct = choices.find(({ target }) => ('meet' in target ? target.meet === meeting : target.table === table));
    return (
      <Modal open title="เข้าร่วมผ่านลิงก์" size="sm" onClose={onClose}>
        <section class="sched-form px">
          <b>{houseName}</b>
          {!ready ? (
            <p role="status">กำลังเชื่อมต่อบ้าน…</p>
          ) : !direct ? (
            <p role="alert">ไม่พบห้องหรือโต๊ะนี้แล้ว ตรวจสอบลิงก์กับผู้ชวน</p>
          ) : (
            <button type="button" class="btn primary" onClick={() => join(direct.target)}>
              {'meet' in direct.target ? 'เข้าห้อง' : 'ไปที่โต๊ะ'} · {direct.name}
            </button>
          )}
          <button type="button" class="btn" onClick={onClose}>
            อยู่ที่บ้าน
          </button>
        </section>
      </Modal>
    );
  }

  const list = house.events.value;
  const picked = list.find((e) => String(e.id) === focus);
  const events = picked ? [picked, ...list.filter((e) => e !== picked)] : list;
  const options = choices.filter((c) => c.game === game);
  const create = (e: Event) => {
    e.preventDefault();
    const t = new Date(at).getTime();
    if (!Number.isFinite(t) || t < Date.now() - 60_000) return toast('เลือกเวลาหลังจากนี้');
    if (t + (weeks - 1) * 7 * 86400000 > Date.now() + 60 * 86400000) return toast('นัดสุดท้ายต้องไม่เกิน 60 วันจากวันนี้');
    const target = options.find((c) => c.key === selected)?.target;
    if (selected && !target) return toast('กรุณาเลือกห้องหรือโต๊ะใหม่');
    house.send({
      t: 'event.add',
      game,
      at: t,
      note: note.trim(),
      ...(target && { target }),
      ...(weeks > 1 && { weeks }),
      ...(cap && { capacity: Number(cap) }),
    });
    setNote('');
  };

  return (
    <Modal
      panel
      open
      onClose={onClose}
      icon="calendar"
      title="นัดวง"
      sub="นัดเล่นเกม ตอบรับนัด หรือแชร์ไปยังกลุ่ม LINE"
      size="md"
    >
      <div class="sched">
        <div class="sched-list">
          {focus !== null && !picked && <p role="status">{ready ? 'ไม่พบนัดนี้ อาจถูกยกเลิกหรือผ่านไปแล้ว' : 'กำลังโหลดนัด…'}</p>}
          {events.length === 0 && <p class="muted pad">ยังไม่มีนัด สร้างนัดแรกได้เลย</p>}
          {events.map((ev) => {
            const mine = ev.rsvp[self.uid];
            const count = (r: Rsvp) => Object.values(ev.rsvp).filter((x) => x === r).length;
            const target = ev.target;
            const place = target && choices.find((c) => c.key === ('meet' in target ? target.meet : target.table));
            const waiting = ev.waiting ?? [];
            const position = waiting.indexOf(self.uid) + 1;
            const full = !!ev.capacity && count('yes') >= ev.capacity && mine !== 'yes';
            return (
              <article class="ev px" key={ev.id}>
                {picked === ev && <b>นัดจากลิงก์</b>}
                <div class="ev-top">
                  <span class="ne-date">
                    <small>{day(ev.at)}</small>
                    <b>{clock(ev.at)}</b>
                  </span>
                  <div>
                    <b class="ev-title">
                      นัด{GAME_LABELS[ev.game]}
                      {place && ` · ${place.name}`}
                    </b>
                    <span class="ev-by">
                      โดย {ev.uid === self.uid ? 'คุณ' : ev.name} · {until(ev.at)}
                    </span>
                    {ev.series && (
                      <small>
                        ทุกสัปดาห์ · ครั้งที่ {ev.series.week}/{ev.series.weeks}
                      </small>
                    )}
                    {ev.note && <p>{ev.note}</p>}
                  </div>
                </div>
                <fieldset class="rsvp" aria-label="ตอบนัด">
                  {(['yes', 'maybe', 'no'] as const).map((r) => (
                    <button
                      type="button"
                      key={r}
                      disabled={!ready}
                      aria-pressed={mine === r || (r === 'yes' && !!position)}
                      onClick={() => house.send({ t: 'event.rsvp', id: ev.id, rsvp: r })}
                    >
                      {r === 'yes' && full ? (position ? `คิวที่ ${position}` : 'เข้าคิว') : `${RSVP_TEXT[r]} ${count(r)}`}
                    </button>
                  ))}
                </fieldset>
                {ev.capacity && (
                  <small role="status">
                    ตอบรับ {count('yes')}/{ev.capacity} คน · รอ {waiting.length} คน
                    {position > 0 && ' · เลื่อนคิวอัตโนมัติ กดไม่มาเพื่อออกจากคิว'}
                  </small>
                )}
                <p class="who-comes">
                  {Object.entries(ev.rsvp)
                    .filter(([, r]) => r === 'yes')
                    .map(([uid]) => names.get(uid) ?? 'อดีตสมาชิก')
                    .join(', ') || 'ยังไม่มีใครตอบรับ'}
                </p>
                {place ? (
                  <>
                    <button
                      type="button"
                      class="btn primary sm"
                      disabled={!ready || full}
                      onClick={() => join(place.target)}
                    >
                      {'meet' in place.target ? 'เข้าห้องประชุม' : 'ไปที่โต๊ะ'} · {place.name}
                    </button>
                    <DestinationLinks house={house} target={place.target} />
                  </>
                ) : (
                  target && <small>ไม่พบห้องหรือโต๊ะนี้แล้ว หรือมีการเปลี่ยนสิทธิ์</small>
                )}
                <div class="ev-acts">
                  <a
                    class="btn sm"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={eventShare(lineText(ev, house.id, houseName, place?.name))}
                  >
                    แชร์นัดลง LINE
                  </a>
                  <button
                    type="button"
                    class="btn sm"
                    onClick={() => void copyMemberLink(destinationUrl(house.id, { event: ev.id }))}
                  >
                    คัดลอกลิงก์นัด
                  </button>
                  {(ev.uid === self.uid || staff) && (
                    <>
                      <button
                        type="button"
                        class="btn sm evdel"
                        onClick={() => house.send({ t: 'event.del', id: ev.id })}
                      >
                        <Icon name="trash" />
                        ยกเลิกนัด{ev.series ? 'ครั้งนี้' : ''}
                      </button>
                      {ev.series && ev.series.week < ev.series.weeks && (
                        <ConfirmButton
                          class="btn sm stop"
                          label="ยกเลิกตั้งแต่ครั้งนี้"
                          confirm="ยืนยันยกเลิกครั้งนี้และครั้งถัดไปทั้งหมด"
                          onConfirm={() => house.send({ t: 'event.del', id: ev.id, future: true })}
                        />
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        <form class="sched-form px" onSubmit={create}>
          <h4>สร้างนัดใหม่</h4>
          <label>
            เกม
            <select
              value={game}
              onChange={(e) => {
                setGame(e.currentTarget.value as GameKind);
                setSelected('');
              }}
            >
              {GAMES.map((g) => (
                <option key={g} value={g}>
                  {GAME_LABELS[g]}
                </option>
              ))}
            </select>
          </label>
          {game !== 'hangout' && (
            <label>
              {game === 'meeting' ? 'ห้องประชุม' : 'โต๊ะเกม'}
              <select value={selected} onChange={(e) => setSelected(e.currentTarget.value)}>
                <option value="">ยังไม่ระบุ</option>
                {options.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            วันและเวลา
            <input type="datetime-local" value={at} required onInput={(e) => setAt(e.currentTarget.value)} />
          </label>
          <label>
            นัดซ้ำ
            <select value={weeks} onChange={(e) => setWeeks(Number(e.currentTarget.value))}>
              <option value={1}>ครั้งเดียว</option>
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  ทุกสัปดาห์ รวม {n} ครั้ง
                </option>
              ))}
            </select>
          </label>
          <label>
            จำนวนคนรวมผู้จัด
            <input
              type="number"
              min={1}
              max={50}
              value={cap}
              placeholder="ไม่จำกัด"
              onInput={(e) => setCap(e.currentTarget.value)}
            />
          </label>
          {cap && <small>เมื่อเต็มจะเปิดคิวสำรอง การตอบรับไม่จองสิทธิ์ในห้องหรือโต๊ะ</small>}
          <label>
            โน้ต
            <input
              value={note}
              maxLength={120}
              placeholder="เช่น ใครแพ้ล้างจาน"
              onInput={(e) => setNote(e.currentTarget.value)}
            />
          </label>
          <button class="btn primary" type="submit" disabled={!ready}>
            สร้างนัด
          </button>
        </form>
      </div>
      {house.house.value && (
        <LineGroupLink
          key={house.id + house.role.value}
          house={house.house.value.id}
          owner={house.role.value === 'owner'}
        />
      )}
    </Modal>
  );
}

/** Link the house to a LINE group for new-game posts and 30-minute reminders. */
export function LineGroupLink({ house, owner }: { house: string; owner: boolean }) {
  const [info, setInfo] = useState<{ enabled: boolean; linked: boolean } | null>();
  const [code, setCode] = useState<{ code: string; expiresInMin: number }>();
  const [busy, setBusy] = useState(false);
  const load = () =>
    api
      .line(house)
      .then((result) => {
        if (result.linked || !result.enabled) setCode(undefined);
        setInfo(result);
      })
      .catch(() => setInfo(null));
  useEffect(() => {
    void load();
  }, [house]);
  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => {
      setCode(undefined);
      void load();
    }, code.expiresInMin * 60000);
    return () => clearTimeout(timer);
  }, [code]);
  if (info === undefined || (!owner && !info?.enabled)) return null;
  return (
    <section class="linegroup">
      <h3>แจ้งเตือนเข้ากลุ่ม LINE</h3>
      {!info ? (
        <p role="alert">ตรวจสถานะบอทไม่ได้ คุณยังแชร์นัดลง LINE ได้เอง</p>
      ) : !info.enabled ? (
        <p>ระบบยังไม่เปิดบอท LINE จึงส่งแจ้งเตือนและสรุปประชุมเข้ากลุ่มไม่ได้ คุณยังแชร์นัดลง LINE ได้เอง</p>
      ) : info.linked ? (
        <p>
          ผูกกลุ่มแล้ว บอทแจ้งนัดใหม่และเตือนล่วงหน้า 30 นาที ผู้เริ่ม Daily ตรวจและยืนยันส่งสรุปรอบของตนได้ ส่วนการประชุมอื่นให้เจ้าของบ้านเป็นผู้ส่ง
        </p>
      ) : !owner ? (
        <p>เฉพาะเจ้าของบ้านผูกกลุ่ม LINE ได้</p>
      ) : code ? (
        <p>
          เพิ่มบอทตั้งวงเข้ากลุ่ม แล้วพิมพ์ <b class="code">ตั้งวง {code.code}</b> รหัสใช้ครั้งเดียวใน {code.expiresInMin} นาที
        </p>
      ) : (
        <p>ผูกกลุ่มเพื่อแจ้งเตือนนัดอัตโนมัติ และให้ผู้มีสิทธิ์ตรวจและยืนยันส่งสรุปประชุมเข้ากลุ่ม</p>
      )}
      {owner && (!info || code) && (
        <button type="button" class="btn sm" onClick={() => void load()}>
          เช็กสถานะ
        </button>
      )}
      {owner && info?.linked ? (
        <ConfirmButton
          class="btn sm ghost"
          label="เลิกผูก"
          confirm="เลิกผูกเลย?"
          onConfirm={() =>
            void api
              .lineUnlink(house)
              .then(load)
              .catch((e) => toast(errorText(e)))
          }
        />
      ) : (
        owner &&
        info?.enabled && (
          <button
            type="button"
            class="btn sm primary"
            disabled={busy}
            onClick={() => {
              setCode(undefined);
              setBusy(true);
              void api
                .lineLink(house)
                .then(setCode)
                .catch((e) => toast(errorText(e)))
                .finally(() => setBusy(false));
            }}
          >
            {code ? 'ขอรหัสใหม่' : 'ผูกกลุ่ม LINE'}
          </button>
        )
      )}
    </section>
  );
}
