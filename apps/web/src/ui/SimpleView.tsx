import type { PeerInfo } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { CAN_SHARE_SCREEN, type LocalMedia } from '../lib/media';
import { groupByRoom, ROOM_FACES, ROOM_NAMES } from '../lib/room-people';
import type { Mesh } from '../lib/rtc';
import { me } from '../lib/store';
import { STATUS_TEXT } from '../world/engine';
import { whoHearsMe } from '../world/hearing';
import { ensurePerson } from '../world/people';
import { CameraSwitch } from './CameraSwitch';
import { Icon, OffMark, Portrait, Video } from './common';
import { useFullscreen } from './fullscreen';
import { LeaveConfirm } from './LeaveConfirm';
import { PersonVolume, PersonVolumeTag } from './PersonVolume';
import '../styles/simple.css';

type Room = { id: string; name: string; locked: boolean; meeting: boolean; voice: string };

interface SimpleProps {
  title: string;
  /** The 2D / simple / 3D picker, kept next to the title like the chip at the top left of the map. */
  picker: ComponentChildren;
  /** Buttons on the right of the header. */
  switcher: ComponentChildren;
  house: HouseSession;
  /** What is off today, over the lists. */
  off: ComponentChildren;
  media: LocalMedia;
  mesh: Mesh;
  rooms: Room[];
  here: string;
  roomOf: (zone: string) => string;
  near: number[];
  go: (id: string) => void;
  talk: (sid: number) => void;
  pair: number;
  asking: number;
  leaveTalk: () => void;
  leaveRoom: () => void;
  inGroup: boolean;
  inCall: boolean;
  muted: boolean;
  unmute: () => void;
}

const roomIcon = (r: Room) => {
  if (r.locked) return 'lock';
  if (r.meeting) return 'meet';
  if (r.id === 'whisper') return 'chat';
  if (r.id === 'yard') return 'sun';
  return r.id === 'under' ? 'house' : 'knock';
};

function Person({ house, peer, room, mesh }: { house: HouseSession; peer: PeerInfo; room?: string; mesh: Mesh }) {
  const talking = peer.mic && mesh.speaking.value.has(peer.sid);
  return (
    <>
      <Portrait pid={ensurePerson(peer.uid, peer.name, peer.look)} class={talking ? 'simple-speaking' : ''} />
      <span class="simple-detail">
        <b>
          {peer.name}
          <PersonVolumeTag uid={peer.uid} />
        </b>
        <small>
          <OffMark house={house} uid={peer.uid} />
          {talking ? 'กำลังพูด' : peer.pair ? 'กำลังคุยส่วนตัว' : peer.call ? 'อยู่ในคอล' : STATUS_TEXT[peer.status]}
          {room && ` · ${room}`}
        </small>
      </span>
    </>
  );
}

