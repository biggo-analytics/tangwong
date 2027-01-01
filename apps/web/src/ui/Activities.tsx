import { type Member, plateText, type Room, roomZone } from '@tangwong/protocol';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { FLOOR_NAMES } from '../world/levels';
import { socialNews } from './activity-news';
import { Icon, Modal } from './common';
import { OfficeActivities } from './OfficeActivities';
import { TeamDialog, type TeamProps } from './team/OpenTeam';
import '../styles/activities.css';

const LifeActivities = lazyOf(() => import('./LifeActivities').then((m) => m.LifeActivities));
const SocialActivities = lazyOf(() => import('./SocialActivities').then((m) => m.SocialActivities));
const Swatches = lazyOf(() => import('./BuildRooms').then((m) => m.Swatches));
const RoomPreview = lazyOf(() => import('./BuildRooms').then((m) => m.RoomPreview));

const groups = [
  {
    title: 'เพื่อน',
    icon: 'invite',
    tint: 'peach',
    items: [
      ['quick', 'ชวนตั้งวง', 'friends', 'ชวนเพื่อนที่ออนไลน์เข้าวงเกม'],
      ['poll', 'โหวต', 'poll', 'ตั้งโหวตและเลือกเวลาว่าง'],
      ['gifts', 'ของฝาก', 'gift', 'ฝากของให้เพื่อนหรือทั้งบ้าน'],
      ['missions', 'ภารกิจ', 'target', 'ทำภารกิจ ปลดล็อกฉากใหม่'],
      ['photos', 'ถ่ายรูปหมู่', 'photo', 'ถ่ายรูปหมู่ลงอัลบั้มบ้าน'],
      ['catchup', 'เรื่องที่พลาด', 'clock', 'ดูสิ่งที่พลาดตั้งแต่ครั้งก่อน'],
      ['capsules', 'แคปซูลเวลา', 'timer', 'ฝากข้อความไว้เปิดตามเวลา'],
    ],
  },
  {
    title: 'ออฟฟิศ',
    icon: 'desk',
    tint: 'sky',
    items: [
      ['team', 'พื้นที่ทีม', 'meet', 'ห้องประชุมและงานของทีม'],
      ['dashboard', 'งานของฉัน', 'check', 'รวมงานบอร์ด โครงการ งานรายวัน และนัดประชุม'],
      ['cowork', 'ทำงานด้วยกัน', 'timer', 'จับเวลาทำงานและพักด้วยกัน'],
      ['help', 'ขอความช่วยเหลือ', 'help', 'ติดป้ายเหนือหัวให้เพื่อนช่วย'],
      ['booking', 'จองห้อง', 'calendar', 'จองห้องประชุมตามเวลา'],
      ['stage', 'เวทีสัมมนา', 'live', 'เปิดเวทีสัมมนาในห้องประชุม'],
    ],
  },
  {
    title: 'บ้าน',
    icon: 'house',
    tint: 'mint',
    items: [
      ['room', 'แต่งห้องของฉัน', 'brush', 'เลือกห้องส่วนตัว แต่งพื้นผนัง'],
      ['levels', 'ลิฟต์และบันได', 'swap', 'ไปชั้นอื่นของบ้าน'],
      ['pet', 'สัตว์เลี้ยง', 'paw', 'ให้อาหารและเล่นกับน้องด่าง'],
      ['garden', 'สวน', 'leaf', 'ปลูก รดน้ำ เก็บผักเข้าตู้เย็น'],
      ['weather', 'อากาศ', 'sun', 'เปลี่ยนอากาศทั้งบ้าน'],
      ['seasons', 'ปฏิทินเทศกาล', 'calendar', 'ดูปฏิทินและเล่นเทศกาลด้วยกัน'],
      ['festival', 'เทศกาล', 'star', 'กิจกรรมด่วนตามเทศกาล'],
      ['furniture', 'ของใช้', 'coffee', 'ใช้ตู้เย็น กาแฟ และของในบ้าน'],
      ['wardrobe', 'ตู้เสื้อผ้า', 'shirt', 'เก็บและสวมชุดได้ 5 ชุด'],
    ],
  },
] as const;

type Props = {
  house: HouseSession;
  members: Member[];
  zone: string;
  tab: string;
  close: () => void;
  openTab: (tab: string) => void;
  openCard?: (board: number, card: number) => void;
  enterTable: (table: string) => void;
  talk: (sid: number) => void;
  enter: (zone: string) => void;
  travel: (id: string) => void;
  furnish: (room: string) => void;
};

function FinishRoom({ house, room, furnish }: { house: HouseSession; room: Room; furnish: Props['furnish'] }) {
  const [floor, setFloor] = useState(room.floor);
  const [wall, setWall] = useState(room.wall);
  const { id, x, y, w, h } = room;
  return (
    <section class="my-room">
      <h3>{plateText(room)}</h3>
      <RoomPreview floor={floor} wall={wall} />
      <Swatches label="พื้น" kind="floor" value={floor} onPick={setFloor} />
      <Swatches label="ผนัง" kind="wall" value={wall} onPick={setWall} />
      <button
        type="button"
        class="btn primary"
        disabled={room.floor === floor && room.wall === wall}
        onClick={() => house.send({ t: 'room.edit', id, x, y, w, h, floor, wall })}
      >
        บันทึกพื้นและผนัง
      </button>{' '}
      <button type="button" class="btn" onClick={() => furnish(roomZone(id))}>
        จัดเฟอร์นิเจอร์ในห้อง
      </button>
    </section>
  );
}

