import {
  DESK_NOTE_MAX,
  DESK_NOTES_PER_PERSON,
  DESK_NOTES_PRIVATE,
  DESK_NOTES_PUBLIC,
  DESK_TOP,
  type Desk,
  type DeskNote,
  type DeskTopGroup,
  deskTable,
  deskTableInFront,
  isDeskItem,
  type Member,
} from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { DECOR_BY_ID, decorPic, loadDecor } from '../art/decor';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import type { World } from '../world/engine';
import { ConfirmButton, Icon, useOutsideClose } from './common';
import { DupDelButtons } from './DecorBars';
import { MapCard } from './MapCard';
import { NoteText, noteText } from './NoteText';
import { chooseDisplay } from './ViewPicker';

/** "โต๊ะที่ N": the place of this chair among the office chairs of its room (all of them when it is in no room). */
export function deskNumber(house: HouseSession, chair: number): number {
  const decor = house.decor.value;
  const me = decor.find((d) => d.id === chair);
  if (!me) return 0;
  const tile = (d: { x: number; y: number }) => [Math.floor(d.x / 16), Math.floor((d.y - 1) / 16)] as const;
  const room = (d: { x: number; y: number }) => {
    const [tx, ty] = tile(d);
    return house.layout.value.rooms.find((r) => tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h)?.id ?? 0;
  };
  const mine = room(me);
  const same = decor
    .filter((d) => isDeskItem(d.item) && deskTableInFront(d, decor) && room(d) === mine)
    .sort((a, b) => a.id - b.id);
  return same.findIndex((d) => d.id === chair) + 1;
}

