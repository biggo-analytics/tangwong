// The window of the house's areas (ADR 0053): a card for each with its picture and who is there, and the owner's forms.
import {
  AREA_MAX,
  AREA_NAME_MAX,
  AREA_SIZES,
  type Area,
  type AreaDoor,
  type AreaFloor,
  type AreaIcon,
  type AreaKind,
  type AreaSize,
  areaOfZone,
  type Look,
} from '@tangwong/protocol';
import { areaLayout } from '@tangwong/protocol/area-ground';
import { AREA_STARTS, startPieces } from '@tangwong/protocol/area-starts';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { OPPOSITE } from '../world/area-door';
import type { World } from '../world/engine';
import { ensurePerson } from '../world/people';
import { floorScene, type Picture, paintScene, type Scene, showPicture } from './area-art';
import { Icon, Modal, Portrait } from './common';
import '../styles/area-panel.css';

type Who = { uid: string; name: string; look: Look };

const SIZE_WORDS: Record<AreaSize, [name: string, note: string]> = {
  s: ['เล็ก', 'เดินไปมาไว เหมาะกับสวนเล็ก ๆ'],
  m: ['กลาง', 'พอสำหรับสวนผักหรือลานเล่น'],
  l: ['ใหญ่', 'กว้างพอให้รถวิ่งสบาย'],
};
const DOOR_WORDS: Record<AreaDoor, string> = { s: 'ด้านล่าง', w: 'ด้านซ้าย', e: 'ด้านขวา' };
const ICON_WORDS: Record<AreaIcon, string> = {
  tree: 'ต้นไม้',
  car: 'รถ',
  sprout: 'ต้นกล้า',
  ball: 'ลูกบอล',
  sword: 'ดาบ',
  flag: 'ธง',
  star: 'ดาว',
};
const FLOOR_WORDS: Record<AreaFloor, string> = {
  grass: 'หญ้า',
  road: 'ถนน',
  soil: 'ดิน',
  brick: 'อิฐ',
  sand: 'ทราย',
  wood: 'ไม้',
};
const START_WORDS: Record<AreaKind, [name: string, note: string]> = {
  veg: ['สวนผัก', 'แปลงผักสี่แปลง ทางเดินดิน รั้ว และบัวรดน้ำ ลงมือปลูกได้เลย'],
  race: ['สนามขับรถ', 'พื้นถนนกว้าง วางรถแล้วขับเล่นได้'],
  play: ['ลานเล่น', 'พื้นอิฐ มีม้านั่งกับร่ม'],
  front: ['ลานหน้าบ้าน', 'หญ้า รั้ว ต้นไม้ และทางเดินหิน'],
  park: ['ลานสวน', 'ดอกไม้ พุ่มไม้ บ่อน้ำ และโต๊ะนั่ง'],
  empty: ['ที่โล่ง', 'มีแต่พื้น แต่งเองทั้งหมด'],
};
/** What each choice offers, in the order of its words. */
const SIZES = Object.keys(SIZE_WORDS) as AreaSize[];
const DOORS = Object.keys(DOOR_WORDS) as AreaDoor[];
const ICONS = Object.keys(ICON_WORDS) as AreaIcon[];
const FLOORS = Object.keys(FLOOR_WORDS) as AreaFloor[];
/** (the one chosen at first in front) */
const STARTS = Object.keys(START_WORDS) as AreaKind[];
const sizeText = (size: AreaSize) => `${AREA_SIZES[size].join(' × ')} ช่อง`;

/** The picture of a map. While another one is painted, the one before stays. */
function Shot({ scene, fill, sign }: { scene: Scene | null; fill?: boolean; sign?: string }) {
  const box = useRef<HTMLCanvasElement>(null);
  const [pic, setPic] = useState<Picture | null>(null);
  useEffect(() => {
    let on = true;
    if (scene)
      paintScene(scene, (p) => {
        if (on) setPic(p);
        return on;
      }).catch(() => {}); // no picture: the card still says it in words
    return () => {
      on = false;
    };
  }, [scene]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !pic) return;
    const show = () => showPicture(el, pic, { fill, sign });
    show();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(show) : null;
    watch?.observe(el);
    return () => watch?.disconnect();
  }, [pic, fill, sign]);
  return (
    <span class="ar-pic" aria-hidden="true">
      <canvas ref={box} class={pic ? 'on' : ''} />
    </span>
  );
}

