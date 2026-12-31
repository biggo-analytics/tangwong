import { GAME_LABELS, GAMES, type GameKind, type HouseEvent, type Member, type Rsvp } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { me, toast } from '../lib/store';
import { clock, day, until } from '../lib/util';
import { ConfirmButton, Icon, Modal } from './common';

const RSVP_TEXT: Record<Rsvp, string> = { yes: 'มา', maybe: 'อาจจะ', no: 'ไม่มา' };

function lineText(ev: HouseEvent, house: string) {
  return `นัดวง${GAME_LABELS[ev.game]} ที่ ${house} · ${day(ev.at)} ${clock(ev.at)} น.${ev.note ? ` · ${ev.note}` : ''} · เข้าบ้าน: ${location.origin}/h/${location.pathname.split('/')[2] ?? ''}`;
}

function toLocalInput(at: number) {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Plans to meet (นัดวง). Loaded and made when it opens, so that the time it proposes is a time from now. */
export function ScheduleModal({
  house,
  members,
  onClose,
}: {
  house: HouseSession;
  members: Member[];
  onClose: () => void;
}) {
  const self = me.value!;
  const [game, setGame] = useState<GameKind>('pokdeng');
  const [at, setAt] = useState(() => toLocalInput(Date.now() + 3 * 3_600_000));
  const [note, setNote] = useState('');
  const staff = house.can('board');
  // the house's list first (whoever is away has a name too), then who is here now
  const names = new Map([...members, ...house.roster.value].map((p) => [p.uid, p.name]));
  names.set(self.uid, 'คุณ');
  const houseName = house.house.value?.name ?? 'บ้าน';

  const create = (e: Event) => {
    e.preventDefault();
    const t = new Date(at).getTime();
    if (!Number.isFinite(t) || t < Date.now() - 60_000) return toast('เลือกเวลาหลังจากนี้');
    house.send({ t: 'event.add', game, at: t, note: note.trim() });
    setNote('');
    toast('สร้างนัดแล้ว ทุกคนในบ้านเห็นนัดนี้');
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
          {house.events.value.length === 0 && <p class="muted pad">ยังไม่มีนัด สร้างนัดแรกได้เลย</p>}
          {house.events.value.map((ev) => {
            const mine = ev.rsvp[self.uid];
            const count = (r: Rsvp) => Object.values(ev.rsvp).filter((x) => x === r).length;
            return (
              <article class="ev px" key={ev.id}>
                <div class="ev-top">
                  <span class="ne-date">
                    <small>{day(ev.at)}</small>
                    <b>{clock(ev.at)}</b>
                  </span>
                  <div>
                    <b class="ev-title">นัด{GAME_LABELS[ev.game]}</b>
                    <span class="ev-by">
                      โดย {ev.uid === self.uid ? 'คุณ' : ev.name} · {until(ev.at)}
                    </span>
                    {ev.note && <p>{ev.note}</p>}
                  </div>
                </div>
                <fieldset class="rsvp" aria-label="ตอบนัด">
                  {(['yes', 'maybe', 'no'] as const).map((r) => (
                    <button
                      type="button"
                      key={r}
                      aria-pressed={mine === r}
                      onClick={() => house.send({ t: 'event.rsvp', id: ev.id, rsvp: r })}
                    >
                      {RSVP_TEXT[r]} {count(r)}
                    </button>
                  ))}
                </fieldset>
                <p class="who-comes">
                  {Object.entries(ev.rsvp)
                    .filter(([, r]) => r === 'yes')
                    .map(([uid]) => names.get(uid) ?? 'อดีตสมาชิก')
                    .join(', ') || 'ยังไม่มีใครตอบรับ'}
                </p>
                <div class="ev-acts">
                  <a
                    class="btn sm"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={`https://line.me/R/share?text=${encodeURIComponent(lineText(ev, houseName))}`}
                  >
                    แชร์นัดลง LINE
                  </a>
                  {(ev.uid === self.uid || staff) && (
                    <button
                      type="button"
                      class="btn sm evdel"
                      onClick={() => house.send({ t: 'event.del', id: ev.id })}
                    >
                      <Icon name="trash" />
                      ยกเลิกนัด
                    </button>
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
            <select value={game} onChange={(e) => setGame((e.target as HTMLSelectElement).value as GameKind)}>
              {GAMES.map((g) => (
                <option key={g} value={g}>
                  {GAME_LABELS[g]}
                </option>
              ))}
            </select>
          </label>
          <label>
            วันและเวลา
            <input
              type="datetime-local"
              value={at}
              required
              onInput={(e) => setAt((e.target as HTMLInputElement).value)}
            />
          </label>
          <label>
            โน้ต
            <input
              value={note}
              maxLength={120}
              placeholder="เช่น ใครแพ้ล้างจาน"
              onInput={(e) => setNote((e.target as HTMLInputElement).value)}
            />
          </label>
          <button class="btn primary" type="submit">
            สร้างนัด
          </button>
        </form>
      </div>
      {house.house.value && <LineGroupLink house={house.house.value.id} staff={house.role.value === 'owner'} />}
    </Modal>
  );
}

/** Link the house to a LINE group for new-game posts and 30-minute reminders. */
export function LineGroupLink({ house, staff }: { house: string; staff: boolean }) {
  const [info, setInfo] = useState<{ enabled: boolean; linked: boolean } | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const load = () =>
    api
      .line(house)
      .then(setInfo)
      .catch(() => setInfo(null));
  useEffect(() => {
    void load();
  }, [house]);
  if (!info?.enabled) return null;
  return (
    <section class="linegroup">
      <h3>แจ้งเตือนเข้ากลุ่ม LINE</h3>
      {info.linked ? (
        <p>
          ผูกกลุ่มแล้ว บอทจะแจ้งนัดใหม่และเตือนก่อนเริ่ม 30 นาที{' '}
          {staff && (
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
          )}
        </p>
      ) : staff ? (
        code ? (
          <ol>
            <li>เพิ่มบัญชี LINE ทางการของตั้งวง (บอท) เข้ากลุ่มเพื่อน</li>
            <li>
              พิมพ์ในกลุ่ม: <b class="code">ตั้งวง {code}</b>
            </li>
            <li>รหัสใช้ได้ครั้งเดียว ภายใน 30 นาที</li>
            <li>
              <button type="button" class="btn sm" onClick={() => void load()}>
                เช็กสถานะ
              </button>
            </li>
          </ol>
        ) : (
          <p>
            ให้บอทโพสต์นัดและเตือนเพื่อนในกลุ่ม LINE อัตโนมัติ{' '}
            <button
              type="button"
              class="btn sm primary"
              onClick={() =>
                void api
                  .lineLink(house)
                  .then((r) => setCode(r.code))
                  .catch((e) => toast(errorText(e)))
              }
            >
              ผูกกลุ่ม LINE
            </button>
          </p>
        )
      ) : (
        <p class="muted">ให้เจ้าของบ้านหรือผู้ช่วยดูแลผูกกลุ่ม LINE เพื่อรับแจ้งเตือนนัด</p>
      )}
    </section>
  );
}
