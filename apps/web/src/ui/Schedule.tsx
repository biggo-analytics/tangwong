import { GAMES, type GameKind, type HouseEvent, type Rsvp } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { me, toast } from '../lib/store';
import { clock, day, until } from '../lib/util';
import { Icon, Modal } from './common';

export const GAME_NAMES: Record<GameKind, string> = {
  pokdeng: 'ป๊อกเด้ง',
  dummy: 'ดัมมี่',
  board: 'บอร์ดเกม',
  hangout: 'คอลคุยเล่น',
};
const RSVP_TEXT: Record<Rsvp, string> = { yes: 'มา', maybe: 'อาจจะ', no: 'ไม่มา' };

function lineText(ev: HouseEvent, house: string) {
  return `นัดวง${GAME_NAMES[ev.game]} ที่ ${house} · ${day(ev.at)} ${clock(ev.at)} น.${ev.note ? ` · ${ev.note}` : ''} · เข้าบ้าน: ${location.origin}/h/${location.pathname.split('/')[2] ?? ''}`;
}

export function NextEvent({ house, onOpen }: { house: HouseSession; onOpen: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  const ev = house.events.value.find((e) => e.at > Date.now() - 30 * 60_000);
  if (!ev) return null;
  const yes = Object.values(ev.rsvp).filter((r) => r === 'yes').length;
  return (
    <button type="button" class="nextev px" onClick={onOpen}>
      <span class="ne-date">
        <small>{day(ev.at)}</small>
        <b>{clock(ev.at)}</b>
      </span>
      <span>
        <b class="ne-title">นัด{GAME_NAMES[ev.game]}</b>
        <small>
          {until(ev.at)} · มา {yes} คน
        </small>
      </span>
    </button>
  );
}

function toLocalInput(at: number) {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ScheduleModal({ open, house, onClose }: { open: boolean; house: HouseSession; onClose: () => void }) {
  const self = me.value!;
  const [game, setGame] = useState<GameKind>('pokdeng');
  const [at, setAt] = useState(() => toLocalInput(Date.now() + 3 * 3_600_000));
  const [note, setNote] = useState('');
  const staff = house.role.value !== 'member';
  const names = new Map(house.roster.value.map((p) => [p.uid, p.name]));
  names.set(self.uid, 'คุณ');
  const houseName = house.house.value?.name ?? 'บ้าน';

  const create = (e: Event) => {
    e.preventDefault();
    const t = new Date(at).getTime();
    if (!Number.isFinite(t) || t < Date.now() - 60_000) return toast('เลือกเวลาในอนาคตนะ');
    house.send({ t: 'event.add', game, at: t, note: note.trim() });
    setNote('');
    toast('สร้างนัดแล้ว ทุกคนในบ้านเห็นแล้ว');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="calendar"
      title="นัดวง"
      sub="นัดเวลาล้อมวง ตอบว่ามาไหม แล้วแชร์นัดลง LINE กลุ่ม"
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
                    <b class="ev-title">นัด{GAME_NAMES[ev.game]}</b>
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
                    .map(([uid]) => names.get(uid) ?? 'สมาชิก')
                    .join(', ') || 'ยังไม่มีใครตอบว่ามา'}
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
                  {GAME_NAMES[g]}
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
          <p class="fine">
            แจ้งเตือนอัตโนมัติเข้า LINE กลุ่มต้องตั้งค่า LINE Messaging API ของก๊วนก่อน (ดูคู่มือใน docs) ตอนนี้กดแชร์นัดลง LINE เองได้
          </p>
        </form>
      </div>
    </Modal>
  );
}