/** Each step of the window takes the focus when it comes: where its work begins, else the window itself. */
const takeFocus = (el: HTMLElement | null) =>
  (el?.querySelector<HTMLElement>('[data-initial-focus]') ?? el?.closest<HTMLElement>('.modal'))?.focus({
    preventScroll: true,
  });

/** One of several, all in sight: a radio button each, for the keyboard and for screen readers. */
function Choice<T extends string>(props: {
  legend: string;
  name: string;
  class: string;
  all: readonly T[];
  value: T;
  set: (v: T) => void;
  label: (v: T) => string;
  show: (v: T) => ComponentChildren;
  off?: (v: T) => boolean;
  first?: boolean;
  note?: string;
}) {
  return (
    <fieldset class="ar-field">
      <legend>{props.legend}</legend>
      <div class={props.class}>
        {props.all.map((v) => (
          <label key={v} class="ar-opt" title={props.label(v)}>
            <input
              type="radio"
              name={props.name}
              value={v}
              checked={v === props.value}
              disabled={props.off?.(v)}
              aria-label={props.label(v)}
              data-initial-focus={(props.first && v === props.value) || undefined}
              onChange={() => props.set(v)}
            />
            {props.show(v)}
          </label>
        ))}
      </div>
      {props.note && <small>{props.note}</small>}
    </fieldset>
  );
}

const nameError = (name: string, used: string[]) =>
  !name ? 'ใส่ชื่อก่อน' : used.includes(name) ? 'มีพื้นที่ชื่อนี้แล้ว ลองชื่ออื่น' : '';

function NameField(props: { value: string; set: (v: string) => void; error: string; first?: boolean }) {
  return (
    <label class="ar-field">
      ชื่อ
      <input
        class="ar-name"
        value={props.value}
        maxLength={AREA_NAME_MAX}
        placeholder="ตั้งเองได้ เช่น ลานตีกัน"
        aria-invalid={!!props.error}
        data-initial-focus={props.first || undefined}
        onInput={(e) => props.set(e.currentTarget.value)}
      />
      {props.error && (
        <em class="ar-error" role="alert">
          {props.error}
        </em>
      )}
    </label>
  );
}

const IconField = (props: { value: AreaIcon; set: (v: AreaIcon) => void }) => (
  <Choice
    legend="ไอคอน"
    name="area-icon"
    class="ar-icons"
    all={ICONS}
    value={props.value}
    set={props.set}
    label={(v) => ICON_WORDS[v]}
    show={(v) => <Icon name={v} />}
  />
);

