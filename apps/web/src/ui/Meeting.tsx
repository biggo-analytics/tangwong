import { HELP } from '../lib/manual';
import '../styles/meeting.css';
import {
  currentTurn,
  daysText,
  ITEM_TEXT_MAX,
  type Item,
  type ListName,
  MEET_SEATS,
  MEET_ZONE,
  type MeetChat,
  type MeetView,
  minutesText,
  mmss,
  nextDaily,
  type Summary,
  summaryPeriod,
  summaryText,
  TURN_CHOICES,
  thaiDay,
  UPDATE_TEXT_MAX,
  type Update,
} from '@tangwong/meeting';
import { DEFAULT_LOOK, EMOTES, type Emote, type Member, type PeerInfo } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as A from '../art/art.js';
import { useCoversMusic } from '../lib/cover';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { CAN_SHARE_SCREEN, type LocalMedia } from '../lib/media';
import type { Mesh } from '../lib/rtc';
import { moveInOrder, orderInRoom, toggleInOrder } from '../lib/standup-order';
import { me, toast } from '../lib/store';
import { clock, day, storeGet, storeSet, until } from '../lib/util';
import { useVisibleTick } from '../lib/visible-tick';
import { EMOJI } from '../world/engine';
import { ensurePerson } from '../world/people';
import { type Pen, PenTools, useSketch } from './Board';
import { CallRoute, CallVoice, Video } from './Call';
import { CameraSwitch } from './CameraSwitch';
import { ConfirmButton, HelpButton, Icon, Portrait, useOutsideClose } from './common';
import { DailyWork } from './DailyWork';
import { BoardDiagram, copyText, MeetingTools, Transcript, transcriptText } from './MeetingTools';
import { TaskItems } from './MeetTasks';
import { liveStage, Seminar } from './Seminar';
import { ShareView } from './ShareLazy';
import { StandupSpeech } from './StandupSpeech';
import { OpenTeam } from './team/OpenTeam';

function CopyMinutes({ house, meet, compact }: { house: HouseSession; meet: MeetView | null; compact?: boolean }) {
  const lines = house.transcript.value;
  const label = lines.length ? 'คัดลอกบันทึกประชุมพร้อมบทถอดเสียงที่โหลดแล้ว' : 'คัดลอกบันทึกประชุม';
  const copy = () => {
    if (!meet) return;
    const speech = lines.length ? `\n\nบทถอดเสียงห้องนี้ (เฉพาะส่วนที่โหลดแล้ว)\n${transcriptText(lines)}` : '';
    void copyText(
      minutesText(meet) + speech,
      lines.length ? 'คัดลอกพร้อมบทถอดเสียงแล้ว ตรวจสอบก่อนแชร์ต่อ' : 'คัดลอกบันทึกประชุมแล้ว',
    );
  };
  return (
    <button type="button" class={compact ? 'icon-btn' : 'btn xs ghost'} aria-label={label} title={label} onClick={copy}>
      <Icon name="copy" />
      {!compact && label}
    </button>
  );
}

/** "Daily จ–ศ 09:30 น. · อีก 12 นาที", or null when the house has not set a daily time. */
export function dailyLine(meet: MeetView | null, now = Date.now()): string | null {
  if (!meet) return null;
  const at = nextDaily(meet.settings, now, meet.off);
  if (at === null) return null;
  return `Daily ${daysText(meet.settings.days)} ${meet.settings.daily} น. · ${at <= now ? 'ถึงเวลาแล้ว' : until(at)}`;
}

/** A portrait for anyone who wrote in the meeting room, online or not. */
function pidResolver(house: HouseSession, members: Member[]) {
  return (uid: string, name: string) => {
    const look =
      house.roster.value.find((p) => p.uid === uid)?.look ?? members.find((m) => m.uid === uid)?.look ?? DEFAULT_LOOK;
    return ensurePerson(uid, name, look);
  };
}

/** People standing in the meeting room (once each). */
export function peopleInRoom(house: HouseSession, zone: string = MEET_ZONE): PeerInfo[] {
  const seen = new Set<string>();
  return house.roster.value.filter((p) => p.zone === zone && !seen.has(p.uid) && seen.add(p.uid));
}

/** The meeting room in the side panel: who is inside, the standup, and the way in. */
export type MeetMode = 'online' | 'room';

const DestinationLinks = lazyOf(() => import('./DestinationLinks').then((m) => m.DestinationLinks), null);

export function MeetCard({
  house,
  zone = MEET_ZONE,
  name = 'ห้องประชุม',
  here,
  mode,
  staff,
  onEnter,
  onLock,
  onKnock,
  join,
  children,
}: {
  house: HouseSession;
  /** The meeting room this card is for: the built-in one ("meet") or a built room's zone (rm<id>). */
  zone?: string;
  /** The room's name (a built room can be renamed). */
  name?: string;
  here: boolean;
  mode: MeetMode;
  staff: boolean;
  onEnter: (mode: MeetMode) => void;
  onLock: (on: boolean) => void;
  onKnock: () => void;
  /** Show the way in as buttons on the card (the ประชุม panel), not only in the ⋯ menu. */
  join?: boolean;
  /** The people rows, shown inside the frame. */
  children?: ComponentChildren;
}) {
  const meet = house.viewOf(zone);
  const locked = meet?.locked ?? null;
  // locked and I am outside without a pass: knock (staff may open it instead)
  const shut = !!locked && !here && !house.hasMeetPass(zone);
  const self = me.value!;
  const others = peopleInRoom(house, zone).filter((p) => p.uid !== self.uid);
  const inside: Pick<PeerInfo, 'sid' | 'uid' | 'name' | 'look'>[] = here
    ? [{ sid: house.sid.value, uid: self.uid, name: self.name, look: self.look }, ...others]
    : others;
  const st = meet?.standup ?? null;
  const daily = dailyLine(meet);
  const seminar = liveStage(house, zone);
  const now = house.serverNow();
  const booking = house.office.value.bookings.find((b) => b.zone === zone && b.end > now);
  const { who, tag, line } = house.off.value;
  useVisibleTick(daily || booking || seminar ? 30_000 : null);
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLElement>(null);
  useOutsideClose(menu, () => setMenu(false), box);
  /** One item of the ⋯ menu; picking it closes the menu. */
  const item = (label: string, run: () => void, icon?: string, hint?: string) => (
    <button
      type="button"
      class="pm-it"
      role="menuitem"
      title={hint}
      onClick={() => {
        setMenu(false);
        run();
      }}
    >
      {icon && <Icon name={icon} />}
      <span>{label}</span>
    </button>
  );
  return (
    <section ref={box} class="prow shared meetcard" data-meet-card={zone}>
      <div class="prow-t">
        <span class="prow-n">
          <Icon name="meet" />
          <b>{name}</b>
          {tag && (
            <em class={who.size ? 'offm' : 'offm day'} title={line?.join(' · ')}>
              {tag}
            </em>
          )}
        </span>
        <button
          type="button"
          class="rm-more"
          aria-label="เมนูของห้อง"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          <Icon name="more" />
        </button>
      </div>
      <div class="prow-d">
        {seminar
          ? 'กำลังสัมมนา'
          : st
            ? 'กำลังสแตนด์อัป'
            : inside.length
              ? 'มีคนประชุม'
              : booking && booking.start <= now
                ? 'จองแล้ว'
                : 'ว่าง'}{' '}
        · {inside.length > MEET_SEATS ? `${inside.length} คน` : `${inside.length}/${MEET_SEATS}`}
      </div>
      {locked && (
        <p class="mc-lock" data-meet-locked="1" data-meet-zone={zone}>
          <Icon name="lock" />
          ล็อกอยู่ · {here ? 'คนข้างนอกต้องเคาะก่อนเข้า' : shut ? 'เคาะประตูเพื่อขอเข้า' : 'คุณเข้าได้แล้ว'}
        </p>
      )}
      {st && (
        <p class="mc-daily">
          Daily standup · ตาพูดคนที่ {Math.min(st.at + 1, st.order.length)}/{st.order.length}
        </p>
      )}
      {inside.length > 0 && !children && (
        <ul class="mc-people" aria-label="คนในห้องประชุม">
          {inside.slice(0, 6).map((p) => (
            <li key={p.sid} title={p.name}>
              <Portrait pid={ensurePerson(p.uid, p.name, p.look)} />
            </li>
          ))}
          {inside.length > 6 && <li class="more">+{inside.length - 6}</li>}
        </ul>
      )}
      {seminar && (
        <p class="mc-daily">
          {seminar.title} · {seminar.name}
        </p>
      )}
      {booking && (
        <p class="mc-daily">
          {booking.start <= now ? `จองถึง ${clock(booking.end)}` : `${day(booking.start)} ${clock(booking.start)}`} น. ·{' '}
          {booking.title}
        </p>
      )}
      {daily && <p class="mc-daily">{daily}</p>}
      {children}
      {join && (
        <div class="mc-join">
          {shut ? (
            <button type="button" class="btn sm" data-meet-join onClick={onKnock}>
              <Icon name="knock" />
              เคาะประตู
            </button>
          ) : (
            (['online', 'room'] as const).map((way) => (
              <button
                type="button"
                key={way}
                class={`btn sm${way === mode ? ' primary' : ''}`}
                data-meet-join={way === mode || undefined}
                onClick={() => onEnter(way)}
              >
                {way === 'online' ? 'ประชุมออนไลน์' : 'นั่งในห้อง'}
              </button>
            ))
          )}
        </div>
      )}
      {join && <DestinationLinks house={house} target={{ meet: zone }} />}
      {menu && (
        <div class="prow-menu" role="menu">
          {here ? (
            <>
              {item(mode === 'online' ? 'ดูในห้อง' : 'ประชุมออนไลน์', () => onEnter(mode === 'online' ? 'room' : 'online'))}
              {item(
                locked ? 'ปลดล็อก' : 'ล็อก',
                () => onLock(!locked),
                locked ? 'unlock' : 'lock',
                locked ? undefined : 'คนข้างนอกต้องเคาะก่อนเข้า',
              )}
            </>
          ) : shut ? (
            <>
              {item('เคาะประตู', onKnock, 'knock')}
              {staff && item('ปลดล็อก', () => onLock(false), 'unlock')}
            </>
          ) : (
            <>
              {item('นั่งในห้อง', () => onEnter('room'), undefined, 'นั่งทำงานด้วยกันบนแผนที่')}
              {item('ประชุมออนไลน์', () => onEnter('online'), undefined, 'เปิดหน้าประชุมเต็มจอ')}
            </>
          )}
        </div>
      )}
    </section>
  );
}