/** The notes stuck on one desk: a list (public, or my private ones), a box to add, delete for the writer or the owner. */
export function DeskNotes(props: { house: HouseSession; chair: number; myUid: string; isOwner: boolean }) {
  const { house, chair, myUid, isOwner } = props;
  const [priv, setPriv] = useState(false);
  const [text, setText] = useState('');
  const all = house.deskNotes.value.filter((n) => n.chair === chair);
  const shown = all.filter((n) => !!n.priv === priv);
  const mineHere = all.filter((n) => n.uid === myUid && !!n.priv === priv).length;
  const limit = priv ? DESK_NOTES_PRIVATE : DESK_NOTES_PUBLIC;
  const full = priv ? mineHere >= limit : shown.length >= limit;
  const total = house.deskNotes.value.filter((n) => n.uid === myUid).length;
  // The text stays in the box until the server shows the note back, so a rejected or lost note is not lost.
  const sent = useRef<{ text: string; after: number; priv: boolean } | null>(null);
  useEffect(() => {
    const s = sent.current;
    const list = house.deskNotes.value;
    const back = list.some(
      (n) => n.uid === myUid && n.chair === chair && !!n.priv === s?.priv && n.id > s.after && n.text === s.text,
    );
    if (!s || !back) return;
    sent.current = null;
    setText((cur) => (noteText(cur) === s.text ? '' : cur));
  }, [house.deskNotes.value, myUid, chair]);
  const add = () => {
    const t = noteText(text);
    if (!t || full) return;
    if (house.status.value !== 'open') return toast('ยังไม่ได้เชื่อมต่อ ข้อความของคุณยังอยู่ ลองกดแปะอีกครั้ง');
    sent.current = { text: t, after: Math.max(0, ...house.deskNotes.value.map((n) => n.id)), priv };
    house.send({ t: 'desknote.add', chair, text: t, ...(priv ? { priv: true } : {}) } as never);
  };
  const err = house.lastError.value;
  const msg =
    full || err === 'desknote_full'
      ? 'ลบอันเก่าก่อน'
      : err === 'desknote_quota' || total >= DESK_NOTES_PER_PERSON
        ? `แปะได้รวม ${DESK_NOTES_PER_PERSON} โน้ตต่อคน`
        : '';
  const mayDel = (n: DeskNote) => n.uid === myUid || (isOwner && !n.priv);
  return (
    <div class="dn" data-desk-notes={chair}>
      <div class="dn-tabs">
        <button type="button" class={`dn-tab ${priv ? '' : 'on'}`} onClick={() => setPriv(false)}>
          ทุกคนเห็น · {all.filter((n) => !n.priv).length}/{DESK_NOTES_PUBLIC}
        </button>
        <button type="button" class={`dn-tab ${priv ? 'on' : ''}`} onClick={() => setPriv(true)}>
          ส่วนตัว · {all.filter((n) => n.priv && n.uid === myUid).length}/{DESK_NOTES_PRIVATE}
        </button>
      </div>
      {priv && <small class="rc-note">เห็นคนเดียว: ไม่มีใครเห็นโน้ตกลุ่มนี้นอกจากคุณ</small>}
      <div class="dn-list">
        {shown.map((n) => (
          <div key={n.id} class={`dn-note ${n.priv ? 'pri' : 'pub'}`} data-note={n.id}>
            <NoteText class="dn-t" text={n.text} />
            {!n.priv && (n.uid === myUid || isOwner) && (
              <label class="dn-pin">
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={!!n.pinned}
                  checked={!!n.pinned}
                  onChange={(e) =>
                    house.send({ t: 'desknote.pin', id: n.id, on: (e.target as HTMLInputElement).checked } as never)
                  }
                />
                <span>แสดงบนแผนที่</span>
              </label>
            )}
            <small>
              <span>{n.uid === myUid ? 'คุณ' : n.name}</span>
              {mayDel(n) && (
                <button
                  type="button"
                  class="dn-del"
                  onClick={() => house.send({ t: 'desknote.del', id: n.id } as never)}
                >
                  ลบ
                </button>
              )}
            </small>
          </div>
        ))}
        {!shown.length && <small class="rc-note">ยังไม่มีโน้ต</small>}
      </div>
      <div class="dn-add">
        <textarea
          aria-label={priv ? 'โน้ตส่วนตัวที่โต๊ะนี้' : 'โน้ตที่ทุกคนเห็นบนโต๊ะนี้'}
          maxLength={DESK_NOTE_MAX}
          value={text}
          placeholder={priv ? 'เขียนโน้ตส่วนตัวไว้ที่โต๊ะนี้…' : 'เขียนโน้ตแปะโต๊ะนี้…'}
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
        />
        <div class="dn-bar">
          <span>
            {text.length}/{DESK_NOTE_MAX}
          </span>
          <button type="button" class="btn sm primary" disabled={!text.trim() || full} onClick={add}>
            แปะโน้ต
          </button>
        </div>
      </div>
      <small class="rc-note">{msg || (priv ? 'โน้ตนี้อยู่แค่ในบ้านนี้ และหายเมื่อปล่อยโต๊ะ' : 'แปะแล้วทุกคนในบ้านเห็นที่โต๊ะนี้')}</small>
    </div>
  );
}

const own = (house: HouseSession, id: number, op: string, extra: Record<string, unknown> = {}) =>
  house.send({ t: 'desk.own', id, op, ...extra } as never);

