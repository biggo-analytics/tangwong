import { batch, useComputed, useSignal } from '@preact/signals';
import { currentTurn, MEET_ZONE, type MeetView, nextDaily } from '@tangwong/meeting';
import type { HouseView, Member, TableSummary, ThrowItem } from '@tangwong/protocol';
import { EMOTES } from '@tangwong/protocol';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as A from '../art/art.js';
import { installed, installedAtSpot, installedForTable } from '../games';
import { ApiError, api, errorText } from '../lib/api';
import { HouseSession } from '../lib/house';
import { LocalMedia } from '../lib/media';
import { Mesh } from '../lib/rtc';
import { forgetHouse, me, mode, navigate, rememberHouse, setMode, toast } from '../lib/store';
import { fmt, storeGet, storeSet } from '../lib/util';
import { EMOJI, ITEMS, type MeetMarks, STATUS_HEX, World } from '../world/engine';
import { ensurePerson, pidOf } from '../world/people';
import { BoardModal } from './Board';
import { CallOverlay, ScreenStage } from './Call';
import { ChatPanel } from './Chat';
import { ConfirmButton, Icon, Modal, Portrait } from './common';
import { LeagueModal } from './League';
import { MeetBoardPanel, MeetCard, MeetingHud, MeetingRoom, type MeetMode, type MeetTab } from './Meeting';
import { InviteModal, MembersModal } from './Members';
import { NextEvent, ScheduleModal } from './Schedule';
import { isStaff, TableCard, TablePicker, TableRulesModal, TablesModal } from './Tables';
import { Joystick } from './Touch';
import { VoicePop } from './Voice';

type Status = 'free' | 'busy' | 'away';
const STATUS_TEXT: Record<Status, string> = { free: 'ว่าง', busy: 'ไม่ว่าง', away: 'ไม่อยู่' };
type ModalName = 'sched' | 'league' | 'board' | 'invite' | 'members' | 'tables' | 'break' | 'help' | null;

type PopName = 'emote' | 'throw' | 'more' | 'voice' | 'bell' | 'status' | null;

/** Loads the house (joining with an invite when needed), then shows the live house. */
export function HouseApp({ id, invite }: { id: string; invite: string | null }) {
  const [view, setView] = useState<HouseView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      let h: HouseView;
      try {
        h = await api.house(id);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'not_member' && invite) {
          try {
            h = await api.join(id, invite);
            toast(`ยินดีต้อนรับเข้าบ้าน ${h.name}`);
          } catch (e2) {
            if (alive) setError(errorText(e2));
            return;
          }
        } else {
          if (e instanceof ApiError && (e.code === 'banned' || e.code === 'no_house')) forgetHouse(id);
          if (alive) setError(errorText(e));
          return;
        }
      }
      if (!alive) return;
      rememberHouse({ id: h.id, name: h.name, role: h.role, at: Date.now() });
      if (invite) navigate(`/h/${id}`, true); // keep the invite token out of history and screenshots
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

/** Mobile browsers have no screen capture; hide the button there. */
const CAN_SHARE_SCREEN = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;

const HOUSE_ERRORS: Record<string, string> = {
  rate_limited: 'ส่งถี่เกินไป รอสักครู่',
  not_allowed: 'คุณไม่มีสิทธิ์ทำรายการนี้',
  bad_time: 'เวลานัดต้องอยู่ภายใน 60 วันข้างหน้า',
  too_many_events: 'นัดเต็มแล้ว ลบนัดเก่าก่อน',
  dg_need_players: 'วาดทายคำต้องมีอย่างน้อย 2 คนในวง',
  dg_not_player: 'กดเข้าวงก่อน',
  dg_full: 'วงวาดทายคำเต็มแล้ว',
  dg_running: 'กำลังเล่นอยู่',
  dg_skipped: 'เปลี่ยนคำได้ครั้งเดียวต่อตา',
  dg_guessed: 'มีคนทายถูกแล้ว เปลี่ยนคำไม่ได้',
  dg_too_many_strokes: 'วาดเยอะเกินไปแล้ว ลองล้างแล้ววาดใหม่',
  dg_not_allowed: 'เฉพาะคนเริ่มเกมหรือผู้ดูแลบ้าน',
  mt_not_in_room: 'เข้าห้องประชุมก่อน',
  mt_standup_running: 'กำลังสแตนด์อัปอยู่แล้ว',
  mt_no_standup: 'สแตนด์อัปจบไปแล้ว',
  mt_already_queued: 'คุณอยู่ในคิวพูดแล้ว',
  mt_empty_update: 'เขียนอย่างน้อยหนึ่งช่อง',
  mt_empty_item: 'เขียนข้อความก่อน',
  mt_list_full: 'รายการเต็มแล้ว ลบหรือติ๊กเสร็จบางข้อก่อน',
  mt_no_item: 'รายการนี้ถูกลบไปแล้ว',
  mt_not_allowed: 'คุณไม่มีสิทธิ์ทำรายการนี้',
  mt_board_full: 'ไวท์บอร์ดเต็มแล้ว ล้างกระดานก่อน',
  mt_bad_time: 'เวลาไม่ถูกต้อง',
  mt_bad_secs: 'เวลาต่อคนไม่ถูกต้อง',
};