type Stage = 'video' | 'board';
type TurnSecs = (typeof TURN_CHOICES)[number];
const asTurn = (n: number): TurnSecs => ((TURN_CHOICES as readonly number[]).includes(n) ? (n as TurnSecs) : 90);
export type MeetTab = 'standup' | 'chat' | 'agenda' | 'todo' | 'stage' | 'screen';

interface Reaction {
  id: number;
  sid: number;
  e: Emote;
}

/**
 * The meeting room (ห้องประชุม): everyone at the table talks together and only hears each other. Cameras,
 * shared screens and the meeting whiteboard on the stage; the daily standup, agenda and action items beside it.
 */
export function MeetingRoom(props: {
  house: HouseSession;
  media: LocalMedia;
  mesh: Mesh;
  unmute?: () => void;
  members: Member[];
  tab: MeetTab;
  onTab: (t: MeetTab) => void;
  onMode: (m: MeetMode) => void;
  onLock: (on: boolean) => void;
  onLeave: () => void;
  onOpenCard?: (board: number, card: number) => void;
}) {
  const { house, media, mesh } = props;
  useCoversMusic();
  const self = me.value!;
  const meet = house.viewOf(house.meetAt.value);
  const [stage, setStage] = useState<Stage>('video');
  const seminar = liveStage(house, house.meetAt.value);
  const audience = !!seminar && seminar.uid !== self.uid;
  const [pinned, setPinned] = useState<number | null>(null);

  const [screenOf, setScreenOf] = useState<number | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [t0] = useState(Date.now());
  useVisibleTick(1000);

  useEffect(() => {
    mesh.resumeAudio();
  }, []);
  useEffect(() => {
    let id = 0;
    house.onEmote = (sid, e) => {
      const r = { id: ++id, sid, e };
      setReactions((l) => [...l.slice(-12), r]);
      setTimeout(() => setReactions((l) => l.filter((x) => x !== r)), 2600);
    };
    return () => {
      house.onEmote = undefined;
    };
  }, []);

  const mySid = house.sid.value;
  const inRoom = peopleInRoom(house, house.meetAt.value).filter((p) => p.uid !== self.uid);
  const presenter = inRoom.find((p) => p.uid === seminar?.uid);
  const focusSid = seminar ? (audience ? (presenter?.sid ?? null) : mySid) : pinned;
  const remote = mesh.remote.value;
  useEffect(() => {
    mesh.sfu.pin(focusSid);
    return () => mesh.sfu.pin(null);
  }, [mesh, focusSid]);
  const speaking = mesh.speaking.value;
  const hands = meet?.hands ?? [];
  const myHand = hands.some((h) => h.uid === self.uid);
  const turn = meet ? currentTurn(meet) : null;
  const sharers = inRoom.filter((p) => (!seminar || p.uid === seminar.uid) && p.share && remote.get(p.sid)?.screen);
  const shownScreen = sharers.find((p) => p.sid === screenOf) ?? sharers[0] ?? null;
  const pinnedPeer = pinned !== null && pinned !== mySid ? inRoom.find((p) => p.sid === pinned) : null;
  const pinnedMe = pinned === mySid;
  const secs = Math.floor((Date.now() - t0) / 1000);
  let spot: {
    label: string;
    stream: MediaStream | null;
    mirror?: boolean;
    screen?: { sid: number; mine: boolean };
  } | null = null;
  if (seminar && !shownScreen && (audience || !media.share.value)) {
    spot = {
      label: `${seminar.title} · ${seminar.name}`,
      stream: audience ? ((presenter && remote.get(presenter.sid)?.cam) ?? null) : media.camStream.value,
      mirror: !audience,
    };
  } else if (!seminar && pinnedPeer) spot = { label: pinnedPeer.name, stream: remote.get(pinnedPeer.sid)?.cam ?? null };
  else if (!seminar && pinnedMe) spot = { label: 'คุณ', stream: media.camStream.value, mirror: true };
  else if (shownScreen)
    spot = {
      label: `จอของ ${shownScreen.name}`,
      stream: remote.get(shownScreen.sid)?.screen ?? null,
      screen: { sid: shownScreen.sid, mine: false },
    };
  else if (media.share.value)
    spot = { label: 'คุณกำลังแชร์จอ', stream: media.screenStream.value, screen: { sid: mySid, mine: true } };

  const tile = (p: PeerInfo | null) => {
    const sid = p ? p.sid : mySid;
    const uid = p ? p.uid : self.uid;
    const name = p ? p.name : 'คุณ';
    const pid = p ? ensurePerson(p.uid, p.name, p.look) : ensurePerson(self.uid, self.name, self.look);
    const cam = p ? (p.cam ? (remote.get(p.sid)?.cam ?? null) : null) : media.cam.value ? media.camStream.value : null;
    const mic = p ? p.mic : media.transmitting.value;
    const talking = mic && (p ? speaking.has(p.sid) : media.loud.value);
    const hand = hands.findIndex((h) => h.uid === uid);
    const onTurn = turn?.uid === uid;
    const r = p ? remote.get(p.sid) : null;
    return (
      <button
        type="button"
        key={sid}
        class={`vt${talking ? ' speaking' : ''}${onTurn ? ' onturn' : ''}${cam ? ' camvid' : ''}`}
        aria-label={`${name}${hand >= 0 ? ' ยกมือ' : ''}${onTurn ? ' กำลังพูดในสแตนด์อัป' : ''} ${seminar ? (seminar.uid === uid ? 'ผู้บรรยาย' : 'ผู้ชม') : '(กดเพื่อขยาย)'}`}
        disabled={!!seminar}
        aria-pressed={focusSid === sid}
        onClick={() => setPinned(pinned === sid ? null : sid)}
      >
        {cam ? <Video stream={cam} class={p ? '' : 'mirror'} /> : <Portrait pid={pid} class="av" />}
        {hand >= 0 && (
          <span class="vhand" title={`ยกมือคนที่ ${hand + 1}`}>
            <Icon name="hand" />
            <i>{hand + 1}</i>
          </span>
        )}
        {onTurn && <span class="vturn">ตาพูด</span>}
        <span class="vnm">
          {!mic && <Icon name="micOff" />}
          {name}
          {r && !r.connected ? ' · กำลังต่อ…' : ''}
        </span>
        {reactions
          .filter((x) => x.sid === sid)
          .map((x) => (
            <span class="vreact" key={x.id} aria-hidden="true">
              {EMOJI[x.e]}
            </span>
          ))}
      </button>
    );
  };

  return (
    <section class="call meet" aria-label="ห้องประชุม">
      <header class="call-head">
        <span class="m-ico">
          <Icon name="meet" />
        </span>
        <div class="ttl">
          <b>{seminar ? `${audience ? 'ผู้ชม' : 'ผู้บรรยาย'} · ${seminar.title}` : 'ห้องประชุม'}</b>
          <span>
            {meet?.locked && 'ล็อกอยู่ · '}
            {inRoom.length + 1} คนในห้อง · {mmss(secs)}
            <CallRoute mesh={mesh} />
            {hands.length > 0 && ` · ยกมือ ${hands.length}`}
          </span>
        </div>
        <span class="norec">
          {house.speechEnabled.value
            ? 'เปิดไมค์แล้วถอดเสียงอัตโนมัติ ยกเว้นระหว่างคอล · คนในห้องอ่านได้'
            : 'ห้องนี้ไม่มีการถอดเสียงอัตโนมัติ'}
        </span>
        <div class="tools">
          <LockButton locked={!!meet?.locked} onLock={props.onLock} />
          <CopyMinutes house={house} meet={meet} compact />
          <ModeSwitch mode="online" onMode={props.onMode} />
          <HelpButton at={HELP.meeting} />
        </div>
      </header>

      <div class="meet-body">
        <div class="meet-main">
          <div class="meet-stagebar" role="tablist" aria-label="จอกลาง">
            <button type="button" role="tab" aria-selected={stage === 'video'} onClick={() => setStage('video')}>
              <Icon name="cam" />
              วิดีโอ
            </button>
            <button type="button" role="tab" aria-selected={stage === 'board'} onClick={() => setStage('board')}>
              <Icon name="pen" />
              ไวท์บอร์ด
            </button>
            {seminar && (
              <button type="button" class="btn sm" onClick={() => props.onTab('stage')}>
                ถามตอบ · {seminar.questions.filter((q) => !q.answer).length}
              </button>
            )}
            {stage === 'video' && sharers.length > 1 && (
              <span class="meet-screens">
                {sharers.map((p) => (
                  <button
                    type="button"
                    key={p.sid}
                    class="btn xs"
                    aria-pressed={shownScreen?.sid === p.sid}
                    onClick={() => {
                      setPinned(null);
                      setScreenOf(p.sid);
                    }}
                  >
                    จอของ {p.name}
                  </button>
                ))}
              </span>
            )}
          </div>
          {stage === 'board' ? (
            <MeetBoard house={house} />
          ) : (
            <div class={`call-body${spot ? ' spot' : ''}`}>
              {spot && (
                <div class="stage">
                  <span class="stag">
                    <i class="rd" />
                    {spot.label}
                  </span>
                  {spot.stream && spot.screen ? (
                    <ShareView
                      house={house}
                      sharer={spot.screen.sid}
                      mine={spot.screen.mine}
                      stream={spot.stream}
                      tools
                    />
                  ) : spot.stream ? (
                    <Video stream={spot.stream} class={spot.mirror ? 'mirror' : ''} />
                  ) : seminar ? (
                    <div class="seminar-speaker">
                      <b>{seminar.name}</b>
                      <p>
                        {audience && !presenter ? 'ผู้บรรยายไม่อยู่ในห้อง' : 'ผู้บรรยาย'} · {seminar.title}
                      </p>
                    </div>
                  ) : (
                    <p class="muted">ยังไม่ได้เปิดกล้อง</p>
                  )}
                  {!seminar && (pinned !== null || screenOf !== null) && (
                    <button
                      type="button"
                      class="btn xs unpin"
                      onClick={() => {
                        setPinned(null);
                        setScreenOf(null);
                      }}
                    >
                      กลับไปดูทุกคน
                    </button>
                  )}
                </div>
              )}
              <div class="vgrid">
                {tile(null)}
                {inRoom.map((p) => tile(p))}
              </div>
              {inRoom.length === 0 && !spot && (
                <p class="meet-empty">ยังไม่มีใครในห้อง ชวนเพื่อนเข้าจากเมนูห้องประชุมหรือเดินเข้าทางประตู</p>
              )}
            </div>
          )}
        </div>

        <MeetPanel
          media={props.media}
          house={house}
          members={props.members}
          inRoom={inRoom}
          tab={props.tab}
          onTab={props.onTab}
          onOpenCard={props.onOpenCard}
          class="meet-side"
        />
      </div>

      <CallVoice media={media} unmute={props.unmute} />
      <footer class="call-bar">
        <button
          type="button"
          class={`cb ${media.mic.value ? '' : 'off'}`}
          aria-label="ไมค์"
          disabled={audience}
          title={audience ? 'ผู้ชมส่งคำถามได้ที่แท็บเวที' : undefined}
          aria-pressed={media.mic.value}
          onClick={() => void media.setMic(!media.mic.value)}
        >
          <Icon name={media.transmitting.value ? 'mic' : 'micOff'} />
          <small>{media.mic.value && media.pushToTalk.value ? 'กด Space ค้าง' : 'ไมค์'}</small>
        </button>
        <button
          type="button"
          class={`cb ${media.cam.value ? '' : 'off'}`}
          aria-label="กล้อง"
          disabled={audience}
          title={audience ? 'ผู้ชมส่งคำถามได้ที่แท็บเวที' : undefined}
          aria-pressed={media.cam.value}
          onClick={() => void media.setCam(!media.cam.value)}
        >
          <Icon name={media.cam.value ? 'cam' : 'camOff'} />
          <small>กล้อง</small>
        </button>
        <CameraSwitch media={media} class="cb" label />
        {CAN_SHARE_SCREEN && (
          <button
            type="button"
            class={`cb ${media.share.value ? 'on' : ''}`}
            aria-label="แชร์จอ"
            disabled={audience}
            title={audience ? 'ผู้ชมส่งคำถามได้ที่แท็บเวที' : undefined}
            aria-pressed={media.share.value}
            onClick={() => void media.setShare(!media.share.value)}
          >
            <Icon name="screen" />
            <small>{media.share.value ? 'หยุดแชร์' : 'แชร์จอ'}</small>
          </button>
        )}
        <span class="cb-sep" />
        <button
          type="button"
          class={`cb ${myHand ? 'on hand' : ''}`}
          aria-label={myHand ? 'เอามือลง' : 'ยกมือ'}
          aria-pressed={myHand}
          onClick={() => house.send({ t: 'mt.hand', up: !myHand })}
        >
          <Icon name="hand" />
          <small>{myHand ? 'เอามือลง' : 'ยกมือ'}</small>
        </button>
        <div class="cb-wrap">
          <button
            type="button"
            class="cb"
            aria-expanded={emojiOpen}
            aria-label="ส่งความรู้สึก"
            onClick={() => setEmojiOpen(!emojiOpen)}
          >
            <Icon name="smile" />
            <small>ความรู้สึก</small>
          </button>
          {emojiOpen && (
            <div class="pop px meet-emoji">
              {EMOTES.map((e) => (
                <button
                  type="button"
                  key={e}
                  aria-label={e}
                  onClick={() => {
                    house.send({ t: 'emote', e });
                    setEmojiOpen(false);
                  }}
                >
                  <span class="em">{EMOJI[e]}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          class={`cb ${props.tab === 'chat' ? 'on' : ''}`}
          aria-label={house.meetUnread.value ? `แชทห้องประชุม (${house.meetUnread.value} ข้อความใหม่)` : 'แชทห้องประชุม'}
          onClick={() => props.onTab('chat')}
        >
          <Icon name="chat" />
          <small>แชท</small>
          {house.meetUnread.value > 0 && <i class="nbadge">{house.meetUnread.value}</i>}
        </button>
        <span class="cb-sep" />
        <button type="button" class="cb leave" aria-label="ออกจากห้อง" onClick={props.onLeave}>
          <Icon name="door" />
          <small>ออกจากห้อง</small>
        </button>
      </footer>
    </section>
  );
}

/** Lock the room from inside (people outside knock), or open it again: a toggle like the mic, red while locked. */
function LockButton(props: { locked: boolean; onLock: (on: boolean) => void; class?: string }) {
  const { locked, onLock } = props;
  return (
    <button
      type="button"
      class={`${props.class ?? 'icon-btn'} meet-lock${locked ? ' locked' : ''}`}
      aria-label="ล็อกห้อง"
      aria-pressed={locked}
      title={locked ? 'ล็อกอยู่ กดเพื่อปลดล็อก' : 'ล็อกห้อง คนข้างนอกต้องเคาะก่อนเข้า'}
      onClick={() => onLock(!locked)}
    >
      <Icon name={locked ? 'lock' : 'unlock'} />
    </button>
  );
}

/** Switch between the full-screen meeting and sitting in the room on the map. */
function ModeSwitch({ mode, onMode }: { mode: MeetMode; onMode: (m: MeetMode) => void }) {
  return (
    <fieldset class="meet-mode" aria-label="โหมดห้องประชุม">
      <button type="button" aria-pressed={mode === 'online'} onClick={() => onMode('online')}>
        <Icon name="cam" />
        ออนไลน์
      </button>
      <button type="button" aria-pressed={mode === 'room'} onClick={() => onMode('room')}>
        <Icon name="meet" />
        ในห้อง
      </button>
    </fieldset>
  );
}

/** Standup, meeting chat, agenda and action items: the same panel in both modes. */
function MeetPanel(props: {
  media: LocalMedia;
  house: HouseSession;
  members: Member[];
  inRoom: PeerInfo[];
  tab: MeetTab;
  onTab: (t: MeetTab) => void;
  class: string;
  /** Sitting in the room: the panel gets a "จอ" tab with the shared screen (a narrow window has no room beside it). */
  mesh?: Mesh;
  onOpenCard?: (board: number, card: number) => void;
}) {
  const { house } = props;
  const tab: MeetTab = props.tab === 'screen' && !props.mesh ? 'standup' : props.tab;
  const sharing =
    !!props.mesh && (props.media.share.value || props.media.cam.value || props.inRoom.some((p) => p.share || p.cam));
  const meet = house.viewOf(house.meetAt.value);
  const staff = house.can('build');
  const board = house.can('board');
  const unread = house.meetUnread.value;
  return (
    <aside class={props.class} aria-label="สแตนด์อัป แชท และบันทึกประชุม">
      <div class="tabs meet-tabs" role="tablist" aria-label="เครื่องมือในห้องประชุม">
        {(
          [
            ['standup', 'สแตนด์อัป', meet?.standup ? '●' : ''],
            ['chat', 'แชท', unread || ''],
            ['agenda', 'วาระ', meet?.agenda.filter((i) => !i.done).length || ''],
            ['todo', 'งาน', meet?.todo.filter((i) => !i.done && !i.card).length || ''],
            ['stage', 'เวที', liveStage(house, house.meetAt.value) ? '●' : ''],
            ...(props.mesh ? ([['screen', 'จอ', sharing ? '●' : '']] as const) : []),
          ] as const
        ).map(([k, label, n]) => (
          <button
            key={k}
            type="button"
            role="tab"
            class={k === 'screen' ? 'tab-screen' : undefined}
            aria-selected={tab === k}
            onClick={() => props.onTab(k)}
          >
            {label}
            {n === '●' ? (
              <i
                class="tdot"
                title={k === 'stage' ? 'กำลังสัมมนา' : k === 'screen' ? 'มีคนแชร์จอหรือเปิดกล้อง' : 'กำลังสแตนด์อัป'}
              />
            ) : (
              n !== '' && <span>{n}</span>
            )}
          </button>
        ))}
      </div>
      <div class="meet-scroll">
        {house.speechEnabled.value && meet && (tab === 'todo' || (tab === 'standup' && !meet.standup)) && (
          <MeetPlanStrip house={house} />
        )}
        {!meet ? (
          <p class="muted">กำลังโหลด…</p>
        ) : tab === 'standup' ? (
          <StandupPanel
            members={props.members}
            key={house.meetAt.value}
            media={props.media}
            house={house}
            meet={meet}
            inRoom={props.inRoom}
            staff={staff}
            pid={pidResolver(house, props.members)}
            onOpenCard={props.onOpenCard}
          />
        ) : tab === 'stage' ? (
          <Seminar house={house} zone={house.meetAt.value} />
        ) : tab === 'screen' ? (
          props.mesh && <HudScreen house={house} media={props.media} mesh={props.mesh} inRoom={props.inRoom} />
        ) : tab === 'chat' ? (
          <MeetChatPanel house={house} pid={pidResolver(house, props.members)} />
        ) : (
          <ListPanel
            key={house.meetAt.value + tab}
            house={house}
            meet={meet}
            list={tab}
            staff={board}
            members={props.members}
            onOpenCard={props.onOpenCard}
          />
        )}
      </div>
    </aside>
  );
}

/**
 * The shared screen and the cameras inside the room panel (a narrow window): the screen with its pen and zoom on top,
 * the cameras under it, with a button per person when there are several of either.
 */
function HudScreen({
  house,
  media,
  mesh,
  inRoom,
}: {
  house: HouseSession;
  media: LocalMedia;
  mesh: Mesh;
  inRoom: PeerInfo[];
}) {
  const [pick, setPick] = useState<number | null>(null);
  const [camPickSid, setCamPick] = useState<number | null>(null);
  const remote = mesh.remote.value;
  const sharers = inRoom.filter((p) => p.share && remote.get(p.sid)?.screen);
  const shown = sharers.find((p) => p.sid === pick) ?? sharers[0] ?? null;
  const mine = !shown && media.share.value;
  const cams = inRoom.filter((p) => p.cam && remote.get(p.sid)?.cam);
  const myCam = media.cam.value ? media.camStream.value : null;
  const mySid = house.sid.value;
  // one camera at a time: a friend's, or ours when it is all there is or we picked it
  const camNow = cams.find((p) => p.sid === camPickSid) ?? (camPickSid === mySid && myCam ? null : (cams[0] ?? null));
  const viewMine = !camNow && !!myCam;
  if (!shown && !mine && !camNow && !viewMine) return <p class="muted">ยังไม่มีใครแชร์จอหรือเปิดกล้องในห้องนี้</p>;
  const camCount = cams.length + (myCam ? 1 : 0);
  return (
    <div class="hud-screen">
      {(shown || mine) && (
        <>
          {sharers.length > 1 && (
            <div class="meet-screens">
              {sharers.map((p) => (
                <button
                  type="button"
                  key={p.sid}
                  class="btn xs"
                  aria-pressed={shown?.sid === p.sid}
                  onClick={() => setPick(p.sid)}
                >
                  จอของ {p.name}
                </button>
              ))}
            </div>
          )}
          <div class="stage">
            <span class="stag">
              <i class="rd" />
              {shown ? `จอของ ${shown.name}` : 'คุณกำลังแชร์จอ'}
            </span>
            <ShareView
              house={house}
              sharer={shown ? shown.sid : mySid}
              mine={!shown}
              stream={shown ? (remote.get(shown.sid)?.screen ?? null) : media.screenStream.value}
              tools
            />
          </div>
        </>
      )}
      {camCount > 0 && (
        <>
          {camCount > 1 && (
            <div class="meet-screens">
              {cams.map((p) => (
                <button
                  type="button"
                  key={p.sid}
                  class="btn xs"
                  aria-pressed={camNow?.sid === p.sid}
                  onClick={() => setCamPick(p.sid)}
                >
                  กล้องของ {p.name}
                </button>
              ))}
              {myCam && (
                <button type="button" class="btn xs" aria-pressed={viewMine} onClick={() => setCamPick(mySid)}>
                  กล้องของคุณ
                </button>
              )}
            </div>
          )}
          <div class="stage cam">
            <span class="stag">
              <i class="rd live" />
              {camNow ? `กล้องของ ${camNow.name}` : 'กล้องของคุณ'}
            </span>
            <Video stream={camNow ? (remote.get(camNow.sid)?.cam ?? null) : myCam} class={camNow ? '' : 'mirror'} />
          </div>
        </>
      )}
    </div>
  );
}

const StandupReview = lazyOf(() => import('./StandupReview').then((m) => m.StandupReview));
const FeedCardRow = lazyOf(() => import('./GithubRooms').then((m) => m.FeedCardRow), null);
const FeedControls = lazyOf(() => import('./GithubRooms').then((m) => m.FeedControls), null);

/** Ask on room changes even when the feed is off. Only fetch the controls for an authorized viewer. */
export function FeedSettings({ house }: { house: HouseSession }) {
  const room = house.meetAt.value;
  useEffect(() => {
    house.send({ t: 'mt.feed.get', ...(room === MEET_ZONE ? {} : { room }) });
  }, [room]);
  const f = house.feeds.value[room];
  return f?.on && f.member ? <FeedControls house={house} /> : null;
}

const GhFilter = lazyOf(() => import('./GithubRooms').then((m) => m.GhFilter));
const GithubMeet = lazyOf(() => import('./GithubRooms').then((m) => m.GithubMeet));

/** แชทกลางของห้องประชุม: everyone in the room, kept for people who come in later. */
function MeetChatPanel({ house, pid }: { house: HouseSession; pid: PidOf }) {
  const self = me.value!;
  const [text, setText] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const all = house.meetChat.value;
  const room = house.meetAt.value;
  const member = house.feeds.value[room]?.member;
  const gm = house.ghMeet.value[room];
  // GitHub cards: all, those of one chat room, or none (a card of the room's own repository has no chat room)
  const [only, setOnly] = useState<'all' | 'hide' | number>('all');
  useEffect(() => {
    if (member) house.send({ t: 'gh', action: { op: 'mget', ...(room === MEET_ZONE ? {} : { room }) } });
  }, [room, member]);
  const msgs = only === 'all' ? all : all.filter((m) => !m.card || (only !== 'hide' && m.src?.ch === only));
  useEffect(() => {
    house.meetChatOpen = true;
    house.meetUnread.value = 0;
    return () => {
      house.meetChatOpen = false;
    };
  }, []);
  // to the bottom when a newer message arrives, not when an older page is added at the top
  const lastId = msgs[msgs.length - 1]?.id;
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [lastId]);
  const more = house.meetChatMore.value;
  const older = () => {
    // Source-room cards have negative IDs and filters may hide the oldest meeting row.
    const first = all.find((m) => m.id > 0)?.id;
    if (first !== undefined) house.send({ t: 'mt.chat.sync', before: first });
  };
  const send = (e: Event) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    house.send({ t: 'mt.chat', text: t.slice(0, 500) });
    setText('');
  };
  return (
    <div class="mchat">
      {all.some((m) => m.src) && <GhFilter messages={all} value={only} onChange={setOnly} />}
      <ol ref={list} class="mchat-list" aria-label="ข้อความในห้องประชุม" aria-live="polite">
        {more && (
          <li class="more">
            <button type="button" class="btn sm" onClick={older}>
              ดูข้อความก่อนหน้า
            </button>
          </li>
        )}
        {msgs.length === 0 && <li class="muted">ยังไม่มีข้อความ คนที่เข้าห้องทีหลังอ่านย้อนหลังได้</li>}
        {msgs.map((m, i) => {
          if (m.card) return <FeedCardRow key={m.id} m={m} card={m.card} origin={m.src && `# ${m.src.name}`} />;
          const mine = m.uid === self.uid;
          const same = msgs[i - 1]?.uid === m.uid && m.at - msgs[i - 1]!.at < 120_000;
          return (
            <li key={m.id} class={`${mine ? 'mine' : ''}${same ? ' cont' : ''}`}>
              {!same && (
                <header>
                  {!mine && <Portrait pid={pid(m.uid, m.name)} />}
                  <b>{mine ? 'คุณ' : m.name}</b>
                  <time>{clock(m.at)}</time>
                </header>
              )}
              <p>{m.text}</p>
            </li>
          );
        })}
      </ol>
      <FeedSettings house={house} />
      {member && gm?.admin && !!gm.rooms.length && <GithubMeet house={house} meet={gm} />}
      <form class="mchat-form" onSubmit={send}>
        <input
          aria-label="ข้อความถึงทุกคนในห้อง"
          placeholder="พิมพ์ถึงทุกคนในห้อง…"
          maxLength={500}
          value={text}
          onInput={(e) => setText((e.target as HTMLInputElement).value)}
        />
        <button type="submit" class="btn primary sm" aria-label="ส่ง" disabled={!text.trim()}>
          <Icon name="send" />
        </button>
      </form>
    </div>
  );
}

/**
 * Sitting in the room (โหมดในห้อง): the map stays on screen, so people see each other around the table, their
 * camera bubbles, who is talking, raised hands and the standup speaker. The meeting tools float beside it.
 */
export function MeetingHud(props: {
  media: LocalMedia;
  mesh?: Mesh;
  house: HouseSession;
  members: Member[];
  tab: MeetTab;
  onTab: (t: MeetTab) => void;
  onMode: (m: MeetMode) => void;
  onBoard: () => void;
  onLock: (on: boolean) => void;
  onLeave: () => void;
  onOpenCard?: (board: number, card: number) => void;
}) {
  const { house } = props;
  const self = me.value!;
  const [open, setOpen] = useState<boolean>(() => storeGet('tw-meet-hud', !matchMedia('(max-width: 640px)').matches));
  const [t0] = useState(Date.now());
  useVisibleTick(1000);
  const meet = house.viewOf(house.meetAt.value);
  const inRoom = peopleInRoom(house, house.meetAt.value).filter((p) => p.uid !== self.uid);
  const myHand = !!meet?.hands.some((h) => h.uid === self.uid);
  const turn = meet ? currentTurn(meet) : null;
  const st = meet?.standup ?? null;
  const toggle = () => {
    setOpen(!open);
    storeSet('tw-meet-hud', !open);
  };
  return (
    <section class={`meet meet-hud px${open ? ' open' : ''}`} aria-label="ห้องประชุม (ในห้อง)">
      <header class="hud-head">
        <span class="m-ico">
          <Icon name="meet" />
        </span>
        <div class="ttl">
          <b>ห้องประชุม</b>
          <span>
            {meet?.locked && 'ล็อกอยู่ · '}
            {inRoom.length + 1} คน · {mmss(Math.floor((Date.now() - t0) / 1000))}
            {meet && meet.hands.length > 0 && (
              <>
                {' · '}
                <span class="hud-hands" title="ยกมือ">
                  <Icon name="hand" /> {meet.hands.length}
                </span>
              </>
            )}
          </span>
        </div>
        <ModeSwitch mode="room" onMode={props.onMode} />
        <HelpButton at={HELP.meeting} />
        <button
          type="button"
          class="icon-btn hud-fold"
          aria-expanded={open}
          aria-label={open ? 'พับแผงห้องประชุม' : 'กางแผงห้องประชุม'}
          onClick={toggle}
        >
          <Icon name={open ? 'minus' : 'plus'} />
        </button>
      </header>
      {!open && st && turn && (
        <HudTurn house={house} st={st} turn={turn} pid={pidResolver(house, props.members)} onOpen={toggle} />
      )}
      {open && (
        <MeetPanel
          media={props.media}
          house={house}
          members={props.members}
          inRoom={inRoom}
          tab={props.tab}
          onTab={props.onTab}
          onOpenCard={props.onOpenCard}
          class="hud-panel"
          mesh={props.mesh}
        />
      )}
      <footer class="hud-bar">
        <button
          type="button"
          class={`btn sm ${myHand ? 'on' : ''}`}
          aria-pressed={myHand}
          onClick={() => house.send({ t: 'mt.hand', up: !myHand })}
        >
          <Icon name="hand" />
          {myHand ? 'เอามือลง' : 'ยกมือ'}
        </button>
        <button type="button" class="btn sm" onClick={props.onBoard}>
          <Icon name="pen" />
          ไวท์บอร์ด
        </button>
        {!open && (
          <button
            type="button"
            class="btn sm"
            onClick={() => {
              props.onTab('chat');
              toggle();
            }}
          >
            <Icon name="chat" />
            แชท{house.meetUnread.value > 0 && <i class="nbadge">{house.meetUnread.value}</i>}
          </button>
        )}
        {/* folded, the bar keeps to the few things it always had (the lock is a tap away on the card) */}
        {open && <LockButton locked={!!meet?.locked} onLock={props.onLock} class="btn sm" />}
        <button type="button" class="btn sm stop" onClick={props.onLeave}>
          <Icon name="door" />
          ออก
        </button>
      </footer>
    </section>
  );
}

/**
 * The speaker's turn while the room panel is folded: who, which place in the queue, the clock with a thin bar, and the
 * button for the next person. Skipping the speaker or ending the round is in the ⋯ menu. Anyone in the room may press
 * them, as in the full panel. A tap anywhere else on the strip opens the panel.
 */
function HudTurn(props: {
  house: HouseSession;
  st: NonNullable<MeetView['standup']>;
  turn: NonNullable<ReturnType<typeof currentTurn>>;
  pid: PidOf;
  onOpen: () => void;
}) {
  const { house, st, turn } = props;
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  useOutsideClose(menu, () => setMenu(false), box);
  // layout effect: the listener is there before the menu is ever painted, so the first Escape already works
  useLayoutEffect(() => {
    if (!menu) return;
    // Escape shuts the menu first and leaves the rest of the screen alone
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setMenu(false);
      more.current?.focus();
    };
    addEventListener('keydown', esc, true);
    return () => removeEventListener('keydown', esc, true);
  }, [menu]);
  const spoken = Math.max(0, Math.floor((Date.now() - st.turnAt) / 1000));
  const over = spoken > st.turnSecs;
  const last = st.at === st.order.length - 1;
  const pct = Math.min(100, (spoken / st.turnSecs) * 100);
  const nextLabel = last ? 'จบสแตนด์อัป' : 'คนถัดไป';
  return (
    <div class="hud-turn-wrap" ref={box}>
      <div class={`hud-turn${over ? ' over' : ''}`}>
        <button
          type="button"
          class="ht-main"
          aria-label={`คิวพูดที่ ${st.at + 1} จาก ${st.order.length} ${turn.name} พูดไป ${mmss(spoken)} จาก ${mmss(st.turnSecs)} กดเพื่อเปิดแผง`}
          onClick={props.onOpen}
        >
          <Portrait pid={props.pid(turn.uid, turn.name)} />
          <span class="ht-who">
            <small>
              คิวพูดที่ {st.at + 1}/{st.order.length}
            </small>
            <b>{turn.uid === me.value?.uid ? `${turn.name} (คุณ)` : turn.name}</b>
          </span>
          <span class="ht-clock">
            {mmss(spoken)}
            <small>/{mmss(st.turnSecs)}</small>
          </span>
        </button>
        <button
          type="button"
          class="ht-btn next"
          aria-label={nextLabel}
          title={nextLabel}
          onClick={() => house.send({ t: 'mt.next' })}
        >
          <Icon name="chev" />
        </button>
        <button
          type="button"
          class="ht-btn"
          ref={more}
          aria-label="ตัวเลือกเพิ่ม"
          title="ตัวเลือกเพิ่ม"
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          <Icon name="more" />
        </button>
        <span class="ht-prog" aria-hidden="true">
          <i style={{ transform: `scaleX(${pct / 100})` }} />
        </span>
      </div>
      {menu && (
        <div class="ht-menu" role="menu">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenu(false);
              house.send({ t: 'mt.skip' });
            }}
          >
            <Icon name="skip" />
            ข้าม{turn.name}ไปก่อน
          </button>
          {!last && (
            <button
              type="button"
              role="menuitem"
              class="ht-end"
              onClick={() => {
                setMenu(false);
                house.send({ t: 'mt.end' });
              }}
            >
              <Icon name="door" />
              จบสแตนด์อัปเลย
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** The meeting whiteboard over the map (โหมดในห้อง), opened from the panel or the board on the wall. */
export function MeetBoardPanel({ house, onClose }: { house: HouseSession; onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.modal-wrap:not([hidden])')) onClose();
    };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, []);
  return (
    <section class="meet meet-wbpop px" aria-label="ไวท์บอร์ดห้องประชุม">
      <header>
        <b>ไวท์บอร์ดห้องประชุม</b>
        <span class="muted">เฉพาะคนในห้องเห็น · เก็บไว้ใช้ครั้งหน้า</span>
        <button type="button" class="icon-btn" aria-label="ปิดไวท์บอร์ด" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <MeetBoard house={house} />
    </section>
  );
}

/** The meeting whiteboard: only people in the room draw on it, and it stays for the next meeting. */
function MeetBoard({ house }: { house: HouseSession }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [pen, setPen] = useState<Pen>({ color: 0, width: 4, erase: false });
  const zone = house.meetAt.value;
  useEffect(() => {
    house.send({ t: 'mt.wb.sync' });
  }, [zone, house.sid.value]);
  useSketch(ref, {
    strokes: () => house.meetStrokes,
    listen: (fn) => {
      house.onMeetStroke = fn;
      return () => {
        house.onMeetStroke = undefined;
      };
    },
    send: (s) => {
      house.send({ t: 'mt.stroke', stroke: s });
      house.meetStrokes.push(s);
    },
    enabled: true,
    pen,
  });
  return (
    <div class="meet-board">
      <PenTools pen={pen} setPen={setPen}>
        <ConfirmButton
          class="btn sm"
          label="ล้างกระดาน"
          confirm="กดอีกครั้งเพื่อล้าง"
          onConfirm={() => house.send({ t: 'mt.wb.clear' })}
        />
      </PenTools>
      <BoardDiagram key={zone} house={house} />
      <div class="wbwrap">
        <canvas ref={ref} width={1280} height={720} aria-label="ไวท์บอร์ดห้องประชุม วาดด้วยเมาส์หรือนิ้ว" />
      </div>
    </div>
  );
}

/**
 * Pick who speaks first: tap a name and it gets the next number, tap it again to take it out, drag a numbered name to
 * move it. Nobody tapped: the usual order. Names left without a number follow after the numbered ones.
 */
function OrderPicker(props: {
  people: { uid: string; name: string }[];
  order: string[];
  onChange: (order: string[]) => void;
  pid: PidOf;
}) {
  const { people, order, onChange, pid } = props;
  const numbered = order.length > 0;
  const drag = useRef<{ uid: string; x: number; y: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState('');
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    d.moved = true;
    setDragging(d.uid);
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-order-uid]');
    const to = over ? order.indexOf(over.dataset.orderUid ?? '') : -1;
    if (to >= 0) onChange(moveInOrder(order, order.indexOf(d.uid), to));
  };
  const end = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    // a drag ends with a click on the name: keep it from counting as a tap
    setTimeout(() => {
      drag.current = null;
      setDragging('');
    }, 0);
  };
  return (
    <div class="su-order">
      <p class="muted">
        {numbered
          ? 'ลากชื่อที่มีเลขเพื่อสลับคิว แตะเพื่อเอาเลขออก คนที่ไม่มีเลขจะพูดต่อในลำดับปกติ'
          : 'แตะชื่อเพื่อจัดคิวพูด ถ้าไม่เลือกจะใช้ลำดับปกติ'}
      </p>
      <ul>
        {people.map((p) => {
          const i = order.indexOf(p.uid);
          return (
            <li key={p.uid} data-order-uid={i >= 0 ? p.uid : undefined} class={dragging === p.uid ? 'drag' : ''}>
              <button
                type="button"
                aria-pressed={i >= 0}
                aria-label={i >= 0 ? `${p.name} ลำดับที่ ${i + 1}` : p.name}
                onPointerDown={(e) => {
                  if (i < 0 || e.button > 0) return;
                  drag.current = { uid: p.uid, x: e.clientX, y: e.clientY, moved: false };
                  window.addEventListener('pointermove', onMove);
                  window.addEventListener('pointerup', end);
                  window.addEventListener('pointercancel', end);
                }}
                onClick={() => {
                  if (drag.current?.moved) return;
                  onChange(toggleInOrder(order, p.uid));
                }}
                onKeyDown={(e) => {
                  // keyboard: Alt + arrow moves a numbered name
                  if (!e.altKey || i < 0 || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                  e.preventDefault();
                  onChange(moveInOrder(order, i, i + (e.key === 'ArrowUp' ? -1 : 1)));
                }}
              >
                <Portrait pid={pid(p.uid, p.name)} />
                <span class="nm">{p.name}</span>
                {i >= 0 && <b class="no">{i + 1}</b>}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const DAY_LABELS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

type PidOf = (uid: string, name: string) => string;

function StandupPanel(props: {
  members: Member[];
  media: LocalMedia;
  house: HouseSession;
  meet: MeetView;
  inRoom: PeerInfo[];
  staff: boolean;
  pid: PidOf;
  onOpenCard?: (board: number, card: number) => void;
}) {
  const { house, meet, inRoom, staff, pid } = props;
  const self = me.value!;
  const st = meet.standup;
  const [secs, setSecs] = useState<number>(() => storeGet('tw-turn-secs', meet.settings.turnSecs));
  const [shuffle, setShuffle] = useState<boolean>(() => storeGet('tw-turn-shuffle', true));
  const [order, setOrder] = useState<string[]>([]);
  const [setup, setSetup] = useState(false);
  const [history, setHistory] = useState(false);
  const [reviewId, setReviewId] = useState<number | null>(null);
  const [line, setLine] = useState(false);
  // A new Daily can start while the previous round is being edited. Keep the dialog outside the cards.
  const reviewing = meet.history.find(
    (h) =>
      h.id === reviewId &&
      h.by.uid === self.uid &&
      (line ? meet.lineReview && h.lineReview && !h.line : meet.slackReview && h.slackReview && !h.slack),
  );
  const reviewDialog = reviewing && (
    <StandupReview
      key={`review-${house.meetAt.value}-${reviewing.id}-${reviewing.startedAt}-${line}`}
      line={line}
      house={house}
      sum={reviewing}
      close={() => setReviewId(null)}
    />
  );
  const chimed = useRef<string>('');
  const turn = currentTurn(meet);
  const here = new Set([self.uid, ...inRoom.map((p) => p.uid)]);
  const updateOf = (uid: string) => meet.updates.find((u) => u.uid === uid && u.day === meet.day) ?? null;

  // Keep the same editor through the transitions into, between and out of turns.
  const editor = (
    <UpdateForm key={self.uid + meet.day} members={props.members} media={props.media} house={house} meet={meet} />
  );

  // a soft chime once when the speaker reaches their time
  const spoken = st ? Math.max(0, Math.floor((Date.now() - st.turnAt) / 1000)) : 0;
  useEffect(() => {
    if (!st || !turn) return;
    const key = `${st.startedAt}:${st.at}`;
    if (spoken >= st.turnSecs && chimed.current !== key) {
      chimed.current = key;
      A.SFX.pop();
    }
  });

  if (!st) {
    const last = meet.history[0] ?? null;
    const reviewFirst =
      (meet.slackReview && (last?.slackReview || last?.slack)) || (meet.lineReview && (last?.lineReview || last?.line));
    const card = (sum: Summary, compact = false) => (
      <SummaryCard
        key={sum.id}
        house={house}
        sum={sum}
        compact={compact}
        onReview={
          meet.slackReview
            ? () => {
                setLine(false);
                setReviewId(sum.id);
              }
            : undefined
        }
        onLine={
          meet.lineReview
            ? () => {
                setLine(true);
                setReviewId(sum.id);
              }
            : undefined
        }
      />
    );
    return (
      <div class="su">
        {reviewDialog}
        {last && reviewFirst && card(last)}
        <div class="su-daily">
          <Icon name="calendar" />
          <span>{dailyLine(meet) ?? 'ยังไม่ได้ตั้งเวลา Daily'}</span>
          {staff && (
            <button type="button" class="btn xs" aria-expanded={setup} onClick={() => setSetup(!setup)}>
              ตั้งเวลา
            </button>
          )}
        </div>
        {setup && <DailySettings house={house} meet={meet} onDone={() => setSetup(false)} />}
        <div class="su-start">
          <label>
            เวลาต่อคน
            <select
              value={String(secs)}
              onChange={(e) => {
                const v = Number((e.target as HTMLSelectElement).value);
                setSecs(v);
                storeSet('tw-turn-secs', v);
              }}
            >
              {TURN_CHOICES.map((n) => (
                <option key={n} value={String(n)}>
                  {n < 120 ? `${n} วินาที` : `${n / 60} นาที`}
                </option>
              ))}
            </select>
          </label>
          <label class="su-shuffle">
            <input
              type="checkbox"
              checked={shuffle}
              onChange={(e) => {
                const v = (e.target as HTMLInputElement).checked;
                setShuffle(v);
                storeSet('tw-turn-shuffle', v);
              }}
            />
            สุ่มลำดับ
          </label>
          <OrderPicker
            people={[{ uid: self.uid, name: self.name }, ...inRoom]}
            order={orderInRoom(order, here)}
            onChange={setOrder}
            pid={pid}
          />
          <button
            type="button"
            class="btn primary"
            onClick={() => {
              const first = orderInRoom(order, here);
              house.send({ t: 'mt.start', shuffle, secs: asTurn(secs), ...(first.length ? { first } : {}) });
            }}
          >
            <Icon name="timer" />
            เริ่ม Daily standup ({inRoom.length + 1} คน)
          </button>
          {house.off.value.line && <p>{house.off.value.line.join(' · ')}</p>}
          <p class="muted">ผลัดกันเล่าคนละรอบว่าทำอะไรแล้ว จะทำอะไรต่อ และติดอะไรบ้าง ถ้ามาไม่ทัน เขียนอัปเดตล่วงหน้าได้</p>
        </div>
        {editor}
        <UpdateList meet={meet} pid={pid} />
        {last && !reviewFirst && card(last)}
        {meet.history.length > 1 && (
          <>
            <button type="button" class="btn xs ghost" aria-expanded={history} onClick={() => setHistory(!history)}>
              {history ? 'ซ่อนย้อนหลัง' : `ดูย้อนหลัง ${meet.history.length - 1} ครั้ง`}
            </button>
            {history && meet.history.slice(1).map((h) => card(h, true))}
          </>
        )}
      </div>
    );
  }

  const queued = st.order.some((t, i) => i >= st.at && t.uid === self.uid && t.secs === null);
  const over = turn ? spoken > st.turnSecs : false;
  const last = st.at === st.order.length - 1;
  const total = Math.floor((Date.now() - st.startedAt) / 1000);
  const words = turn ? updateOf(turn.uid) : null;
  const pct = Math.min(100, (spoken / st.turnSecs) * 100);
  return (
    <div class="su">
      {reviewDialog}
      {turn && (
        <div class={`su-now${over ? ' over' : ''}`} role="status" aria-live="polite">
          <div class="su-who">
            <Portrait pid={pid(turn.uid, turn.name)} />
            <div>
              <small>
                คิวพูดที่ {st.at + 1}/{st.order.length}
              </small>
              <b>{turn.uid === self.uid ? `${turn.name} (คุณ)` : turn.name}</b>
              {!here.has(turn.uid) && <em class="su-away">ไม่ได้อยู่ในห้อง</em>}
            </div>
            <span class="su-clock" role="timer" aria-label={`พูดไป ${mmss(spoken)} จาก ${mmss(st.turnSecs)}`}>
              {mmss(spoken)}
              <small>/{mmss(st.turnSecs)}</small>
            </span>
          </div>
          <div class="su-bar">
            <i style={{ transform: `scaleX(${pct / 100})` }} />
          </div>
          {words ? <UpdateBody u={words} /> : !meet.slackReview && <p class="muted">ยังไม่มีอัปเดต เล่าได้เลย</p>}
          {meet.lineReview && <small>หลังจบรอบ {st.by.name} สามารถตรวจสรุปก่อนส่งไปกลุ่ม LINE ของบ้าน</small>}
          {meet.slackReview && <small>หลังจบรอบ {st.by.name} จะตรวจสรุปก่อนส่งไป Slack</small>}
          <div class="su-acts">
            <button type="button" class="btn primary" onClick={() => house.send({ t: 'mt.next' })}>
              {last ? 'จบสแตนด์อัป' : 'คนถัดไป'}
            </button>
            <button type="button" class="btn" onClick={() => house.send({ t: 'mt.skip' })}>
              <Icon name="skip" />
              ข้าม
            </button>
            {!last && (
              <ConfirmButton
                class="btn ghost"
                label="จบเลย"
                confirm="กดอีกครั้งเพื่อจบ"
                onConfirm={() => house.send({ t: 'mt.end' })}
              />
            )}
          </div>
        </div>
      )}
      {turn && house.speechEnabled.value && <SpeakerCards house={house} uid={turn.uid} onOpenCard={props.onOpenCard} />}
      {editor}
      <ol class="su-queue" aria-label="คิวพูด">
        {st.order.map((t, i) => (
          <li
            key={`${t.uid}-${i}`}
            class={i === st.at ? 'now' : t.secs !== null ? 'done' : ''}
            aria-current={i === st.at ? 'step' : undefined}
          >
            <span class="q-n">{i < st.at ? <Icon name={t.skipped ? 'skip' : 'check'} /> : i + 1}</span>
            <span class="q-name">
              {t.name}
              {t.uid === self.uid && ' (คุณ)'}
              {i > st.at && !here.has(t.uid) && <em class="su-away">ไม่อยู่</em>}
            </span>
            <span class="q-t">{i === st.at ? 'กำลังพูด' : t.skipped ? 'ข้าม' : t.secs !== null ? mmss(t.secs) : ''}</span>
          </li>
        ))}
      </ol>
      <div class="su-foot">
        <span>
          รวม {mmss(total)} · คนละ {mmss(st.turnSecs)} · เริ่มโดย {st.by.name}
        </span>
        {!queued && (
          <button type="button" class="btn xs" onClick={() => house.send({ t: 'mt.join' })}>
            ต่อคิวพูด
          </button>
        )}
      </div>
    </div>
  );
}

function DailySettings({ house, meet, onDone }: { house: HouseSession; meet: MeetView; onDone: () => void }) {
  const [daily, setDaily] = useState(meet.settings.daily);
  const [days, setDays] = useState<number[]>(meet.settings.days);
  const [turnSecs, setTurnSecs] = useState(meet.settings.turnSecs);
  return (
    <form
      class="su-set"
      onSubmit={(e) => {
        e.preventDefault();
        house.send({ t: 'mt.config', daily, days, turnSecs: asTurn(turnSecs) });
        toast(daily ? `ตั้ง Daily ${daysText(days)} ${daily} น. แล้ว` : 'ยกเลิกเวลา Daily แล้ว');
        onDone();
      }}
    >
      <small>
        รหัสสำหรับเชื่อม Slack · บ้าน {house.id} · ห้อง {house.meetAt.value}
      </small>
      <label>
        เวลา Daily
        <input type="time" value={daily} onInput={(e) => setDaily((e.target as HTMLInputElement).value)} />
      </label>
      <fieldset>
        <legend>วัน</legend>
        {[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <label key={d} class="dayck">
            <input
              type="checkbox"
              checked={days.includes(d)}
              onChange={(e) =>
                setDays((e.target as HTMLInputElement).checked ? [...days, d] : days.filter((x) => x !== d))
              }
            />
            {DAY_LABELS[d]}
          </label>
        ))}
      </fieldset>
      <label>
        เวลาต่อคนตามตาราง Daily
        <select value={String(turnSecs)} onChange={(e) => setTurnSecs(Number((e.target as HTMLSelectElement).value))}>
          {TURN_CHOICES.map((n) => (
            <option key={n} value={String(n)}>
              {n < 120 ? `${n} วินาที` : `${n / 60} นาที`}
            </option>
          ))}
        </select>
      </label>
      <div class="su-acts">
        <button type="submit" class="btn primary sm">
          บันทึก
        </button>
        {meet.settings.daily && (
          <button
            type="button"
            class="btn sm ghost"
            onClick={() => {
              house.send({ t: 'mt.config', daily: '', days, turnSecs: asTurn(turnSecs) });
              onDone();
            }}
          >
            ยกเลิกเวลา Daily
          </button>
        )}
      </div>
      <p class="muted">เมื่อถึงเวลาไทยที่ตั้งไว้ ทุกคนที่เปิดบ้านอยู่จะได้รับแจ้งเตือน</p>
    </form>
  );
}

/** My written update for today. "เมื่อวาน" starts from what I planned last time. */
function UpdateForm({
  house,
  meet,
  media,
  members,
}: {
  house: HouseSession;
  meet: MeetView;
  media: LocalMedia;
  members: Member[];
}) {
  const [tracking, setTracking] = useState(false);
  const [clip, setClip] = useState<MeetChat | null>(null);
  const self = me.value!;
  const mine = meet.updates.find((u) => u.uid === self.uid) ?? null;
  const today = mine?.day === meet.day ? mine : null;
  const [open, setOpen] = useState<boolean | null>(null);
  const [y, setY] = useState(today?.yesterday ?? mine?.today ?? '');
  const [t, setT] = useState(today?.today ?? '');
  const [b, setB] = useState(today?.blockers ?? '');
  const draft = useMemo(() => ({ title: t, blocker: b }), [t, b]);
  const st = meet.standup;
  const connected = house.status.value === 'open';
  const [pending, setPending] = useState<{ at: number; y: string; t: string; b: string } | null>(null);
  // A sent frame is not a receipt. Wait for the server's copy of this member's update in this room.
  useEffect(() => {
    if (pending === null) return;
    if (today && today.at > pending.at) {
      setPending(null);
      if (pending.y === y && pending.t === t && pending.b === b) {
        setOpen(false);
        toast('บันทึกอัปเดตแล้ว ทุกคนในบ้านอ่านได้');
      } else toast('บันทึกฉบับก่อนหน้าแล้ว กดบันทึกอีกครั้งเพื่อใช้ฉบับล่าสุด');
      return;
    }
    const unconfirmed = () => {
      setPending(null);
      toast('ยังยืนยันการบันทึกไม่ได้ ตรวจร่างแล้วลองใหม่');
    };
    if (!connected) return unconfirmed();
    const timer = setTimeout(unconfirmed, 8000);
    return () => clearTimeout(timer);
  }, [pending, today?.at, connected]);
  const turn = st && currentTurn(meet)?.uid === self.uid && connected ? `${st.startedAt}/${st.at}` : null;
  function append(field: number, text: string) {
    const entry = [
      [y, setY],
      [t, setT],
      [b, setB],
    ] as const;
    const [previous, set] = entry[field]!;
    const value = [previous.trimEnd(), text].filter(Boolean).join('\n');
    if (value.length > UPDATE_TEXT_MAX) return false;
    set(value);
    setOpen(true);
    return true;
  }
  return (
    <>
      {meet.lineReview && <small>ผู้เริ่ม Daily สามารถตรวจและยืนยันส่งสรุปไปกลุ่ม LINE ที่ผูกกับบ้าน สมาชิกกลุ่มอาจอยู่นอกบ้าน</small>}
      {meet.slackReview ? (
        <small>ผู้เริ่ม Daily เลือกให้ AI ช่วยร่างจากบทถอดเสียงได้ ต้องตรวจและยืนยันก่อนส่งไป Slack คนในช่องอาจไม่ได้อยู่ในบ้าน</small>
      ) : (
        meet.slackDaily && <small>เมื่อจบ Daily ระบบจะส่งอัปเดต งาน ปัญหา และข้อมูลส่งต่องานของห้องนี้ไปยัง Slack ของทีม</small>
      )}
      <div class="su-acts">
        <button class="btn sm" type="button" aria-expanded={tracking} onClick={() => setTracking(!tracking)}>
          ติดตามงาน
        </button>
        <MeetingTools house={house} media={media} onPick={clip ? undefined : setClip} />
        <OpenTeam house={house} members={members} zone={house.meetAt.value} />
      </div>
      {clip && (
        <MeetingDraft house={house} members={members} source={{ line: clip, append, close: () => setClip(null) }} />
      )}
      {tracking && <DailyWork house={house} media={media} members={members} zone={house.meetAt.value} draft={draft} />}
      {!house.speechEnabled.value && <StandupSpeech media={media} turn={turn} append={append} />}
      {!(open ?? (!st && !today)) ? (
        <button type="button" class="btn sm su-mine" onClick={() => setOpen(true)}>
          <Icon name="pen" />
          {today ? 'แก้อัปเดตของฉันวันนี้' : 'เขียนอัปเดตของฉัน'}
        </button>
      ) : (
        <form
          class="su-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (pending !== null) return;
            if (!connected) return toast('ยังไม่ได้บันทึก รอเชื่อมต่อแล้วลองใหม่');
            if (!y.trim() && !t.trim() && !b.trim()) return toast('เขียนอย่างน้อยหนึ่งช่อง');
            setPending({ at: today?.at ?? 0, y, t, b });
            house.send({ t: 'mt.update', yesterday: y, today: t, blockers: b });
          }}
        >
          <b>อัปเดตของฉันวันนี้</b>
          <label>
            ทำอะไรไปแล้ว
            <textarea
              rows={2}
              maxLength={UPDATE_TEXT_MAX}
              value={y}
              onInput={(e) => setY((e.target as HTMLTextAreaElement).value)}
            />
          </label>
          <label>
            วันนี้จะทำอะไร
            <textarea
              rows={2}
              maxLength={UPDATE_TEXT_MAX}
              value={t}
              onInput={(e) => setT((e.target as HTMLTextAreaElement).value)}
            />
          </label>
          <label>
            ติดอะไรไหม
            <textarea
              rows={2}
              maxLength={UPDATE_TEXT_MAX}
              placeholder="ถ้าไม่มี เว้นว่างได้"
              value={b}
              onInput={(e) => setB((e.target as HTMLTextAreaElement).value)}
            />
          </label>
          <div class="su-acts">
            <button type="submit" class="btn primary sm" disabled={pending !== null}>
              {pending !== null ? 'กำลังบันทึก…' : 'บันทึกอัปเดต'}
            </button>
            <button type="button" class="btn sm ghost" onClick={() => setOpen(false)}>
              ปิด
            </button>
          </div>
        </form>
      )}
    </>
  );
}

function UpdateBody({ u }: { u: Update }) {
  return (
    <dl class="su-upd">
      {u.yesterday && (
        <>
          <dt>ทำไปแล้ว</dt>
          <dd>{u.yesterday}</dd>
        </>
      )}
      {u.today && (
        <>
          <dt>วันนี้</dt>
          <dd>{u.today}</dd>
        </>
      )}
      {u.blockers && (
        <>
          <dt class="blk">ติดอยู่</dt>
          <dd class="blk">{u.blockers}</dd>
        </>
      )}
    </dl>
  );
}

function UpdateList({ meet, pid }: { meet: MeetView; pid: PidOf }) {
  if (!meet.updates.length) return null;
  return (
    <section class="su-list" aria-label="อัปเดตของทุกคน">
      <h3>อัปเดตของทุกคน</h3>
      {meet.updates.map((u) => (
        <article key={u.uid} class="su-card">
          <header>
            <Portrait pid={pid(u.uid, u.name)} />
            <b>{u.name}</b>
            <time>{u.day === meet.day ? `วันนี้ ${clock(u.at)}` : thaiDay(u.day)}</time>
          </header>
          <UpdateBody u={u} />
        </article>
      ))}
    </section>
  );
}

function SummaryCard({
  house,
  sum,
  compact,
  onReview,
  onLine,
}: {
  house: HouseSession;
  sum: Summary;
  compact: boolean;
  onReview?: () => void;
  onLine?: () => void;
}) {
  return (
    <article class={`su-sum${compact ? ' compact' : ''}`}>
      <header>
        <b>Daily {summaryPeriod(sum)}</b>
        <button type="button" class="btn xs" onClick={() => void copyText(summaryText(sum), 'คัดลอกสรุปแล้ว')}>
          <Icon name="copy" />
          คัดลอกสรุป
        </button>
      </header>
      <small>
        จับเวลา {sum.turns.filter((t) => t.secs !== null && !t.skipped).length} จาก {sum.turns.length} คิว
      </small>
      {sum.lineReview && !sum.line && onLine && sum.by.uid === house.uid && (
        <button
          type="button"
          class="btn primary sm"
          aria-haspopup="dialog"
          disabled={house.status.value !== 'open'}
          onClick={onLine}
        >
          ตรวจสรุปก่อนส่ง LINE
        </button>
      )}
      {sum.line && (
        <small role="status">
          {sum.line === 'sent'
            ? 'ส่งสรุปไป LINE แล้ว'
            : sum.line === 'sending'
              ? 'กำลังส่งสรุปไป LINE'
              : 'ยืนยันการส่งไม่ได้ ตรวจใน LINE ก่อนส่งเอง'}
        </small>
      )}
      {sum.slackReview &&
        !sum.slack &&
        onReview &&
        (sum.by.uid === house.uid ? (
          <button
            type="button"
            class="btn primary sm"
            aria-haspopup="dialog"
            disabled={house.status.value !== 'open'}
            onClick={onReview}
          >
            ตรวจสรุปก่อนส่ง Slack
          </button>
        ) : (
          <small role="status">ยังไม่ได้ส่งไป Slack · รอ {sum.by.name} ตรวจสรุป</small>
        ))}
      {sum.slack && (
        <small role="status">
          {sum.slack === 'sent'
            ? 'ส่งสรุปไป Slack แล้ว'
            : sum.slack === 'sending'
              ? 'กำลังส่งสรุปไป Slack'
              : 'ยืนยันการส่งไม่ได้ เช็กใน Slack ก่อนส่งเอง'}
        </small>
      )}
      {house.speechEnabled.value && <Transcript house={house} sum={sum} />}
      {!compact && (
        <>
          <ul class="su-turns">
            {sum.turns.map((t, i) => (
              <li key={`${t.uid}-${i}`}>
                {t.name}
                <span>{t.skipped ? 'ข้าม' : t.secs === null ? 'ยังไม่ถึงคิว' : mmss(t.secs)}</span>
              </li>
            ))}
          </ul>
          {sum.blockers.length > 0 ? (
            <ul class="su-blockers" aria-label="เรื่องที่ติดอยู่">
              {sum.blockers.map((b) => (
                <li key={b.uid}>
                  <b>{b.name}</b> {b.text}
                </li>
              ))}
            </ul>
          ) : (
            <p class="muted">ไม่มีปัญหาที่บันทึกไว้</p>
          )}
        </>
      )}
    </article>
  );
}

const DueDate = lazyOf(() => import('./MeetSend').then((m) => m.DueDate), null);
// from the meeting to the task board (ADR 0051): loaded in houses with speech, when the panel is on the screen
const MeetPlanStrip = lazyOf(() => import('./MeetPlan').then((m) => m.MeetPlanStrip), null);
const SpeakerCards = lazyOf(() => import('./MeetPlan').then((m) => m.SpeakerCards), null);

const LIST_TEXT: Record<ListName, { add: string; empty: string; label: string }> = {
  agenda: { add: 'เพิ่มวาระ เช่น สรุปงานสัปดาห์นี้', empty: 'ยังไม่มีวาระ เพิ่มเรื่องที่จะคุยได้เลย', label: 'วาระ' },
  todo: { add: 'งานที่ต้องทำ เช่น ส่งรายงานวันศุกร์', empty: 'ยังไม่มีงาน จดสิ่งที่ตกลงกันไว้ที่นี่', label: 'งาน' },
};

/** A transcript excerpt is a local draft. Only an explicit save uses the ordinary task or standup flow. */
function MeetingDraft(props: {
  house: HouseSession;
  members: Member[];
  list?: ListName;
  source?: { line: MeetChat; append: (field: number, text: string) => boolean; close: () => void };
}) {
  const { house, source } = props;
  const self = me.value!;
  const [text, setText] = useState(source?.line.text ?? '');
  const [target, setTarget] = useState<string>(props.list ?? 'todo');
  const list = target === 'todo' || target === 'agenda' ? target : null;
  const max = list ? ITEM_TEXT_MAX : UPDATE_TEXT_MAX;
  const [who, setWho] = useState('');
  const [due, setDue] = useState('');
  const editor = useRef<HTMLTextAreaElement>(null);
  useEffect(() => editor.current?.focus(), []);
  const people = [...new Map([...props.members, ...house.roster.value, self].map((p) => [p.uid, p])).values()];
  const names = [...new Set(people.map((p) => p.name))];
  const matches = people.filter((p) => p.name === who.trim());
  // The agenda and task schema takes a single line. Keep the original draft until submit.
  const value = (list ? text.replace(/\p{Cc}/gu, ' ') : text).trim();
  const ok = !!value && value.length <= max && (!source || !list || house.status.value === 'open');
  return (
    <form
      class={source ? 'ml-add su-speech mt-tools' : list === 'todo' ? 'ml-add mtk-add' : 'ml-add'}
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        if (!list) {
          if (source?.append(Number(target), value)) source.close();
          else toast(`ข้อความรวมเกิน ${UPDATE_TEXT_MAX} ตัวอักษร ย่อร่างก่อนเพิ่ม`);
          return;
        }
        const assignee = list === 'todo' && matches.length === 1 ? matches[0]?.uid : undefined;
        house.send({
          t: 'mt.add',
          list,
          text: value,
          who: list === 'todo' ? who.trim() : '',
          ...(assignee ? { assignee } : {}),
          ...(list === 'todo' && due ? { due } : {}),
        });
        setText('');
        setWho('');
        setDue('');
        source?.close();
      }}
    >
      {source ? (
        <>
          <label>
            ร่างจากเสียง · {source.line.name} · {clock(source.line.at)}
            <textarea ref={editor} rows={4} value={text} onInput={(e) => setText(e.currentTarget.value)} />
          </label>
          <label>
            นำร่างไปใช้กับ
            <select value={target} onChange={(e) => setTarget(e.currentTarget.value)}>
              <option value="todo">งานที่ต้องทำ</option>
              <option value="agenda">วาระประชุม</option>
              <option value="0">สแตนด์อัป · ทำไปแล้ว</option>
              <option value="1">สแตนด์อัป · วันนี้</option>
              <option value="2">สแตนด์อัป · ติดอะไรไหม</option>
            </select>
          </label>
          {value.length > max && <small role="alert">ย่อข้อความให้เหลือไม่เกิน {max} ตัวอักษร</small>}
          <small>{list ? 'ตรวจทานก่อนบันทึก ทุกคนในบ้านจะเห็นรายการนี้' : 'ตรวจร่างก่อนบันทึก ทุกคนในบ้านจะเห็นอัปเดตนี้'}</small>
        </>
      ) : (
        <input
          aria-label={LIST_TEXT[list!].add}
          placeholder={LIST_TEXT[list!].add}
          maxLength={ITEM_TEXT_MAX}
          value={text}
          onInput={(e) => setText((e.target as HTMLInputElement).value)}
        />
      )}
      {list === 'todo' && (
        <>
          <input
            aria-label="ใครทำ"
            placeholder="ใครทำ"
            list="meet-names"
            maxLength={24}
            value={who}
            onInput={(e) => setWho((e.target as HTMLInputElement).value)}
          />
          <datalist id="meet-names">
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <DueDate value={due} onPick={setDue} />
          {matches.length > 1 && <small>มีคนชื่อซ้ำ งานนี้จะระบุแค่ชื่อ</small>}
        </>
      )}
      <button type="submit" class="btn primary sm" disabled={!ok}>
        {!source ? 'เพิ่ม' : list ? `เพิ่ม${LIST_TEXT[list].label}` : 'ใส่ในร่างอัปเดต'}
      </button>
      {source && (
        <button type="button" class="btn sm" onClick={source.close}>
          ยกเลิกร่าง
        </button>
      )}
    </form>
  );
}

function ListPanel(props: {
  house: HouseSession;
  meet: MeetView;
  list: ListName;
  staff: boolean;
  members: Member[];
  onOpenCard?: (board: number, card: number) => void;
}) {
  const { house, meet, list, staff } = props;
  const self = me.value!;
  const items: Item[] = meet[list];
  const t = LIST_TEXT[list];
  return (
    <div class="ml">
      <MeetingDraft house={house} members={props.members} list={list} />
      {items.length === 0 ? (
        <p class="muted">{t.empty}</p>
      ) : list === 'todo' ? (
        <TaskItems
          house={house}
          meet={meet}
          uid={self.uid}
          staff={staff}
          pid={pidResolver(house, props.members)}
          onOpenCard={props.onOpenCard}
        />
      ) : (
        <ul class="ml-items" aria-label={t.label}>
          {items.map((i) => (
            <li key={i.id} class={i.done ? 'done' : ''}>
              <label>
                <input
                  type="checkbox"
                  checked={i.done}
                  onChange={(e) => house.send({ t: 'mt.done', id: i.id, done: (e.target as HTMLInputElement).checked })}
                />
                <span>{i.text}</span>
              </label>
              <small>
                {i.who ? `${i.who} · ` : ''}
                {i.name}
              </small>
              {(i.uid === self.uid || staff) && (
                <button
                  type="button"
                  class="icon-btn"
                  aria-label={`ลบ ${i.text}`}
                  onClick={() => house.send({ t: 'mt.del', id: i.id })}
                >
                  <Icon name="trash" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {(items.length > 0 || house.transcript.value.length > 0) && <CopyMinutes house={house} meet={meet} />}
    </div>
  );
}