/** The card that opens when someone taps an office chair or its desk: sit and work, or keep it as their own. */
export function DeskCard(props: {
  house: HouseSession;
  world: World | null;
  chair: number;
  at: { x: number; y: number };
  members: Member[];
  staff: boolean;
  myUid: string;
  onNote?: (to: { uid: string; name: string }) => void;
  onClose: () => void;
}) {
  const { house, chair, staff, myUid } = props;
  const desk: Desk | undefined = house.desks.value.find((d) => d.chair === chair);
  const all = house.desks.value;
  // a desk in a private room goes with the room: it is not claimed, so it is not counted as my one desk
  const myOther = all.find((d) => d.owner === myUid && d.chair !== chair && !d.room);
  const mine = desk?.owner === myUid;
  const roomDesk = !!desk?.room;
  const owner = desk?.owner;
  const ownerOnline = !!owner && !mine && house.roster.value.some((p) => p.uid === owner);
  const sittingHere = house.myDesk.value === chair;
  // a chair the offline owner left while sitting is free to anyone
  const taken = !!desk?.sit && desk.sit !== myUid && !(desk.sit === owner && !ownerOnline);
  const piece = house.decor.value.find((d) => d.id === chair);
  const inPrivate =
    !!piece &&
    house.layout.value.rooms.some((r) => {
      const tx = Math.floor(piece.x / 16);
      const ty = Math.floor((piece.y - 1) / 16);
      return r.priv && tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h;
    });
  const [pick, setPick] = useState(false);
  const [notes, setNotes] = useState(false);
  useOutsideClose(true, props.onClose, '.deskcard');
  const [releasing, setReleasing] = useState(false);
  // "ลบของบนโต๊ะ": off unless pressed, so the things on the desk stay for whoever has it next
  const [wipe, setWipe] = useState(false);
  const [chosen, setChosen] = useState('');
  const deco = house.decor.value;
  const hasTable = !!piece && !!deskTable(piece, deco);
  const no = deskNumber(house, chair);
  const sit = () => {
    house.send({ t: 'desk.sit', id: chair });
    props.onClose();
  };
  const people = props.members.filter((m) => m.uid !== myUid && m.uid !== owner);
  const chip =
    mine && roomDesk ? (
      <span class="chip acc">โต๊ะในห้องของฉัน</span>
    ) : roomDesk && owner ? (
      <span class="chip">โต๊ะในห้องของ{desk?.ownerName}</span>
    ) : mine ? (
      <span class="chip acc">โต๊ะประจำของฉัน</span>
    ) : owner ? (
      <span class="chip">โต๊ะประจำของ{desk?.ownerName}</span>
    ) : (
      <span class="chip amb">ว่าง</span>
    );
  // the owner may always sit: whoever sits there stands up and gives the chair back
  const canSit = mine || (!ownerOnline && !taken);
  return (
    <MapCard at={props.at} class="rcard deskcard" data-desk-card={chair}>
      <div class="rc-line dc-h">
        <b>โต๊ะที่ {no}</b>
        {chip}
        {staff && !mine && owner && <span class="chip amb">ผู้ดูแล</span>}
        <button type="button" class="dc-x" aria-label="ปิด" onClick={props.onClose}>
          <Icon name="close" />
        </button>
      </div>
      {ownerOnline && <small class="rc-note">{desk?.ownerName}อยู่ในบ้านตอนนี้ นั่งไม่ได้</small>}
      {taken && (
        <small class="rc-note">
          {desk?.sitName} นั่งอยู่ตอนนี้{mine ? ' กดนั่งแล้วเขาจะลุกคืนที่ให้' : ''}
        </small>
      )}
      {!ownerOnline && !taken && owner && !mine && (
        <small class="rc-note">
          {desk?.ownerName}ไม่อยู่ นั่งแทนได้ ถ้า{desk?.ownerName}กลับมานั่ง คุณต้องคืนที่ให้
        </small>
      )}
      {releasing && (
        <>
          <small class="rc-note">{wipe ? 'ของทุกชิ้นบนโต๊ะจะถูกลบทิ้ง' : 'ของที่วางบนโต๊ะจะอยู่ต่อ คนที่จองโต๊ะนี้คนต่อไปแต่งต่อได้'}</small>
          <WipeToggle on={wipe} onToggle={() => setWipe(!wipe)} />
          <div class="rc-btns">
            <button
              type="button"
              class="btn sm"
              onClick={() => {
                setReleasing(false);
                setWipe(false);
              }}
            >
              ยกเลิก
            </button>
            <button
              type="button"
              class="btn sm primary"
              onClick={() => {
                own(house, chair, 'release', wipe ? { wipe: true } : {});
                props.onClose();
              }}
            >
              ปล่อยโต๊ะ
            </button>
          </div>
        </>
      )}
      {notes && owner && <DeskNotes house={house} chair={chair} myUid={myUid} isOwner={mine} />}
      {!pick && !releasing && !notes && (
        <div class="dc-acts">
          {owner && (
            <button type="button" class="btn block dc-notes" onClick={() => setNotes(true)}>
              โน้ตบนโต๊ะ ({house.deskNotes.value.filter((n) => n.chair === chair).length})
            </button>
          )}
          {sittingHere ? (
            <button
              type="button"
              class="btn primary block"
              onClick={() => {
                house.send({ t: 'desk.stand' });
                props.onClose();
              }}
            >
              <Icon name="release" />
              ลุก
            </button>
          ) : (
            <button type="button" class={`btn block ${canSit ? 'primary' : ''}`} disabled={!canSit} onClick={sit}>
              <Icon name="desk" />
              นั่งทำงาน
            </button>
          )}
          {owner && !mine && props.onNote && (
            <button
              type="button"
              class="btn block"
              onClick={() => {
                props.onNote?.({ uid: owner, name: desk?.ownerName ?? 'เจ้าของโต๊ะ' });
                props.onClose();
              }}
            >
              <Icon name="chat" />
              ฝากข้อความที่โต๊ะ
            </button>
          )}
          {!owner && !inPrivate && (
            <ConfirmButton
              class="btn block"
              label="จองเป็นโต๊ะประจำ"
              confirm={myOther ? 'ย้ายมาโต๊ะนี้ ปล่อยโต๊ะเดิม?' : 'ยืนยันจอง'}
              onConfirm={() => {
                own(house, chair, 'claim', myOther ? { swap: true } : {});
                props.onClose();
              }}
            />
          )}
          {mine && hasTable && (
            <button
              type="button"
              class="btn block"
              onClick={() => {
                chooseDisplay('map');
                props.world?.setDeskEdit(chair);
                props.onClose();
              }}
            >
              แต่งโต๊ะ
            </button>
          )}
          {mine && !roomDesk && (
            <button type="button" class="btn block" onClick={() => setReleasing(true)}>
              ปล่อยโต๊ะประจำ
            </button>
          )}
          {((mine && !roomDesk) || (staff && !inPrivate && !roomDesk)) && (
            <button type="button" class="btn block" onClick={() => setPick(true)}>
              <Icon name="userplus" />
              ยกโต๊ะให้…
            </button>
          )}
          {staff && !mine && owner && !roomDesk && (
            <ConfirmButton
              class="btn danger block"
              label="ปล่อยโต๊ะ"
              confirm="กดอีกครั้งเพื่อปล่อย"
              onConfirm={() => {
                own(house, chair, 'release');
                props.onClose();
              }}
            />
          )}
        </div>
      )}
      {pick && (
        <>
          <ul class="pm-list">
            {people.map((m) => {
              const has = all.find((d) => d.owner === m.uid);
              return (
                <li key={m.uid}>
                  <button
                    type="button"
                    class={`pm-row ${chosen === m.uid ? 'on' : ''}`}
                    aria-pressed={chosen === m.uid}
                    onClick={() => setChosen(m.uid)}
                  >
                    <span class="rc-av" style={{ background: 'var(--accent)' }}>
                      {[...m.name][0]}
                    </span>
                    <span>
                      {m.name}
                      <small>{has ? `มีโต๊ะแล้ว · โต๊ะที่ ${deskNumber(house, has.chair)}` : 'ยังไม่มีโต๊ะประจำ'}</small>
                    </span>
                    {chosen === m.uid && <Icon name="check" />}
                  </button>
                </li>
              );
            })}
          </ul>
          {mine && <small class="rc-note">ผู้รับต้องกดรับก่อนโต๊ะถึงจะเปลี่ยนชื่อ</small>}
          {mine && <WipeToggle on={wipe} onToggle={() => setWipe(!wipe)} />}
          <div class="rc-btns">
            <button type="button" class="btn sm" onClick={() => setPick(false)}>
              ยกเลิก
            </button>
            <button
              type="button"
              class="btn sm primary"
              disabled={!chosen}
              onClick={() => {
                const has = all.find((d) => d.owner === chosen);
                own(house, chair, mine ? 'transfer' : 'give', {
                  to: chosen,
                  ...(has ? { swap: true } : {}),
                  ...(mine && wipe ? { wipe: true } : {}),
                });
                props.onClose();
              }}
            >
              {mine ? 'ส่งข้อเสนอ' : 'ยกโต๊ะ'}
            </button>
          </div>
        </>
      )}
    </MapCard>
  );
}

