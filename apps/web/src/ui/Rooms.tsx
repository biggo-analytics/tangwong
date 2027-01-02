import { MEET_ZONE } from '@tangwong/meeting';
import type { Member, PeerInfo, Room, RoomVoice } from '@tangwong/protocol';
import {
  KNOCK_STALE_MS,
  PASS_MS,
  plateText,
  roomVoice,
  roomVoiceChips,
  roomVoiceLabel,
  roomZone,
} from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import type { World } from '../world/engine';
import { ConfirmButton, Icon, OffMark, Toggle, useOutsideClose } from './common';
import { MapCard } from './MapCard';

/** What the house says when a room or knock request is refused. */
export function ownErrorText(code: string, reason?: string): string | null {
  switch (code) {
    case 'desk_taken':
      return `นั่งโต๊ะนี้ไม่ได้ ${reason || 'เจ้าของโต๊ะ'} อยู่ในบ้าน`;
    case 'desk_busy':
      return `${reason || 'มีคน'}นั่งโต๊ะนี้อยู่`;
    case 'no_desk':
      return 'ไม่พบโต๊ะนี้แล้ว';
    case 'desk_has':
      return 'คุณมีโต๊ะประจำอยู่แล้ว ปล่อยโต๊ะเดิมก่อนหรือเลือกย้าย';
    case 'desk_claimed':
      return 'โต๊ะนี้มีเจ้าของแล้ว';
    case 'desk_private':
      return 'โต๊ะนี้เป็นของเจ้าของห้อง จองหรือปล่อยแยกไม่ได้';
    case 'room_taken':
      return 'ห้องนี้มีเจ้าของแล้ว';
    case 'has_room':
      return 'คุณมีห้องอยู่แล้ว ปล่อยห้องเดิมก่อนหรือเลือกย้าย';
    case 'room_owned':
      return 'เฉพาะเจ้าของห้องเท่านั้นที่แต่งห้องนี้ได้';
    case 'no_room':
      return 'ห้องนี้ไม่ได้ล็อกหรือไม่มีเจ้าของแล้ว';
    case 'no_offer':
      return 'ข้อเสนอนี้หมดอายุแล้ว';
    case 'no_knock':
      return 'คนเคาะไปแล้ว';
    case 'knock_wait':
    case 'mt_knock_wait':
      return `เคาะซ้ำได้อีกครั้งใน ${Number(reason) || 60} วินาที`;
    default:
      return null;
  }
}

const hue = (s: string) => {
  let h = 0;
  for (const c of s) h = (h * 31 + c.codePointAt(0)!) % 360;
  return h;
};
function Avatar({ name }: { name: string }) {
  return (
    <span class="rc-av" style={{ background: `hsl(${hue(name)} 55% 52%)` }}>
      {[...name][0] ?? '?'}
    </span>
  );
}

const own = (house: HouseSession, id: number, op: string, extra: Record<string, unknown> = {}) =>
  house.send({ t: 'room.own', id, op, ...extra } as never);

/** The line under "เสียงในห้อง" in a room's menu: what it is set to now. */
const roomVoiceSub = (room: Room) => `${roomVoiceLabel(room)}${room.autoMute ? ' · ปิดไมค์ตอนเข้า' : ''}`;

