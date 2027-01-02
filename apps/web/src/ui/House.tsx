import { batch, computed, effect, signal, untracked, useComputed, useSignal, useSignalEffect } from '@preact/signals';
import { gameInfoOfTable } from '@tangwong/games';
import { currentTurn, MEET_ZONE, type MeetView, nextDaily } from '@tangwong/meeting';
import type { HouseView, Member, Status, TableSummary, ThrowItem } from '@tangwong/protocol';
import {
  areaOfZone,
  areaZone,
  carOfZone,
  EMOTES,
  houseDayStart,
  houseTheme,
  isMeetRoomZone,
  isRoomZone,
  POKE_GAP_MS,
  plateText,
  roomVoiceLabel,
  roomZone,
} from '@tangwong/protocol';
import { type ComponentChildren, Fragment } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as A from '../art/art.js';
import { DECOR_BY_ID } from '../art/decor';
import { gamesAtSpot, installed, installedAtSpot, installedForTable } from '../games';
import type { TableVoice } from '../games/kit';
import { TableContext } from '../games/kit/Watchers';
import { ApiError, api, errorText } from '../lib/api';
import { armAudioUnlock } from '../lib/audio-unlock';
import {
  type AwayTarget,
  awayCard,
  awayDue,
  awayOpen,
  awayRows,
  awaySince,
  readSnap,
  whenText,
  writeSnap,
} from '../lib/away';
import { parseMsgParam } from '../lib/chat-links';
import { type ChatSoundKind, chatSound } from '../lib/chat-sound';
import { covered } from '../lib/covered';
import { dndNote, dndOn } from '../lib/dnd';
import { entryPlan } from '../lib/entry-plan';
import { freshMembers } from '../lib/fresh-members';
import { HouseSession, type LeaveGoal, takeOverNext } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { lazyScreen } from '../lib/lazy-screen';
import { endLoanVisit, loadLoans, loanText, myLoans, offersFor, owedLine } from '../lib/loans';
import { HELP, manualAt, openManual } from '../lib/manual';
import { CAN_SHARE_SCREEN, LocalMedia } from '../lib/media';
import { MediaPrivacy } from '../lib/media-privacy';
import { bindSfx } from '../lib/mixer';
import { MusicPlayer } from '../lib/music';
import { newYearNow } from '../lib/new-year';
import { pollWhileVisible } from '../lib/poll';
import { pollCardHidden } from '../lib/poll-map';
import { loadReportNews } from '../lib/report-news';
import { Mesh } from '../lib/rtc';
import { readSideFold, saveSideFold } from '../lib/side-fold';
import { finishSignOut } from '../lib/sign-out';
import { staleBusy } from '../lib/stale-build';
import { chatRoom, forgetHouse, knownHouses, me, mode, navigate, rememberHouse, setMode, toast } from '../lib/store';
import { callClock, callTag, closeTabNotice, type HeardCall, type HeardChat, showTabNotice } from '../lib/tab-notice';
import { replayTour, tourOpen, tourSeen } from '../lib/tour';
import { fmt, storeGet, storeSet, takeParam } from '../lib/util';
import { keepVideoVisible } from '../lib/video-awake';
import { mountVoiceCheck, voiceLog } from '../lib/voicecheck';
import { NewDot, SupportDialog } from '../modules/support';
import { clearDecorUndo, decorResultToast } from '../world/decor-tools';
import { type Activity, EMOJI, HAMMOCK, ITEMS, type MeetMarks, STATUS_HEX, STATUS_TEXT, World } from '../world/engine';
import { FLOOR_NAMES, isLevel } from '../world/levels';
import { ensurePerson, pidOf } from '../world/people';
import { AreaButton } from './Areas';
import { BellPanel } from './BellPanel';
import { BoardModal } from './Board';
import { BoardSetCard } from './BoardSetCard';
import { CallOverlay, CamStage, camPick, ScreenStage } from './Call';
import { CallerCard } from './CallerCard';
import { CarHud } from './CarHud';
import { ConfirmButton, Icon, Modal, OffMark, type Panel, PanelContext, Portrait } from './common';
import type { DecorHooks } from './Decorate';
import { DecorUndoBar, MoveBar } from './DecorBars';
import { DeskInbox, DeskNote } from './DeskNote';
import { DeskCard, DeskEditPanel, DeskToolbar } from './Desks';
import { DndBar } from './Dnd';
import { FightButton, FightSlots, ShopWindow } from './Fight';
import { FxBadge } from './FxBadge';
import { GameInviteLayer } from './GameInvite';
import { GamesModal } from './Games';
import { hosting } from './GuestInvite';
import { BreakModal, HelpModal } from './HouseHelp';
import { HouseTitle, ManageMenu } from './HouseTools';
import { JournalModal, useHouseDay } from './Journal';
import { LeagueModal } from './League';
import { LeaveConfirm } from './LeaveConfirm';
import { LifeScene } from './LifeScene';
import { MapCard } from './MapCard';
import { MediaProtection } from './MediaProtection';
import { MeetBoardPanel, MeetCard, MeetingHud, MeetingRoom, type MeetMode, type MeetTab } from './Meeting';
import { MeetingCapture } from './MeetingCapture';
import { InviteModal, MembersModal, mayManageMember, roleName } from './Members';
import { NextEvent } from './NextEvent';
import { OfficeStatus } from './OfficeActivities';
import { PersonVolume } from './PersonVolume';
import { autoPip, closePip, PIP_SUPPORTED, pipOpen, togglePip } from './PipPopup';
import { PollMapCard } from './PollMapCard';
import { PoseRow } from './PoseMenu';
import { ProfileForm } from './Profile';
import { usePushRefresh } from './Push';
import {
  KnockVisitor,
  knockMeeting,
  ownErrorText,
  PlateCard,
  PrivateRoomCard,
  RoomCards,
  SharedRoomCard,
} from './Rooms';
import { lastVisit, SocialNotices } from './SocialNotices';
import { SpotPicker } from './SpotPicker';
import { takeGoal } from './StartGoal';
import { StatusPop } from './StatusPop';
import { TablePicker, TableRulesModal, TablesModal } from './Tables';
import { Joystick } from './Touch';
import { chooseDisplay, houseDisplay, ViewPicker } from './ViewPicker';
import { VolumeMixer } from './VolumeMixer';

// shown once per person (the tour) or once per visit (the away card): fetched, with their CSS, only when about to show
// the voice settings panel and its look load when it is first opened
const VoicePop = lazyOf(() => import('./Voice').then((m) => m.VoicePop), null);
const HostVisit = lazyOf(() => import('./Visit').then((m) => m.Visit));
const Tour = lazyOf(() => import('./Tour').then((m) => m.Tour), null);
const FridgeMenu = lazyOf(() => import('./FridgeMenu').then((m) => m.FridgeMenu), null);
const DrawGuessModal = lazyOf(() => import('./DrawGuessModal').then((m) => m.DrawGuessModal), null);
const Manual = lazyOf(() => import('./Manual').then((m) => m.Manual), null);
const AwayCard = lazyOf(() => import('./AwayCard').then((m) => m.AwayCard), null);
const OffLine = lazyOf(() => import('./OffDays').then((m) => m.OffLine), null);
const Subscription = lazyOf(() => import('./Subscription').then((m) => m.Subscription));

import { parseTaskParam } from './tasks/link';

const TaskBoards = lazyOf(() => import('./tasks/TaskBoards').then((m) => m.TaskBoards));
const MeetPlanNotice = lazyOf(() => import('./MeetPlan').then((m) => m.MeetPlanNotice), null);
const MeetPlanDialog = lazyOf(() => import('./MeetPlanDialog').then((m) => m.MeetPlanDialog), null);
const LeaveForms = lazyOf(() => import('./LeaveForms').then((m) => m.LeaveForms));
const ScheduleModal = lazyOf(() => import('./Schedule').then((m) => m.ScheduleModal));
const FestivalPanel = lazyOf(() => import('./FestivalPanel').then((m) => m.FestivalPanel));
const AreaPanel = lazyOf(() => import('./AreaPanel').then((m) => m.AreaPanel), null);
// the countdown over the map: fetched only from 29 December to 2 January
const NewYear = lazyOf(() => import('./NewYear').then((m) => m.NewYear), null);
const Activities = lazyOf(() => import('./Activities').then((m) => m.Activities));
const GameGallery = lazyScreen(
  'วงเกม',
  () => import('./GameGallery').then((m) => m.GameGallery),
  (p) => p.onClose(),
  'panel',
);
const SimpleView = lazyScreen(
  'มุมมองแบบง่าย',
  () => import('./SimpleView').then((m) => m.SimpleView),
  () => chooseDisplay('map'),
);
const HouseCalendar = lazyScreen(
  'ปฏิทิน',
  () => import('./Calendar').then((m) => m.Calendar),
  (p) => p.onClose(),
  'panel',
);
const OfficeView = lazyScreen(
  'ออฟฟิศ 3D',
  () => import('./OfficeView').then((m) => m.OfficeView),
  () => chooseDisplay('map'),
);

// The map, call and game controls remain usable while chat downloads on first open.
const ChatPanel = lazyScreen(
  'แชท',
  () => import('./Chat').then((m) => m.ChatPanel),
  (p) => p.onClose(),
  'panel',
);

// Parts that most visits never open load their own chunk when first drawn.
const BuildPanel = lazyOf(() => import('./BuildRooms').then((m) => m.BuildPanel));
const DecorPanel = lazyOf(() => import('./Decorate').then((m) => m.DecorPanel));
const DecorToolbar = lazyOf(() => import('./Decorate').then((m) => m.DecorToolbar), null);
const MusicCard = lazyOf(() => import('./Music').then((m) => m.MusicCard));
const MiniMusic = lazyOf(() => import('./Music').then((m) => m.MiniMusic));
// the panel and the player are drawn from the start but show nothing until a song plays or the panel opens
const MusicPanel = lazyOf(() => import('./Music').then((m) => m.MusicPanel), null);
const MusicHost = lazyOf(() => import('./Music').then((m) => m.MusicHost), null);