/** "ลบของบนโต๊ะ": a toggle on the release and hand-over cards; red with a tick while it is on. */
function WipeToggle(props: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      class={`btn block wipe ${props.on ? 'armed' : ''}`}
      aria-pressed={props.on}
      onClick={props.onToggle}
    >
      {props.on ? '✓ ' : ''}ลบของบนโต๊ะ
    </button>
  );
}

const TABS: [DeskTopGroup | 'all', string][] = [
  ['all', 'ทั้งหมด'],
  ['office', 'ออฟฟิศ'],
  ['plant', 'ต้นไม้'],
  ['food', 'ของกิน'],
  ['toy', 'ตุ๊กตา'],
];

/** One catalog piece drawn from the atlas at 2x (1x when it is big), in a picker tile. */
function Thumb(props: { id: string; img: HTMLImageElement | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const d = DECOR_BY_ID.get(props.id);
    const c = ref.current;
    if (!d || !c || !props.img) return;
    const pic = decorPic(d, 0);
    const k = pic.w > 24 || pic.h > 24 ? 1 : 2;
    c.width = pic.w * k;
    c.height = pic.h * k;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.drawImage(props.img, pic.x, pic.y, pic.w, pic.h, 0, 0, c.width, c.height);
  }, [props.id, props.img]);
  return <canvas ref={ref} />;
}