/** The picker for a built room's voice: whole room or near people, and whether walking in turns the mic off. */
export function RoomVoiceForm(props: { house: HouseSession; room: Room; onClose: () => void }) {
  const { house, room, onClose } = props;
  const [voice, setVoice] = useState<RoomVoice>(roomVoice(room));
  const [autoMute, setAutoMute] = useState(!!room.autoMute);
  return (
    <form
      class="prow-menu"
      onSubmit={(e) => {
        e.preventDefault();
        house.send({ t: 'room.voice', id: room.id, voice, autoMute });
        onClose();
      }}
    >
      <div class="pm-h">
        <b>เสียงในห้อง</b>
        <small>เลือกว่าคนในห้องนี้ได้ยินกันแบบไหน</small>
      </div>
      <div role="radiogroup" aria-label="เสียงในห้อง" class="pm-radios">
        {(
          [
            ['room', 'ได้ยินทั้งห้อง', 'ทุกคนในห้องได้ยินกัน'],
            ['near', 'ได้ยินคนใกล้ ๆ', 'ตามวงของแต่ละคน เฉพาะในห้อง'],
          ] as const
        ).map(([id, label, hint]) => (
          // biome-ignore lint/a11y/useSemanticElements: a row with a check mark, like the member picker
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={voice === id}
            class={`pm-row ${voice === id ? 'on' : ''}`}
            data-voice={id}
            onClick={() => setVoice(id)}
          >
            <span>
              {label}
              <small>{hint}</small>
            </span>
            {voice === id && <Icon name="check" />}
          </button>
        ))}
      </div>
      <div class="pm-sw">
        <Toggle label="ปิดไมค์ตอนเดินเข้า" checked={autoMute} onChange={setAutoMute} />
      </div>
      <div class="pm-act">
        <button type="button" class="btn sm" onClick={onClose}>
          ยกเลิก
        </button>
        <button type="submit" class="btn sm primary">
          บันทึก
        </button>
      </div>
    </form>
  );
}

/** A shared built room (office, pantry, bathroom...) in the side list: who is inside, its voice settings, staff's ⋯. */
export function SharedRoomCard(props: {
  house: HouseSession;
  room: Room;
  /** People inside now, me included. */
  count: number;
  staff: boolean;
  /** The people rows, shown inside the frame. */
  children?: ComponentChildren;
}) {
  const { house, room, staff, count } = props;
  const [menu, setMenu] = useState<'' | 'main' | 'voice'>('');
  const close = () => setMenu('');
  const box = useRef<HTMLElement>(null);
  useOutsideClose(menu !== '', close, box);
  const chips = roomVoiceChips(room);
  return (
    <section ref={box} class="prow shared" data-room={roomZone(room.id)} data-shared={room.id}>
      <div class="prow-t">
        <span class="prow-n">
          <Icon name="meet" />
          <b>{room.name || `ห้อง ${room.id}`}</b>
        </span>
        {staff && (
          <button
            type="button"
            class="rm-more"
            aria-label="เมนูของห้อง"
            aria-expanded={menu !== ''}
            onClick={() => (menu ? close() : setMenu('main'))}
          >
            <Icon name="more" />
          </button>
        )}
      </div>
      <div class="prow-d">{count ? `ตอนนี้มี ${count} คนอยู่ในห้อง` : 'ตอนนี้ไม่มีใครอยู่'}</div>
      {props.children}
      {chips.length > 0 && (
        <div class="prow-chips">
          {chips.map((c) => (
            <span class="chip vc" key={c}>
              <Icon name="speaker" />
              {c}
            </span>
          ))}
        </div>
      )}
      {menu === 'main' && (
        <div class="prow-menu" role="menu">
          <button type="button" class="pm-it" role="menuitem" onClick={() => setMenu('voice')}>
            <Icon name="speaker" />
            <span>
              เสียงในห้อง<small>{roomVoiceSub(room)}</small>
            </span>
          </button>
        </div>
      )}
      {menu === 'voice' && <RoomVoiceForm house={house} room={room} onClose={close} />}
    </section>
  );
}