/** Both lists stay open side by side when there is room. On a phone each has its own scroll position. */
function Directory(p: SimpleProps) {
  const [people, setPeople] = useState(false);
  const [volFor, setVolFor] = useState<string | null>(null);
  const roster = p.house.roster.value;
  const self = me.value;
  const inRoom = groupByRoom(
    roster,
    p.roomOf,
    p.here,
    self ? { uid: self.uid, name: self.name, look: self.look } : null,
  );
  const busy = !!(p.pair || p.asking || p.inGroup || p.inCall) || p.house.status.value !== 'open';
  const roomsTitle = (
    <>
      <Icon name="list" />
      ห้อง <span>{p.rooms.length}</span>
    </>
  );
  const peopleTitle = (
    <>
      <Icon name="friends" />
      คนออนไลน์ <span>{roster.length}</span>
    </>
  );
  return (
    <div class="simple-directory">
      {p.off}
      <div class="simple-tabs">
        <button type="button" aria-label="ห้อง" aria-pressed={!people} onClick={() => setPeople(false)}>
          {roomsTitle}
        </button>
        <button type="button" aria-label="คนออนไลน์" aria-pressed={people} onClick={() => setPeople(true)}>
          {peopleTitle}
        </button>
      </div>
      <div class="simple-lists">
        <section aria-label="ห้อง" class={people ? 'simple-away' : ''}>
          <h2>{roomsTitle}</h2>
          {p.rooms.map((room) => {
            const here = p.here === room.id;
            const who = inRoom.get(room.id) ?? [];
            const count = who.length;
            const icon = roomIcon(room);
            return (
              <button
                type="button"
                key={room.id}
                data-zone={room.id}
                class="simple-room"
                aria-current={here ? 'location' : undefined}
                disabled={busy || here}
                onClick={() => p.go(room.id)}
              >
                <span class="simple-symbol" data-icon={icon}>
                  <Icon name={icon} />
                </span>
                <span class="simple-detail">
                  <b>{room.name}</b>
                  <small>
                    {room.locked && 'ล็อกแล้ว · '}
                    {count ? `${count} คน` : 'ว่าง'}
                    {room.voice && ` · ${room.voice}`}
                  </small>
                  {count > 0 && (
                    <span class="simple-who">
                      <span class="simple-faces" aria-hidden="true">
                        {who.slice(0, ROOM_FACES).map((o) => (
                          <Portrait
                            key={o.sid ?? o.uid}
                            pid={ensurePerson(o.uid, o.name, o.look)}
                            class={
                              o.sid !== undefined && o.mic && p.mesh.speaking.value.has(o.sid) ? 'simple-speaking' : ''
                            }
                          />
                        ))}
                        {count > ROOM_FACES && <i>+{count - ROOM_FACES}</i>}
                      </span>
                      <span class="simple-names">
                        {who
                          .slice(0, ROOM_NAMES)
                          .map((o) => o.name)
                          .join(', ')}
                        {count > ROOM_NAMES && ' …'}
                      </span>
                    </span>
                  )}
                </span>
                {here ? <strong>อยู่ที่นี่</strong> : <Icon name="down" />}
              </button>
            );
          })}
        </section>
        <section aria-label="คนออนไลน์" class={people ? '' : 'simple-away'}>
          <h2>{peopleTitle}</h2>
          {!roster.length && (
            <p class="simple-empty">
              <Icon name="friends" />
              ยังไม่มีคนอื่นออนไลน์
            </p>
          )}
          {roster.map((peer) => (
            <div class="simple-person-row" key={peer.sid}>
              <div class="simple-person-main">
                <button
                  type="button"
                  class="simple-person"
                  aria-label={`ชวน ${peer.name} คุยส่วนตัว`}
                  disabled={busy}
                  onClick={() => p.talk(peer.sid)}
                >
                  <Person
                    house={p.house}
                    peer={peer}
                    room={p.rooms.find((r) => r.id === p.roomOf(peer.zone))?.name}
                    mesh={p.mesh}
                  />
                  <strong>
                    <Icon name="phone" />
                    {p.pair === peer.sid ? 'ในสาย' : p.asking === peer.sid ? 'รอตอบ' : 'ชวนคุย'}
                  </strong>
                </button>
                {peer.uid !== p.house.uid && (
                  <button
                    type="button"
                    class="simple-vol"
                    aria-label={`ความดังเสียงของ ${peer.name}`}
                    aria-expanded={volFor === peer.uid}
                    onClick={() => setVolFor(volFor === peer.uid ? null : peer.uid)}
                  >
                    <Icon name="speaker" />
                  </button>
                )}
              </div>
              {volFor === peer.uid && <PersonVolume uid={peer.uid} name={peer.name} />}
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

/** Muted previews only. The existing voice session plays all audio. */
function Preview({
  stream,
  title,
  screen,
  mine,
}: {
  stream: MediaStream;
  title: string;
  screen?: boolean;
  mine?: boolean;
}) {
  const fs = useFullscreen();
  return (
    <section ref={fs.ref} class={`${screen ? 'simple-screen' : 'simple-camera'}${fs.full ? ' simple-full' : ''}`}>
      <Video stream={stream} class={mine && !screen ? 'mirror' : ''} />
      <button type="button" aria-label={`${fs.full ? 'ออกจากเต็มจอ' : 'เต็มจอ'} ${title}`} onClick={fs.toggle}>
        <span>{title}</span>
        <Icon name={fs.full ? 'minimize' : 'maximize'} />
      </button>
    </section>
  );
}

function Cameras({ audience, media, mesh }: { audience: PeerInfo[]; media: LocalMedia; mesh: Mesh }) {
  const remote = mesh.remote.value;
  const ownScreen = media.share.value && media.screenStream.value;
  const ownCamera = media.cam.value && media.camStream.value;
  const screens = [];
  const cameras = [];
  for (const peer of audience) {
    const tracks = remote.get(peer.sid);
    if (peer.share && tracks?.screen)
      screens.push(<Preview key={`s${peer.sid}`} title={`จอของ ${peer.name}`} stream={tracks.screen} screen />);
    if (peer.cam && tracks?.cam) cameras.push(<Preview key={`c${peer.sid}`} title={peer.name} stream={tracks.cam} />);
  }
  if (ownScreen) screens.push(<Preview key="screen" title="คุณกำลังแชร์จอ" stream={ownScreen} screen mine />);
  if (ownCamera) cameras.push(<Preview key="camera" title="คุณ" stream={ownCamera} mine />);
  if (!screens.length && !cameras.length) return null;
  return (
    <div class="simple-media">
      {screens}
      {cameras}
    </div>
  );
}

function Controls({ media, waiting }: { media: LocalMedia; waiting: boolean }) {
  const mic = media.mic.value;
  const cam = media.cam.value;
  const share = media.share.value;
  // A pending invitation still uses the room's audience. Do not start a new broadcast while waiting.
  return (
    <div class="simple-controls">
      <button
        type="button"
        aria-label="ไมค์"
        aria-pressed={mic}
        disabled={waiting && !mic}
        onClick={() => void media.setMic(!mic)}
      >
        <Icon name={mic ? 'mic' : 'micOff'} />
        {mic ? 'ปิดไมค์' : 'เปิดไมค์'}
      </button>
      <button
        type="button"
        aria-label="กล้อง"
        aria-pressed={cam}
        disabled={waiting && !cam}
        onClick={() => void media.setCam(!cam)}
      >
        <Icon name={cam ? 'cam' : 'camOff'} />
        {cam ? 'ปิดกล้อง' : 'เปิดกล้อง'}
      </button>
      <CameraSwitch media={media} class="campick-btn" label />
      {CAN_SHARE_SCREEN && (
        <button
          type="button"
          aria-label="แชร์จอ"
          aria-pressed={share}
          disabled={waiting && !share}
          onClick={() => void media.setShare(!share)}
        >
          <Icon name="screen" />
          {share ? 'หยุดแชร์' : 'แชร์จอ'}
        </button>
      )}
    </div>
  );
}

/** Direct calls take precedence even if the house call is still open underneath. */
function conversation(p: SimpleProps) {
  if (p.pair || p.asking) {
    const partner = p.house.roster.value.find((e) => e.sid === (p.pair || p.asking))?.name ?? 'เพื่อน';
    return p.pair
      ? { title: `คุยส่วนตัวกับ ${partner}`, leave: 'วางสาย', icon: 'phoneOff', end: p.leaveTalk }
      : { title: `กำลังชวน ${partner}…`, leave: 'ยกเลิก', icon: 'close', end: p.leaveTalk };
  }
  if (p.inGroup) return { title: 'คุยกลุ่ม', leave: 'ออกจากกลุ่ม', icon: 'phoneOff', end: p.leaveRoom };
  if (p.inCall) return { title: 'คอลทั้งบ้าน', leave: 'ออกจากคอล', icon: 'phoneOff', end: p.leaveRoom };
  const room = p.rooms.find((r) => r.id === p.here);
  const leave = p.here !== 'under' && p.here !== 'yard' ? 'ออกจากห้อง' : '';
  return { title: room?.name, leave, icon: 'door', end: p.leaveRoom };
}

export function SimpleView(p: SimpleProps) {
  const { media, house, pair, asking, inGroup, inCall } = p;
  const [leaving, setLeaving] = useState(false);
  const { title, leave, icon, end } = conversation(p);
  // The world's next voice pass may still be pending when a person accepts a direct call.
  const audience = pair
    ? house.roster.value.filter((peer) => peer.sid === pair && peer.pair === house.sid.value)
    : whoHearsMe(house.roster.value, p.near, inCall && !inGroup);
  const listeners = audience.map((peer) => peer.name).join(', ');
  const muted = p.muted && !pair && !inGroup;
  const ptt = media.pushToTalk.value;
  const info = pair ? 'ได้ยินกันแค่สองคน' : listeners ? `คุยได้กับ ${listeners}` : 'ยังไม่มีคนอื่นในวง';
  return (
    <div class="simple-view">
      <header class="simple-head">
        <button
          type="button"
          aria-label="ออกจากบ้าน"
          title="ออกจากบ้าน"
          aria-haspopup="dialog"
          onClick={() => setLeaving(true)}
        >
          <Icon name="door" />
        </button>
        <h1>{p.title}</h1>
        {p.picker}
        <span class="simple-head-end">{p.switcher}</span>
      </header>
      <div class="simple-body">
        <Cameras audience={audience} media={media} mesh={p.mesh} />
        <Directory {...p} />
      </div>
      <footer class="simple-foot">
        {(muted || ptt) && (
          <div class="simple-notices">
            {muted && (
              <button type="button" class="simple-notice" onClick={p.unmute}>
                <Icon name="speakerOff" />
                ปิดเสียงคนอื่นอยู่ <b>เปิดเสียง</b>
              </button>
            )}
            {ptt && (
              <button type="button" class="simple-notice" onClick={() => media.setPushToTalk(false)}>
                กด Space ค้างเพื่อพูด <b>ใช้ไมค์ปกติ</b>
              </button>
            )}
          </div>
        )}
        <div class="simple-now">
          <span class="simple-symbol">
            <Icon name={pair || asking || inCall || inGroup ? 'phone' : 'pin'} />
          </span>
          <span class="simple-detail" role="status">
            <b>{title}</b>
            <small title={info}>{info}</small>
          </span>
          {leave && (
            <button type="button" class="simple-leave" onClick={end}>
              <Icon name={icon} />
              {leave}
            </button>
          )}
        </div>
        <Controls media={media} waiting={!!asking || house.status.value !== 'open'} />
      </footer>
      {leaving && <LeaveConfirm onClose={() => setLeaving(false)} />}
    </div>
  );
}