/** Dressing my own desk top: a picker of the small pieces; placing, moving and removing happen on the map (World). */
export function DeskEditPanel(props: { house: HouseSession; world: World; onDone: () => void }) {
  const { house, world } = props;
  const [tab, setTab] = useState<DeskTopGroup | 'all'>('all');
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    loadDecor()
      .then(setImg)
      .catch(() => {});
  }, []);
  const pick = world.deskPick.value;
  const sel = house.decor.value.find((d) => d.id === world.deskSel.value);
  const list = DESK_TOP.filter(([, g]) => tab === 'all' || g === tab);
  const hint = sel
    ? `เลือก ${DECOR_BY_ID.get(sel.item)?.th ?? ''} · ลากหรือคลิกบนโต๊ะเพื่อย้าย`
    : pick
      ? `${DECOR_BY_ID.get(pick)?.th ?? ''} · คลิกบนโต๊ะเพื่อวาง`
      : 'เลือกของ แล้วคลิกบนโต๊ะ';
  return (
    <div class="rcard deskedit" data-desk-edit>
      <div class="rc-line dc-h">
        <b>แต่งโต๊ะ</b>
      </div>
      <div class="de-tabs">
        {TABS.map(([k, name]) => (
          <button type="button" key={k} class={`de-tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>
            {name}
          </button>
        ))}
      </div>
      <div class="de-grid">
        {list.map(([id]) => (
          <button
            type="button"
            key={id}
            class={`de-tile ${pick === id ? 'on' : ''}`}
            data-pick={id}
            title={DECOR_BY_ID.get(id)?.th}
            aria-pressed={pick === id}
            onClick={() => {
              world.deskSel.value = null;
              world.deskPick.value = pick === id ? null : id;
            }}
          >
            <Thumb id={id} img={img} />
          </button>
        ))}
      </div>
      <small class="rc-note">{hint}</small>
      <div class="rc-btns">
        <button type="button" class="btn sm primary" onClick={props.onDone}>
          เสร็จ
        </button>
      </div>
    </div>
  );
}

/** The bar over the selected piece on the desk top: mirror, copy, delete (red, at once, with an undo bar). */
export function DeskToolbar(props: { house: HouseSession; world: World }) {
  const { house, world } = props;
  const box = world.deskBox.value;
  const sel = house.decor.value.find((d) => d.id === world.deskSel.value);
  if (!sel || !box) return null;
  const mine = world.canDeleteId(sel.id);
  return (
    <div
      class="decor-bar desk-bar"
      role="toolbar"
      aria-label={DECOR_BY_ID.get(sel.item)?.th ?? 'ของบนโต๊ะ'}
      style={{ left: `${box.x}px`, top: `${box.y}px` }}
    >
      <button
        type="button"
        class="btn xs"
        disabled={!mine}
        onClick={() => house.send({ t: 'decor.set', id: sel.id, flip: !sel.flip })}
      >
        กลับด้าน
      </button>
      <DupDelButtons house={house} world={world} id={sel.id} onGone={() => (world.deskSel.value = null)} />
    </div>
  );
}