/** The side list's card for a private room: who has it, its lock, and what this person can do with it. */
export function PrivateRoomCard(props: {
  house: HouseSession;
  room: Room;
  members: Member[];
  /** I am inside it now. */
  here: boolean;
  /** Others inside it now. */
  inside: PeerInfo[];
  staff: boolean;
  myUid: string;
  onGo: () => void;
}) {
  const { house, room, members, staff, myUid } = props;
  const rooms = house.layout.value.rooms;
  const mine = room.owner === myUid;
  const myRoom = rooms.find((r) => r.owner === myUid);
  const [menu, setMenu] = useState<'' | 'main' | 'plate' | 'voice' | 'give'>('');
  const [plate, setPlate] = useState(room.plate ?? '');
  const [pick, setPick] = useState('');
  const [find, setFind] = useState('');
  const vacant = !room.owner;
  const ownerHere = props.inside.some((p) => p.uid === room.owner);
  const count = props.inside.length + (props.here ? 1 : 0);
  const title = vacant ? room.name || `ห้องส่วนตัว ${room.id}` : plateText(room);
  const desc = vacant
    ? 'ยังไม่มีเจ้าของ'
    : mine
      ? `${room.locked ? 'ล็อก' : 'ไม่ล็อก'} · ${count ? `ตอนนี้มี ${count} คนอยู่ในห้อง` : 'ตอนนี้ไม่มีใครอยู่'}`
      : room.locked
        ? `${ownerHere ? `${room.ownerName}อยู่ในห้อง` : `ของ${room.ownerName}`} · ต้องเคาะ`
        : `ไม่ล็อก · ของ${room.ownerName}`;
  const knock = () => {
    house.knocked.value = { id: room.id, result: 'wait', name: room.ownerName ?? '', at: Date.now() };
    house.send({ t: 'room.knock', id: room.id });
  };
  const close = () => {
    setMenu('');
    setPick('');
    setFind('');
  };
  const box = useRef<HTMLElement>(null);
  // the name and give forms hold typed input: only the plain menus close on an outside press
  useOutsideClose(menu === 'main' || menu === 'voice', close, box);
  const people = members
    .filter((m) => (mine ? m.uid !== myUid : m.uid !== room.owner))
    .filter((m) => !find.trim() || m.name.includes(find.trim()));
  const chosen = members.find((m) => m.uid === pick);
  const chosenHas = chosen && rooms.find((r) => r.owner === chosen.uid && r.id !== room.id);

  return (
    <section ref={box} class={`prow ${mine ? 'mine' : ''}`} data-room={`rm${room.id}`} data-priv={room.id}>
      {/* one line: name and small note, then a text link for the main action, then the menu */}
      <div class="prow-l">
        <div class="prow-n">
          <Icon name="bed" />
          <div class="prow-tx">
            <b>{title}</b>
            <small>
              <OffMark house={house} uid={room.owner} />
              {desc}
            </small>
          </div>
        </div>
        {mine ? (
          <span class="chip ok">ห้องของฉัน</span>
        ) : vacant ? (
          <span class="chip amb">ว่าง</span>
        ) : room.locked ? (
          <span class="chip bad">
            <Icon name="lock" />
            ล็อก
          </span>
        ) : null}
        {vacant ? (
          <ConfirmButton
            class="lnk"
            label="จอง"
            aria={`จอง${title}`}
            confirm={myRoom ? 'ย้ายมาห้องนี้ ปล่อยห้องเดิม?' : 'ยืนยันจอง'}
            onConfirm={() => own(house, room.id, 'claim', myRoom ? { swap: true } : {})}
          />
        ) : mine || !room.locked ? (
          <button type="button" class="lnk" onClick={props.onGo}>
            เข้าห้อง
          </button>
        ) : (
          <button type="button" class="lnk" onClick={knock}>
            เคาะประตู
          </button>
        )}
        {mine && (
          <button
            type="button"
            class="lnk"
            onClick={() => own(house, room.id, room.locked ? 'unlock' : 'lock')}
            aria-label={room.locked ? 'ปลดล็อก' : 'ล็อก'}
          >
            {room.locked ? 'ปลดล็อก' : 'ล็อก'}
          </button>
        )}
        {(mine || staff) && (
          <button
            type="button"
            class="lnk dots"
            aria-label="เมนูของห้อง"
            aria-expanded={menu !== ''}
            onClick={() => (menu ? close() : setMenu('main'))}
          >
            <Icon name="more" />
          </button>
        )}
      </div>
      {menu === 'main' && (
        <div class="prow-menu" role="menu">
          <div class="pm-h">
            <b>{title}</b>
            <small>{mine ? 'เจ้าของห้อง' : vacant ? 'ว่าง · มุมมองผู้ดูแล' : `ของ${room.ownerName} · มุมมองผู้ดูแล`}</small>
          </div>
          {(staff || mine) && (
            <button type="button" class="pm-it hi" role="menuitem" onClick={() => setMenu('give')}>
              <Icon name="userplus" />
              <span>
                ยกห้องให้…<small>{mine ? 'เขาต้องกดรับก่อน' : 'เลือกสมาชิก ได้ห้องทันที'}</small>
              </span>
            </button>
          )}
          {vacant && staff && (
            <button
              type="button"
              class="pm-it"
              role="menuitem"
              onClick={() => {
                own(house, room.id, 'claim', myRoom ? { swap: true } : {});
                close();
              }}
            >
              <Icon name="key" />
              <span>
                จองห้องนี้<small>ให้ตัวเอง</small>
              </span>
            </button>
          )}
          {mine && (
            <button type="button" class="pm-it" role="menuitem" onClick={() => setMenu('plate')}>
              <Icon name="pen" />
              <span>
                ตั้งชื่อป้าย<small>{plateText(room)}</small>
              </span>
            </button>
          )}
          {(staff || mine) && (
            <button type="button" class="pm-it" role="menuitem" onClick={() => setMenu('voice')}>
              <Icon name="speaker" />
              <span>
                เสียงในห้อง<small>{roomVoiceSub(room)}</small>
              </span>
            </button>
          )}
          {!vacant && (
            <div class="pm-warn">
              <ConfirmButton
                class="pm-it warn"
                label={mine ? 'ปล่อยห้อง' : 'ปล่อยห้อง (ยึดคืน)'}
                confirm="กดอีกครั้งเพื่อปล่อย ของแต่งยังอยู่"
                onConfirm={() => {
                  own(house, room.id, 'release');
                  close();
                }}
              />
              <small>ป้ายกลับเป็นว่าง ปลดล็อกให้เอง ของแต่งยังอยู่</small>
            </div>
          )}
        </div>
      )}
      {menu === 'plate' && (
        <form
          class="prow-menu"
          onSubmit={(e) => {
            e.preventDefault();
            own(house, room.id, 'plate', { text: plate.trim() });
            close();
          }}
        >
          <label class="pm-h">
            <b>ชื่อบนป้ายประตู</b>
            <input
              value={plate}
              maxLength={24}
              placeholder={`ห้องของ${room.ownerName}`}
              onInput={(e) => setPlate((e.currentTarget as HTMLInputElement).value)}
            />
            <small>เว้นว่างไว้เพื่อใช้ชื่อเริ่มต้น</small>
          </label>
          <div class="pm-act">
            <button type="button" class="btn sm" onClick={close}>
              ยกเลิก
            </button>
            <button type="submit" class="btn sm primary">
              บันทึก
            </button>
          </div>
        </form>
      )}
      {menu === 'voice' && <RoomVoiceForm house={house} room={room} onClose={close} />}
      {menu === 'give' && (
        <div class="prow-menu picker">
          <div class="pm-h">
            <b>ยกห้องให้…</b>
            <input
              value={find}
              placeholder="ค้นชื่อสมาชิก"
              aria-label="ค้นชื่อสมาชิก"
              onInput={(e) => setFind((e.currentTarget as HTMLInputElement).value)}
            />
          </div>
          <ul class="pm-list">
            {people.map((m) => {
              const has = rooms.find((r) => r.owner === m.uid);
              return (
                <li key={m.uid}>
                  <button
                    type="button"
                    class={`pm-row ${pick === m.uid ? 'on' : ''}`}
                    aria-pressed={pick === m.uid}
                    onClick={() => setPick(m.uid)}
                  >
                    <Avatar name={m.name} />
                    <span>
                      {m.name}
                      <small>{has ? `มีห้องแล้ว · ${plateText(has)}` : 'ยังไม่มีห้อง'}</small>
                    </span>
                    {pick === m.uid && <Icon name="check" />}
                  </button>
                </li>
              );
            })}
          </ul>
          {chosenHas && <small class="pm-note">{chosen?.name} มีห้องอยู่แล้ว จะปล่อยห้องเดิมให้</small>}
          {mine && <small class="pm-note">ผู้รับต้องกดรับก่อนห้องถึงจะเปลี่ยนชื่อ</small>}
          <div class="pm-act">
            <button type="button" class="btn sm" onClick={close}>
              ยกเลิก
            </button>
            <button
              type="button"
              class="btn sm primary"
              disabled={!chosen}
              onClick={() => {
                if (!chosen) return;
                own(house, room.id, mine ? 'transfer' : 'give', {
                  to: chosen.uid,
                  ...(chosenHas ? { swap: true } : {}),
                });
                if (mine) toast(`ส่งข้อเสนอโอนห้องให้ ${chosen.name} แล้ว รอเขากดรับ`);
                close();
              }}
            >
              {mine ? 'ส่งข้อเสนอ' : 'ยกห้อง'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** My locked rooms the reminder is about: only the one I am standing in (its zone id is `zone`). */
export function lockedHere(rooms: readonly Room[], myUid: string, zone: string): Room[] {
  return rooms.filter((r) => r.owner === myUid && r.locked && roomZone(r.id) === zone);
}

/**
 * Top right under the bell: knocks to answer (on my room, or on the locked meeting room I am in), rooms offered to me,
 * and a reminder while I am inside my locked room (elsewhere the room list shows the lock). Knocks on the meeting room show over the full-screen meeting too.
 */
export function RoomCards(props: { house: HouseSession; myUid: string; zone: string }) {
  const { house, myUid, zone } = props;
  const knocks = house.knocks.value;
  const meetKnocks = house.meetKnocks.value;
  const offers = house.offers.value;
  const rooms = house.layout.value.rooms;
  const locked = lockedHere(rooms, myUid, zone);
  const deskOffers = house.deskOffers.value;
  // a knock nobody answers goes stale with the house's own timer
  useEffect(() => {
    if (!knocks.length && !meetKnocks.length) return;
    const t = setTimeout(() => {
      house.knocks.value = house.knocks.value.filter((k) => Date.now() - k.at < KNOCK_STALE_MS);
      house.meetKnocks.value = house.meetKnocks.value.filter((k) => Date.now() - k.at < KNOCK_STALE_MS);
    }, KNOCK_STALE_MS + 1000);
    return () => clearTimeout(t);
  }, [knocks.length, meetKnocks.length]);
  if (!knocks.length && !meetKnocks.length && !offers.length && !locked.length && !deskOffers.length) return null;
  const answer = (k: (typeof knocks)[number], allow: boolean) => {
    house.send({ t: 'room.answer', id: k.id, sid: k.from, allow });
    house.knocks.value = house.knocks.value.filter((x) => x !== k);
  };
  const answerMeet = (k: (typeof meetKnocks)[number], allow: boolean) => {
    house.send({ t: 'mt.answer', sid: k.from, allow, room: k.zone });
    house.meetKnocks.value = house.meetKnocks.value.filter((x) => x !== k);
  };
  const dropOffer = (id: number) => {
    house.offers.value = house.offers.value.filter((o) => o.id !== id);
  };
  return (
    <div class={`room-cards${meetKnocks.length ? ' over' : ''}`} aria-live="polite">
      {meetKnocks.map((k) => (
        <div class="rcard" key={`m${k.zone}:${k.from}`} data-meet-knock={k.from} data-meet-zone={k.zone}>
          <div class="rc-who">
            <Avatar name={k.name} />
            <div>
              <b>{k.name}เคาะประตูห้องประชุม</b>
              <small>ห้องประชุมล็อกอยู่ · ใครในห้องตอบก็ได้</small>
            </div>
          </div>
          <div class="rc-btns">
            <button type="button" class="btn sm primary" onClick={() => answerMeet(k, true)}>
              ให้เข้า
            </button>
            <button type="button" class="btn sm" onClick={() => answerMeet(k, false)}>
              ไว้ก่อน
            </button>
          </div>
          <small class="rc-note">
            ตอบ "ไว้ก่อน" จะบอก{k.name}ว่า "{MEET_PEOPLE}ไม่สะดวกตอนนี้"
          </small>
        </div>
      ))}
      {deskOffers.map((o) => (
        <div class="rcard" key={`d${o.id}`} data-desk-offer={o.id}>
          <div class="rc-who">
            <Avatar name={o.by} />
            <div>
              <b>{o.by} ขอยกโต๊ะประจำให้คุณ</b>
              <small>โต๊ะประจำ</small>
            </div>
          </div>
          <div class="rc-btns">
            <button
              type="button"
              class="btn sm primary"
              onClick={() => {
                const mineNow = house.desks.value.find((d) => d.owner === myUid && !d.room);
                house.send({ t: 'desk.own', id: o.id, op: 'accept', ...(mineNow ? { swap: true } : {}) });
                house.deskOffers.value = house.deskOffers.value.filter((x) => x.id !== o.id);
              }}
            >
              รับโต๊ะ
            </button>
            <button
              type="button"
              class="btn sm"
              onClick={() => {
                house.send({ t: 'desk.own', id: o.id, op: 'decline' });
                house.deskOffers.value = house.deskOffers.value.filter((x) => x.id !== o.id);
              }}
            >
              ไม่รับ
            </button>
          </div>
        </div>
      ))}
      {offers.map((o) => {
        const r = rooms.find((q) => q.id === o.id);
        return (
          <div class="rcard" key={`o${o.id}`} data-offer={o.id}>
            <div class="rc-who">
              <Avatar name={o.by} />
              <div>
                <b>{o.by} ขอโอนห้องให้คุณ</b>
                <small>{r ? plateText(r) : 'ห้องส่วนตัว'}</small>
              </div>
            </div>
            <div class="rc-btns">
              <button
                type="button"
                class="btn sm primary"
                onClick={() => {
                  own(house, o.id, 'accept', rooms.find((q) => q.owner === myUid) ? { swap: true } : {});
                  dropOffer(o.id);
                }}
              >
                รับห้อง
              </button>
              <button
                type="button"
                class="btn sm"
                onClick={() => {
                  own(house, o.id, 'decline');
                  dropOffer(o.id);
                }}
              >
                ไม่รับ
              </button>
            </div>
          </div>
        );
      })}
      {knocks.map((k) => {
        const r = rooms.find((q) => q.id === k.id);
        return (
          <div class="rcard" key={`${k.id}:${k.from}`} data-knock={k.from}>
            <div class="rc-who">
              <Avatar name={k.name} />
              <div>
                <b>{k.name}เคาะประตูห้องคุณ</b>
                <small>{r ? plateText(r) : 'ห้องของคุณ'} · เมื่อกี้</small>
              </div>
            </div>
            <div class="rc-btns">
              <button type="button" class="btn sm primary" onClick={() => answer(k, true)}>
                ให้เข้า
              </button>
              <button type="button" class="btn sm" onClick={() => answer(k, false)}>
                ไว้ก่อน
              </button>
            </div>
            <small class="rc-note">
              ตอบ "ไว้ก่อน" จะบอก{k.name}ว่า "{r?.ownerName ?? 'เจ้าของ'}ไม่สะดวกตอนนี้"
            </small>
          </div>
        );
      })}
      {locked.map((r) => (
        <div class="rcard slim" key={`l${r.id}`} data-locked={r.id}>
          <span class="rc-lock">
            <Icon name="lock" />
          </span>
          <div class="rc-grow">
            <b>{plateText(r)} · ล็อกอยู่</b>
            <small>คนอื่นต้องเคาะ</small>
          </div>
          <button type="button" class="btn sm" onClick={() => own(house, r.id, 'unlock')}>
            ปลดล็อก
          </button>
        </div>
      ))}
    </div>
  );
}

type Knocked = { result: 'wait' | 'allow' | 'deny' | 'away' | 'busy'; name: string; at: number };
/** Who answers a knock on the meeting room. */
const MEET_PEOPLE = 'คนในห้องประชุม';

/** Answers fade, and a knock nobody answers stops waiting after a minute. */
function useKnockFade(k: Knocked | null, clear: (k: Knocked) => void, who: string) {
  useEffect(() => {
    if (!k) return;
    const ms = k.result === 'wait' ? 60_000 : k.result === 'allow' ? 9000 : 6000;
    const t = setTimeout(
      () => {
        clear(k);
        if (k.result === 'wait') toast(`${who}ยังไม่ตอบ เคาะอีกครั้งได้`);
      },
      Math.max(0, ms - (Date.now() - k.at)),
    );
    return () => clearTimeout(t);
  }, [k]);
}

/**
 * The card at a locked door, for the person outside: offer to knock, wait, and hear the answer. The same card for a
 * private room (`door` = its id) and the meeting room (`door` = "meet").
 */
function DoorCard(props: {
  door: string;
  /** "ห้องของต้น" or "ห้องประชุม". */
  title: string;
  /** Who answers: the owner, or the people in the meeting room. */
  who: string;
  /** Who opened the door, when they did. */
  opener: string;
  k: Knocked | null;
  waitNote: string;
  onKnock: () => void;
  onLater: () => void;
  /** Let in: a way straight in (the meeting room), besides walking through the door. */
  onEnter?: () => void;
}) {
  const { k, who } = props;
  if (k?.result === 'wait')
    return (
      <div class="rcard visit" data-knocked="wait" data-door={props.door}>
        <div class="rc-line">
          <span class="chip acc">เคาะแล้ว</span>
          <b>รอ{who}ตอบ…</b>
        </div>
        <div class="rc-bar">
          <i />
        </div>
        <small class="rc-note">{props.waitNote}</small>
      </div>
    );
  if (k?.result === 'allow')
    return (
      <div class="rcard visit slim" data-knocked="allow" data-door={props.door}>
        <span class="rc-ok">
          <Icon name="check" />
        </span>
        <b class="rc-grow">
          {props.opener}เปิดให้แล้ว เดินเข้าได้ {Math.round(PASS_MS / 60_000)} นาที
        </b>
        {props.onEnter && (
          <button type="button" class="btn sm primary" onClick={props.onEnter}>
            เข้าห้อง
          </button>
        )}
      </div>
    );
  if (k)
    return (
      <div class="rcard visit" data-knocked={k.result} data-door={props.door}>
        <div class="rc-line">
          <Icon name="lock" />
          <b>{k.result === 'away' ? `${who}ไม่อยู่ตอนนี้` : `${who}ไม่สะดวกตอนนี้`}</b>
        </div>
        <small class="rc-note">{k.result === 'deny' ? 'เคาะได้อีกครั้งหลังผ่านไป 1 นาที' : 'ลองเคาะใหม่ทีหลังได้'}</small>
      </div>
    );
  return (
    <div class="rcard visit" data-bump={props.door}>
      <div class="rc-line">
        <span class="rc-lock">
          <Icon name="lock" />
        </span>
        <b>{props.title}ล็อกอยู่</b>
      </div>
      <small class="rc-note">เคาะประตูให้{who}รู้ ถ้าสะดวกจะเปิดให้</small>
      <div class="rc-btns">
        <button type="button" class="btn sm primary grow" onClick={props.onKnock}>
          <Icon name="knock" />
          เคาะประตู
        </button>
        <button type="button" class="btn sm" onClick={props.onLater}>
          ไว้ทีหลัง
        </button>
      </div>
    </div>
  );
}

/** Knock on a locked meeting room (from its card or the door): wait for someone inside to answer. */
export function knockMeeting(house: HouseSession, zone: string = MEET_ZONE) {
  house.meetKnocked.value = { result: 'wait', name: '', at: Date.now(), zone };
  house.send({ t: 'mt.knock', room: zone });
}

/** For the person at the door: knock on a locked room or the locked meeting room, wait, and hear the answer. */
export function KnockVisitor(props: {
  house: HouseSession;
  world: World | null;
  onEnterMeeting: (zone: string) => void;
}) {
  const { house, world } = props;
  const bump = world?.bump.value ?? null;
  const k = house.knocked.value;
  const mk = house.meetKnocked.value;
  /** The meeting room whose door I stand at, or whose answer I wait for. */
  const meetDoor = world?.meetBump.value ?? mk?.zone ?? null;
  const inMeeting = !!meetDoor && world?.zone.value.id === meetDoor;
  const rooms = house.layout.value.rooms;
  useKnockFade(
    k,
    (x) => {
      if (house.knocked.peek() === x) house.knocked.value = null;
    },
    k?.name || 'เจ้าของห้อง',
  );
  useKnockFade(
    mk,
    (x) => {
      if (house.meetKnocked.peek() === x) house.meetKnocked.value = null;
    },
    MEET_PEOPLE,
  );
  // the meeting room's door (nothing to show once I am inside)
  if ((mk || meetDoor) && meetDoor && !inMeeting)
    return (
      <DoorCard
        door={meetDoor}
        title="ห้องประชุม"
        who={MEET_PEOPLE}
        opener={mk?.name || MEET_PEOPLE}
        k={mk}
        waitNote="ใครในห้องประชุมตอบก็ได้"
        onKnock={() => {
          knockMeeting(house, meetDoor);
          world?.offerMeetKnock(null);
        }}
        onLater={() => world?.offerMeetKnock(null)}
        onEnter={() => {
          house.meetKnocked.value = null;
          props.onEnterMeeting(meetDoor);
        }}
      />
    );
  const room = rooms.find((r) => r.id === (k?.id ?? bump));
  if (!room) return null;
  const name = room.ownerName || k?.name || 'เจ้าของห้อง';
  const mine = k && k.id === room.id ? k : null;
  if (!mine && bump === null) return null;
  return (
    <DoorCard
      door={String(room.id)}
      title={plateText(room)}
      who={name}
      opener={name}
      k={mine}
      waitNote={`ถ้า${name}ไม่อยู่ในบ้าน จะขึ้นให้ทันทีว่า "${name}ไม่อยู่ตอนนี้"`}
      onKnock={() => {
        house.knocked.value = { id: room.id, result: 'wait', name, at: Date.now() };
        house.send({ t: 'room.knock', id: room.id });
        if (world) world.bump.value = null;
      }}
      onLater={() => world?.offerKnock(0)}
    />
  );
}

/** The card a tap on a room's name plate opens, right by the plate: the same card as in the room list. */
export function PlateCard(props: {
  house: HouseSession;
  room: number;
  at: { x: number; y: number };
  members: Member[];
  staff: boolean;
  myUid: string;
  here: boolean;
  onGo: () => void;
}) {
  const room = props.house.layout.value.rooms.find((r) => r.id === props.room);
  if (!room) return null;
  const inside = props.house.roster.value.filter((p) => p.zone === `rm${room.id}`);
  return (
    <MapCard at={props.at} class="platecard" data-plate-card={room.id}>
      <PrivateRoomCard
        house={props.house}
        room={room}
        members={props.members}
        here={props.here}
        inside={inside}
        staff={props.staff}
        myUid={props.myUid}
        onGo={props.onGo}
      />
    </MapCard>
  );
}
