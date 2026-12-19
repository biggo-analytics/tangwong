import { type Member, plateText, type Room, roomZone } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { FLOOR_NAMES } from '../world/levels';
import { Modal } from './common';
import { OfficeActivities } from './OfficeActivities';
import { TeamDialog } from './team/OpenTeam';
import '../styles/activities.css';

const LifeActivities = lazyOf(() => import('./LifeActivities').then((m) => m.LifeActivities));
const SocialActivities = lazyOf(() => import('./SocialActivities').then((m) => m.SocialActivities));
const Swatches = lazyOf(() => import('./BuildRooms').then((m) => m.Swatches));
const RoomPreview = lazyOf(() => import('./BuildRooms').then((m) => m.RoomPreview));

const groups = [
  [
    'เพื่อน',
    ['quick', 'ชวนตั้งวง'],
    ['poll', 'โหวตเวลานัด'],
    ['gifts', 'ของฝาก'],
    ['missions', 'ภารกิจ'],
    ['photos', 'ถ่ายรูปหมู่'],
    ['catchup', 'เรื่องที่พลาด'],
    ['capsules', 'แคปซูลเวลา'],
  ],
  [
    'ออฟฟิศ',
    ['team', 'พื้นที่ทีม'],
    ['dashboard', 'งานของฉัน'],
    ['cowork', 'ทำงานด้วยกัน'],
    ['help', 'ขอความช่วยเหลือ'],
    ['booking', 'จองห้อง'],
    ['stage', 'เวทีสัมมนา'],
  ],
  [
    'บ้าน',
    ['room', 'แต่งห้องของฉัน'],
    ['levels', 'ลิฟต์และบันได'],
    ['pet', 'สัตว์เลี้ยง'],
    ['garden', 'สวน'],
    ['weather', 'อากาศ'],
    ['seasons', 'ปฏิทินเทศกาล'],
    ['festival', 'เทศกาล'],
    ['furniture', 'ของใช้'],
    ['wardrobe', 'ตู้เสื้อผ้า'],
  ],
] as const;

type Props = {
  house: HouseSession;
  members: Member[];
  zone: string;
  tab: string;
  close: () => void;
  openTab: (tab: string) => void;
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
        <p>ยังไม่มีห้องว่าง ให้ผู้ดูแลเพิ่มห้องส่วนตัวจากเมนูสร้างห้อง</p>
      )}
    </section>
  );
}

export function Activities(props: Props) {
  const { tab, close, openTab, house, travel, zone } = props;
  if (tab === 'team')
    return (
      <TeamDialog
        house={house}
        members={props.members}
        zone={zone}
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
  const category = groups.findIndex(([, ...items]) => items.some(([id]) => id === tab));
  return (
    <Modal open onClose={close} title="กิจกรรมในบ้าน" icon="house">
      <div class="activity-grid">
        <nav aria-label="เลือกกิจกรรม">
          {groups.map(([title, ...items]) => (
            <section key={title}>
              <h3>{title}</h3>
              {items.map(([id, label]) => (
                <button type="button" key={id} aria-pressed={tab === id} onClick={() => openTab(id)}>
                  {label}
                </button>
              ))}
            </section>
          ))}
        </nav>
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
      </div>
    </Modal>
  );
}