function MyRoom({ house, furnish }: Props) {
  const rooms = house.layout.value.rooms.filter((r) => r.priv);
  const mine = rooms.find((r) => r.owner === house.uid);
  if (mine) return <FinishRoom key={mine.id} house={house} room={mine} furnish={furnish} />;
  const available = rooms.filter((r) => !r.owner);
  return (
    <section class="my-room">
      <h3>เลือกห้องส่วนตัว</h3>
      {available.length ? (
        available.map((r) => (
          <button
            key={r.id}
            type="button"
            class="btn"
            onClick={() => house.send({ t: 'room.own', id: r.id, op: 'claim' })}
          >
            รับห้อง {r.name || r.id}
          </button>
        ))
      ) : (
        <p>ยังไม่มีห้องว่าง ขอให้ผู้ดูแลเพิ่มห้องส่วนตัวที่ “สร้างห้อง”</p>
      )}
    </section>
  );
}

export function Activities(props: Props) {
  const { tab, close, openTab, house, travel, zone } = props;
  // `grid` remembers which category's cards to show. It only applies to the activity it was made on,
  // so any other way of opening an activity (a deep link, a button inside a pane) lands on the pane.
  const [grid, setGrid] = useState<{ cat: number; tab: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const left = useRef<string | null>(null);
  const category = Math.max(
    0,
    groups.findIndex((g) => g.items.some(([id]) => id === tab)),
  );
  const showGrid = tab === 'catalog' || grid?.tab === tab;
  const wasGrid = useRef(showGrid);
  useLayoutEffect(() => {
    if (wasGrid.current === showGrid) return;
    wasGrid.current = showGrid;
    if (showGrid) root.current?.querySelector<HTMLElement>(`[data-act="${left.current}"]`)?.focus();
    else back.current?.focus();
  }, [showGrid]);
  // The project lamp opens its dashboard, the calendar one of its tools. Inbox links also identify one task in the room.
  const project = /^team:(meet|rm[1-9]\d*)(?::([^:]+)|\/(calendar|content|leave|trello))?$/.exec(tab);
  if (tab === 'team' || project)
    return (
      <TeamDialog
        house={house}
        members={props.members}
        zone={project?.[1] ?? zone}
        initial={project ? ((project[3] as TeamProps['initial']) ?? (project[2] ? 'work' : 'dashboard')) : undefined}
        task={project?.[2]}
        close={close}
        talk={(sid) => {
          close();
          props.talk(sid);
        }}
        enter={(id) => {
          close();
          props.enter(id);
        }}
      />
    );
  const cat = grid?.tab === tab ? grid.cat : category;
  const news = new Map(socialNews(house).map((n) => [n.tab, n.count]));
  const active = groups[category]!.items.find(([id]) => id === tab);
  return (
    <Modal panel open onClose={close} title="กิจกรรมในบ้าน" icon="house">
      <div class="activity-body" ref={root}>
        {showGrid ? (
          <>
            <div class="act-seg" role="tablist" aria-label="หมวดกิจกรรม">
              {groups.map((g, i) => (
                <button
                  type="button"
                  role="tab"
                  key={g.title}
                  aria-selected={i === cat}
                  tabIndex={i === cat ? 0 : -1}
                  onClick={() => setGrid({ cat: i, tab })}
                >
                  <Icon name={g.icon} />
                  <span>{g.title}</span>
                  <em>{g.items.length}</em>
                </button>
              ))}
            </div>
            <div class="act-cards" role="tabpanel" aria-label={groups[cat]!.title}>
              {groups[cat]!.items.map(([id, label, icon, text]) => {
                const count = news.get(id) ?? 0;
                return (
                  <button
                    type="button"
                    class="act-card"
                    key={id}
                    data-act={id}
                    aria-label={count ? `${label} ใหม่ ${count}` : label}
                    aria-describedby={`act-d-${id}`}
                    onClick={() => {
                      setGrid(null);
                      openTab(id);
                    }}
                  >
                    <span class={`act-ico tint-${groups[cat]!.tint}`}>
                      <Icon name={icon} />
                    </span>
                    <span class="act-text">
                      <b>{label}</b>
                      <small id={`act-d-${id}`}>{text}</small>
                    </span>
                    {count > 0 && (
                      <span class="act-badge" aria-hidden="true">
                        {count > 99 ? '99+' : count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div class="act-crumb">
              <button
                type="button"
                class="act-back"
                ref={back}
                onClick={() => {
                  left.current = tab;
                  setGrid({ cat: category, tab });
                }}
              >
                <Icon name="back" />
                กลับ
              </button>
              <h3>{active?.[1]}</h3>
            </div>
            <div class="activity-pane" key={tab}>
              {tab === 'room' ? (
                <MyRoom {...props} />
              ) : tab === 'levels' ? (
                <section class="my-room">
                  <h3>ลิฟต์ประจำบ้าน</h3>
                  <p>เลือกชั้นที่จะไปในแผนที่ 2D เสียงสนทนาแยกตามชั้น</p>
                  {Object.entries(FLOOR_NAMES).map(([id, name]) => (
                    <button type="button" class="btn" key={id} disabled={id === zone} onClick={() => travel(id)}>
                      {name} · {house.roster.value.filter((p) => p.zone === id).length} คน
                    </button>
                  ))}
                  <button type="button" class="btn" onClick={() => travel('ground')}>
                    ชั้น 1 · บ้านหลัก
                  </button>
                </section>
              ) : category === 0 ? (
                <SocialActivities {...props} />
              ) : category === 1 ? (
                <OfficeActivities {...props} />
              ) : (
                <LifeActivities {...props} />
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