/** The statuses offered in the menu (busy is only kept for older clients). */
/** Phones and tablets (touch-first, no hover) freeze pages that are not on screen; computers do not. */
const dropsInBackground = () =>
  matchMedia('(pointer: coarse) and (hover: none)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/** How long a poke rings (it stops sooner when the person answers or touches the page). */
const POKE_RING_MS = 12_000;
/** A call rings until it is answered or the caller hangs up; after this long it rings more softly. */
const CALL_QUIET_MS = 30_000;
/** A label above the name clears itself after this long. */
const LABEL_TTL = 8 * 3600_000;
const loadLabel = (): string => {
  const saved = storeGet<{ text: string; until: number } | null>('tw-label', null);
  return saved && saved.until > Date.now() ? saved.text : '';
};
type ModalName =
  | 'subscription'
  | 'games'
  | 'gallery'
  | 'drawguess'
  | 'cal'
  | 'sched'
  | 'league'
  | 'board'
  | 'tasks'
  | 'leave'
  | 'invite'
  | 'members'
  | 'journal'
  | 'tables'
  | 'break'
  | 'report'
  | 'help'
  | 'volume'
  | 'meet'
  | 'areas'
  | null;

/** The five nav buttons. A group's sections share one full-screen panel with a switch in its bar. */
const GROUPS = [
  { title: 'เล่น', icon: 'cards', tabs: ['gallery', 'league', 'activities'] },
  { title: 'นัด', icon: 'calendar', tabs: ['cal', 'meet', 'sched'] },
  { title: 'งาน', icon: 'check', tabs: ['tasks', 'board'] },
  { title: 'สมาชิก', icon: 'friends', tabs: ['members'] },
] as const;
const SECTIONS = {
  gallery: ['วงเกม', 'cards'],
  league: ['ลีก', 'trophy'],
  activities: ['กิจกรรม', 'star'],
  cal: ['ปฏิทิน', 'calendar'],
  meet: ['ประชุม', 'meet'],
  sched: ['นัดวง', 'cards'],
  tasks: ['งาน', 'check'],
  board: ['บอร์ด', 'note'],
  members: ['สมาชิก', 'friends'],
} as const;
type Section = keyof typeof SECTIONS;

/** Fetch the relay passwords again this often (the house hands out ones that last 12 hours). */
const ICE_REFRESH_MS = 2 * 3600_000;

type PopName = 'emote' | 'throw' | 'more' | 'voice' | 'bell' | 'status' | null;

/** Stands in for the world's list of who I hear until the map has started. */
const emptyNearby = signal<number[]>([]);

/** Loads the house (joining with an invite when needed), then shows the live house. */
export function HouseApp({ id, invite }: { id: string; invite: string | null }) {
  useEffect(() => {
    void loadReportNews();
  }, []);
  const [view, setView] = useState<HouseView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const uid = me.peek()?.uid;
    if (!uid) return;
    let alive = true;
    // An invitation changes membership. Never submit it or apply a result after leaving or switching accounts.
    const current = () => alive && me.peek()?.uid === uid;
    (async () => {
      let h: HouseView;
      let joined = false;
      try {
        h = await api.house(id);
      } catch (e) {
        if (!current()) return;
        if (e instanceof ApiError && e.code === 'not_member' && invite) {
          try {
            h = await api.join(id, invite);
            joined = true;
          } catch (e2) {
            if (current()) setError(errorText(e2));
            return;
          }
        } else {
          if (e instanceof ApiError && (e.code === 'banned' || e.code === 'no_house')) forgetHouse(id);
          setError(errorText(e));
          return;
        }
      }
      if (!current()) return;
      if (joined) toast(`ยินดีต้อนรับเข้าบ้าน ${h.name}`);
      rememberHouse({ id: h.id, name: h.name, role: h.role, at: Date.now() });
      if (invite) {
        const url = new URL(location.href);
        url.searchParams.delete('invite');
        navigate(`/h/${id}${url.search}`, true);
      }
      setView(h);
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  if (error)
    return (
      <main class="center-page">
        <div class="px notice-card">
          <h2>เข้าบ้านไม่ได้</h2>
          <p>{error}</p>
          <button type="button" class="btn primary" onClick={() => navigate('/')}>
            กลับหน้าแรก
          </button>
        </div>
      </main>
    );
  if (!view)
    return (
      <main class="center-page">
        <p class="muted">กำลังเปิดบ้าน…</p>
      </main>
    );
  return <HouseShell view={view} />;
}

/**
 * Places of the first house's map, in the order the side panel and the games tab used to list them (the meeting room first).
 * Spots like the board count as under the house.
 */
const ROOMS = ['meet', 'whisper', 'pok', 'dummy', 'tv', 'hammock', 'checkers', 'kitchen', 'stairs', 'under', 'yard'];
/**
 * The open floor under the house: its corners (the TV corner, the kitchen, the stairs, the hammock) and the game spots are
 * only labels and the places of the games (no voice rule: people hear each other by distance there, see hearing.ts), so
 * the side panel lists them as one place, ใต้ถุน. The whisper room and the meeting rooms really are private, so they stay apart.
 */
const UNDER_SPOTS = new Set(['pok', 'dummy', 'checkers', 'tv', 'hammock', 'kitchen', 'stairs', 'board', 'wdoor']);
/** The places the room list of the side panel shows for the first house's map (a v2 house has no built-in meeting room). */
const PANEL_ROOMS = ['meet', 'whisper', 'under', 'yard'];
/** The first house of the house I am in (its map version), also while I am out in an area, whose map has none of this. */
let home = A.placesOf('v1');
/** The ones this house's map has: a v2 house has no built-in meeting room and no hammock. */
const roomsOfMap = () =>
  ROOMS.filter((z) => (z !== 'meet' || home.meet) && (z !== 'hammock' || home.hammock) && (home.base || z === 'yard'));
// (a v3 house has no first house: its places are only the rooms it built, and what is between them)
const panelRoomsOfMap = () => PANEL_ROOMS.filter((z) => (z !== 'meet' || home.meet) && (home.base || z === 'yard'));
const roomOf = (zone: string) => (UNDER_SPOTS.has(zone) ? 'under' : zone);
/** The corner a person stands in, when the panel lists them under ใต้ถุน (the TV corner, the kitchen, the stairs). */
const spotOf = (zone: string) =>
  UNDER_SPOTS.has(zone) && zone !== 'under' ? home.zones.find((z) => z.id === zone)?.name : undefined;
/** Rooms built with สร้างห้อง (zone ids rm<id>), kept here so the room list can name them. */
let builtRooms: readonly { id: number; name: string }[] = [];
/** What the areas beside the house (ADR 0053) are called, kept here like the built rooms. */
let areaTitle = (_id: number) => '';
const roomName = (zone: string) =>
  areaOfZone(zone)
    ? areaTitle(areaOfZone(zone))
    : isLevel(zone)
      ? FLOOR_NAMES[zone]
      : zone === 'yard'
        ? home.base
          ? A.YARD.name
          : 'ทางเดิน'
        : zone === 'under'
          ? A.UNDER.name
          : ([...home.zones, ...home.gameAreas].find((z) => z.id === zone)?.name ??
            (carOfZone(zone) ? 'ในรถ' : null) ??
            (isRoomZone(zone)
              ? builtRooms.find((r) => roomZone(r.id) === zone)?.name || `ห้อง ${zone.slice(2)}`
              : null) ??
            A.UNDER.name);

/** The small picture in front of the game name on the tag over a player's head. */
const GAME_ICON: Record<string, string> = {
  pokdeng: '🃏',
  dummy: '🃏',
  xo: '❌',
  hos: '⚫',
  chess: '♟️',
  makruk: '♟️',
  spy: '🕵️',
};

const HOUSE_ERRORS: Record<string, string> = {
  badge_locked: 'ยังไม่ได้รับเข็มกลัดนี้',
  thanks_target: 'ส่งคำขอบคุณได้เฉพาะเพื่อนในบ้านนี้',
  thanks_today: 'วันนี้ขอบคุณแล้ว ส่งอีกครั้งได้หลังเที่ยงคืนเวลาไทย',
  set_no_table: 'วงเกมนี้เต็มแล้ว ลบโต๊ะเดิมก่อนเพิ่มโต๊ะใหม่',
  desk_full: 'โต๊ะเต็มแล้ว เอาของออกก่อน',
  off_desk: 'วางนอกโต๊ะไม่ได้',
  desk_overlap: 'ทับของอื่น',
  bad_item: 'ของชิ้นนี้วางบนโต๊ะไม่ได้',
  rate_limited: 'ส่งถี่เกินไป รอสักครู่',
  sched_time: 'เลือกเวลาในอนาคตไม่เกิน 30 วัน',
  sched_full: 'ตั้งส่งครบ 20 ข้อความแล้ว ยกเลิกข้อความเดิมก่อน',
  group_full: 'กลุ่มคุยเต็มแล้ว (สูงสุด 8 คน รวมคนที่ชวนไว้)',
  car_moving: 'รอรถจอดก่อน',
  car_full: 'รถเต็มแล้ว',
  car_far: 'เดินเข้าไปใกล้รถก่อน',
  car_in_use: 'มีคนนั่งอยู่ในรถคันนี้',
  not_invited: 'ไม่ได้รับเชิญเข้ากลุ่มนี้ หรือกลุ่มจบไปแล้ว',
  not_allowed: 'คุณไม่มีสิทธิ์ทำรายการนี้',
  bad_pics: 'เลือกรูปที่คุณอัปโหลดให้ทั้งบ้านเห็นเท่านั้น',
  no_note: 'โน้ตนี้ถูกลบแล้ว',
  empty_note: 'เขียนข้อความหรือแนบรูปก่อนแปะโน้ต',
  empty_comment: 'เขียนความคิดเห็นหรือแนบรูปก่อนส่ง',
  note_pins_full: 'ปักหมุดครบแล้ว ถอนหมุดเดิมก่อนปักเพิ่ม',
  bad_time: 'นัดทุกครั้งต้องอยู่ภายใน 60 วันข้างหน้า',
  bad_destination: 'ไม่พบห้องหรือโต๊ะที่เลือกในบ้านนี้',
  too_many_events: 'นัดเต็มแล้ว ลบนัดเก่าก่อน',
  no_event: 'ไม่พบนัดนี้ อาจถูกยกเลิกหรือผ่านไปแล้ว',
  dg_need_players: 'วาดทายคำต้องมีอย่างน้อย 2 คนในวง',
  dg_not_player: 'กดเข้าวงก่อน',
  dg_full: 'วงวาดทายคำเต็มแล้ว',
  dg_running: 'กำลังเล่นอยู่',
  dg_skipped: 'เปลี่ยนคำได้ครั้งเดียวต่อตา',
  dg_guessed: 'มีคนทายถูกแล้ว เปลี่ยนคำไม่ได้',
  dg_too_many_strokes: 'กระดานเต็มแล้ว ล้างก่อนวาดต่อ',
  dg_not_allowed: 'เฉพาะคนเริ่มเกมหรือผู้ดูแลบ้านที่ทำได้',
  mt_not_in_room: 'เข้าห้องประชุมก่อน',
  mt_not_locked: 'ห้องประชุมไม่ได้ล็อกแล้ว เข้าได้เลย',
  mt_no_knock: 'มีคนตอบแล้ว หรือคนเคาะออกไปแล้ว',
  mt_standup_running: 'กำลังสแตนด์อัปอยู่แล้ว',
  mt_no_standup: 'สแตนด์อัปจบไปแล้ว',
  mt_already_queued: 'คุณอยู่ในคิวพูดแล้ว',
  mt_empty_update: 'เขียนอย่างน้อยหนึ่งช่อง',
  mt_empty_item: 'เขียนข้อความก่อน',
  mt_list_full: 'รายการเต็มแล้ว ลบบางข้อหรือทำเครื่องหมายว่าเสร็จ',
  mt_no_item: 'รายการนี้ถูกลบไปแล้ว',
  mt_not_allowed: 'คุณไม่มีสิทธิ์ทำรายการนี้',
  mt_board_full: 'ไวท์บอร์ดเต็มแล้ว ล้างกระดานก่อน',
  mt_bad_time: 'เวลาไม่ถูกต้อง',
  mt_bad_secs: 'เวลาต่อคนไม่ถูกต้อง',
  music_full: 'คิวเพลงเต็มแล้ว (100 เพลง) ลบบางเพลงออกก่อน',
};

/** Whatever game the table belongs to, drawn by that game's own screen. */
/**
 * One row of the people list. Who is talking changes several times a second while a conversation goes on; read in here,
 * only that person's row is drawn again and not the whole house screen around it.
 */
function TalkRow(p: { talking: () => boolean; row: (talking: boolean) => ComponentChildren }) {
  return <>{p.row(p.talking())}</>;
}

/** Put the chat away at the moment `screen` opens (and each time it changes to another one). */
function useCloseAsOpens(screen: unknown, close: () => void) {
  useEffect(() => {
    if (screen) close();
  }, [screen]);
}

function GameScreen(p: {
  table: string;
  houseId: string;
  house: HouseSession;
  voice: TableVoice;
  onClose: () => void;
  onChips: () => void;
  openRules: () => void;
  spectate?: boolean;
  autoSit?: number;
}) {
  const game = installedForTable(p.table);
  if (!game) return null;
  const Screen = game.screen.Table; // loads the game's own chunk on first use
  const summary = p.house.tables.value.find((t) => t.table === p.table);
  return (
    <TableContext.Provider value={{ house: p.house, voice: p.voice }}>
      <Screen {...p} summary={summary} />
    </TableContext.Provider>
  );
}

function HouseShell({ view }: { view: HouseView }) {
  const self = me.value!;
  const rt = useMemo(() => {
    const house = new HouseSession(view.id, self.uid, view.map);
    const media = new LocalMedia();
    house.holdForClip = () => media.holdForClip();
    const mesh = new Mesh(house, media);
    // the house music goes quieter for me while my mic is on and someone (me included) is talking
    const talking = computed(() => media.mic.value && (media.loud.value || mesh.speaking.value.size > 0));
    const music = new MusicPlayer(house, talking);
    return { house, media, mesh, music, privacy: new MediaPrivacy(media), callOpenedMic: false };
  }, [view.id]);
  const { house, media, mesh, music, privacy } = rt;
  const display = houseDisplay.value;
  const simple = display === 'simple';
  // Ending a private conversation must not put the same live tracks back into the open room.
  const stopSimpleMedia = (force = false) => {
    if (!force && houseDisplay.peek() !== 'simple') return;
    media.stopBroadcast();
  };
  // the house's map version picks the art and geometry everything below reads (A.PROMPTS …); a no-op when it is current
  // (in an area, ADR 0053, the engine has set its bare v3 land: leave that in place)
  home = A.placesOf(house.map.value, house.layout.value.fuse);
  A.useMap(house.area.value ? 'v3' : house.map.value, house.area.value ? undefined : house.layout.value.fuse);
  const status = useSignal<Status>('free');
  /** I am talking to someone right now (the same test as the green ring on my own map tile). */
  const meTalking = useComputed(() => mesh.remote.value.size > 0 && media.mic.value && media.loud.value);
  /** The desk card (a tapped office chair) and where it was tapped. */
  /** The games window was opened by ตั้งวงใหม่: a card opens another table instead of joining one. */
  const freshTable = useRef(false);
  const deskCard = useSignal<{ chair: number; x: number; y: number } | null>(null);
  /** The card of a tapped room name plate, and where it was tapped. */
  const plateCard = useSignal<{ room: number; x: number; y: number } | null>(null);
  /** One-to-one talk: who I talk with (sid, 0 for nobody), who I am asking, and who is asking me. */
  const pair = useSignal(0);
  const asking = useSignal(0);
  const incoming = useSignal(0);
  // Keep the explicit media choice for the lifetime of the invitation, even after switching views.
  const simpleTalk = useRef(false);
  const resetTalk = () => {
    if (pair.peek()) stopSimpleMedia(simpleTalk.current);
    simpleTalk.current = false;
    batch(() => {
      pair.value = 0;
      asking.value = 0;
    });
  };
  /** Group talk: an invitation to me, and the picker dialog (sids ticked at the start; null = closed). */
  const grpInvite = useSignal<{ id: number; from: number; members: number[] } | null>(null);
  const grpPick = useSignal<number[] | null>(null);
  const simpleGroup = useRef(0);
  /** "What I'm up to" above my name, and the draft typed in the status menu. */
  const label = useSignal(loadLabel());
  /** The page is in the background (phones freeze it soon after): friends see it on my name tag. */
  const labelDraft = useSignal(label.value);
  const inCall = useSignal(false);
  const openCallMic = () => {
    if (media.mic.peek()) return;
    rt.callOpenedMic = true;
    void media.setMic(true);
  };
  const callOpen = useSignal(false);
  /** How we sit in the meeting room: the full-screen meeting, or on the map with a panel beside it. */
  const meetMode = useSignal<MeetMode>(storeGet<MeetMode>('tw-meet-mode', 'online'));
  const meetTab = useSignal<MeetTab>('standup');
  /** The meeting whiteboard over the map (in-room view). */
  const boardOpen = useSignal(false);
  /** The view chosen on the way in, applied once the character is inside the room. */
  const pendingMode = useRef<MeetMode | null>(null);
  /** The way in to the meeting switched the mic on (switched off again if the locked room sends me back). */
  const meetMicOn = useRef(false);
  const leaving = useSignal(false);
  const approvedExit = useRef<string | null>(null);
  const locked = useSignal(false);
  const deaf = useSignal(false);
  const table = useSignal<string | null>(null);
  /** How the table screen opens: watching only ("ดูเกม"), or sitting at the seat of the set's chair I took. */
  const tableOpts = useSignal<{ spectate?: boolean; autoSit?: number }>({});
  /** The card of a board-game set (its furniture id, and where it was clicked). */
  const setCard = useSignal<{ id: number; x: number; y: number } | null>(null);
  /** Choosing between several tables of one game. */
  const pick = useSignal<string | null>(null);
  /** The map spot being asked which of its games to play (the OX spot offers OX, ฮอส, หมากรุกสากล and หมากรุกไทย). */
  const spotPick = useSignal<string | null>(null);
  /** The rules sheet of the table we sit at. */
  const rulesOpen = useSignal(false);
  const modal = useSignal<ModalName>(null);
  useEffect(
    () => () => {
      if (hosting.peek()?.id === view.id) hosting.value = null;
    },
    [view.id],
  );
  const guestFolded = useSignal(false);
  const inGuestRoom = hosting.value?.id === view.id && !guestFolded.value;
  useLayoutEffect(() => {
    if (!inGuestRoom) return;
    modal.value = null;
    return media.holdBroadcast();
  }, [inGuestRoom, media]);
  const scheduleLink = useSignal('');
  useEffect(() => {
    // A reminder tapped while this house is open should not reload a call or discard an editor.
    const worker = navigator.serviceWorker;
    const reminder = ({ data }: MessageEvent) => {
      const cal = data?.type === 'tw:cal';
      if (
        !(cal || data?.type === 'tw:event') ||
        data.house !== view.id ||
        !Number.isSafeInteger(data.id) ||
        data.id < (cal ? 0 : 1)
      )
        return;
      if (cal) {
        // the bell has it too, so nothing that is open has to give way
        if (!modal.peek() || modal.peek() === 'cal') goNotice({ k: 'cal', id: data.id });
        return;
      }
      if (modal.peek() && modal.peek() !== 'sched') {
        house.notify('แจ้งเตือนนัดวง', 'event', { target: { k: 'events', id: data.id } });
        return;
      }
      scheduleLink.value = `event=${data.id}`;
      modal.value = 'sched';
    };
    worker?.addEventListener('message', reminder);
    return () => worker?.removeEventListener('message', reminder);
  }, [house]);
  useEffect(() => {
    if (modal.peek() !== 'sched') scheduleLink.value = '';
  }, [modal.value]);
  // the leave form (ADR 0043): in the “อื่น ๆ” menu and as /ลา once the house uses it (or for who may set it up)
  const leaveBadge = house.lvBadge.value;
  const leaveOn = leaveBadge.on || house.can('forms');
  const openLeave = (at: LeaveGoal) => {
    house.openLeave.value = at;
    modal.value = 'leave';
  };
  const activityTab = useSignal('');
  const panelSwitched = useRef(false);
  const openActivity = (tab: string) => {
    sideOpen.value = false;
    modal.value = null;
    activityTab.value = tab;
    if (tab === 'gifts' || tab === 'catchup') void refreshMembers();
  };
  /** A tap on a bell line or a row of "ระหว่างที่คุณไม่อยู่": go to the thing it is about. */
  const goNotice = (t: AwayTarget) => {
    if (t.k === 'tab') {
      openActivity(t.tab);
      return;
    }
    if (t.k === 'events') {
      scheduleLink.value = t.id ? `event=${t.id}` : '';
      modal.value = 'sched';
      return;
    }
    if (t.k === 'task') {
      house.tasks.goTo(t.board, t.card);
      modal.value = 'tasks';
      return;
    }
    if (t.k === 'cal') {
      house.openCal.value = t;
      modal.value = 'cal';
      return;
    }
    if (t.k === 'note') {
      house.openNote.value = t.id;
      modal.value = 'board';
      return;
    }
    house.jump.value = {
      ...(t.dm !== undefined ? { dm: t.dm } : { ch: t.ch ?? 0 }),
      ...(t.id !== undefined ? { id: t.id } : {}),
    };
    chatOpen.value = true;
    house.chatOpen = true;
  };
  useEffect(() => {
    const url = new URL(location.href);
    // This link only opens the member list. All appointments still require explicit owner confirmation.
    if (url.searchParams.get('manage') === 'members') {
      url.searchParams.delete('manage');
      history.replaceState(history.state, '', url);
      modal.value = 'members';
      return;
    }
    const result = url.searchParams.get('calendar');
    if (!result) return;
    url.searchParams.delete('calendar');
    history.replaceState(history.state, '', url);
    toast(
      result === 'added'
        ? 'บันทึกนัดลง Google Calendar แล้ว'
        : result === 'exists'
          ? 'นัดนี้อยู่ในปฏิทินแล้ว'
          : result === 'cancelled'
            ? 'ยกเลิกการเพิ่มนัดแล้ว'
            : result === 'missing'
              ? 'การจองนี้สิ้นสุดหรือถูกยกเลิกแล้ว'
              : 'บันทึกนัดไม่ได้ ลองเปิดแบบฟอร์ม Google Calendar',
    );
    activityTab.value = 'booking';
  }, []);

  useEffect(() => () => openManual(null), []);

  /** Your name and look, edited from the status menu without leaving the house. */
  const profileOpen = useSignal(false);
  const pop = useSignal<PopName>(null);
  // the second level of the “อื่น ๆ” menu (festival, plan, tour), inside the same box
  const moreSub = useSignal(false);
  const moreSubSeen = useRef(false);
  useEffect(() => {
    if (pop.value !== 'more') moreSub.value = false;
  }, [pop.value]);
  useEffect(() => {
    // keyboard focus follows the level change: into the back button, and back onto the “เพิ่มเติม” row
    if (moreSub.value) {
      moreSubSeen.current = true;
      document.querySelector<HTMLElement>('.more-menu [data-more-back]')?.focus();
    } else if (moreSubSeen.current) {
      moreSubSeen.current = false;
      document.querySelector<HTMLElement>('.more-menu [data-more-sub]')?.focus();
    }
  }, [moreSub.value]);
  // a menu of the bottom bar opens over where the floating music picture may sit: it steps aside while the menu is open
  useEffect(() => {
    music.covered.value = pop.value !== null;
  }, [pop.value]);
  /** Horizontal position relative to the map. CSS keeps the panel inside it through rotation. */
  const popX = useSignal<string | null>(null);
  const person = useSignal<{ sid: number; x: number; y: number } | null>(null);
  const pickPerson = (sid: number, at: { x: number; y: number }) => {
    person.value = { sid, ...at };
    if (house.roster.value.find((p) => p.sid === sid)?.cam) camPick.value = { sid, n: Date.now() };
  };
  const members = useSignal<Member[]>(view.members);
  const chips = useSignal<number | null>(null);
  const chatOpen = useSignal(false);
  /** Going to another screen puts the chat panel away, so it never stays on top of it. */
  const closeChat = () => {
    chatOpen.value = false;
    house.chatOpen = false;
  };
  // "ระหว่างที่คุณไม่อยู่": once per visit, after the welcome data is in, when I was away for over 3 hours and something happened
  const awayDone = useRef(false);
  const awayReady = house.status.value === 'open';
  useEffect(() => {
    if (!awayReady || awayDone.current) return;
    const t = setTimeout(() => {
      awayDone.current = true;
      const now = house.serverNow();
      const since = lastVisit(house);
      const rows = awayRows({
        uid: house.uid,
        now,
        since,
        act: house.act.peek().items,
        notes: house.notes.peek(),
        votes: house.social.peek().votes ?? [],
        events: house.events.peek(),
        snap: readSnap(house.uid, house.id),
        when: (at) => whenText(at, now),
      });
      const due = awayDue(since, now) && rows.length > 0;
      awayCard.value = due ? { house: house.id, since, rows } : null;
      awayOpen.value = due;
    }, 800);
    return () => clearTimeout(t);
  }, [awayReady, house]);
  // what this device keeps for the next visit: comment counts of my notes and which notes are pinned
  useEffect(() => {
    const save = () => {
      if (
        house.status.peek() === 'open' &&
        me.peek()?.uid === house.uid &&
        knownHouses.peek().some((h) => h.id === house.id)
      )
        writeSnap(house.uid, house.id, house.notes.peek());
    };
    const hidden = () => document.visibilityState === 'hidden' && save();
    addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', hidden);
      save();
      awayOpen.value = false;
      awayCard.value = null;
    };
  }, [house]);
  const deskRecipient = useSignal<{ uid: string; name: string } | null>(null);
  // notifications while away (Web Push): this browser hands the house its subscription again
  usePushRefresh(view.id);
  // a link to a chat message (?m=...) opens the chat there
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const goal = entryPlan(takeGoal(), params);
    if (goal === 'invalid') {
      history.replaceState(null, '', location.pathname);
      toast('ลิงก์มีหลายปลายทาง โปรดขอลิงก์ใหม่จากผู้ชวน');
      return;
    }
    if (goal === 'work') openActivity('dashboard');
    else if (goal === 'chat') {
      chatOpen.value = true;
      house.chatOpen = true;
    } else if (goal === 'games') modal.value = 'gallery';
    else if (goal === 'meet') modal.value = 'meet';
    // A link offers a choice. Never join a table or open a device just by visiting a URL.
    if (!params.has('visit') && (goal === 'event' || goal === 'meetingLink' || goal === 'tableLink')) {
      scheduleLink.value = params.toString();
      modal.value = 'sched';
      history.replaceState(null, '', location.pathname);
      return;
    }
    // a push about a room (?ch=) opens that room's chat
    const room = /^\d{1,9}$/.test(params.get('ch') ?? '') ? Number(params.get('ch')) : null;
    if (room !== null) {
      takeParam('ch');
      chatRoom.value = room;
      chatOpen.value = true;
      house.chatOpen = true;
    }
    // a push about a comment on a note (?note=) opens the board at that note
    const noteId = /^\d{1,12}$/.test(params.get('note') ?? '') ? Number(params.get('note')) : null;
    if (noteId !== null) {
      takeParam('note');
      house.openNote.value = noteId;
      modal.value = 'board';
    }
    // a link to a card (?task=board.card) opens the task boards on it
    const task = parseTaskParam(params.get('task'));
    if (task) {
      takeParam('task');
      house.tasks.goTo(task.board, task.card);
      modal.value = 'tasks';
    }
    // a push about what a meeting changed (?plan=) opens it to check or take back
    const plan = /^\d{1,12}$/.test(params.get('plan') ?? '') ? Number(params.get('plan')) : null;
    if (plan !== null) {
      takeParam('plan');
      house.openPlan.value = plan;
    }
    // a notice about leave (?leave=) opens that request, or everything that waits for an answer
    const leave = params.get('leave') ?? '';
    if (/^(?:\d{1,12}|inbox)$/.test(leave)) {
      takeParam('leave');
      openLeave(leave === 'inbox' ? leave : Number(leave));
    }
    // an appointment (?cal=), or today in the calendar
    const cal = params.get('cal') ?? '';
    if (/^(?:\d{1,12}|today)$/.test(cal)) {
      takeParam('cal');
      goNotice({ k: 'cal', id: Number(cal) || 0 });
    }
    const ref = parseMsgParam(params.get('m'), self.uid);
    if (!ref) return;
    takeParam('m');
    house.jump.value = ref;
    chatOpen.value = true;
    house.chatOpen = true;
  }, []);
  /** Side drawer on narrow screens (the rail and side panel are hidden there). */
  const sideOpen = useSignal(false);
  // the side panel folded away on wide screens (only the rail stays); remembered per device, open by default
  const sideFold = useSignal(readSideFold());
  const miniMusic = useSignal(false);
  const setFold = (v: boolean) => {
    sideFold.value = v;
    miniMusic.value = false;
    saveSideFold(v);
  };
  const worldRef = useRef<World | null>(null);
  /** Sit at a game piece's chair (set below, where the tables are known): the world's double click on a chair calls it. */
  const sitSetRef = useRef<((id: number, want?: number, walk?: boolean) => void) | null>(null);
  /** The open game screen sat me down at a piece (so closing it stands me up); false when I stayed where I was. */
  const tableSat = useRef(false);
  /** Opens a table from the tag over a player's head (set below, where the table functions are). */
  const tagRef = useRef<((table: string) => void) | null>(null);
  const decorHooks = useRef<DecorHooks | null>(null);
  const [decorOpen, setDecorOpen] = useState(false);
  const [buildOpen, setBuildOpen] = useState(false);
  const [leavingHouse, setLeavingHouse] = useState(false);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const theme = houseTheme((house.house.value ?? view).theme);
  useLayoutEffect(() => {
    world?.setTheme(theme);
  }, [world, theme]);

  const refreshChips = () =>
    api
      .balance(view.id)
      .then((b) => {
        chips.value = b.balance;
      })
      .catch(() => undefined);
  const refreshMembers = () =>
    api
      .house(view.id)
      .then((h) => {
        members.value = h.members;
      })
      .catch(() => undefined);

  useEffect(() => {
    house.connect();
    const w = new World(cvRef.current!, {
      house,
      media,
      mesh,
      // live, so a look saved from the editor shows on our own sprite without reopening the house
      me: {
        uid: self.uid,
        get name() {
          return me.value?.name ?? self.name;
        },
        get look() {
          return me.value?.look ?? self.look;
        },
      },
      status: () => status.value,
      onPlate: (room, at) => {
        deskCard.value = null;
        plateCard.value = { room, ...at };
      },
      onDeskWalk: (chair) => {
        if (house.myDesk.peek() !== chair) house.send({ t: 'desk.sit', id: chair });
      },
      onDesk: (chair, at) => {
        deskCard.value = { chair, ...at };
      },
      onBoardSet: (id, at, seat) => {
        deskCard.value = null;
        plateCard.value = null;
        // a double click on a chair sits there at once
        if (seat !== undefined) return sitSetRef.current?.(id, seat);
        setCard.value = { id, ...at };
      },
      label: () => label.value,
      pair: () => pair.value,
      inCall: () => inCall.value,
      locked: () => locked.value,
      // the full-screen meeting (and the whiteboard over the map) keep the arrow keys from walking us out
      blocked: () => {
        const w = worldRef.current;
        return !!w?.isMeetZone(w.zone.value.id) && (meetMode.value === 'online' || boardOpen.value);
      },
      marks: () => meetMarks(house.viewOf(house.meetAt.value)),
      onSpot: (spot) => {
        if (spot === 'board') {
          modal.value = 'board';
          return true;
        }
        const w = worldRef.current;
        if (spot !== 'meetboard' || !w?.isMeetZone(w.zone.value.id)) return false;
        if (meetMode.value === 'room') boardOpen.value = true;
        return true;
      },
      onPerson: pickPerson,
      onActivity: (tab, uid) => {
        if (tab === 'help' && uid && uid !== self.uid) {
          const person = house.roster.peek().find((p) => p.uid === uid);
          if (person) return askTalk(person.sid);
        }
        if (tab === 'cal') return goNotice({ k: 'cal', id: 0 });
        openActivity(tab);
      },
      onGameTag: (t) => tagRef.current?.(t),
      onPlaceCancel: () => decorHooks.current?.cancel(),
      onTurnBlocked: () => toast('ตรงนี้ไม่มีที่พอให้หมุน'),
      onMoveBlocked: () => toast('วางตรงนี้ไม่ได้ ลองที่อื่น'),
    });
    worldRef.current = w;
    setWorld(w);
    w.setDisplay(houseDisplay.peek());
    w.start();
    // A reconnect gives this tab a new session id. Agreements with the old one cannot carry over.
    let session = house.sid.peek();
    const stopSession = house.sid.subscribe((sid) => {
      if (session && session !== sid) {
        resetTalk();
        incoming.value = 0;
        grpInvite.value = null;
      }
      session = sid;
    });
    // Also cover involuntary moves (for example a room being removed) before publishing state.
    const stopProtection = privacy.watch(() => ({
      audience: house.status.peek() === 'open' ? w.audience : null,
      meeting: w.isMeetZone(w.zone.peek().id),
      call: !!(pair.peek() || house.myGroup() || inCall.peek()),
      hearingSpeech: !mesh.deafened && w.audience.some((sid) => mesh.speaking.peek().has(sid)),
    }));
    const stopEntryMic = media.mic.subscribe((on) => {
      if (!on) meetMicOn.current = false;
    });
    // A background page cannot rely on the next animation frame to announce a closed or recovered mic.
    const stopVoiceState = media.transmitting.subscribe(() => {
      if (document.hidden && house.open) w.pushState();
    });
    let previous = roomOf(w.zone.peek().id);
    let wasMeeting = w.isMeetZone(previous);
    const stopZone = w.zone.subscribe((z) => {
      const next = roomOf(z.id);
      if (previous === next) return;
      leaving.value = false;
      const approved = approvedExit.current === previous;
      approvedExit.current = null;
      // Walking through a door or being moved cannot show a confirmation before the audience changes.
      // A minimized house call can still send the same tracks to people outside a meeting.
      if (wasMeeting && !approved) privacy.stop('ออกจากห้องประชุมแล้ว ปิดไมค์ กล้อง และหยุดแชร์จอแล้ว');
      else if (!approved && !pair.peek() && !house.myGroup() && !inCall.peek()) {
        if (houseDisplay.peek() === 'simple') stopSimpleMedia();
        else privacy.roomChanged();
      }
      previous = next;
      wasMeeting = w.isMeetZone(next);
    });
    // Restore mute before MeetingCapture resumes, even if permission is still pending.
    // A direct switch between calls keeps the mic until the last call ends.
    const stopCallMic = effect(() => {
      if (pair.value || inCall.value || house.myGroup() || !rt.callOpenedMic) return;
      rt.callOpenedMic = false;
      if (house.speechEnabled.peek() && w.isMeetZone(w.zone.peek().id)) void media.setMic(false);
    });
    // The relay (TURN) passwords are short-lived. Every new link is made with whatever the mesh holds, so keep it fresh:
    // a long session would otherwise rebuild a dropped link with passwords that ran out hours ago.
    const loadIce = () =>
      api
        .ice(view.id)
        .then((servers) => {
          mesh.iceServers = servers;
        })
        .catch(() => undefined);
    void loadIce();
    const iceTimer = setInterval(loadIce, ICE_REFRESH_MS);
    const stopCheck = mountVoiceCheck(mesh, media);
    const stopChips = pollWhileVisible(refreshChips, 30_000);
    const unlock = () => mesh.resumeAudio();
    addEventListener('pointerdown', unlock);
    // phones freeze a tab in the background: coming back reconnects at once and brings the mic back
    let hiddenAt = document.hidden ? Date.now() : 0;
    const back = (awayMs: number, frozen = true) => {
      house.wake(awayMs, frozen);
      void media.refreshMic();
      mesh.resumeAudio(frozen);
      void loadIce();
    };
    const onVisible = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        voiceLog('vis', 'hide', dropsInBackground());
        // only phones and tablets freeze a hidden page and drop out: tell the house before that happens.
        // A computer stays connected in the background, so no tag there.
        if (dropsInBackground()) {
          w.pushState();
        }
      } else {
        const away = hiddenAt ? Date.now() - hiddenAt : 0;
        voiceLog('vis', 'show', away, dropsInBackground());
        back(away, dropsInBackground());
        w.pushState();
      }
    };
    const onReturn = () => back(Number.POSITIVE_INFINITY);
    // pageshow also fires on the first load; only a page restored from the back/forward cache needs it
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) onReturn();
    };
    document.addEventListener('visibilitychange', onVisible);
    addEventListener('online', onReturn);
    addEventListener('pageshow', onShow);
    // coming back to the window (not only the tab) is a moment to put audio right: another app may have had the speakers
    const onFocus = () => {
      voiceLog('focus');
      void media.refreshMic();
      mesh.resumeAudio();
    };
    addEventListener('focus', onFocus);
    addEventListener('tw:active', onFocus);
    // the saved levels of the game, effect and alert sounds
    const stopMixer = bindSfx(A.SFX);
    const stopUnlock = armAudioUnlock(A.SFX);
    return () => {
      stopMixer();
      stopUnlock();
      stopChips();
      clearInterval(iceTimer);
      stopCheck();
      removeEventListener('focus', onFocus);
      removeEventListener('tw:active', onFocus);
      removeEventListener('pointerdown', unlock);
      document.removeEventListener('visibilitychange', onVisible);
      removeEventListener('online', onReturn);
      removeEventListener('pageshow', onShow);
      stopSession();
      stopZone();
      stopEntryMic();
      stopVoiceState();
      stopProtection();
      stopCallMic();
      w.stop();
      music.dispose();
      mesh.closeAll();
      media.stopAll();
      house.close();
    };
  }, [view.id]);

  useLayoutEffect(() => {
    if (!world) return;
    world.setDisplay(display);
    if (simple) {
      const group = house.myGroup();
      if (group) simpleGroup.current = group.id;
      if (!group && !inCall.peek() && asking.peek()) stopSimpleMedia();
      if (pair.peek() || asking.peek()) simpleTalk.current = true;
      sideOpen.value = false;
      if (!house.jump.peek()) {
        chatOpen.value = false;
        house.chatOpen = false;
      }
      deskCard.value = null;
      plateCard.value = null;
      setCard.value = null;
      person.value = null;
      pop.value = null;
      music.panelOpen.value = false;
      boardOpen.value = false;
      callOpen.value = false;
      meetMode.value = 'room';
    }
  }, [world, display]);
  const showProjects =
    (display === 'map' || display === 'office') &&
    !house.area.value &&
    (house.map.value === 'v1' || house.layout.value.rooms.some((r) => r.meet));
  useEffect(
    () =>
      world && showProjects
        ? optional(import('../world/project-lamps'), (m) => m.projectLamps(house, world))
        : undefined,
    [house, world, showProjects],
  );
  // who is on leave, and holidays (ADR 0058): fetched only while something is off in the coming days
  const someOff = house.offDays.value.length > 0;
  useEffect(
    () => (world && someOff ? optional(import('./OffDays'), (m) => m.watchOff(house, members, world)) : undefined),
    [house, world, someOff],
  );
  const offLine = house.off.value.line && <OffLine house={house} onOpen={() => goNotice({ k: 'cal', id: 0 })} />;
  // a panel or dialog takes the screen: the song list closes (it floats above everything), the music plays on
  const covering = modal.value !== null || !!activityTab.value;
  useEffect(() => {
    if (covering) music.panelOpen.value = false;
  }, [covering]);

  // the label above my name clears itself after 8 hours
  useEffect(() => {
    if (!label.value) return;
    const saved = storeGet<{ text: string; until: number } | null>('tw-label', null);
    const t = setTimeout(
      () => {
        label.value = '';
        labelDraft.value = '';
        storeSet('tw-label', null);
      },
      Math.max(0, (saved?.until ?? Date.now() + LABEL_TTL) - Date.now()),
    );
    return () => clearTimeout(t);
  }, [label.value]);

  const setLabel = (text: string) => {
    const t = text.trim().slice(0, 24);
    label.value = t;
    labelDraft.value = t;
    storeSet('tw-label', t ? { text: t, until: Date.now() + LABEL_TTL } : null);
  };

  /** Focus: don't hear anyone around (mic stays as it is) and tell others not to disturb. */
  const focus = useSignal(false);
  const unfocusTo = useRef<Status>('free');
  const setFocus = (on: boolean) => {
    if (on === focus.value) return;
    focus.value = on;
    // in a meeting somewhere else, the status stays "ติดประชุม"; otherwise focus shows as its own status
    const meeting = status.value === 'meeting';
    if (on && !meeting) {
      if (status.value !== 'focus') unfocusTo.current = status.value;
      status.value = 'focus';
    } else if (!on && status.value === 'focus') status.value = unfocusTo.current;
    toast(
      on
        ? meeting
          ? 'โฟกัสระหว่างประชุม ปิดเสียงคนรอบตัวแล้ว'
          : 'ปิดเสียงคนรอบตัวแล้ว สถานะ “โฟกัส อย่าเพิ่งกวน”'
        : deaf.value
          ? 'ออกจากโหมดโฟกัส ยังปิดเสียงคนอื่นอยู่'
          : 'ออกจากโหมดโฟกัส ได้ยินเสียงคนรอบตัวแล้ว',
    );
  };
  // eating at the fruit basket or sleeping on a futon shows as your status while it lasts;
  // the status you had comes back when you get up (unless you picked another one meanwhile)
  const ACTIVITY_STATUS = { eat: 'lunch', sleep: 'away' } as const;
  const ACTIVITY_TEXT = {
    eat: 'พักกินข้าว: สถานะเป็น "พักกินข้าว"',
    sleep: 'งีบหลับ: สถานะเป็น "ไม่อยู่"',
  } as const;
  const beforeActivity = useRef<{ was: Status; now: Status } | null>(null);
  useEffect(() => {
    if (!world) return;
    return effect(() => {
      const a = world.activity.value;
      // only the activity drives this; the status and the toast list must not re-run it
      untracked(() => applyActivity(a));
    });
  }, [world]);
  const applyActivity = (a: Activity | null) => {
    const prev = beforeActivity.current;
    if (a) {
      // in a meeting, the status stays "ติดประชุม"
      if (status.peek() === 'meeting') return;
      const next = ACTIVITY_STATUS[a];
      beforeActivity.current = { was: prev?.was ?? status.peek(), now: next };
      status.value = next;
      privacy.away();
      toast(ACTIVITY_TEXT[a]);
    } else if (prev) {
      beforeActivity.current = null;
      if (status.peek() === prev.now) status.value = prev.was;
    }
  };

  // sitting at a desk sets "กำลังทำงาน" once; any status can be picked while seated, and standing up gives back the
  // one I had unless I picked another meanwhile. Focus and a meeting are never overwritten.
  const beforeDesk = useRef<Status | null>(null);
  useEffect(() => {
    return effect(() => {
      const seated = house.myDesk.value > 0;
      untracked(() => {
        const was = beforeDesk.current;
        if (seated) {
          const now = status.peek();
          if (was !== null || now === 'focus' || now === 'meeting') return;
          beforeDesk.current = now;
          status.value = 'work';
        } else if (was !== null) {
          beforeDesk.current = null;
          if (status.peek() === 'work') status.value = was;
        }
      });
    });
  }, [house]);

  const pickStatus = (s: Status) => {
    if (s === 'focus') return setFocus(true);
    // ติดประชุม keeps focus as it is (it can be turned on or off under it); other statuses end it
    if (focus.value && s !== 'meeting') setFocus(false);
    if (s === 'away' || s === 'lunch') privacy.away();
    status.value = s;
  };

  // one-to-one talk: ask, answer and hang up (the house only passes the messages on)
  const nameOf = (sid: number) => house.ents.get(sid)?.name ?? 'เพื่อน';
  /** My call to someone who was not in the house: what its card says (ADR 0045). */
  const offCall = useSignal<{ uid: string; name: string; state: 'sent' | 'opened' | 'no' | 'dnd' } | null>(null);
  const cancelOffCall = () => {
    const c = offCall.peek();
    if (!c) return;
    offCall.value = null;
    if (c.state !== 'sent' && c.state !== 'opened') return;
    house.send({ t: 'call', uid: c.uid, op: 'end' });
    asking.value = 0;
  };
  const callOffline = (uid: string, name: string) => {
    if (house.myGroup()) return toast('ออกจากกลุ่มก่อนชวนคุยส่วนตัว');
    cancelOffCall();
    if (pair.value || asking.value) endTalk();
    simpleTalk.current = houseDisplay.peek() === 'simple';
    stopSimpleMedia();
    offCall.value = { uid, name, state: 'sent' };
    house.send({ t: 'call', uid, op: 'ask' });
  };
  /** Call a member: in the house as always, away through their devices. */
  const callMember = (uid: string, name: string) => {
    const here = house.roster.peek().find((p) => p.uid === uid);
    if (here) askTalk(here.sid);
    else callOffline(uid, name);
  };
  const openDmWith = (uid: string) => {
    house.jump.value = { dm: uid };
    chatOpen.value = true;
    house.chatOpen = true;
  };
  const askTalk = (sid: number) => {
    if (house.myGroup()) return toast('ออกจากกลุ่มก่อนชวนคุยส่วนตัว');
    cancelOffCall();
    if (pair.value === sid) return toast(`คุยส่วนตัวกับ ${nameOf(sid)} อยู่แล้ว`);
    if (pair.value) endTalk();
    if (asking.value && asking.value !== sid) house.send({ t: 'talk', to: asking.value, op: 'end' });
    simpleTalk.current = houseDisplay.peek() === 'simple';
    stopSimpleMedia();
    asking.value = sid;
    house.send({ t: 'talk', to: sid, op: 'ask' });
    toast(`ชวน ${nameOf(sid)} คุยส่วนตัวแล้ว รอเขาตอบ`);
  };
  const startTalk = (sid: number) => {
    if (house.myGroup()) {
      house.send({ t: 'talk', to: sid, op: 'end' });
      return resetTalk();
    }
    simpleTalk.current = houseDisplay.peek() === 'simple' || (asking.peek() === sid && simpleTalk.current);
    stopSimpleMedia(simpleTalk.current);
    mesh.sfu.audience('');
    mesh.update(new Set(), new Set([sid]));
    batch(() => {
      offCall.value = null;
      pair.value = sid;
      asking.value = 0;
      incoming.value = 0;
    });
    mesh.resumeAudio();
    if (!simpleTalk.current) openCallMic();
    toast(`คุยส่วนตัวกับ ${nameOf(sid)} แล้ว ได้ยินกันแค่สองคน`, 3500);
  };
  const answerTalk = (ok: boolean) => {
    const from = incoming.value;
    if (!from) return;
    callHandled('talk', from);
    incoming.value = 0;
    if (house.myGroup()) ok = false;
    house.send({ t: 'talk', to: from, op: ok ? 'yes' : 'no' });
    if (ok) {
      if (pair.value && pair.value !== from) endTalk();
      startTalk(from);
    }
  };
  // poke ("เรียก"): only a call: a chime that rings even in focus mode and a card with "เดินไปหา" / "รับทราบ" (talking has its own buttons), one poke per 30 s per person
  const poke = useSignal(0);
  const pokedTo = useRef(new Map<number, number>());
  const pokeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const talkRing = useRef(0);
  const pokeLast = useRef(0);
  /** When a chat pop last played (one per few seconds for the whole house). */
  const lastChatPop = useRef(0);
  const pokeSid = (sid: number) => {
    const wait = Math.ceil((POKE_GAP_MS - (Date.now() - (pokedTo.current.get(sid) ?? 0))) / 1000);
    if (wait > 0 && wait <= POKE_GAP_MS / 1000) return toast(`เรียกได้อีกครั้งใน ${wait} วินาที`);
    if (!house.ents.has(sid)) return toast(`${nameOf(sid)} ไม่ได้อยู่ในบ้านตอนนี้`);
    pokedTo.current.set(sid, Date.now());
    pokeLast.current = Date.now();
    house.send({ t: 'poke', to: sid });
    toast(`เรียก ${nameOf(sid)} แล้ว เขาจะได้ยินเสียงเรียก`);
  };
  /**
   * "เดินไปหา": in the same room walk over; from another room (or floor) take the same shortcut as picking that room in the
   * list (it keeps its rules: a meeting room, a locked room's knock card), then walk up to them.
   */
  const walkToCaller = (sid: number) => {
    const w = worldRef.current;
    const e = house.ents.get(sid);
    if (!w || !e) return toast(`${nameOf(sid)} ไม่ได้อยู่ในบ้านตอนนี้`);
    const room = roomOf(e.zone);
    const area = areaOfZone(e.zone);
    // on another map: go there first; in an area I arrive next to them
    if (area !== house.area.peek())
      return w.goToArea(area, () => (area && w.gates?.standBeside(sid)) || walkToCaller(sid));
    if (roomOf(w.placeId()) !== room) {
      // a meeting room seats me at its table in "room" mode, which never turns the microphone on (a call from someone
      // else must not open my mic the way the saved online mode would); nothing to walk to after that
      if (w.isMeetZone(room)) return enterMeeting('room', room);
      goRoomRef.current(room);
      if (roomOf(w.placeId()) !== room) return toast('ห้องนี้ล็อกอยู่');
    }
    if (!w.walkToPeer(sid)) toast(`เดินไปหา ${nameOf(sid)} ไม่ได้ตอนนี้`);
  };
  // The gallery covers the map's incoming call cards. Reveal the card without accepting the request.
  const showIncomingCall = () => {
    if (modal.peek() !== 'gallery') return;
    sideOpen.value = false;
    modal.value = null;
  };
  // a call, knock or invitation behind another tab: a system notification says who (tab-notice.ts)
  const lastTold = useRef(new Map<string, number>());
  const callTell = (what: HeardCall['what'], uid: string, name: string) => {
    // one person cannot make it pop up again and again (a call has its own wait below)
    if (what !== 'talk' && what !== 'missed') {
      const key = `${what}:${uid}`;
      if (Date.now() - (lastTold.current.get(key) ?? 0) < POKE_GAP_MS) return;
      lastTold.current.set(key, Date.now());
    }
    showTabNotice(
      { id: view.id, name: house.house.peek()?.name ?? view.name },
      { kind: 'call', what, uid, name },
      dndOn(),
    );
  };
  const uidOf = (sid: number) => house.ents.get(sid)?.uid ?? `s${sid}`;
  const callHandled = (what: HeardCall['what'], sid: number) => closeTabNotice(callTag(view.id, what, uidOf(sid)));
  /** The caller I silenced (sid): the card stays. */
  const hushed = useSignal(0);
  /** When each sender's call was last silenced, so asking again does not undo it. */
  const hushedAt = useRef(new Map<number, number>());
  /** The wait before a repeat call may ring, and whether this call was announced. */
  const ringLater = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const announced = useRef(false);
  const caller = useRef({ uid: '', name: '' });
  /** A call that ended before I answered: the card that offers to call back. */
  const missed = useSignal<{ uid: string; name: string; at: number } | null>(null);
  const missedCall = () => {
    incoming.value = 0;
    missed.value = { ...caller.current, at: Date.now() };
    if (announced.current) callTell('missed', caller.current.uid, caller.current.name);
  };
  const callBack = () => {
    const to = missed.peek();
    missed.value = null;
    if (to) callMember(to.uid, to.name);
  };
  // calls made while I was away, told by the welcome
  useSignalEffect(() => {
    const calls = house.missedCalls.value;
    if (!calls.length) return;
    house.missedCalls.value = [];
    missed.value = calls[0]!;
    for (const c of calls) house.notify(`${c.name} โทรหาคุณ (ไม่ได้รับ)`, 'knock', { who: c.name, uid: c.uid });
  });
  // a new connection: the house has dropped the call the old one was making
  useEffect(() => {
    offCall.value = null;
  }, [house.sid.value]);
  useEffect(() => {
    house.onCallState = (uid, state, sid) => {
      const c = offCall.peek();
      if (c?.uid !== uid) return;
      offCall.value = { ...c, state };
      asking.value = state === 'opened' ? (sid ?? 0) : 0;
    };
    return () => {
      house.onCallState = undefined;
    };
  }, [house]);
  const countRing = () => {
    document.body.dataset.lastSfx = 'chime';
    document.body.dataset.sfxCount = String(Number(document.body.dataset.sfxCount ?? 0) + 1);
  };
  const answerPoke = (walk: boolean) => {
    const from = poke.value;
    clearTimeout(pokeTimer.current);
    if (!incoming.peek()) A.SFX.stopRing();
    if (from) callHandled('poke', from);
    poke.value = 0;
    if (!from) return;
    if (walk) walkToCaller(from);
    else house.send({ t: 'poke.reply', to: from, ack: true });
  };
  /** Every card that asks for an answer (a poke, a private talk, a group) rings until it is answered or gives up. */
  const lastRang = useRef(new Map<number, number>());
  /** A talk or group invite has no server cooldown like a poke, so one sender cannot make it ring again and again. */
  const ringForCard = (from?: number) => {
    if (from) {
      const now = Date.now();
      if (now - (lastRang.current.get(from) ?? 0) < POKE_GAP_MS) return;
      lastRang.current.set(from, now);
    }
    // a call that is already ringing keeps the sound
    if (incoming.peek() && hushed.peek() !== incoming.peek()) return;
    A.SFX.ring(POKE_RING_MS);
    countRing();
  };
  /** Ring and notify for a call: at once, or after the wait when the same person asked a moment ago. */
  const announceCall = (from: number) => {
    clearTimeout(ringLater.current);
    announced.current = false;
    const go = () => {
      if (incoming.peek() !== from || hushed.peek() === from) return;
      lastRang.current.set(from, Date.now());
      announced.current = true;
      A.SFX.ring(0, 'ring', CALL_QUIET_MS);
      countRing();
      callTell('talk', caller.current.uid, caller.current.name);
    };
    const wait = (lastRang.current.get(from) ?? 0) + POKE_GAP_MS - Date.now();
    if (wait > 0) ringLater.current = setTimeout(go, wait);
    else go();
  };
  useEffect(() => () => clearTimeout(ringLater.current), []);
  useEffect(() => {
    let call = 0;
    return effect(() => {
      const now = incoming.value;
      if (call && !now) {
        hushed.value = 0;
        A.SFX.stopRing('ring');
      }
      call = now;
      if (!poke.value && !now && !grpInvite.value) A.SFX.stopRing('ring');
    });
  }, []);
  useEffect(() => {
    house.onPoke = (from) => {
      ringForCard();
      showIncomingCall();
      poke.value = from;
      callTell('poke', uidOf(from), nameOf(from));
      const ringId = house.notify(`${nameOf(from)} เรียกคุณ`, 'knock', {
        who: nameOf(from),
        uid: house.ents.get(from)?.uid,
      });
      clearTimeout(pokeTimer.current);
      pokeTimer.current = setTimeout(() => {
        // a ring nobody answered is a missed call
        if (poke.value === from) house.patchNotice(ringId, { kind: 'missed', text: `${nameOf(from)} เรียกคุณ (ไม่ได้รับ)` });
        if (poke.value === from) poke.value = 0;
        if (!incoming.peek()) A.SFX.stopRing();
      }, 30_000);
    };
    house.onPokeReply = (from, ack) => {
      pokedTo.current.delete(from);
      const text = ack ? `${nameOf(from)} รับทราบแล้ว` : `${nameOf(from)} ตอบว่า เดี๋ยวก่อน`;
      if (!dndOn()) toast(text, 3500);
      house.notify(text, 'info', { who: nameOf(from), uid: house.ents.get(from)?.uid });
    };
    house.onDndRefused = (until) => toast(until ? `${dndNote(until)} ข้อความยังฝากไว้ในแชทได้` : 'เขาห้ามรบกวนอยู่');
    house.onPokeError = (code, reason) => {
      if (code === 'talk_wait') {
        asking.value = 0;
        offCall.value = null;
        toast('ชวนซ้ำเร็วไป รอสักครู่แล้วลองใหม่');
      } else if (code === 'poke_wait') toast(`เรียกได้อีกครั้งใน ${Number(reason) || 30} วินาที`);
      else if (Date.now() - pokeLast.current < 3000) toast('เรียกไม่ได้ เขาไม่ได้อยู่ในบ้านตอนนี้');
    };
    return () => {
      clearTimeout(pokeTimer.current);
      A.SFX.stopRing();
      house.onPoke = undefined;
      house.onPokeReply = undefined;
      house.onPokeError = undefined;
      house.onDndRefused = undefined;
    };
  }, [house]);
  const endTalk = () => {
    if (offCall.peek()) return cancelOffCall();
    const to = pair.value || asking.value;
    if (to && house.ents.has(to)) house.send({ t: 'talk', to, op: 'end' });
    resetTalk();
  };
  useEffect(() => {
    house.onTalk = (from, op) => {
      const waitingFor = offCall.peek();
      // any of their devices may answer my call, while it is still going
      const live = waitingFor?.state === 'sent' || waitingFor?.state === 'opened';
      if (waitingFor && live && (op === 'yes' || op === 'no') && house.ents.get(from)?.uid === waitingFor.uid)
        asking.value = from;
      if (op === 'ask') {
        if (pair.value === from) return;
        if (house.myGroup()) {
          house.send({ t: 'talk', to: from, op: 'no' });
          return;
        }
        showIncomingCall();
        const again = incoming.peek() === from;
        caller.current = { uid: uidOf(from), name: nameOf(from) };
        missed.value = null;
        incoming.value = from;
        if (!again) {
          hushed.value = Date.now() - (hushedAt.current.get(from) ?? 0) < POKE_GAP_MS ? from : 0;
          announceCall(from);
        }
        talkRing.current = house.notify(`${nameOf(from)} ชวนคุยส่วนตัว`, 'knock', {
          who: nameOf(from),
          uid: house.ents.get(from)?.uid,
        });
      } else if (op === 'yes' && asking.value === from) startTalk(from);
      else if (op === 'no' && asking.value === from) {
        asking.value = 0;
        const c = offCall.peek();
        if (c) offCall.value = { ...c, state: 'no' };
        else toast(`${nameOf(from)} ยังไม่สะดวกคุยตอนนี้`);
      } else if (op === 'end') {
        // the caller hung up before I answered: a missed call
        if (incoming.value === from)
          house.patchNotice(talkRing.current, { kind: 'missed', text: `${nameOf(from)} ชวนคุยส่วนตัว (ไม่ได้รับ)` });
        if (incoming.value === from) missedCall();
        if (pair.value === from) {
          resetTalk();
          toast(`${nameOf(from)} วางสายคุยส่วนตัวแล้ว`);
        }
      }
    };
    return () => {
      house.onTalk = undefined;
    };
  }, [house]);
  // chip loans (ADR 0020): what waits for me when I come in, and news from the other side as it happens
  useEffect(() => {
    void loadLoans(view.id)
      .then((list) => {
        if (myLoans.peek()?.list !== list) return;
        const offers = offersFor(self.uid, list).length;
        const late = list.filter((l) => l.overdue && l.borrower === self.uid).length;
        if (offers) {
          house.notify(`มีข้อเสนอให้ยืมชิปรอคุณตอบ ${offers} รายการ`, 'info');
          toast('มีเพื่อนเสนอให้คุณยืมชิป ดูได้ที่ ลีก → ยืมชิป', 4000);
        }
        if (late) house.notify(`ชิปที่ยืมมา ${late} รายการเลยกำหนดคืนแล้ว`, 'info');
      })
      .catch(() => undefined);
    house.onLoan = (n) => {
      if (!dndOn()) toast(loanText(n), 4000);
      void loadLoans(view.id, true).catch(() => undefined);
      if (n.ev === 'accept' || n.ev === 'repay') void refreshChips();
    };
    return () => {
      house.onLoan = undefined;
      endLoanVisit();
    };
  }, [house]);
  // a private message nobody is looking at: a toast and an entry in the notices
  useEffect(() => {
    // (the sound: a chime for a private message or an @mention, a pop for the rest, nothing in focus mode: chat-sound.ts)
    const hear = (kind: ChatSoundKind) => {
      const r = chatSound(kind, { focus: status.peek() === 'focus', now: Date.now(), lastPop: lastChatPop.current });
      lastChatPop.current = r.lastPop;
      if (dndOn()) return;
      if (r.play === 'pop') A.SFX.chatPop();
      else if (r.play === 'chime') A.SFX.chatChime();
    };
    // behind another tab or app the sound is all there is (no push while the socket is open): tab-notice.ts
    const tell = (m: HeardChat) =>
      showTabNotice(
        { id: view.id, name: house.house.peek()?.name ?? view.name },
        m,
        dndOn() || status.peek() === 'focus',
      );
    house.onDm = (name, text, msg) => {
      hear('dm');
      tell({ kind: 'dm', uid: msg.uid, name, text, file: msg.file });
      // do not disturb: it waits in the bell
      if (!dndOn()) toast(`${name}: ${text.slice(0, 60)}`, 3500);
    };
    house.onRoomChat = ({ ch, mention, msg }) => {
      hear(mention ? 'mention' : 'room');
      const chan = house.channels.peek().find((c) => c.id === ch);
      const room = ch ? (chan?.name ?? 'แชท') : 'ทั้งบ้าน';
      const { uid, name, text, parent, file } = msg;
      tell({ kind: 'room', ch, room, group: !!chan?.group, mention, uid, name, text, parent, file });
    };
    return () => {
      house.onDm = undefined;
      house.onRoomChat = undefined;
    };
  }, [house]);
  // Joining a group ends a private call. Simple keeps the microphone opt-in for both kinds of call.
  useEffect(() => {
    house.onGroupInvite = (m) => {
      showIncomingCall();
      grpInvite.value = m;
      ringForCard(m.from);
      callTell('group', uidOf(m.from), nameOf(m.from));
      house.notify(`${nameOf(m.from)} ชวนคุยกลุ่ม`, 'invite', { who: nameOf(m.from), uid: house.ents.get(m.from)?.uid });
    };
    return () => {
      house.onGroupInvite = undefined;
    };
  }, [house]);
  const answerGroup = (ok: boolean) => {
    const inv = grpInvite.value;
    if (!inv) return;
    callHandled('group', inv.from);
    grpInvite.value = null;
    if (ok && houseDisplay.peek() === 'simple') {
      simpleGroup.current = inv.id;
      stopSimpleMedia();
    }
    house.send({ t: ok ? 'grp.accept' : 'grp.decline', id: inv.id });
  };
  const myGrp = house.myGroup();
  const myGrpId = myGrp?.id ?? 0;
  const lastGrp = useRef(0);
  useEffect(() => {
    if (myGrpId) {
      mesh.sfu.audience('');
      mesh.update(new Set(), new Set(myGrp?.members));
      if (incoming.value) answerTalk(false);
      if (pair.value || asking.value) endTalk();
      mesh.resumeAudio();
      if (houseDisplay.peek() === 'simple') simpleGroup.current = myGrpId;
      if (simpleGroup.current !== myGrpId && house.myGroup()?.id === myGrpId) openCallMic();
      toast('เข้ากลุ่มคุยแล้ว ได้ยินกันเฉพาะในกลุ่ม', 3500);
    } else if (lastGrp.current) {
      stopSimpleMedia(simpleGroup.current === lastGrp.current);
      simpleGroup.current = 0;
      toast('กลุ่มคุยจบแล้ว');
    }
    lastGrp.current = myGrpId;
  }, [myGrpId]);
  // the invitation is stale once the person who asked has left the house
  useEffect(() => {
    const inv = grpInvite.value;
    if (inv && !house.roster.value.some((p) => p.sid === inv.from)) grpInvite.value = null;
  }, [house.roster.value]);
  const sendGroupInvite = (sids: number[]) => {
    const uids = sids.map((sid) => house.ents.get(sid)?.uid).filter((u): u is string => !!u);
    if (uids.length) house.send({ t: 'grp.invite', uids });
    grpPick.value = null;
    toast('ส่งคำชวนคุยกลุ่มแล้ว รอเขาตอบ');
  };

  // the other person left the house: the talk (or the question) ends
  useEffect(() => {
    const here = (sid: number) => house.roster.value.some((p) => p.sid === sid);
    if (pair.value && !here(pair.value)) {
      resetTalk();
      toast('อีกฝ่ายออกจากบ้านแล้ว จบการคุยส่วนตัว');
    }
    if (asking.value && !here(asking.value)) {
      asking.value = 0;
      // they left before answering: the house keeps ringing their devices
      const c = offCall.peek();
      if (c?.state === 'opened') offCall.value = { ...c, state: 'sent' };
    }
    if (incoming.value && !here(incoming.value)) missedCall();
  }, [house.roster.value]);

  // break reminder (care for long sessions)
  useEffect(() => {
    const every = storeGet<number>('tw-break', 120);
    if (!every) return;
    const t = setTimeout(() => {
      modal.value = 'break';
    }, every * 60_000);
    return () => clearTimeout(t);
  }, [modal.value === 'break']);

  // Give new links time to connect before reporting a gap. Read the current count when the warning fires.
  const capped = world?.capped.value ?? 0;
  useEffect(() => {
    if (!world || !capped) return;
    const timer = setTimeout(() => {
      const missing = world.capped.peek();
      if (missing) toast(`เชื่อมต่อเสียงกับอีก ${missing} คนไม่ได้`, 4200);
    }, 5000);
    return () => clearTimeout(timer);
  }, [world, capped > 0]);

  // the owner deleted the house while we were inside
  useEffect(() => {
    if (house.status.value !== 'deleted') return;
    forgetHouse(view.id);
    toast('เจ้าของลบบ้านนี้แล้ว', 4000);
    navigate('/');
  }, [house.status.value]);

  // the account signed out of every device (or of this login in another tab) while we were inside
  useEffect(() => {
    if (house.status.value !== 'signedout') return;
    finishSignOut();
    toast('บัญชีนี้ออกจากระบบแล้ว', 4000);
  }, [house.status.value]);

  // errors the house reports over the socket, in Thai
  useEffect(() => {
    const code = house.lastError.value;
    if (!code) return;
    house.lastError.value = null;
    const text = HOUSE_ERRORS[code] ?? world?.gates?.errors[code];
    if (text) toast(text);
  }, [house.lastError.value]);

  // the daily standup time (of the built-in meeting room or any built one): remind everyone who has the house open
  // (a v2 house has no built-in room: its reminders are the built meeting rooms' only)
  const standups = [home.meet ? house.meet.value : null, ...Object.values(house.meets.value)].flatMap((m) =>
    m?.settings.daily ? [{ settings: m.settings, off: m.off }] : [],
  );
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      // the next one strictly ahead, whichever room has it
      const now = Date.now();
      const wait = Math.min(...standups.map((s) => nextDaily(s.settings, now + 61_000, s.off) ?? Infinity)) - now;
      if (wait === Infinity) return;
      // a page that is left open over a weekend looks again in time
      if (wait > 86_400_000) timer = setTimeout(arm, 43_200_000);
      else
        timer = setTimeout(() => {
          house.notify('ถึงเวลา Daily standup แล้ว เข้าห้องประชุมได้เลย', 'event');
          if (!dndOn()) toast('ถึงเวลา Daily standup แล้ว · กด "เข้าห้อง" ที่การ์ดห้องประชุม', 5000);
          if (!dndOn()) A.SFX.knock();
          arm();
        }, wait);
    };
    arm();
    return () => clearTimeout(timer);
  }, [JSON.stringify(standups)]);

  // the member list is old for anyone who changed their name or look since it was read: keep it current from the map
  // and my own profile, so a screen that draws a person from it does not put their old look back
  useEffect(() => {
    members.value = freshMembers(members.value, house.roster.value, me.value);
  }, [house.roster.value, me.value, members.value]);

  // members change when someone new joins
  const rosterUids = useComputed(() => house.roster.value.map((p) => p.uid).join(','));
  useEffect(() => {
    if (house.roster.value.some((p) => !members.value.some((m) => m.uid === p.uid))) void refreshMembers();
  }, [rosterUids.value]);

  // furniture the house holds, drawn by the map; the panel closes if staff rights are lost
  const decorList = house.decor.value;
  // the board-game sets and desks are the house's, wherever I am
  const homeList = house.homeDecor.value;
  // an area (ADR 0053) is furnished by the owner alone, and has no rooms to build: the room builder would edit the house
  const inArea = house.area.value > 0;
  const areaOwner = inArea && house.role.value === 'owner';
  const canDecorate = inArea ? areaOwner : house.can('decor');
  const canBuild = !inArea && house.can('build');
  // the owner of a private room furnishes it even without the general right to decorate
  const canFurnish = canDecorate || (!inArea && house.layout.value.rooms.some((r) => r.owner === self.uid));
  useEffect(() => {
    world?.setDecor(decorList);
  }, [world, decorList]);
  // the live boards and tags of the board-game sets follow the house's tables
  const tablesNow = house.tables.value;
  useEffect(() => {
    world?.setTableList(tablesNow);
  }, [world, tablesNow]);
  // who I am for furnishing, so the ghost goes red wherever the house would refuse the piece
  useEffect(() => {
    world?.setDecorScope({ canDecorate, uid: self.uid, staff: canBuild });
  }, [world, canDecorate, self.uid, canBuild]);
  // the house tells how a delete-many or an undo went
  useEffect(() => {
    house.onDecorResult = decorResultToast;
    return () => {
      house.onDecorResult = undefined;
    };
  }, [house]);
  useEffect(() => {
    if (!canFurnish) setDecorOpen(false);
    if (!canBuild) setBuildOpen(false);
  }, [canBuild, canFurnish]);
  // on another map the tools of the one I left are put away (told at once, not with the next picture: whoever sent me
  // there may take them up again on arrival)
  useEffect(
    () =>
      house.area.subscribe(() => {
        setDecorOpen(false);
        setBuildOpen(false);
        clearDecorUndo();
      }),
    [house],
  );
  // land, rooms and corridors built on top of the first house, drawn by the map
  // build mode belongs to the house screen, not to the panel: the panel re-rendering or remounting never ends it
  useEffect(() => {
    world?.setBuildMode(buildOpen);
  }, [world, buildOpen]);
  const layoutNow = house.layout.value;
  builtRooms = layoutNow.rooms;
  areaTitle = (id) => house.areaName(id);
  /** The map from which I am called. */
  const pokeArea = areaOfZone(house.ents.get(poke.value)?.zone ?? '');
  /** Where the rail's ประชุม goes: the built-in room, else the house's first meeting room (a ห้องประชุม ready-made room); null: none. */
  const firstMeet = (() => {
    if (home.meet) return MEET_ZONE;
    const room = layoutNow.rooms.find((r) => r.meet);
    return room ? roomZone(room.id) : null;
  })();
  useEffect(() => {
    // The house's layout as it is when this runs, not the one this render saw: a welcome can land between the render and
    // its effects (WebKit, slow), and then `layoutNow` is the empty layout from before it. Pushing that onto the world
    // would "unstick" a person the welcome had just put at the wing's spawn, off the land of an empty map.
    world?.setLayout(house.layout.value);
  }, [world, layoutNow, house]);

  const zone = world?.zone.value ?? A.UNDER;
  const near = world?.nearby.value ?? [];
  const ents = house.roster.value;
  const online = ents.length + 1;
  const role = house.role.value;
  const renaming = useSignal(false);
  const conn = house.status.value;
  const elsewhere = conn === 'busy' || conn === 'displaced';
  // this account is in from another device: let go of the mic, camera, screen share, calls and the music here
  useEffect(() => {
    if (!elsewhere) return;
    mesh.closeAll();
    media.stopAll();
    music.dispose();
  }, [elsewhere]);
  const nearNames = near.map((sid) => house.ents.get(sid)?.name).filter(Boolean) as string[];
  const whisperLocker = ents.find((e) => e.zone === 'whisper' && e.lock);
  // rooms in the side panel: who is where, and the empty ones to jump to
  const byRoom = new Map<string, typeof ents>();
  for (const e of ents) {
    const z = roomOf(e.zone);
    byRoom.set(z, [...(byRoom.get(z) ?? []), e]);
  }
  if (!byRoom.has(roomOf(zone.id))) byRoom.set(roomOf(zone.id), []);
  // every room always in the same place; a room with people opens up to show them
  const built = layoutNow.rooms.map((r) => roomZone(r.id));
  const rooms = [
    ...panelRoomsOfMap(),
    ...built,
    ...[...byRoom.keys()].filter((z) => !ROOMS.includes(z) && !built.includes(z) && !areaOfZone(z)),
  ];
  // the games dialog keeps every game spot of the map (each has its own table list), the room list shows them as one place
  const gameRooms = [...roomsOfMap(), ...built];

  // who plays what: the tag over their heads (a person seated at a table, wherever they stand on the map)
  useEffect(() => {
    const m = new Map<string, { text: string; table: string }>();
    for (const t of tablesNow)
      for (const p of t.players) {
        if (!p.uid || p.bot || p.away || m.has(p.uid)) continue;
        m.set(p.uid, {
          text: GAME_ICON[t.game] ?? '🎲',
          table: t.table,
        });
      }
    world?.setPlaying(m);
  }, [world, tablesNow]);

  /**
   * The tables that belong to a placed board-game set (they are played at the set, not at the shared spot). The first
   * house's own game spots (the XO easel, the pok deng mat, the dummy cot) are not among them: their tables stay in the
   * lists of games and sit down at the piece when entered.
   */
  const setTableIds = new Set(homeList.flatMap((d) => (d.table && DECOR_BY_ID.get(d.item)?.boardSet ? [d.table] : [])));
  const lawnTables = house.tables.value.filter((t) => !setTableIds.has(t.table));

  /**
   * Open the game screen of this set with a table seat (`want`, else the first free one). With `walk` the person also
   * sits in a chair of the set (a double click on a chair); without it they stay where they are.
   */
  const sitSet = (id: number, want = 0, walk = true) => {
    const w = worldRef.current;
    const piece = house.homeDecor.value.find((d) => d.id === id);
    const t = house.tables.value.find((x) => x.table === piece?.table);
    if (!w || !piece || !t) return;
    if (t.locked) return toast('คุณไม่มีสิทธิ์เข้าวงนี้');
    if (house.status.value !== 'open') return toast('กำลังเชื่อมต่อบ้าน รอสักครู่');
    const seat = walk ? w.sitAtSet(id, want) : { seat: want };
    if (!seat) return toast('ที่นั่งเต็มแล้ว ลอง "ดูเกม" ก่อนนะ');
    sideOpen.value = false;
    setCard.value = null;
    tableSat.current = walk;
    tableOpts.value = { autoSit: seat.seat };
    table.value = t.table;
  };
  sitSetRef.current = sitSet;
  /** Go to the table a friend invited me to: take a free seat, or only watch when it is full. */
  const enterInvited = (id: string) => {
    const t = house.tables.value.find((x) => x.table === id);
    if (!t) return toast('ไม่พบโต๊ะนี้แล้ว');
    if (t.locked) return toast('คุณไม่มีสิทธิ์เข้าวงนี้');
    sideOpen.value = false;
    setCard.value = null;
    tableSat.current = false;
    // a chips table asks for a buy-in: the person sits down with its own button, never as a side effect of accepting
    const chips = gameInfoOfTable(id)?.economy === 'chips';
    tableOpts.value = t.players.length >= t.seats ? { spectate: true } : chips ? {} : { autoSit: 0 };
    table.value = id;
  };
  /** Open the set's game screen to watch only. */
  const watchSet = (id: number) => {
    const piece = house.homeDecor.value.find((d) => d.id === id);
    if (!piece?.table) return;
    if (house.tables.value.some((t) => t.table === piece.table && t.locked)) return toast('คุณไม่มีสิทธิ์เข้าวงนี้');
    sideOpen.value = false;
    setCard.value = null;
    tableSat.current = false;
    tableOpts.value = { spectate: true };
    table.value = piece.table;
  };

  /**
   * Open this table's game screen. The person stays where they are (the table is played from anywhere, a tag over their
   * head tells the house what they play); only `walk` (they stand at the spot and press E) also sits them at the piece.
   */
  const enter = (t: TableSummary, walk = false) => {
    if (t.locked) return toast('คุณไม่มีสิทธิ์เข้าวงนี้');
    sideOpen.value = false;
    pick.value = null;
    const set = homeList.find((d) => d.table === t.table);
    const spotPiece = set && !DECOR_BY_ID.get(set.item)?.boardSet;
    // a table of a board-game set: take its seat when there is room, else watch
    if (set && !spotPiece)
      return t.players.length < t.seats && !(walk && worldRef.current?.setFull(set.id))
        ? sitSet(set.id, 0, walk)
        : watchSet(set.id);
    tableOpts.value = {};
    tableSat.current = false;
    // a game spot of the first house (mat, cot, easel): the seat is taken on the screen; standing at the spot, the person
    // sits at a free place of the piece, wherever it stands now, else at the old spot
    if (walk) {
      const spot = installed(t.game)?.screen.spot;
      tableSat.current = true;
      if (!(set && worldRef.current?.sitAtSet(set.id)) && spot) worldRef.current?.sitAt(spot.x, spot.y, spot.dir);
    }
    table.value = t.table;
  };

  tagRef.current = (id) => {
    const t = house.tables.value.find((x) => x.table === id);
    if (t) enter(t);
  };

  /** One table of this game: open it. Several: let the player choose. */
  const openGame = (game: string, walk = false) => {
    const list = lawnTables.filter((t) => t.game === game);
    if (list.length === 1) return enter(list[0]!, walk);
    if (list.length > 1) {
      pick.value = game;
      return;
    }
    if (house.status.value !== 'open') return toast('กำลังเชื่อมต่อบ้าน รอสักครู่');
    const g = installed(game);
    const label = g?.module.name ?? game;
    // the owner (or a helper) walking up to an empty spot opens the game's table right there
    if (g && house.can('tables')) {
      api
        .addTable(view.id, g.module.id, `วง${label}`, g.module.rules.defaults as object)
        .then((t) => {
          toast(`เปิดวง${label}ให้ทุกคนในบ้านแล้ว`);
          enter(t, walk);
        })
        .catch((e) => toast(errorText(e)));
      return;
    }
    toast(`ขอให้เจ้าของบ้านหรือผู้ช่วยดูแลเปิดวง${label}ก่อน`);
  };

  /** ตั้งวงใหม่: open another table of this game and go straight to it. A full game shows the list instead. */
  const newTable = (game: string) => {
    if (house.status.value !== 'open') return toast('กำลังเชื่อมต่อบ้าน รอสักครู่');
    const g = installed(game);
    if (!g) return;
    const { name, maxTables } = g.module;
    if (house.tables.value.filter((t) => t.game === game).length >= maxTables) {
      toast(`วง${name}เต็มแล้ว (${maxTables} วง) เลือกเข้าวงจากรายการ`);
      modal.value = 'gallery';
      return;
    }
    api
      .addTable(view.id, game, undefined, g.module.rules.defaults as object)
      .then((t) => {
        toast(`เปิด${t.name}ให้ทุกคนในบ้านแล้ว`);
        enter(t);
      })
      .catch((e) => toast(errorText(e)));
  };

  // room ownership: the knock sound, being sent back from a locked room, and the house's refusals
  useEffect(() => {
    house.onKnock = (from) => callTell('knock', uidOf(from), nameOf(from));
    house.onRoomKnock = (who, meet) => {
      callTell(meet ? 'meet-knock' : 'room-knock', who.uid, who.name);
      if (!dndOn()) A.SFX.knock();
      document.body.dataset.lastSfx = 'knock';
      document.body.dataset.sfxCount = String(Number(document.body.dataset.sfxCount ?? 0) + 1);
    };
    house.onRoomDenied = (room) => worldRef.current?.pushOut(room);
    house.onZoneDenied = () => {
      worldRef.current?.pushOutOfWhisper();
      toast('ห้องกระซิบล็อกอยู่ กด E เพื่อเคาะประตู');
    };
    house.onMeetDenied = (zone) => {
      boardOpen.value = false;
      pendingMode.current = null;
      if (meetMicOn.current) void media.setMic(false);
      meetMicOn.current = false;
      worldRef.current?.pushOutOfMeeting(zone);
    };
    house.onOwnError = (code, reason) => {
      if (code === 'knock_wait' || code === 'room_taken') house.knocked.value = null;
      const text = ownErrorText(code, reason);
      if (text) toast(text);
    };
    return () => {
      house.onKnock = undefined;
      house.onRoomKnock = undefined;
      house.onRoomDenied = undefined;
      house.onZoneDenied = undefined;
      house.onMeetDenied = undefined;
      house.onOwnError = undefined;
    };
  }, [house]);

  // desks: the house sat me down at a chair (walk there and sit) or stood me up, maybe because the owner is back
  useEffect(() => {
    house.onDeskMe = (id, out) => {
      const w = worldRef.current;
      if (id > 0) w?.sitAtChair(id);
      else {
        w?.stand();
        if (out) {
          toast(`${out}กลับมานั่งโต๊ะประจำแล้ว คุณลุกออกจากโต๊ะนี้`, 5000);
          house.notify(`${out}กลับมานั่งโต๊ะประจำของเขา คุณลุกออกจากโต๊ะนี้`, 'info', { temp: true });
        }
      }
    };
    return () => {
      house.onDeskMe = undefined;
    };
  }, [house]);

  // the desk card closes on a press anywhere else (capture: before the map opens a card for the new press) or Escape
  useEffect(() => {
    const away = (e: Event) => {
      if (pop.peek() && !(e.target as Element | null)?.closest?.('.pop, .vpop, .bellpop, .bell, .dock, .side-links')) {
        pop.value = null;
      }
      if (deskCard.peek() && !(e.target as Element | null)?.closest?.('.deskcard')) deskCard.value = null;
      if (plateCard.peek() && !(e.target as Element | null)?.closest?.('.platecard')) plateCard.value = null;
      if (setCard.peek() && !(e.target as Element | null)?.closest?.('.boardcard')) setCard.value = null;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        deskCard.value = null;
        plateCard.value = null;
        setCard.value = null;
      }
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', esc);
    };
  }, []);

  const openSpot = (a: string) => {
    spotPick.value = a;
  };

  const act = (a: string | null) => {
    sideOpen.value = false;
    const w = worldRef.current;
    if (!a || !w) return;
    // a game's spot on the map (sit-pok, sit-dummy, checkers = ลานโอเอ็กซ์ …) comes from the installed games
    if (gamesAtSpot(a).length > 1) {
      spotPick.value = a;
      return;
    }
    const game = installedAtSpot(a);
    // standing at the game's spot (E or the prompt) still sits at the piece
    if (game) return openGame(game.module.id, true);
    switch (a) {
      case 'tv':
        void media.setShare(!media.share.value);
        return;
      case 'hammock':
        w.sitAt(HAMMOCK.x, HAMMOCK.y, 'down');
        toast('นอนเล่นในเปลญวน · เดินเพื่อลุก');
        return;
      case 'stairs':
        travel('upstairs');
        return;
      case 'whisper':
        locked.value = !locked.value;
        if (!dndOn()) A.SFX.knock();
        toast(locked.value ? 'ล็อกห้องกระซิบแล้ว คนนอกต้องเคาะก่อนเข้า' : 'ปลดล็อกห้องกระซิบแล้ว');
        return;
      case 'knock':
        if (!dndOn()) A.SFX.knock();
        if (whisperLocker) {
          house.send({ t: 'knock', to: whisperLocker.sid });
          toast('เคาะประตูแล้ว รอคนข้างในเปิด');
        } else toast('ห้องไม่ได้ล็อก เดินเข้าไปได้เลย');
        return;
      case 'board':
        modal.value = 'board';
        return;
      case 'meet':
        enterMeeting(undefined, w.zone.value.id);
        return;
    }
  };

  /** The meeting room I stand in (the built-in one, or a built one), else null. */
  const meetZ = world?.isMeetZone(zone.id) ? zone.id : null;
  const inMeeting = !!meetZ;
  useEffect(() => {
    if (zone.id !== 'whisper' && locked.value) locked.value = false;
    if (inMeeting) {
      // in through a button: the view chosen there; walked in through the door: sit in the room on the map
      meetMode.value = pendingMode.current ?? 'room';
      pendingMode.current = null;
      house.meetAt.value = zone.id;
      house.meetKnocked.value = null;
      house.meetUnread.value = 0;
    } else {
      house.clearMeetingContent();
      boardOpen.value = false;
      meetMicOn.current = false;
    }
  }, [zone.id]);

  // The engine republishes position on welcome, including after a reconnect in the same room.
  useEffect(() => {
    if (meetZ && house.open) {
      house.send({ t: 'mt.chat.sync', room: meetZ });
      house.loadTranscript(meetZ);
    }
  }, [meetZ, house.sid.value]);

  // a meeting room opened while I stood at its door (or waited for an answer): just go in
  const lockedMeets = [
    house.meet.value?.locked ? MEET_ZONE : '',
    ...Object.entries(house.meets.value).map(([z, v]) => (v.locked ? z : '')),
  ]
    .filter(Boolean)
    .join(',');
  useEffect(() => {
    const w = worldRef.current;
    const at = w?.meetBump.peek() ?? house.meetKnocked.peek()?.zone ?? null;
    if (!at || lockedMeets.split(',').includes(at)) return;
    w?.offerMeetKnock(null);
    house.meetKnocked.value = null;
    toast('ห้องประชุมเปิดแล้ว เข้าได้เลย');
  }, [lockedMeets]);
  /** Lock a meeting room (from inside) or open it (from inside, or staff from anywhere). */
  const lockMeeting = (on: boolean, room: string = house.meetAt.peek()) => {
    house.send({ t: 'mt.lock', on, room });
    if (!dndOn()) A.SFX.knock();
    toast(on ? 'ล็อกห้องประชุมแล้ว คนข้างนอกต้องเคาะก่อนเข้า' : 'ปลดล็อกห้องประชุมแล้ว');
  };

  // "who is talking" rings are measured in the meeting room and while a game table screen is open
  const tableOpen = !!table.value;
  // Under a full-screen view (a game table, the online meeting, the house call's big view) nobody sees the map: the engine
  // keeps walking, hearing and the doors going and paints only now and then. (Asked of the page itself, after it changed,
  // so the map is never slowed down while anything of it shows.)
  const meetingOpen = inMeeting && meetMode.value === 'online';
  // Joining online temporarily lets meeting voices through Focus. Explicit speaker mute is independent.
  const muted = inGuestRoom || deaf.value || (focus.value && !meetingOpen);
  useLayoutEffect(() => {
    mesh.setDeafened(muted, inGuestRoom);
  }, [mesh, muted, inGuestRoom]);
  const hearOthers = () => {
    deaf.value = false;
    if (focus.peek() && !meetingOpen) setFocus(false);
    mesh.resumeAudio();
  };
  const sendingVideo = media.cam.value || media.share.value;
  useEffect(() => (sendingVideo ? keepVideoVisible() : undefined), [sendingVideo]);
  const callBig = callOpen.value;
  const liveSession = !!(
    inMeeting ||
    inCall.value ||
    pair.value ||
    myGrpId ||
    media.mic.value ||
    media.cam.value ||
    media.share.value
  );
  useLayoutEffect(() => {
    staleBusy.value = liveSession;
    return () => {
      staleBusy.value = false;
    };
  }, [liveSession]);
  const quiet = inMeeting || focus.value || callBig || inCall.value || status.value === 'meeting';
  const mapBusy = tableOpen || decorOpen || buildOpen || world?.deskEdit.value != null;
  const coming = newYearNow(houseDayStart(useHouseDay(house, true)));
  useEffect(() => {
    const over =
      (tableOpen || callBig || meetingOpen) && !!document.querySelector('.tview, .screen-loading, .world > .call');
    world?.setCovered(over);
    covered.value = over;
    // the table's opaque cover hides the weather layer behind it: its animation rests (see life-scene.css)
    document.documentElement.toggleAttribute('data-tview', tableOpen && over);
  }, [world, tableOpen, callBig, meetingOpen]);
  useEffect(
    () => () => {
      covered.value = false;
      document.documentElement.removeAttribute('data-tview');
    },
    [],
  );
  // Each screen closes the chat as it opens, and only then: chat opened afterwards (a message from a card) stays.
  // The break reminder opens by itself, so it leaves the chat alone.
  const page = modal.value === 'break' ? null : modal.value;
  useCloseAsOpens(page, closeChat);
  // the menus of the bottom bar too; the bell hangs from the top bar and leaves the chat as it is
  useCloseAsOpens(pop.value === 'bell' ? null : pop.value, closeChat);
  useCloseAsOpens(activityTab.value, closeChat);
  useCloseAsOpens(callOpen.value, closeChat);
  useCloseAsOpens(meetingOpen, closeChat);
  useCloseAsOpens(table.value, closeChat);
  useCloseAsOpens(profileOpen.value, closeChat);
  useCloseAsOpens(decorOpen, closeChat);
  useCloseAsOpens(buildOpen, closeChat);
  /** What the pop-out mini window shows: my mic, who is here, the house name. */
  const pipProps = () => ({
    privacy,
    house,
    media,
    mesh,
    self,
    houseName: house.house.value?.name ?? view.name,
    hearing: { nearby: worldRef.current?.nearby ?? emptyNearby, inCall },
  });
  // and while the pop-out mini window shows the faces
  const pipShown = pipOpen.value;
  // (and while I listen to the house music with my mic on, so the music can duck for whoever talks)
  const musicDuck = music.listening.value && media.mic.value;
  // and whenever I am linked to someone, for the green "กำลังพูด" ring on the map and in the side panel
  const linked = mesh.remote.value.size > 0;
  useEffect(() => {
    mesh.watchLevels(inMeeting || tableOpen || pipShown || musicDuck || linked);
  }, [inMeeting, tableOpen, pipShown, musicDuck, linked]);
  // on supported browsers the mini window follows active devices when I switch tabs, and closes when I come back
  const waitingInSimple = simple && !!asking.value;
  const pipPropsRef = useRef(pipProps);
  pipPropsRef.current = pipProps;
  useEffect(() => {
    if (waitingInSimple) return;
    const stop = autoPip(() => pipPropsRef.current(), music.listening);
    return () => {
      stop();
      closePip();
    };
  }, [media, music, waitingInSimple]);

  /** Voice for game table screens: who is talking or muted (by uid) and my own mic. */
  const tableVoice = useMemo<TableVoice>(
    () => ({
      mic: media.mic,
      toggleMic: () => void media.setMic(!media.mic.value),
      stateOf: (uid) => {
        if (uid === self.uid) return !media.mic.value ? 'muted' : media.loud.value ? 'talk' : 'idle';
        const peer = house.roster.value.find((x) => x.uid === uid);
        if (!peer) return 'idle';
        if (!peer.mic) return 'muted';
        return mesh.speaking.value.has(peer.sid) ? 'talk' : 'idle';
      },
    }),
    [rt],
  );

  const setMeetMode = (mode: MeetMode) => {
    meetMode.value = mode;
    storeSet('tw-meet-mode', mode);
    if (mode === 'online') boardOpen.value = false;
  };

  /** Rooms, floors and desks are in the house: out in an area I go home first, then do it. False when I am home. */
  const homeFirst = (then: () => void): boolean => {
    if (!house.area.peek()) return false;
    worldRef.current?.goToArea(0, then);
    return true;
  };

  /** Sit at the meeting table (getting there if needed) in the chosen view. */
  const enterMeeting = (mode: MeetMode = meetMode.value, zoneId: string = MEET_ZONE) => {
    sideOpen.value = false;
    const w = worldRef.current;
    if (!w) return;
    if (house.status.value !== 'open') return toast('กำลังเชื่อมต่อบ้าน รอสักครู่');
    if (modal.peek() === 'meet') modal.value = null;
    closeChat();
    if (homeFirst(() => enterMeeting(mode, zoneId))) return;
    w.visitLevel(null);
    const inside = w.zone.value.id === zoneId;
    if (houseDisplay.peek() === 'simple') mode = 'room';
    else if (houseDisplay.peek() === 'map' || mode === 'online') storeSet('tw-meet-mode', mode);
    // locked: nobody steps in from outside without being let in; offer to knock instead
    if (!inside && !w.mayEnterMeet(zoneId)) return w.offerMeetKnock(zoneId);
    if (inside) meetMode.value = mode;
    else pendingMode.current = mode;
    if (!inside || !w.self.sit) {
      if (!w.sitAtMeeting(zoneId)) toast('เก้าอี้เต็มแล้ว ยืนร่วมประชุมได้', 4000);
    }
    mesh.resumeAudio();
    if (inside) return;
    if (
      mode === 'online' &&
      // Joining to listen must not turn a muted, protected or previously used microphone back on.
      !focus.peek() &&
      !deaf.peek() &&
      !media.rawTrack &&
      !house.speechEnabled.value &&
      !media.mic.value &&
      !house.office.value.stages.some((s) => s.zone === zoneId && s.uid !== self.uid && s.until > house.serverNow())
    ) {
      void media.setMic(true);
      meetMicOn.current = true;
      toast(media.pushToTalk.peek() ? 'เข้าห้องประชุมแล้ว กดค้างเพื่อพูด' : 'เข้าห้องประชุมแล้ว กำลังเปิดไมค์', 3500);
    } else if (mode === 'room' && houseDisplay.peek() !== 'simple')
      toast('เข้าห้องประชุมแล้ว เช็กไมค์และคอลที่เปิดอยู่ก่อนคุย', 3500);
  };

  /** Jump into a room from the side panel (the meeting room: take a seat at the table). */
  const travel = (id: string) => {
    const w = worldRef.current;
    if (!w || w.deskEdit.value !== null) return toast('จัดโต๊ะให้เสร็จก่อนเปลี่ยนชั้น');
    setDecorOpen(false);
    setBuildOpen(false);
    sideOpen.value = false;
    activityTab.value = '';
    chooseDisplay('map');
    if (homeFirst(() => travel(id))) return;
    w.visitLevel(isLevel(id) ? id : null);
  };
  const goRoom = (id: string) => {
    if (isLevel(id)) return travel(id);
    sideOpen.value = false;
    const w = worldRef.current;
    if (!w) return;
    const area = areaOfZone(id);
    if (area) return area === house.area.peek() ? toast(`อยู่ที่${roomName(id)}แล้ว`) : w.goToArea(area);
    if (homeFirst(() => roomOf(w.zone.peek().id) !== id && goRoom(id))) return;
    if (w.isMeetZone(id)) return enterMeeting(display === 'office' ? 'room' : meetMode.value, id);
    if (roomOf(w.zone.value.id) === id) return toast(`อยู่ที่${roomName(id)}แล้ว`);
    // The zone subscription also covers walking, shortcuts and rooms removed by another user.
    if (w.isMeetZone(w.zone.value.id)) boardOpen.value = false;
    if (w.goToZone(id)) return;
    // a locked private room of someone else: offer to knock instead of just refusing
    const locked = isRoomZone(id) ? layoutNow.rooms.find((r) => roomZone(r.id) === id) : undefined;
    if (locked?.locked && locked.owner !== self.uid) return w.offerKnock(locked.id);
    if (id === 'whisper' && whisperLocker && simple) return act('knock');
    if (id === 'whisper' && w.goToZone('wdoor')) return toast('ห้องกระซิบล็อกอยู่ กด E เพื่อเคาะประตู');
    toast(`ไปที่${roomName(id)}ไม่ได้ตอนนี้`);
  };

  /** Who is in a room, under its row or card (me first). */
  const roomPeople = (zid: string, people: typeof ents) => (
    <ul class="people">
      {roomOf(zone.id) === zid && (
        <TalkRow
          talking={() => meTalking.value}
          row={(talking) => (
            <li class={`person${talking ? ' talking' : ''}`}>
              <Portrait pid={myPid} />
              <div class="pinfo">
                <b>
                  {self.name}
                  <em>คุณ</em>
                  {media.fx.value && <FxBadge fx={media.fx.value} />}
                </b>
                <span>
                  <OffMark house={house} uid={self.uid} />
                  {talking ? 'กำลังพูด' : label.value || STATUS_TEXT[status.value]}
                  {spotOf(zone.id) ? ` · ${spotOf(zone.id)}` : ''}
                </span>
              </div>
              <span class="sdot" style={{ background: STATUS_HEX[status.value] }} />
            </li>
          )}
        />
      )}
      {people.map((e) => (
        <TalkRow
          key={e.sid}
          talking={() => e.mic && mesh.speaking.value.has(e.sid)}
          row={(talking) => personRow(e, talking)}
        />
      ))}
    </ul>
  );
  const personRow = (e: (typeof ents)[number], talking: boolean) => (
    <li class={`person${talking ? ' talking' : ''}`}>
      <button
        type="button"
        class="person-btn"
        onClick={(ev) => {
          const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
          sideOpen.value = false;
          person.value = { sid: e.sid, x: r.right, y: r.top };
        }}
      >
        <Portrait pid={ensurePerson(e.uid, e.name, e.look)} />
        <div class="pinfo">
          <b>
            {e.name}
            {roleLabel(house, e.uid, 'เจ้าของ') && <em>{roleLabel(house, e.uid, 'เจ้าของ')}</em>}
            {e.fx && <FxBadge fx={e.fx} />}
          </b>
          <span>
            <OffMark house={house} uid={e.uid} />
            {talking ? 'กำลังพูด' : e.label || (STATUS_TEXT[e.status] ?? '')}
            {e.call ? ' · ในคอล' : ''}
            {spotOf(e.zone) ? ` · ${spotOf(e.zone)}` : ''}
          </span>
        </div>
      </button>
      <span class={`pstat ${e.mic ? '' : 'off'}`} title={talking ? 'กำลังพูด' : e.mic ? 'เปิดไมค์' : 'ปิดไมค์'}>
        {talking ? (
          <span class="talk-bars" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        ) : (
          <Icon name={e.mic ? 'mic' : 'micOff'} />
        )}
      </span>
    </li>
  );

  /** One row of the room list: the meeting room, a built room, a game table, or a spot of the first house. */
  const renderRoom = (zid: string, join = false) => {
    const people = byRoom.get(zid);
    const list = people ? roomPeople(zid, people) : null;
    if (zid === MEET_ZONE && home.meet)
      return (
        <div class="room-block" key={zid} data-room={zid}>
          <MeetCard
            house={house}
            zone={MEET_ZONE}
            here={meetZ === MEET_ZONE}
            mode={meetMode.value}
            staff={house.can('build')}
            onEnter={(mode) => enterMeeting(mode)}
            onLock={(on) => lockMeeting(on, MEET_ZONE)}
            onKnock={() => {
              sideOpen.value = false;
              if (join) modal.value = null;
              knockMeeting(house);
            }}
            join={join}
          >
            {list}
          </MeetCard>
        </div>
      );
    const meetRoom = isMeetRoomZone(layoutNow, zid) ? layoutNow.rooms.find((r) => roomZone(r.id) === zid) : undefined;
    if (meetRoom)
      return (
        <div class="room-block" key={zid} data-room={zid}>
          <MeetCard
            house={house}
            zone={zid}
            name={meetRoom.name || undefined}
            here={meetZ === zid}
            mode={meetMode.value}
            staff={house.can('build')}
            onEnter={(mode) => enterMeeting(mode, zid)}
            onLock={(on) => lockMeeting(on, zid)}
            onKnock={() => {
              sideOpen.value = false;
              if (join) modal.value = null;
              knockMeeting(house, zid);
            }}
            join={join}
          >
            {list}
          </MeetCard>
        </div>
      );
    const built = isRoomZone(zid) ? layoutNow.rooms.find((r) => roomZone(r.id) === zid) : undefined;
    if (built && !built.priv)
      return (
        <div class="room-block" key={zid}>
          <SharedRoomCard
            house={house}
            room={built}
            count={(people?.length ?? 0) + (roomOf(zone.id) === zid ? 1 : 0)}
            staff={house.can('build')}
          >
            {list}
          </SharedRoomCard>
        </div>
      );
    const priv = isRoomZone(zid) ? layoutNow.rooms.find((r) => roomZone(r.id) === zid && r.priv) : undefined;
    if (priv)
      return (
        <div class="room-block" key={zid}>
          <PrivateRoomCard
            house={house}
            room={priv}
            members={members.value}
            here={roomOf(zone.id) === zid}
            inside={people ?? []}
            staff={house.can('build')}
            myUid={self.uid}
            onGo={() => goRoom(zid)}
          />
        </div>
      );
    // the front yard has no row of its own any more (it goes from the map later), but people standing in it are still listed (just their
    // names, no card), so they can be poked, called into a talk and seen talking from here
    if (zid === 'yard')
      return people ? (
        <div class="room-block" key={zid}>
          {list}
        </div>
      ) : null;
    // the game tables of a room are listed in the วงเกม dialog; here the room is only its name and who is in it (ใต้ถุน, ห้องกระซิบ)
    const { area, act, game, here } = gameAt(zid);
    const n = (people?.length ?? 0) + (roomOf(zone.id) === zid ? 1 : 0);
    const beside = house.areas.value.find((a) => areaZone(a.id) === zid);
    return (
      <div class="room-block" key={zid} data-room={zid}>
        <section class="prow shared" data-place={zid}>
          <div class="prow-t">
            <span class="prow-n">
              <button
                type="button"
                class="room-go"
                title={area ? `เข้า${roomName(zid)}` : `ไปที่${roomName(zid)}`}
                onClick={() =>
                  area && game ? (here.length > 1 && act ? openSpot(act) : openGame(game.module.id)) : goRoom(zid)
                }
              >
                <Icon name={beside?.icon ?? (zid === 'whisper' ? 'door' : 'house')} />
                <b>{roomName(zid)}</b>
                {zid === 'whisper' && whisperLocker && <Icon name="lock" />}
              </button>
            </span>
          </div>
          <div class="prow-d">
            {n ? `ตอนนี้มี ${n} คนอยู่${beside ? 'ที่นี่' : carOfZone(zid) ? 'ในรถ' : 'ในห้อง'}` : 'ตอนนี้ไม่มีใครอยู่'}
          </div>
          {list}
        </section>
      </div>
    );
  };

  // the side list: shared rooms (the meeting room, built shared rooms, the first house's spots), then private rooms;
  // the group headings show once the house has built rooms
  const isPriv = (z: string) => !!layoutNow.rooms.find((r) => roomZone(r.id) === z && r.priv);
  const isBuiltShared = (z: string) => !!layoutNow.rooms.find((r) => roomZone(r.id) === z && !r.priv);
  const sharedZones = [
    ...rooms.filter((z) => z === MEET_ZONE),
    ...rooms.filter((z) => isBuiltShared(z)),
    ...rooms.filter((z) => z !== MEET_ZONE && !isBuiltShared(z) && !isPriv(z)),
  ];
  const privZones = rooms.filter(isPriv);
  const some = layoutNow.rooms.length > 0;
  const sections = [
    { key: 'shared', title: some ? 'ห้องรวม' : '', zones: some ? sharedZones : rooms },
    { key: 'areas', title: 'พื้นที่ข้างบ้าน', zones: house.areas.value.map((a) => areaZone(a.id)) },
    { key: 'priv', title: 'ห้องส่วนตัว', zones: some ? privZones : [] },
  ].filter((sec) => sec.key === 'shared' || sec.zones.length);

  // a click anywhere on a room's row or card (not on its own buttons) goes to that room
  const sideRef = useRef<HTMLDivElement>(null);
  const goRoomRef = useRef(goRoom);
  goRoomRef.current = goRoom;
  useEffect(() => {
    const el = sideRef.current;
    if (!el) return;
    const onClick = (ev: MouseEvent) => {
      const t = ev.target as HTMLElement;
      if (t.closest('button, a, input, select, .person, .prow-menu')) return;
      const room = t.closest<HTMLElement>('[data-room]')?.dataset.room;
      if (room) goRoomRef.current(room);
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
  }, [simple]);

  const exitMeeting = (keep: boolean) => {
    leaving.value = false;
    const w = worldRef.current;
    if (!w?.isMeetZone(w.zone.peek().id)) return;
    const here = w.zone.peek().id;
    if (keep) {
      media.cancelInactive();
      if (privacy.level.peek() !== 'general') void media.setShare(false);
    } else privacy.stop('ออกจากห้องประชุมแล้ว ปิดไมค์ กล้อง และหยุดแชร์จอแล้ว');
    boardOpen.value = false;
    approvedExit.current = here;
    try {
      w.leaveMeeting(here);
    } finally {
      // A blocked door must not grant permission for a future exit.
      approvedExit.current = null;
    }
  };
  const leaveMeeting = () => {
    // Never move a manual capture to a new audience without agreement. A mic opened
    // solely for automatic meeting entry and recommended-mode shares end at the door.
    if (
      !simple &&
      (media.cam.peek() ||
        (media.mic.peek() && !meetMicOn.current) ||
        (media.share.peek() && privacy.level.peek() === 'general'))
    )
      leaving.value = true;
    else exitMeeting(false);
  };

  // the table we sit at was closed by the owner (the table socket says so too; whichever comes first)
  const tableIds = house.tables.value.map((t) => t.table).join(',');
  useEffect(() => {
    if (!table.value || house.status.value !== 'open' || !tableIds || tableIds.split(',').includes(table.value)) return;
    table.value = null;
    worldRef.current?.stand();
    void refreshChips();
    toast('ปิดวงแล้ว คืนชิปบนโต๊ะเข้ากระเป๋าแล้ว');
  }, [tableIds]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (houseDisplay.peek() === 'simple' || t.tagName === 'SELECT') return;
      const fullMeeting = !!worldRef.current?.isMeetZone(worldRef.current.zone.value.id) && meetMode.value === 'online';
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || table.value || modal.value || fullMeeting) return;
      if (document.querySelector('.modal-wrap:not([hidden])')) return;
      // while decorating, E picks up and puts down pieces (the world handles it): it does not open the spot here
      if (e.code === 'KeyE' && !worldRef.current?.decorating) {
        const w = worldRef.current;
        if (e.repeat) return;
        if (w?.isMeetZone(w.zone.value.id) && w.nearSpot.value === 'meetboard') boardOpen.value = true;
        else if (w?.car.value?.inside) w.carKey();
        else if (w?.nearShop.value) w.openShop('stall');
        else if (w?.car.value && !w.zone.value.act) w.carKey();
        else if (!w?.useNearby()) act(w?.zone.value.act ?? null);
      }
      if (e.code === 'Enter') {
        chatOpen.value = true;
        house.chatOpen = true;
      }
      if (e.code === 'Escape') {
        if (pop.value === 'more' && moreSub.value) {
          moreSub.value = false;
          return;
        }
        sideOpen.value = false;
        pop.value = null;
        person.value = null;
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const toggleCall = () => {
    if (inCall.value) stopSimpleMedia();
    if (inCall.value && !worldRef.current?.isMeetZone(worldRef.current.zone.value.id)) mesh.sfu.audience('');
    batch(() => {
      inCall.value = !inCall.value;
      callOpen.value = inCall.value;
    });
    if (inCall.value) openCallMic();
    toast(inCall.value ? 'เข้าคอลทั้งบ้านแล้ว เช็กไมค์ก่อนคุย' : 'ออกจากคอลทั้งบ้านแล้ว เช็กว่าไมค์ยังเปิดอยู่ไหม');
  };

  /** Open (or close) a dock popover right above its button, kept inside the map. */
  const openPop = (name: Exclude<PopName, null>, ev: MouseEvent) => {
    if (pop.value === name) {
      pop.value = null;
      return;
    }
    const button = ev.currentTarget as HTMLElement;
    const b = button.getBoundingClientRect();
    const host = button.closest('.world')?.getBoundingClientRect();
    popX.value = host?.width ? `${((b.left + b.width / 2 - host.left) / host.width) * 100}%` : null;
    // a friend's card would lie over the menu on a phone
    person.value = null;
    pop.value = name;
  };
  const popStyle = { '--anchor': popX.value ?? '50%' };

  // The same actions move into “อื่น ๆ” on maps too narrow for a full toolbar.
  const extraActions = () => (
    <>
      <button
        type="button"
        class={`dk ${focus.value ? 'on focus' : ''}`}
        aria-label="โฟกัส: ไม่ได้ยินเสียงคนรอบตัว"
        aria-pressed={focus.value}
        title="โฟกัส: ไม่ได้ยินเสียงคนรอบตัว และขึ้นสถานะอย่าเพิ่งกวน"
        onClick={() => {
          setFocus(!focus.value);
          pop.value = null;
        }}
      >
        <Icon name={focus.value ? 'headOff' : 'head'} />
        <small>{focus.value ? 'กำลังโฟกัส' : 'โฟกัส'}</small>
      </button>
      {CAN_SHARE_SCREEN && (
        <button
          type="button"
          class={`dk share ${media.share.value ? 'on' : ''}`}
          aria-label="แชร์จอ"
          aria-pressed={media.share.value}
          onClick={() => {
            pop.value = null;
            void media.setShare(!media.share.value);
          }}
        >
          <Icon name="screen" />
          <small>{media.share.value ? 'หยุดแชร์' : 'แชร์จอ'}</small>
        </button>
      )}
      <span class="dsep" />
      <button type="button" class="dk" aria-label="ปาของ" onClick={(ev) => openPop('throw', ev)}>
        <Icon name="egg" />
        <small>ปาของ</small>
      </button>
      <button type="button" class="dk" aria-label="ความรู้สึก" onClick={(ev) => openPop('emote', ev)}>
        <Icon name="smile" />
        <small>ความรู้สึก</small>
      </button>
    </>
  );

  const throwItem = (item: ThrowItem, sid?: number) => {
    pop.value = null;
    const who = worldRef.current?.throwAt(item, sid);
    if (!who) toast('ไม่มีใครอยู่ใกล้ ๆ ให้ปา');
  };

  const prompt = zone.act ? A.PROMPTS[zone.act] : null;
  const carAction = !!world?.car.value && (world.car.value.inside || (!zone.act && !world.nearShop.value));
  const itemAction =
    world &&
    !carAction &&
    !world.nearShop.value &&
    !decorOpen &&
    !buildOpen &&
    (world.holding.value ? (world.holding.value === 'coffee' ? 'ดื่มกาแฟ' : 'กินของว่าง') : world.nearUse.value?.label);
  const promptText =
    zone.act === 'whisper'
      ? locked.value
        ? 'ปลดล็อก'
        : 'ล็อกห้อง'
      : zone.act === 'tv' && media.share.value
        ? 'หยุดแชร์'
        : prompt?.[1];
  const tablesLive = house.tables.value;
  /** The game of a room (spot) with the tables it lists: the first house's game spots, and the lawn that offers several games. */
  const gameAt = (zid: string) => {
    const area = home.gameAreas.find((z) => z.id === zid);
    const act = home.zones.find((z) => z.id === zid)?.act ?? area?.act;
    const game = act ? installedAtSpot(act) : null;
    const here = act ? gamesAtSpot(act) : [];
    const tables = game
      ? tablesLive.filter((t) => (here.length > 1 ? here : [game]).some((g) => g.module.id === t.game))
      : [];
    return { area, act, game, here, tables };
  };
  const spots = gameRooms.flatMap((id) => {
    const { game, here, act, tables } = gameAt(id);
    if (!game || !act) return [];
    return [{ id, room: roomName(here.length > 1 ? id : roomOf(id)), tables, act, shared: here.length > 1 }];
  });
  /**
   * Tables no room of the map lists (หาสายลับ, or a game whose spot this house does not have): the gallery lists them on
   * their own. The table of a placed set is listed only while a round is running, so the others can join or watch.
   */
  const inRooms = new Set(spots.flatMap((s) => s.tables.map((t) => t.table)));
  const partyTables = tablesLive.filter((t) => !inRooms.has(t.table) && (!setTableIds.has(t.table) || t.live));
  const drawers = (house.dg.value?.players ?? []).filter((p) => p.here).map((p) => p.name);
  const playing =
    [...spots.flatMap((s) => s.tables), ...partyTables].filter((t) => t.players.length > 0).length +
    (drawers.length ? 1 : 0);
  const offline = members.value.filter((m) => m.uid !== self.uid && !ents.some((e) => e.uid === m.uid));
  const myPid = ensurePerson(self.uid, self.name, self.look);
  const journalMember = house.journal.value && members.value.find((member) => member.uid === self.uid);
  const loanOffers = myLoans.value?.house === view.id ? offersFor(self.uid, myLoans.value.list).length : 0;

  /** The section on screen, if it belongs to a nav group. */
  const section: Section | null = activityTab.value
    ? activityTab.value === 'seasons'
      ? null
      : 'activities'
    : modal.value !== null && modal.value in SECTIONS
      ? (modal.value as Section)
      : null;
  const group = GROUPS.find((g) => section && (g.tabs as readonly Section[]).includes(section));
  const openSection = (id: Section) => {
    if (id === 'activities') return openActivity('catalog');
    // the gallery leaves the phone's drawer open, so closing it comes back to the menu
    if (id !== 'gallery') sideOpen.value = false;
    activityTab.value = '';
    modal.value = id;
  };
  const panel: Panel | null =
    group && section
      ? {
          title: group.title,
          tab: section,
          tabs: group.tabs
            .filter((id) => id !== 'meet' || firstMeet)
            .map((id) => ({
              id,
              label: SECTIONS[id][0],
              icon: SECTIONS[id][1],
              badge: id === 'gallery' ? playing : id === 'league' ? loanOffers : 0,
              ok: id === 'gallery',
            })),
          switched: panelSwitched.current,
          pick: (id) => {
            panelSwitched.current = true;
            openSection(id as Section);
          },
        }
      : null;
  const navButtons = (cls: string) =>
    GROUPS.map((g) => {
      const on = group === g;
      const notes =
        g.title === 'เล่น'
          ? [playing > 0 && `${playing} วงมีคนเล่น`, loanOffers > 0 && `คำขอยืมชิป ${loanOffers}`].filter(Boolean)
          : [];
      return (
        <button
          type="button"
          key={g.title}
          class={`${cls}${on ? ' on' : ''}${g.title === 'เล่น' ? ' nav-play' : ''}`}
          aria-haspopup="dialog"
          aria-expanded={on}
          data-tour={g.title === 'เล่น' ? 'activities' : undefined}
          aria-label={[g.title, ...notes].join(' ')}
          onKeyDown={(e) => {
            // Activate this button without also starting push-to-talk or opening the map chat.
            if (e.code === 'Space' || e.code === 'Enter') e.stopPropagation();
          }}
          onClick={() => {
            panelSwitched.current = false;
            openSection(g.tabs[0]);
          }}
        >
          <Icon name={g.icon} />
          <small>{g.title}</small>
          {g.title === 'เล่น' && playing > 0 && <i class="nbadge ok">{playing}</i>}
          {g.title === 'เล่น' && loanOffers > 0 && <i class="nbadge">{loanOffers}</i>}
        </button>
      );
    });

  const launch = (className: string) => (
    <button type="button" class={className} aria-label="กิจกรรมในบ้าน" onClick={() => openActivity('catalog')}>
      <Icon name="star" />
      <small>กิจกรรม</small>
    </button>
  );
  const enterTable = (id: string) => {
    activityTab.value = '';
    tagRef.current?.(id);
  };
  return (
    <div
      class={`app${sideFold.value ? ' side-fold' : ''}`}
      id="app"
      data-house-theme={theme}
      data-view={display}
      data-side={sideFold.value ? 'fold' : 'open'}
    >
      {leavingHouse && !simple && <LeaveConfirm onClose={() => setLeavingHouse(false)} />}
      {!simple && (
        <>
          <nav class="rail" aria-label="เมนูบ้าน">
            <button
              type="button"
              class="home-btn"
              aria-label="กลับหน้าแรก"
              title="กลับหน้าแรก"
              aria-haspopup="dialog"
              onClick={() => setLeavingHouse(true)}
            >
              <span>{view.name.slice(0, 2)}</span>
              <i class="online">{online}</i>
            </button>
            <button
              type="button"
              class={`rail-btn${sideFold.value ? '' : ' on'}`}
              aria-pressed={!sideFold.value}
              onClick={() => setFold(!sideFold.value)}
            >
              <Icon name="house" />
              <small>ห้อง</small>
            </button>
            {navButtons('rail-btn')}
            {sideFold.value && (
              <button
                type="button"
                class="rail-btn rail-music"
                aria-label="เพลงของบ้าน"
                aria-expanded={miniMusic.value}
                onClick={() => (miniMusic.value = !miniMusic.value)}
              >
                <Icon name="head" />
                <small>เพลง</small>
                {music.house.music.value?.st?.playing && <i class="rail-playing" data-playing />}
              </button>
            )}
            <div class="rail-foot">
              {journalMember ? (
                <button
                  type="button"
                  class="journal-rail"
                  title="สมุดประจำบ้าน"
                  aria-label="สมุดประจำบ้าน"
                  onClick={() => (modal.value = 'journal')}
                >
                  <Portrait pid={myPid} />
                  <Icon name="star" />
                </button>
              ) : (
                <Portrait pid={myPid} />
              )}
            </div>
          </nav>

          {sideOpen.value && (
            <button type="button" class="side-scrim" aria-label="ปิดเมนู" onClick={() => (sideOpen.value = false)} />
          )}
          <button
            type="button"
            class="side-fold-btn"
            aria-label={sideFold.value ? 'ขยายแผงข้าง' : 'พับแผงข้าง'}
            title={sideFold.value ? 'ขยายแผงข้าง' : 'พับแผงข้าง'}
            onClick={() => setFold(!sideFold.value)}
          >
            {sideFold.value ? '›' : '‹'}
          </button>
          {sideFold.value && miniMusic.value && (
            <MiniMusic
              music={music}
              onClose={() => (miniMusic.value = false)}
              onOpenPanel={() => {
                miniMusic.value = false;
                music.panelOpen.value = true;
              }}
            />
          )}
          <aside class={`side${sideOpen.value ? ' open' : ''}`} aria-label="คนและวงในบ้าน" id="house-side">
            {/* phones hide the rail, and its home button with it */}
            <button type="button" class="side-home" aria-haspopup="dialog" onClick={() => setLeavingHouse(true)}>
              <Icon name="door" />
              กลับหน้าแรก · สลับบ้าน
              <Icon name="chev" />
            </button>
            <header class="side-head">
              <div>
                <HouseTitle id={view.id} name={house.house.value?.name ?? view.name} role={role} editing={renaming} />
                <p>
                  <i class="dot" />
                  ออนไลน์ {online} คน · สมาชิก {members.value.length} คน
                </p>
                <p class="netline">
                  <span class={`netb ${conn === 'open' ? 'live' : ''}`}>
                    {conn === 'open' ? 'เชื่อมต่อแล้ว' : conn === 'kicked' ? 'ถูกเชิญออก' : 'กำลังเชื่อมต่อ…'}
                  </span>
                  {roleLabel(house, self.uid, 'เจ้าของบ้าน') && (
                    <span class="ownb">{roleLabel(house, self.uid, 'เจ้าของบ้าน')}</span>
                  )}
                </p>
              </div>
              {!renaming.value && (
                <button type="button" class="btn sm" onClick={() => (modal.value = 'invite')}>
                  <Icon name="invite" />
                  ชวน
                </button>
              )}
            </header>
            <nav class="side-nav" aria-label="เมนูบ้าน (มือถือ)">
              <button type="button" class="on" aria-label="ห้อง" onClick={() => sideRef.current?.scrollTo({ top: 0 })}>
                <Icon name="house" />
                <small>ห้อง</small>
              </button>
              {navButtons('')}
            </nav>
            <div class="side-scroll" ref={sideRef}>
              {offLine}
              <NextEvent house={house} onOpen={(id) => goNotice({ k: 'events', id })} />
              <div class="side-h">
                <h2>ห้อง</h2>
                <ManageMenu
                  acts={[
                    canFurnish && {
                      icon: 'star',
                      label: inArea ? 'แต่งพื้นที่นี้' : 'แต่งบ้าน',
                      hint: 'วางของ ย้ายของ',
                      run: () => {
                        // on phones the side drawer covers the map: close it so there is floor to place on
                        sideOpen.value = false;
                        world?.visitLevel(null);
                        chooseDisplay('map');
                        setBuildOpen(false);
                        setDecorOpen(true);
                      },
                    },
                    canBuild && {
                      icon: 'door',
                      label: 'สร้างห้อง',
                      hint: 'ตั้งห้องใหม่ ปรับขนาดห้อง',
                      run: () => {
                        sideOpen.value = false;
                        world?.visitLevel(null);
                        chooseDisplay('map');
                        setDecorOpen(false);
                        setBuildOpen(true);
                      },
                    },
                    house.can('tables') && {
                      icon: 'cards',
                      label: 'จัดวง',
                      hint: 'เพิ่ม ลบ ตั้งกติกาวงเกม',
                      run: () => (modal.value = 'tables'),
                    },
                  ]}
                />
              </div>
              {sections.map((sec) => (
                <Fragment key={sec.key}>
                  {sec.title && <h3 class="room-grp">{sec.title}</h3>}
                  {sec.zones.map((zid) => renderRoom(zid))}
                </Fragment>
              ))}
              {offline.length > 0 && (
                <>
                  <h2>ไม่ได้ออนไลน์</h2>
                  <ul class="people dim">
                    {offline.map((m) => (
                      <li class="person" key={m.uid}>
                        <Portrait pid={ensurePerson(m.uid, m.name, m.look)} />
                        <div class="pinfo">
                          <b>{m.name}</b>
                          <span>
                            <OffMark house={house} uid={m.uid} />
                            {house.house.value?.owner === m.uid
                              ? 'เจ้าของบ้าน'
                              : house.isCoOwner(m.uid)
                                ? 'เจ้าของร่วม'
                                : 'สมาชิก'}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <footer class="side-foot">
              <MusicCard music={music} onOpen={() => (music.panelOpen.value = !music.panelOpen.value)} />
              <div class="side-links">
                <button
                  type="button"
                  onClick={() => {
                    sideOpen.value = false;
                    popX.value = null;
                    pop.value = pop.value === 'voice' ? null : 'voice';
                  }}
                >
                  <Icon name="gear" />
                  ตั้งค่าเสียง
                </button>
                <button type="button" onClick={() => (modal.value = 'help')}>
                  <Icon name="help" />
                  วิธีเล่น
                </button>
              </div>
            </footer>
          </aside>
        </>
      )}

      <main class="world">
        <MeetingCapture
          house={house}
          media={media}
          room={meetZ}
          privateCall={!!(pair.value || myGrpId || inCall.value)}
        />
        <LifeScene quiet={quiet} covered={mapBusy} house={house} world={world} music={music} openTab={openActivity} />
        {coming && (
          <NewYear
            house={house}
            world={world}
            coming={coming}
            quiet={quiet}
            focus={focus.value}
            covered={mapBusy}
            simple={simple}
            away={house.area.value > 0}
          />
        )}
        <SocialNotices house={house} openTab={openActivity} enterTable={enterTable} />
        {house.meetPlanned.value && <MeetPlanNotice house={house} />}
        {awayOpen.value && awayCard.value?.house === house.id && (
          <AwayCard
            rows={awayCard.value.rows}
            ago={awaySince(awayCard.value.since, Date.now())}
            sheet={typeof matchMedia === 'function' && matchMedia('(max-width: 900px)').matches}
            onGo={goNotice}
            onClose={() => (awayOpen.value = false)}
          />
        )}
        {!simple && (
          <PollMapCard
            house={house}
            hidden={pollCardHidden({
              modal: modal.value !== null,
              activity: activityTab.value !== '',
              popover: pop.value !== null,
              board: boardOpen.value,
              chat: chatOpen.value,
              profile: profileOpen.value,
              side: sideOpen.value,
              rules: rulesOpen.value,
              tool: tableOpen || decorOpen || buildOpen || world?.deskEdit.value != null || callOpen.value,
              personMenu: person.value !== null || setCard.value !== null,
              call: incoming.value > 0 || poke.value > 0 || !!grpInvite.value || asking.value > 0,
            })}
          />
        )}
        <OfficeStatus house={house} media={media} zone={zone.id} open={() => openActivity('cowork')} />
        {!simple && launch('px small-activities')}
        {isLevel(zone.id) && (
          <div class="floor-controls">
            <button type="button" class="btn sm" onClick={() => openActivity('levels')}>
              ลิฟต์
            </button>
            {zone.id === 'backyard' ? (
              <button type="button" class="btn sm" onClick={() => openActivity('garden')}>
                ดูแลสวน
              </button>
            ) : (
              <button
                type="button"
                class="btn sm"
                onClick={() => travel(zone.id === 'rooftop' ? 'upstairs' : 'rooftop')}
              >
                {zone.id === 'rooftop' ? 'ลงชั้น 2' : 'ขึ้นดาดฟ้า'}
              </button>
            )}
            <button type="button" class="btn sm" onClick={() => travel('ground')}>
              กลับชั้น 1
            </button>
          </div>
        )}

        <canvas
          ref={cvRef}
          id="wc"
          hidden={display !== 'map'}
          tabIndex={0}
          aria-label="แผนที่ใต้ถุนบ้าน เดินด้วย WASD ปุ่มลูกศร หรือคลิกจุดหมาย กด E เพื่อใช้ของตรงหน้า"
        />
        {simple && (
          <SimpleView
            title={house.house.value?.name ?? view.name}
            picker={<ViewPicker />}
            switcher={
              <>
                <button
                  type="button"
                  aria-label="ป้องกันลืมปิด ไมค์ กล้อง แชร์จอ"
                  onClick={() => (privacy.settings.value = true)}
                >
                  <Icon name="shield" />
                </button>
                {launch('simple-activities')}
              </>
            }
            house={house}
            off={offLine}
            media={media}
            mesh={mesh}
            rooms={[...sharedZones, ...privZones]
              .filter((id) => id !== 'yard' || !(home.fused || !home.base) || zone.id === 'yard')
              .map((id) => {
                const room = layoutNow.rooms.find((r) => roomZone(r.id) === id);
                const meeting = id === MEET_ZONE || !!room?.meet;
                return {
                  id,
                  meeting,
                  name:
                    room?.priv && room.owner
                      ? house.named(plateText(room), room.owner)
                      : id === 'yard' && layoutNow.corridors.length
                        ? home.fused || !home.base
                          ? 'ทางเดิน'
                          : 'ทางเดินและลานหน้าบ้าน'
                        : roomName(id),
                  locked: meeting
                    ? !!house.viewOf(id)?.locked
                    : id === 'whisper'
                      ? !!whisperLocker || locked.value
                      : !!room?.locked,
                  voice: room || meeting || id === 'whisper' ? roomVoiceLabel(room) : 'ได้ยินคนใกล้ ๆ',
                };
              })}
            here={roomOf(zone.id)}
            roomOf={roomOf}
            near={near}
            go={goRoom}
            talk={askTalk}
            pair={pair.value}
            asking={asking.value}
            leaveTalk={endTalk}
            leaveRoom={() => {
              if (myGrp) {
                stopSimpleMedia();
                house.send({ t: 'grp.leave' });
              } else if (inCall.value) toggleCall();
              else if (inMeeting) leaveMeeting();
              else goRoom('under');
            }}
            inGroup={!!myGrp}
            inCall={inCall.value}
            muted={muted}
            unmute={hearOthers}
          />
        )}
        {display === 'office' && world && (
          <OfficeView world={world} house={house} mesh={mesh} media={media} onRoom={goRoom} onPerson={pickPerson} />
        )}
        {!simple && (
          <>
            <button
              type="button"
              class="menu-btn px"
              aria-label="เมนูบ้าน: วง คน นัด ลีก บอร์ด"
              aria-expanded={sideOpen.value}
              aria-controls="house-side"
              onClick={() => (sideOpen.value = !sideOpen.value)}
            >
              <Icon name="menu" />
            </button>
            <Joystick world={world} />
            {display === 'map' && !decorOpen && !buildOpen && <FightButton world={world} />}
            {display === 'map' && !decorOpen && !buildOpen && <FightSlots world={world} house={house} />}
            <ShopWindow world={world} house={house} />
            {display === 'map' && world?.looking.value && !decorOpen && !buildOpen && world.deskEdit.value == null && (
              <button type="button" class="lookback px" onClick={() => world.endLook()}>
                <Icon name="pin" />
                กลับมาที่ฉัน
              </button>
            )}
            {display === 'map' && (!tourSeen() || tourOpen.value) && (
              <Tour
                world={world}
                blocked={
                  !!modal.value ||
                  !!activityTab.value ||
                  !!hosting.value ||
                  chatOpen.value ||
                  !!pop.value ||
                  profileOpen.value ||
                  sideOpen.value ||
                  tableOpen ||
                  decorOpen ||
                  buildOpen ||
                  world?.deskEdit.value != null ||
                  callOpen.value ||
                  !!document.querySelector('.modal-wrap:not([hidden])')
                }
              />
            )}
            <div class="loc px">
              {!decorOpen && !buildOpen && world?.deskEdit.value == null && <ViewPicker />}
              <Icon name="pin" />
              <b>{zone.name}</b>
              <span class="sep" />
              <span class="locnear">
                {zone.id === 'whisper'
                  ? `${locked.value ? 'ล็อกแล้ว · ' : ''}คอลและโต๊ะเกมคุยข้ามห้องได้`
                  : carOfZone(zone.id)
                    ? nearNames.length
                      ? `ได้ยินกันในรถ: ${nearNames.slice(0, 3).join(', ')}`
                      : 'ได้ยินเฉพาะในรถ'
                    : isRoomZone(zone.id) && !areaOfZone(zone.id) && !isMeetRoomZone(layoutNow, zone.id)
                      ? roomVoiceLabel(layoutNow.rooms.find((r) => roomZone(r.id) === zone.id))
                      : nearNames.length
                        ? `ได้ยินกัน: ${nearNames.slice(0, 3).join(', ')}${nearNames.length > 3 ? ` +${nearNames.length - 3}` : ''}`
                        : 'ยังไม่มีใครอยู่ใกล้'}
              </span>
            </div>
            <div class="topr">
              {!decorOpen && !buildOpen && (
                <AreaButton house={house} owner={role === 'owner'} onOpen={() => (modal.value = 'areas')} />
              )}
              <div class="bellwrap">
                <button
                  type="button"
                  class="icon-btn px bell"
                  aria-label="แจ้งเตือน"
                  onClick={() => {
                    pop.value = pop.value === 'bell' ? null : 'bell';
                  }}
                >
                  <Icon name="bell" />
                </button>
                {house.unseen.value > 0 && <i class="nbadge">{house.unseen.value}</i>}
              </div>
              <div class="chip-pill px" title="ชิปในก๊วน ไม่มีมูลค่าเป็นเงิน">
                <Icon name="coin" />
                <b>{chips.value === null ? '…' : fmt(chips.value)}</b>
                <span>ชิป</span>
              </div>
              <div class="mapctl px">
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="สลับกลางวันกลางคืน"
                  onClick={() => setMode(mode.value === 'night' ? 'day' : 'night')}
                >
                  <Icon name={mode.value === 'night' ? 'sun' : 'moon'} />
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  aria-label="กลับมาที่ตัวฉัน"
                  title="กลับมาที่ตัวฉัน"
                  onClick={() => world?.recenter()}
                >
                  <Icon name="target" />
                </button>
                <button type="button" class="icon-btn" aria-label="ซูมออก" onClick={() => world?.zoom(-0.5)}>
                  <Icon name="minus" />
                </button>
                <button type="button" class="icon-btn" aria-label="ซูมเข้า" onClick={() => world?.zoom(0.5)}>
                  <Icon name="plus" />
                </button>
              </div>
            </div>
          </>
        )}
        {world?.fridgeMenu.value && <FridgeMenu world={world} />}
        {modal.value === 'areas' && (
          <AreaPanel
            house={house}
            world={world}
            owner={role === 'owner'}
            self={self}
            onClose={() => (modal.value = null)}
          />
        )}
        {elsewhere && (
          <Modal
            open
            title={
              house.otherTab
                ? conn === 'busy'
                  ? 'เปิดอยู่ในแท็บอื่น'
                  : 'ย้ายไปใช้อีกแท็บแล้ว'
                : conn === 'busy'
                  ? 'บัญชีนี้ใช้อยู่ที่อีกเครื่อง'
                  : 'ใช้งานอยู่ที่เครื่องอื่น'
            }
            sub={
              house.otherTab
                ? conn === 'busy'
                  ? 'ใช้แท็บนี้แทนไหม แท็บเดิมจะออกจากบ้าน'
                  : 'แท็บนี้ปิดไมค์ กล้อง และหยุดแชร์จอแล้ว'
                : conn === 'busy'
                  ? 'ใช้เครื่องนี้แทนไหม เครื่องเดิมจะออกจากบ้าน'
                  : 'เครื่องนี้ปิดไมค์ กล้อง และหยุดแชร์จอแล้ว'
            }
            size="sm"
            onClose={() => navigate('/')}
          >
            <div class="modal-foot">
              <button type="button" class="btn" onClick={() => navigate('/')}>
                {conn === 'busy' ? 'ไม่ใช้' : 'กลับหน้าแรก'}
              </button>
              <button
                type="button"
                class="btn primary"
                data-initial-focus
                onClick={() => {
                  takeOverNext(house.id);
                  location.reload();
                }}
              >
                {!house.otherTab ? 'ใช้เครื่องนี้แทน' : conn === 'busy' ? 'ใช้แท็บนี้แทน' : 'ใช้ที่นี่'}
              </button>
            </div>
          </Modal>
        )}
        {conn !== 'open' && !elsewhere && (
          <div class="connbar px" role="status">
            {conn === 'kicked' ? (
              <>
                คุณถูกเชิญออกจากบ้านนี้แล้ว{' '}
                <button type="button" class="btn sm" onClick={() => navigate('/')}>
                  กลับหน้าแรก
                </button>
              </>
            ) : (
              'กำลังเชื่อมต่อบ้าน…'
            )}
          </div>
        )}
        {!simple && (
          <>
            {world && itemAction && !table.value && !inMeeting && (
              <div class="prompt px">
                <kbd>E</kbd>
                <span>ของที่ใช้ได้ตรงนี้</span>
                <button type="button" class="btn sm primary" onClick={() => world.useNearby()}>
                  {itemAction}
                </button>
              </div>
            )}
            {prompt && !carAction && !itemAction && !world?.nearShop.value && !table.value && !inMeeting && (
              <div class="prompt px">
                <kbd>E</kbd>
                <span>{zone.act === 'knock' && whisperLocker ? 'ห้องกระซิบล็อกอยู่ · เคาะเรียกคนข้างใน' : prompt[0]}</span>
                <button type="button" class="btn sm primary" onClick={() => act(zone.act)}>
                  {promptText}
                </button>
              </div>
            )}
            {world && carAction && !table.value && !inMeeting && (
              <CarHud world={world} keys={!matchMedia('(pointer: coarse)').matches} />
            )}
            {inMeeting && meetMode.value === 'room' && !boardOpen.value && world?.nearSpot.value === 'meetboard' && (
              <div class="prompt px">
                <kbd>E</kbd>
                <span>ไวท์บอร์ดห้องประชุม · วาดด้วยกันกับคนในห้อง</span>
                <button type="button" class="btn sm primary" onClick={() => (boardOpen.value = true)}>
                  เปิดไวท์บอร์ด
                </button>
              </div>
            )}
            <CamStage house={house} mesh={mesh} near={near} media={media} />
            <ScreenStage
              house={house}
              mesh={mesh}
              media={media}
              near={near}
              coveredByOverlay={callOpen.value || (inMeeting && meetMode.value === 'online')}
            />
            {inMeeting && meetMode.value === 'online' && (
              <MeetingRoom
                unmute={muted ? hearOthers : undefined}
                house={house}
                media={media}
                mesh={mesh}
                members={members.value}
                tab={meetTab.value}
                onTab={(t) => (meetTab.value = t)}
                onMode={setMeetMode}
                onLock={lockMeeting}
                onLeave={leaveMeeting}
                onOpenCard={(board, card) => goNotice({ k: 'task', board, card })}
              />
            )}
            {inMeeting && meetMode.value === 'room' && (
              <MeetingHud
                media={media}
                mesh={mesh}
                house={house}
                members={members.value}
                tab={meetTab.value}
                onTab={(t) => (meetTab.value = t)}
                onMode={setMeetMode}
                onBoard={() => (boardOpen.value = true)}
                onLock={lockMeeting}
                onLeave={leaveMeeting}
                onOpenCard={(board, card) => goNotice({ k: 'task', board, card })}
              />
            )}
            {inMeeting && meetMode.value === 'room' && boardOpen.value && (
              <MeetBoardPanel house={house} onClose={() => (boardOpen.value = false)} />
            )}
          </>
        )}
        {callOpen.value && (
          <CallOverlay
            unmute={muted ? hearOthers : undefined}
            house={house}
            media={media}
            mesh={mesh}
            onMin={() => (callOpen.value = false)}
            onLeave={toggleCall}
          />
        )}
        <RoomCards house={house} myUid={self.uid} zone={zone.id} />
        {plateCard.value && (
          <PlateCard
            house={house}
            room={plateCard.value.room}
            at={plateCard.value}
            members={members.value}
            staff={house.can('build')}
            myUid={self.uid}
            here={zone.id === roomZone(plateCard.value.room)}
            onGo={() => {
              const r = plateCard.value?.room;
              plateCard.value = null;
              if (r) goRoom(roomZone(r));
            }}
          />
        )}
        {deskCard.value && (
          <DeskCard
            house={house}
            world={world}
            chair={deskCard.value.chair}
            at={deskCard.value}
            members={members.value}
            staff={house.can('desk')}
            myUid={self.uid}
            onNote={(p) => (deskRecipient.value = p)}
            onClose={() => (deskCard.value = null)}
          />
        )}
        {setCard.value && (
          <BoardSetCard
            piece={homeList.find((d) => d.id === setCard.value!.id) ?? { id: 0, item: '', x: 0, y: 0, by: '', at: 0 }}
            table={tablesLive.find((t) => t.table === homeList.find((d) => d.id === setCard.value!.id)?.table)}
            at={setCard.value}
            seated={!!world?.sittingAtSet(setCard.value.id)}
            onSit={() => sitSet(setCard.value!.id, 0, false)}
            onWatch={() => watchSet(setCard.value!.id)}
            onClose={() => (setCard.value = null)}
          />
        )}
        {world && world.deskEdit.value !== null && (
          <>
            <DeskEditPanel house={house} world={world} onDone={() => world.setDeskEdit(null)} />
            <DeskToolbar house={house} world={world} />
          </>
        )}
        {world && (decorOpen || world.deskEdit.value !== null) && <DecorUndoBar house={house} world={world} />}
        {world && <MoveBar world={world} />}
        <KnockVisitor house={house} world={world} onEnterMeeting={(zoneId) => enterMeeting(undefined, zoneId)} />
        {poke.value > 0 && (
          <div class="livebar talkbar callcard pokebar" data-poke={poke.value}>
            <div class="lpill">
              <i class="gd" />
              <span>
                {nameOf(poke.value)} เรียกคุณ
                {pokeArea !== house.area.value && <small>จาก{areaTitle(pokeArea)}</small>}
              </span>
              <button type="button" class="btn sm primary" onClick={() => answerPoke(true)}>
                {pokeArea === house.area.value ? 'เดินไปหา' : 'ไปหา'}
              </button>
              <button type="button" class="btn sm" onClick={() => answerPoke(false)}>
                รับทราบ
              </button>
            </div>
          </div>
        )}
        {incoming.value > 0 && (
          <div class="livebar talkbar callcard">
            <div class="lpill">
              <i class="gd" />
              <span>{nameOf(incoming.value)} ชวนคุยส่วนตัว</span>
              <button type="button" class="btn sm primary" onClick={() => answerTalk(true)}>
                รับ
              </button>
              <button type="button" class="btn sm" onClick={() => answerTalk(false)}>
                ไม่สะดวก
              </button>
              {hushed.value !== incoming.value && (
                <button
                  type="button"
                  class="btn sm hush"
                  onClick={() => {
                    hushed.value = incoming.value;
                    hushedAt.current.set(incoming.value, Date.now());
                    A.SFX.stopRing('ring');
                  }}
                >
                  ปิดเสียงเรียก
                </button>
              )}
            </div>
          </div>
        )}
        {missed.value && !incoming.value && !poke.value && !grpInvite.value && (
          <div class="livebar talkbar callcard missedcall">
            <div class="lpill">
              <span>
                {missed.value.name} โทรหาคุณ เมื่อ {callClock(missed.value.at)}
                <small>ผู้โทรวางสายไปแล้ว</small>
              </span>
              <button type="button" class="btn sm primary" onClick={callBack}>
                โทรกลับ
              </button>
              <button type="button" class="btn sm" onClick={() => (missed.value = null)}>
                ปิด
              </button>
            </div>
          </div>
        )}
        {offCall.value && <CallerCard call={offCall.value} onCancel={cancelOffCall} onChat={openDmWith} />}
        {!simple && !offCall.value && (asking.value || pair.value) > 0 && (
          <div class="livebar talkbar">
            {asking.value > 0 && (
              <div class="lpill">
                <span>กำลังชวน {nameOf(asking.value)} คุยส่วนตัว…</span>
                <button type="button" class="btn sm" onClick={endTalk}>
                  ยกเลิก
                </button>
              </div>
            )}
            {pair.value > 0 && (
              <div class="lpill">
                <i class="gd" />
                <span>คุยส่วนตัวกับ {nameOf(pair.value)} · คนอื่นไม่ได้ยิน</span>
                <button type="button" class="btn sm stop" onClick={endTalk}>
                  วางสาย
                </button>
              </div>
            )}
          </div>
        )}
        {grpInvite.value && (
          <div class="livebar talkbar callcard" data-grp-invite={grpInvite.value.id}>
            <div class="lpill">
              <i class="gd" />
              <span>
                {nameOf(grpInvite.value.from)} ชวนคุยกลุ่ม
                {grpInvite.value.members.filter((s) => s !== grpInvite.value?.from).length > 0 &&
                  ` กับ ${grpInvite.value.members
                    .filter((s) => s !== grpInvite.value?.from)
                    .map(nameOf)
                    .join(' ')}`}
              </span>
              <button type="button" class="btn sm primary" onClick={() => answerGroup(true)}>
                เข้าร่วม
              </button>
              <button type="button" class="btn sm" onClick={() => answerGroup(false)}>
                ไม่ใช่ตอนนี้
              </button>
            </div>
          </div>
        )}
        <GameInviteLayer
          house={house}
          talkBusy={incoming.value > 0 || poke.value > 0 || !!grpInvite.value}
          onGo={enterInvited}
          onRung={(from) => callTell('game', uidOf(from), nameOf(from))}
          onAnswered={(from) => callHandled('game', from)}
        />
        {!simple && myGrp && (
          <div class="livebar grpbar" data-grp={myGrp.id}>
            <div class="lpill">
              {myGrp.members.map((sid) => {
                const who = sid === house.sid.value ? { uid: self.uid, name: self.name } : house.ents.get(sid);
                return (
                  <span class="grp-who" key={sid} data-sid={sid}>
                    {who && <Portrait pid={pidOf(who.uid)} />}
                    {who?.name ?? 'เพื่อน'}
                  </span>
                );
              })}
              <button
                type="button"
                class="btn sm"
                disabled={myGrp.members.length >= 8}
                onClick={() => (grpPick.value = [])}
              >
                ชวนเพิ่ม
              </button>
              <button type="button" class="btn sm stop" onClick={() => house.send({ t: 'grp.leave' })}>
                ออกจากกลุ่ม
              </button>
            </div>
          </div>
        )}
        {grpPick.value && (
          <GroupPicker
            house={house}
            joined={myGrp?.members ?? []}
            start={grpPick.value}
            onClose={() => (grpPick.value = null)}
            onSend={sendGroupInvite}
          />
        )}
        {!simple && inCall.value && !callOpen.value && (
          <div class="livebar">
            <div class="lpill">
              <i class="gd" />
              <span>คอลทั้งบ้าน · {ents.filter((e) => e.call).length + 1} คน</span>
              <button type="button" class="btn sm" onClick={() => (callOpen.value = true)}>
                เปิดคอล
              </button>
              <button type="button" class="btn sm stop" onClick={toggleCall}>
                ออก
              </button>
            </div>
          </div>
        )}
        {deskRecipient.value && (
          <DeskNote
            house={house}
            to={deskRecipient.value}
            micOn={media.mic.value}
            onClose={() => (deskRecipient.value = null)}
          />
        )}
        {chatOpen.value && (
          <ChatPanel
            house={house}
            members={members.value}
            staff={house.can('chat')}
            onClose={() => {
              chatOpen.value = false;
              house.chatOpen = false;
            }}
            onSent={(text) => worldRef.current?.say(text.slice(0, 60))}
            onLeave={leaveOn ? () => openLeave('form') : undefined}
          />
        )}
        {pop.value === 'emote' && (
          <div class="pop px emopop" style={popStyle}>
            <div class="line">
              {EMOTES.map((e) => (
                <button
                  type="button"
                  key={e}
                  onClick={() => {
                    house.send({ t: 'emote', e });
                    worldRef.current?.emote(e);
                    pop.value = null;
                  }}
                >
                  <span class="em">{EMOJI[e]}</span>
                </button>
              ))}
            </div>
            <PoseRow
              cur={worldRef.current?.pose.value ?? ''}
              onPick={(p) => {
                worldRef.current?.setPose(p);
                pop.value = null;
              }}
            />
          </div>
        )}
        {pop.value === 'throw' && (
          <div class="pop px" style={popStyle}>
            {(Object.keys(ITEMS) as ThrowItem[]).map((k) => (
              <button type="button" key={k} onClick={() => throwItem(k)}>
                <Icon name={k} />
                {ITEMS[k].name}
              </button>
            ))}
          </div>
        )}
        <DndBar house={house} />
        {pop.value === 'status' && (
          <div class="pop px list statuspop" style={popStyle}>
            <StatusPop
              house={house}
              status={status.value}
              onPick={pickStatus}
              focus={focus.value}
              onFocus={setFocus}
              label={label.value}
              draft={labelDraft.value}
              onDraft={(text) => (labelDraft.value = text)}
              onLabel={setLabel}
              journal={!!journalMember}
              onClose={() => (pop.value = null)}
              onLook={() => {
                pop.value = null;
                profileOpen.value = true;
              }}
              onJournal={() => {
                pop.value = null;
                modal.value = 'journal';
              }}
            />
          </div>
        )}
        {pop.value === 'more' && (
          <div class="pop px list more-menu" style={popStyle}>
            {moreSub.value ? (
              <>
                <button
                  type="button"
                  class="mm-back"
                  data-more-back
                  aria-label="เพิ่มเติม ย้อนกลับ"
                  onClick={() => (moreSub.value = false)}
                >
                  <Icon name="chev" />
                  <span>เพิ่มเติม</span>
                </button>
                <div class="mm-sep" />
                <MoreRow
                  icon="party"
                  title="เทศกาลของบ้าน"
                  hint="ปฏิทินและของที่ระลึก"
                  onClick={() => {
                    pop.value = null;
                    openActivity('seasons');
                  }}
                />
                {role === 'owner' && (
                  <MoreRow
                    icon="pack"
                    title="แพ็กเกจและการใช้งาน"
                    hint="สำหรับเจ้าของบ้าน"
                    onClick={() => {
                      pop.value = null;
                      modal.value = 'subscription';
                    }}
                  />
                )}
                <MoreRow
                  icon="bulb"
                  title="ดูทัวร์แนะนำอีกครั้ง"
                  hint="รู้จักปุ่มต่าง ๆ ใน 5 ขั้น"
                  onClick={() => {
                    pop.value = null;
                    replayTour();
                  }}
                />
              </>
            ) : (
              <>
                <MoreRow
                  icon="help"
                  title="คู่มือ"
                  hint="ทุกอย่างใช้ยังไง"
                  onClick={() => {
                    pop.value = null;
                    openManual();
                  }}
                />
                <div class="pop-extra">{extraActions()}</div>
                <h4 class="mm-h">คนในบ้าน</h4>
                <MoreRow
                  icon="invite"
                  title="ชวนเพื่อนเข้าบ้าน"
                  hint="ส่งลิงก์"
                  onClick={() => {
                    modal.value = 'invite';
                    pop.value = null;
                  }}
                />
                {leaveOn && (
                  <MoreRow
                    icon="calendar"
                    title="ฟอร์มและคำขอ"
                    hint={leaveBadge.wait ? `ขอลา · รออนุมัติ ${leaveBadge.wait}` : 'ขอลา · คำขอของฉัน'}
                    onClick={() => {
                      modal.value = 'leave';
                      pop.value = null;
                    }}
                  />
                )}
                <MoreRow
                  icon="friends"
                  title="สมาชิกและสิทธิ์"
                  hint={`${members.value.length} คน`}
                  onClick={() => {
                    modal.value = 'members';
                    pop.value = null;
                  }}
                />
                <h4 class="mm-h">เสียงและกล้อง</h4>
                <MoreRow
                  icon="speakerOff"
                  title="ปิดเสียงคนอื่นทั้งหมด"
                  hint="หูทวนลม"
                  checked={muted}
                  onClick={() => {
                    if (muted) hearOthers();
                    else deaf.value = true;
                    pop.value = null;
                  }}
                />
                <MoreRow
                  icon="sparkleOff"
                  title="ปิดเสียงเอฟเฟกต์"
                  hint="ไพ่ ชิป ปาของ"
                  checked={!A.SFX.on}
                  onClick={() => {
                    A.SFX.on = !A.SFX.on;
                    pop.value = null;
                  }}
                />
                <MoreRow
                  icon="sliders"
                  title="ปรับความดังเสียง"
                  hint="เพื่อน เพลง เกม แจ้งเตือน"
                  onClick={() => {
                    pop.value = null;
                    modal.value = 'volume';
                  }}
                />
                <MoreRow
                  icon="shield"
                  title="ป้องกันลืมปิด"
                  hint="ไมค์ กล้อง แชร์จอ"
                  label="ป้องกันลืมปิด ไมค์ กล้อง แชร์จอ"
                  onClick={() => {
                    pop.value = null;
                    privacy.settings.value = true;
                  }}
                />
                {PIP_SUPPORTED && (
                  <MoreRow
                    icon="pip"
                    title="เปิดหน้าต่างลอย"
                    hint="ไมค์ กล้อง แชร์จอ"
                    onClick={() => {
                      pop.value = null;
                      void togglePip(pipProps()).catch((e) => toast(errorText(e)));
                    }}
                  />
                )}
                <MoreRow
                  icon="more"
                  title="เพิ่มเติม"
                  hint={role === 'owner' ? 'เทศกาล · แพ็กเกจ · ทัวร์แนะนำ' : 'เทศกาล · ทัวร์แนะนำ'}
                  data="more-sub"
                  onClick={() => {
                    moreSub.value = true;
                  }}
                />
                <div class="mm-sep" />
                <div class={`mm-foot ${role === 'owner' ? 'n3' : ''}`}>
                  <button
                    type="button"
                    aria-label="มีอะไรใหม่"
                    onClick={() => {
                      pop.value = null;
                      window.open('/updates', '_blank', 'noopener,noreferrer');
                    }}
                  >
                    <Icon name="bulb" />
                    <span>มีอะไรใหม่</span>
                  </button>
                  {role !== 'owner' && (
                    <button
                      type="button"
                      aria-label="แพ็กเกจและราคา"
                      onClick={() => {
                        pop.value = null;
                        window.open('/pricing', '_blank', 'noopener,noreferrer');
                      }}
                    >
                      <Icon name="tag" />
                      <span>แพ็กเกจและราคา</span>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="นโยบายความเป็นส่วนตัว"
                    onClick={() => {
                      pop.value = null;
                      navigate('/privacy');
                    }}
                  >
                    <Icon name="lock" />
                    <span>ความเป็นส่วนตัว</span>
                  </button>
                  <button
                    type="button"
                    aria-label="แจ้งปัญหาหรือขอปรับปรุง"
                    onClick={() => {
                      pop.value = null;
                      modal.value = 'report';
                    }}
                  >
                    <Icon name="flag" />
                    <span>
                      แจ้ง/เสนอ <NewDot />
                    </span>
                  </button>
                </div>
                {role !== 'owner' && (
                  <ConfirmButton
                    class="leave-house"
                    label={
                      journalMember
                        ? 'ออกจากบ้านนี้ (ลบสมุดประจำบ้าน ต้องใช้ลิงก์ใหม่เพื่อกลับมา)'
                        : 'ออกจากบ้านนี้ (ต้องใช้ลิงก์ใหม่เพื่อกลับมา)'
                    }
                    confirm="กดอีกครั้งเพื่อออกจากบ้าน"
                    onConfirm={async () => {
                      await api.leave(view.id).catch((e) => toast(errorText(e)));
                      forgetHouse(view.id);
                      navigate('/');
                    }}
                  />
                )}
                {role !== 'owner' && (
                  <ConfirmButton
                    class="leave-house"
                    label={`ออกและลบข้อมูลของฉัน (แชท ข้อความส่วนตัว โน้ต นัด ประชุม ไฟล์ ลีก${journalMember ? ' สมุดประจำบ้าน' : ''})`}
                    confirm="กดอีกครั้งเพื่อออกและลบ (ย้อนกลับไม่ได้)"
                    onConfirm={async () => {
                      try {
                        const r = await api.forgetMe(view.id);
                        toast(
                          r.files ? `ออกจากบ้านและลบข้อมูลของคุณแล้ว รวมไฟล์ ${r.files} ไฟล์` : 'ออกจากบ้านและลบข้อมูลของคุณแล้ว',
                        );
                        forgetHouse(view.id);
                        navigate('/');
                      } catch (e) {
                        toast(errorText(e));
                      }
                    }}
                  />
                )}
              </>
            )}
          </div>
        )}
        {pop.value === 'voice' && (
          <VoicePop
            openPrivacy={() => {
              pop.value = null;
              privacy.settings.value = true;
            }}
            media={media}
            world={world}
            anchor={popX.value}
            onClose={() => (pop.value = null)}
          />
        )}
        {pop.value === 'bell' && (
          <BellPanel
            house={house}
            onClose={() => (pop.value = null)}
            onGo={goNotice}
            onLeave={openLeave}
            nameOf={(uid) => members.value.find((m) => m.uid === uid)?.name}
            away={
              awayCard.value?.house === house.id
                ? { count: awayCard.value.rows.length, since: awaySince(awayCard.value.since, Date.now()) }
                : null
            }
            onAway={() => (awayOpen.value = true)}
          />
        )}
        {person.value && (
          <PersonMenu
            sid={person.value.sid}
            at={person.value}
            house={house}
            role={role}
            onThrow={(item, sid) => throwItem(item, sid)}
            talking={pair.value === person.value.sid}
            onTalk={(sid) => (pair.value === sid ? endTalk() : askTalk(sid))}
            onGroup={(sid) => (grpPick.value = [sid])}
            onPoke={pokeSid}
            onClose={() => (person.value = null)}
            onChanged={refreshMembers}
            onRoles={() => (modal.value = 'members')}
          />
        )}
        {!simple && (
          <div class="dock" role="toolbar" aria-label="แถบควบคุม">
            <button
              type="button"
              class="dk status"
              aria-expanded={pop.value === 'status'}
              aria-label={`สถานะ: ${STATUS_TEXT[status.value]}`}
              onClick={(ev) => openPop('status', ev)}
            >
              <Portrait pid={myPid} />
              <span class="stxt">
                <b>{self.name}</b>
                <small>
                  <i class="sdot" style={{ background: STATUS_HEX[status.value] }} />
                  {label.value || STATUS_TEXT[status.value]}
                </small>
              </span>
            </button>
            <span class="dsep" />
            <button
              type="button"
              class={`dk ${media.mic.value ? 'on' : 'off'}`}
              aria-label="ไมค์"
              aria-pressed={media.mic.value}
              onClick={() => void media.setMic(!media.mic.value)}
            >
              <Icon name={media.transmitting.value ? 'mic' : 'micOff'} />
              <small>
                {media.recovering.value
                  ? 'กำลังต่อไมค์'
                  : media.mic.value
                    ? media.pushToTalk.value
                      ? 'กดค้าง Space'
                      : 'ไมค์'
                    : 'ปิดไมค์'}
              </small>
            </button>
            <button type="button" class="dk-caret" aria-label="ตั้งค่าเสียง" onClick={(e) => openPop('voice', e)}>
              <Icon name="down" />
            </button>
            <button
              type="button"
              class={`dk ${media.cam.value ? 'on' : 'off'}`}
              aria-label="กล้อง"
              aria-pressed={media.cam.value}
              onClick={() => void media.setCam(!media.cam.value)}
            >
              <Icon name={media.cam.value ? 'cam' : 'camOff'} />
              <small>{media.cam.value ? 'กล้อง' : 'ปิดกล้อง'}</small>
            </button>
            <div class="dock-extra">{extraActions()}</div>
            <DeskInbox
              house={house}
              onOpen={(dm, id) => {
                house.jump.value = { dm, id };
                chatOpen.value = true;
                house.chatOpen = true;
              }}
            />
            <button
              type="button"
              class="dk accent"
              aria-label="ตั้งวง"
              onClick={() => {
                freshTable.current = false;
                modal.value = 'games';
              }}
            >
              <Icon name="cards" />
              <small>ตั้งวง</small>
            </button>
            <span class="dsep" />
            <button
              type="button"
              class={`dk ${inCall.value ? 'on' : ''}`}
              aria-label="คอลรวมทั้งบ้าน"
              aria-pressed={inCall.value}
              onClick={toggleCall}
            >
              <Icon name="phone" />
              <small>{inCall.value ? 'ในคอล' : 'คอลรวม'}</small>
            </button>
            <button
              type="button"
              class="dk"
              aria-label={house.unread.value > 0 ? `แชท (${house.unread.value} ข้อความใหม่)` : 'แชท'}
              onClick={() => {
                pop.value = null;
                chatOpen.value = !chatOpen.value;
                house.chatOpen = chatOpen.value;
              }}
            >
              <Icon name="chat" />
              <small>แชท</small>
              {house.unread.value > 0 && <i class="nbadge">{house.unread.value}</i>}
            </button>
            <button
              type="button"
              class="dk"
              aria-label="อื่น ๆ"
              aria-expanded={pop.value === 'more'}
              onClick={(ev) => openPop('more', ev)}
            >
              <Icon name="more" />
              <small>อื่น ๆ</small>
              {leaveBadge.wait + leaveBadge.news > 0 && <i class="nbadge">{leaveBadge.wait + leaveBadge.news}</i>}
            </button>
          </div>
        )}
      </main>

      {table.value && (
        <GameScreen
          key={table.value}
          table={table.value}
          houseId={view.id}
          house={house}
          voice={tableVoice}
          onClose={() => {
            table.value = null;
            // only someone this screen sat down at a piece stands up again; the others stay where they are
            if (tableSat.current) worldRef.current?.stand();
            tableSat.current = false;
            void refreshChips();
          }}
          onChips={refreshChips}
          openRules={() => (rulesOpen.value = true)}
          {...tableOpts.value}
        />
      )}
      <TableRulesModal
        members={members.value}
        open={rulesOpen.value && !!table.value}
        onClose={() => (rulesOpen.value = false)}
        houseId={view.id}
        table={tablesLive.find((t) => t.table === table.value) ?? null}
        canEdit={house.can('tables')}
      />
      <PanelContext.Provider value={panel}>
        {modal.value === 'gallery' && (
          <GameGallery
            house={house}
            members={members.value}
            spots={spots}
            party={partyTables}
            canCreate={house.can('tables')}
            drawers={drawers}
            onClose={() => (modal.value = null)}
            onCloseTable={(t) =>
              void api
                .removeTable(view.id, t.table)
                .then(() => toast(`ปิด${t.name}แล้ว`))
                .catch((e) => toast(errorText(e)))
            }
            onNew={() => {
              sideOpen.value = false;
              freshTable.current = true;
              modal.value = 'games';
            }}
            onEnter={(t) => {
              modal.value = null;
              enter(t);
            }}
            onPlay={(id) => {
              sideOpen.value = false;
              modal.value = null;
              openGame(id);
            }}
            onSpot={(act) => {
              sideOpen.value = false;
              modal.value = null;
              openSpot(act);
            }}
            onBoard={() => {
              sideOpen.value = false;
              modal.value = 'drawguess';
            }}
          />
        )}
        <GamesModal
          open={modal.value === 'games'}
          onClose={() => (modal.value = null)}
          tables={tablesLive}
          drawers={drawers}
          fresh={freshTable.current}
          onPlay={freshTable.current ? newTable : openGame}
          onBoard={() => (modal.value = 'drawguess')}
        />
        {activityTab.value === 'seasons' ? (
          <FestivalPanel house={house} quiet={quiet} close={() => (activityTab.value = '')} />
        ) : (
          activityTab.value && (
            <Activities
              tab={activityTab.value}
              openTab={openActivity}
              openCard={(board, card) => {
                activityTab.value = '';
                goNotice({ k: 'task', board, card });
              }}
              close={() => {
                activityTab.value = '';
              }}
              house={house}
              zone={zone.id}
              members={members.value}
              talk={askTalk}
              enterTable={enterTable}
              travel={travel}
              enter={(id) => enterMeeting('online', id)}
              furnish={(id) => {
                const start = () => {
                  travel('ground');
                  goRoom(id);
                  setDecorOpen(true);
                };
                if (!homeFirst(start)) start();
              }}
            />
          )
        )}
        {modal.value === 'cal' && (
          <HouseCalendar
            house={house}
            members={members.value}
            go={goNotice}
            openTab={openActivity}
            openLeave={openLeave}
            enter={(zone) => {
              modal.value = null;
              enterMeeting('room', zone);
            }}
            onClose={() => (modal.value = null)}
          />
        )}
        {modal.value === 'sched' && (
          <ScheduleModal
            house={house}
            members={members.value}
            link={scheduleLink.value}
            ready={!!world && house.status.value === 'open'}
            onJoin={(target) => {
              if ('meet' in target) enterMeeting('room', target.meet);
              else enterInvited(target.table);
            }}
            onClose={() => {
              scheduleLink.value = '';
              modal.value = null;
            }}
          />
        )}
        {buildOpen && world && (
          <BuildPanel
            world={world}
            house={house}
            onClose={() => setBuildOpen(false)}
            myUid={self.uid}
            members={members.value}
          />
        )}
        {decorOpen && world && (
          <>
            <DecorPanel
              world={world}
              hooks={decorHooks}
              area={inArea ? areaTitle(house.area.value) : undefined}
              onClose={() => setDecorOpen(false)}
            />
            <DecorToolbar house={house} world={world} />
          </>
        )}
        <Modal
          open={profileOpen.value}
          onClose={() => (profileOpen.value = false)}
          icon="gear"
          title="แต่งตัวละคร"
          size="sm"
        >
          <ProfileForm
            title="ชื่อและหน้าตา"
            onDone={() => {
              profileOpen.value = false;
              // the house reads your name and look when you connect: reconnect so everyone sees the new one
              house.wake(Number.POSITIVE_INFINITY);
              toast('ทุกคนในบ้านเห็นตัวละครใหม่แล้ว');
            }}
          />
        </Modal>
        <TablesModal
          members={members.value}
          open={modal.value === 'tables'}
          houseId={view.id}
          tables={tablesLive}
          onClose={() => (modal.value = null)}
        />
        <TablePicker game={pick.value} tables={lawnTables} onPick={enter} onClose={() => (pick.value = null)} />
        <SpotPicker
          games={spotPick.value ? gamesAtSpot(spotPick.value) : null}
          tables={lawnTables}
          onPick={(g) => {
            spotPick.value = null;
            openGame(g);
          }}
          onClose={() => (spotPick.value = null)}
        />
        <LeagueModal
          open={modal.value === 'league'}
          houseId={view.id}
          houseName={view.name}
          members={members.value}
          onClose={() => (modal.value = null)}
          onChips={refreshChips}
        />
        <TableContext.Provider value={{ house, voice: tableVoice }}>
          <BoardModal
            open={modal.value === 'board'}
            house={house}
            members={members.value}
            onClose={() => (modal.value = null)}
          />
        </TableContext.Provider>
        {modal.value === 'drawguess' && <DrawGuessModal house={house} onClose={() => (modal.value = null)} />}
        {modal.value === 'leave' && (
          <LeaveForms house={house} members={members.value} onClose={() => (modal.value = null)} />
        )}
        {modal.value === 'tasks' && (
          <TaskBoards open onClose={() => (modal.value = null)} house={house} members={members.value} />
        )}
        {house.openPlan.value !== null && (
          <MeetPlanDialog
            house={house}
            plan={house.openPlan.value}
            members={members.value}
            onOpenCard={(board, card) => goNotice({ k: 'task', board, card })}
            onClose={() => (house.openPlan.value = null)}
          />
        )}
        <InviteModal
          open={modal.value === 'invite'}
          houseId={view.id}
          houseName={view.name}
          onClose={() => (modal.value = null)}
        />
        {modal.value === 'journal' && house.journal.value && journalMember && (
          <JournalModal
            house={house}
            journal={house.journal.value}
            member={journalMember}
            alone={members.value.length === 1}
            onVisit={(page) => (modal.value = page)}
            onClose={() => (modal.value = null)}
          />
        )}
        <MembersModal
          house={house}
          open={modal.value === 'members'}
          houseId={view.id}
          houseName={house.house.value?.name ?? view.name}
          members={members.value}
          role={role}
          online={new Set(ents.map((e) => e.uid))}
          onCall={(uid, name) => {
            modal.value = null;
            callMember(uid, name);
          }}
          onChat={(uid) => {
            modal.value = null;
            openDmWith(uid);
          }}
          onJournal={() => (modal.value = 'journal')}
          onClose={() => (modal.value = null)}
          onChanged={refreshMembers}
        />
        <Modal
          panel
          open={modal.value === 'meet'}
          onClose={() => (modal.value = null)}
          title="ประชุม"
          help={HELP.meeting}
        >
          {modal.value === 'meet' && (
            <div class="meet-list">
              {!firstMeet && house.status.value === 'open' && (
                <p>
                  บ้านนี้ยังไม่มีห้องประชุม{' '}
                  <button type="button" class="btn sm" onClick={() => openSection('sched')}>
                    นัดเวลากับเพื่อน
                  </button>
                </p>
              )}
              {(home.meet ? [MEET_ZONE] : [])
                .concat(layoutNow.rooms.filter((r) => r.meet).map((r) => roomZone(r.id)))
                .map((zid) => renderRoom(zid, true))}
            </div>
          )}
        </Modal>
      </PanelContext.Provider>
      {modal.value === 'break' && (
        <BreakModal
          onClose={() => (modal.value = null)}
          onBreak={() => {
            void media.setMic(false);
            pickStatus('away');
            modal.value = null;
            toast('พักสายตาได้เลย สถานะเปลี่ยนเป็น "ไม่อยู่" แล้ว', 4000);
          }}
        />
      )}
      <SupportDialog open={modal.value === 'report'} onClose={() => (modal.value = null)} />
      {modal.value === 'subscription' && role === 'owner' && (
        <Subscription house={view.id} close={() => (modal.value = null)} />
      )}
      {modal.value === 'help' && <HelpModal onClose={() => (modal.value = null)} />}
      {manualAt.value !== null && <Manual at={manualAt.value} onClose={() => openManual(null)} />}
      {modal.value === 'volume' && <VolumeMixer music={music} onClose={() => (modal.value = null)} />}
      <MediaProtection
        privacy={privacy}
        leaving={leaving.value}
        onCancel={() => (leaving.value = false)}
        exit={exitMeeting}
      />
      {!simple && <MusicPanel music={music} houseId={view.id} />}
      <MusicHost music={music} />
      {hosting.value?.id === view.id && (
        <HostVisit
          id={view.id}
          target={hosting.value.target}
          onFold={(folded) => {
            guestFolded.value = folded;
          }}
          onEnd={() => {
            guestFolded.value = false;
            hosting.value = null;
          }}
        />
      )}
    </div>
  );
}

/** Start a part of the map that loads on its own. Losing it must leave the map usable offline. */
function optional<M>(load: Promise<M>, start: (m: M) => () => void) {
  let active = true;
  let stop: (() => void) | undefined;
  load.then(
    (m) => {
      if (active) stop = start(m);
    },
    () => {},
  );
  return () => {
    active = false;
    stop?.();
  };
}

let marksFor: MeetView | null = null;
let marksCache: MeetMarks | null = null;
/** What the map draws over avatars in the meeting room; rebuilt only when the meeting changes. */
function meetMarks(meet: MeetView | null): MeetMarks | null {
  if (meet !== marksFor) {
    marksFor = meet;
    marksCache =
      meet && (meet.standup || meet.hands.length)
        ? { speaker: currentTurn(meet)?.uid ?? null, hands: new Map(meet.hands.map((h, i) => [h.uid, i + 1])) }
        : null;
  }
  return marksCache;
}

/** Pick people in the house for a talk group (at most 8 together, pending invites counted by the house). */
function GroupPicker(props: {
  house: HouseSession;
  joined: number[];
  start: number[];
  onClose: () => void;
  onSend: (sids: number[]) => void;
}) {
  const [sel, setSel] = useState<number[]>(props.start);
  const cap = 8 - Math.max(1, props.joined.length);
  const people = props.house.roster.value.filter((p) => !props.joined.includes(p.sid));
  const chosen = sel.filter((s) => people.some((p) => p.sid === s));
  return (
    <Modal open onClose={props.onClose} icon="phone" title="คุยกลุ่ม" sub="ได้ยินกันเฉพาะในกลุ่ม แม้อยู่ไกลกัน" size="sm">
      <div class="grp-pick">
        <ul class="grp-list">
          {people.length === 0 && <li class="muted">ยังไม่มีใครอยู่ในบ้านให้ชวน</li>}
          {people.map((p) => {
            const on = chosen.includes(p.sid);
            return (
              <li key={p.sid}>
                <label class="grp-row">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && chosen.length >= cap}
                    onChange={() => setSel(on ? chosen.filter((s) => s !== p.sid) : [...chosen, p.sid])}
                  />
                  <Portrait pid={pidOf(p.uid)} />
                  <span>{p.name}</span>
                </label>
              </li>
            );
          })}
        </ul>
        <p class="fine">
          เลือกแล้ว {chosen.length}/{cap}
        </p>
        <button type="button" class="btn primary" disabled={chosen.length === 0} onClick={() => props.onSend(chosen)}>
          ชวน
        </button>
      </div>
    </Modal>
  );
}

function PersonMenu(props: {
  sid: number;
  at: { x: number; y: number };
  house: HouseSession;
  role: string;
  onThrow: (item: ThrowItem, sid: number) => void;
  talking: boolean;
  onTalk: (sid: number) => void;
  onGroup: (sid: number) => void;
  onPoke: (sid: number) => void;
  onClose: () => void;
  onChanged: () => void;
  /** Open the members modal, where roles are given. */
  onRoles: () => void;
}) {
  const e = props.house.roster.value.find((p) => p.sid === props.sid);
  if (!e) return null;
  const h = props.house;
  const id = h.id;
  const asOwner = props.role === 'owner';
  const mayAct = e.role !== 'owner' && e.uid !== h.uid && (asOwner || mayManageMember(h, e.uid));
  const mayAssign = mayAct && h.can('assign');
  const mayKick = mayAct && h.can('kick');
  const owed = owedLine(id, props.house.uid, e.uid);
  return (
    <MapCard at={props.at} beside class="ppop px" role="dialog" aria-label={`เมนูของ ${e.name}`}>
      <header>
        <Portrait pid={pidOf(e.uid)} />
        <div>
          <b>{e.name}</b>
          <span>
            <OffMark house={h} uid={e.uid} />
            {roleLabel(h, e.uid, 'เจ้าของบ้าน') || 'สมาชิก'}
          </span>
          {owed && <span class="pp-owe">{owed}</span>}
        </div>
        <button type="button" class="icon-btn" aria-label="ปิด" onClick={props.onClose}>
          <Icon name="close" />
        </button>
      </header>
      {e.uid !== h.uid && <PersonVolume uid={e.uid} name={e.name} />}
      {e.uid !== h.uid && dndNote(e.dnd) && (
        <p class="pp-dnd" role="status">
          <Icon name="moon" />
          {dndNote(e.dnd)}
        </p>
      )}
      <button
        type="button"
        class={`btn sm pp-talk ${props.talking ? 'stop' : 'primary'}`}
        disabled={!props.talking && !!dndNote(e.dnd)}
        onClick={() => {
          props.onTalk(e.sid);
          props.onClose();
        }}
      >
        <Icon name="phone" />
        {props.talking ? 'วางสายคุยส่วนตัว' : 'คุยกับคนนี้'}
      </button>
      <button
        type="button"
        class="btn sm pp-talk"
        disabled={!!dndNote(e.dnd)}
        onClick={() => {
          props.onGroup(e.sid);
          props.onClose();
        }}
      >
        <Icon name="phone" />
        ชวนคุยกลุ่ม
      </button>
      <button
        type="button"
        class="btn sm pp-talk pp-poke"
        title="ส่งเสียงเรียกเพื่อน"
        disabled={!!dndNote(e.dnd)}
        onClick={() => {
          props.onPoke(e.sid);
          props.onClose();
        }}
      >
        <Icon name="bell" />
        เรียก
      </button>
      <div class="pp-throw">
        {(Object.keys(ITEMS) as ThrowItem[]).map((k) => (
          <button
            type="button"
            key={k}
            aria-label={`ปา${ITEMS[k].name}`}
            title={`ปา${ITEMS[k].name}`}
            onClick={() => {
              props.onThrow(k, e.sid);
              props.onClose();
            }}
          >
            <Icon name={k} />
          </button>
        ))}
      </div>
      {(mayAssign || mayKick) && (
        <div class="pp-mod">
          {mayAssign && (
            <button
              type="button"
              class="btn sm"
              onClick={() => {
                props.onRoles();
                props.onClose();
              }}
            >
              บทบาท
            </button>
          )}
          {mayKick && (
            <ConfirmButton
              class="btn sm stop"
              label="เชิญออกจากบ้าน"
              confirm="ยืนยันเชิญออก"
              onConfirm={async () => {
                await api
                  .kick(id, e.uid)
                  .then(() => toast(`เชิญ ${e.name} ออกแล้ว`))
                  .catch((err) => toast(errorText(err)));
                props.onChanged();
                props.onClose();
              }}
            />
          )}
        </div>
      )}
    </MapCard>
  );
}

/** What a person is in this house, for a small tag: the owner, else the name of their first role ('' for an ordinary member). */
function roleLabel(house: HouseSession, uid: string, ownerText: string): string {
  if (uid === house.house.value?.owner) return ownerText;
  if (house.isCoOwner(uid)) return 'เจ้าของร่วม';
  const held = house.memberRoles.value[uid] ?? [];
  const role = house.roleDefs.value.find((r) => held.includes(r.id));
  return role ? roleName(role) : '';
}

/** One row of the “อื่น ๆ” menu: an icon tile, a title and a hint. `checked` makes it an on/off switch. */
function MoreRow(p: {
  icon: string;
  title: string;
  hint: string;
  onClick: () => void;
  checked?: boolean;
  label?: string;
  data?: string;
}) {
  const body = (
    <>
      <span class="mm-ic">
        <Icon name={p.icon} />
      </span>
      <span class="mm-t">
        {p.title}
        <small>{p.hint}</small>
      </span>
    </>
  );
  if (p.checked !== undefined) {
    return (
      <button type="button" class="mm-row" role="switch" aria-checked={p.checked} onClick={p.onClick}>
        {body}
        <span class="mm-sw" aria-hidden="true" />
      </button>
    );
  }
  return (
    <button
      type="button"
      class="mm-row"
      aria-label={p.label}
      data-more-sub={p.data === 'more-sub' ? '' : undefined}
      onClick={p.onClick}
    >
      {body}
      <span class="mm-chev" aria-hidden="true">
        <Icon name="chev" />
      </span>
    </button>
  );
}