/** Whatever game the table belongs to, drawn by that game's own screen. */
function GameScreen(p: {
  table: string;
  houseId: string;
  house: HouseSession;
  onClose: () => void;
  onChips: () => void;
  openRules: () => void;
}) {
  const game = installedForTable(p.table);
  if (!game) return null;
  const Screen = game.screen.Table;
  const summary = p.house.tables.value.find((t) => t.table === p.table);
  return <Screen {...p} summary={summary} />;
}

function HouseShell({ view }: { view: HouseView }) {
  const self = me.value!;
  const rt = useMemo(() => {
    const house = new HouseSession(view.id, self.uid);
    const media = new LocalMedia();
    const mesh = new Mesh(house, media);
    return { house, media, mesh };
  }, [view.id]);
  const { house, media, mesh } = rt;
  const status = useSignal<Status>('free');
  const inCall = useSignal(false);
  const callOpen = useSignal(false);
  /** How we sit in the meeting room: the full-screen meeting, or on the map with a panel beside it. */
  const meetMode = useSignal<MeetMode>(storeGet<MeetMode>('tw-meet-mode', 'online'));
  const meetTab = useSignal<MeetTab>('standup');
  /** The meeting whiteboard over the map (in-room view). */
  const boardOpen = useSignal(false);
  /** The view chosen on the way in, applied once the character is inside the room. */
  const pendingMode = useRef<MeetMode | null>(null);
  const locked = useSignal(false);
  const deaf = useSignal(false);
  const table = useSignal<string | null>(null);
  /** Choosing between several tables of one game. */
  const pick = useSignal<string | null>(null);
  /** The rules sheet of the table we sit at. */
  const rulesOpen = useSignal(false);
  const modal = useSignal<ModalName>(null);
  const pop = useSignal<PopName>(null);
  const person = useSignal<{ sid: number; x: number; y: number } | null>(null);
  const members = useSignal<Member[]>(view.members);
  const chips = useSignal<number | null>(null);
  const chatOpen = useSignal(false);
  /** Side drawer on narrow screens (the rail and side panel are hidden there). */
  const sideOpen = useSignal(false);
  const worldRef = useRef<World | null>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [world, setWorld] = useState<World | null>(null);

  const refreshChips = () =>
    api
      .bank(view.id)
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
      me: self,
      status: () => status.value,
      inCall: () => inCall.value,
      locked: () => locked.value,
      // the full-screen meeting (and the whiteboard over the map) keep the arrow keys from walking us out
      blocked: () => worldRef.current?.zone.value.id === MEET_ZONE && (meetMode.value === 'online' || boardOpen.value),
      marks: () => meetMarks(house.meet.value),
      onSpot: (spot) => {
        if (spot !== 'meetboard' || worldRef.current?.zone.value.id !== MEET_ZONE) return false;
        if (meetMode.value === 'room') boardOpen.value = true;
        return true;
      },
      onPerson: (sid, at) => {
        person.value = { sid, ...at };
      },
    });
    worldRef.current = w;
    setWorld(w);
    w.start();
    void refreshChips();
    api
      .ice(view.id)
      .then((servers) => {
        mesh.iceServers = servers;
      })
      .catch(() => undefined);
    const chipTimer = setInterval(refreshChips, 30_000);
    const unlock = () => mesh.resumeAudio();
    addEventListener('pointerdown', unlock);
    return () => {
      clearInterval(chipTimer);
      removeEventListener('pointerdown', unlock);
      w.stop();
      mesh.closeAll();
      media.stopAll();
      house.close();
    };
  }, [view.id]);

  // break reminder (care for long sessions)
  useEffect(() => {
    const every = storeGet<number>('tw-break', 120);
    if (!every) return;
    const t = setTimeout(() => {
      modal.value = 'break';
    }, every * 60_000);
    return () => clearTimeout(t);
  }, [modal.value === 'break']);

  // large calls: tell people why some friends are not heard
  const capped = world?.capped.value ?? 0;
  useEffect(() => {
    if (capped > 0) toast(`คนในคอลเยอะ: ต่อเสียงกับ 8 คนที่ใกล้ที่สุดก่อน (อีก ${capped} คนเดินเข้าไปใกล้ ๆ เพื่อคุย)`, 4200);
  }, [capped > 0]);

  // the owner deleted the house while we were inside
  useEffect(() => {
    if (house.status.value !== 'deleted') return;
    forgetHouse(view.id);
    toast('บ้านนี้ถูกเจ้าของลบแล้ว', 4000);
    navigate('/');
  }, [house.status.value]);

  // errors the house reports over the socket, in Thai
  useEffect(() => {
    const code = house.lastError.value;
    if (!code) return;
    house.lastError.value = null;
    const text = HOUSE_ERRORS[code];
    if (text) toast(text);
  }, [house.lastError.value]);

  // the daily standup time: remind everyone who has the house open
  const meetSettings = JSON.stringify(house.meet.value?.settings ?? null);
  useEffect(() => {
    const settings = house.meet.value?.settings;
    if (!settings) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      const at = nextDaily(settings, Date.now() + 61_000); // the next one strictly ahead
      if (at === null || at - Date.now() > 86_400_000) return;
      timer = setTimeout(
        () => {
          house.notify('ถึงเวลา Daily standup แล้ว เข้าห้องประชุมได้เลย', 'event');
          toast('ถึงเวลา Daily standup แล้ว · กด "เข้าห้อง" ที่การ์ดห้องประชุม', 5000);
          A.SFX.knock();
          arm();
        },
        Math.max(0, at - Date.now()),
      );
    };
    arm();
    return () => clearTimeout(timer);
  }, [meetSettings]);

  // members change when someone new joins
  const rosterUids = useComputed(() => house.roster.value.map((p) => p.uid).join(','));
  useEffect(() => {
    if (house.roster.value.some((p) => !members.value.some((m) => m.uid === p.uid))) void refreshMembers();
  }, [rosterUids.value]);

  const zone = world?.zone.value ?? A.UNDER;
  const near = world?.nearby.value ?? [];
  const ents = house.roster.value;
  const online = ents.length + 1;
  const role = house.role.value;
  const conn = house.status.value;
  const nearNames = near.map((sid) => house.ents.get(sid)?.name).filter(Boolean) as string[];
  const whisperLocker = ents.find((e) => e.zone === 'whisper' && e.lock);

  const enter = (t: TableSummary) => {
    sideOpen.value = false;
    pick.value = null;
    const spot = installed(t.game)?.screen.spot;
    if (spot) worldRef.current?.sitAt(spot.x, spot.y, spot.dir);
    table.value = t.table;
  };

  /** One table of this game: sit there. Several: let the player choose. */
  const openGame = (game: string) => {
    const list = house.tables.value.filter((t) => t.game === game);
    if (list.length === 1) return enter(list[0]!);
    if (list.length > 1) {
      pick.value = game;
      return;
    }
    if (house.status.value !== 'open') return toast('กำลังเชื่อมต่อบ้าน รอสักครู่');
    const label = installed(game)?.module.name ?? game;
    toast(`บ้านนี้ยังไม่ได้เปิดวง${label}${isStaff(house.role.value) ? ' เปิดได้ที่ปุ่ม "จัดวง"' : ''}`);
  };

  const act = (a: string | null) => {
    sideOpen.value = false;
    const w = worldRef.current;
    if (!a || !w) return;
    // a game's spot on the map (sit-pok, sit-dummy, checkers …) comes from the installed games
    const game = installedAtSpot(a);
    if (game) return openGame(game.module.id);
    switch (a) {
      case 'tv':
        void media.setShare(!media.share.value);
        return;
      case 'hammock':
        w.sitAt(306, 214, 'down');
        return;
      case 'checkers':
        toast('หมากฮอสกำลังทำ ระหว่างนี้ไปล้อมวงป๊อกเด้งก่อนนะ');
        return;
      case 'stairs':
        toast('ชั้นบนยังสร้างไม่เสร็จ');
        return;
      case 'whisper':
        locked.value = !locked.value;
        A.SFX.knock();
        toast(locked.value ? 'ล็อกห้องกระซิบแล้ว คนข้างนอกเข้าไม่ได้และไม่ได้ยินเสียง' : 'ปลดล็อกห้องกระซิบแล้ว');
        return;
      case 'knock':
        A.SFX.knock();
        if (whisperLocker) {
          house.send({ t: 'knock', to: whisperLocker.sid });
          toast('เคาะประตูแล้ว รอคนข้างในเปิด');
        } else toast('ห้องไม่ได้ล็อก เดินเข้าไปได้เลย');
        return;
      case 'board':
        modal.value = 'board';
        return;
      case 'meet':
        enterMeeting();
        return;
    }
  };

  const inMeeting = zone.id === MEET_ZONE;
  useEffect(() => {
    if (zone.id !== 'whisper' && locked.value) locked.value = false;
    mesh.watchLevels(inMeeting);
    if (inMeeting) {
      // in through a button: the view chosen there; walked in through the door: sit in the room on the map
      meetMode.value = pendingMode.current ?? 'room';
      pendingMode.current = null;
      house.meetUnread.value = 0;
      house.send({ t: 'mt.chat.sync' });
    } else boardOpen.value = false;
  }, [zone.id]);

  const setMeetMode = (mode: MeetMode) => {
    meetMode.value = mode;
    storeSet('tw-meet-mode', mode);
    if (mode === 'online') boardOpen.value = false;
  };

  /** Sit at the meeting table (getting there if needed) in the chosen view. */
  const enterMeeting = (mode: MeetMode = meetMode.value) => {
    sideOpen.value = false;
    const w = worldRef.current;
    if (!w) return;
    if (house.status.value !== 'open') return toast('กำลังเชื่อมต่อบ้าน รอสักครู่');
    const inside = w.zone.value.id === MEET_ZONE;
    storeSet('tw-meet-mode', mode);
    if (inside) meetMode.value = mode;
    else pendingMode.current = mode;
    if (!inside || !w.self.sit) {
      if (!w.sitAtMeeting()) toast('เก้าอี้เต็มแล้ว ยืนร่วมประชุมได้ (เสียงและภาพต่อได้ครั้งละ 8 คน)', 4000);
    }
    mesh.resumeAudio();
    if (inside) return;
    if (mode === 'online' && !media.mic.value) {
      void media.setMic(true);
      toast('เข้าห้องประชุมแล้ว เปิดไมค์ให้แล้ว คนนอกห้องไม่ได้ยิน', 3500);
    } else if (mode === 'room') toast('นั่งในห้องประชุมแล้ว คนในห้องได้ยินกันเมื่อเปิดไมค์ คนนอกห้องไม่ได้ยิน', 3500);
  };

  const leaveMeeting = () => {
    boardOpen.value = false;
    if (media.share.value) void media.setShare(false);
    worldRef.current?.leaveMeeting();
  };

  // the table we sit at was closed by the owner (the table socket says so too; whichever comes first)
  const tableIds = house.tables.value.map((t) => t.table).join(',');
  useEffect(() => {
    if (!table.value || house.status.value !== 'open' || !tableIds || tableIds.split(',').includes(table.value)) return;
    table.value = null;
    worldRef.current?.stand();
    void refreshChips();
    toast('วงนี้ถูกปิดแล้ว ชิปที่นั่งอยู่คืนเข้ากระเป๋าแล้ว');
  }, [tableIds]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const fullMeeting = worldRef.current?.zone.value.id === MEET_ZONE && meetMode.value === 'online';
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || table.value || modal.value || fullMeeting) return;
      if (e.code === 'KeyE') act(worldRef.current?.zone.value.act ?? null);
      if (e.code === 'Enter') {
        chatOpen.value = true;
        house.chatOpen = true;
        house.unread.value = 0;
      }
      if (e.code === 'Escape') {
        pop.value = null;
        person.value = null;
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const toggleCall = () => {
    batch(() => {
      inCall.value = !inCall.value;
      callOpen.value = inCall.value;
    });
    if (inCall.value && !media.mic.value) void media.setMic(true);
    toast(inCall.value ? 'เข้าคอลทั้งบ้านแล้ว ทุกคนที่อยู่ในคอลได้ยินกันทั้งบ้าน' : 'ออกจากคอลทั้งบ้านแล้ว');
  };

  const throwItem = (item: ThrowItem, sid?: number) => {
    pop.value = null;
    const who = worldRef.current?.throwAt(item, sid);
    if (!who) toast('ไม่มีใครอยู่ใกล้ ๆ ให้ปา');
  };

  const prompt = zone.act ? A.PROMPTS[zone.act] : null;
  const promptText =
    zone.act === 'whisper'
      ? locked.value
        ? 'ปลดล็อก'
        : 'ล็อกห้อง'
      : zone.act === 'tv' && media.share.value
        ? 'หยุดแชร์'
        : prompt?.[1];
  const tablesLive = house.tables.value;
  const offline = members.value.filter((m) => m.uid !== self.uid && !ents.some((e) => e.uid === m.uid));
  const myPid = ensurePerson(self.uid, self.name, self.look);

  return (
    <div class="app" id="app">
      <nav class="rail" aria-label="เมนูบ้าน">
        <button type="button" class="home-btn" aria-label="กลับหน้าแรก" title="กลับหน้าแรก" onClick={() => navigate('/')}>
          <span>{view.name.slice(0, 2)}</span>
          <i class="online">{online}</i>
        </button>
        <button type="button" class="rail-btn" onClick={() => (modal.value = 'sched')}>
          <Icon name="calendar" />
          <small>นัดวง</small>
        </button>
        <button type="button" class="rail-btn" onClick={() => (modal.value = 'league')}>
          <Icon name="trophy" />
          <small>ลีก</small>
        </button>
        <button type="button" class="rail-btn" onClick={() => (modal.value = 'board')}>
          <Icon name="note" />
          <small>บอร์ด</small>
        </button>
        <button type="button" class="rail-btn" onClick={() => enterMeeting()}>
          <Icon name="meet" />
          <small>ประชุม</small>
        </button>
        <button type="button" class="rail-btn" onClick={() => (modal.value = 'members')}>
          <Icon name="friends" />
          <small>สมาชิก</small>
        </button>
        <div class="rail-foot">
          <Portrait pid={myPid} />
        </div>
      </nav>

      {sideOpen.value && (
        <button type="button" class="side-scrim" aria-label="ปิดเมนู" onClick={() => (sideOpen.value = false)} />
      )}
      <aside class={`side${sideOpen.value ? ' open' : ''}`} aria-label="คนและวงในบ้าน" id="house-side">
        <header class="side-head">
          <div>
            <h1>{house.house.value?.name ?? view.name}</h1>
            <p>
              <i class="dot" />
              ออนไลน์ {online} คน · สมาชิก {members.value.length} คน
            </p>
            <p class="netline">
              <span class={`netb ${conn === 'open' ? 'live' : ''}`}>
                {conn === 'open' ? 'เชื่อมต่อแล้ว' : conn === 'kicked' ? 'ถูกเชิญออก' : 'กำลังเชื่อมต่อ…'}
              </span>
              {role === 'owner' && <span class="ownb">เจ้าของบ้าน</span>}
              {role === 'mod' && <span class="ownb">ผู้ช่วยดูแล</span>}
            </p>
          </div>
          <button type="button" class="btn sm" onClick={() => (modal.value = 'invite')}>
            <Icon name="invite" />
            ชวน
          </button>
        </header>
        <nav class="side-nav" aria-label="เมนูบ้าน (มือถือ)">
          {(
            [
              ['sched', 'calendar', 'นัดวง'],
              ['league', 'trophy', 'ลีก'],
              ['board', 'note', 'บอร์ด'],
              ['members', 'friends', 'สมาชิก'],
            ] as const
          ).map(([m, icon, label]) => (
            <button
              type="button"
              key={m}
              onClick={() => {
                sideOpen.value = false;
                modal.value = m;
              }}
            >
              <Icon name={icon} />
              <small>{label}</small>
            </button>
          ))}
        </nav>
        <div class="side-scroll">
          <NextEvent house={house} onOpen={() => (modal.value = 'sched')} />
          <MeetCard house={house} here={inMeeting} mode={meetMode.value} onEnter={enterMeeting} />
          <div class="side-h">
            <h2>วงในบ้าน</h2>
            {isStaff(role) && (
              <button type="button" class="btn xs" onClick={() => (modal.value = 'tables')}>
                <Icon name="gear" />
                จัดวง
              </button>
            )}
          </div>
          {tablesLive.map((t) => (
            <TableCard key={t.table} t={t} onEnter={() => enter(t)} />
          ))}
          {tablesLive.length === 0 && <p class="muted pad-s">กำลังโหลดวง…</p>}
          <h2>ออนไลน์ตอนนี้</h2>
          <ul class="people">
            <li class="person">
              <Portrait pid={myPid} />
              <div class="pinfo">
                <b>
                  {self.name}
                  <em>คุณ</em>
                </b>
                <span>{zone.name}</span>
              </div>
              <span class="sdot" style={{ background: STATUS_HEX[status.value] }} />
            </li>
            {ents.map((e) => (
              <li class="person" key={e.sid}>
                <button
                  type="button"
                  class="person-btn"
                  onClick={(ev) => {
                    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
                    person.value = { sid: e.sid, x: r.right, y: r.top };
                  }}
                >
                  <Portrait pid={ensurePerson(e.uid, e.name, e.look)} />
                  <div class="pinfo">
                    <b>
                      {e.name}
                      {e.role !== 'member' && <em>{e.role === 'owner' ? 'เจ้าของ' : 'ผู้ช่วย'}</em>}
                    </b>
                    <span>
                      {A.ZONES.find((z) => z.id === e.zone)?.name ?? 'ใต้ถุน'}
                      {e.call ? ' · ในคอล' : ''}
                    </span>
                  </div>
                </button>
                <span class={`pstat ${e.mic ? '' : 'off'}`} title={e.mic ? 'เปิดไมค์' : 'ปิดไมค์'}>
                  <Icon name={e.mic ? 'mic' : 'micOff'} />
                </span>
              </li>
            ))}
          </ul>
          {offline.length > 0 && (
            <>
              <h2>ไม่ได้ออนไลน์</h2>
              <ul class="people dim">
                {offline.map((m) => (
                  <li class="person" key={m.uid}>
                    <Portrait pid={ensurePerson(m.uid, m.name, m.look)} />
                    <div class="pinfo">
                      <b>{m.name}</b>
                      <span>{m.role === 'owner' ? 'เจ้าของบ้าน' : 'สมาชิก'}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <footer class="side-foot">
          <Radio />
          <div class="side-links">
            <button type="button" onClick={() => (pop.value = pop.value === 'voice' ? null : 'voice')}>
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

      <main class="world">
        <canvas
          ref={cvRef}
          id="wc"
          tabIndex={0}
          aria-label="แผนที่ใต้ถุนบ้าน ใช้ WASD หรือลูกศรเพื่อเดิน คลิกเพื่อเดินไปจุดนั้น กด E เพื่อใช้ของตรงหน้า"
        />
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
        <div class="loc px">
          <Icon name="pin" />
          <b>{zone.name}</b>
          <span class="sep" />
          <span class="locnear">
            {zone.id === 'whisper'
              ? `${locked.value ? 'ล็อกแล้ว · ' : ''}คนข้างนอกไม่ได้ยิน`
              : nearNames.length
                ? `ได้ยินกัน: ${nearNames.slice(0, 3).join(', ')}${nearNames.length > 3 ? ` +${nearNames.length - 3}` : ''}`
                : 'ยังไม่มีใครอยู่ใกล้'}
          </span>
        </div>
        <div class="topr">
          <div class="bellwrap">
            <button
              type="button"
              class="icon-btn px bell"
              aria-label="แจ้งเตือน"
              onClick={() => {
                pop.value = pop.value === 'bell' ? null : 'bell';
                house.unseen.value = 0;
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
            <button type="button" class="icon-btn" aria-label="กลับไปที่ตัวเอง" onClick={() => world?.recenter()}>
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
        {conn !== 'open' && (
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
        {prompt && !table.value && zone.id !== MEET_ZONE && (
          <div class="prompt px">
            <kbd>E</kbd>
            <span>{zone.act === 'knock' && whisperLocker ? 'ห้องกระซิบล็อกอยู่ · เคาะเรียกคนข้างใน' : prompt[0]}</span>
            <button type="button" class="btn sm primary" onClick={() => act(zone.act)}>
              {promptText}
            </button>
          </div>
        )}
        <ScreenStage house={house} mesh={mesh} near={near} />
        {inMeeting && meetMode.value === 'online' && (
          <MeetingRoom
            house={house}
            media={media}
            mesh={mesh}
            members={members.value}
            tab={meetTab.value}
            onTab={(t) => (meetTab.value = t)}
            onMode={setMeetMode}
            onLeave={leaveMeeting}
          />
        )}
        {inMeeting && meetMode.value === 'room' && (
          <MeetingHud
            house={house}
            members={members.value}
            tab={meetTab.value}
            onTab={(t) => (meetTab.value = t)}
            onMode={setMeetMode}
            onBoard={() => (boardOpen.value = true)}
            onLeave={leaveMeeting}
          />
        )}
        {inMeeting && meetMode.value === 'room' && boardOpen.value && (
          <MeetBoardPanel house={house} onClose={() => (boardOpen.value = false)} />
        )}
        {callOpen.value && (
          <CallOverlay
            house={house}
            media={media}
            mesh={mesh}
            onMin={() => (callOpen.value = false)}
            onLeave={toggleCall}
          />
        )}
        {inCall.value && !callOpen.value && (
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
        {chatOpen.value && (
          <ChatPanel
            house={house}
            onClose={() => {
              chatOpen.value = false;
              house.chatOpen = false;
            }}
            onSent={(text) => worldRef.current?.say(text.slice(0, 60))}
          />
        )}
        {pop.value === 'emote' && (
          <div class="pop px" style={{ left: '52%' }}>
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
        )}
        {pop.value === 'throw' && (
          <div class="pop px" style={{ left: '45%' }}>
            {(Object.keys(ITEMS) as ThrowItem[]).map((k) => (
              <button type="button" key={k} onClick={() => throwItem(k)}>
                <Icon name={k} />
                {ITEMS[k].name}
              </button>
            ))}
          </div>
        )}
        {pop.value === 'status' && (
          <div class="pop px list" style={{ left: '12%' }}>
            {(Object.keys(STATUS_TEXT) as Status[]).map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => {
                  status.value = s;
                  pop.value = null;
                }}
              >
                <span class="sdot" style={{ background: STATUS_HEX[s] }} /> {STATUS_TEXT[s]}
              </button>
            ))}
          </div>
        )}
        {pop.value === 'more' && (
          <div class="pop px list" style={{ left: '88%' }}>
            <button
              type="button"
              onClick={() => {
                modal.value = 'invite';
                pop.value = null;
              }}
            >
              ชวนเพื่อนเข้าบ้าน <span>ส่งลิงก์</span>
            </button>
            <button
              type="button"
              onClick={() => {
                modal.value = 'members';
                pop.value = null;
              }}
            >
              สมาชิกและสิทธิ์ <span>{members.value.length} คน</span>
            </button>
            <button
              type="button"
              onClick={() => {
                deaf.value = !deaf.value;
                mesh.setDeafened(deaf.value);
                pop.value = null;
              }}
            >
              {deaf.value ? 'เปิดเสียงคนอื่น' : 'ปิดเสียงคนอื่นทั้งหมด'} <span>หูทวนลม</span>
            </button>
            <button
              type="button"
              onClick={() => {
                A.SFX.on = !A.SFX.on;
                pop.value = null;
              }}
            >
              {A.SFX.on ? 'ปิดเสียงเอฟเฟกต์' : 'เปิดเสียงเอฟเฟกต์'} <span>ไพ่ ชิป ปาของ</span>
            </button>
            <button
              type="button"
              onClick={() => {
                pop.value = null;
                navigate('/privacy');
              }}
            >
              นโยบายความเป็นส่วนตัว <span>ข้อมูลที่เก็บ สิทธิ์ของคุณ</span>
            </button>
            {role !== 'owner' && (
              <ConfirmButton
                class="leave-house"
                label="ออกจากบ้านนี้ (ต้องขอลิงก์ใหม่ถึงจะกลับมาได้)"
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
                label="ออกและลบข้อมูลของฉัน (แชท โน้ต นัด ประชุม ไฟล์ ลีก)"
                confirm="กดอีกครั้งเพื่อออกและลบ (ย้อนกลับไม่ได้)"
                onConfirm={async () => {
                  try {
                    const r = await api.forgetMe(view.id);
                    toast(r.files ? `ออกจากบ้านแล้ว ลบข้อมูลและไฟล์ ${r.files} ไฟล์ของคุณแล้ว` : 'ออกจากบ้านและลบข้อมูลของคุณแล้ว');
                    forgetHouse(view.id);
                    navigate('/');
                  } catch (e) {
                    toast(errorText(e));
                  }
                }}
              />
            )}
          </div>
        )}
        {pop.value === 'voice' && <VoicePop media={media} world={world} onClose={() => (pop.value = null)} />}
        {pop.value === 'bell' && (
          <div class="bellpop px">
            <header>
              <b>แจ้งเตือน</b>
            </header>
            <ul>
              {house.notices.value.length ? (
                house.notices.value.map((n) => (
                  <li key={n.id}>
                    {n.text}
                    <time>{new Date(n.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</time>
                  </li>
                ))
              ) : (
                <li class="muted">ยังไม่มีแจ้งเตือน</li>
              )}
            </ul>
          </div>
        )}
        {person.value && (
          <PersonMenu
            sid={person.value.sid}
            at={person.value}
            house={house}
            role={role}
            onThrow={(item, sid) => throwItem(item, sid)}
            onClose={() => (person.value = null)}
            onChanged={refreshMembers}
          />
        )}
        <div class="dock" role="toolbar" aria-label="แถบควบคุม">
          <button
            type="button"
            class="dk status"
            aria-label={`สถานะ: ${STATUS_TEXT[status.value]}`}
            onClick={() => (pop.value = pop.value === 'status' ? null : 'status')}
          >
            <Portrait pid={myPid} />
            <span class="stxt">
              <b>{self.name}</b>
              <small>
                <i class="sdot" style={{ background: STATUS_HEX[status.value] }} />
                {STATUS_TEXT[status.value]}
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
            <Icon name={media.mic.value ? 'mic' : 'micOff'} />
            <small>{media.mic.value ? (media.pushToTalk.value ? 'กดค้าง Space' : 'ไมค์') : 'ปิดไมค์'}</small>
          </button>
          <button
            type="button"
            class="dk-caret"
            aria-label="ตั้งค่าเสียง"
            onClick={() => (pop.value = pop.value === 'voice' ? null : 'voice')}
          >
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
          {CAN_SHARE_SCREEN && (
            <button
              type="button"
              class={`dk share ${media.share.value ? 'on' : ''}`}
              aria-label="แชร์จอ"
              aria-pressed={media.share.value}
              onClick={() => void media.setShare(!media.share.value)}
            >
              <Icon name="screen" />
              <small>{media.share.value ? 'หยุดแชร์' : 'แชร์จอ'}</small>
            </button>
          )}
          <span class="dsep" />
          <button
            type="button"
            class="dk"
            aria-label="ปาของ"
            onClick={() => (pop.value = pop.value === 'throw' ? null : 'throw')}
          >
            <Icon name="egg" />
            <small>ปาของ</small>
          </button>
          <button
            type="button"
            class="dk"
            aria-label="ความรู้สึก"
            onClick={() => (pop.value = pop.value === 'emote' ? null : 'emote')}
          >
            <Icon name="smile" />
            <small>ความรู้สึก</small>
          </button>
          <button type="button" class="dk accent" aria-label="ตั้งวงป๊อกเด้ง" onClick={() => act('sit-pok')}>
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
              chatOpen.value = !chatOpen.value;
              house.chatOpen = chatOpen.value;
              house.unread.value = 0;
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
            onClick={() => (pop.value = pop.value === 'more' ? null : 'more')}
          >
            <Icon name="more" />
            <small>อื่น ๆ</small>
          </button>
        </div>
      </main>

      {table.value && (
        <GameScreen
          key={table.value}
          table={table.value}
          houseId={view.id}
          house={house}
          onClose={() => {
            table.value = null;
            worldRef.current?.stand();
            void refreshChips();
          }}
          onChips={refreshChips}
          openRules={() => (rulesOpen.value = true)}
        />
      )}
      <TableRulesModal
        open={rulesOpen.value && !!table.value}
        onClose={() => (rulesOpen.value = false)}
        houseId={view.id}
        table={tablesLive.find((t) => t.table === table.value) ?? null}
        role={role}
      />
      <ScheduleModal open={modal.value === 'sched'} house={house} onClose={() => (modal.value = null)} />
      <TablesModal
        open={modal.value === 'tables'}
        houseId={view.id}
        tables={tablesLive}
        onClose={() => (modal.value = null)}
      />
      <TablePicker game={pick.value} tables={tablesLive} onPick={enter} onClose={() => (pick.value = null)} />
      <LeagueModal
        open={modal.value === 'league'}
        houseId={view.id}
        houseName={view.name}
        members={members.value}
        onClose={() => (modal.value = null)}
        onChips={refreshChips}
      />
      <BoardModal open={modal.value === 'board'} house={house} onClose={() => (modal.value = null)} />
      <InviteModal
        open={modal.value === 'invite'}
        houseId={view.id}
        houseName={view.name}
        onClose={() => (modal.value = null)}
      />
      <MembersModal
        open={modal.value === 'members'}
        houseId={view.id}
        houseName={house.house.value?.name ?? view.name}
        members={members.value}
        role={role}
        online={new Set(ents.map((e) => e.uid))}
        onClose={() => (modal.value = null)}
        onChanged={refreshMembers}
      />
      <BreakModal
        open={modal.value === 'break'}
        onClose={() => (modal.value = null)}
        onBreak={() => {
          status.value = 'away';
          void media.setMic(false);
          modal.value = null;
          toast('พักสายตาได้เลย สถานะเปลี่ยนเป็น "ไม่อยู่" แล้ว', 4000);
        }}
      />
      <HelpModal open={modal.value === 'help'} onClose={() => (modal.value = null)} />
    </div>
  );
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

function PersonMenu(props: {
  sid: number;
  at: { x: number; y: number };
  house: HouseSession;
  role: string;
  onThrow: (item: ThrowItem, sid: number) => void;
  onClose: () => void;
  onChanged: () => void;
}) {
  const e = props.house.roster.value.find((p) => p.sid === props.sid);
  if (!e) return null;
  const staff = props.role === 'owner' || (props.role === 'mod' && e.role === 'member');
  const id = props.house.id;
  return (
    <div
      class="ppop px"
      style={{
        left: `${Math.min(props.at.x, innerWidth - 260)}px`,
        top: `${Math.min(props.at.y, innerHeight - 280)}px`,
      }}
      role="dialog"
      aria-label={`เมนูของ ${e.name}`}
    >
      <header>
        <Portrait pid={pidOf(e.uid)} />
        <div>
          <b>{e.name}</b>
          <span>{e.role === 'owner' ? 'เจ้าของบ้าน' : e.role === 'mod' ? 'ผู้ช่วยดูแล' : 'สมาชิก'}</span>
        </div>
        <button type="button" class="icon-btn" aria-label="ปิด" onClick={props.onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div class="pp-throw">
        {(Object.keys(ITEMS) as ThrowItem[]).map((k) => (
          <button
            type="button"
            key={k}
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
      {staff && e.role !== 'owner' && (
        <div class="pp-mod">
          {props.role === 'owner' && (
            <button
              type="button"
              class="btn sm"
              onClick={async () => {
                await api
                  .setRole(id, e.uid, e.role === 'mod' ? 'member' : 'mod')
                  .then(() => toast('เปลี่ยนสิทธิ์แล้ว'))
                  .catch((err) => toast(errorText(err)));
                props.onChanged();
                props.onClose();
              }}
            >
              {e.role === 'mod' ? 'ถอดผู้ช่วย' : 'ตั้งเป็นผู้ช่วยดูแล'}
            </button>
          )}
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
        </div>
      )}
    </div>
  );
}

function Radio() {
  const [on, setOn] = useState(false);
  return (
    <div class={`radio ${on ? 'on' : ''}`}>
      <button
        type="button"
        class="rbtn"
        aria-label={on ? 'หยุดวิทยุ' : 'เปิดวิทยุใต้ถุน'}
        onClick={() => setOn(A.Radio.toggle())}
      >
        <Icon name={on ? 'pause' : 'play'} />
      </button>
      <div>
        <b>วิทยุใต้ถุน</b>
        <span>{on ? 'กำลังเล่น · ลูกทุ่ง 8 บิต' : 'ลูกทุ่ง 8 บิต · กดฟัง'}</span>
      </div>
      <span class="talk">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

function BreakModal({ open, onClose, onBreak }: { open: boolean; onClose: () => void; onBreak: () => void }) {
  const [every, setEvery] = useState(storeGet<number>('tw-break', 120));
  return (
    <Modal open={open} onClose={onClose} icon="coffee" title="พักสายตาหน่อยไหม" size="sm">
      <div class="breakc">
        <p>อยู่ในบ้านมาสักพักแล้ว ลุกยืดเส้น ดื่มน้ำ แล้วค่อยกลับมาล้อมวงต่อ</p>
        <div class="bk-acts">
          <button type="button" class="btn primary lg" onClick={onBreak}>
            พักสักครู่
          </button>
          <button type="button" class="btn lg" onClick={onClose}>
            เล่นต่อ
          </button>
        </div>
        <label>
          เตือนให้พักทุก
          <select
            value={String(every)}
            onChange={(e) => {
              const v = Number((e.target as HTMLSelectElement).value);
              setEvery(v);
              storeSet('tw-break', v);
            }}
          >
            <option value="60">1 ชั่วโมง</option>
            <option value="120">2 ชั่วโมง</option>
            <option value="0">ไม่ต้องเตือน</option>
          </select>
        </label>
      </div>
    </Modal>
  );
}

function HelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} icon="help" title="วิธีเล่น" size="md">
      <div class="help">
        <ul>
          <li>
            <b>เดิน</b> WASD หรือลูกศร (กด Shift ค้างเพื่อวิ่ง) หรือคลิกที่พื้น
          </li>
          <li>
            <b>คุยเสียง</b> เปิดไมค์แล้วเดินเข้าใกล้เพื่อน คนที่อยู่ในวงกลมรอบตัวจะได้ยินกัน ยิ่งใกล้ยิ่งดัง
          </li>
          <li>
            <b>ห้องกระซิบ</b> เข้าไปแล้วกดล็อก คนข้างนอกจะไม่ได้ยินและเข้าไม่ได้ ต้องเคาะประตู
          </li>
          <li>
            <b>คอลรวม</b> ทุกคนที่กดเข้าคอลได้ยินกันทั้งบ้าน ไม่ว่าจะอยู่ตรงไหน
          </li>
          <li>
            <b>ห้องประชุม</b> คนในห้องคุยกันได้พร้อมกันสูงสุด 8 คน คนนอกห้องไม่ได้ยิน มี 2 แบบ: <b>ประชุมออนไลน์</b> จอประชุมเต็มจอ หรือ{' '}
            <b>นั่งในห้อง</b> เห็นทุกคนนั่งรอบโต๊ะบนแผนที่ (เดินเข้าประตูก็เป็นแบบนี้) สลับได้ตลอด · มีแชร์จอ ไวท์บอร์ดของห้อง
            (กดที่กระดานบนผนังได้) แชทกลางของห้อง ยกมือ และ Daily standup จับเวลาคนละรอบ พร้อมจดวาระและงานที่ต้องทำ
          </li>
          <li>
            <b>ตั้งวง</b> เดินไปที่เสื่อแล้วกด E หรือกดปุ่ม "ตั้งวง" ชวนเพื่อนนั่ง หรือเติมบอท 3 ระดับ
          </li>
          <li>
            <b>ไพ่ป๊อกเด้ง</b> ใหญ่ไปเล็ก: ป๊อกเก้า › ป๊อกแปด (สองใบแรกเท่านั้น) › ตอง ×5 › สเตรทฟลัช ×5 › เรียง ×3 › สามเหลือง (J Q
            K) ×3 › แต้ม · สองใบดอกเดียวกันหรือคู่ได้สองเด้ง ×2 · สามใบดอกเดียวกันได้สามเด้ง ×3 · ก่อนจั่ว เจ้ามือ "จับสามใบ" หรือ
            "จับสองใบ" เพื่อเปิดเทียบกับคนกลุ่มนั้นก่อนได้
          </li>
          <li>
            <b>ความยุติธรรม</b> ระบบล็อกลำดับไพ่ด้วย SHA-256 ก่อนให้ผู้เล่นตัดไพ่ จบตาแล้วตรวจได้ที่ปุ่มโล่
          </li>
          <li>
            <b>ชิป</b> รับเงินเดือนวันละ 200 ชิปที่หน้า "ลีก" ชิปไม่มีมูลค่าเป็นเงินและแลกเป็นเงินไม่ได้
          </li>
          <li>
            <b>คีย์ลัด</b> E ใช้ของตรงหน้า · Enter เปิดแชท · Space ค้างเพื่อพูด (ถ้าเปิดโหมดกดค้าง) · Esc ปิดเมนู
          </li>
        </ul>
      </div>
    </Modal>
  );
}