function Card(props: {
  name: string;
  icon: AreaIcon | 'house';
  size?: string;
  scene: Scene | null;
  here: boolean;
  people: Who[];
  onGo: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const { name, people } = props;
  return (
    <li class={`ar-card${props.here ? ' here' : ''}`}>
      <Shot scene={props.scene} fill={!!props.size} />
      {props.here && (
        <span class="ar-here">
          <Icon name="pin" />
          อยู่ที่นี่
        </span>
      )}
      <div class="ar-row">
        <Icon name={props.icon} />
        <span class="ar-tx">
          <b>{name}</b>
          {props.size && <small>{props.size}</small>}
        </span>
        {props.onEdit && (
          <button type="button" class="icon-btn" aria-label={`แก้ชื่อและไอคอนของ${name}`} onClick={props.onEdit}>
            <Icon name="pencil" />
          </button>
        )}
        {props.onDelete && (
          <button type="button" class="icon-btn" aria-label={`ลบ${name}`} onClick={props.onDelete}>
            <Icon name="trash" />
          </button>
        )}
      </div>
      <div class="ar-row ar-ft">
        {people.length > 0 && (
          <span class="ar-faces" title={people.map((p) => p.name).join(', ')}>
            {people.slice(0, 4).map((p) => (
              <Portrait key={p.uid} pid={ensurePerson(p.uid, p.name, p.look)} />
            ))}
          </span>
        )}
        <small>{people.length ? `${people.length} คน` : 'ยังไม่มีใครอยู่'}</small>
        {!props.here && (
          <button type="button" class="btn primary" onClick={props.onGo}>
            {props.icon === 'house' ? 'กลับบ้าน' : 'ไป'}
          </button>
        )}
      </div>
    </li>
  );
}

type View = { at: 'list' } | { at: 'add' } | { at: 'edit'; id: number } | { at: 'del'; id: number };

export function AreaPanel(props: {
  house: HouseSession;
  world: World | null;
  owner: boolean;
  self: Who;
  onClose: () => void;
}) {
  const { house, owner } = props;
  const [view, setView] = useState<View>({ at: 'list' });
  // (in a house with no area yet: the words for what the house may refuse are there)
  useEffect(() => void props.world?.loadGates(), [props.world]);
  const areas = house.areas.value;
  const here = house.area.value;
  const gone = house.areasGone.value;
  const home = house.areaName(0);
  const full = areas.length >= AREA_MAX;
  const list = () => setView({ at: 'list' });
  const names = [home, ...areas.map((a) => a.name)];

  // what stands in the areas I am not in, as it is now
  const away = areas
    .filter((a) => a.id !== here)
    .map((a) => a.id)
    .join();
  useEffect(() => {
    if (away) for (const id of away.split(',')) house.send({ t: 'area.look', id: Number(id) });
  }, [away, house]);

  const layout = house.layout.value;
  const furniture = house.homeDecor.value;
  const looks = here ? { ...house.areaLooks.value, [here]: house.decor.value } : house.areaLooks.value;
  const homeScene = useMemo<Scene>(
    () => ({ layout, pieces: furniture, ver: layout.map === 'v3' ? 'v3' : house.map.value }),
    [layout, furniture, house.map.value],
  );
  const scenes = useRef(new Map<number, { area: Area; pieces: unknown; scene: Scene }>());
  /** The picture of an area as it is now, null until the house has told what stands there. */
  const sceneOf = (area: Area): Scene | null => {
    const pieces = looks[area.id];
    if (!pieces) return null;
    const was = scenes.current.get(area.id);
    if (was?.area === area && was.pieces === pieces) return was.scene;
    const scene: Scene = { layout: areaLayout(area), pieces, gate: OPPOSITE[area.door] };
    scenes.current.set(area.id, { area, pieces, scene });
    return scene;
  };
  // (someone here on two devices is one person)
  const inside = (id: number): Who[] => {
    const all = new Map<string, Who>();
    if (id === here) all.set(props.self.uid, props.self);
    for (const p of house.roster.value) if (areaOfZone(p.zone) === id) all.set(p.uid, p);
    return [...all.values()];
  };
  const go = (id: number) => {
    props.onClose();
    props.world?.goToArea(id);
  };

  if (view.at === 'add' && !full)
    return (
      <Modal open onClose={props.onClose} back={list} title="เพิ่มพื้นที่ใหม่" sub="ภาพตัวอย่างคือสิ่งที่จะได้จริง">
        <AddForm house={house} home={home} areas={areas} used={names} />
      </Modal>
    );
  if (view.at === 'edit') {
    const area = areas.find((a) => a.id === view.id);
    const now = area?.name ?? home;
    return (
      <Modal open onClose={props.onClose} back={list} title={view.id ? 'แก้ชื่อและไอคอน' : 'แก้ชื่อที่ใช้เรียกในบ้าน'} size="sm">
        <EditForm
          house={house}
          id={view.id}
          now={now}
          icon={area?.icon}
          used={names.filter((n) => n !== now)}
          done={list}
        />
      </Modal>
    );
  }
  const doomed = view.at === 'del' && areas.find((a) => a.id === view.id);
  if (doomed) {
    const n = inside(doomed.id).length;
    return (
      <Modal open onClose={props.onClose} back={list} title={`ลบ${doomed.name}ไหม`} sub="กู้คืนได้ภายใน 7 วัน" size="sm">
        <div class="ar" ref={takeFocus}>
          <div class="ar-body ar-del">
            <Shot scene={sceneOf(doomed)} fill />
            <div>
              <p>ของที่วางไว้หายไปพร้อมพื้นที่นี้ และกลับมาครบเมื่อกู้คืน</p>
              {n > 0 && <p>คนที่อยู่ในพื้นที่นี้ {n} คน จะถูกพากลับเข้าบ้าน</p>}
            </div>
          </div>
          <footer>
            <button type="button" class="btn" data-initial-focus onClick={list}>
              ไม่ลบ
            </button>
            <button
              type="button"
              class="btn danger"
              onClick={() => {
                house.send({ t: 'area.del', id: doomed.id });
                list();
              }}
            >
              ลบ{doomed.name}
            </button>
          </footer>
        </div>
      </Modal>
    );
  }
  return (
    <Modal open onClose={props.onClose} icon="house" title="พื้นที่ของบ้าน" sub="แผนที่ข้างบ้าน เดินผ่านประตูถึงกัน">
      <div class="ar" ref={takeFocus}>
        <div class="ar-body">
          <ul class="ar-list">
            <Card
              name={home}
              icon="house"
              scene={homeScene}
              here={!here}
              people={inside(0)}
              onGo={() => go(0)}
              onEdit={owner ? () => setView({ at: 'edit', id: 0 }) : undefined}
            />
            {areas.map((a) => (
              <Card
                key={a.id}
                name={a.name}
                icon={a.icon}
                size={sizeText(a.size)}
                scene={sceneOf(a)}
                here={a.id === here}
                people={inside(a.id)}
                onGo={() => go(a.id)}
                onEdit={owner ? () => setView({ at: 'edit', id: a.id }) : undefined}
                onDelete={owner ? () => setView({ at: 'del', id: a.id }) : undefined}
              />
            ))}
            {owner && !full && (
              <li class="ar-new">
                <button type="button" onClick={() => setView({ at: 'add' })}>
                  <i>
                    <Icon name="plus" />
                  </i>
                  <b>เพิ่มพื้นที่ใหม่</b>
                  <small>เริ่มจากแบบที่จัดไว้ให้ หรือที่โล่งแล้วแต่งเอง</small>
                </button>
              </li>
            )}
          </ul>
          {owner && gone.length > 0 && (
            <section class="ar-gone">
              <h3>ลบไปแล้ว</h3>
              <ul>
                {gone.map((g) => (
                  <li key={g.id} class="ar-row">
                    <Icon name={g.icon} />
                    <span class="ar-tx">
                      <b>{g.name}</b>
                      <small>กู้คืนได้อีก {Math.max(1, Math.ceil((g.until - house.serverNow()) / 86_400_000))} วัน</small>
                    </span>
                    <button
                      type="button"
                      class="btn"
                      disabled={full}
                      aria-label={`กู้คืน${g.name}`}
                      onClick={() => house.send({ t: 'area.restore', id: g.id })}
                    >
                      กู้คืน
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(!owner || full) && (
            <p class="ar-note">
              {owner ? `บ้านหนึ่งหลังเพิ่มได้ ${AREA_MAX} พื้นที่ ลบที่มีอยู่ก่อนถึงจะเพิ่มหรือกู้คืนได้` : 'เจ้าของบ้านเป็นคนเพิ่ม แต่ง และลบพื้นที่'}
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

function AddForm({ house, home, areas, used }: { house: HouseSession; home: string; areas: Area[]; used: string[] }) {
  // start with something there: the vegetable garden, unless another is picked
  const [kind, setKind] = useState<AreaKind>('veg');
  const [name, setName] = useState<string>(AREA_STARTS.veg.name);
  const [icon, setIcon] = useState<AreaIcon>(AREA_STARTS.veg.icon);
  const [floor, setFloor] = useState<AreaFloor>(AREA_STARTS.veg.floor);
  const [size, setSize] = useState<AreaSize>('m');
  const taken = (d: AreaDoor) => areas.some((a) => a.door === d);
  const [door, setDoor] = useState<AreaDoor>(() => DOORS.find((d) => !taken(d)) ?? 's');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const opened = useMemo(() => house.serverNow(), [house]);
  const clean = name.trim();
  const error = nameError(clean, used);
  // a start fills in the name, icon and floor; a name of one's own stays
  const start = (k: AreaKind) => {
    if (!clean || name === AREA_STARTS[kind].name) setName(AREA_STARTS[k].name);
    setIcon(AREA_STARTS[k].icon);
    setFloor(AREA_STARTS[k].floor);
    setKind(k);
  };
  const starts = useMemo(
    () =>
      new Map<AreaKind, Scene>(
        STARTS.map((k) => {
          const layout = areaLayout({ size: 's', floor: AREA_STARTS[k].floor, kind: k });
          return [k, { layout, pieces: startPieces(k, 's', opened) }];
        }),
      ),
    [opened],
  );
  const floors = useMemo(() => new Map<AreaFloor, Scene>(FLOORS.map((f) => [f, floorScene(f)])), []);
  const scene = useMemo<Scene>(
    () => ({
      layout: areaLayout({ size, floor, kind }),
      pieces: startPieces(kind, size, opened),
      gate: OPPOSITE[door],
    }),
    [size, floor, kind, door, opened],
  );
  // the house answers with the new list, and this form goes away; a refusal comes as a message
  useEffect(() => {
    if (!busy) return;
    const later = setTimeout(() => setBusy(false), 4000);
    return () => clearTimeout(later);
  }, [busy]);
  return (
    <form
      class="ar ar-add"
      ref={takeFocus}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (error || busy) return;
        setBusy(true);
        house.send({ t: 'area.add', name: clean, icon, size, door, floor, kind });
      }}
    >
      <div class="ar-body">
        <div class="ar-live">
          <div>
            <Shot scene={scene} sign={home} />
            <div class="ar-row">
              <Icon name={icon} />
              <span class="ar-tx">
                <b>{clean || 'ยังไม่มีชื่อ'}</b>
                <small>{START_WORDS[kind][1]}</small>
              </span>
            </div>
          </div>
        </div>
        <div class="ar-fields">
          <Choice
            legend="เริ่มจาก"
            name="area-kind"
            class="ar-starts"
            all={STARTS}
            value={kind}
            set={start}
            first
            label={(v) => START_WORDS[v][0]}
            show={(v) => (
              <>
                <Shot scene={starts.get(v)!} fill />
                <b>{START_WORDS[v][0]}</b>
              </>
            )}
          />
          <NameField value={name} set={setName} error={tried ? error : ''} />
          <IconField value={icon} set={setIcon} />
          <Choice
            legend="ขนาด"
            name="area-size"
            class="ar-seg"
            all={SIZES}
            value={size}
            set={setSize}
            label={(v) => `${SIZE_WORDS[v][0]} ${sizeText(v)}`}
            show={(v) => (
              <>
                {SIZE_WORDS[v][0]}
                <small>{AREA_SIZES[v].join(' × ')}</small>
              </>
            )}
            note={SIZE_WORDS[size][1]}
          />
          <Choice
            legend="พื้น"
            name="area-floor"
            class="ar-floors"
            all={FLOORS}
            value={floor}
            set={setFloor}
            label={(v) => FLOOR_WORDS[v]}
            show={(v) => (
              <>
                <Shot scene={floors.get(v)!} fill />
                {FLOOR_WORDS[v]}
              </>
            )}
          />
          <Choice
            legend="ประตูอยู่ด้านไหนของบ้าน"
            name="area-door"
            class="ar-seg"
            all={DOORS}
            value={door}
            set={setDoor}
            off={taken}
            label={(v) => DOOR_WORDS[v]}
            show={(v) => (
              <span class={`to-${v}`}>
                <Icon name="left" />
                {DOOR_WORDS[v]}
              </span>
            )}
          />
        </div>
      </div>
      <footer>
        <p>
          {clean || 'พื้นที่ใหม่'} · {sizeText(size)} · ประตู{DOOR_WORDS[door]}ของบ้าน
        </p>
        <button type="submit" class="btn primary" disabled={busy}>
          {busy ? 'กำลังสร้าง…' : 'สร้างพื้นที่'}
        </button>
      </footer>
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
      class="ar"
      ref={takeFocus}
      onSubmit={(e) => {
        e.preventDefault();
        if (error) return;
        props.house.send({ t: 'area.edit', id: props.id, name: clean, ...(props.id ? { icon } : {}) });
        props.done();
      }}
    >
      <div class="ar-body ar-fields">
        <NameField value={name} set={setName} error={error} first />
        {props.id > 0 && <IconField value={icon} set={setIcon} />}
      </div>
      <footer>
        <button type="submit" class="btn primary" disabled={!!error}>
          บันทึก
        </button>
      </footer>
    </form>
  );
}
