// The house's areas (ADR 0053): the button in the top bar, the window that lists them, and the fade between maps.
import {
  AREA_DOORS,
  AREA_FLOOR_STYLES,
  AREA_FLOORS,
  AREA_ICONS,
  AREA_KINDS,
  AREA_MAX,
  AREA_NAME_MAX,
  AREA_PATCHES,
  AREA_SIZES,
  AREA_STARTS,
  type Area,
  type AreaDoor,
  type AreaFloor,
  type AreaIcon,
  type AreaKind,
  type AreaSize,
  areaOfZone,
} from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import type { World } from '../world/engine';
import { floorStyle } from '../world/layout';
import { Modal } from './common';
import '../styles/areas.css';

const svg = (d: string) =>
  `<svg class="pxi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ART: Record<AreaIcon | 'home' | 'pen' | 'bin', string> = {
  home: svg('<path d="M3 11l9-7 9 7M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
  sprout: svg('<path d="M12 21v-9M12 12C12 8 9 6 4 6c0 4 3 6 8 6M12 12c0-5 3-8 8-8 0 5-3 8-8 8"/>'),
  car: svg('<path d="M4 16v-4l2-5h12l2 5v4zM4 12h16"/><circle cx="8" cy="17" r="2"/><circle cx="16" cy="17" r="2"/>'),
  sword: svg('<path d="M14 4h6v6L9 21l-3-3zM6 14l4 4M3 21l3-3"/>'),
  ball: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c4 4 4 14 0 18M12 3c-4 4-4 14 0 18"/>'),
  tree: svg('<path d="M12 3L6 12h3l-4 6h14l-4-6h3zM12 18v3"/>'),
  star: svg(
    '<path d="M12 3l2.700 5.800 6.300.7-4.700 4.300 1.300 6.200-5.600-3.200-5.600 3.200 1.300-6.200L3 9.500l6.300-.7z"/>',
  ),
  flag: svg('<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>'),
  pen: svg('<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>'),
  bin: svg('<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>'),
};
const Art = ({ name }: { name: keyof typeof ART }) => (
  <span class="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ART[name] }} />
);

const SIZE_NAMES: Record<AreaSize, [string, string]> = {
  s: ['เล็ก', 'เดินไปมาไว เหมาะกับสวนเล็ก ๆ'],
  m: ['กลาง', 'พอสำหรับสวนผักหรือลานเล่น'],
  l: ['ใหญ่', 'พอให้รถวิ่งสบาย'],
};
const DOOR_NAMES: Record<AreaDoor, string> = { s: 'ด้านล่าง', w: 'ด้านซ้าย', e: 'ด้านขวา' };
const ICON_NAMES: Record<AreaIcon, string> = {
  tree: 'ต้นไม้',
  car: 'รถ',
  sprout: 'ต้นกล้า',
  ball: 'ลูกบอล',
  sword: 'ดาบ',
  flag: 'ธง',
  star: 'ดาว',
};
const FLOOR_NAMES: Record<AreaFloor, string> = {
  grass: 'หญ้า',
  road: 'ถนน',
  soil: 'แปลงดิน',
  brick: 'อิฐ',
  sand: 'ทราย',
  wood: 'ไม้',
};
const KIND_NOTES: Record<AreaKind, [string, string]> = {
  empty: ['ว่างเปล่า', 'พื้นหญ้าโล่ง ตั้งชื่อเอง'],
  race: ['สนามขับรถ', 'พื้นถนนกว้าง'],
  veg: ['สวนผัก', 'แปลงผักสี่แปลง ทางเดินดิน รั้ว'],
  play: ['ลานเล่น', 'พื้นอิฐ มีม้านั่ง'],
  front: ['ลานหน้าบ้าน', 'หญ้า รั้ว ต้นไม้ ทางเดินหิน ม้านั่ง'],
  park: ['ลานสวน', 'หญ้า ดอกไม้ พุ่มไม้ บ่อน้ำ โต๊ะนั่ง'],
};
const floorColour = (f: AreaFloor) => (f === 'grass' ? '#7cb45a' : floorStyle(AREA_FLOOR_STYLES[f]).flat);
const homeOf = (house: HouseSession) => house.homeName.value || 'ในบ้าน';

export function AreaButton(props: { house: HouseSession; owner: boolean; onOpen: () => void }) {
  const areas = props.house.areas.value;
  const here = areas.find((a) => a.id === props.house.area.value);
  // a house with no area shows the button to its owner only, who may add one
  if (!areas.length && !props.owner) return null;
  const name = here?.name ?? homeOf(props.house);
  return (
    <button type="button" class="area-btn px" aria-label={`พื้นที่ของบ้าน ตอนนี้อยู่${name}`} onClick={props.onOpen}>
      <Art name={here?.icon ?? 'home'} />
      <b>{name}</b>
    </button>
  );
}

export function AreaFade({ world }: { world: World | null }) {
  const fade = world?.areaFade.value;
  if (!fade) return null;
  return (
    // the key restarts the animation for the second half
    <div key={fade.going ? 'out' : 'in'} class={`area-fade ${fade.going ? 'out' : 'in'}`} role="status">
      <span>{fade.name}</span>
    </div>
  );
}

/** A small picture of an area's ground: its floor and what is laid on it. */
function Thumb({ area }: { area: Area | null }) {
  return (
    <svg class="area-thumb" viewBox="0 0 100 75" aria-hidden="true">
      <rect width="100" height="75" fill={area ? floorColour(area.floor) : '#c8a878'} />
      {area ? (
        (AREA_PATCHES[area.kind] ?? []).map((p, i) => (
          <rect
            key={i}
            x={p.x * 100}
            y={p.y * 75}
            width={p.w * 100}
            height={p.h * 75}
            fill={floorStyle(p.style).flat}
          />
        ))
      ) : (
        <path d="M22 62V36L50 16l28 20v26z" fill="#f4ead8" stroke="#3a3f5c" stroke-width="3" />
      )}
    </svg>
  );
}

type View = { at: 'list' } | { at: 'add' } | { at: 'edit'; id: number } | { at: 'del'; id: number };

export function AreaPanel(props: { house: HouseSession; world: World | null; owner: boolean; onClose: () => void }) {
  const [view, setView] = useState<View>({ at: 'list' });
  const { house, owner } = props;
  const areas = house.areas.value;
  const here = house.area.value;
  const gone = house.areasGone.value;
  const people = (id: number) =>
    [...house.ents.values()].filter((e) => areaOfZone(e.zone) === id).length + (id === here ? 1 : 0);
  const rows = [null, ...areas];
  const full = areas.length >= AREA_MAX;
  const list = () => setView({ at: 'list' });
  const names = [homeOf(house), ...areas.map((a) => a.name)];

  if (view.at === 'add' && !full)
    return (
      <Modal open onClose={props.onClose} back={list} title="เพิ่มพื้นที่ใหม่" size="sm">
        <AddForm house={house} used={names} />
      </Modal>
    );
  if (view.at === 'edit') {
    const area = areas.find((a) => a.id === view.id);
    return (
      <Modal open onClose={props.onClose} back={list} title="แก้ชื่อและไอคอน" size="sm">
        <EditForm
          house={house}
          id={view.id}
          now={area?.name ?? homeOf(house)}
          icon={area?.icon}
          used={names.filter((n) => n !== (area?.name ?? homeOf(house)))}
          done={list}
        />
      </Modal>
    );
  }
  if (view.at === 'del') {
    const area = areas.find((a) => a.id === view.id);
    if (area) {
      const n = people(area.id);
      return (
        <Modal open onClose={props.onClose} back={list} title={`ลบ${area.name}ไหม`} sub="กู้คืนได้ภายใน 7 วัน" size="sm">
          <div class="area-body">
            <p>ของที่วางไว้หายไปพร้อมพื้นที่นี้ และกลับมาครบเมื่อกู้คืน</p>
            {n > 0 && <p>คนที่อยู่ในพื้นที่นี้ {n} คน จะถูกพากลับเข้าบ้าน</p>}
            <div class="area-actions">
              <button type="button" class="btn px" onClick={list}>
                ไม่ลบ
              </button>
              <button
                type="button"
                class="btn px primary"
                onClick={() => {
                  house.send({ t: 'area.del', id: area.id });
                  list();
                }}
              >
                ลบ{area.name}
              </button>
            </div>
          </div>
        </Modal>
      );
    }
  }
  return (
    <Modal open onClose={props.onClose} title="พื้นที่ของบ้าน" sub={`${rows.length} จาก ${AREA_MAX + 1} พื้นที่`} size="sm">
      <div class="area-body">
        <ul class="area-list">
          {rows.map((a) => {
            const id = a?.id ?? 0;
            const name = a?.name ?? homeOf(house);
            return (
              <li key={id}>
                <Thumb area={a} />
                <span class="area-name">
                  <b>
                    <Art name={a?.icon ?? 'home'} /> {name}
                  </b>
                  <small>
                    {people(id)} คน{a ? ` · ${AREA_SIZES[a.size].join('×')} ช่อง` : ''}
                  </small>
                </span>
                {owner && (
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label={`แก้ชื่อและไอคอนของ${name}`}
                    onClick={() => setView({ at: 'edit', id })}
                  >
                    <Art name="pen" />
                  </button>
                )}
                {owner && a && (
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label={`ลบ${name}`}
                    onClick={() => setView({ at: 'del', id })}
                  >
                    <Art name="bin" />
                  </button>
                )}
                {id === here ? (
                  <span class="area-here">อยู่ที่นี่</span>
                ) : (
                  <button
                    type="button"
                    class="btn px"
                    onClick={() => {
                      props.onClose();
                      props.world?.goToArea(id);
                    }}
                  >
                    ไป
                  </button>
                )}
              </li>
            );
          })}
          {owner &&
            gone.map((g) => (
              <li key={g.id} class="gone">
                <Art name={g.icon} />
                <span class="area-name">
                  <b>{g.name}</b>
                  <small>ลบแล้ว กู้คืนได้อีก {Math.max(1, Math.ceil((g.until - house.serverNow()) / 86_400_000))} วัน</small>
                </span>
                <button
                  type="button"
                  class="btn px"
                  disabled={full}
                  onClick={() => house.send({ t: 'area.restore', id: g.id })}
                >
                  กู้คืน
                </button>
              </li>
            ))}
        </ul>
        {owner ? (
          <>
            <button type="button" class="btn px area-add" disabled={full} onClick={() => setView({ at: 'add' })}>
              เพิ่มพื้นที่ใหม่
            </button>
            <p class="area-note">
              {full ? `ครบ ${AREA_MAX + 1} พื้นที่แล้ว ลบพื้นที่ที่มีอยู่ก่อนถึงจะเพิ่มได้` : `เพิ่มได้อีก ${AREA_MAX - areas.length} พื้นที่`}
            </p>
          </>
        ) : (
          <p class="area-note">เจ้าของบ้านเป็นคนเพิ่ม แต่ง และลบพื้นที่</p>
        )}
      </div>
    </Modal>
  );
}

/** A dropdown of our own: the button shows the choice, the menu the rows. */
function Pick<T extends string>(props: {
  label: string;
  all: readonly T[];
  value: T;
  set: (v: T) => void;
  show: (v: T) => ComponentChildren;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div class="area-field">
      {props.label}
      <button
        type="button"
        class="area-pick px"
        aria-label={props.label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {props.show(props.value)}
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div class="area-menu px" role="menu">
          {props.all.map((v) => (
            <button
              key={v}
              type="button"
              role="menuitemradio"
              aria-checked={v === props.value}
              onClick={() => {
                props.set(v);
                setOpen(false);
              }}
            >
              {props.show(v)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const nameError = (name: string, used: string[]) =>
  !name ? 'ใส่ชื่อก่อน' : used.includes(name) ? 'มีพื้นที่ชื่อนี้แล้ว ลองชื่ออื่น' : '';

function NameField(props: { value: string; set: (v: string) => void; error: string }) {
  return (
    <>
      <label class="area-field">
        ชื่อ
        <input
          value={props.value}
          maxLength={AREA_NAME_MAX}
          placeholder="ตั้งเองได้ เช่น ลานตีกัน"
          onInput={(e) => props.set(e.currentTarget.value)}
        />
      </label>
      {props.error && (
        <p class="area-error" role="alert">
          {props.error}
        </p>
      )}
    </>
  );
}

const iconRow = (v: AreaIcon) => (
  <span class="area-option">
    <Art name={v} />
    {ICON_NAMES[v]}
  </span>
);

function AddForm({ house, used }: { house: HouseSession; used: string[] }) {
  // start with something there: the vegetable garden, unless another is picked
  const [kind, setKind] = useState<AreaKind>('veg');
  const [name, setName] = useState<string>(AREA_STARTS.veg.name);
  const [icon, setIcon] = useState<AreaIcon>(AREA_STARTS.veg.icon);
  const [floor, setFloor] = useState<AreaFloor>(AREA_STARTS.veg.floor);
  const [size, setSize] = useState<AreaSize>('m');
  const [door, setDoor] = useState<AreaDoor>('s');
  const [tried, setTried] = useState(false);
  const clean = name.trim();
  const error = nameError(clean, used);
  // a start fills in the name, icon and floor; a name of one's own stays
  const start = (k: AreaKind) => {
    if (!clean || name === AREA_STARTS[kind].name) setName(AREA_STARTS[k].name);
    setIcon(AREA_STARTS[k].icon);
    setFloor(AREA_STARTS[k].floor);
    setKind(k);
  };
  return (
    <form
      class="area-form"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!error) house.send({ t: 'area.add', name: clean, icon, size, door, floor, kind });
      }}
    >
      <Pick
        label="แบบเริ่มต้น"
        all={AREA_KINDS}
        value={kind}
        set={start}
        show={(v) => (
          <span class="area-option">
            {KIND_NOTES[v][0]}
            <small>{KIND_NOTES[v][1]}</small>
          </span>
        )}
      />
      <NameField value={name} set={setName} error={tried ? error : ''} />
      <Pick label="ไอคอน" all={AREA_ICONS} value={icon} set={setIcon} show={iconRow} />
      <Pick
        label="ขนาด"
        all={Object.keys(AREA_SIZES) as AreaSize[]}
        value={size}
        set={setSize}
        show={(v) => (
          <span class="area-option">
            {SIZE_NAMES[v][0]} {AREA_SIZES[v].join('×')}
            <small>{SIZE_NAMES[v][1]}</small>
          </span>
        )}
      />
      <Pick
        label="พื้น"
        all={AREA_FLOORS}
        value={floor}
        set={setFloor}
        show={(v) => (
          <span class="area-option">
            <i class="area-swatch" style={{ background: floorColour(v) }} />
            {FLOOR_NAMES[v]}
          </span>
        )}
      />
      <Pick
        label="ประตูอยู่ด้านไหนของบ้าน"
        all={AREA_DOORS}
        value={door}
        set={setDoor}
        show={(v) => <span class="area-option">{DOOR_NAMES[v]}</span>}
      />
      <button type="submit" class="btn px primary">
        สร้างพื้นที่
      </button>
    </form>
  );
}

function EditForm(props: {
  house: HouseSession;
  id: number;
  now: string;
  icon: AreaIcon | undefined;
  used: string[];
  done: () => void;
}) {
  const [name, setName] = useState(props.now);
  const [icon, setIcon] = useState<AreaIcon>(props.icon ?? 'tree');
  const clean = name.trim();
  const error = nameError(clean, props.used);
  return (
    <form
      class="area-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (error) return;
        props.house.send({ t: 'area.edit', id: props.id, name: clean, ...(props.id ? { icon } : {}) });
        props.done();
      }}
    >
      <NameField value={name} set={setName} error={error} />
      {props.id > 0 && <Pick label="ไอคอน" all={AREA_ICONS} value={icon} set={setIcon} show={iconRow} />}
      <button type="submit" class="btn px primary">
        บันทึก
      </button>
    </form>
  );
}
