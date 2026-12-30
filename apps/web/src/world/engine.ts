import { signal } from '@preact/signals';
import {
  AREA_DECOR_MAX,
  AREA_PATCHES,
  anchorIn,
  areaLayout,
  areaOfZone,
  areaZone,
  boxOnLand,
  CAR_REACH,
  type CarState,
  type Check,
  CROPS,
  carSeats,
  carZone,
  checkLandPaint,
  DESK_MAX_ITEMS,
  type Derived,
  type Dir,
  derive,
  deskPlace,
  deskSpot,
  deskSurface,
  deskTable,
  deskTableInFront,
  deskTopWidth,
  dndActive,
  EMPTY_LAYOUT,
  type Emote,
  FIGHT_BOOST_X,
  FIGHT_HP,
  FIGHT_ITEMS,
  FIGHT_SHOP_DECOR,
  FIGHT_STALL_REACH,
  type FightItemId,
  type FightState,
  facingOf,
  facingVector,
  fightPaused,
  GARDEN_SIZE,
  type HouseTheme,
  hasWing,
  heldItem,
  isDeskItem,
  isFightItem,
  isMeetRoomZone,
  isOfficeChair,
  isPrivateZone,
  isRoomZone,
  LAYOUT_REASON_TH,
  type Layout,
  type LayoutReason,
  LEGACY_BY,
  type LifeAction,
  type Look,
  MAX_DECOR,
  mapOf,
  meetRoomZones,
  NEAR_CHAT_RADIUS,
  nearChatReaches,
  onDeskTop,
  patchTiles,
  planBounds,
  planById,
  planOffset,
  planRoom,
  plateText,
  plotStep,
  prefabById,
  type Room,
  roomFloor,
  roomVoice,
  roomZone,
  type Status,
  shiftPlan,
  spawnOf,
  type TableSummary,
  type ThrowItem,
  TILE,
  type TileRect,
  wallAt,
  workZones,
} from '@tangwong/protocol';
import * as A from '../art/art.js';
import { setSeats, setTag } from '../art/board-set';
import {
  DAY_MS,
  DECOR_BY_ID,
  type DecorItem,
  decorAs,
  decorFacing,
  decorFrame,
  decorHasTurns,
  decorLoaded,
  decorNextView,
  decorNow,
  decorPic,
  decorSize,
  decorSolid,
  decorSolids,
  decorUse,
  drawDecor,
  drawOrder,
  ensurePacks,
  GROW_STAGES,
  growsUntil,
  loadDecor,
  ownImage,
  packsMissing,
  type SetLive,
  STRETCH_MAX,
  STRETCH_MIN,
} from '../art/decor';
import { drawSeatedRod } from '../art/farm-pose';
import { drawStallTop, itemImage } from '../art/fight-items';
import { gameHit, gameNear, gameSeats, type PieceSeat } from '../art/game-set';
import { fightSprite } from '../art/pose-sprite';
import { BOX, carryMode, POSE_DEFS, type Pose } from '../art/poses';
import { spySeats } from '../art/spy-set';
import { dndOn } from '../lib/dnd';
import type { Ent, HouseSession } from '../lib/house';
import type { LocalMedia } from '../lib/media';
import type { Mesh } from '../lib/rtc';
import { markStale } from '../lib/stale-build';
import { mode, toast } from '../lib/store';
import { clamp, storeGet, storeSet } from '../lib/util';
import type { Door as AreaDoorSpot, DoorPost } from './area-door';
import { type Actor, type DoorState, doorKey, doorRooms, doorSolids, liveDoors, nudgeX, stepDoors } from './auto-door';
import { type Box, type BoxPiece, boxOf, pickInBox } from './boxselect';
import { builderRules } from './builder-rules';
import { resizeCanvas } from './canvas-size';
import { type Blocker, type CarPose, carBox, carPicture, type DriveState, drive, exitSpots, steer } from './car';
import { deleteDecor } from './decor-tools';
import { deskNoteMarks } from './desk-notes';
import { DESK_PUSH_MS, walksIntoChair } from './desk-walk';
import { DOOR_SHEET, DoorArt, type SideInfo } from './door-art';
import {
  BAR_HOT_MS,
  BODY_MID,
  DIZZY_MS,
  drawDown,
  drawHat,
  drawHeld,
  drawPillow,
  drawPower,
  drawShield,
  drawStars,
  facingOfDir,
  flashing,
  JOLT_MS,
  type Jolt,
  joltAlong,
  joltOffset,
  PILLOW_W,
  powerNow,
  redden,
  reducedMotion,
  SHOT_SHOWN_MS,
  type Swing,
  shotPlan,
} from './fight';
import { fightPoseFrame, hurtFrame, isGunItem } from './fight-pose';
import { FrameBudget } from './frame-budget';
import { nearestGrid, nearestRadial } from './free-spot';
import { capWanted, hearsByPlace, throwIsMine, voiceCircles, voiceGain } from './hearing';
import { cameraAt, centredOn, hudInsets, NO_INSETS } from './hud-room';
import {
  BODY_DOWN,
  BODY_UP,
  BODY_X,
  doorInView,
  lightInView,
  personInView,
  poseStep,
  TAG_DOWN,
  TAG_UP,
  TAG_X,
  type View,
} from './idle-view';
import { aimedAwayFromMap } from './input-target';
import { floorStyle, litAreas, loadRooms, outlineOf, type PlotArt, paintOpening, paintPlots } from './layout';
import { canWalk, drawLevel, isLevel, type Level, levelAction, levelBounds, levelZone } from './levels';
import { applianceOf, dogAt, drawHouseDog, openAppliance } from './life-scene';
import { LightBrushes } from './lights';
import { ensurePerson, pidOf } from './people';
import { pickPiece } from './pick';
import { drawPosed } from './pose-draw';
import { displayPose, type PoseNow, PoseTracker, wirePose } from './pose-track';
import { planRoomArt, prefabArt } from './prefab-art';
import { seatDepth, seatPose, seatSlots, showsLegs } from './seat';
import { indexFeet } from './table-top';
import { fitTag } from './tag-fit';
import { overTops, type TopPiece } from './top-order';

export const EMOJI: Record<Emote, string> = {
  wave: '👋',
  laugh: '😂',
  clap: '👏',
  heart: '❤️',
  fire: '🔥',
  cry: '😭',
  wow: '😮',
  pray: '🙏',
};
/** Is (x, y) inside the box [x, y, w, h]? */
const inBox = (b: [number, number, number, number], x: number, y: number) =>
  x >= b[0] && x < b[0] + b[2] && y >= b[1] && y < b[1] + b[3];
export const ITEMS: Record<ThrowItem, { name: string; spin: number; react: string[] }> = {
  egg: { name: 'ไข่', spin: 540, react: ['เฮ้ย!', 'ไข่อีกแล้ว', 'เดี๋ยวเหอะ'] },
  slipper: { name: 'รองเท้าแตะ', spin: 900, react: ['โอ๊ย!', 'ใครปาาา', 'ป๊าบ!'] },
  flower: { name: 'ดอกไม้', spin: 360, react: ['เขินนะ', 'ขอบใจจ้า', 'ว้าย'] },
  heart: { name: 'หัวใจ', spin: 0, react: ['รักเหมือนกัน', '❤️', 'ฮิ้ววว'] },
};
export const STATUS_HEX: Record<Status, string> = {
  free: '#3DDC84',
  focus: '#F08A24',
  lunch: '#F2B92E',
  meeting: '#E5484D',
  busy: '#F2B92E',
  away: '#9AA0B5',
  work: '#3D8BFD',
};
export const STATUS_TEXT: Record<Status, string> = {
  free: 'ว่าง',
  focus: 'โฟกัส อย่าเพิ่งกวน',
  lunch: 'พักกินข้าว',
  meeting: 'ติดประชุม',
  busy: 'ไม่ว่าง',
  away: 'ไม่อยู่',
  work: 'กำลังทำงาน',
};
/** People inside a private zone hear only each other (the server applies the same rule to near chat). */
/** The yard as the location chip names it when the person stands on a corridor; same id, so nothing else changes. */
const CORRIDOR_ZONE: A.Zone = { ...A.YARD, name: 'ทางเดิน' };
export const PRIVATE_ZONES = new Set(['whisper', 'meet']);
/** Budget for starting direct links. Incoming voices always have a slot. */
export const MAX_MEDIA_LINKS = 8;
/** After a pause with nobody moving, check for visual changes less frequently. */
/** How long a snack or a cup stays in a hand before it is eaten or drunk. */
const HOLD_MS = 20_000;
const IDLE_AFTER_MS = 2500;
/** Under a full-screen view nobody sees the map. Refresh it occasionally to stay current. */
const COVERED_GAP_MS = 1000;
/** Map px kept around the view when pieces and people off screen are skipped (name tags, bubbles and tall pieces reach beyond their feet). */
const CULL_MARGIN = 64;
/** How often the HUD over the map is measured again, so that it wrapping or a button appearing is followed. */
const HUD_READ_MS = 250;
/** A scene with nothing in view that moves still repaints this often when idle, and this long after a change. */
const IDLE_MAX_GAP_MS = 400;
const IDLE_SETTLE_MS = 3000;
/** A piece whose size is not in its item (a table set, a tree) is skipped only when this far from the view. */
const CULL_BIG = 400;
/** A browser driven by a test (Playwright sets navigator.webdriver): the only reader of the costly test hooks (see markDecorScreen). */
const AUTOMATED = typeof navigator !== 'undefined' && navigator.webdriver === true;
const ZOOM_MIN = 1;
const ZOOM_MAX = 5;
const ZOOM_STEP = 0.5;
// (the whisper room's door and the built-in meeting room's doorway, shut to people outside while the room is locked: A.MAP.whisperDoor and
// A.MAP.meetDoor, by the house's map version)
/** The two-person circle: whoever picks it talks only with the one person nearest to them. */
const DUO_RING = 40;
/** One colour per talk group (by group id), the same for everyone who looks. */
const GROUP_COLS = ['#3DDC84', '#F08A24', '#5B9BE5', '#E5859B', '#C9A24A'];
/** Voice circle sizes offered in the voice settings (world px; one floor tile is 16). */
export const VOICE_RINGS = [
  { px: DUO_RING, name: 'สองคน', dot: 4 },
  { px: 72, name: 'เล็ก', dot: 7 },
  { px: 112, name: 'กลาง', dot: 10 },
  { px: 160, name: 'กว้าง', dot: 14 },
] as const;

/** Things drawn into the map you can click to sit on: the meeting chairs and the hammock (the stools are furniture now). */
const CHAIRS = (() => {
  let list: { x: number; y: number; dir: Dir; r: A.Rect }[] | null = null;
  let ver = '';
  return () => {
    // the chairs follow the house's map version (a v2 house has no built-in meeting room and no hammock)
    if (ver !== A.MAP.ver) {
      ver = A.MAP.ver;
      list = [
        ...A.MEET_SEATS.map(([x, y, dir]) => ({ x, y, dir, r: [x - 7, y - 14, 14, 18] as A.Rect })),
        ...(A.MAP.hammock ? [{ x: HAMMOCK.x, y: HAMMOCK.y, dir: 'down' as Dir, r: [280, 205, 48, 18] as A.Rect }] : []),
      ];
    }
    return list!;
  };
})();

/** Where a new arrival stands: the entrance of the plan the house has (every v3 house has a place even if its plan is gone), else the map's. */
const entranceOf = (layout: Layout) => (hasWing(layout) || mapOf(layout.map) === 'v3' ? spawnOf(layout) : A.MAP.spawn);

/** Where "นอนเล่นในเปลญวน" puts you (House.tsx sits you here); anyone sitting here is drawn lying down. */
export const HAMMOCK = { x: 306, y: 214 } as const;

/** Three puffs of steam rising from the pot of the charcoal stove standing at (x, base). */
function drawSteam(g: CanvasRenderingContext2D, now: number, x: number, base: number) {
  g.fillStyle = '#F4F4F4';
  for (let i = 0; i < 3; i++) {
    const p = (now / 900 + i / 3) % 1;
    g.globalAlpha = 1 - p;
    g.fillRect(x + 11 + Math.round(Math.sin(p * 6 + i) * 2), base - 32 - Math.round(p * 16), 2, 2);
  }
  g.globalAlpha = 1;
}

/** Someone lying in the hammock: the standing sprite on its back (head to the left), swaying gently. */
function drawInHammock(g: CanvasRenderingContext2D, img: CanvasImageSource, now: number) {
  const sway = Math.sin(now / 900);
  g.save();
  g.translate(304, 213 + sway * 0.8);
  g.rotate(-Math.PI / 2 + sway * 0.05);
  g.drawImage(img, -9, -Math.floor((img as HTMLCanvasElement).height / 2));
  g.restore();
  // the near edge of the cloth over the body, so they lie in it rather than on top
  const cloth = ['#C8372D', '#E7B12F', '#2F9D57', '#2D4BA0'];
  const dy = Math.round(sway * 0.8);
  for (let i = 0; i < 48; i++) {
    g.fillStyle = cloth[(i >> 2) % 4]!;
    g.fillRect(280 + i, 217 + Math.round(2 * Math.sin((Math.PI * i) / 48)) + dy, 1, 3);
  }
}
/** Someone lying on a futon (head to the left, or to the right when it is mirrored), with a little "z z z". */
function drawOnFuton(
  g: CanvasRenderingContext2D,
  img: CanvasImageSource,
  bed: { x: number; y: number; flip: boolean },
  now: number,
) {
  const side = bed.flip ? 1 : -1;
  g.save();
  g.translate(bed.x, bed.y + 1);
  g.rotate((side * Math.PI) / 2);
  g.drawImage(img, -9, -Math.floor((img as HTMLCanvasElement).height / 2));
  g.restore();
  drawSleepBubbles(g, bed, now);
}

/** The z's rising over a sleeper and, now and then, a dream cloud. */
function drawSleepBubbles(g: CanvasRenderingContext2D, bed: { x: number; y: number; flip: boolean }, now: number) {
  const side = bed.flip ? 1 : -1;
  g.fillStyle = '#FFFFFF';
  g.textBaseline = 'alphabetic';
  for (let i = 0; i < 3; i++) {
    const ph = (now / 1400 + i / 3) % 1;
    g.globalAlpha = 1 - ph;
    g.font = `700 ${4 + i}px sans-serif`;
    g.fillText('z', bed.x + side * 11 + ph * 6 * -side + i, bed.y - 8 - ph * 10);
  }
  g.globalAlpha = 1;
  // now and then a dream: a little thought cloud with a picture in it (a chip, a heart or a star)
  const cycle = (now / 9000 + (bed.x % 7) / 7) % 1;
  if (cycle > 0.55) {
    const t = (cycle - 0.55) / 0.45;
    const bx = bed.x - side * 12;
    const by = bed.y - 18;
    g.globalAlpha = Math.min(1, t * 4, (1 - t) * 4);
    g.fillStyle = '#FFFFFF';
    g.fillRect(bed.x - side * 5, bed.y - 9, 1, 1);
    g.fillRect(bed.x - side * 8, bed.y - 12, 2, 2);
    g.fillRect(bx - 6, by - 4, 13, 8);
    g.fillRect(bx - 5, by - 5, 11, 10);
    const dream = Math.floor(now / 9000 + bed.x) % 3;
    if (dream === 0) {
      g.fillStyle = '#C9A24A';
      g.fillRect(bx - 2, by - 2, 5, 4);
      g.fillRect(bx - 1, by - 3, 3, 6);
    } else if (dream === 1) {
      g.fillStyle = '#E5484D';
      g.fillRect(bx - 2, by - 2, 2, 2);
      g.fillRect(bx + 1, by - 2, 2, 2);
      g.fillRect(bx - 2, by - 1, 5, 2);
      g.fillRect(bx - 1, by + 1, 3, 1);
      g.fillRect(bx, by + 2, 1, 1);
    } else {
      g.fillStyle = '#F2B92E';
      g.fillRect(bx, by - 3, 1, 7);
      g.fillRect(bx - 3, by, 7, 1);
      g.fillRect(bx - 1, by - 1, 3, 3);
    }
    g.globalAlpha = 1;
  }
}

/** What you are doing at a placed piece: it sets your status while it lasts. */
export type Activity = 'eat' | 'sleep';

interface Self {
  x: number;
  y: number;
  dir: Dir;
  walk: number;
  moving: boolean;
  sit: boolean;
  say?: { text: string; until: number };
  emote?: { e: Emote; until: number };
}
interface Flying {
  item: ThrowItem;
  fx: number;
  fy: number;
  to: number; // sid, or 0 for me
  /** I threw it: the sound of the hit is mine too, even though the target is someone else. */
  fromMe: boolean;
  t0: number;
  dur: number;
}
/** The car card: the car I stand by or sit in. */
export interface CarView {
  id: number;
  item: string;
  inside: boolean;
  moving: boolean;
  /** Seat by seat, the driver's first; null = free. */
  /** `pid` is the person's sprite, for their face on the card. */
  seats: ({ sid: number; pid: string; name: string; me: boolean } | null)[];
}
const NO_CARS: ReadonlyMap<number, CarState> = new Map();
/** How long the screen takes to darken before a change of area (and to lighten after). */
export const FADE_MS = 250;

interface Ctx {
  house: HouseSession;
  media: LocalMedia;
  mesh: Mesh;
  me: { uid: string; name: string; look: Look };
  status: () => Status;
  /** Someone clicked an office chair (or the desk by it): its furniture id and where on screen. */
  onDesk?: (chair: number, at: { x: number; y: number }) => void;
  /** Someone tapped the name plate of a private room: its id and where on screen. */
  onPlate?: (room: number, at: { x: number; y: number }) => void;
  /** I walked into an office chair: ask the house to sit me there. */
  onDeskWalk?: (chair: number) => void;
  /**
   * Someone clicked a board-game set (or a game spot), or I walked up to one: its furniture id and where on screen (client
   * px). `seat` is the table seat of the chair a double click landed on (sit there at once instead of asking).
   */
  onBoardSet?: (id: number, at: { x: number; y: number }, seat?: number) => void;
  /** "What I'm up to" shown above my name ('' for none). */
  label: () => string;
  /** Who I talk with one-to-one (sid, 0 for nobody). */
  pair: () => number;
  inCall: () => boolean;
  locked: () => boolean;
  /** A full-screen view (the meeting room) is open: arrow keys must not walk the character away. */
  blocked?: () => boolean;
  /** Meeting marks over avatars: the standup speaker and raised hands (uid → place in the queue, from 1). */
  marks?: () => MeetMarks | null;
  /** Someone clicked a spot on the map (e.g. the meeting whiteboard). Return true when it was handled. */
  onSpot?: (spot: string) => boolean;
  onPerson: (sid: number, at: { x: number; y: number }) => void;
  /** Someone clicked the "playing …" tag over a player's head: open that table to watch or join. */
  onActivity?: (tab: string, uid?: string) => void;
  onGameTag?: (table: string) => void;
  /** Escape (or the เลิกวาง button) stopped placing. */
  onPlaceCancel?: () => void;
  /** A right-click turn did not fit where the piece stands. */
  onTurnBlocked?: () => void;
  /** A click to drop a piece being moved landed on a spot that is not allowed. */
  onMoveBlocked?: () => void;
}
export interface PlacedDecor {
  id: number;
  item: string;
  x: number;
  y: number;
  turn?: number;
  flip?: boolean;
  /** A lamp that is lit. */
  on?: boolean;
  /** Size of a stretchable table (map px). */
  w?: number;
  h?: number;
  /** When it was placed (ms): trees grow from this. Left out = fully grown. */
  at?: number;
  /** A small piece on a desk top: the chair id of that desk. */
  desk?: number;
  /** A board-game set: its table's id. */
  table?: string;
  /** Drawn in front of or behind the pieces near it (left out = by its base line). */
  layer?: 'front' | 'back';
  /** Who placed it (LEGACY_BY: the first house's own furniture, which every house starts with). */
  by?: string;
}
/** One thing in a frame's depth-sorted draw list: a prop of the map, a placed piece, a person or the dog. */
interface DrawItem {
  y: number;
  /** The depth it sorts by: y, unless it differs (a plate on a table draws over the table, a sitter over the seat). */
  o: number;
  prop?: A.Prop;
  pid?: string;
  e?: { x: number; y: number; dir: Dir; walk: number; moving: boolean; sit: boolean };
  dec?: { d: DecorItem; x: number; turn?: number; flip?: boolean; w?: number; h?: number; live?: SetLive };
}
/** A placed piece with what the frame loop reads about it (see World.index). */
interface Piece {
  p: PlacedDecor;
  /** Its item as it looks now (a growing tree at its stage). */
  d: DecorItem;
  /** The size it is drawn at. */
  w: number;
  h: number;
  /** The box that decides whether it is in view: its picture, or a big box when the picture's size is not in the item. */
  cw: number;
  ch: number;
  /** What blocks walking (map px). */
  solids: A.Rect[];
  /** Its entry in the draw list while that is the same on every frame: null for a floor piece and for a set that shows a live board. */
  item: DrawItem | null;
  /** The spy set's rear sofa, drawn over the people who sit behind it. */
  front: DrawItem | null;
  /** The places to sit at a piece that plays a table, before and after the table's seat count is applied (see seatsOf). */
  seats?: PieceSeat[];
  seatsN?: number;
  seatsFor?: PieceSeat[];
}
interface DecorIndex {
  /** The list this was made from, and the span of the growth clock it holds for. */
  list: PlacedDecor[];
  from: number;
  until: number;
  /** Every piece with a known item, in the list's order. */
  pieces: Piece[];
  byId: Map<number, Piece>;
  blocked?: ReturnType<typeof indexFeet>;
  /** The pieces with a stepwise animation, the charcoal stoves (steam), the pieces that play a table and the game pieces among them. */
  anim: Piece[];
  stoves: Piece[];
  tabled: Piece[];
  sets: Piece[];
  /** Where a sitter sits on each seat: the depth they are drawn at, and whether their legs show. */
  sits: { x: number; y: number; depth: number; legs: boolean }[];
  /** The small pieces on desk and table tops that people in front of them are drawn over. */
  tops: TopPiece[];
  /** Test hooks that only change with the list, worked out when first asked for. */
  deskTop?: string;
}
export type BuildTool = 'hand' | 'land' | 'room' | 'prefab' | 'corridor' | 'door' | 'wall' | 'edit' | 'move' | 'del';
/** The land plot, room or corridor being drawn: its tiles, whether the house would take it, and if not why. */
export interface BuildGhost {
  tool: 'land' | 'room' | 'prefab' | 'plan' | 'corridor' | 'door' | 'wall' | 'edit' | 'move';
  rect: TileRect;
  /** prefab: which ready-made room. */
  prefab?: string;
  /** plan: which whole plan (its rect is the box around all of it). */
  plan?: string;
  /** edit and move: the room being changed. */
  room?: number;
  /** The door tool: open a door here, or close the hand-made one that is there. The wall tool: draw or erase. */
  action?: 'add' | 'remove';
  ok: boolean;
  reason?: LayoutReason;
  /** Placed (a tap or the end of a drag), so the confirm button works on it. */
  pinned: boolean;
}
/** Default sizes (tiles) of a room or corridor made with a single tap. */
const TAP_ROOM = { w: 10, h: 8 } as const;
const TAP_CORRIDOR = { w: 2, h: 4 } as const;
const TAP_WALL = { w: 4, h: 1 } as const;
/** Furniture snaps to this grid (map px). */
const DECOR_GRID = 4;
const snap = (n: number) => Math.round(n / DECOR_GRID) * DECOR_GRID;
const overlap = (a: A.Rect, b: A.Rect) =>
  a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
export interface MeetMarks {
  speaker: string | null;
  hands: ReadonlyMap<string, number>;
}
const GOLD = '#F2B92E';
/** How fast the arrow keys pan the camera while decorating or building: map px per second at zoom 1 (scaled by zoom). */
const PAN_SPEED = 480;
/** A press that moves less than this (screen px) is a click, not a drag. */
const DRAG_SLOP = 4;
/** How far (client px) a finger or mouse must move on the floor before it pans the camera instead of being a tap. */
const LOOK_SLOP = 8;
/** A press this long (ms) counts as a long press: box selection in decorate mode, the room menu in build mode. */
const LONG_PRESS_MS = 450;
/** Resize handles: drawn size and finger-friendly hit radius (screen px). */
const HANDLE_PX = 8;
const HANDLE_HIT_PX = 14;
/** The warm light of a lit lamp: radius (map px) by lamp height. */
const lampLight = (d: DecorItem, x: number, y: number): A.Light => ({
  x: x + d.w / 2,
  y: y - d.h + 5,
  r: d.h > 24 ? 46 : 34,
  c: '255,214,140',
});
const TALK = '#2DB563';

const itemCache = new Map<string, HTMLCanvasElement>();
function itemSprite(name: string): HTMLCanvasElement {
  let c = itemCache.get(name);
  if (c) return c;
  const bm = A.BM[name]!;
  c = A.mk(9, 9);
  const g = c.getContext('2d')!;
  bm.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]!;
      if (ch === '.') continue;
      g.fillStyle = bm.pal[ch] ?? A.INK;
      g.fillRect(x, y, 1, 1);
    }
  });
  itemCache.set(name, c);
  return c;
}

/** Icons of a door plate, drawn on the canvas from the same shapes as the mockup (24 × 24 box). */
const PLATE_SHAPES = {
  lock: ['M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z', 'M8 11V8a4 4 0 0 1 8 0v3'],
  unlock: ['M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z', 'M8 11V8a4 4 0 0 1 7.6-1.7'],
  key: ['M12 15a4 4 0 1 1-8 0a4 4 0 1 1 8 0z', 'M11 12l8-8M16 7l3 3'],
} as const;
const plateIcons = new Map<string, Path2D[]>();
/** The plate icon's paths (made on first use: tests without a canvas never need them). */
const plateIcon = (name: keyof typeof PLATE_SHAPES): Path2D[] => {
  let p = plateIcons.get(name);
  if (!p) {
    p = PLATE_SHAPES[name].map((d) => new Path2D(d));
    plateIcons.set(name, p);
  }
  return p;
};
type PlateState = 'vacant' | 'open' | 'locked';
interface Plate {
  room: number;
  /**
   * Where the plate hangs, in map px. `wall`: on the wall face beside the door, its left edge at x and its middle at y
   * (never over the doorway). Otherwise it floats with the middle of its bottom edge at (x, y).
   */
  x: number;
  y: number;
  wall: boolean;
  text: string;
  state: PlateState;
  mine: boolean;
}

function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, c: string) {
  g.fillStyle = c;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

/** The locked meeting room: a shut wooden door in the doorway of its left wall, and a small padlock on it (map px). */
function drawMeetDoor(g: CanvasRenderingContext2D) {
  const door = A.MAP.meetDoor;
  if (!door) return;
  const [x, y, w, h] = door;
  g.fillStyle = '#5b3a1e';
  g.fillRect(x - 1, y, w + 2, h);
  g.fillStyle = '#9a6634';
  g.fillRect(x, y + 1, w, h - 2);
  g.fillStyle = '#7c4f27';
  g.fillRect(x, y + Math.floor(h / 2), w, 1);
  // the padlock hangs on the outside of the door, half way down
  const lx = x - 4;
  const ly = y + Math.floor(h / 2) - 3;
  g.fillStyle = '#3b3f58';
  g.fillRect(lx + 1, ly - 2, 1, 3);
  g.fillRect(lx + 4, ly - 2, 1, 3);
  g.fillRect(lx + 1, ly - 3, 4, 1);
  g.fillStyle = '#d64541';
  g.fillRect(lx, ly, 6, 5);
  g.fillStyle = '#ffe9a8';
  g.fillRect(lx + 2, ly + 2, 2, 1);
}

/**
 * The pixel house: input, movement with collision, camera, rendering of people (with live camera tiles over
 * heads when in earshot), throws and emotes, voice range for the WebRTC mesh, and position/state sync.
 */
/** A piece I carry in decorate mode: picked up with E (lift frames), carried over my head, put down with E. */
interface CarryState {
  piece: PlacedDecor;
  d: DecorItem;
  turn: number;
  flip: boolean;
  phase: 'pick' | 'hold' | 'put';
  t0: number;
  /** Where it goes (map px, bottom-left corner) once it is put down. */
  spot?: { x: number; y: number };
  sent?: boolean;
}

export interface OfficeSurface {
  readonly yaw: number;
  draw(now: number, pixelRatio: number): void;
  recenter(): void;
  zoom(delta: number): void;
}

const FARM_POSES = new Set<string>(['water', 'dig', 'chop', 'harvest', 'fish']);

export class World {
  private display: 'map' | 'simple' | 'office' = 'map';
  office: OfficeSurface | null = null;

  /** One simulation and one socket. The active presentation alone owns drawing and pointer input. */
  setDisplay(display: 'map' | 'simple' | 'office') {
    if (display === this.display) return;
    if (display !== 'map' && this.level) this.visitLevel(null);
    this.display = display;
    this.keys.clear();
    this.setStick(0, 0);
    this.target = null;
    this.lastClick = null;
    this.first = true;
    if (display !== 'map') {
      for (const key of this.videos.keys()) this.videoFor(key, null);
      this.plots = [];
    } else {
      this.paintLayout();
      this.loadDecorArt();
    }
    this.resumeMap();
  }

  private level: Level | null = null;
  private activityHits: { tab: string; uid?: string; x: number; y: number; w: number; h: number }[] = [];
  private visiblePeer(zone: string) {
    return areaOfZone(zone) === this.c.house.area.value && (isLevel(zone) ? zone : null) === this.level;
  }

  // ---------- areas (ADR 0053) ----------
  /** Is this person on the map I am on? Whoever just crossed to it counts from their first step there. */
  private onMyMap(e: Ent): boolean {
    return areaOfZone(e.zone) === this.c.house.area.value && !(e.landing && e.landing > performance.now());
  }

  /** On my map and my floor: only of these people do x and y say where they stand to me. */
  private onMyFloor(e: Ent): boolean {
    return this.onMyMap(e) && this.visiblePeer(e.zone);
  }

  private around(): Ent[] {
    return [...this.c.house.ents.values()].filter((e) => this.onMyFloor(e));
  }

  /** The area my own position belongs to. */
  private areaShown = 0;
  private doorList: AreaDoorSpot[] = [];
  /** What the doors were looked for with: they are looked for again only when one of these is another. */
  private doorsFor: unknown[] = [];
  /** False until I have stepped away from the door I stand at. */
  private doorArmed = false;
  /** The screen goes dark and light around a change of area; the page draws it. */
  readonly areaFade = signal<{ name: string; going: boolean } | null>(null);
  private crossing = false;

  areaName(id: number): string {
    return this.c.house.areas.value.find((a) => a.id === id)?.name ?? (this.c.house.homeName.value || 'ในบ้าน');
  }

  /** The doors' own code (area-door.ts), fetched only by a house that has an area: there are no doors until it is here. */
  private gates: typeof import('./area-door') | null = null;
  private gatesJob: Promise<void> | null = null;
  /** The fence piece the doors are made of; null until its pack has come (the door is then drawn in code). */
  private doorPost: DoorPost | null = null;
  private loadGates(): Promise<void> {
    this.gatesJob ??= import('./area-door').then((m) => {
      this.gates = m;
      this.doorsFor = [];
      this.resumeMap();
      ensurePacks([m.DOOR_POST]).then(
        () => {
          const d = DECOR_BY_ID.get(m.DOOR_POST);
          const img = d && ownImage(d);
          if (!img) return;
          const ready = () => {
            this.doorPost = { img, x: d.x, y: d.y, w: d.w, h: d.h };
            this.resumeMap();
          };
          if (img.complete) ready();
          else img.addEventListener('load', ready, { once: true });
        },
        () => {},
      );
    }, markStale);
    return this.gatesJob;
  }

  /** The doors on the map I am on (none in a house without areas). */
  private areaDoors(): AreaDoorSpot[] {
    const areas = this.c.house.areas.value;
    const here = this.c.house.area.value;
    const { gates } = this;
    if (!gates) {
      if (areas.length) void this.loadGates();
      return this.doorList;
    }
    // furniture moved, or newly arrived, may stand in the way
    const now = [areas, here, this.layout, this.decor];
    if (now.some((v, i) => v !== this.doorsFor[i])) {
      this.doorsFor = now;
      this.doorList = [];
      // what never moves by itself: a passing car or a locked room must not put the door elsewhere for some of us
      const solids = [...A.SOLIDS, ...this.geo.solids];
      for (const q of this.index().pieces) solids.push(...q.solids);
      const land = (x: number, y: number) => boxOnLand(this.geo, x - 5, y - 4, 10, 4);
      const ground = { bounds: this.geo.bounds, land, solids, walled: this.walledAt };
      const from = entranceOf(this.layout);
      for (const a of areas) {
        if (here && a.id !== here) continue;
        const side = here ? gates.OPPOSITE[a.door] : a.door;
        const at = gates.findDoor(ground, side, from);
        const to = here ? 0 : a.id;
        if (at) this.doorList.push({ ...at, side, area: to });
      }
    }
    return this.doorList;
  }

  /** The signs at the doors: what is behind each, and how voices go when I am about to walk through. */
  private drawSigns(g: CanvasRenderingContext2D, k: number, gates: typeof import('./area-door')) {
    const { house } = this.c;
    const { S, ox, oy, hud } = this;
    const pad = 10 * k;
    // the part of the map that no bar covers
    const view = {
      x0: (ox + hud.left * this.dpr + pad) / S,
      y0: (oy + hud.top * this.dpr + pad) / S,
      x1: (ox + this.cv.width - hud.right * this.dpr - pad) / S,
      y1: (oy + this.cv.height - hud.bottom * this.dpr - pad) / S,
    };
    const grouped = house.groupBySid.value.has(house.sid.value);
    for (const d of this.doorList) {
      const near = Math.hypot(d.x - this.self.x, d.y - this.self.y) < gates.DOOR_NEAR;
      gates.drawSign(
        g,
        d,
        {
          icon: house.areas.value.find((a) => a.id === d.area)?.icon ?? 'home',
          name: this.areaName(d.area),
          people: this.peopleIn(d.area),
          note: !near ? '' : grouped ? 'กลุ่มที่คุยอยู่ยังได้ยินกัน' : 'ได้ยินเฉพาะคนที่อยู่ในนั้น',
        },
        { S, ox, oy, k, view, walled: this.walledAt },
      );
    }
  }

  /** How many people are in an area (0 = the house). */
  private peopleIn(area: number): number {
    let n = 0;
    for (const e of this.c.house.ents.values()) if (areaOfZone(e.zone) === area) n++;
    return n;
  }

  /** Is this point over a room or its walls (the outside face under it too)? Doors and their names keep off. */
  private walledAt = (x: number, y: number) => {
    const tx = x / TILE;
    const ty = y / TILE;
    const inside = (r: { x: number; y: number; w: number; h: number }) =>
      tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h;
    return this.geo.rooms.some((r) => inside(r.footprint)) || this.geo.faces.some((f) => inside(f.rect));
  };

  /**
   * Go to an area (0 = the house): the screen darkens, the house lets me in, and I arrive at the door between the two.
   * `then` runs on the new map while it is still dark. Not let in (it is gone, or the line is down), I stay where I am.
   */
  goToArea(id: number, then?: () => void) {
    const { house } = this.c;
    if (id === house.area.peek()) return then?.();
    if (this.crossing) return;
    this.crossing = true;
    this.target = null;
    this.areaFade.value = { name: this.areaName(id), going: true };
    const dark = new Promise((done) => setTimeout(done, FADE_MS));
    void Promise.all([dark, this.loadGates()])
      .then(() => house.goArea(id))
      .then((there) => {
        this.crossing = false;
        if (there) return then?.();
        this.areaFade.value = { name: this.areaName(house.area.peek()), going: false };
        // (a deleted area has its own words: see the page's answers to errors)
        if (house.areas.peek().some((a) => a.id === id) || !id) toast('ข้ามไปไม่ได้ตอนนี้ ลองอีกครั้ง');
      });
  }

  /** The house put me on another map: its ground and furniture at once, and me at the door between the two. */
  private arrive() {
    const { house } = this.c;
    const here = house.area.peek();
    if (here === this.areaShown) return;
    const from = this.areaShown;
    const me = this.self;
    this.areaShown = here;
    this.leaveSpot();
    this.level = null;
    this.idx = null;
    this.setLayout(house.layout.peek());
    this.setDecor(house.decor.peek());
    const doors = this.areaDoors();
    const door = doors.find((d) => d.area === from) ?? doors[0];
    Object.assign(me, door ? this.gates!.arrivalAt(door) : entranceOf(this.layout));
    if (door) me.dir = door.side === 'n' ? 'down' : door.side === 's' ? 'up' : door.side === 'w' ? 'right' : 'left';
    this.doorArmed = false;
    this.endLook();
    this.updateZone();
    this.sync(performance.now(), true);
    this.areaFade.value = { name: this.areaName(here), going: false };
    this.wake();
  }

  /** Once a frame: walk through a door I stand in. */
  private stepAreas() {
    // nobody drives through a door: the car is parked first, and one walks in
    const busy = this.level || this.decorMode || this.buildMode || this.deskEdit.value !== null || this.myCar();
    if (busy || !this.c.house.areas.value.length) return;
    const me = this.self;
    let near: AreaDoorSpot | undefined;
    let close = false;
    for (const d of this.areaDoors()) {
      if (this.gates!.inDoorway(d, me.x, me.y)) near = d;
      if (Math.hypot(d.x - me.x, d.y - me.y) < this.gates!.DOOR_AGAIN - 4) close = true;
    }
    if (!close) this.doorArmed = true;
    else if (near && this.doorArmed) {
      this.doorArmed = false;
      this.goToArea(near.area);
    }
  }

  /** I am somewhere else at once: nothing of what I was doing, or of the picture around me, goes along. */
  private leaveSpot() {
    this.activityHits = [];
    this.plateBoxes = [];
    this.gameTagBoxes = [];
    this.target = null;
    this.pose.value = '';
    this.self.sit = false;
    this.self.moving = false;
    this.first = true;
  }

  /** The map shares positions and proximity with the house. Floor changes also invalidate hit tests. */
  visitLevel(level: Level | null) {
    if (level === this.level) return;
    this.level = level;
    this.leaveSpot();
    this.keys.clear();
    if (level) {
      Object.assign(this.self, { x: 94 + (this.c.house.sid.value % 6) * 14, y: 104, dir: 'down' });
      this.zone.value = levelZone(level);
    } else {
      if (!this.goToZone('under')) Object.assign(this.self, entranceOf(this.layout));
      this.zone.value = this.zoneAt(this.self.x, this.self.y);
    }
    this.sync(performance.now(), true);
    this.lastVoice = Number.NEGATIVE_INFINITY;
  }

  readonly zone = signal<A.Zone>(A.UNDER);
  readonly nearby = signal<number[]>([]);
  /** Everyone in range, including the whole-house call, before connection limits. */
  audience: number[] = [];
  /** The clickable spot (A.SPOTS) we stand right next to, if any: lets E open it too. */
  readonly nearSpot = signal<string | null>(null);
  /** The nearest placed piece that can be used with E (a seat, a bed, a lamp, an appliance, a board...), and what E does there. */
  readonly nearUse = signal<{ id: number; label: string } | null>(null);
  private nearUseAt = 0;
  /** The E-use and held-item code, a lazy chunk loaded when the house opens (see usable.ts). */
  private usable: typeof import('./usable') | null = null;
  /** The food or drink icon (see art/held.ts) I hold in a hand, and when I eat or drink it. */
  readonly holding = signal('');
  private holdUntil = 0;
  /** What I held before a farm pose took my hands. */
  private heldBack: { id: string; until: number } | null = null;
  /** The car I stand by or sit in (CarHud shows it), and what the car has to say. */
  readonly car = signal<CarView | null>(null);
  readonly carSay = signal<{ text: string } | null>(null);
  /** Expected microphones with a persistent connection or playback problem. */
  readonly capped = signal(0);
  readonly zoomLevel = signal(2.5);
  /** Where the zoom is gliding to; zoomLevel follows it a little every frame. */
  private zoomTo = 2.5;
  /** My voice circle (world px), kept between visits. */
  radius = VOICE_RINGS.some((r) => r.px === storeGet<number>('tw-ring', 112)) ? storeGet<number>('tw-ring', 112) : 112;
  self: Self = { ...A.MAP.spawn, dir: 'up', walk: 0, moving: false, sit: false };
  /** The pose I hold until I walk (everyone sees it: it travels with my state). */
  readonly pose = signal<'' | Pose>('');
  private poseTracker = new PoseTracker();
  /** At a desk chair: now and then the phone comes out (a few minutes apart, never while I talk). */
  private deskSeat = false;
  private autoPhone = false;
  private nextDeskPhone = 0;
  private deskPhoneUntil = 0;
  /** Decorating: the piece I carry over my head (picked up with E, put down with E), and how far that has got. */
  private carry: CarryState | null = null;
  /** The catalog id of the piece I carry (empty when none); the toolbar reads it. */
  readonly carrying = signal('');
  private g: CanvasRenderingContext2D | null = null;
  private S = 3;
  private dpr = 1;
  private camX = 0;
  private camY = 0;
  private ox = 0;
  private oy = 0;
  private first = true;
  private keys = new Set<string>();
  // fight mode: whether I can hit now (the button shows only then), and the seconds left while I lie down
  readonly canHit = signal(false);
  readonly fightDown = signal(0);
  private facing = 2;
  private hitAt = 0;
  /** Fight mode, part 2: swings in flight, words floating over people, whether a shop piece is next to me, the shop window. */
  private swings = new Map<number, Swing>();
  private swingCount = new Map<number, number>();
  private heldDraws: Array<() => void> = [];
  /** When I last bought something at the stall's table (the pick-up pose). */
  private pickAt = -1e9;
  bought() {
    this.pickAt = performance.now();
    this.wake();
  }
  /** What each fighter holds and since when (for the moment of grabbing a gun). */
  private heldAt = new Map<number, { item: FightItemId; at: number }>();
  private dizzy = new Map<number, number>();
  /** The last blow given or taken by each person (Date.now), for how long a full bar stays up. */
  private hot = new Map<number, number>();
  readonly nearShop = signal(false);
  readonly shopOpen = signal<'' | 'stall' | 'quick'>('');
  /** The guard key or button is held, and whether holding it may start a guard (not after a guard ran its three seconds). */
  private guardHeld = false;
  private guardLatch = false;
  private jolts = new Map<number, Jolt>();
  private tinted = A.mk(1, 1);
  private workRooms?: { layout: Layout; decor: PlacedDecor[]; zones: Set<string> };
  /** Analog direction from the on-screen joystick, each axis -1..1. */
  private stick = { x: 0, y: 0 };
  private target: { x: number; y: number } | null = null;
  private raf = 0;
  private last = performance.now();
  private lastSent = 0;
  private lastSig = '';
  private lastState = '';
  private lastVoice = 0;
  /** Runs the voice pass while the tab is hidden: the frame loop stops there, and a stale list would refuse calls. */
  private hiddenVoice = 0;
  private flying: Flying[] = [];
  private videos = new Map<string, HTMLVideoElement>();
  private videoHost: HTMLElement;
  private ncv = A.mk(1, 1);
  private lightBrushes = new LightBrushes();
  private playerLight: A.Light = { x: 0, y: 0, r: 34, c: '255,255,255' };
  /** The draw-list entries of the map's own props (see render). */
  private propItems: DrawItem[] = [];
  private decor: PlacedDecor[] = [];
  private decorImg: HTMLImageElement | null = null;
  private decorMode = false;
  /** Desk-top editing: the desk (its chair id) I am dressing, the catalog piece I carry and the placed piece selected. */
  readonly deskEdit = signal<number | null>(null);
  readonly deskPick = signal<string | null>(null);
  readonly deskSel = signal<number | null>(null);
  private deskDrag: { id: number; sx: number; sy: number; moved: boolean } | null = null;
  private deskZoom = 0;
  /** Room builder: land, rooms and corridors on top of the first house. */
  private buildMode = false;
  private layout: Layout = EMPTY_LAYOUT;
  private geo: Derived = derive(EMPTY_LAYOUT);
  /** The same layout with its north and south doorways shut: what the plots are painted from (the doors go on top). */
  private geoClosed: Derived = derive(EMPTY_LAYOUT, { closed: true });
  /** The automatic doors, with their frames. */
  private doors: DoorState[] = [];
  get officeDoors(): readonly DoorState[] {
    return this.doors;
  }
  /** The map I am on for the 3D view: its layout, its ways to other areas and the people on it. */
  get officeLayout(): Layout {
    return this.layout;
  }
  get officeGates(): readonly AreaDoorSpot[] {
    return this.areaDoors();
  }
  get officePeople(): Ent[] {
    return this.around();
  }
  private doorArt = new DoorArt();
  private doorSheet = false;
  private plots: PlotArt[] = [];
  private roomsImg: HTMLImageElement | null = null;
  private geoZones = new Map<string, A.Zone>();
  private roomLabels: [number, number, string][] = [];
  /** The whiteboards of the built meeting rooms: clickable like the built-in room's (id 'meetboard'). */
  private meetSpots: { id: string; r: A.Rect }[] = [];
  /** Find them again: a whiteboard (blank-board) standing in a room marked as a meeting room. */
  private markMeetSpots() {
    const rooms = this.layout.rooms.filter((r) => r.meet);
    this.meetSpots = rooms.length
      ? this.decor
          .filter((p) => p.item === 'blank-board' && rooms.some((r) => anchorIn(p, r)))
          .map((p) => {
            const d = this.itemOf(p);
            const pic = d ? decorSize(d, p.turn, p.w, p.h) : { w: 30, h: 23 };
            return { id: 'meetboard', r: [p.x, p.y - pic.h, pic.w, pic.h] as A.Rect };
          })
      : [];
  }
  /** Which built meeting room (zone) a room label names: its label shows a red lock while that room is locked. */
  private meetLabels = new Map<[number, number, string], string>();
  /** The plates over the doors of private rooms (vacant, open or locked). */
  private plates: Plate[] = [];
  /** Where each plate was drawn last frame, in canvas px (for taps). */
  private plateBoxes: { room: number; x: number; y: number; w: number; h: number }[] = [];
  /** What each person plays now (uid → the tag text and the table), drawn over their head; the boxes are where the tags were drawn. */
  private playing = new Map<string, { text: string; table: string }>();
  private gameTagBoxes: { table: string; x: number; y: number; w: number; h: number }[] = [];
  /** A locked room I just walked into the door of (to knock on), or null. */
  readonly bump = signal<number | null>(null);
  /** I just walked into the door of a locked meeting room, or asked to come in (to knock on): its zone, else null. */
  readonly meetBump = signal<string | null>(null);
  private bumpAt = { x: 0, y: 0 };
  readonly buildTool = signal<BuildTool>('hand');
  /** The กำแพง tool: erase instead of draw. */
  readonly wallErase = signal(false);
  /** The land brush (ADR 0049): how many tiles wide, and whether it erases. */
  readonly brushSize = signal<1 | 2 | 3>(1);
  readonly landErase = signal(false);
  /** Tiles painted (add) or marked for erasing (del) and not yet confirmed, as "x,y". */
  private paint = { add: new Set<string>(), del: new Set<string>() };
  /** How many tiles the current stroke set holds (the panel shows it). */
  readonly paintCount = signal(0);
  /** The room, land or corridor being drawn (nothing is sent until it is confirmed). */
  readonly ghost = signal<BuildGhost | null>(null);
  /** The ready-made room picked in the build panel (its ghost follows the pointer). */
  readonly prefabPick = signal<string | null>(null);
  /** The whole plan picked in the build panel: its ghost sits at the plan's own place on the map. */
  readonly planPick = signal<string | null>(null);
  /** Where the picked plan goes, in tiles from where it is drawn (a map v3 house puts it beside what it has; else 0, 0). */
  planShift = { dx: 0, dy: 0 };
  /** What the delete tool picked, waiting for a confirmation. */
  readonly delPick = signal<{
    kind: 'room' | 'corridor' | 'land';
    id: number;
    name: string;
    /** A plot that cannot go yet (nothing may stand on it; the rest must stay connected). */
    reason?: LayoutReason;
  } | null>(null);
  /** The room picked by the ปรับห้อง tool (its edge handles show). */
  readonly editSel = signal<number | null>(null);
  /** Name and styles typed in the panel for the selected room. */
  editStyle = { floor: 0, wall: 0, name: '' };
  /** Style of the next room or corridor (the build panel keeps these up to date). */
  buildStyle = { floor: 0, wall: 0, name: '' };
  private buildGesture: {
    pid: number;
    sx: number;
    sy: number;
    lx: number;
    ly: number;
    tile: { x: number; y: number };
    moved: boolean;
    /** edit: which edge is being dragged, and the room as it was; move: the room and where it was grabbed. */
    handle?: 'l' | 'r' | 't' | 'b';
    room?: number;
    base?: TileRect;
    /** The brush: the tile the last stamp was made on. */
    lastTile?: { x: number; y: number };
  } | null = null;
  private growCheckedAt = 0;
  private growClock = 0;
  private growSig = '';
  private placing: { d: DecorItem; turn: number; flip: boolean } | null = null;
  /** The placed piece being dragged: grab offset from its bottom-left corner, and its turn/flip. */
  private drag: {
    id: number;
    d: DecorItem;
    turn: number;
    flip: boolean;
    dx: number;
    dy: number;
    w?: number;
    h?: number;
  } | null = null;
  /** A stretch table being resized by a handle: the live size, with its top-left corner fixed (so the base line moves). */
  private sizing: {
    id: number;
    d: DecorItem;
    handle: 'se' | 'e' | 's';
    x: number;
    top: number;
    w: number;
    h: number;
    turn: number;
    flip: boolean;
  } | null = null;
  /** The live size shown in the toolbar while resizing. */
  readonly resizing = signal<{ w: number; h: number } | null>(null);
  /** Pointer (client px) while decorating: the ghost follows it even while the camera pans. */
  private ptr: { cx: number; cy: number } | null = null;
  private gesture: {
    kind: 'item' | 'pan' | 'resize' | 'box';
    id: number;
    pid: number;
    sx: number;
    sy: number;
    lx: number;
    ly: number;
    dx: number;
    dy: number;
    moved: boolean;
  } | null = null;
  /** Camera centre while decorating (the camera is free there; it follows us otherwise). */
  /** Free look: the camera stays where a drag left it (panCx/panCy) instead of following me, until กลับมาที่ฉัน or I walk. */
  private look = false;
  readonly looking = signal(false);
  /** A press on the floor that is a tap unless it moves past LOOK_SLOP (a tap walks or acts on release). */
  private lookPress: {
    pid: number;
    sx: number;
    sy: number;
    lx: number;
    ly: number;
    panning: boolean;
    e: PointerEvent;
    wx: number;
    wy: number;
  } | null = null;
  private panHeld = 0;
  private panCx = 0;
  private panCy = 0;
  /** What the HUD covers of the canvas, and when that was last read (reading it every frame would cost layout). */
  private hud = NO_INSETS;
  private hudAt = -HUD_READ_MS;
  /** The selected placed piece, and where the floating toolbar goes (client px: top centre of the piece). */
  readonly selected = signal<number | null>(null);
  /** The layer a piece is placed on from the catalog: in front of or behind its neighbours (null = by its base line). */
  readonly placeLayer = signal<'front' | 'back' | null>(null);
  readonly selBox = signal<{ x: number; y: number } | null>(null);
  /** Box selection (Shift + drag, or a long press then drag): the pieces taken, how many were left out, and the bar's spot. */
  readonly multi = signal<number[]>([]);
  readonly multiSkipped = signal(0);
  readonly withRugs = signal(false);
  readonly multiBox = signal<{ x: number; y: number } | null>(null);
  /** The dashed box being drawn (map px corners) and the last finished one (to take rugs along or not). */
  private boxDrag: { a: { x: number; y: number }; b: { x: number; y: number } } | null = null;
  private boxLast: Box | null = null;
  /** Dressing a desk: where the floating bar over the selected piece goes (client px). */
  readonly deskBox = signal<{ x: number; y: number } | null>(null);
  /** Build mode: the room a right-click (or long press) opened the menu for, and where (client px). */
  readonly roomMenu = signal<{ id: number; x: number; y: number } | null>(null);
  /** "ย้าย": the piece being carried on the pointer as a ghost until a click drops it (Esc puts it back). */
  private moveMode: { id: number; d: DecorItem; turn: number; flip: boolean; w?: number; h?: number } | null = null;
  readonly moving = signal<{ id: number; turns: boolean } | null>(null);
  private moveTap: { pid: number; sx: number; sy: number; moved: boolean; touch: boolean } | null = null;
  /** A copy was just sent: select it when it arrives. */
  private wantSel: { item: string; x: number; y: number; until: number } | null = null;
  private pressTimer = 0;
  /** I have been placed at the house's entrance (its first welcome came), if I had not walked off before it. */
  private arrived = false;
  private spawnedAt = { ...A.MAP.spawn };
  /** Where a person lies down on each futon (feet of the picture's middle), and lit lamps' light. */
  private beds: { x: number; y: number; flip: boolean; p: PlacedDecor; d: DecorItem }[] = [];
  /** The house's tables by id, for the live boards and the "กำลังเล่น" tags over the board-game sets. */
  private setTables = new Map<string, TableSummary>();
  /** The board-game set I stand next to (its card opened when I walked up; not again until I leave). */
  private nearSet: number | null = null;
  /** Eating at the fruit basket or asleep on a futon; ends as soon as you move. */
  readonly activity = signal<Activity | null>(null);
  private activityAt: { x: number; y: number } | null = null;
  private lamps: A.Light[] = [];
  /** The glow of the charcoal stove's fire (night only), wherever the stove stands. */
  private fires: A.Light[] = [];
  readonly powerSave = signal(storeGet<boolean>('tw-power-save', false) === true);
  private frames = new FrameBudget(this.powerSave.peek());
  private paintedLast = false;
  private lastPaint = 0;
  /** The map rectangle painted last (map px), whether the camera was still gliding then, and the idle bookkeeping (see idleDue). */
  private view: View = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private camBusy = true;
  /** The dog in the picture painted last hops, eats or trots after someone. */
  private dogMoves = false;
  private idleSig: unknown[] = [];
  private idleTr: unknown[] = [];
  private idleFrames = '';
  private busyUntil = 0;
  /** When the last key, pointer or touch input arrived (see IDLE_AFTER_MS). */
  private lastInput = 0;
  /** The frame loop, the timer an idle loop sleeps on, and whether this frame was asked for straight from the one before. */
  private tick: ((now: number) => void) | null = null;
  private nap = 0;
  private direct = false;
  /** When the frame after a sleep was asked for. */
  private askedAt = 0;
  /** A full-screen view is over the map (see setCovered), and a frame that must be painted whatever the idle rules say. */
  private covered = false;
  private mustPaint = false;
  /** Frames that were due but not painted under that view: the camera glides a step per painted frame, and makes these up. */
  private coverSkips = 0;
  /** When the full pose sheets nobody poses with were last let go (see A.lzTrim). */
  private trimAt = 0;
  /** The canvas's place on the page, read once per painted frame (every test hook and floating bar uses it). */
  private box: DOMRect | null = null;
  /** The last value written to each test hook (data-* on the canvas), so one that did not change costs a lookup, not a DOM read. */
  private hooked: Record<string, string> = {};
  /** What the hooks that are costly to work out were made from last time: they are made again only when one of these changes. */
  private hookedView = [0, 0, 0, 0, 0, 0];
  private hookedMe = [Number.NaN, Number.NaN];
  private hookedDesks: unknown = null;
  private hookedScreen: unknown[] = [];
  private cleanup: (() => void)[] = [];

  constructor(
    private cv: HTMLCanvasElement,
    private c: Ctx,
  ) {
    void import('./usable').then(
      (m) => {
        this.usable = m;
      },
      // a newer build replaced the file under this open tab: the map works without it, and a fresh page is offered
      markStale,
    );
    this.zoomLevel.value = matchMedia('(max-width: 640px)').matches ? 2 : 2.5;
    this.videoHost = document.createElement('div');
    this.videoHost.className = 'rtc-video';
    document.body.append(this.videoHost);
    const observer = new ResizeObserver(([entry]) => {
      if (
        this.display !== 'map' ||
        !this.tick ||
        document.hidden ||
        this.covered ||
        !entry ||
        !this.resize(entry.contentRect)
      )
        return;
      // An idle loop may have skipped this frame. Repaint the cleared canvas before the
      // browser presents it and keep this extra render out of the regular frame cost estimate.
      this.direct = false;
      this.lastPaint = performance.now();
      this.render(this.lastPaint);
    });
    observer.observe(cv);
    this.cleanup.push(() => observer.disconnect());
    this.bindInput();
    c.house.onWelcome = () => {
      // the house's map (it is already current from the page, but a house that answers differently wins), and the first time in,
      // standing at its entrance: later welcomes (the connection came back) leave me where I am
      // (out in an area I stay on its map)
      if (!c.house.area.peek()) A.useMap(c.house.map.value, c.house.layout.value.fuse);
      if (!this.arrived) {
        this.arrived = true;
        if (this.self.x === this.spawnedAt.x && this.self.y === this.spawnedAt.y)
          Object.assign(this.self, entranceOf(c.house.layout.value));
      }
      this.lastSig = '';
      this.lastState = '';
      this.pushState();
    };
    // as soon as the house says so, not with the next frame: whatever it says next is about the new map
    this.cleanup.push(c.house.area.subscribe(() => this.arrive()));
    c.house.onThrow = (from, to, item) => this.launch(item, from, to === c.house.sid.value ? 0 : to);
    c.house.onFightHit = (from, to, item, dmg) => this.fightJolt(from, to, dmg, item);
    c.house.fightHitDelay = (from, to, item) => this.fightHitDelay(from, to, item);
    c.house.onFightSwing = (from, item) => this.fightSwing(from, isFightItem(item) ? item : 'hand');
    // anything the house says may change the picture (someone walks, sits, talks): an idle loop looks at once
    c.house.onTraffic = () => this.wake();
  }

  start() {
    // A hidden tab gets no animation frames, so the voice pass would freeze with the list of people allowed to call
    // in: a friend whose link drops (or who reconnects) could not call back until I return. Keep it going on a timer.
    this.hiddenVoice = window.setInterval(() => {
      if (document.hidden) {
        this.sync(performance.now(), false);
        this.voice();
      }
    }, 1000);
    // The live tiles are drawn from hidden <video> elements; a hidden tab draws nothing, so let them rest (their decode and
    // compositing cost real CPU) and start again when the tab comes back. Voice uses its own audio elements.
    const rest = () => {
      // Time in the background says nothing about how long a frame takes to paint.
      this.direct = false;
      for (const v of this.videos.values()) {
        if (document.hidden) v.pause();
        else void v.play().catch(() => undefined);
      }
      if (!document.hidden && !this.covered) this.resumeMap();
    };
    document.addEventListener('visibilitychange', rest);
    this.cleanup.push(() => document.removeEventListener('visibilitychange', rest));
    const touched = (e: Event) => {
      // a key, wheel or touch meant for a text box or a panel (typing, scrolling the chat) leaves the idle map as it is
      if (aimedAwayFromMap(e.target)) return;
      this.lastInput = performance.now();
      // (under a full-screen view the input is for that view: the map's loop keeps its slow pace)
      if (!this.covered) this.wake();
    };
    const inputs = ['keydown', 'keyup', 'pointerdown', 'pointermove', 'wheel', 'touchstart', 'touchmove'] as const;
    for (const t of inputs) window.addEventListener(t, touched, { capture: true, passive: true });
    this.cleanup.push(() => {
      for (const t of inputs) window.removeEventListener(t, touched, { capture: true });
    });
    const loop = (now: number) => {
      this.raf = 0;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      // Chrome hands a frame asked for in the middle of a screen frame it had nothing to do in over at once, stamped with that
      // screen frame's start: such a frame's time is in the past when it runs (other browsers wait for the next screen frame)
      const handed = this.askedAt > 0 && now < this.askedAt - 1;
      this.askedAt = 0;
      if (this.direct) this.frames.observe(now - this.last, this.paintedLast);
      // (an idle loop steps less often than the screen: after a sleep the doors' clocks get the time that really went by)
      const ms = this.direct ? dt * 1000 : Math.min(100, now - this.last);
      this.last = now;
      this.update(dt, ms, now);
      // The directory needs presence, doors and voice, but no map frames. Sleeping between
      // passes also avoids a frame-rate loop when a remote avatar is continuously moving.
      if (this.display === 'simple') {
        this.paintedLast = false;
        this.direct = false;
        this.nap = window.setTimeout(() => this.wake(), 90);
        return;
      }
      const every = this.frames.paintGap;
      const idle = this.idleGap(now);
      let paint = now - this.lastPaint >= Math.max(every, idle);
      // Moving avatars must remain animated even if the frame budget limits their rate.
      if (this.display === 'map' && paint && idle > 0 && !this.idleDue(now)) paint = false;
      // under a full-screen view: now and then only
      const hidden = paint && this.covered && !this.mustPaint && now - this.lastPaint < COVERED_GAP_MS;
      if (hidden) {
        paint = false;
        this.coverSkips++;
      }
      if (this.mustPaint) paint = true;
      if (document.hidden || (this.display === 'office' && this.covered)) paint = false;
      this.mustPaint = false;
      this.paintedLast = paint;
      if (paint) {
        this.lastPaint = now;
        if (this.display === 'office') this.office?.draw(now, this.frames.pixelRatioCap);
        else this.render(now);
      } else if (this.display === 'map' && (every > 0 || hidden) && AUTOMATED) {
        // (an idle skip changed nothing the hooks show)
        this.box = this.cv.getBoundingClientRect();
        this.markView(this.ox, this.oy);
      }
      // test hook: whether this frame painted (on a skipped one data-view still shows the last painted view)
      if (AUTOMATED) this.hook('painted', paint ? '1' : '0');
      // The next frame. While anything is going on, and after a painted frame (the wait until the next one is what times the
      // paint, and a paint that is due every other frame stays on its beat), it is the next one the screen shows. An idle
      // scene that had nothing to paint has nothing to work out on most screen frames (60 to 120 a second) either: its loop
      // sleeps on a timer and asks, half a screen frame ahead, for the first frame after the idle gap. A key, the pointer,
      // a touch or a message from the house ends the sleep at once (see wake).
      let sleep = 0;
      if (!paint && idle > 0) {
        sleep = this.frames.sleepUntil(now, handed, idle, now - this.lastPaint) - performance.now();
      }
      if (sleep < 2) {
        this.direct = true;
        this.raf = requestAnimationFrame(loop);
      } else {
        this.direct = false;
        this.nap = window.setTimeout(() => {
          this.nap = 0;
          this.askedAt = performance.now();
          this.raf = requestAnimationFrame(loop);
        }, sleep);
      }
    };
    this.tick = loop;
    this.raf = requestAnimationFrame(loop);
  }

  /** An idle loop that sleeps runs its next frame right away: something just happened (input, a throw, the map came back into view). */
  private wake() {
    if (!this.nap || !this.tick) return;
    clearTimeout(this.nap);
    this.nap = 0;
    this.direct = false;
    this.askedAt = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  /**
   * A full-screen view covers the map (a game table, the online meeting, the house call's big view): walking, hearing and
   * the doors go on, the map is painted only once a second, and it is painted at once when the view goes away.
   */
  setCovered(on: boolean) {
    if (this.covered === on) return;
    this.covered = on;
    this.hook('covered', on ? '1' : '0');
    if (!on && !document.hidden) this.resumeMap();
  }

  setPowerSave(enabled: boolean) {
    if (enabled === this.powerSave.peek()) return;
    this.frames.saving = enabled;
    this.powerSave.value = enabled;
    storeSet('tw-power-save', enabled);
    if (!document.hidden && !this.covered) this.resumeMap();
  }

  /** Apply a rotation or pixel ratio change deferred while the map was out of sight. */
  private resumeMap() {
    this.mustPaint = true;
    this.wake();
  }

  /** Write a test hook (data-* on the canvas) when its value changed. */
  private hook(name: string, v: string) {
    if (this.hooked[name] === v) return;
    this.hooked[name] = v;
    this.cv.dataset[name] = v;
  }

  /** Minimum ms between two painted frames right now: 0 while anything is going on, else the idle cap (see IDLE_AFTER_MS). */
  private idleGap(now: number): number {
    if (
      (!this.covered && now - this.lastInput < IDLE_AFTER_MS) ||
      this.keys.size ||
      this.stick.x ||
      this.stick.y ||
      this.self.moving ||
      (this.display === 'map' && this.zoomLevel.value !== this.zoomTo) ||
      this.flying.length ||
      this.fightMoving(now) ||
      this.drag ||
      this.sizing ||
      this.carry ||
      this.target
    )
      return 0;
    // (a friend who walks out of sight changes nothing on the map: who hears whom and the doors go by where they say they are)
    for (const e of this.c.house.ents.values())
      if (e.moving && this.onMyMap(e) && (this.display !== 'map' || this.inSight(e))) return 0;
    return this.frames.idleGap(document.hasFocus(), this.covered);
  }

  /** Could the map painted last show anything of this person? */
  private inSight(e: Ent): boolean {
    if (!this.onMyFloor(e)) return false;
    if (personInView(e, this.view, this.S, this.carriedHeight(e))) return true;
    // (a car is larger than the person in it)
    for (const c of this.c.house.cars.value.values()) if (c.seats.includes(e.sid)) return true;
    return false;
  }

  /**
   * While idle: whether a painted frame would differ from the last one. Yes when a state the picture shows changed (read from a
   * cheap signature), for a few seconds after such a change (doors, poses and bubbles play out), while anything that moves
   * continuously is in view, when a stepwise animation in view (a fan, the dog, a phone, people's idle sway) is on a new frame,
   * or at the latest every IDLE_MAX_GAP_MS. People and doors out of sight do not count (see idle-view.ts).
   */
  private idleDue(now: number): boolean {
    const me = this.self;
    const house = this.c.house;
    // what the picture shows as it is (a change repaints once) ...
    const sig: unknown[] = [
      this.cv.width,
      this.cv.height,
      this.S,
      mode.value,
      this.decor,
      this.decor.length,
      this.decorImg,
      this.plots.length,
      this.lamps.length,
      this.plates,
      this.zone.value,
      house.fightMe.value,
      house.desks.value,
      house.life?.value,
      house.office?.value,
      house.social?.value,
      house.groups.value,
      house.meet.value,
      house.meets.value,
      house.cars.value,
      house.deskNotes.value,
      this.nearby.value,
      this.c.mesh.speaking.value,
      this.c.mesh.remote.value,
      this.c.media.mic.value,
      this.c.media.cam.value,
      this.c.media.loud.value,
      this.playing,
      this.setTables,
      this.c.status(),
      this.c.label(),
      this.c.marks?.()?.speaker,
      this.c.marks?.()?.hands.size,
      this.ghost.value,
      this.editSel.value,
      this.camBusy,
    ];
    // ... and what then plays out over a while (a door swinging, a pose's outro, a bubble running out): the cap holds for a few seconds
    const tr: unknown[] = [
      this.doors.length,
      this.pose.value,
      this.activity.value,
      me.x,
      me.y,
      me.dir,
      me.sit,
      dndOn(),
      me.say,
      !!me.say && me.say.until > now,
    ];
    for (const d of this.doors) if (doorInView(d, this.view)) tr.push(Math.floor(d.f));
    for (const e of house.ents.values()) {
      // (the area: the signs at the doors say how many are behind them)
      sig.push(e.sid, e.mic, e.cam, e.status, e.label, e.name, dndActive(e.dnd, Date.now()) > 0, e.fight);
      sig.push(areaOfZone(e.zone));
      if (!this.inSight(e)) continue;
      tr.push(
        e.sid,
        e.x,
        e.y,
        e.dir,
        e.sit,
        displayPose(e),
        (e as { carry?: string }).carry,
        (e as { hold?: string }).hold,
        e.say,
        !!e.say && e.say.until > now,
        e.emote,
      );
    }
    const differs = (x: unknown[], y: unknown[]) => x.length !== y.length || x.some((v, i) => v !== y[i]);
    if (differs(tr, this.idleTr)) {
      this.idleTr = tr;
      this.busyUntil = now + IDLE_SETTLE_MS;
    }
    const changed = differs(sig, this.idleSig);
    if (changed) {
      this.idleSig = sig;
      return true;
    }
    if (now < this.busyUntil || now - this.lastPaint >= IDLE_MAX_GAP_MS || this.animatingInView(now)) return true;
    // stepwise animations: a new frame of any of them is a change
    const frames = this.idleFramesKey(now);
    if (frames !== this.idleFrames) {
      this.idleFrames = frames;
      return true;
    }
    return false;
  }

  /** Whether anything that changes continuously (not in steps a frame key can tell) is, or may be, in view. */
  private animatingInView(now: number): boolean {
    const house = this.c.house;
    const me = this.self;
    if (
      this.camBusy ||
      this.decorMode ||
      this.buildMode ||
      this.deskEdit.value !== null ||
      this.placing ||
      this.carry ||
      this.drag ||
      this.sizing ||
      this.dogMoves
    )
      return true;
    const v = this.view;
    const moves = (pose: '' | Pose) => pose !== '' && poseStep(pose, 0) === null;
    // the TV while it shows a moving picture (its idle screen changes in steps: see idleFramesKey)
    if (this.tvInView() && A.tvKey(now) === null) return true;
    const speaker = this.c.marks?.()?.speaker;
    const lies = (e: { x: number; y: number; sit: boolean }) => {
      if (!e.sit) return false;
      const x = Math.round(e.x);
      const y = Math.round(e.y);
      return (
        (!!A.MAP.hammock && Math.abs(x - HAMMOCK.x) <= 2 && Math.abs(y - HAMMOCK.y) <= 2) ||
        this.beds.some((b) => Math.abs(x - b.x) <= 2 && Math.abs(y - b.y) <= 2)
      );
    };
    if (lies(me) || moves(this.pose.value) || speaker === this.c.me.uid || (me.emote && me.emote.until > now))
      return true;
    for (const e of house.ents.values()) {
      const pose = displayPose(e);
      const busy =
        lies(e) ||
        moves(pose) ||
        (e as { carry?: string }).carry ||
        (e.emote && e.emote.until > now) ||
        (speaker && e.uid === speaker);
      if (busy && this.inSight(e)) return true;
    }
    if (this.level) return false;
    for (const { p } of this.index().stoves) {
      // (the steam rises to 48 px above its base, up to 13 px right of the stove's corner)
      if (p.x + 16 >= v.x0 && p.x <= v.x1 && p.y >= v.y0 && p.y - 52 <= v.y1) return true;
    }
    // at night the glow of a stove's fire flickers, a little wider than the stove; every other light is still
    return mode.value === 'night' && this.fires.some((l) => lightInView(l, v));
  }

  /** Is the TV's screen in the view painted last? (Only a first house has the TV: not a v3 house, and not the other floors.) */
  private tvInView(): boolean {
    const v = this.view;
    return A.MAP.base && !this.level && v.x1 >= 495 + A.TVX && v.x0 <= 560 + A.TVX && v.y1 >= 44 && v.y0 <= 90;
  }

  /** The view of an animated piece now: a swing keeps still until someone sits on it. */
  private frameOf(d: DecorItem, x: number, base: number, now: number): number {
    if (!d.swing) return decorFrame(d, now);
    const w = decorPic(d, 0).w;
    const on = (e: { x: number; y: number; sit?: boolean }) =>
      !!e.sit && e.x >= x - 2 && e.x <= x + w + 2 && e.y <= base + 2 && e.y >= base - 40;
    return on(this.self) || this.around().some(on) ? decorFrame(d, now) : 0;
  }

  /** The frame of every stepwise animation that is (or may be) in view, as one string. */
  private idleFramesKey(now: number): string {
    const v = this.view;
    // people's idle sway (a new picture every 300 ms)
    let k = String(Math.floor(now / 300) % 6);
    if (113 + 22 >= v.x0 && 113 <= v.x1 && 221 >= v.y0 && 209 <= v.y1) k += `d${Math.floor(now / 900) % 2}`;
    // the TV's idle screen: a scan line that moves a row every 70 ms, and a few slow dots on the same beat
    if (this.tvInView()) k += `t${A.tvKey(now)}`;
    // a phone or a book in someone's hands
    const step = (who: object, pose: '' | Pose, still: boolean) => {
      const held = pose && this.poseTracker.see(who, pose, now, still);
      if (held) k += `p${poseStep(held.pose, held.elapsed)}`;
    };
    step(this.self, this.pose.value, !this.self.moving);
    for (const e of this.c.house.ents.values()) if (e.pose && this.inSight(e)) step(e, displayPose(e), !e.moving);
    for (const { p, d, w, h } of this.index().anim) {
      if (p.x + w >= v.x0 && p.x <= v.x1 && p.y >= v.y0 && p.y - h <= v.y1) k += `f${this.frameOf(d, p.x, p.y, now)}`;
    }
    return k;
  }

  /** Send my state right now (the frame loop does not run while the tab is hidden). */
  pushState() {
    this.sync(performance.now(), true);
    this.voice();
  }

  stop() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.nap);
    this.nap = 0;
    this.tick = null;
    clearInterval(this.hiddenVoice);
    for (const f of this.cleanup) f();
    this.videoHost.remove();
  }

  /** One step in or out (buttons, + and -): glides there. */
  zoom(delta: number) {
    if (this.office) return this.office.zoom(delta);
    // steps are a share of the current zoom, so one step feels the same zoomed in or far out
    this.zoomGlide(this.zoomTo * (delta > 0 ? 1.25 : 0.8));
  }

  /**
   * Glide toward a zoom. It stays wherever the wheel or pinch leaves it: snapping to a "crisp" level
   * afterwards jumped a long way when zoomed far out (1× → 2× is a whole step there).
   */
  private zoomGlide(to: number) {
    this.zoomTo = clamp(to, ZOOM_MIN, ZOOM_MAX);
  }

  /** The nearest zoom that maps one map pixel to a whole number of screen pixels. */
  private crisp(z: number): number {
    const step = 1 / this.dpr;
    return clamp(Math.round(z / step) * step, ZOOM_MIN, ZOOM_MAX);
  }

  /** Where my character is on the page (client px, the middle of the body), or null before the first paint. */
  selfScreen(): { x: number; y: number } | null {
    if (!this.dpr || !this.S) return null;
    const r = this.cv.getBoundingClientRect();
    return {
      x: r.left + (this.self.x * this.S - this.ox) / this.dpr,
      y: r.top + ((this.self.y - 10) * this.S - this.oy) / this.dpr,
    };
  }

  /** Where somebody's head is on the flat map, as parts of its width and height (null: not here, or in 3D). */
  placeOf(sid: number): { x: number; y: number } | null {
    const { house } = this.c;
    const peer = house.ents.get(sid);
    const who = sid === house.sid.peek() ? this.self : peer && this.onMyMap(peer) ? peer : undefined;
    if (!who || !this.S || this.office) return null;
    return {
      x: (who.x * this.S - this.ox) / this.cv.width,
      y: ((who.y - 22) * this.S - this.oy) / this.cv.height,
    };
  }

  /** กลับมาที่ตัวฉัน: the camera glides back to me and zooms in close. */
  recenter() {
    if (this.office) return this.office.recenter();
    this.endLook();
    // where the view is now, so that it glides from here while the zoom grows
    if (this.S)
      this.locateFrom = { x: this.camX + this.cv.width / this.S / 2, y: this.camY + this.cv.height / this.S / 2 };
    // while decorating or building the camera is free: move it, without leaving the mode
    this.panCx = this.self.x;
    this.panCy = this.self.y - 12;
    this.zoomGlide(ZOOM_MAX);
    this.wake();
  }

  private locateFrom: { x: number; y: number } | null = null;
  /** What is left of that glide: how far the view's centre still is from where it belongs (map px). */
  private locateOff: { x: number; y: number } | null = null;

  /**
   * Step straight into a room (the room list in the side panel): the free spot nearest its middle.
   * False when we may not go in (the whisper room locked by someone else) or nowhere is free.
   */
  goToZone(id: string): boolean {
    if (this.level) this.visitLevel(null);
    const r: A.Rect | undefined =
      A.ZONES.find((z) => z.id === id)?.r ??
      this.geoZones.get(id)?.r ??
      (id === 'yard'
        ? A.MAP.fused || !A.MAP.base
          ? undefined
          : [300, 370, 90, 40]
        : id === 'under'
          ? (A.MAP.under ?? undefined)
          : undefined);
    if (!r) return false;
    const lockedByOther = [...this.c.house.ents.values()].some((e) => e.zone === 'whisper' && e.lock);
    if (id === 'whisper' && lockedByOther && this.zone.value.id !== 'whisper') return false;
    if (this.isMeetZone(id) && !this.mayEnterMeet(id)) return false;
    const [x0, y0, w, h] = r;
    const cx = x0 + w / 2;
    const cy = y0 + h / 2;
    const best = nearestGrid(
      { x: cx, y: cy },
      [6 - w / 2, 4 - h / 2, w / 2 - 6, h / 2 - 2],
      2,
      () => this.searchFloor(),
      (x, y) => !this.hits(x, y) && this.zoneAt(x, y).id === id,
    );
    if (!best) return false;
    Object.assign(this.self, { x: best.x, y: best.y, dir: 'down', sit: false, moving: false });
    this.target = null;
    this.first = true; // the camera jumps along instead of sliding across the map
    return true;
  }

  /** Someone else sits (or is heading to sit) right here. */
  private takenBy(x: number, y: number): boolean {
    return this.around().some((e) => e.sit && Math.abs(e.tx - x) < 4 && Math.abs(e.ty - y) < 4);
  }

  /** Jump to the free spot nearest (x, y): a double click on the floor. False when there is none close by. */
  private warpTo(x: number, y: number): boolean {
    const lockedByOther = [...this.c.house.ents.values()].some((e) => e.zone === 'whisper' && e.lock);
    const best = nearestGrid(
      { x, y },
      [-16, -16, 16, 16],
      2,
      () => this.searchFloor(),
      (px, py) => {
        if (this.hits(px, py)) return false;
        const there = this.zoneAt(px, py).id;
        if (lockedByOther && this.zone.value.id !== 'whisper' && there === 'whisper') return false;
        return !this.isMeetZone(there) || this.mayEnterMeet(there);
      },
    );
    if (!best) return false;
    Object.assign(this.self, { x: best.x, y: best.y, sit: false, moving: false });
    this.target = null;
    return true;
  }

  /** Walk to (and sit at) a spot, e.g. the mat when joining a table. */
  sitAt(x: number, y: number, dir: Dir) {
    Object.assign(this.self, { x, y, dir, sit: true, moving: false });
    this.target = null;
  }

  stand() {
    this.self.sit = false;
  }

  /** Is this zone a meeting room: the built-in one, or a built room placed from the ห้องประชุม ready-made room? */
  isMeetZone(zone: string): boolean {
    return zone === 'meet' || isMeetRoomZone(this.layout, zone);
  }

  /**
   * The chairs at a meeting room's table: x, y and the way the sitter faces. The built-in room has its drawn ones; a built
   * room's are its office chairs (any seat when it has none), in reading order.
   */
  private meetSeats(zone: string): [number, number, Dir][] {
    if (zone === 'meet') return A.MEET_SEATS;
    const room = this.layout.rooms.find((r) => roomZone(r.id) === zone);
    if (!room) return [];
    const fit = (x: number, y: number) => anchorIn({ x, y }, room);
    const seats: { chair: boolean; x: number; y: number; dir: Dir }[] = [];
    for (const p of this.decor) {
      const d = this.itemOf(p);
      if (!d || decorUse(d) !== 'sit' || !fit(p.x, p.y)) continue;
      const pose = seatPose(p, decorPic(d, p.turn), decorFacing(d, p.turn ?? 0, !!p.flip));
      seats.push({ chair: isOfficeChair(p.item), x: pose.x, y: pose.y, dir: pose.dir });
    }
    const chairs = seats.filter((q) => q.chair);
    return (chairs.length ? chairs : seats)
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map((q): [number, number, Dir] => [q.x, q.y, q.dir]);
  }

  /** Sit on a free chair at a meeting table (or keep the one we sit on). False when every chair is taken. */
  sitAtMeeting(zone = 'meet'): boolean {
    const me = this.self;
    const near = (p: { x: number; y: number }, x: number, y: number) => Math.abs(p.x - x) < 4 && Math.abs(p.y - y) < 4;
    const seats = this.meetSeats(zone);
    const mine = seats.find(([x, y]) => near(me, x, y));
    if (mine) {
      this.sitAt(mine[0], mine[1], mine[2]);
      return true;
    }
    const others = this.around().map((e) => ({ x: e.tx, y: e.ty }));
    const free = seats.find(([x, y]) => !others.some((o) => near(o, x, y)));
    if (free) {
      this.sitAt(free[0], free[1], free[2]);
      return true;
    }
    // every chair is taken: stand inside by the door
    if (zone === 'meet') Object.assign(me, { x: 760, y: 300, dir: 'up', sit: false, moving: false });
    else {
      const r = this.geoZones.get(zone)?.r;
      if (r && this.zone.value.id !== zone)
        Object.assign(me, { x: r[0] + r[2] / 2, y: r[1] + r[3] - 8, dir: 'up', sit: false, moving: false });
      else Object.assign(me, { sit: false, moving: false });
    }
    this.target = null;
    return false;
  }

  /**
   * Two people may pick the same free chair at the same moment (each browser chooses on its own). The one who
   * came into the house later (higher session id) moves to another free chair.
   */
  private keepOwnChair(zone: string) {
    const me = this.self;
    if (!me.sit) return;
    const near = (p: { x: number; y: number }, x: number, y: number) => Math.abs(p.x - x) < 4 && Math.abs(p.y - y) < 4;
    const seats = this.meetSeats(zone);
    const mine = seats.find(([x, y]) => near(me, x, y));
    if (!mine) return;
    const mySid = this.c.house.sid.value;
    const others = this.around();
    if (!others.some((e) => e.sid < mySid && near({ x: e.tx, y: e.ty }, mine[0], mine[1]))) return;
    const free = seats.find(([x, y]) => !others.some((e) => near({ x: e.tx, y: e.ty }, x, y)) && !near(me, x, y));
    if (free) this.sitAt(free[0], free[1], free[2]);
  }

  /** Step out of a meeting room through its door. */
  leaveMeeting(zone = 'meet') {
    if (zone !== 'meet') this.stepOutOf(zone);
    else {
      const [x, y] = A.MEET_EXIT;
      Object.assign(this.self, { x, y, dir: 'left', sit: false, moving: false });
      this.target = null;
    }
    // Apply any media decision synchronously, before the next voice pass or movement.
    this.updateZone();
  }

  /** Stand just outside a built room's door (the first door that leads out; else the nearest free spot outside it). */
  private stepOutOf(zone: string) {
    const id = Number(zone.slice(2));
    const door = this.geo.doors.find((o) => o.room === id && !o.inner);
    const step = door ? { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[door.side] : [0, 0];
    const ax = door ? (door.x + door.w / 2) * TILE + step[0]! * 24 : this.self.x;
    const ay = door ? (door.y + door.h / 2) * TILE + step[1]! * 24 : this.self.y;
    const best = this.outsideZone(ax, ay, zone);
    if (best) Object.assign(this.self, { x: best.x, y: best.y, sit: false, moving: false });
    this.target = null;
  }

  /**
   * May I step into a meeting room now? Unless it is locked: yes. Locked: only from inside, with a pass (let in after
   * a knock, or back after my connection dropped), or when I am already in it on another tab. The house checks too.
   */
  mayEnterMeet(zone = 'meet'): boolean {
    if (!this.c.house.viewOf(zone)?.locked || this.zone.value.id === zone || this.c.house.hasMeetPass(zone))
      return true;
    const uid = this.c.me.uid;
    return [...this.c.house.ents.values()].some((e) => e.uid === uid && e.zone === zone);
  }

  /** The house sent me back out of a locked meeting room: stand outside its door and offer to knock. */
  pushOutOfMeeting(zone = 'meet') {
    this.leaveMeeting(zone);
    this.sync(performance.now(), true);
    this.offerMeetKnock(zone);
  }

  /** Show the "ห้องประชุมล็อกอยู่ · เคาะประตู" card for this meeting room until I walk away from here (null: put it away). */
  offerMeetKnock(zone: string | null) {
    this.bumpAt = { x: this.self.x, y: this.self.y };
    this.meetBump.value = zone;
  }

  say(text: string) {
    this.self.say = { text, until: performance.now() + 4000 };
  }

  emote(e: Emote) {
    this.self.emote = { e, until: performance.now() + 2600 };
  }

  /** How far (map px) the piece someone carries over their head reaches above the usual tag height. */
  private carriedHeight(e: object): number {
    const id =
      e === this.self ? (this.carry?.phase === 'hold' ? this.carry.d.id : '') : ((e as { carry?: string }).carry ?? '');
    const d = id ? DECOR_BY_ID.get(id) : undefined;
    if (!d) return 0;
    const pic = decorPic(d, 0);
    const h = carryMode(pic.w, pic.h) === 'box' ? BOX.length : pic.h;
    return Math.max(0, h - 1);
  }

  /** In the decorate mode (E picks pieces up there instead of opening the spot I stand at). */
  get decorating(): boolean {
    return this.decorMode;
  }

  /** Hold a pose until I walk (choosing the same one again, or null, puts it away). */
  setPose(p: Pose | null) {
    this.autoPhone = false;
    if (!p || this.pose.value === p) {
      this.pose.value = '';
      return;
    }
    const me = this.self;
    // only the phone, the book, fishing and sleeping go with sitting; the other poses are done standing
    if (me.sit && p !== 'phone' && p !== 'read' && p !== 'sleep' && p !== 'fish') me.sit = false;
    if (me.sit && p === 'sleep' && !this.bedAt(me.x, me.y)) me.sit = false;
    this.target = null;
    this.pose.value = p;
    if (FARM_POSES.has(p)) {
      // the hands are busy: put what I hold away (it comes back after the pose, if its time is not up) and never turn my back
      if (this.holding.value) {
        this.heldBack = { id: this.holding.value, until: this.holdUntil };
        this.hold('');
      }
      if (me.dir === 'up' && !me.sit) me.dir = 'down';
    }
  }

  private bedAt(x: number, y: number) {
    return this.beds.find((b) => Math.abs(x - b.x) <= 2 && Math.abs(y - b.y) <= 2);
  }

  /** Seconds between two desk phone breaks: 3 to 6 minutes (the tests shorten it with window.__deskPhoneMs). */
  private deskPhoneGap(): number {
    const w = window as unknown as { __deskPhoneMs?: [number, number] };
    const [lo, hi] = w.__deskPhoneMs ?? [180_000, 360_000];
    return lo + Math.random() * (hi - lo);
  }

  /** Every frame: the desk phone break and the piece I carry. */
  private tickPose(now: number) {
    const me = this.self;
    if (!me.sit) this.deskSeat = false;
    if (!this.deskSeat) {
      this.nextDeskPhone = 0;
      if (this.autoPhone) {
        this.autoPhone = false;
        this.pose.value = '';
      }
    } else if (this.autoPhone) {
      if (now >= this.deskPhoneUntil) {
        this.autoPhone = false;
        this.pose.value = '';
        this.nextDeskPhone = now + this.deskPhoneGap();
      }
    } else {
      if (!this.nextDeskPhone) this.nextDeskPhone = now + this.deskPhoneGap();
      if (now >= this.nextDeskPhone) {
        // busy with another pose, or talking: a bit later
        if (this.pose.value || this.c.media.mic.value) this.nextDeskPhone = now + 20_000;
        else {
          this.autoPhone = true;
          this.pose.value = 'phone';
          this.deskPhoneUntil = now + 3 * POSE_DEFS.phone.ms + 6000;
        }
      }
    }
    this.tickCarry(now);
    this.markPose(now);
  }

  private tickCarry(now: number) {
    const c = this.carry;
    if (!c) return;
    const dt = now - c.t0;
    const ms = POSE_DEFS.carry.ms;
    if (c.phase === 'pick' && dt >= POSE_DEFS.carry.intro.length * ms) {
      c.phase = 'hold';
      c.t0 = now;
      this.carrying.value = c.d.id;
    } else if (c.phase === 'put') {
      if (dt >= 2 * ms && !c.sent && c.spot) {
        c.sent = true;
        const { x, y } = c.spot;
        this.c.house.send({
          t: 'decor.move',
          id: c.piece.id,
          x,
          y,
          ...(c.turn ? { turn: c.turn } : {}),
          ...(c.flip ? { flip: c.flip } : {}),
        });
        // it shows there at once; the house's answer replaces the list
        this.decor = this.decor.map((q) => (q.id === c.piece.id ? { ...q, x, y, turn: c.turn, flip: c.flip } : q));
        this.markDecor();
      }
      if (dt >= POSE_DEFS.carry.outro.length * ms) {
        this.carry = null;
        this.pose.value = '';
      }
    }
    if (this.carry?.phase === 'hold') {
      this.panCx = this.self.x;
      this.panCy = this.self.y - 12;
    }
  }

  /** The piece being carried is not drawn on the floor (from when it leaves the ground until it is put down). */
  private carriedHidden(now: number): number | undefined {
    const c = this.carry;
    if (!c) return undefined;
    if (c.phase === 'hold') return c.piece.id;
    if (c.phase === 'pick') return now - c.t0 >= 3 * POSE_DEFS.carry.ms ? c.piece.id : undefined;
    return c.sent ? undefined : c.piece.id;
  }

  /** The placed piece I stand next to (within reach), for E to pick up: every piece but the ones that hang on a wall and the game sets. */
  private nearestPiece(): { p: PlacedDecor; d: DecorItem } | null {
    const me = this.self;
    let best: { p: PlacedDecor; d: DecorItem } | null = null;
    let bd = 1e9;
    for (const p of this.decor) {
      const d = this.itemOf(p);
      if (!d || d.kind === 'wall') continue;
      // a game set (board, spy, XO lawn, pok mat, dummy cot) or anything bound to a table is moved with the move button
      if (d.boardSet || d.gameSet || p.table) continue;
      const pic = decorSize(d, p.turn, p.w, p.h);
      const f = Math.min(6, pic.h);
      const dd = Math.hypot(me.x - (p.x + pic.w / 2), me.y - (p.y - f / 2));
      if (dd < pic.w / 2 + 18 && dd < bd) {
        bd = dd;
        best = { p, d };
      }
    }
    return best;
  }

  /** Decorate mode, E: pick up the piece next to me, or put the carried one down on its ghost. */
  private carryKey(now: number) {
    if (!this.decorMode || this.placing || this.drag) return;
    const c = this.carry;
    if (!c) {
      const near = this.nearestPiece();
      if (!near) {
        this.carryHint = { text: 'เดินไปยืนข้างของก่อน', until: now + 1600 };
        return;
      }
      this.carry = {
        piece: near.p,
        d: near.d,
        turn: near.p.turn ?? 0,
        flip: !!near.p.flip,
        phase: 'pick',
        t0: now,
      };
      this.selected.value = null;
      this.keys.clear();
      this.target = null;
      this.pose.value = 'carry';
      this.autoPhone = false;
      return;
    }
    if (c.phase !== 'hold') return;
    const gh = this.carryGhost();
    if (!gh) return;
    if (!gh.ok) {
      this.carryHint = { text: gh.reason, until: now + 1800 };
      return;
    }
    c.phase = 'put';
    c.t0 = now;
    c.spot = { x: gh.x, y: gh.y };
    this.carrying.value = '';
  }

  /** Where the carried piece would go: in front of me, as the piece itself (even when I carry a box), and whether it may. */
  private carryGhost(): { x: number; y: number; ok: boolean; reason: string; c: CarryState; d: DecorItem } | null {
    const c = this.carry;
    if (!c) return null;
    const me = this.self;
    const pic = decorSize(c.d, c.turn, c.piece.w, c.piece.h);
    const f = Math.min(6, pic.h);
    let x: number;
    let y: number;
    if (me.dir === 'right') {
      x = me.x + 8;
      y = me.y + 2;
    } else if (me.dir === 'left') {
      x = me.x - 8 - pic.w;
      y = me.y + 2;
    } else if (me.dir === 'up') {
      x = me.x - Math.floor(pic.w / 2);
      y = me.y - 8;
    } else {
      x = me.x - Math.floor(pic.w / 2);
      y = me.y + 8 + f;
    }
    x = snap(x);
    y = snap(y);
    const ok = this.validAt(c.d, c.turn, x, y, c.piece.id, c.piece.w, c.piece.h);
    let reason = '';
    if (!ok) {
      const foot = decorSolid(c.d, x, y, c.turn, c.piece.w, c.piece.h);
      const hitsFoot =
        !!foot &&
        (A.SOLIDS.some((s) => overlap(foot, s)) ||
          this.geo.solids.some((s) => overlap(foot, s)) ||
          this.decorFeet(c.piece.id).some((q) => overlap(foot, q)));
      reason = hitsFoot ? 'วางไม่ได้ มีของขวางอยู่' : 'วางไม่ได้ อยู่นอกพื้นที่';
    }
    return { x, y, ok, reason, c, d: c.d };
  }

  private carryHint: { text: string; until: number } | null = null;

  /** The green (or red) ghost of the real piece, where it would go. */
  private drawCarryGhost(g: CanvasRenderingContext2D, img: HTMLImageElement | null, now: number) {
    const gh = this.carry?.phase === 'hold' ? this.carryGhost() : null;
    if (gh && img) {
      g.save();
      g.globalAlpha = 0.6;
      drawDecor(g, img, gh.d, gh.x, gh.y, gh.c.turn, gh.c.flip, gh.c.piece.w, gh.c.piece.h);
      g.restore();
      const foot = decorSolid(gh.d, gh.x, gh.y, gh.c.turn, gh.c.piece.w, gh.c.piece.h);
      if (foot) {
        g.fillStyle = gh.ok ? 'rgba(46,190,100,.45)' : 'rgba(229,72,77,.5)';
        g.fillRect(foot[0], foot[1], foot[2], foot[3]);
        g.strokeStyle = gh.ok ? '#2db563' : '#e5484d';
        g.lineWidth = 1;
        g.strokeRect(foot[0] + 0.5, foot[1] + 0.5, foot[2] - 1, foot[3] - 1);
      }
      this.hook('carryGhost', `${gh.x},${gh.y}:${gh.ok ? 'ok' : 'no'}`);
    } else this.hook('carryGhost', '');
    // a short word over my head: why a piece cannot go there, or what to do first
    const hint = gh && !gh.ok ? gh.reason : this.carryHint && now < this.carryHint.until ? this.carryHint.text : '';
    if (hint) {
      const me = this.self;
      g.font = '700 6px sans-serif';
      const w = g.measureText(hint).width + 6;
      g.fillStyle = 'rgba(229,72,77,.92)';
      g.fillRect(Math.round(me.x - w / 2), Math.round(me.y - 44), Math.ceil(w), 9);
      g.fillStyle = '#fff';
      g.textBaseline = 'alphabetic';
      g.fillText(hint, Math.round(me.x - w / 2) + 3, Math.round(me.y - 37));
    }
  }

  /** Decorate mode, R or F: turn or flip the carried piece's ghost. */
  private carryTurn(flip: boolean) {
    const c = this.carry;
    if (c?.phase !== 'hold') return;
    if (flip) c.flip = !c.flip;
    else {
      const v = decorNextView(c.d, c.turn, c.flip);
      c.turn = v.turn;
      c.flip = v.flip;
    }
  }

  /** Put a carried piece back where it was (Escape, or leaving the decorate mode). */
  private carryCancel() {
    if (!this.carry) return;
    this.carry = null;
    this.carrying.value = '';
    this.pose.value = '';
  }

  /** Test hook: my pose, the piece I carry, and how long till the desk phone comes out next (ms). */
  private markPose(now: number) {
    this.hook('pose', this.pose.value);
    this.hook('carry', this.carry ? `${this.carry.d.id}:${this.carry.phase}` : '');
    let others = '';
    for (const e of this.c.house.ents.values()) {
      const pose = displayPose(e);
      if (pose) others += `${others ? ',' : ''}${e.name}:${pose}${e.carry ? `+${e.carry}` : ''}`;
    }
    this.hook('poses', others);
    if (!this.carry) this.hook('carryGhost', '');
    // ms until the next desk phone break, in whole seconds (a value that changed on every frame was written on every frame)
    this.hook(
      'deskPhone',
      this.nextDeskPhone ? String(Math.max(0, Math.ceil((this.nextDeskPhone - now) / 1000) * 1000)) : '',
    );
  }

  /** Throw at the nearest person (or a given one). Returns their name, or null if nobody is around. */
  throwAt(item: ThrowItem, sid?: number): string | null {
    const target = sid !== undefined ? this.c.house.ents.get(sid) : this.nearest(220);
    if (!target) return null;
    this.c.house.send({ t: 'throw', item, to: target.sid });
    return target.name;
  }

  private nearest(max: number) {
    let best: ReturnType<HouseSession['ents']['get']>;
    let bd = max;
    for (const e of this.around()) {
      const d = Math.hypot(e.x - this.self.x, e.y - this.self.y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  private launch(item: ThrowItem, from: number, to: number) {
    const src = from === this.c.house.sid.value ? this.self : this.c.house.ents.get(from);
    if (!src) return;
    this.flying.push({
      item,
      fx: src.x,
      fy: src.y - 14,
      to,
      fromMe: from === this.c.house.sid.value,
      t0: performance.now(),
      dur: 620,
    });
  }

  private resize(size: DOMRectReadOnly) {
    if (!size.width || !size.height) return false;
    const dpr = Math.min(this.frames.pixelRatioCap, window.devicePixelRatio || 1);
    if (!resizeCanvas(this.cv, size, dpr) && this.g && dpr === this.dpr) return false;
    // Allocating a new surface during rotation is not a sample of steady frame performance.
    this.hudAt = -HUD_READ_MS;
    this.paintedLast = false;
    this.dpr = dpr;
    if (!this.g) {
      // start on a crisp zoom for this screen
      this.zoomTo = this.crisp(this.zoomLevel.value);
      this.zoomLevel.value = this.zoomTo;
      this.g = this.cv.getContext('2d');
    }
    // Keep the character in view immediately after rotation, without changing the user's zoom.
    this.first = true;
    this.S = Math.max(1, this.zoomLevel.value * this.dpr);
    return true;
  }

  private lastClick: { t: number; x: number; y: number } | null = null;

  /** Walk up to where a person stands now (like tapping the floor beside them); false when they are not here. */
  walkToPeer(sid: number): boolean {
    const e = this.c.house.ents.get(sid);
    if (!e || this.c.blocked?.() || !this.onMyFloor(e)) return false;
    const me = this.self;
    const dx = e.x - me.x;
    const dy = e.y - me.y;
    const d = Math.hypot(dx, dy);
    if (d <= 24) return true;
    const to = { x: me.x + (dx / d) * (d - 24), y: me.y + (dy / d) * (d - 24) };
    if (this.level && !canWalk(this.level, to.x, to.y)) return false;
    this.target = to;
    return true;
  }

  /** Stand next to a person at once, facing them; false when they are not here or there is no room beside them. */
  standBeside(sid: number): boolean {
    const e = this.c.house.ents.get(sid);
    if (!e || !this.onMyFloor(e)) return false;
    const spot = [-20, 20].map((dx) => ({ x: e.tx + dx, y: e.ty })).find((q) => !this.hits(q.x, q.y));
    if (!spot) return false;
    Object.assign(this.self, spot, { dir: spot.x < e.tx ? 'right' : 'left', sit: false, moving: false });
    this.target = null;
    this.first = true;
    this.updateZone();
    return true;
  }

  /** The zone (or floor) I stand in right now, without waiting for the next frame to update `zone`. */
  placeId(): string {
    const area = this.c.house.area.peek();
    if (area) return areaZone(area);
    return this.level ? this.zone.peek().id : this.zoneAt(this.self.x, this.self.y).id;
  }

  /** Both cameras pick on the same floor, so locks, desk actions and collision checks agree. */
  activateAt(wx: number, wy: number, e: PointerEvent, picked?: number | null) {
    if (this.c.blocked?.()) return;
    if (this.level) {
      this.cv.focus();
      const action = levelAction(this.level, wx, wy);
      if (action === 'levels' || action === 'garden') this.c.onActivity?.(action);
      else if (action) this.visitLevel(action === 'ground' ? null : action);
      else if (canWalk(this.level, wx, wy)) this.target = { x: wx, y: wy };
      return;
    }
    for (const s of [...A.SPOTS, ...(this.decorating ? [] : this.meetSpots)]) {
      const [x, y, w, h] = s.r;
      if (wx >= x && wx < x + w && wy >= y && wy < y + h && this.c.onSpot?.(s.id)) return;
    }
    if (this.display === 'map') this.cv.focus();
    // the same spot again quickly (a double click): sit on a chair there, or jump there instead of walking.
    // Timed by when the clicks happened, not when they are handled: a slow painter can take most of a second
    // between the two handlers, which would turn a quick double click into two walks.
    const now = e.timeStamp || performance.now();
    const again =
      this.lastClick && now - this.lastClick.t < 400 && Math.hypot(wx - this.lastClick.x, wy - this.lastClick.y) < 14;
    this.lastClick = again ? null : { t: now, x: wx, y: wy };
    const piece =
      picked === undefined ? this.decorAt(wx, wy) : picked === null ? null : this.index().byId.get(picked)?.p;
    const pd = piece && this.itemOf(piece);
    const use = pd && decorUse(pd);
    if (piece && pd && this.isGameSpot(piece, pd, wx, wy) && this.c.onBoardSet) {
      // a board-game set or a game spot: its card (who plays, sit, watch); a double click on one of its chairs sits there
      const chair = again && piece.table ? this.seatsOf(piece).find((s) => inBox(s.box, wx, wy)) : undefined;
      this.c.onBoardSet(piece.id, { x: e.clientX, y: e.clientY }, chair?.seat);
      return;
    }
    if (piece && use === 'lamp') {
      // a lamp is a switch for the whole house
      this.c.house.send({ t: 'decor.set', id: piece.id, on: !piece.on });
      return;
    }
    if (pd && openAppliance(this.c.house, pd.id)) return;
    // an office chair, or the desk by it, is a desk: a card to sit and work there (the house decides who may)
    const chair = piece && this.deskChairOf(piece);
    if (chair && this.c.onDesk) {
      this.c.onDesk(chair.id, { x: e.clientX, y: e.clientY });
      return;
    }
    if (use === 'board' && this.c.onSpot?.('board')) return;
    if (again && piece && pd && (use === 'sit' || use === 'sleep') && this.useDecorSeat(piece, pd, use)) return;
    if (again && piece && pd && use === 'eat') {
      // step up to the basket and eat there
      const pic = decorPic(pd, piece.turn);
      if (this.warpTo(piece.x + pic.w / 2, piece.y + 6)) this.startActivity('eat');
      return;
    }
    if (again) {
      const chair = CHAIRS().find((c) => wx >= c.r[0] && wx < c.r[0] + c.r[2] && wy >= c.r[1] && wy < c.r[1] + c.r[3]);
      if (chair && !this.takenBy(chair.x, chair.y)) {
        this.sitAt(chair.x, chair.y, chair.dir);
        return;
      }
      if (this.warpTo(wx, wy)) return;
    }
    const bd = this.geo.bounds;
    this.target = { x: clamp(wx, bd.x0 + 4, bd.x1 - 4), y: clamp(wy, bd.y0 + 4, bd.y1 - 4) };
  }

  private bindInput() {
    const KEYMAP: Record<string, string> = {
      ArrowUp: 'up',
      KeyW: 'up',
      ArrowDown: 'down',
      KeyS: 'down',
      ArrowLeft: 'left',
      KeyA: 'left',
      ArrowRight: 'right',
      KeyD: 'right',
      ShiftLeft: 'shift',
      ShiftRight: 'shift',
    };
    const typing = (e: Event) => {
      const t = e.target as HTMLElement | null;
      return (
        !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
      );
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e) || document.querySelector('.modal-wrap:not([hidden])')) return;
      // + and - zoom the map (with or without Shift, and on the number pad)
      if (this.display !== 'simple' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.code === 'Equal' || e.code === 'NumpadAdd') return this.zoom(ZOOM_STEP);
        if (e.code === 'Minus' || e.code === 'NumpadSubtract') return this.zoom(-ZOOM_STEP);
      }
      if (e.code === 'Space' && !e.repeat) {
        this.c.media.talk(true);
        if (this.c.media.pushToTalk.value) e.preventDefault();
      }
      if (this.display === 'simple') return;
      // moving a piece: R turns and F flips it (by key position)
      if (this.moveMode && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
        if (e.code === 'KeyR') {
          this.turnMoving();
          return;
        }
        if (e.code === 'KeyF') {
          this.moveMode.flip = !this.moveMode.flip;
          return;
        }
      }
      // Delete / Backspace: remove what is selected (a box selection, one piece, or one on the desk being dressed)
      if ((e.code === 'Delete' || e.code === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
        if (this.deleteKey()) {
          e.preventDefault();
          return;
        }
      }
      // decorating: E picks up the piece next to me and puts it down, R turns and F flips the one I carry (by key position)
      if (this.decorMode && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
        if (e.code === 'KeyE') {
          this.carryKey(performance.now());
          return;
        }
        if (this.carry && (e.code === 'KeyR' || e.code === 'KeyF')) {
          this.carryTurn(e.code === 'KeyF');
          return;
        }
      }
      if (this.placing && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
        // R turns and F flips the piece being placed
        if (e.code === 'KeyR') {
          this.turnPlacing();
          return;
        }
        if (e.code === 'KeyF') {
          this.placing.flip = !this.placing.flip;
          return;
        }
      }
      if (this.c.blocked?.()) return;
      if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !this.decorMode && !this.buildMode)
        return this.hit();
      if (this.fightKey(e)) {
        e.preventDefault();
        return;
      }
      const k = KEYMAP[e.code];
      if (k) {
        if (k !== 'shift') this.endLook();
        this.keys.add(k);
        if (k !== 'shift') e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      const k = KEYMAP[e.code];
      if (k) this.keys.delete(k);
      if (e.code === 'KeyG') this.guard(false);
      if (e.code === 'Space') this.c.media.talk(false);
    };
    const blur = () => {
      this.keys.clear();
      this.guard(false);
      // A keyup in another tab will not reach us.
      this.c.media.talk(false);
    };
    const click = (e: PointerEvent) => {
      const r = this.cv.getBoundingClientRect();
      const wx = ((e.clientX - r.left) * this.dpr + this.ox) / this.S;
      const wy = ((e.clientY - r.top) * this.dpr + this.oy) / this.S;
      if (this.deskEdit.value !== null) {
        // dressing a desk top: presses place, pick or drop pieces on it, and never walk or open things
        this.deskDown(e, wx, wy);
        return;
      }
      if (this.decorMode) {
        // decorating: presses place, drag or pan, and never walk or open things
        this.decorDown(e, wx, wy);
        return;
      }
      if (this.buildMode) {
        // building: presses draw, pick or pan, and never walk or open things
        this.buildDown(e, wx, wy);
        return;
      }
      // the name plate over a private room's door: a card to claim, lock or knock
      {
        const px = (e.clientX - r.left) * this.dpr;
        const py = (e.clientY - r.top) * this.dpr;
        const hit = this.plateBoxes.find(
          (b) => px >= b.x - 4 && px <= b.x + b.w + 4 && py >= b.y - 4 && py <= b.y + b.h + 4,
        );
        if (hit && this.c.onPlate) {
          this.c.onPlate(hit.room, { x: e.clientX, y: e.clientY });
          return;
        }
      }
      // the "playing …" tag over someone's head: open their table
      {
        const px = (e.clientX - r.left) * this.dpr;
        const py = (e.clientY - r.top) * this.dpr;
        const activity = this.activityHits.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
        if (activity) {
          this.c.onActivity?.(activity.tab, activity.uid);
          return;
        }
        const hit = this.gameTagBoxes.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
        if (hit && this.c.onGameTag) {
          this.c.onGameTag(hit.table);
          return;
        }
      }
      for (const p of this.c.house.ents.values()) {
        if (this.onMyFloor(p) && Math.abs(p.x - wx) < 9 && wy > p.y - 24 && wy < p.y + 3) {
          this.c.onPerson(p.sid, { x: e.clientX, y: e.clientY });
          return;
        }
      }
      // a press on the floor waits for its release: a drag past LOOK_SLOP pans the camera, a tap walks or acts as before
      if (e.pointerType === 'mouse' && e.button !== 0) return this.activateAt(wx, wy, e);
      this.lookPress = {
        pid: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        lx: e.clientX,
        ly: e.clientY,
        panning: false,
        e,
        wx,
        wy,
      };
      try {
        this.cv.setPointerCapture(e.pointerId);
      } catch {}
    };
    // the mouse wheel and a trackpad pinch (a wheel event with ctrlKey) zoom; a burst of events counts once
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      // lines (some mice) are ~16px each; a pinch on a trackpad sends small deltas with ctrlKey
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const k = e.ctrlKey ? 0.01 : 0.0025;
      this.zoomGlide(this.zoomTo * Math.exp(-clamp(dy, -120, 120) * k));
    };
    // two fingers on a touch screen: pinch to zoom
    const touches = new Map<number, { x: number; y: number }>();
    let pinchFrom = 0;
    let pinchZoom = 0;
    let pinchMid = { x: 0, y: 0 };
    const mid = () => {
      const [a, b] = [...touches.values()];
      return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : { x: 0, y: 0 };
    };
    const spread = () => {
      const [a, b] = [...touches.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const touchDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        pinchFrom = spread();
        pinchZoom = this.zoomTo;
        this.target = null; // a pinch is not a tap to walk
        this.gesture = null; // nor a drag, a pan or a placement
        this.drag = null;
        this.buildGesture = null; // nor a room being drawn
        pinchMid = mid();
        this.lookPress = null;
      }
    };
    const touchMove = (e: PointerEvent) => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size !== 2 || !pinchFrom) return;
      this.zoomGlide(pinchZoom * (spread() / pinchFrom));
      // while building, two fingers also pan (one finger draws)
      // outside it, two fingers moving past LOOK_SLOP look around (the pinch keeps zooming meanwhile)
      const m = mid();
      if (this.buildMode || this.look || Math.hypot(m.x - pinchMid.x, m.y - pinchMid.y) >= LOOK_SLOP) {
        if (!this.buildMode) this.beginLook();
        this.panCx -= ((m.x - pinchMid.x) * this.dpr) / this.S;
        this.panCy -= ((m.y - pinchMid.y) * this.dpr) / this.S;
        pinchMid = m;
      }
    };
    const touchUp = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      if (touches.size < 2) pinchFrom = 0;
    };
    const decorMove = (e: PointerEvent) => {
      this.lookMove(e);
      this.moveMoved(e);
      this.deskMove(e);
      this.decorMove(e);
      this.buildMove(e);
    };
    const decorUp = (e: PointerEvent) => {
      this.lookUp(e);
      this.moveUp(e);
      this.deskUp(e);
      this.decorUp(e);
      this.buildUp(e);
    };
    const decorCancel = () => {
      this.lookPress = null;
      this.moveTap = null;
      clearTimeout(this.pressTimer);
      this.boxDrag = null;
      this.buildGesture = null;
      this.gesture = null;
      this.drag = null;
      this.endResize();
    };
    const menu = (e: MouseEvent) => {
      if (this.buildMode && !this.decorMode) {
        // build mode: a right-click on a room opens its menu (a long press does it on touch: see buildDown)
        e.preventDefault();
        if ((e as PointerEvent).pointerType === 'touch') return;
        this.openRoomMenu(e.clientX, e.clientY);
        return;
      }
      if (!this.decorMode) return;
      e.preventDefault();
      // a long press on a touch screen also asks for this menu: it must not turn anything
      if ((e as PointerEvent).pointerType === 'touch') return;
      // right-click turns: the piece being placed, or a placed piece under the pointer
      if (this.moveMode) return this.turnMoving();
      if (this.placing) return this.turnPlacing();
      const r = this.cv.getBoundingClientRect();
      const hit = this.decorAt(
        ((e.clientX - r.left) * this.dpr + this.ox) / this.S,
        ((e.clientY - r.top) * this.dpr + this.oy) / this.S,
      );
      if (!hit) return;
      const v = this.nextTurn(hit.id);
      if (v) this.c.house.send({ t: 'decor.set', id: hit.id, turn: v.turn, flip: v.flip });
      else this.c.onTurnBlocked?.();
    };
    // Escape works even from the search box
    const esc = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return;
      if (this.roomMenu.value) {
        this.roomMenu.value = null;
        return;
      }
      if (this.moveMode) {
        this.cancelMove();
        return;
      }
      if (this.deskEdit.value !== null) {
        if (this.deskPick.value || this.deskSel.value) {
          this.deskPick.value = null;
          this.deskSel.value = null;
        } else this.setDeskEdit(null);
        return;
      }
      if (this.buildMode) {
        this.buildGesture = null;
        this.setGhost(null);
        this.delPick.value = null;
        return;
      }
      if (this.multi.value.length || this.boxDrag) {
        this.clearMulti();
        this.gesture = null;
        return;
      }
      if (this.carry) this.carryCancel();
      else if (this.drag || this.gesture) {
        this.gesture = null;
        this.drag = null;
        this.endResize();
      } else if (this.placing) this.c.onPlaceCancel?.();
    };
    addEventListener('keydown', esc);
    this.cv.addEventListener('pointermove', decorMove);
    this.cv.addEventListener('pointerup', decorUp);
    this.cv.addEventListener('pointercancel', decorCancel);
    this.cv.addEventListener('contextmenu', menu);
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    this.cv.addEventListener('pointerdown', click);
    this.cv.addEventListener('wheel', wheel, { passive: false });
    this.cv.addEventListener('pointerdown', touchDown);
    this.cv.addEventListener('pointermove', touchMove);
    for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) this.cv.addEventListener(t, touchUp);
    this.cleanup.push(() => {
      removeEventListener('keydown', esc);
      this.cv.removeEventListener('pointermove', decorMove);
      this.cv.removeEventListener('pointerup', decorUp);
      this.cv.removeEventListener('pointercancel', decorCancel);
      this.cv.removeEventListener('contextmenu', menu);
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', blur);
      this.cv.removeEventListener('pointerdown', click);
      this.cv.removeEventListener('wheel', wheel);
      this.cv.removeEventListener('pointerdown', touchDown);
      this.cv.removeEventListener('pointermove', touchMove);
      for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) this.cv.removeEventListener(t, touchUp);
    });
  }

  /** Selection outline and the ghost of a piece being placed or dragged (red when the spot is not allowed). */
  private drawDecorTools(g: CanvasRenderingContext2D, img: HTMLImageElement | null) {
    const px = this.dpr / this.S;
    for (const id of this.multi.value) {
      const q = this.decor.find((c) => c.id === id);
      const qd = q && this.itemOf(q);
      if (!q || !qd) continue;
      const pc = decorSize(qd, q.turn, q.w, q.h);
      g.strokeStyle = GOLD;
      g.lineWidth = 1;
      g.strokeRect(q.x - 0.5, q.y - pc.h - 0.5, pc.w + 1, pc.h + 1);
    }
    const bd = this.boxDrag;
    if (bd && this.gesture?.moved) {
      const b = boxOf(bd.a.x, bd.a.y, bd.b.x, bd.b.y);
      g.save();
      g.fillStyle = 'rgba(255,255,255,.14)';
      g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      g.setLineDash([3 * px, 2 * px]);
      g.lineWidth = 1.5 * px;
      g.strokeStyle = '#fff';
      g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      g.restore();
    }
    const sel = this.decor.find((p) => p.id === this.selected.value);
    const sd = sel && this.itemOf(sel);
    if (sel && sd && sel.id !== this.drag?.id && sel.id !== this.sizing?.id && !this.moveMode) {
      const p = decorSize(sd, sel.turn, sel.w, sel.h);
      g.strokeStyle = GOLD;
      g.lineWidth = 1;
      g.strokeRect(sel.x - 0.5, sel.y - p.h - 0.5, p.w + 1, p.h + 1);
    }
    // resize handles on the selected stretch table (also while one is being dragged, at the live size)
    const hb = this.handleBox();
    if (hb) {
      const hs = (HANDLE_PX * this.dpr) / this.S;
      for (const pt of this.handlePoints(hb)) {
        g.fillStyle = '#fff';
        g.strokeStyle = GOLD;
        g.lineWidth = this.dpr / this.S;
        g.fillRect(pt.x - hs / 2, pt.y - hs / 2, hs, hs);
        g.strokeRect(pt.x - hs / 2, pt.y - hs / 2, hs, hs);
      }
    }
    const gh = this.ghostNow();
    if (!gh || !img) {
      this.hook('decorGhost', '');
      return;
    }
    const { d, turn, flip, x, y } = gh;
    const p = { w: gh.w, h: gh.h };
    const ok = this.validAt(d, turn, x, y, this.drag?.id ?? this.sizing?.id ?? this.moveMode?.id, gh.sw, gh.sh);
    // test hook: is the ghost white (ok) or red (no)?
    this.hook('decorGhost', ok ? 'ok' : 'no');
    const c = this.ghostCanvas(
      `${d.id}|${d.stage}|${turn}|${flip}|${gh.sw}|${gh.sh}|${ok}|.7`,
      p.w,
      p.h,
      decorLoaded(d, turn, gh.sw, gh.sh),
      (cg) => {
        drawDecor(cg, img, d, 0, p.h, turn, flip, gh.sw, gh.sh);
        if (!ok) {
          cg.globalCompositeOperation = 'source-atop';
          cg.fillStyle = 'rgba(229,72,77,.7)';
          cg.fillRect(0, 0, p.w, p.h);
        }
      },
    );
    g.globalAlpha = 0.65;
    g.drawImage(c, x, y - p.h);
    g.globalAlpha = 1;
    g.strokeStyle = ok ? 'rgba(255,255,255,.7)' : '#E5484D';
    g.lineWidth = 1;
    g.strokeRect(x - 0.5, y - p.h - 0.5, p.w + 1, p.h + 1);
  }

  /** The picture of the piece in hand (placing, moving, on a desk), kept while it looks the same: it was a new canvas on every frame. */
  private ghostArt: { key: string; img: HTMLImageElement | null; cv: HTMLCanvasElement } | null = null;
  private ghostCanvas(
    key: string,
    w: number,
    h: number,
    loaded: boolean,
    paint: (cg: CanvasRenderingContext2D) => void,
  ) {
    const kept = this.ghostArt;
    if (kept && kept.key === key && kept.img === this.decorImg && kept.cv.width === w && kept.cv.height === h)
      return kept.cv;
    const cv = A.mk(w, h);
    paint(cv.getContext('2d')!);
    // (a picture that has not loaded yet drew nothing: that canvas is not kept, and the next frame tries again)
    this.ghostArt = loaded ? { key, img: this.decorImg, cv } : null;
    return cv;
  }

  /** The box (map px) whose corners carry resize handles: the selected stretch table, or the one being resized. */
  private handleBox(): { x: number; top: number; w: number; h: number } | null {
    if (!this.decorMode || this.drag || this.placing) return null;
    const r = this.sizing;
    if (r) return { x: r.x, top: r.top, w: r.w, h: r.h };
    const p = this.decor.find((q) => q.id === this.selected.value);
    const d = p && this.itemOf(p);
    if (!p || !d?.stretch) return null;
    const s = decorSize(d, p.turn, p.w, p.h);
    return { x: p.x, top: p.y - s.h, w: s.w, h: s.h };
  }

  private handlePoints(b: { x: number; top: number; w: number; h: number }) {
    return [
      { id: 'se' as const, x: b.x + b.w, y: b.top + b.h },
      { id: 'e' as const, x: b.x + b.w, y: b.top + b.h / 2 },
      { id: 's' as const, x: b.x + b.w / 2, y: b.top + b.h },
    ];
  }

  /** The handle under a map point (a finger-sized target), the corner first. */
  private handleAt(wx: number, wy: number): 'se' | 'e' | 's' | null {
    const b = this.handleBox();
    if (!b) return null;
    const reach = (HANDLE_HIT_PX * this.dpr) / this.S;
    let best: { id: 'se' | 'e' | 's'; d: number } | null = null;
    for (const pt of this.handlePoints(b)) {
      const dist = Math.hypot(wx - pt.x, wy - pt.y);
      if (dist <= reach && (!best || dist < best.d)) best = { id: pt.id, d: dist };
    }
    return best?.id ?? null;
  }

  private endResize() {
    this.sizing = null;
    this.resizing.value = null;
  }

  /** One collision snapshot per search. Locks and zone rules stay in the final live hits() check. */
  private searchFloor() {
    const solids = [...A.SOLIDS, ...this.geo.solids];
    for (const d of this.doors) solids.push(...doorSolids(d));
    const carried = this.carry?.piece.id;
    for (const q of this.index().pieces) if (q.p.id !== carried) solids.push(...q.solids);
    return { layout: this.layout, solids };
  }

  private outsideZone(x: number, y: number, zone: string) {
    return nearestGrid(
      { x, y },
      [-64, -64, 64, 64],
      4,
      () => this.searchFloor(),
      (px, py) => this.zoneAt(px, py).id !== zone && !this.hits(px, py),
    );
  }

  private hits(x: number, y: number): boolean {
    const l = x - 5;
    const t = y - 4;
    const w = 10;
    const h = 4;
    // the first house's map and the land plots; a 2 px margin must be land too (the old edge of the map)
    if (!boxOnLand(this.geo, l, t, w, h)) return true;
    const blocked = (s: A.Rect) => l < s[0] + s[2] && l + w > s[0] && t < s[1] + s[3] && t + h > s[1];
    if (A.SOLIDS.some(blocked) || this.geo.solids.some(blocked)) return true;
    for (const id of this.liveCars) {
      const c = this.carPlace(id);
      if (c && blocked(carBox(c.item, c.pose))) return true;
    }
    for (const d of this.doors) if (doorSolids(d).some(blocked)) return true;
    if (this.decorBlocks(this.carry?.piece.id, [l, t, w, h], false)) return true;
    if (this.barrier(l, t, w, h)) return true;
    const meetDoor = A.MAP.meetDoor;
    if (meetDoor && blocked(meetDoor) && !this.mayEnterMeet('meet')) return true;
    if (this.zone.value.id === 'whisper' || !blocked(A.MAP.whisperDoor)) return false;
    // the whisper room's door, while someone inside has locked it
    for (const e of this.c.house.ents.values()) if (e.zone === 'whisper' && e.lock) return true;
    return false;
  }

  /** Is this box (map px) standing against the door of the locked meeting room, which will not let me in? */
  private meetDoorAt(l: number, t: number, w: number, h: number): boolean {
    if (!A.MAP.meetDoor) return false;
    const [x, y, dw, dh] = A.MAP.meetDoor;
    return l < x + dw && l + w > x && t < y + dh && t + h > y && !this.mayEnterMeet('meet');
  }

  /** Replace the placed furniture (from the house's list). */
  /** A placed piece as it looks now (a growing tree at its current stage); undefined for an unknown item. */
  private itemOf(p: PlacedDecor): DecorItem | undefined {
    const d = DECOR_BY_ID.get(p.item);
    return d && decorAs(d, p.at);
  }

  private idx: DecorIndex | null = null;
  /**
   * The placed pieces with what the frame loop reads about each: its item as it looks now, its size, what blocks walking,
   * its entry in the draw list. Worked out once and kept until the list is replaced (setDecor and the tools always put a
   * new array in place, never change one) or a tree reaches its next stage; the loop used to work all of it out again for
   * every piece, several times a frame.
   */
  private index(): DecorIndex {
    const now = decorNow();
    const old = this.idx;
    if (old && old.list === this.decor && now >= old.from && now < old.until) return old;
    const ix: DecorIndex = {
      list: this.decor,
      from: now,
      until: Number.POSITIVE_INFINITY,
      pieces: [],
      byId: new Map(),
      anim: [],
      stoves: [],
      tabled: [],
      sets: [],
      sits: [],
      tops: [],
    };
    const seats: { q: Piece; sit: DecorIndex['sits'][number]; order: 'behind' | 'over'; cx: number }[] = [];
    for (const p of this.decor) {
      const base = DECOR_BY_ID.get(p.item);
      // a car that someone sits in is where its driver has it: it is drawn and blocks on its own (liveCars)
      if (!base || this.liveCars.has(p.id)) continue;
      ix.until = Math.min(ix.until, growsUntil(base, p.at, now));
      const d = decorAs(base, p.at, now);
      const pic = decorSize(d, p.turn, p.w, p.h);
      // pieces whose picture size is not in the item (sets, trees) get a big box
      const big = !!(d.boardSet || d.grow);
      const q: Piece = {
        p,
        d,
        w: pic.w,
        h: pic.h,
        cw: big ? CULL_BIG : pic.w,
        ch: big ? CULL_BIG : pic.h,
        solids: decorSolids(d, p.x, p.y, p.turn, p.w, p.h),
        item: null,
        front: null,
      };
      // (a set with a table shows that table's board, which changes: its entry is made on each frame)
      if (d.kind !== 'floor' && !(d.boardSet && p.table)) {
        // things put on a desk top draw over everything that lies on it (a PC set included), but under the chair
        const o = drawOrder(d, p);
        q.item = { y: p.y, o, dec: { d, x: p.x, turn: p.turn, flip: p.flip, w: p.w, h: p.h } };
        if (d.top && p.layer !== 'front') ix.tops.push({ x0: p.x, x1: p.x + pic.w, y: p.y, o });
      }
      // the spy set's rear sofa stands over the people who sit behind it (they are drawn just after the rest of the set)
      if (d.boardSet === 'spy') q.front = { y: p.y, o: p.y + 0.55, dec: { d, x: p.x, live: { layer: 'front' } } };
      ix.pieces.push(q);
      if (!ix.byId.has(p.id)) ix.byId.set(p.id, q);
      if (d.anim) ix.anim.push(q);
      if (p.item === 'legacy-stove') ix.stoves.push(q);
      if (p.table) {
        ix.tabled.push(q);
        if (d.boardSet || d.gameSet) ix.sets.push(q);
      }
      if (decorUse(d) === 'sit') {
        const slots = seatSlots(p, decorPic(d, p.turn), decorFacing(d, p.turn ?? 0, !!p.flip), d.swing ?? 1);
        for (const pose of slots) {
          const sit = { x: pose.x, y: pose.y, depth: seatDepth(p.y, pose.order), legs: showsLegs(pose.dir) };
          ix.sits.push(sit);
          seats.push({ q, sit, order: pose.order, cx: pose.x });
        }
      }
    }
    // a seat in front of a desk is drawn over the small pieces on that desk (and its sitter between the two), so the
    // pieces do not hide the sitter's head
    for (const { q, sit, order, cx } of seats) {
      const o = overTops(q.p.y, cx, ix.tops);
      if (o === q.p.y) continue;
      if (q.item) q.item.o = o;
      sit.depth = seatDepth(o, order);
    }
    this.idx = ix;
    return ix;
  }

  /** Every minute (or when the test clock moves) the trees' stage is looked at again. */
  private checkGrowth(nowMs: number) {
    if (nowMs - this.growCheckedAt < 60_000 && this.growClock === (window.__decorNow ?? 0)) return;
    this.growCheckedAt = nowMs;
    this.growClock = window.__decorNow ?? 0;
    const sig = this.decor.map((p) => this.itemOf(p)?.stage ?? 0).join('');
    if (sig === this.growSig) return;
    this.growSig = sig;
    this.markDecor();
  }

  setDecor(list: PlacedDecor[]) {
    this.decor = list;
    this.markMeetSpots();
    this.growSig = this.decor.map((p) => this.itemOf(p)?.stage ?? 0).join('');
    this.indexDecor();
    if (this.display === 'map') this.loadDecorArt();
    this.markDecor();
    // pieces of a pack that has not loaded yet: fetch its list, then look at the same pieces again (a new array: the index is kept per array)
    const items = list.map((p) => p.item);
    if (packsMissing(items))
      ensurePacks(items)
        .then(() => this.decor === list && this.setDecor([...list]))
        .catch(() => {});
  }

  private loadDecorArt() {
    // the atlas may be missing in some builds: items are then simply not drawn
    loadDecor()
      .then((img) => {
        this.decorImg = img;
        this.markDecor();
      })
      .catch(() => {});
  }

  /** Where people lie down and where lit lamps shine; rebuilt whenever the list changes. */
  private indexDecor() {
    this.beds = [];
    this.lamps = [];
    this.fires = [];
    for (const p of this.decor) {
      const d = this.itemOf(p);
      if (!d) continue;
      if (d.id === 'legacy-stove') this.fires.push({ x: p.x + 13, y: p.y - 22, r: 30, c: '255,130,60', f: 1 });
      const use = decorUse(d);
      const pic = decorPic(d, p.turn);
      if (use === 'sleep') this.beds.push({ x: p.x + pic.w / 2, y: p.y - 10, flip: !!p.flip, p, d });
      else if (use === 'lamp' && p.on) this.lamps.push(lampLight(d, p.x, p.y));
    }
  }

  /** Test hook: how many people are drawn with the layered sprites (and who). */
  private markLz(list: { pid?: string }[]) {
    let n = 0;
    let names = '';
    for (const it of list) {
      if (!it.pid || !A.lzReady(it.pid)) continue;
      names += `${n++ ? ',' : ''}${A.PEOPLE[it.pid]?.name ?? ''}`;
    }
    this.hook('lz', String(n));
    this.hook('lzNames', names);
  }

  /** Test hooks: how many placed items are drawn, where the first is, lit lamps, and whether we are placing. */
  private markDecor() {
    // the first house's own furniture (by LEGACY_BY) is counted apart, so these hooks tell what people placed
    const known = this.decorImg ? this.decor.filter((p) => DECOR_BY_ID.has(p.item)) : [];
    const drawn = known.filter((p) => p.by !== LEGACY_BY);
    this.cv.dataset.legacy = String(known.length - drawn.length);
    this.cv.dataset.decor = String(drawn.length);
    const f = drawn[0];
    this.cv.dataset.decorFirst = f ? `${f.x},${f.y}` : '';
    this.cv.dataset.lampsOn = String(this.lamps.length);
    this.cv.dataset.decorFlips = String(drawn.filter((p) => p.flip).length);
    this.cv.dataset.placing = this.placing ? '1' : '0';
    // test hook: "item:WxH" of every drawn piece (stretch tables carry their own size)
    this.cv.dataset.decorSizes = drawn
      .map((p) => {
        const s = decorSize(this.itemOf(p)!, p.turn, p.w, p.h);
        return `${p.item}:${s.w}x${s.h}`;
      })
      .join(';');
  }

  // ---------- room builder ----------

  /** Only refresh the cached terrain, leaving movement, building tools and open doors alone. */
  setTheme(theme: HouseTheme) {
    if (!A.useTheme(theme)) return;
    if (this.plots.length) this.paintLayout();
    this.mustPaint = true;
    this.wake();
  }

  /** The house's layout arrived or changed: new geometry and art, and anyone left inside a wall is moved out. */
  setLayout(houseLayout: Layout) {
    // in an area the map is the area's own bare land, whatever the house's layout does meanwhile
    const area = this.c.house.areas.value.find((a) => a.id === this.c.house.area.value);
    const layout = area ? areaLayout(area) : houseLayout;
    // a fused plan (compact-c) makes the first house's map only the building: its art and geometry follow the layout
    A.useMap(layout.map === 'v3' ? 'v3' : this.c.house.map.value, layout.fuse);
    this.layout = layout;
    this.doorsFor = [];
    this.syncAudience();
    this.geo = derive(layout);
    this.geoClosed = derive(layout, { closed: true });
    // water in an area is not walked on
    for (const q of (layout.ground && AREA_PATCHES[layout.ground.kind]) ?? []) {
      const r = q.solid && patchTiles(q, layout.land[0]!);
      if (r) this.geo.solids.push([r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE]);
    }
    this.doors = liveDoors(this.geo.autoDoors, this.doors);
    this.doorWas = [];
    this.geoZones.clear();
    // a built meeting room takes the same key (E) and the same dashed outline as the built-in one
    const meets = new Set(meetRoomZones(layout));
    for (const z of this.geo.zones)
      this.geoZones.set(z.id, { id: z.id, name: z.name, r: z.r, act: meets.has(z.id) ? 'meet' : null });
    const priv = new Set(layout.rooms.filter((r) => r.priv).map((r) => r.id));
    this.meetLabels.clear();
    this.roomLabels = this.geo.rooms
      .filter((r) => !priv.has(r.id))
      .map((r) => {
        const label: [number, number, string] = [
          r.footprint.x * TILE,
          r.footprint.y * TILE - 2,
          r.name || `ห้อง ${r.id}`,
        ];
        if (meets.has(roomZone(r.id))) this.meetLabels.set(label, roomZone(r.id));
        return label;
      });
    this.plates = this.platesOf(layout);
    this.markMeetSpots();
    this.paintLayout();
    this.markLayout();
    if (!this.level) this.unstick();
    if (this.awaiting) {
      this.awaiting = false;
      this.clearPaint();
      this.setGhost(null);
    } else this.refreshGhost();
    this.delPick.value = null;
    if (this.editSel.value !== null && !layout.rooms.some((r) => r.id === this.editSel.value))
      this.editSel.value = null;
    // a zone may have vanished under our feet (the room was deleted)
    const z = this.placeNow();
    if (z !== this.zone.value) this.zone.value = z;
  }

  /** One plate for each private room: floating over its first door (over the room's corner when it has none). */
  private platesOf(layout: Layout): Plate[] {
    const uid = this.c.me.uid;
    return layout.rooms
      .filter((r) => r.priv)
      .map((r: Room) => {
        const door = this.geo.doors.find((o) => o.room === r.id && !o.inner);
        // a door in the south or north wall: the plate hangs on that wall just right of the opening, so a person
        // standing in the doorway is never hidden; any other door: above it
        const onWall = !!door && (door.side === 's' || door.side === 'n');
        const x = !door ? (r.x + r.w / 2) * TILE : onWall ? (door.x + door.w) * TILE + 4 : (door.x + door.w / 2) * TILE;
        // a south door stands in the tall face under the room, a north one in the room's own wall face: the plate hangs
        // on the face beside the leaf, half way down
        const y = !door
          ? (r.y + 1) * TILE
          : door.side === 's'
            ? (door.y + 1) * TILE + TILE
            : onWall
              ? door.y * TILE + TILE
              : door.y * TILE - 4;
        return {
          room: r.id,
          x,
          y,
          wall: onWall,
          text: plateText(r),
          state: !r.owner ? 'vacant' : r.locked ? 'locked' : 'open',
          mine: r.owner === uid,
        };
      });
  }

  /** A locked room of someone else that I am not inside and have no pass for: its floor, in map px, else null. */
  private barrier(l: number, t: number, w: number, h: number): Room | null {
    const uid = this.c.me.uid;
    for (const r of this.layout.rooms) {
      if (!this.shutToMe(r, uid)) continue;
      const z = this.geoZones.get(roomZone(r.id));
      if (!z || this.zone.value.id === z.id) continue;
      const [x, y, zw, zh] = z.r;
      if (l < x + zw && l + w > x && t < y + zh && t + h > y) return r;
    }
    return null;
  }

  /**
   * Is this room locked against me: a private room of someone else I have no pass for, or a meeting room that is locked
   * while I am not inside and have no pass (the same rule as mayEnterMeet).
   */
  private shutToMe(r: Room, uid: string): boolean {
    if (r.meet) return !this.mayEnterMeet(roomZone(r.id));
    return !!r.locked && !!r.owner && r.owner !== uid && !this.c.house.hasPass(r.id);
  }

  /** The house sent me back out of a locked room: stand just outside it and offer to knock. */
  pushOut(room: number) {
    const z = this.geoZones.get(roomZone(room));
    if (!z) return;
    const best = this.outsideZone(this.self.x, this.self.y, z.id);
    if (best) Object.assign(this.self, { x: best.x, y: best.y, sit: false, moving: false });
    this.target = null;
    this.zone.value = this.zoneAt(this.self.x, this.self.y);
    this.sync(performance.now(), true);
    this.offerKnock(room);
  }

  /** Show the "ล็อกอยู่ · เคาะประตู" card for this room until I walk away from here. */
  offerKnock(room: number) {
    this.bumpAt = { x: this.self.x, y: this.self.y };
    this.bump.value = room || null;
  }

  private roomsAsked = false;
  private awaiting = false;
  private paintLayout() {
    if (this.display !== 'map') return;
    this.plots = paintPlots(this.layout, this.geoClosed, this.roomsImg);
    this.paintDoors();
    if (this.layout.land.length && !this.roomsAsked) {
      this.roomsAsked = true;
      // the lawn's own sheet may arrive after the atlas: the plots are then painted once more
      void A.lawnReady.then((ok) => {
        if (ok) this.paintLayout();
      });
      loadRooms()
        .then((img) => {
          this.roomsImg = img;
          if (this.display !== 'map') return;
          this.plots = paintPlots(this.layout, this.geoClosed, img);
          this.paintDoors();
        })
        .catch(() => {});
    }
  }

  /** The floor under each doorway (seen when it opens), and the door sheet (loaded once). */
  private paintDoors() {
    const open = new Map<string, HTMLCanvasElement>();
    const sides = new Map<string, SideInfo>();
    const hallAt = (tx: number, ty: number) =>
      this.layout.corridors.some((c) => tx >= c.x && tx < c.x + c.w && ty >= c.y && ty < c.y + c.h);
    for (const d of this.doors) {
      const side = d.side === 'w' || d.side === 'e';
      open.set(
        doorKey(d),
        paintOpening({ x: d.px / TILE, y: d.top / TILE, w: side ? 1 : 2, h: 2 }, this.layout, this.geo, this.roomsImg),
      );
      if (side) {
        const tx = d.px / TILE;
        const ty = d.top / TILE;
        const thin = this.geo.sharedCols.some((r) => r.x === tx && ty >= r.y && ty < r.y + r.h);
        // the leaf swings into the hallway that the doorway opens on, else east (the shared wall's side)
        sides.set(doorKey(d), { thin, east: hallAt(tx + 1, ty) || !hallAt(tx - 1, ty) });
      }
    }
    this.doorArt.reset(open, sides);
    if (this.doors.length && !this.doorSheet) {
      this.doorSheet = true;
      const im = new Image();
      im.onload = () => {
        this.doorArt.sheet = im;
        this.doorArt.reset();
      };
      im.src = DOOR_SHEET;
    }
  }

  /** May this person use the door of a locked room: its owner, or (for me) someone it has let in? */
  private mayUse(room: number, a: Actor): boolean {
    const r = this.layout.rooms.find((q) => q.id === room);
    if (r?.meet)
      return (
        !this.meetLockedRoom(r) ||
        this.insideRoom(r, a) ||
        (a.uid === this.c.me.uid && this.c.house.hasMeetPass(roomZone(r.id)))
      );
    return !r?.locked || !r.owner || r.owner === a.uid || (a.uid === this.c.me.uid && this.c.house.hasPass(room));
  }

  /** Is this meeting room locked now? */
  private meetLockedRoom(r: Room): boolean {
    return !!this.c.house.viewOf(roomZone(r.id))?.locked;
  }

  /** Does this person stand inside the room's floor (those inside always open its door, so a lock never traps them)? */
  private insideRoom(r: Room, a: Actor): boolean {
    const z = this.geoZones.get(roomZone(r.id))?.r;
    return !!z && a.x >= z[0] && a.x < z[0] + z[2] && a.y >= z[1] && a.y < z[1] + z[3];
  }

  /** A locked room's door that this box (map px) is standing against, or null. */
  private lockedDoorAt(l: number, t: number, w: number, h: number): Room | null {
    const uid = this.c.me.uid;
    for (const d of this.doors) {
      // a door in a wall two rooms share is shut by either one's lock: knock on the one that is locked against me
      const r = doorRooms(d)
        .map((id) => this.layout.rooms.find((q) => q.id === id))
        .find((q) => q && this.shutToMe(q, uid));
      if (!r) continue;
      if (doorSolids(d).some((s) => l < s[0] + s[2] && l + w > s[0] && t < s[1] + s[3] && t + h > s[1])) return r;
    }
    return null;
  }

  /** Test hooks: how much is built, the walkable bounds, and every door (tiles). */
  private markLayout() {
    const d = this.cv.dataset;
    d.land = String(this.layout.land.length);
    d.rooms = String(this.layout.rooms.length);
    d.corridors = String(this.layout.corridors.length);
    const b = this.geo.bounds;
    d.bounds = `${b.x0},${b.y0},${b.x1},${b.y1}`;
    d.doors = this.geo.doors.map((o) => `${o.side}${o.room}:${o.x},${o.y},${o.w},${o.h}`).join(';');
    d.walls = (this.layout.walls ?? []).map((s) => `${s.x},${s.y},${s.w},${s.h}`).join(';');
    d.plates = this.plates.map((p) => `${p.room}:${p.state}:${p.text}`).join(';');
    d.roomRects = this.layout.rooms.map((r) => `${r.id}:${r.x},${r.y},${r.w},${r.h}`).join(';');
  }

  /** Test hook: where the map's origin is on screen and how many screen px one map px is: "left,top,scale". */
  private markView(ox: number, oy: number) {
    // (each hook is worked out again only when what it is made from changed: this runs on every painted frame)
    const r = this.box ?? this.cv.getBoundingClientRect();
    const hv = this.hookedView;
    if (hv[0] !== r.left || hv[1] !== r.top || hv[2] !== ox || hv[3] !== oy || hv[4] !== this.S || hv[5] !== this.dpr) {
      this.hookedView = [r.left, r.top, ox, oy, this.S, this.dpr];
      this.hook(
        'view',
        `${(r.left - ox / this.dpr).toFixed(1)},${(r.top - oy / this.dpr).toFixed(1)},${(this.S / this.dpr).toFixed(4)}`,
      );
    }
    // test hook: the room the ปรับห้อง tool picked
    this.hook('editSel', String(this.editSel.value ?? ''));
    // test hook: where I stand (map px)
    const mx = Math.round(this.self.x);
    const my = Math.round(this.self.y);
    if (this.hookedMe[0] !== mx || this.hookedMe[1] !== my) {
      this.hookedMe = [mx, my];
      this.hook('me', `${mx},${my}`);
    }
    const all = this.c.house.desks.value;
    if (this.hookedDesks !== all) {
      this.hookedDesks = all;
      // test hook: the desks with an owner or a sitter, as chair:owner:sitter
      const desks = all
        .filter((k) => !k.room)
        .map((k) => `${k.chair}:${k.owner ? k.ownerName : ''}:${k.sit ? k.sitName : ''}`)
        .join(';');
      this.hook('desks', desks);
      // test hook: the desk tags on show (owner name per chair)
      const tags = all
        .filter((k) => k.owner && !k.room && k.sit !== k.owner)
        .map((k) => `${k.chair}:${k.ownerName}`)
        .join(';');
      this.hook('deskTags', tags);
      // test hook: the desks of private rooms (chair:owner)
      const rd = all
        .filter((k) => k.room)
        .map((k) => `${k.chair}:${k.ownerName}`)
        .join(';');
      this.hook('deskRooms', rd);
    }
    // test hook: the small pieces on each desk top (chair:count)
    const ix = this.index();
    if (ix.deskTop === undefined) {
      const tops = new Map<number, number>();
      for (const q of this.decor) if (q.desk !== undefined) tops.set(q.desk, (tops.get(q.desk) ?? 0) + 1);
      ix.deskTop = [...tops].map(([c, n]) => `${c}:${n}`).join(';');
    }
    this.hook('deskTop', ix.deskTop);
    // test hook: the desk I dress
    this.hook('deskEdit', String(this.deskEdit.value ?? ''));
    // test hook: am I sitting (on a chair or a bed)
    this.hook('sitting', this.self.sit ? '1' : '0');
    const z = this.zone.value.id;
    if (this.hooked.zone !== z) {
      this.hook('zone', z);
      this.hook('private', isPrivateZone(z) ? '1' : '0');
    }
  }

  /** The nearest free spot when the layout changes under someone standing in a wall (or off the land). */
  private unstick() {
    // (before the house has answered I stand where the engine began, not yet anywhere in this house: its welcome puts me at the entrance)
    if (!this.arrived) return;
    const me = this.self;
    const stuck = (x: number, y: number) => {
      const l = x - 5;
      const t = y - 4;
      const blocked = (s: A.Rect) => l < s[0] + s[2] && l + 10 > s[0] && t < s[1] + s[3] && t + 4 > s[1];
      return !boxOnLand(this.geo, l, t, 10, 4) || this.geo.solids.some(blocked);
    };
    if (!stuck(me.x, me.y)) return;
    const spot = nearestRadial(
      me,
      () => this.searchFloor(),
      (x, y) => !this.hits(x, y),
    );
    if (spot) {
      Object.assign(me, spot, { sit: false, moving: false });
      this.target = null;
      this.lastSig = '';
      return;
    }
    // nowhere near is free (left on the lawn that a fused plan took away): back at the house's arrival point
    Object.assign(me, entranceOf(this.layout), { sit: false, moving: false });
    this.target = null;
    this.lastSig = '';
  }

  setBuildMode(on: boolean) {
    this.endLook();
    this.buildMode = on;
    if (on) builderRules(); // Start the optional download before the first pointer gesture.
    this.buildGesture = null;
    this.setGhost(null);
    this.delPick.value = null;
    this.awaiting = false;
    this.buildTool.value = 'hand';
    this.editSel.value = null;
    this.cv.dataset.build = on ? '1' : '0';
    this.roomMenu.value = null;
    if (on) {
      this.keys.clear();
      this.target = null;
      this.panCx = this.camX + this.cv.width / this.S / 2;
      this.panCy = this.camY + this.cv.height / this.S / 2;
    }
  }

  /** The ที่ดิน tool: paint (false) or erase (true). Switching drops what was drawn and not yet confirmed. */
  setLandErase(on: boolean) {
    this.landErase.value = on;
    this.setBrushSize(this.brushSize.value);
  }

  setBrushSize(n: 1 | 2 | 3) {
    this.brushSize.value = n;
    this.clearPaint();
    this.buildGesture = null;
    this.setGhost(null);
    this.awaiting = false;
  }

  private clearPaint() {
    this.paint.add.clear();
    this.paint.del.clear();
    this.paintCount.value = 0;
  }

  /** Stamp the brush on a tile: its cells go into the paint set (or the erase set). */
  private stamp(t: { x: number; y: number }) {
    const n = this.brushSize.value;
    const lo = Math.floor((n - 1) / 2);
    const erase = this.landErase.value;
    const own = new Set<string>();
    for (const p of this.layout.land)
      for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) own.add(`${x},${y}`);
    for (let dy = 0; dy < n; dy++)
      for (let dx = 0; dx < n; dx++) {
        const k = `${t.x - lo + dx},${t.y - lo + dy}`;
        if (erase) {
          if (own.has(k)) this.paint.del.add(k);
        } else if (!own.has(k)) this.paint.add.add(k);
      }
    this.paintCount.value = this.paint.add.size + this.paint.del.size;
  }

  /** Every tile on the straight line between two tiles (a fast drag skips tiles). */
  private stampLine(a: { x: number; y: number }, b: { x: number; y: number }) {
    const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
    for (let i = 0; i <= steps; i++)
      this.stamp({ x: Math.round(a.x + ((b.x - a.x) * i) / steps), y: Math.round(a.y + ((b.y - a.y) * i) / steps) });
  }

  private cellsOf(set: Set<string>): [number, number][] {
    return [...set].map((k) => k.split(',').map(Number) as [number, number]);
  }

  /** The brush ghost: the painted tiles, checked as a whole by the same rule the house runs. */
  private paintGhost(pinned: boolean): BuildGhost | null {
    const cells = [...this.cellsOf(this.paint.add), ...this.cellsOf(this.paint.del)];
    if (!cells.length) return null;
    const xs = cells.map((c) => c[0]);
    const ys = cells.map((c) => c[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const rect = { x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1 };
    const c = checkLandPaint(this.layout, this.cellsOf(this.paint.add), this.cellsOf(this.paint.del), this.anchors());
    return {
      tool: 'land',
      rect,
      ok: c.ok,
      action: this.landErase.value ? 'remove' : 'add',
      ...(c.ok ? {} : { reason: c.reason }),
      pinned,
    };
  }

  /** The กำแพง tool: draw (false) or erase (true). */
  setWallErase(on: boolean) {
    this.wallErase.value = on;
    this.buildGesture = null;
    this.setGhost(null);
    this.awaiting = false;
  }

  /** The ห้องพร้อมใช้ tool: pick a template (its ghost then follows the pointer or the tap). */
  setPrefab(id: string | null) {
    this.prefabPick.value = id;
    this.planPick.value = null;
    this.buildTool.value = 'prefab';
    this.wallErase.value = false;
    this.editSel.value = null;
    this.buildGesture = null;
    this.setGhost(null);
    this.delPick.value = null;
    this.awaiting = false;
  }

  /**
   * The ห้องพร้อมใช้ tool, a whole plan: it has one fixed place, so its ghost appears there at once (already placed,
   * ready to confirm) and the camera goes to it.
   */
  setPlan(id: string) {
    const plan = planById(id, mapOf(A.MAP.ver));
    if (!plan) return;
    this.prefabPick.value = null;
    this.planPick.value = id;
    this.buildTool.value = 'prefab';
    this.wallErase.value = false;
    this.editSel.value = null;
    this.buildGesture = null;
    this.delPick.value = null;
    this.awaiting = false;
    // a house with no first house puts the plan beside what it has, where it fits (the real check is the server's)
    const found =
      mapOf(A.MAP.ver) === 'v3'
        ? planOffset(this.layout, this.anchors(), plan, MAX_DECOR, builderRules().checkPlan)
        : { dx: 0, dy: 0 };
    this.planShift = found ?? { dx: 0, dy: 0 };
    const b = planBounds(shiftPlan(plan, this.planShift.dx, this.planShift.dy));
    this.setGhost(this.makeGhost('plan', b, true));
    this.panCx = (b.x + b.w / 2) * TILE;
    this.panCy = (b.y + b.h / 2) * TILE;
    this.zoomGlide(1);
  }

  /** Where a template goes when the pointer is on this tile: its middle on the tile. */
  private prefabRectAt(tile: { x: number; y: number }): TileRect {
    const p = prefabById(this.prefabPick.value ?? '');
    const w = p?.w ?? 1;
    const h = p?.h ?? 1;
    return { x: tile.x - Math.floor(w / 2), y: tile.y - Math.floor(h / 2), w, h };
  }

  /** The room menu's "ปรับห้อง" / "ย้ายห้อง": switch to that tool with the room already picked (ปรับห้อง). */
  useRoomTool(id: number, tool: 'edit' | 'move') {
    this.setBuildTool(tool);
    if (tool === 'edit') this.editSel.value = id;
    this.roomMenu.value = null;
  }

  setBuildTool(t: BuildTool) {
    this.buildTool.value = t;
    this.clearPaint();
    this.landErase.value = false;
    this.planPick.value = null;
    this.wallErase.value = false;
    this.editSel.value = null;
    this.buildGesture = null;
    this.setGhost(null);
    this.delPick.value = null;
    this.awaiting = false;
  }

  /** The house refused a change: keep the ghost so it can be adjusted. */
  layoutRefused() {
    this.awaiting = false;
  }

  private anchors() {
    return this.decor.map((d) => ({ x: d.x, y: d.y }));
  }

  private makeGhost(tool: BuildGhost['tool'], rect: TileRect, pinned: boolean, room?: number): BuildGhost {
    const rules = builderRules();
    if ((tool === 'edit' || tool === 'move') && room !== undefined) {
      const c =
        tool === 'edit'
          ? rules.checkRoomEdit(this.layout, room, rect, this.anchors())
          : rules.checkRoomMove(this.layout, room, rect.x, rect.y, this.anchors());
      return { tool, rect, room, ok: c.ok, ...(c.ok ? {} : { reason: c.reason }), pinned };
    }
    if (tool === 'door') {
      const r = rules.toggleDoor(this.layout, rect.x, rect.y);
      return r.ok
        ? { tool, rect: r.rect, ok: true, action: r.action, pinned }
        : { tool, rect: { x: rect.x, y: rect.y, w: 1, h: 1 }, ok: false, reason: r.reason, pinned };
    }
    if (tool === 'wall') {
      const erase = this.wallErase.value;
      let c: Check = erase ? rules.checkWallDel(this.layout, rect) : rules.checkWall(this.layout, rect, this.anchors());
      // furniture bigger than its foot point: nothing solid may stand where the wall goes
      const px: A.Rect = [rect.x * TILE, rect.y * TILE, rect.w * TILE, rect.h * TILE];
      if (c.ok && !erase && this.decorFeet().some((f) => overlap(f, px))) c = { ok: false, reason: 'has_decor' };
      return { tool, rect, ok: c.ok, action: erase ? 'remove' : 'add', ...(c.ok ? {} : { reason: c.reason }), pinned };
    }
    if (tool === 'plan') {
      const plan = planById(this.planPick.value ?? '', mapOf(A.MAP.ver));
      if (!plan) return { tool, rect, ok: false, reason: 'bad_prefab', pinned };
      const { dx, dy } = this.planShift;
      let c: Check = rules.checkPlan(this.layout, this.anchors(), { t: 'room.plan', plan: plan.id, dx, dy }, MAX_DECOR);
      // furniture of the house standing in any room or corridor of the plan (its feet, not only its anchor)
      if (c.ok) {
        const at = shiftPlan(plan, dx, dy);
        const spots = [...at.corridors, ...at.rooms.map((r) => planRoom(r)!.rect)];
        const feet = this.decorFeet();
        if (spots.some((r) => feet.some((f) => overlap(f, [r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE]))))
          c = { ok: false, reason: 'has_decor' };
      }
      return { tool, rect, plan: plan.id, ok: c.ok, ...(c.ok ? {} : { reason: c.reason }), pinned };
    }
    if (tool === 'prefab') {
      const id = this.prefabPick.value;
      const p = id ? prefabById(id) : undefined;
      if (!p) return { tool, rect, ok: false, reason: 'bad_prefab', pinned };
      let c: Check = rules.checkPrefab(
        this.layout,
        this.anchors(),
        { t: 'room.prefab', prefab: p.id, x: rect.x, y: rect.y },
        MAX_DECOR,
      );
      // furniture of the house standing in the footprint (its feet), not only anchored inside it
      const px: A.Rect = [rect.x * TILE, rect.y * TILE, rect.w * TILE, rect.h * TILE];
      if (c.ok && this.decorFeet().some((f) => overlap(f, px))) c = { ok: false, reason: 'has_decor' };
      return { tool, rect, prefab: p.id, ok: c.ok, ...(c.ok ? {} : { reason: c.reason }), pinned };
    }
    if (tool === 'land') return this.paintGhost(pinned) ?? { tool, rect, ok: false, reason: 'bad_size', pinned };
    const c =
      tool === 'room'
        ? rules.checkRoom(this.layout, rect, this.anchors())
        : rules.checkCorridor(this.layout, rect, this.anchors());
    return { tool, rect, ok: c.ok, ...(c.ok ? {} : { reason: c.reason }), pinned };
  }

  /** One tile of real floor (what bare v3 land is painted with) at a tile; false when the floor art is not there. */
  private paintTile(g: CanvasRenderingContext2D, floor: number, tx: number, ty: number): boolean {
    const img = this.roomsImg;
    if (!img) return false;
    const f = floorStyle(floor);
    g.drawImage(img, f.x + 16, f.y + 16, TILE, TILE, tx * TILE, ty * TILE, TILE, TILE);
    return true;
  }

  private setGhost(g: BuildGhost | null) {
    const cur = this.ghost.value;
    const key = (x: BuildGhost | null) =>
      x
        ? `${x.tool}${x.action === 'remove' ? '-' : ''}:${x.rect.x},${x.rect.y},${x.rect.w},${x.rect.h}:${x.ok ? 'ok' : x.reason}:${x.pinned ? 1 : 0}${x.tool === 'land' ? `:${this.paintCount.value}` : ''}`
        : '';
    if (key(cur) === key(g)) return;
    this.ghost.value = g;
    // the page's hook leaves the count of painted tiles out: it says where the land is, not how it was drawn
    this.cv.dataset.ghost = key(g).replace(/^(land[^:]*:[^:]*:[^:]*:[^:]*):\d+$/, '$1');
  }

  private refreshGhost() {
    const g = this.ghost.value;
    if (g) this.setGhost(this.makeGhost(g.tool, g.rect, g.pinned, g.room));
  }

  /** The rectangle dragged from one tile to another: a room's footprint, or a straight 2-wide corridor. */
  private dragRect(
    tool: 'land' | 'room' | 'corridor',
    a: { x: number; y: number },
    b: { x: number; y: number },
  ): TileRect {
    if (tool === 'room' || tool === 'land')
      return {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        w: Math.abs(a.x - b.x) + 1,
        h: Math.abs(a.y - b.y) + 1,
      };
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    return dx >= dy
      ? { x: Math.min(a.x, b.x), y: a.y, w: Math.max(2, dx + 1), h: 2 }
      : { x: a.x, y: Math.min(a.y, b.y), w: 2, h: Math.max(2, dy + 1) };
  }

  /** A straight run of tiles from one tile to another (along the longer way): a wall to draw or erase. */
  private wallRect(a: { x: number; y: number }, b: { x: number; y: number }): TileRect {
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    return dx >= dy
      ? { x: Math.min(a.x, b.x), y: a.y, w: dx + 1, h: 1 }
      : { x: a.x, y: Math.min(a.y, b.y), w: 1, h: dy + 1 };
  }

  private tileAt(wx: number, wy: number) {
    return { x: Math.floor(wx / TILE), y: Math.floor(wy / TILE) };
  }

  /** The room under a client point (build mode) gets its menu. */
  private openRoomMenu(cx: number, cy: number) {
    const r = this.cv.getBoundingClientRect();
    const t = this.tileAt(((cx - r.left) * this.dpr + this.ox) / this.S, ((cy - r.top) * this.dpr + this.oy) / this.S);
    const room = this.layout.rooms.find((q) => this.inRect(q, t));
    this.roomMenu.value = room ? { id: room.id, x: cx, y: cy } : null;
  }

  private buildDown(e: PointerEvent, wx: number, wy: number) {
    this.roomMenu.value = null;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.ptr = { cx: e.clientX, cy: e.clientY };
    clearTimeout(this.pressTimer);
    if (e.pointerType !== 'mouse') {
      const pid = e.pointerId;
      const at = { x: e.clientX, y: e.clientY };
      this.pressTimer = window.setTimeout(() => {
        const g = this.buildGesture;
        if (!g || g.pid !== pid || g.moved) return;
        // a press that stayed in place: the room's menu, not a tap on the tool
        this.openRoomMenu(at.x, at.y);
        if (this.roomMenu.value) {
          this.buildGesture = null;
          this.setGhost(null);
        }
      }, LONG_PRESS_MS);
    }
    const tool = this.buildTool.value;
    const tile = this.tileAt(wx, wy);
    this.buildGesture = {
      pid: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      tile,
      moved: false,
      lx: e.clientX,
      ly: e.clientY,
    };
    try {
      this.cv.setPointerCapture(e.pointerId);
    } catch {}
    if (tool === 'land') {
      // the brush: a new stroke starts from what was painted before (confirm sends it all at once)
      this.stamp(tile);
      this.setGhost(this.makeGhost('land', this.ghostRect0, false));
    } else if (tool === 'room' || tool === 'corridor')
      this.setGhost(this.makeGhost(tool, this.dragRect(tool, tile, tile), false));
    else if (tool === 'prefab') {
      if (this.prefabPick.value) this.setGhost(this.makeGhost('prefab', this.prefabRectAt(tile), false));
    } else if (tool === 'door') this.setGhost(this.makeGhost('door', { x: tile.x, y: tile.y, w: 1, h: 1 }, true));
    else if (tool === 'wall') this.setGhost(this.makeGhost('wall', this.wallRect(tile, tile), false));
    else if (tool === 'del') this.pickToDelete(tile);
    else if (tool === 'edit') {
      const sel = this.layout.rooms.find((r) => r.id === this.editSel.value);
      const handle = sel ? this.handleAtEdge(sel, wx, wy) : null;
      if (sel && handle) {
        this.buildGesture!.handle = handle;
        this.buildGesture!.base = { x: sel.x, y: sel.y, w: sel.w, h: sel.h };
        this.buildGesture!.room = sel.id;
      } else {
        const hit = this.layout.rooms.find((r) => this.inRect(r, tile));
        this.editSel.value = hit?.id ?? null;
        this.setGhost(null);
      }
    } else if (tool === 'move') {
      const hit = this.layout.rooms.find((r) => this.inRect(r, tile));
      if (hit) {
        this.buildGesture!.room = hit.id;
        this.buildGesture!.base = { x: hit.x, y: hit.y, w: hit.w, h: hit.h };
      }
    }
  }

  private readonly ghostRect0: TileRect = { x: 0, y: 0, w: 1, h: 1 };

  private inRect(r: TileRect, t: { x: number; y: number }) {
    return t.x >= r.x && t.x < r.x + r.w && t.y >= r.y && t.y < r.y + r.h;
  }

  /** The middle of each edge of a room (map px), where the ปรับห้อง handles sit. */
  private edgeHandles(r: TileRect) {
    return [
      { id: 'l' as const, x: r.x * TILE, y: (r.y + r.h / 2) * TILE },
      { id: 'r' as const, x: (r.x + r.w) * TILE, y: (r.y + r.h / 2) * TILE },
      { id: 't' as const, x: (r.x + r.w / 2) * TILE, y: r.y * TILE },
      { id: 'b' as const, x: (r.x + r.w / 2) * TILE, y: (r.y + r.h) * TILE },
    ];
  }

  private handleAtEdge(r: TileRect, wx: number, wy: number): 'l' | 'r' | 't' | 'b' | null {
    const reach = (Math.max(HANDLE_HIT_PX, 18) * this.dpr) / this.S;
    let best: { id: 'l' | 'r' | 't' | 'b'; d: number } | null = null;
    for (const h of this.edgeHandles(r)) {
      const d = Math.hypot(wx - h.x, wy - h.y);
      if (d <= reach && (!best || d < best.d)) best = { id: h.id, d };
    }
    return best?.id ?? null;
  }

  private buildMove(e: PointerEvent) {
    if (!this.buildMode) return;
    this.ptr = { cx: e.clientX, cy: e.clientY };
    const tool = this.buildTool.value;
    const g = this.buildGesture;
    const w = this.ptrWorld();
    if (!g) {
      // a mouse hovering with the land tool: the plot follows it until it is placed
      if (tool === 'prefab' && w && this.prefabPick.value && e.pointerType === 'mouse' && !this.ghost.value?.pinned)
        this.setGhost(this.makeGhost('prefab', this.prefabRectAt(this.tileAt(w.x, w.y)), false));
      else if (tool === 'door' && w && e.pointerType === 'mouse' && !this.ghost.value?.pinned) {
        const t = this.tileAt(w.x, w.y);
        // only walls are worth showing while hovering
        const g = this.makeGhost('door', { x: t.x, y: t.y, w: 1, h: 1 }, false);
        this.setGhost(g.ok ? g : null);
      }
      return;
    }
    if (g.pid !== e.pointerId) return;
    if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < DRAG_SLOP) return;
    g.moved = true;
    if (tool === 'hand') {
      this.panCx -= ((e.clientX - g.lx) * this.dpr) / this.S;
      this.panCy -= ((e.clientY - g.ly) * this.dpr) / this.S;
      g.lx = e.clientX;
      g.ly = e.clientY;
      return;
    }
    if (!w) return;
    if (tool === 'land') {
      const at = this.tileAt(w.x, w.y);
      this.stampLine(g.lastTile ?? g.tile, at);
      g.lastTile = at;
      this.setGhost(this.makeGhost('land', this.ghostRect0, false));
    } else if (tool === 'room' || tool === 'corridor')
      this.setGhost(this.makeGhost(tool, this.dragRect(tool, g.tile, this.tileAt(w.x, w.y)), false));
    else if (tool === 'prefab') {
      if (this.prefabPick.value)
        this.setGhost(this.makeGhost('prefab', this.prefabRectAt(this.tileAt(w.x, w.y)), false));
    } else if (tool === 'wall')
      this.setGhost(this.makeGhost('wall', this.wallRect(g.tile, this.tileAt(w.x, w.y)), false));
    else if (tool === 'edit' && g.handle && g.base && g.room !== undefined) {
      // the dragged edge snaps to the nearest tile line; the others stay
      const b = g.base;
      const gx = Math.round(w.x / TILE);
      const gy = Math.round(w.y / TILE);
      const r = { ...b };
      if (g.handle === 'l') Object.assign(r, { x: gx, w: b.x + b.w - gx });
      else if (g.handle === 'r') r.w = gx - b.x;
      else if (g.handle === 't') Object.assign(r, { y: gy, h: b.y + b.h - gy });
      else r.h = gy - b.y;
      if (r.w < 1 || r.h < 1)
        return this.setGhost({ tool: 'edit', rect: r, room: g.room, ok: false, reason: 'too_small', pinned: false });
      this.setGhost(this.makeGhost('edit', r, false, g.room));
    } else if (tool === 'move' && g.base && g.room !== undefined) {
      const t = this.tileAt(w.x, w.y);
      const r = { ...g.base, x: g.base.x + t.x - g.tile.x, y: g.base.y + t.y - g.tile.y };
      this.setGhost(this.makeGhost('move', r, false, g.room));
    } else if (tool === 'move') {
      // not on a room: the floor pans
      this.panCx -= ((e.clientX - g.lx) * this.dpr) / this.S;
      this.panCy -= ((e.clientY - g.ly) * this.dpr) / this.S;
      g.lx = e.clientX;
      g.ly = e.clientY;
    }
  }

  private buildUp(e: PointerEvent) {
    const g = this.buildGesture;
    if (!this.buildMode || !g || g.pid !== e.pointerId) return;
    this.buildGesture = null;
    try {
      this.cv.releasePointerCapture(e.pointerId);
    } catch {}
    const tool = this.buildTool.value;
    if ((tool === 'edit' || tool === 'move') && g.moved) {
      const gh = this.ghost.value;
      if (gh) this.setGhost({ ...gh, pinned: true });
      return;
    }
    if (tool === 'wall') {
      // a drag keeps the line; a tap draws a short wall, or picks the whole wall under it to erase
      const t = g.tile;
      const hit = wallAt(this.layout, t.x, t.y);
      const rect = g.moved
        ? (this.ghost.value?.rect ?? this.wallRect(t, t))
        : this.wallErase.value
          ? (hit ?? { x: t.x, y: t.y, w: 1, h: 1 })
          : { x: t.x, y: t.y, ...TAP_WALL };
      this.setGhost(this.makeGhost('wall', rect, true));
      return;
    }
    if (tool === 'prefab') {
      // the room stays where the pointer was lifted; confirm places it
      if (!this.prefabPick.value) return;
      const w = this.ptrWorld();
      this.setGhost(this.makeGhost('prefab', this.prefabRectAt(w ? this.tileAt(w.x, w.y) : g.tile), true));
      return;
    }
    if (tool === 'land') {
      // the stroke ends; more strokes can follow before the one confirm
      this.setGhost(this.makeGhost('land', this.ghostRect0, true));
      return;
    }
    if (tool !== 'room' && tool !== 'corridor') return;
    // a tap makes a plot, room or corridor of a usual size around it; a drag keeps what was drawn
    const tile = g.tile;
    const rect = g.moved
      ? (this.ghost.value?.rect ?? this.dragRect(tool, tile, tile))
      : tool === 'room'
        ? { x: tile.x - Math.floor(TAP_ROOM.w / 2), y: tile.y - Math.floor(TAP_ROOM.h / 2), ...TAP_ROOM }
        : { x: tile.x, y: tile.y, ...TAP_CORRIDOR };
    this.setGhost(this.makeGhost(tool, rect, true));
  }

  private pickToDelete(tile: { x: number; y: number }) {
    const inside = (r: TileRect) => tile.x >= r.x && tile.x < r.x + r.w && tile.y >= r.y && tile.y < r.y + r.h;
    const room = this.layout.rooms.find(inside);
    if (room) {
      this.delPick.value = { kind: 'room', id: room.id, name: room.name || `ห้อง ${room.id}` };
      return;
    }
    const c = this.layout.corridors.find(inside);
    if (c) {
      this.delPick.value = { kind: 'corridor', id: c.id, name: 'ทางเดิน' };
      return;
    }
    const plot = this.layout.land.find(inside);
    if (!plot) {
      this.delPick.value = null;
      return;
    }
    const ok = builderRules().checkLandDel(this.layout, plot.id, this.anchors());
    this.delPick.value = {
      kind: 'land',
      id: plot.id,
      name: `ที่ดิน ${plot.w} × ${plot.h}`,
      ...(ok.ok ? {} : { reason: ok.reason }),
    };
  }

  /** Send the ghost to the house (the confirm button). The ghost stays until the house answers. */
  confirmGhost(): boolean {
    const gh = this.ghost.value;
    if (!gh?.ok || !gh.pinned || this.awaiting) return false;
    const { x, y, w, h } = gh.rect;
    const st = this.buildStyle;
    if (gh.tool === 'land') {
      const add = this.cellsOf(this.paint.add);
      const del = this.cellsOf(this.paint.del);
      this.c.house.send({ t: 'land.paint', ...(add.length ? { add } : {}), ...(del.length ? { del } : {}) });
    } else if (gh.tool === 'room')
      this.c.house.send({
        t: 'room.add',
        x,
        y,
        w,
        h,
        floor: st.floor,
        wall: st.wall,
        ...(st.name.trim() ? { name: st.name.trim() } : {}),
      });
    else if (gh.tool === 'plan' && gh.plan)
      this.c.house.send({
        t: 'room.plan',
        plan: gh.plan,
        ...(this.planShift.dx || this.planShift.dy ? { dx: this.planShift.dx, dy: this.planShift.dy } : {}),
      });
    else if (gh.tool === 'prefab' && gh.prefab) this.c.house.send({ t: 'room.prefab', prefab: gh.prefab, x, y });
    else if (gh.tool === 'door') this.c.house.send({ t: 'door.toggle', x, y });
    else if (gh.tool === 'wall') this.c.house.send({ t: gh.action === 'remove' ? 'wall.del' : 'wall.add', x, y, w, h });
    else if (gh.tool === 'move' && gh.room !== undefined) this.c.house.send({ t: 'room.move', id: gh.room, x, y });
    else if (gh.tool === 'edit' && gh.room !== undefined) this.sendEdit(gh.room, gh.rect);
    else this.c.house.send({ t: 'corridor.add', x, y, w, h, floor: st.floor });
    this.awaiting = true;
    return true;
  }

  private sendEdit(id: number, r: TileRect) {
    const st = this.editStyle;
    this.c.house.send({
      t: 'room.edit',
      id,
      x: r.x,
      y: r.y,
      w: r.w,
      h: r.h,
      floor: st.floor,
      wall: st.wall,
      name: st.name.trim(),
    });
    this.awaiting = true;
  }

  /** ปรับห้อง confirm: the dragged edge if there is one, else just the new name and styles. */
  confirmEdit(): boolean {
    const id = this.editSel.value;
    const room = this.layout.rooms.find((r) => r.id === id);
    if (!room || this.awaiting) return false;
    const gh = this.ghost.value;
    if (gh?.tool === 'edit') {
      if (!gh.ok || !gh.pinned) return false;
      this.sendEdit(room.id, gh.rect);
    } else this.sendEdit(room.id, room);
    return true;
  }

  cancelGhost() {
    this.clearPaint();
    this.setGhost(null);
    this.delPick.value = null;
    this.awaiting = false;
  }

  /** Delete what the delete tool picked (the panel asked "are you sure" first). Returns what was deleted. */
  confirmDelete(): { kind: 'room' | 'corridor' | 'land'; id: number; name: string } | null {
    const p = this.delPick.value;
    if (!p || p.reason) return null;
    this.c.house.send(
      p.kind === 'room'
        ? { t: 'room.del', id: p.id }
        : p.kind === 'land'
          ? { t: 'land.del', id: p.id }
          : { t: 'corridor.del', id: p.id },
    );
    this.delPick.value = null;
    return p;
  }

  /** What the builder draws over the map: a faint tile grid on the land plots, the ghost, the picked room. */
  private drawBuildTools(g: CanvasRenderingContext2D) {
    const px = 1 / this.S;
    g.lineWidth = Math.max(px, 0.5 * this.dpr * px);
    g.strokeStyle = 'rgba(255,255,255,.1)';
    g.beginPath();
    for (const p of this.layout.land) {
      for (let i = 1; i < p.w; i++) {
        g.moveTo((p.x + i) * TILE, p.y * TILE);
        g.lineTo((p.x + i) * TILE, (p.y + p.h) * TILE);
      }
      for (let j = 1; j < p.h; j++) {
        g.moveTo(p.x * TILE, (p.y + j) * TILE);
        g.lineTo((p.x + p.w) * TILE, (p.y + j) * TILE);
      }
    }
    g.stroke();
    const rect = (r: TileRect, fill: string, stroke: string) => {
      g.fillStyle = fill;
      g.fillRect(r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE);
      g.strokeStyle = stroke;
      g.lineWidth = Math.max(1.5 * this.dpr * px, px);
      g.strokeRect(r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE);
    };
    const gh = this.ghost.value;
    const planned0 = gh?.tool === 'plan' ? planById(gh.plan ?? '', mapOf(A.MAP.ver)) : undefined;
    const planned = planned0 && shiftPlan(planned0, this.planShift.dx, this.planShift.dy);
    if (gh && planned) {
      // the whole plan as it will look: land, the corridors and every room with its door and furniture
      const col = gh.ok ? '61,220,132' : '229,72,77';
      for (const r of planned.land) rect(r, `rgba(${col},.12)`, `rgba(${col},.45)`);
      for (const r of planned.corridors) rect(r, `rgba(${col},.35)`, `rgba(${col},.7)`);
      for (const pr of planned.rooms) {
        const q = planRoom(pr)!;
        const art = planRoomArt(pr);
        if (art) {
          g.globalAlpha = 0.78;
          g.drawImage(art, q.rect.x * TILE, q.rect.y * TILE);
          g.globalAlpha = 1;
        }
        rect(q.rect, `rgba(${col},.2)`, `rgba(${col},1)`);
      }
    }
    if (gh?.tool === 'prefab' && gh.prefab) {
      // the whole room as it will look: floor, walls, door and furniture
      const art = prefabArt(prefabById(gh.prefab)!);
      if (art) {
        g.globalAlpha = 0.78;
        g.drawImage(art, gh.rect.x * TILE, gh.rect.y * TILE);
        g.globalAlpha = 1;
      }
    }
    if (gh?.tool === 'land') {
      // the painted tiles as real floor, see-through (red when the house would refuse them, amber when erasing)
      const erase = gh.action === 'remove';
      const col = gh.ok ? (erase ? '242,185,46' : '61,220,132') : '229,72,77';
      const keys = erase ? this.paint.del : this.paint.add;
      const floor = this.layout.corridors[0]?.floor ?? 0;
      g.globalAlpha = 0.6;
      for (const k of keys) {
        const [tx, ty] = k.split(',').map(Number) as [number, number];
        if (!erase && gh.ok && this.paintTile(g, floor, tx, ty)) continue;
        g.fillStyle = `rgba(${col},.45)`;
        g.fillRect(tx * TILE, ty * TILE, TILE, TILE);
      }
      g.globalAlpha = 1;
      g.fillStyle = `rgba(${col},${erase ? 0.45 : 0.18})`;
      for (const k of keys) {
        const [tx, ty] = k.split(',').map(Number) as [number, number];
        g.fillRect(tx * TILE, ty * TILE, TILE, TILE);
      }
      if (!gh.ok && gh.reason) this.drawReason(g, gh.rect, LAYOUT_REASON_TH[gh.reason] ?? 'ทำไม่ได้ตรงนี้');
    } else if (gh && !planned) {
      const col = gh.ok ? (gh.action === 'remove' ? '242,185,46' : '61,220,132') : '229,72,77';
      rect(gh.rect, `rgba(${col},.32)`, `rgba(${col},${gh.pinned ? 1 : 0.7})`);
      // red: say why, right under the preview (the build panel shows the same words)
      if (!gh.ok && gh.reason) this.drawReason(g, gh.rect, LAYOUT_REASON_TH[gh.reason] ?? 'ทำไม่ได้ตรงนี้');
      if (gh.tool === 'room') {
        // the floor inside the walls
        const f = roomFloor(gh.rect);
        if (f.w > 0 && f.h > 0) {
          g.fillStyle = `rgba(255,255,255,.18)`;
          g.fillRect(f.x * TILE, f.y * TILE, f.w * TILE, f.h * TILE);
        }
      }
    }
    // moving a room: the furniture in it goes along in the ghost
    if (gh?.tool === 'move' && gh.room !== undefined && this.decorImg) {
      const old = this.layout.rooms.find((q) => q.id === gh.room);
      if (old) {
        const dx = (gh.rect.x - old.x) * TILE;
        const dy = (gh.rect.y - old.y) * TILE;
        g.globalAlpha = 0.65;
        for (const p of this.decor) {
          const d = this.itemOf(p);
          if (d && this.inRect(old, { x: Math.floor(p.x / TILE), y: Math.floor((p.y - 1) / TILE) }))
            drawDecor(g, this.decorImg, d, p.x + dx, p.y + dy, p.turn, p.flip, p.w, p.h);
        }
        g.globalAlpha = 1;
      }
    }
    const pick = this.delPick.value;
    if (pick) {
      const r =
        pick.kind === 'room'
          ? this.layout.rooms.find((q) => q.id === pick.id)
          : pick.kind === 'land'
            ? this.layout.land.find((q) => q.id === pick.id)
            : this.layout.corridors.find((q) => q.id === pick.id);
      if (r) rect(r, 'rgba(229,72,77,.3)', 'rgba(229,72,77,1)');
    }
    // ปรับห้อง: the picked room with a handle in the middle of each edge
    const sel = this.buildTool.value === 'edit' ? this.layout.rooms.find((q) => q.id === this.editSel.value) : null;
    if (sel) {
      g.strokeStyle = GOLD;
      g.lineWidth = Math.max(1.5 * this.dpr * px, px);
      g.strokeRect(sel.x * TILE, sel.y * TILE, sel.w * TILE, sel.h * TILE);
      const hs = (HANDLE_PX * 1.4 * this.dpr) / this.S;
      for (const h of this.edgeHandles(gh?.tool === 'edit' ? gh.rect : sel)) {
        g.fillStyle = '#fff';
        g.fillRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
        g.strokeRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
      }
    }
  }

  // ---------- dressing a desk top ("แต่งโต๊ะ"): small pieces on the surface of my own desk ----------

  /** The desk being dressed: its chair, its table and the surface the pieces may stand on. */
  private deskTarget() {
    const id = this.deskEdit.value;
    const chair = id === null ? undefined : this.decor.find((p) => p.id === id);
    const table = chair && deskTable(chair, this.decor);
    return chair && table ? { chair, table, surf: deskSurface(table) } : null;
  }

  /** Start (a chair id) or stop (null) dressing a desk: the camera comes to the desk and stays there. */
  setDeskEdit(chair: number | null) {
    this.endLook();
    this.cancelMove();
    this.deskPick.value = null;
    this.deskSel.value = null;
    this.deskDrag = null;
    if (chair === null) {
      this.deskEdit.value = null;
      if (this.deskZoom) this.zoomGlide(this.deskZoom);
      this.deskZoom = 0;
      return;
    }
    this.deskEdit.value = chair;
    const t = this.deskTarget();
    if (!t) {
      this.deskEdit.value = null;
      return;
    }
    this.keys.clear();
    this.target = null;
    this.panCx = t.table.x + 20;
    this.panCy = t.table.y - 8;
    if (this.zoomTo < 4) {
      this.deskZoom = this.zoomTo;
      this.zoomGlide(4);
    }
  }

  /** The small pieces lying on the desk being dressed (the ones put there and a PC set that came with the room). */
  private deskPieces(): PlacedDecor[] {
    const t = this.deskTarget();
    return t ? onDeskTop(t.chair, this.decor) : [];
  }

  /** Where a piece (catalog id, width) would stand with the pointer at (wx, wy), and whether the house would take it. */
  private deskSpotFor(item: string, wx: number, wy: number, ignore: number | null) {
    const t = this.deskTarget();
    const w = deskTopWidth(item);
    if (!t || w === undefined) return null;
    const sp = deskSpot(t.surf, w, wx, wy);
    const others = this.deskPieces()
      .filter((p) => p.id !== ignore)
      .map((p) => ({ x: p.x, base: p.y, w: deskTopWidth(p.item) ?? 0 }));
    const geometry = sp.inside && deskPlace(t.surf, { x: sp.x, base: sp.base, w }, others) === 'ok';
    // the house stops at DESK_MAX_ITEMS pieces; the ghost goes red then too (the house says why when it is tried)
    const ok = geometry && (ignore !== null || this.deskPieces().length < DESK_MAX_ITEMS);
    return { x: sp.x, base: sp.base, w, ok, geometry, inside: sp.inside };
  }

  /** The piece under a point; where pieces overlap the smallest wins (a clock in front of a big PC set is still reachable). */
  private deskPieceAt(wx: number, wy: number): PlacedDecor | null {
    let best: PlacedDecor | null = null;
    let bestArea = Number.POSITIVE_INFINITY;
    for (const p of this.deskPieces()) {
      const d = this.itemOf(p);
      if (!d) continue;
      const pic = decorSize(d, p.turn, p.w, p.h);
      if (wx < p.x || wx >= p.x + pic.w || wy < p.y - pic.h || wy >= p.y) continue;
      if (pic.w * pic.h < bestArea) {
        best = p;
        bestArea = pic.w * pic.h;
      }
    }
    return best;
  }

  private deskDown(e: PointerEvent, wx: number, wy: number) {
    if (this.moveDown(e)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.ptr = { cx: e.clientX, cy: e.clientY };
    const pick = this.deskPick.value;
    if (pick) {
      const sp = this.deskSpotFor(pick, wx, wy, null);
      const chair = this.deskEdit.value;
      if (sp?.geometry && chair !== null) {
        this.c.house.send({ t: 'decor.add', item: pick, x: sp.x, y: sp.base, desk: chair });
        this.deskPick.value = null;
      }
      return;
    }
    const hit = this.deskPieceAt(wx, wy);
    if (hit) {
      this.deskSel.value = hit.id;
      this.deskDrag = { id: hit.id, sx: e.clientX, sy: e.clientY, moved: false };
      try {
        this.cv.setPointerCapture(e.pointerId);
      } catch {}
      return;
    }
    const sel = this.decor.find((p) => p.id === this.deskSel.value);
    if (sel) {
      // a piece is selected: a press on the desk puts it there
      const sp = this.deskSpotFor(sel.item, wx, wy, sel.id);
      if (sp?.geometry) this.c.house.send({ t: 'decor.move', id: sel.id, x: sp.x, y: sp.base });
      else this.deskSel.value = null;
      return;
    }
    this.deskSel.value = null;
  }

  private deskMove(e: PointerEvent) {
    if (this.deskEdit.value === null) return;
    this.ptr = { cx: e.clientX, cy: e.clientY };
    const d = this.deskDrag;
    if (d && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) >= DRAG_SLOP) d.moved = true;
  }

  private deskUp(e: PointerEvent) {
    const d = this.deskDrag;
    this.deskDrag = null;
    if (!d?.moved || this.deskEdit.value === null) return;
    const w = this.ptrWorld();
    const p = this.decor.find((q) => q.id === d.id);
    if (!w || !p) return;
    this.ptr = { cx: e.clientX, cy: e.clientY };
    const sp = this.deskSpotFor(p.item, w.x, w.y, p.id);
    if (sp?.geometry && (sp.x !== p.x || sp.base !== p.y))
      this.c.house.send({ t: 'decor.move', id: p.id, x: sp.x, y: sp.base });
  }

  /** A short red label under a refused preview: the reason in Thai. */
  private drawReason(g: CanvasRenderingContext2D, r: TileRect, text: string) {
    const u = this.dpr / this.S;
    g.save();
    g.font = `${12 * u}px sans-serif`;
    g.textBaseline = 'top';
    const padX = 5 * u;
    const w = g.measureText(text).width + padX * 2;
    const h = 18 * u;
    const x = r.x * TILE;
    const y = (r.y + r.h) * TILE + 3 * u;
    g.fillStyle = 'rgba(160,30,36,.92)';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#fff';
    g.fillText(text, x + padX, y + 3 * u);
    g.restore();
  }

  /** The allowed area (green, dashed), the rest of the map dimmed, the selection and the ghost of the piece in hand. */
  private drawDeskEdit(g: CanvasRenderingContext2D, img: HTMLImageElement | null) {
    const t = this.deskTarget();
    if (!t) return;
    const s = t.surf;
    const px = this.dpr / this.S;
    const view = { x: this.camX - 4, y: this.camY - 4, w: this.cv.width / this.S + 8, h: this.cv.height / this.S + 8 };
    g.save();
    g.fillStyle = 'rgba(30,33,54,.28)';
    g.beginPath();
    g.rect(view.x, view.y, view.w, view.h);
    g.rect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
    g.fill('evenodd');
    g.fillStyle = 'rgba(45,181,99,.18)';
    g.fillRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
    g.setLineDash([3 * px, 2 * px]);
    g.lineWidth = 1.5 * px;
    g.strokeStyle = '#1D8A4A';
    g.strokeRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
    g.restore();
    const sel = this.decor.find((p) => p.id === this.deskSel.value);
    const sd = sel && this.itemOf(sel);
    if (sel && sd) {
      const pic = decorSize(sd, sel.turn, sel.w, sel.h);
      g.strokeStyle = GOLD;
      g.lineWidth = 1;
      g.strokeRect(sel.x - 0.5, sel.y - pic.h - 0.5, pic.w + 1, pic.h + 1);
    }
    // the ghost: the catalog piece in hand, or the selected piece being dragged
    const w = this.ptrWorld();
    const item = this.deskPick.value ?? (this.deskDrag?.moved || this.moveMode ? (sel?.item ?? null) : null);
    if (!w || !img || !item) return;
    const d = DECOR_BY_ID.get(item);
    const sp = this.deskSpotFor(item, w.x, w.y, this.deskPick.value ? null : (sel?.id ?? null));
    if (!d || !sp) return;
    const pic = decorSize(d, 0, undefined, undefined);
    const gx = sp.inside ? sp.x : Math.round(w.x - pic.w / 2);
    const gy = sp.inside ? sp.base : Math.round(w.y);
    const c = this.ghostCanvas(`${d.id}|${d.stage}|desk|${sp.ok}|.85`, pic.w, pic.h, decorLoaded(d), (cg) => {
      drawDecor(cg, img, d, 0, pic.h, 0, false);
      if (!sp.ok) {
        cg.globalCompositeOperation = 'source-atop';
        cg.fillStyle = 'rgba(229,72,77,.85)';
        cg.fillRect(0, 0, pic.w, pic.h);
      }
    });
    g.globalAlpha = 0.78;
    g.drawImage(c, gx, gy - pic.h);
    g.globalAlpha = 1;
    g.strokeStyle = sp.ok ? 'rgba(255,255,255,.8)' : '#E5484D';
    g.lineWidth = 1;
    g.strokeRect(gx - 0.5, gy - pic.h - 0.5, pic.w + 1, pic.h + 1);
  }

  setDecorMode(on: boolean) {
    this.endLook();
    this.decorMode = on;
    // test hook: the keys decorate (E picks up, R turns, F flips) once the panel's effect has switched this on
    this.hook('decorMode', on ? '1' : '0');
    // read the HUD again on the next frame: the catalog panel counts only in this mode
    this.hudAt = -HUD_READ_MS;
    if (!on) {
      this.carryCancel();
      this.cancelMove();
    }
    this.gesture = null;
    this.drag = null;
    this.endResize();
    if (on) {
      // the camera is free while decorating: start where it is; the player stays put
      this.keys.clear();
      this.target = null;
      this.panCx = this.camX + this.cv.width / this.S / 2;
      this.panCy = this.camY + this.cv.height / this.S / 2;
    } else {
      this.placing = null;
      this.selected.value = null;
      this.selBox.value = null;
      this.clearMulti();
      this.markDecor();
    }
  }

  /** Start placing a catalog item, or stop with null. */
  setPlacing(item: string | null) {
    const base = item ? DECOR_BY_ID.get(item) : undefined;
    // a tree is planted as a seedling
    const d = base && decorAs(base, decorNow());
    this.placing = d ? { d, turn: 0, flip: false } : null;
    if (d) {
      this.selected.value = null;
      this.clearMulti();
    }
    this.markDecor();
  }

  /** The next way a placed piece can face (see decorViews) when it still fits there, else null. */
  nextTurn(id: number): { turn: number; flip: boolean } | null {
    const p = this.decor.find((q) => q.id === id);
    const d = p && this.itemOf(p);
    if (!p || !d) return null;
    const v = decorNextView(d, p.turn ?? 0, !!p.flip);
    return this.validAt(d, v.turn, p.x, p.y, id, p.w, p.h) ? { turn: v.turn, flip: v.flip } : null;
  }

  /** Turn the piece being placed to its next view. */
  private turnPlacing() {
    if (!this.placing) return;
    const v = decorNextView(this.placing.d, this.placing.turn, this.placing.flip);
    this.placing.turn = v.turn;
    this.placing.flip = v.flip;
  }

  /** The world point under the pointer (map px), or null before it has moved over the map. */
  private ptrWorld(): { x: number; y: number } | null {
    if (!this.ptr) return null;
    const r = this.cv.getBoundingClientRect();
    return {
      x: ((this.ptr.cx - r.left) * this.dpr + this.ox) / this.S,
      y: ((this.ptr.cy - r.top) * this.dpr + this.oy) / this.S,
    };
  }

  /** The piece being placed or dragged, with its snapped spot: the pointer sits at the middle of its picture. */
  private ghostNow(): {
    d: DecorItem;
    turn: number;
    flip: boolean;
    x: number;
    y: number;
    /** drawn size, and the explicit size to pass on (undefined = the picture's own) */
    w: number;
    h: number;
    sw?: number;
    sh?: number;
  } | null {
    const r = this.sizing;
    if (r) return { d: r.d, turn: r.turn, flip: r.flip, x: r.x, y: r.top + r.h, w: r.w, h: r.h, sw: r.w, sh: r.h };
    const w = this.ptrWorld();
    if (!w) return null;
    if (this.drag) {
      const { d, turn, flip, dx, dy, w: sw, h: sh } = this.drag;
      const s = decorSize(d, turn, sw, sh);
      return { d, turn, flip, x: snap(w.x - dx), y: snap(w.y - dy), w: s.w, h: s.h, sw, sh };
    }
    const mv = this.moveMode;
    if (mv) {
      const s = decorSize(mv.d, mv.turn, mv.w, mv.h);
      return {
        d: mv.d,
        turn: mv.turn,
        flip: mv.flip,
        x: snap(w.x - s.w / 2),
        y: snap(w.y + s.h / 2),
        w: s.w,
        h: s.h,
        sw: mv.w,
        sh: mv.h,
      };
    }
    if (!this.placing) return null;
    const { d, turn, flip } = this.placing;
    const p = decorPic(d, turn);
    return { d, turn, flip, x: snap(w.x - p.w / 2), y: snap(w.y + p.h / 2), w: p.w, h: p.h };
  }

  /** Start looking around: the camera keeps the centre it has now. */
  private beginLook() {
    if (this.look) return;
    this.look = true;
    this.looking.value = true;
    this.hook('look', '1');
    this.panCx = this.camX + this.cv.width / this.S / 2;
    this.panCy = this.camY + this.cv.height / this.S / 2;
  }

  /** Follow me again (กลับมาที่ฉัน, or I started walking): the camera glides back. */
  endLook() {
    // a press that was still open can no longer pan or tap: the camera is going back
    this.lookPress = null;
    if (!this.look) return;
    this.look = false;
    this.looking.value = false;
    this.hook('look', '0');
    this.wake();
  }

  /** Whether the camera is free (looking around), for tests. */
  isLooking(): boolean {
    return this.look;
  }

  private lookMove(e: PointerEvent) {
    const l = this.lookPress;
    if (!l || l.pid !== e.pointerId) return;
    if (!l.panning) {
      if (Math.hypot(e.clientX - l.sx, e.clientY - l.sy) < LOOK_SLOP) return;
      l.panning = true;
      this.beginLook();
    }
    this.panCx -= ((e.clientX - l.lx) * this.dpr) / this.S;
    this.panCy -= ((e.clientY - l.ly) * this.dpr) / this.S;
    l.lx = e.clientX;
    l.ly = e.clientY;
  }

  private lookUp(e: PointerEvent) {
    const l = this.lookPress;
    if (!l || l.pid !== e.pointerId) return;
    this.lookPress = null;
    try {
      this.cv.releasePointerCapture(e.pointerId);
    } catch {}
    if (l.panning) return;
    const walking = this.target;
    this.activateAt(l.wx, l.wy, l.e);
    // a tap that sends me walking takes the camera back
    if (this.target && this.target !== walking) this.endLook();
  }

  /** While a piece is being moved, a press only aims the ghost; the drop happens on release (see moveUp). */
  private moveDown(e: PointerEvent): boolean {
    if (!this.moveMode) return false;
    if (e.pointerType === 'mouse' && e.button !== 0) return true;
    this.ptr = { cx: e.clientX, cy: e.clientY };
    this.moveTap = { pid: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, touch: e.pointerType !== 'mouse' };
    try {
      this.cv.setPointerCapture(e.pointerId);
    } catch {}
    return true;
  }

  private moveMoved(e: PointerEvent) {
    const t = this.moveTap;
    if (!this.moveMode) return;
    this.ptr = { cx: e.clientX, cy: e.clientY };
    if (t && t.pid === e.pointerId && Math.hypot(e.clientX - t.sx, e.clientY - t.sy) >= DRAG_SLOP) t.moved = true;
  }

  /** Release: a mouse click drops the piece; a finger drops it on a tap, and a drag only fine-tunes the ghost. */
  private moveUp(e: PointerEvent) {
    const t = this.moveTap;
    if (!t || t.pid !== e.pointerId) return;
    this.moveTap = null;
    try {
      this.cv.releasePointerCapture(e.pointerId);
    } catch {}
    if (!this.moveMode || (t.touch && t.moved)) return;
    this.ptr = { cx: e.clientX, cy: e.clientY };
    this.dropMoved();
  }

  /** Start carrying a placed piece on the pointer (the ย้าย button). */
  startMove(id: number): boolean {
    const p = this.decor.find((q) => q.id === id);
    const d = p && this.itemOf(p);
    if (!p || !d || !this.canDeleteId(id) || (!this.decorMode && this.deskEdit.value === null)) return false;
    this.placing = null;
    this.drag = null;
    this.gesture = null;
    this.moveMode = { id, d, turn: p.turn ?? 0, flip: !!p.flip, w: p.w, h: p.h };
    this.moving.value = { id, turns: this.deskEdit.value === null && decorHasTurns(d) };
    this.cv.dataset.moving = String(id);
    return true;
  }

  /** Esc or ยกเลิก: nothing was changed, nothing is sent. */
  cancelMove() {
    if (!this.moveMode) return;
    this.moveMode = null;
    this.moveTap = null;
    this.moving.value = null;
    this.cv.dataset.moving = '';
  }

  /** R / the หมุน button while moving: the next way it faces. */
  turnMoving() {
    const m = this.moveMode;
    if (!m || this.deskEdit.value !== null) return;
    const v = decorNextView(m.d, m.turn, m.flip);
    m.turn = v.turn;
    m.flip = v.flip;
  }

  /** Drop the piece being moved on its ghost: a valid spot sends the move and keeps it selected; a red one does nothing. */
  private dropMoved() {
    const m = this.moveMode;
    const p = m && this.decor.find((q) => q.id === m.id);
    const w = this.ptrWorld();
    if (!m || !p || !w) return;
    if (this.deskEdit.value !== null) {
      const sp = this.deskSpotFor(p.item, w.x, w.y, p.id);
      if (!sp?.geometry) return this.c.onMoveBlocked?.();
      this.c.house.send({ t: 'decor.move', id: p.id, x: sp.x, y: sp.base });
      this.deskSel.value = p.id;
    } else {
      const gh = this.ghostNow();
      if (!gh || !this.validAt(gh.d, gh.turn, gh.x, gh.y, p.id, gh.sw, gh.sh)) return this.c.onMoveBlocked?.();
      this.c.house.send({
        t: 'decor.move',
        id: p.id,
        x: gh.x,
        y: gh.y,
        ...(gh.turn !== (p.turn ?? 0) ? { turn: gh.turn } : {}),
        ...(gh.flip !== !!p.flip ? { flip: gh.flip } : {}),
      });
      this.decor = this.decor.map((q) =>
        q.id === p.id ? { ...q, x: gh.x, y: gh.y, turn: gh.turn, flip: gh.flip } : q,
      );
      this.selected.value = p.id;
      this.markDecor();
    }
    this.cancelMove();
  }

  private decorDown(e: PointerEvent, wx: number, wy: number) {
    if (this.moveDown(e)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.ptr = { cx: e.clientX, cy: e.clientY };
    // a handle of the selected stretch table wins over whatever lies under it
    const handle = this.placing ? null : this.handleAt(wx, wy);
    const sel = handle ? this.decor.find((q) => q.id === this.selected.value) : undefined;
    const sd = sel && this.itemOf(sel);
    if (handle && sel && sd) {
      const s = decorSize(sd, sel.turn, sel.w, sel.h);
      const hp = this.handlePoints({ x: sel.x, top: sel.y - s.h, w: s.w, h: s.h }).find((q) => q.id === handle)!;
      this.gesture = {
        kind: 'resize',
        id: sel.id,
        pid: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        lx: e.clientX,
        ly: e.clientY,
        // grab offset from the handle's centre, so the table does not jump under the finger
        dx: wx - hp.x,
        dy: wy - hp.y,
        moved: false,
      };
      this.sizing = {
        id: sel.id,
        d: sd,
        handle,
        x: sel.x,
        top: sel.y - s.h,
        w: s.w,
        h: s.h,
        turn: sel.turn ?? 0,
        flip: !!sel.flip,
      };
      try {
        this.cv.setPointerCapture(e.pointerId);
      } catch {}
      return;
    }
    // Shift + drag draws a selection box (a plain drag still pans, or moves the piece it starts on)
    if (!this.placing && e.pointerType === 'mouse' && e.shiftKey) {
      this.gesture = {
        kind: 'box',
        id: 0,
        pid: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        lx: e.clientX,
        ly: e.clientY,
        dx: 0,
        dy: 0,
        moved: false,
      };
      this.boxDrag = { a: { x: wx, y: wy }, b: { x: wx, y: wy } };
      try {
        this.cv.setPointerCapture(e.pointerId);
      } catch {}
      return;
    }
    const hit = this.placing ? null : this.decorAt(wx, wy);
    this.gesture = {
      kind: hit ? 'item' : 'pan',
      id: hit?.id ?? 0,
      pid: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      lx: e.clientX,
      ly: e.clientY,
      dx: hit ? wx - hit.x : 0,
      dy: hit ? wy - hit.y : 0,
      moved: false,
    };
    try {
      this.cv.setPointerCapture(e.pointerId);
    } catch {}
    // a long press (about 0.45 s) on a touch screen, then a drag, draws the box
    clearTimeout(this.pressTimer);
    if (e.pointerType !== 'mouse' && !this.placing) {
      const pid = e.pointerId;
      this.pressTimer = window.setTimeout(() => {
        const g = this.gesture;
        if (!g || g.pid !== pid || g.moved || g.kind === 'resize') return;
        g.kind = 'box';
        g.id = 0;
        this.boxDrag = { a: { x: wx, y: wy }, b: { x: wx, y: wy } };
        this.cv.dataset.boxArmed = '1';
        try {
          navigator.vibrate?.(12);
        } catch {}
      }, LONG_PRESS_MS);
    }
  }

  private decorMove(e: PointerEvent) {
    if (!this.decorMode) return;
    this.ptr = { cx: e.clientX, cy: e.clientY };
    const g = this.gesture;
    if (!g || g.pid !== e.pointerId) return;
    if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < DRAG_SLOP) return;
    g.moved = true;
    clearTimeout(this.pressTimer);
    if (g.kind === 'box') {
      const w = this.ptrWorld();
      if (w && this.boxDrag) this.boxDrag.b = w;
      return;
    }
    if (g.kind === 'resize') {
      const r = this.sizing;
      const w = this.ptrWorld();
      if (!r || !w) return;
      // the dragged edge follows the pointer; the top-left corner stays, so only width and height change
      const nw = r.handle === 's' ? r.w : snap(w.x - g.dx - r.x);
      const nh = r.handle === 'e' ? r.h : snap(w.y - g.dy - r.top);
      r.w = Math.max(STRETCH_MIN.w, Math.min(STRETCH_MAX.w, nw));
      r.h = Math.max(STRETCH_MIN.h, Math.min(STRETCH_MAX.h, nh));
      this.resizing.value = { w: r.w, h: r.h };
      return;
    }
    if (g.kind === 'item') {
      if (!this.drag) {
        const p = this.decor.find((q) => q.id === g.id);
        const d = p && this.itemOf(p);
        if (!p || !d) return;
        this.drag = { id: p.id, d, turn: p.turn ?? 0, flip: !!p.flip, dx: g.dx, dy: g.dy, w: p.w, h: p.h };
        this.clearMulti();
        this.selected.value = p.id;
      }
      return;
    }
    // dragging the floor pans the camera
    this.panCx -= ((e.clientX - g.lx) * this.dpr) / this.S;
    this.panCy -= ((e.clientY - g.ly) * this.dpr) / this.S;
    g.lx = e.clientX;
    g.ly = e.clientY;
  }

  private decorUp(e: PointerEvent) {
    const g = this.gesture;
    if (!g || g.pid !== e.pointerId) return;
    this.gesture = null;
    clearTimeout(this.pressTimer);
    try {
      this.cv.releasePointerCapture(e.pointerId);
    } catch {}
    if (g.kind === 'box') {
      const b = this.boxDrag;
      this.boxDrag = null;
      this.cv.dataset.boxArmed = '';
      if (g.moved && b) this.applyBox(boxOf(b.a.x, b.a.y, b.b.x, b.b.y));
      return;
    }
    if (g.kind === 'resize') {
      const r = this.sizing;
      const p = this.decor.find((q) => q.id === g.id);
      this.endResize();
      if (!r || !p || !g.moved) return;
      const y = r.top + r.h;
      const old = decorSize(r.d, r.turn, p.w, p.h);
      // a valid size is sent; anywhere else it snaps back
      if (this.validAt(r.d, r.turn, r.x, y, p.id, r.w, r.h) && (r.w !== old.w || r.h !== old.h)) {
        this.c.house.send({ t: 'decor.move', id: p.id, x: r.x, y, w: r.w, h: r.h });
        this.decor = this.decor.map((q) => (q.id === p.id ? { ...q, y, w: r.w, h: r.h } : q));
        this.markDecor();
      }
      return;
    }
    if (g.kind === 'item') {
      const gh = this.drag && this.ghostNow();
      const p = this.decor.find((q) => q.id === g.id);
      this.drag = null;
      if (!g.moved) {
        // with a box selection on, a click on a piece adds it to or takes it out of the selection
        if (this.multi.value.length) {
          this.toggleMulti(g.id);
          return;
        }
        this.selected.value = g.id;
        return;
      }
      // a valid spot moves it; anywhere else it snaps back
      if (gh && p && this.validAt(gh.d, gh.turn, gh.x, gh.y, p.id, gh.sw, gh.sh) && (gh.x !== p.x || gh.y !== p.y)) {
        this.c.house.send({ t: 'decor.move', id: p.id, x: gh.x, y: gh.y });
        // show it there at once; the server's answer replaces this list
        this.decor = this.decor.map((q) => (q.id === p.id ? { ...q, x: gh.x, y: gh.y } : q));
        this.markDecor();
      }
      return;
    }
    if (g.moved) return;
    if (!this.placing) {
      this.selected.value = null;
      this.clearMulti();
      return;
    }
    const gh = this.ghostNow();
    // test hook: the last spot a piece was dropped on, and whether it was allowed
    if (gh) this.cv.dataset.placeTry = `${gh.x},${gh.y}:${this.validAt(gh.d, gh.turn, gh.x, gh.y) ? 'ok' : 'no'}`;
    if (gh && this.validAt(gh.d, gh.turn, gh.x, gh.y)) {
      const { turn, flip } = gh;
      const layer = this.placeLayer.value;
      this.c.house.send({
        t: 'decor.add',
        item: gh.d.id,
        x: gh.x,
        y: gh.y,
        ...(turn ? { turn } : {}),
        ...(flip ? { flip } : {}),
        ...(layer ? { layer } : {}),
      });
    }
  }

  // ---------- the decorate tools: box selection, delete, copy ----------

  /** The owner of the desk this small piece belongs to (undefined: not a desk piece, or a desk nobody owns). */
  private deskPieceOwner(p: PlacedDecor): string | undefined {
    let chair: PlacedDecor | undefined;
    if (p.desk !== undefined) chair = this.decor.find((c) => c.id === p.desk);
    else if (deskTopWidth(p.item) !== undefined)
      chair = this.decor.find((c) => isDeskItem(c.item) && onDeskTop(c, this.decor).includes(p));
    return chair ? this.c.house.desks.value.find((d) => d.chair === chair.id)?.owner : undefined;
  }

  /** May I delete this piece? The house's rule: things on an owned desk are the owner's alone, else the room and decorate rights. */
  canDeleteId(id: number): boolean {
    const p = this.decor.find((q) => q.id === id);
    if (!p) return false;
    const owner = this.deskPieceOwner(p);
    if (owner) return owner === this.decorScope.uid;
    return this.gateSpot(p.x, p.y);
  }

  /** Take the pieces a box covers (only those I may delete) and remember how many were left out. */
  private applyBox(box: Box) {
    this.boxLast = box;
    const pieces: BoxPiece[] = [];
    for (const p of this.decor) {
      const d = this.itemOf(p);
      if (!d || p.desk !== undefined) continue;
      pieces.push({ id: p.id, x: p.x, y: p.y, w: decorSize(d, p.turn, p.w, p.h).w, rug: d.kind === 'floor' });
    }
    const ids = pickInBox(pieces, box, this.withRugs.value);
    const mine = ids.filter((id) => this.canDeleteId(id));
    this.multiSkipped.value = ids.length - mine.length;
    this.multi.value = mine;
    this.selected.value = null;
    this.markMulti();
  }

  /** "รวมพรม": take rugs along with the rest, or not, for the box already drawn. */
  setWithRugs(on: boolean) {
    this.withRugs.value = on;
    if (this.boxLast) this.applyBox(this.boxLast);
  }

  /** A click on a piece while a box selection is on: out of the selection if it is in, in if I may delete it. */
  private toggleMulti(id: number) {
    const cur = this.multi.value;
    if (cur.includes(id)) this.multi.value = cur.filter((x) => x !== id);
    else if (this.canDeleteId(id)) this.multi.value = [...cur, id];
    else this.multiSkipped.value += 1;
    if (!this.multi.value.length) this.clearMulti();
    else this.markMulti();
  }

  clearMulti() {
    if (this.multi.value.length) this.multi.value = [];
    this.multiSkipped.value = 0;
    this.boxLast = null;
    this.boxDrag = null;
    this.multiBox.value = null;
    this.markMulti();
  }

  private markMulti() {
    const v = this.multi.value.join(',');
    if (this.cv.dataset.multi !== v) this.cv.dataset.multi = v;
  }

  /** Delete / Backspace in decorate mode (and dressing a desk): the box selection, or the selected piece. True when it did. */
  private deleteKey(): boolean {
    if (this.deskEdit.value !== null) {
      const id = this.deskSel.value;
      if (id === null || !this.canDeleteId(id)) return false;
      deleteDecor(this.c.house, [id]);
      this.deskSel.value = null;
      return true;
    }
    if (!this.decorMode) return false;
    if (this.multi.value.length) {
      deleteDecor(this.c.house, this.multi.value);
      this.clearMulti();
      return true;
    }
    const id = this.selected.value;
    if (id === null || !this.canDeleteId(id)) return false;
    deleteDecor(this.c.house, [id]);
    this.selected.value = null;
    return true;
  }

  /**
   * Copy a piece to the first free spot that is valid by the same rules as placing one: to the right, to the left, then the
   * rows below and above. A desk piece stays on its desk (the owner's surface, no overlap, at most DESK_MAX_ITEMS). The
   * copy is selected when it arrives.
   */
  duplicate(id: number): 'ok' | 'nospot' | 'full' | 'denied' {
    const p = this.decor.find((q) => q.id === id);
    const d = p && this.itemOf(p);
    if (!p || !d) return 'denied';
    if (this.decor.length >= (this.areaShown ? AREA_DECOR_MAX : MAX_DECOR)) return 'full';
    const pic = decorSize(d, p.turn, p.w, p.h);
    const send = (x: number, y: number, desk?: number) => {
      this.c.house.send({
        t: 'decor.add',
        item: p.item,
        x,
        y,
        ...(p.turn ? { turn: p.turn } : {}),
        ...(p.flip ? { flip: true } : {}),
        ...(p.layer ? { layer: p.layer } : {}),
        ...(p.w !== undefined ? { w: p.w } : {}),
        ...(p.h !== undefined ? { h: p.h } : {}),
        ...(desk !== undefined ? { desk } : {}),
      });
      this.wantSel = { item: p.item, x, y, until: performance.now() + 4000 };
      return 'ok' as const;
    };
    const w = deskTopWidth(p.item);
    const chair =
      p.desk !== undefined
        ? this.decor.find((c) => c.id === p.desk)
        : w !== undefined
          ? this.decor.find((c) => isDeskItem(c.item) && onDeskTop(c, this.decor).includes(p))
          : undefined;
    if (chair && w !== undefined) {
      if (this.deskPieceOwner(p) !== this.decorScope.uid) return 'denied';
      const table = deskTable(
        chair,
        this.decor.filter((c) => c.id !== chair.id),
      );
      if (!table) return 'nospot';
      const mine = onDeskTop(chair, this.decor);
      if (mine.length >= DESK_MAX_ITEMS) return 'full';
      const surf = deskSurface(table);
      const others = mine.map((q) => ({ x: q.x, base: q.y, w: deskTopWidth(q.item) ?? 0 }));
      for (const db of [0, 4, -4, 8, -8])
        for (const dx of [w, -w])
          if (deskPlace(surf, { x: p.x + dx, base: p.y + db, w }, others) === 'ok')
            return send(p.x + dx, p.y + db, chair.id);
      return 'nospot';
    }
    const step = Math.max(pic.h, TILE);
    for (const k of [0, 1, -1, 2, -2, 3, -3])
      for (const dx of k === 0 ? [pic.w, -pic.w] : [0, pic.w, -pic.w]) {
        const x = p.x + dx;
        const y = p.y + k * step;
        if (this.validAt(d, p.turn ?? 0, x, y, undefined, p.w, p.h)) return send(x, y);
      }
    return 'nospot';
  }

  /** Of pieces about to be brought back by undo: the ones with no free spot now (the house does not know the catalog). */
  restoreBlocked(
    items: { id: number; item: string; x: number; y: number; turn?: number; w?: number; h?: number; desk?: number }[],
  ): number[] {
    const out: number[] = [];
    for (const it of items) {
      if (it.desk !== undefined) continue;
      const base = DECOR_BY_ID.get(it.item);
      const d = base && decorAs(base, decorNow());
      if (d && !this.validAt(d, it.turn ?? 0, it.x, it.y, undefined, it.w, it.h)) out.push(it.id);
    }
    return out;
  }

  private decorFeet(skip?: number): A.Rect[] {
    const out: A.Rect[] = [];
    for (const q of this.index().pieces) if (q.p.id !== skip) for (const f of q.solids) out.push(f);
    return out;
  }

  /** Who I am for furnishing: the same three facts the house's decorGate uses (default: unrestricted, until told). */
  private decorScope = { canDecorate: true, uid: '', staff: true };
  setDecorScope(s: { canDecorate: boolean; uid: string; staff: boolean }) {
    this.decorScope = s;
  }

  /** The owner of the owned room whose footprint holds this furniture foot (map px): the server's `ownerAt`. */
  private ownerAt(x: number, y: number): string | undefined {
    const tx = Math.floor(x / TILE);
    const ty = Math.floor((y - 1) / TILE);
    return this.layout.rooms.find((r) => r.owner && tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h)?.owner;
  }

  /** The server's decorGate for one spot: inside someone else's owned room only staff; elsewhere the general right. */
  private gateSpot(x: number, y: number): boolean {
    const { canDecorate, uid, staff } = this.decorScope;
    const owner = this.ownerAt(x, y);
    if (owner && owner !== uid && !staff) return false;
    return owner === uid || canDecorate;
  }

  /** The picture lies fully inside the inner floor of a room I own (what someone without the general right may use). */
  private inOwnFloor(d: DecorItem, x: number, y: number, pic: { w: number; h: number }): boolean {
    const mine = new Set(this.layout.rooms.filter((r) => r.owner === this.decorScope.uid).map((r) => r.id));
    return this.geo.rooms.some((r) => {
      if (!mine.has(r.id)) return false;
      const f = r.inner;
      const top = (d.kind === 'wall' ? r.footprint.y : f.y) * TILE;
      return x >= f.x * TILE && x + pic.w <= (f.x + f.w) * TILE && y - pic.h >= top && y <= (f.y + f.h) * TILE;
    });
  }

  /** The picture must lie inside the house, and a standing item's foot must be free. */
  private validAt(d: DecorItem, turn: number, x: number, y: number, skip?: number, sw?: number, sh?: number): boolean {
    const pic = decorSize(d, turn, sw, sh);
    // the same refusals the house gives: someone else's room, and no right to furnish outside a room of my own
    if (!this.gateSpot(x, y)) return false;
    const was = skip === undefined ? undefined : this.decor.find((p) => p.id === skip);
    if (was && !this.gateSpot(was.x, was.y)) return false;
    if (!this.decorScope.canDecorate && !this.inOwnFloor(d, x, y, pic)) return false;
    // pictures and boards hang on the back wall (the strip above the floor); everything else stands on the floor
    // (a fused building's back wall begins at y 32: above it are the block's south face and door)
    const top = d.kind === 'wall' ? (A.MAP.fused ? 32 : 4) : A.FY0;
    const foot = decorSolid(d, x, y, turn, sw, sh);
    // trees may also be planted on the lawn: anywhere on land (the map and every plot), as long as the trunk is clear
    if (d.grow || d.cat === 'vehicle' || this.c.house.area.value) {
      const bd = this.geo.bounds;
      if (d.cat === 'vehicle' && foot && !this.outdoors(foot[0] + foot[2] / 2, foot[1] + foot[3] / 2)) return false;
      if (x < bd.x0 || x + pic.w > bd.x1 || y - pic.h < bd.y0 || y > bd.y1) return false;
      if (foot && !boxOnLand(this.geo, foot[0], foot[1], foot[2], foot[3], 0)) return false;
    } else if (!(x >= A.FX0 && x + pic.w <= A.FX1 && y - pic.h >= top && y <= A.FY1) && !this.inRoomFloor(d, x, y, pic))
      return false;
    if (!foot) return true;
    return (
      !A.SOLIDS.some((s) => overlap(foot, s)) &&
      !this.geo.solids.some((s) => overlap(foot, s)) &&
      !this.decorBlocks(skip, foot, !!d.top)
    );
  }

  /** Walking and furnishing share the same feet until the list changes or a tree grows. */
  private decorBlocks(skip: number | undefined, foot: A.Rect, top: boolean): boolean {
    const ix = this.index();
    ix.blocked ??= indexFeet(ix.pieces);
    return ix.blocked(foot, top, skip);
  }

  /** Does the picture lie on the floor of one built room? (Pictures on a wall may reach up into its wall face.) */
  private inRoomFloor(d: DecorItem, x: number, y: number, pic: { w: number; h: number }): boolean {
    return this.geo.rooms.some((r) => {
      const f = r.inner;
      const top = (d.kind === 'wall' ? r.footprint.y : f.y) * TILE;
      return x >= f.x * TILE && x + pic.w <= (f.x + f.w) * TILE && y - pic.h >= top && y <= (f.y + f.h) * TILE;
    });
  }

  /**
   * The top-most placed item whose picture covers a map point. Rugs and mats (kind `floor`) lie under everything: they are drawn first, and their base is
   * usually lower than a sofa's standing on them, so by base alone a rug took the click from the sofa and the sofa could
   * not be sat on. A rug is picked only where nothing else stands.
   */
  private decorAt(wx: number, wy: number): PlacedDecor | null {
    return pickPiece(
      this.decor,
      (p) => {
        const d = this.itemOf(p);
        return d ? decorSize(d, p.turn, p.w, p.h) : null;
      },
      (p) => this.itemOf(p)?.kind === 'floor',
      wx,
      wy,
    );
  }

  private sitHold = false;
  private deskPush: { id: number; since: number; last: number } | null = null;
  /**
   * Walking into an office chair sits me there (the house still decides), but only on purpose: the step must go into
   * the chair from its open front, toward the desk (see walksIntoChair), and keep pushing for DESK_PUSH_MS. Brushing
   * past a chair sideways does nothing. One ask per contact: a refusal does not repeat while I keep pushing.
   */
  private bumpDeskChair(nx: number, ny: number) {
    if (!this.c.onDeskWalk || this.self.sit) return;
    const l = nx - 5;
    const t = ny - 4;
    const now = performance.now();
    for (const p of this.decor) {
      if (!isDeskItem(p.item) || !deskTableInFront(p, this.decor)) continue;
      const d = this.itemOf(p);
      const f = d && decorSolid(d, p.x, p.y, p.turn, p.w, p.h);
      if (!d || !f || l >= f[0] + f[2] + 1 || l + 10 <= f[0] - 1 || t >= f[1] + f[3] + 1 || t + 4 <= f[1] - 1) continue;
      const face = decorFacing(d, p.turn ?? 0, !!p.flip);
      if (!walksIntoChair(face, f, this.self, { x: nx, y: ny })) return;
      const push = this.deskPush;
      if (!push || push.id !== p.id || now - push.last > 150) this.deskPush = { id: p.id, since: now, last: now };
      else {
        push.last = now;
        if (now - push.since >= DESK_PUSH_MS && push.since >= 0) {
          push.since = -1;
          this.c.onDeskWalk(p.id);
        }
      }
      return;
    }
  }

  /** The office chair a desk piece belongs to: the chair itself, or the table or computer right in front of it. */
  private deskChairOf(p: PlacedDecor): PlacedDecor | null {
    if (p.desk !== undefined) return this.decor.find((c) => c.id === p.desk) ?? null;
    if (isDeskItem(p.item)) return deskTableInFront(p, this.decor) ? p : null;
    if (!p.item.startsWith('desk-') && !p.item.startsWith('pc-')) return null;
    const d = this.itemOf(p);
    const pic = d && decorSize(d, p.turn, p.w, p.h);
    if (!pic) return null;
    let best: PlacedDecor | null = null;
    let bestD = 1e9;
    for (const c of this.decor) {
      if (!isDeskItem(c.item) || !deskTableInFront(c, this.decor)) continue;
      const cd = this.itemOf(c);
      const cp = cd && decorSize(cd, c.turn, c.w, c.h);
      if (!cp) continue;
      const dx = Math.abs(c.x + cp.w / 2 - (p.x + pic.w / 2));
      const dy = c.y - p.y;
      if (dx > pic.w / 2 + 8 || dy < 0 || dy > 48) continue;
      if (dx + dy < bestD) {
        bestD = dx + dy;
        best = c;
      }
    }
    return best;
  }

  /** Where in the draw order a sitter goes: just before or after the seat they sit on (see seat.ts). */
  private seatKey(e: { x: number; y: number; sit: boolean }): number | undefined {
    if (!e.sit) return undefined;
    // someone asleep in a bed is drawn just after the bed (its blanket is drawn again over them)
    const bed = this.bedAt(e.x, e.y);
    if (bed) return bed.p.y + 0.5;
    const ix = this.index();
    for (const s of ix.sits) if (Math.abs(s.x - e.x) < 1.5 && Math.abs(s.y - e.y) < 1.5) return s.depth;
    // a chair of a board-game set (or a seat at a game spot): the sitter is drawn over the whole piece
    for (const q of ix.tabled)
      for (const s of this.seatsOf(q.p))
        if (Math.abs(s.x - e.x) < 1.5 && Math.abs(s.y - e.y) < 1.5)
          // two sitters on one piece: the one lower on screen is drawn last
          return seatDepth(q.p.y, s.order) + (s.y - q.p.y) * 1e-4;
    return undefined;
  }

  /** Is this sitter facing the camera on a seat (their whole front frame is drawn, legs and shoes included)? */
  private softSeatUnder(e: { x: number; y: number; sit: boolean; dir: Dir }): boolean {
    if (!e.sit || e.dir !== 'down') return false;
    const ix = this.index();
    for (const s of ix.sits) if (s.legs && Math.abs(s.x - e.x) < 1.5 && Math.abs(s.y - e.y) < 1.5) return true;
    // a cushion at a game spot that faces the camera
    for (const q of ix.tabled)
      for (const s of this.seatsOf(q.p))
        if (showsLegs(s.dir) && Math.abs(s.x - e.x) < 1.5 && Math.abs(s.y - e.y) < 1.5) return true;
    return false;
  }

  /** Sit down at the office chair with this furniture id (the house said yes). */
  sitAtChair(id: number): boolean {
    const p = this.decor.find((q) => q.id === id);
    const d = p && this.itemOf(p);
    if (!p || !d) return false;
    const pose = seatPose(p, decorPic(d, p.turn), decorFacing(d, p.turn ?? 0, !!p.flip));
    this.sitAt(pose.x, pose.y, pose.dir);
    this.sitHold = true;
    this.deskSeat = true;
    return true;
  }

  /** Who plays what now (uid → tag text and table), for the tag over their heads. */
  setPlaying(m: Map<string, { text: string; table: string }>) {
    this.playing = m;
    // test hook: who plays where, "uid:table;…"
    const v = [...m].map(([uid, t]) => `${uid}:${t.table}`).join(';');
    if (this.cv.dataset.playing !== v) this.cv.dataset.playing = v;
  }

  /** The house's tables changed: the live boards and tags of the board-game sets follow. */
  setTableList(list: TableSummary[]) {
    this.setTables = new Map(list.map((t) => [t.table, t]));
    // test hook: the positions the board-game sets are drawn from, "table:position;…" (empty position = an empty board)
    const v = list
      .filter((t) => t.board !== undefined)
      .map((t) => `${t.table}:${t.live ? t.board : ''}`)
      .join(';');
    if (this.cv.dataset.setBoards !== v) this.cv.dataset.setBoards = v;
  }

  /** What a board-game set shows now: the position of its table while a game runs, else an empty board. */
  private liveOf(p: PlacedDecor, d: DecorItem): SetLive | undefined {
    if (!d.boardSet || !p.table) return undefined;
    const t = this.setTables.get(p.table);
    if (d.boardSet === 'spy') {
      // a card lies in front of every seat that is taken (or of every seat while a round runs); the sofas ahead of the people are a layer of their own
      const me = this.self;
      const cards = this.seatsOf(p).reduce(
        (m, s) =>
          t?.live || this.takenBy(s.x, s.y) || (me.sit && Math.abs(s.x - me.x) < 1.5 && Math.abs(s.y - me.y) < 1.5)
            ? m | (1 << s.seat)
            : m,
        0,
      );
      return { cards, layer: 'back' };
    }
    if (!t?.live) return undefined;
    return { pos: t.board ?? null, pair: (t.rules as { pieces?: SetLive['pair'] }).pieces };
  }

  /**
   * The places to sit at a piece that plays a table (a board-game set, or one of the house's game spots), only while the
   * piece has its table. A table with fewer seats than the piece has places (a pok deng table of 3) leaves the rest unused.
   */
  private seatsOf(p: PlacedDecor): PieceSeat[] {
    if (!p.table) return [];
    const q = this.index().byId.get(p.id);
    // (a piece that is not the one in the list, such as a copy being tried out: nothing is kept for it)
    const own = q?.p === p ? q : undefined;
    const d = own ? own.d : this.itemOf(p);
    if (!d) return [];
    const made = (): PieceSeat[] =>
      d.boardSet === 'spy' ? spySeats(p) : d.boardSet ? setSeats(p) : d.gameSet ? gameSeats(d.gameSet, d.h, p) : [];
    const n = this.setTables.get(p.table)?.seats;
    if (!own) return n === undefined ? made() : made().filter((s) => s.seat < n);
    // callers only read the list, so the same one serves every frame
    own.seats ??= made();
    if (n === undefined) return own.seats;
    if (own.seatsN !== n || !own.seatsFor) {
      own.seatsN = n;
      own.seatsFor = own.seats.filter((s) => s.seat < n);
    }
    return own.seatsFor;
  }

  /** Does a click at (wx, wy) on this piece ask for its game card (a set anywhere on it, a game spot where it says)? */
  private isGameSpot(p: PlacedDecor, d: DecorItem, wx: number, wy: number): boolean {
    if (d.boardSet) return true;
    return !!d.gameSet && gameHit(d.gameSet, d.h, p, wx, wy);
  }

  /**
   * Sit on a chair of a game piece: the one asked for (table seat `want`, the first one unless asked otherwise) if nobody
   * sits there, else the free one nearest me. The answer is the table seat that chair is (null when every chair is taken
   * or the piece is gone).
   */
  sitAtSet(id: number, want = 0): PieceSeat | null {
    const p = this.decor.find((q) => q.id === id);
    if (!p) return null;
    const me = this.self;
    const seats = this.seatsOf(p);
    const mine = this.sittingAtSet(id) ?? undefined;
    const free = seats.filter((s) => !this.takenBy(s.x, s.y));
    const pick =
      mine ??
      free.find((s) => s.seat === want) ??
      free.sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
    if (!pick) return null;
    this.sitAt(pick.x, pick.y, pick.dir);
    return pick;
  }

  /** The chair of this piece I am sitting on, if any. */
  sittingAtSet(id: number): PieceSeat | null {
    const p = this.decor.find((q) => q.id === id);
    const me = this.self;
    if (!p || !me.sit) return null;
    return this.seatsOf(p).find((s) => Math.abs(s.x - me.x) < 1.5 && Math.abs(s.y - me.y) < 1.5) ?? null;
  }

  /** Is someone (not me) sitting on this table seat of a piece? A chair that is taken cannot be offered. */
  setSeatTaken(id: number, seat: number): boolean {
    const p = this.decor.find((q) => q.id === id);
    const s = p && this.seatsOf(p).find((x) => x.seat === seat);
    return !!s && this.takenBy(s.x, s.y);
  }

  /** Is every usable chair of this piece taken by someone else (so I cannot sit there)? */
  setFull(id: number): boolean {
    const p = this.decor.find((q) => q.id === id);
    if (!p || this.sittingAtSet(id)) return false;
    const seats = this.seatsOf(p);
    return seats.length > 0 && seats.every((s) => this.takenBy(s.x, s.y));
  }

  /** Walking up to a board-game set or a game spot (and stopping there) asks for its card once, until I walk away again. */
  private checkNearSet(me: { x: number; y: number; moving: boolean; sit: boolean }) {
    let found: { p: PlacedDecor; d: DecorItem } | null = null;
    if (!this.decorMode && !this.buildMode && !me.sit && this.c.onBoardSet) {
      for (const { p, d } of this.index().tabled) {
        const near = d.boardSet
          ? me.x > p.x - 8 && me.x < p.x + d.w + 8 && me.y > p.y - 4 && me.y < p.y + 12
          : !!d.gameSet && gameNear(d.gameSet, d.w, p, me.x, me.y);
        if (near) {
          found = { p, d };
          break;
        }
      }
    }
    if (!found) {
      if (!me.sit) this.nearSet = null;
      return;
    }
    if (this.nearSet === found.p.id || me.moving) return;
    this.nearSet = found.p.id;
    const r = this.cv.getBoundingClientRect();
    this.c.onBoardSet?.(found.p.id, {
      x: Math.round(r.left + ((found.p.x + found.d.w / 2) * this.S - this.ox) / this.dpr),
      y: Math.round(r.top + ((found.p.y - found.d.h) * this.S - this.oy) / this.dpr),
    });
  }

  /** Double click on a seat or futon: sit (facing as the piece is turned) or lie down, unless someone is there. */

  private updateNearUse(me: { x: number; y: number; sit: boolean }, now: number) {
    if (now - this.nearUseAt < 120) return;
    this.nearUseAt = now;
    const hit =
      this.level || this.decorating || this.buildMode || me.sit || this.c.blocked?.()
        ? null
        : (this.usable?.nearestUse(this.index().pieces, me, (p) => this.plotLabel(p)) ?? null);
    this.hook('nearUse', hit ? hit.label : '');
    const cur = this.nearUse.value;
    if (!hit) {
      if (cur) this.nearUse.value = null;
    } else if (!cur || cur.id !== hit.p.id || cur.label !== hit.label)
      this.nearUse.value = { id: hit.p.id, label: hit.label };
  }

  /** Hold a food or drink in a hand for a while (the others see it too); '' puts it away. */
  hold(id: string, ms = HOLD_MS) {
    this.holding.value = id;
    this.holdUntil = id ? performance.now() + ms : 0;
  }

  /** E: use the nearest usable piece, the same as a double click on it. False when none is within reach. */
  useNearby(): boolean {
    if (this.level || this.decorating || this.buildMode) return false;
    // an action is playing out (a pose that ends by itself): E waits for it
    if (this.later) return true;
    // holding a food or a drink: E eats or drinks it (the pose lasts a moment, then it is gone)
    if (this.holding.value && !this.c.blocked?.()) {
      this.sip();
      return true;
    }
    const hit = this.usable?.nearestUse(this.index().pieces, this.self, (p) => this.plotLabel(p));
    if (!hit) return false;
    const { p, d, kind } = hit;
    if (kind === 'lamp') this.c.house.send({ t: 'decor.set', id: p.id, on: !p.on });
    else if (kind === 'grab') this.grab(p, d);
    else if (kind === 'plot') this.tendPlot(p);
    else if (kind === 'appliance') {
      this.faceFront(p, d);
      return openAppliance(this.c.house, d.id);
    } else if (kind === 'fish') {
      // sit on the fishing chair, then fish from it with the rod in the hand
      if (!this.useDecorSeat(p, d, 'sit')) return false;
      this.pose.value = '';
      this.setPose('fish');
    } else if (kind === 'chop') {
      this.faceFront(p, d);
      if (this.pose.value !== kind) this.setPose(kind);
      this.say('🪵 ได้ฟืน 1 ท่อน');
    } else if (kind === 'board') return !!this.c.onSpot?.('board');
    else if (kind === 'eat') {
      const pic = decorPic(d, p.turn);
      if (this.warpTo(p.x + pic.w / 2, p.y + 6)) this.startActivity('eat');
    } else return this.useDecorSeat(p, d, kind);
    return true;
  }

  /** Something that happens a moment from now (the end of a pose): cleared when it runs. */
  private later: { at: number; run: () => void } | null = null;

  /** Eat or drink what I hold: the phone frames with the food or drink at the mouth, then it is gone for everyone. */
  private sip() {
    const id = this.holding.value;
    if (this.pose.value !== 'sip') this.setPose('sip');
    const ms = POSE_DEFS.sip.ms * 12;
    this.holdUntil = performance.now() + ms + 400;
    this.later = {
      at: performance.now() + ms,
      run: () => {
        if (this.pose.value === 'sip') this.pose.value = '';
        if (this.holding.value === id) this.hold('');
      },
    };
  }

  /** The fridge and the coffee machine: face it, reach out at chest height and pull back, then hold what was taken (no window). */
  private grab(p: PlacedDecor, d: DecorItem) {
    const pic = decorPic(d, p.turn);
    this.warpTo(p.x + pic.w / 2, p.y + 6);
    this.self.dir = 'up';
    const coffee = applianceOf(d.id) === 'coffee';
    const snacks = ['corn', 'carrot', 'tomato', 'apple', 'banana', 'orange', 'strawberry'];
    const id = coffee ? 'coffee' : snacks[Math.floor(Math.random() * snacks.length)]!;
    this.pose.value = '';
    this.setPose('grab');
    this.later = {
      at: performance.now() + POSE_DEFS.grab.ms * 6,
      run: () => {
        if (this.pose.value !== 'grab') return;
        this.pose.value = '';
        this.hold(id);
      },
    };
  }

  /** The garden plot a placed veg-plot piece stands for: the pieces in the order they were placed take the plots in order. */
  private plotIndex(p: PlacedDecor): number {
    return this.plotSoil().findIndex((s) => s.id === p.id);
  }

  /** The soil pieces that are the garden's plots, in their order. */
  private plotSoil(): PlacedDecor[] {
    return this.index()
      .pieces.filter((q) => q.d.id.startsWith('fm-soil'))
      .map((q) => q.p)
      .sort((a, b) => a.id - b.id)
      .slice(0, GARDEN_SIZE);
  }

  /**
   * What grows in an area's plots, drawn on their soil (ADR 0053): a shoot when planted, bigger after each watering,
   * full when it can be picked. The house's own garden is shown as before.
   */
  private plotCrops(list: DrawItem[]) {
    const life = this.c.house.life?.value;
    if (!life || !this.c.house.area.value) return;
    const now = this.c.house.serverNow?.() ?? Date.now();
    this.plotSoil().forEach((p, i) => {
      const plot = life.plots[i];
      if (!plot) return;
      const id = `tree-crop-${plot.crop}`;
      const item = DECOR_BY_ID.get(id);
      if (!item) {
        void ensurePacks([id]).then(() => this.wake());
        return;
      }
      const stage = plotStep(plot, now) === 'harvest' ? GROW_STAGES : 1 + plot.drops;
      const grown = (days: number) => decorAs(item, decorNow() - days * DAY_MS);
      const d = grown(stage - 1);
      // the next picture is fetched while this one shows: the crop must not blink away when it grows
      decorLoaded(grown(stage));
      list.push({ y: p.y, o: p.y + 0.1, dec: { d, x: p.x + Math.round((TILE - d.w) / 2), turn: 0 } });
    });
  }

  /** The prompt at a veg plot: what E does there, by the state of its soil (null for a piece with no plot). */
  private plotLabel(p: PlacedDecor): string | null {
    const i = this.plotIndex(p);
    const life = this.c.house.life?.value;
    if (i < 0 || !life) return null;
    const plot = life.plots[i];
    if (!plot) return 'ขุดดินและปลูกผัก';
    const now = this.c.house.serverNow?.() ?? Date.now();
    const step = plotStep(plot, now);
    return step === 'water'
      ? 'รดน้ำ'
      : step === 'harvest'
        ? 'เก็บผัก'
        : `ผักกำลังโต อีก ${Math.ceil((plot.ready - now) / 1000)} วิ`;
  }

  /** E at a veg plot: dig and plant in empty soil, water a dry one, pick a grown crop; the pose is picked by the soil. */
  private tendPlot(p: PlacedDecor) {
    const i = this.plotIndex(p);
    const life = this.c.house.life?.value;
    if (i < 0 || !life) return;
    const plot = life.plots[i];
    const now = this.c.house.serverNow?.() ?? Date.now();
    const pic = decorPic(DECOR_BY_ID.get(p.item)!, p.turn);
    // behind this soil, facing what grows there; from its front, the next E would be for the row in front of it
    this.warpTo(p.x + pic.w / 2, p.y - 12);
    this.self.dir = 'down';
    const step = plot ? plotStep(plot, now) : 'plant';
    if (step === 'grow') return;
    const pose = step === 'plant' ? 'dig' : step === 'water' ? 'water' : 'harvest';
    const crop = CROPS[i % CROPS.length]!;
    this.pose.value = '';
    this.setPose(pose);
    this.later = {
      at: performance.now() + (step === 'plant' ? 1800 : POSE_DEFS[pose].ms * 12),
      run: () => {
        if (this.pose.value !== pose) return;
        this.pose.value = '';
        const send = (action: LifeAction) => this.c.house.send({ t: 'life', action });
        if (step === 'plant') send({ kind: 'plant', plot: i, crop });
        else if (step === 'water') send({ kind: 'water', plot: i });
        else {
          send({ kind: 'harvest', plot: i });
          if (plot) this.hold(plot.crop);
        }
      },
    };
  }

  /** Step to the front of a piece and look at it, so a tall piece never hides me while I use it. */
  private faceFront(p: PlacedDecor, d: DecorItem) {
    const pic = decorPic(d, p.turn);
    this.warpTo(p.x + pic.w / 2, p.y + 6);
    this.self.dir = 'down';
  }

  private useDecorSeat(p: PlacedDecor, d: DecorItem, use: 'sit' | 'sleep'): boolean {
    const pic = decorPic(d, p.turn);
    if (use === 'sleep') {
      const bed = { x: p.x + pic.w / 2, y: p.y - 10 };
      if (this.takenBy(bed.x, bed.y)) return false;
      this.sitAt(bed.x, bed.y, 'down');
      this.startActivity('sleep');
      this.autoPhone = false;
      this.pose.value = 'sleep';
      return true;
    }
    const pose = seatSlots(p, pic, decorFacing(d, p.turn ?? 0, !!p.flip), d.swing ?? 1).find(
      (s) => !this.takenBy(s.x, s.y),
    );
    if (!pose) return false;
    this.sitAt(pose.x, pose.y, pose.dir);
    return true;
  }

  private startActivity(a: Activity) {
    this.activity.value = a;
    this.activityAt = { x: this.self.x, y: this.self.y };
  }

  /** Test hook: where each placed piece's middle is on screen (client px), as "item:x,y;item:x,y". */
  private markDecorScreen(ix: DecorIndex) {
    const r = this.box!;
    // Test hooks: where every piece is on screen. Only a browser driven by a test reads them, and they are a string of
    // every piece that changes with each step of the camera, so they are written only there, and only when a piece or
    // the view changed.
    const was = this.hookedScreen;
    if (
      AUTOMATED &&
      (was[0] !== ix ||
        was[1] !== this.ox ||
        was[2] !== this.oy ||
        was[3] !== this.S ||
        was[4] !== r.left ||
        was[5] !== r.top ||
        was[6] !== this.dpr)
    ) {
      this.hookedScreen = [ix, this.ox, this.oy, this.S, r.left, r.top, this.dpr];
      const out: string[] = [];
      const legacy: string[] = [];
      for (const { p, w, h } of ix.pieces) {
        const x = Math.round(r.left + ((p.x + w / 2) * this.S - this.ox) / this.dpr);
        const y = Math.round(r.top + ((p.y - h / 2) * this.S - this.oy) / this.dpr);
        if (p.by === LEGACY_BY) legacy.push(`${p.item}:${x},${y}@${p.x},${p.y}#${p.id}`);
        else out.push(`${p.item}:${x},${y}`);
      }
      this.hook('decorScreen', out.join(';'));
      // the house's own furniture, in the same form, with its place on the map: "item:screenX,screenY@x,y#id"
      this.hook('legacyScreen', legacy.join(';'));
    }
    // test hook: where the corner resize handle is on screen (client px), empty when none shows
    const hb = this.handleBox();
    const hp = hb && this.handlePoints(hb)[0]!;
    const hv = hp
      ? `${Math.round(r.left + (hp.x * this.S - this.ox) / this.dpr)},${Math.round(r.top + (hp.y * this.S - this.oy) / this.dpr)}`
      : '';
    this.hook('decorHandle', hv);
  }

  /** Keep the floating toolbar's spot (client px, top middle of the selected piece) up to date. */
  private placeToolbar(ready: boolean) {
    const p =
      ready && this.decorMode && !this.drag && !this.moveMode
        ? this.decor.find((q) => q.id === this.selected.value)
        : undefined;
    const d = p && this.itemOf(p);
    let box: { x: number; y: number } | null = null;
    if (p && d) {
      // while resizing, the bar follows the live size
      const rz = this.sizing?.id === p.id ? this.sizing : null;
      const pic = rz ?? decorSize(d, p.turn, p.w, p.h);
      const top = rz ? rz.top : p.y - pic.h;
      const r = this.box ?? this.cv.getBoundingClientRect();
      box = {
        x: Math.round(r.left + ((p.x + pic.w / 2) * this.S - this.ox) / this.dpr),
        y: Math.round(r.top + (top * this.S - this.oy) / this.dpr),
      };
    }
    const cur = this.selBox.value;
    if (box?.x !== cur?.x || box?.y !== cur?.y) this.selBox.value = box;
    // the piece being moved was removed by someone else: stop
    if (this.moveMode && !this.decor.some((q) => q.id === this.moveMode?.id)) this.cancelMove();
    // a piece just copied: select it as soon as it is on the map
    const w = this.wantSel;
    if (w) {
      const m =
        performance.now() > w.until ? null : this.decor.find((q) => q.item === w.item && q.x === w.x && q.y === w.y);
      if (m) {
        if (this.deskEdit.value !== null) this.deskSel.value = m.id;
        else if (this.decorMode) this.selected.value = m.id;
      }
      if (m || performance.now() > w.until) this.wantSel = null;
    }
    // the bar over the box selection: above the top of what was taken
    const top = (ids: number[]) => {
      const rs = this.box ?? this.cv.getBoundingClientRect();
      let x0 = Number.POSITIVE_INFINITY;
      let x1 = Number.NEGATIVE_INFINITY;
      let y0 = Number.POSITIVE_INFINITY;
      for (const id of ids) {
        const q = this.decor.find((c) => c.id === id);
        const dd = q && this.itemOf(q);
        if (!q || !dd) continue;
        const pc = decorSize(dd, q.turn, q.w, q.h);
        x0 = Math.min(x0, q.x);
        x1 = Math.max(x1, q.x + pc.w);
        y0 = Math.min(y0, q.y - pc.h);
      }
      if (!Number.isFinite(x0)) return null;
      return {
        x: Math.round(rs.left + (((x0 + x1) / 2) * this.S - this.ox) / this.dpr),
        y: Math.round(rs.top + (y0 * this.S - this.oy) / this.dpr),
      };
    };
    const mb = ready && this.decorMode && this.multi.value.length ? top(this.multi.value) : null;
    const mc = this.multiBox.value;
    if (mb?.x !== mc?.x || mb?.y !== mc?.y) this.multiBox.value = mb;
    const ds =
      ready && this.deskEdit.value !== null && this.deskSel.value !== null && !this.moveMode
        ? top([this.deskSel.value])
        : null;
    const dc = this.deskBox.value;
    if (ds?.x !== dc?.x || ds?.y !== dc?.y) this.deskBox.value = ds;
  }

  private tryMove(dx: number, dy: number) {
    const nx = this.self.x + dx;
    const ny = this.self.y + dy;
    if (this.level) {
      if (canWalk(this.level, nx, ny)) Object.assign(this.self, { x: nx, y: ny });
      return;
    }
    if (!this.hits(nx, ny) || this.hits(this.self.x, this.self.y)) {
      this.self.x = nx;
      this.self.y = ny;
    } else {
      this.bumpDeskChair(nx, ny);
      // stopped by the door of a locked room: offer to knock
      const room = this.barrier(nx - 5, ny - 4, 10, 4) ?? this.lockedDoorAt(nx - 5, ny - 4, 10, 4);
      if (room?.meet) {
        // a locked meeting room is knocked on with the meeting's own card
        if (this.meetBump.value !== roomZone(room.id)) this.offerMeetKnock(roomZone(room.id));
      } else if (room && this.bump.value !== room.id) {
        this.bumpAt = { x: this.self.x, y: this.self.y };
        this.bump.value = room.id;
      }
      // the built-in meeting room's door while it is locked: offer to knock
      if (!room && !this.meetBump.value && this.meetDoorAt(nx - 5, ny - 4, 10, 4)) this.offerMeetKnock('meet');
    }
  }

  private zoneAt(x: number, y: number): A.Zone {
    if (this.level) return this.zone.value;
    for (const z of A.ZONES) {
      const r = z.r;
      if (x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3]) return z;
    }
    for (const z of this.geo.zones) {
      const r = z.r;
      if (x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3]) return this.geoZones.get(z.id)!;
    }
    if (x >= A.FX0 && x < A.FX1 && y >= A.FY0 && y < A.FY1) return A.UNDER;
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    // a corridor is still the yard to everyone else (same id); only the chip names it
    if (
      this.layout.corridors.some(
        (c) => (c.floor ?? 0) === 0 && tx >= c.x && tx < c.x + c.w && ty >= c.y && ty < c.y + c.h,
      )
    )
      return CORRIDOR_ZONE;
    // (a fused building has no yard: the doorway between the block and the under-house belongs to the under-house)
    // (a v3 house has no yard either: what is outside its rooms is walkway)
    return A.MAP.fused ? A.UNDER : A.MAP.base ? A.YARD : CORRIDOR_ZONE;
  }

  // ---------- cars ----------
  /** Furniture ids of the cars that someone sits in, kept from the house's list. */
  private liveCars = new Set<number>();
  private carsSeen: ReadonlyMap<number, CarState> | null = null;
  private carBackSeen: object | null = null;
  /** The car I am driving. */
  private driving: (DriveState & { id: number; item: string; sent: number; moved: boolean; shake: number }) | null =
    null;
  /** Where other people's moving cars are drawn: they glide toward the last report. */
  private carGlide = new Map<number, { x: number; y: number }>();
  private carNext: number | null = null;
  private carZones = new Map<number, A.Zone>();

  /** The cars in use where I am: cars are of the house, and an area (ADR 0053) has none that can be sat in. */
  private carsHere(): ReadonlyMap<number, CarState> {
    return this.c.house.area.value ? NO_CARS : this.c.house.cars.value;
  }

  private myCar(): { id: number; seat: number } | null {
    const sid = this.c.house.sid.value;
    for (const car of this.carsHere().values()) {
      const seat = car.seats.indexOf(sid);
      if (seat >= 0) return { id: car.id, seat };
    }
    return null;
  }

  /** The item of a placed car and where it is now; null when there is no such car. */
  private carPlace(id: number): { item: string; pose: CarPose } | null {
    const p = this.decor.find((d) => d.id === id);
    if (this.c.house.area.value || !p || !carSeats(p.item)) return null;
    if (this.driving?.id === id) return { item: p.item, pose: this.driving };
    const at = this.c.house.cars.value.get(id)?.at;
    const pose = at ?? { x: p.x, y: p.y, turn: p.turn ?? 0 };
    const shown = at ? this.carGlide.get(id) : undefined;
    return { item: p.item, pose: shown ? { ...pose, ...shown } : pose };
  }

  private carZoneOf(id: number): A.Zone {
    let z = this.carZones.get(id);
    if (!z) {
      z = { id: carZone(id), name: 'ในรถ', r: [0, 0, 0, 0], act: null };
      this.carZones.set(id, z);
    }
    return z;
  }

  /** Is this point out of doors, where a car may go? */
  private outdoors(x: number, y: number): boolean {
    if (x >= A.FX0 && x < A.FX1 && y >= A.FY0 && y < A.FY1) return false;
    const inside = (r: A.Rect) => x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3];
    if (A.ZONES.some((z) => z.id !== 'yard' && inside(z.r)) || this.geo.zones.some((z) => inside(z.r))) return false;
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    return ![...this.layout.rooms, ...this.layout.corridors].some(
      (c) => (c.floor ?? 0) === 0 && tx >= c.x && tx < c.x + c.w && ty >= c.y && ty < c.y + c.h,
    );
  }

  /** What stands where my car would be. */
  private carBlocked(id: number, item: string, at: CarPose, from: CarPose): Blocker | null {
    const box = carBox(item, at);
    const [l, t, w, h] = box;
    if (!boxOnLand(this.geo, l, t, w, h)) return 'wall';
    for (const x of [l, l + w / 2, l + w - 1])
      for (const y of [t, t + h / 2, t + h - 1]) if (!this.outdoors(x, y)) return 'wall';
    const blocked = (s: A.Rect) => overlap(box, s);
    if (A.SOLIDS.some(blocked) || this.geo.solids.some(blocked)) return 'wall';
    if (this.doors.some((d) => doorSolids(d).some(blocked))) return 'wall';
    if (this.decorBlocks(undefined, box, false)) return 'wall';
    for (const other of this.liveCars) {
      const c = other === id ? null : this.carPlace(other);
      if (c && blocked(carBox(c.item, c.pose))) return 'wall';
    }
    const riders = new Set([...this.c.house.cars.value.values()].flatMap((c) => c.seats));
    const before = carBox(item, from);
    for (const e of this.around()) {
      if (riders.has(e.sid)) continue;
      const feet: A.Rect = [e.tx - 5, e.ty - 4, 10, 4];
      // someone already under the car (they joined there) does not hold it for good
      if (overlap(box, feet) && !overlap(before, feet)) return 'person';
    }
    return null;
  }

  /** One frame of the cars: follow who sits where, and drive mine. True while I sit in one. */
  private updateCars(dt: number, now: number, vx: number, vy: number): boolean {
    const cars = this.carsHere();
    if (cars !== this.carsSeen) {
      this.carsSeen = cars;
      const ids = [...cars.keys()];
      if (ids.length !== this.liveCars.size || ids.some((id) => !this.liveCars.has(id))) {
        this.liveCars = new Set(ids);
        this.idx = null;
      }
    }
    for (const [id, car] of cars) {
      const at = car.at;
      if (!at) {
        this.carGlide.delete(id);
        continue;
      }
      const g = this.carGlide.get(id);
      const d = g ? Math.hypot(at.x - g.x, at.y - g.y) : 0;
      if (!g || d > 200) this.carGlide.set(id, { x: at.x, y: at.y });
      else if (d > 0.5) {
        const step = Math.min(d, Math.max(80, d * 7) * dt);
        g.x += ((at.x - g.x) / d) * step;
        g.y += ((at.y - g.y) / d) * step;
      }
    }
    const mine = this.myCar();
    const me = this.self;
    if (!mine) {
      this.driving = null;
      return false;
    }
    const place = this.carPlace(mine.id);
    if (!place) return false;
    const back = this.c.house.carBack.value;
    if (back !== this.carBackSeen) {
      this.carBackSeen = back;
      if (this.driving && back?.id === mine.id)
        Object.assign(this.driving, { x: back.x, y: back.y, turn: back.turn, speed: 0, moved: false });
    }
    if (mine.seat !== 0) this.driving = null;
    else if (this.driving?.id !== mine.id)
      this.driving = { ...place.pose, speed: 0, id: mine.id, item: place.item, sent: 0, moved: false, shake: 0 };
    const car = this.driving;
    if (car) {
      const want = this.decorMode || this.buildMode || this.c.blocked?.() ? null : steer(vx, vy);
      if (want !== null || car.speed) {
        const from = { x: car.x, y: car.y, turn: car.turn };
        const { state, hit } = drive(car.item, car, want, dt, (p) => this.carBlocked(car.id, car.item, p, from));
        const changed = state.x !== car.x || state.y !== car.y || state.turn !== car.turn;
        if (hit && (car.speed > 20 || (want !== null && !car.speed && now - car.shake > 900))) {
          car.shake = now;
          this.carSay.value = { text: hit === 'person' ? 'หยุดรอ มีคนอยู่ข้างหน้า' : 'ปึ้ก!' };
        }
        Object.assign(car, state);
        if (changed) car.moved = true;
      }
      // tell the house five times a second while it moves, and once more when it has halted
      if (car.moved && (!car.speed || now - car.sent >= 200)) {
        car.sent = now;
        car.moved = !!car.speed;
        this.c.house.send({
          t: 'car.drive',
          x: Math.round(car.x),
          y: Math.round(car.y),
          turn: car.turn,
          ...(car.speed ? {} : { stop: true }),
        });
      }
    }
    // those inside are where the car is (the camera follows them, and others are told as for any walk)
    const [x, y, w, h] = carBox(place.item, this.driving ?? place.pose);
    me.x = x + w / 2;
    me.y = y + h - 2;
    me.sit = false;
    me.moving = false;
    return true;
  }

  private carMoving(id: number): boolean {
    return this.driving?.id === id ? this.driving.speed > 0 : !!this.c.house.cars.value.get(id)?.at;
  }

  /** The car to show a card for: mine, or the nearest one I could get into. */
  private lookForCar() {
    const me = this.self;
    let id = this.myCar()?.id ?? 0;
    const inside = !!id;
    if (!inside && !this.level && !this.decorMode && !this.buildMode && !this.c.house.area.value) {
      let best = CAR_REACH;
      for (const p of this.decor) {
        if (!carSeats(p.item)) continue;
        const c = this.carPlace(p.id)!;
        const [x, y, w, h] = carBox(c.item, c.pose);
        const d = Math.hypot(Math.max(x - me.x, 0, me.x - x - w), Math.max(y - me.y, 0, me.y - y - h));
        if (d < best) {
          best = d;
          id = p.id;
        }
      }
    }
    this.carNext = !inside && id ? id : null;
    const p = id ? this.decor.find((d) => d.id === id) : undefined;
    let next: CarView | null = null;
    if (p) {
      const sids = this.c.house.cars.value.get(id)?.seats ?? Array<null>(carSeats(p.item)).fill(null);
      const own = this.c.house.sid.value;
      next = {
        id,
        item: p.item,
        inside,
        moving: this.carMoving(id),
        seats: sids.map((sid) => {
          if (sid === null) return null;
          const e = sid === own ? this.c.me : this.c.house.ents.get(sid);
          return { sid, pid: e ? ensurePerson(e.uid, e.name, e.look) : '', name: e?.name ?? '?', me: sid === own };
        }),
      };
    }
    if (JSON.stringify(next) !== JSON.stringify(this.car.peek())) this.car.value = next;
  }

  /** Get into the car I stand by, or move to a seat of mine. */
  boardCar(seat?: number) {
    const id = this.myCar()?.id ?? this.carNext;
    if (!id || this.fallen()) return;
    if (this.carMoving(id)) this.carSay.value = { text: 'รอรถจอดก่อน' };
    else this.c.house.send({ t: 'car.in', id, ...(seat === undefined ? {} : { seat }) });
  }

  leaveCar() {
    const mine = this.myCar();
    if (!mine || this.fallen()) return;
    const place = this.carPlace(mine.id);
    if (!place) return;
    if (this.carMoving(mine.id)) {
      this.carSay.value = { text: 'รอรถจอดก่อน' };
      return;
    }
    const spot = exitSpots(place.item, place.pose).find((s) => !this.hits(s.x, s.y));
    if (!spot) {
      this.carSay.value = { text: 'ข้างรถไม่มีที่ลง ขยับรถก่อน' };
      return;
    }
    this.driving = null;
    this.self.x = spot.x;
    this.self.y = spot.y;
    this.c.house.send({ t: 'car.out' });
  }

  /** E: get out of my car, or into the one beside me. False when there is neither. */
  carKey(): boolean {
    if (this.myCar()) this.leaveCar();
    else if (this.carNext) this.boardCar();
    else return false;
    return true;
  }

  /** The names of the people in each car, over it; a wheel marks the driver. */
  private drawCarTags(g: CanvasRenderingContext2D, d: number, S: number, ox: number, oy: number) {
    const own = this.c.house.sid.value;
    const talking = this.c.mesh.speaking.value;
    g.font = `600 ${Math.round(11.5 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
    g.textBaseline = 'middle';
    let hook = '';
    for (const car of this.carsHere().values()) {
      const c = this.carPlace(car.id);
      if (!c) continue;
      const size = carPicture(c.item, c.pose.turn);
      const cx = Math.round((c.pose.x + size.w / 2) * S - ox);
      let y = Math.round((c.pose.y - size.h) * S - oy) - 4 * d;
      hook += `${hook ? ';' : ''}${car.id}:${Math.round(c.pose.x)},${Math.round(c.pose.y)},${c.pose.turn}`;
      for (let seat = car.seats.length - 1; seat >= 0; seat--) {
        const sid = car.seats[seat];
        if (sid === null || sid === undefined) continue;
        const name = sid === own ? this.c.me.name : (this.c.house.ents.get(sid)?.name ?? '');
        const wheel = seat === 0 ? 13 * d : 0;
        const w = g.measureText(name).width + 12 * d + wheel;
        const h = 17 * d;
        const x = cx - w / 2;
        y -= h + 2 * d;
        rrect(g, x, y, w, h, 6 * d, 'rgba(255,255,255,.92)');
        if (sid === own ? this.c.media.mic.value && this.c.media.loud.value : talking.has(sid)) {
          g.strokeStyle = TALK;
          g.lineWidth = 2 * d;
          g.beginPath();
          g.roundRect(x, y, w, h, 6 * d);
          g.stroke();
        }
        if (wheel) {
          const wx = x + 11 * d;
          const wy = y + h / 2;
          g.strokeStyle = '#3A3F5C';
          g.lineWidth = 1.4 * d;
          g.beginPath();
          g.arc(wx, wy, 4.5 * d, 0, Math.PI * 2);
          for (const a of [Math.PI / 2, -0.4, Math.PI + 0.4]) {
            g.moveTo(wx, wy);
            g.lineTo(wx + Math.cos(a) * 4.5 * d, wy + Math.sin(a) * 4.5 * d);
          }
          g.stroke();
        }
        g.fillStyle = '#3A3F5C';
        g.fillText(name, x + 6 * d + wheel, y + h / 2 + 0.5);
      }
    }
    // test hook: every car with people in it, and where it is drawn
    this.hook('cars', hook);
  }

  // ---------- fight mode ----------

  private workRoom(zone: string): boolean {
    let w = this.workRooms;
    if (!w || w.layout !== this.layout || w.decor !== this.decor) {
      const chairs = this.decor.filter((p) => isDeskItem(p.item));
      w = { layout: this.layout, decor: this.decor, zones: workZones(this.layout.rooms, chairs) };
      this.workRooms = w;
    }
    return w.zones.has(zone);
  }

  private fallen(): boolean {
    const house = this.c.house;
    return (house.fightMe.peek()?.downUntil ?? 0) > Date.now() && !house.house.peek()?.fight?.off;
  }

  /** The house judges every hit; this only decides whether to offer the button. */
  private updateFight() {
    const house = this.c.house;
    const mine = house.fightMe.peek();
    const now = Date.now();
    const down = mine ? Math.ceil(Math.max(0, mine.downUntil - now) / 1000) : 0;
    this.fightDown.value = house.house.peek()?.fight?.off ? 0 : down;
    if (this.shopOpen.peek() && (!mine || house.house.peek()?.fight?.off)) this.openShop('');
    const zone = this.zone.value.id;
    this.canHit.value =
      !!mine &&
      !this.myCar() &&
      fightPaused({
        dnd: dndOn(now),
        focus: this.c.status() === 'focus',
        call: this.c.inCall() || !!this.c.pair() || !!house.myGroup(),
        house: house.house.peek()?.fight,
        place: this.isMeetZone(zone) ? 'meet' : this.workRoom(zone) ? 'work' : 'other',
      }) === null;
    // a shop piece of the house within reach (E opens it), and the guard key held
    const me = this.self;
    this.nearShop.value =
      !!mine &&
      this.canHit.peek() &&
      this.decor.some(
        (p) => FIGHT_SHOP_DECOR.includes(p.item) && Math.hypot(p.x - me.x, p.y - me.y) <= FIGHT_STALL_REACH,
      );
    const guarding = this.guarding(now);
    if (this.wasGuarding && !guarding && this.guardHeld) this.guardLatch = false;
    this.wasGuarding = guarding;
    if (!this.canHit.peek() && (this.guardHeld || guarding)) this.guard(false);
    this.tickGuard();
  }
  private wasGuarding = false;

  /** What I hold (reads the bag signal, so a screen that calls it follows the bag). */
  get held(): FightItemId {
    return heldItem(this.c.house.fightBag.value);
  }

  /** What I hold now (the bag says; bare hands when nothing). */
  private heldNow(): FightItemId {
    return heldItem(this.c.house.fightBag.peek());
  }

  /** Am I guarding at `t` (ms, Date.now)? The house keeps the time; this is only its answer on this clock. */
  guarding(t = Date.now()): boolean {
    return (this.c.house.fightMeX.peek()?.guardUntil ?? 0) > t;
  }

  /** The F key or the hit button: at most one use each gap of what I hold, and only the house says whether it lands. */
  hit() {
    const now = performance.now();
    const held = FIGHT_ITEMS[this.heldNow()];
    if (held.kind === 'worn') return;
    if (!this.canHit.peek() || this.fightDown.peek() || this.guarding() || now - this.hitAt < held.gapMs) return;
    this.hitAt = now;
    this.sync(now, true);
    this.c.house.send({ t: 'fight.hit' });
    const to = facingVector(this.facing);
    const sid = this.c.house.sid.peek();
    this.jolts.set(sid, joltAlong({ x: 0, y: 0 }, to, now, false));
    this.swings.set(sid, this.nextSwing(sid, now, held.id));
    this.hot.set(sid, Date.now());
    this.wake();
  }

  /** Hold the guard key or button (true) or let go (false). The house times the guard; this only asks. */
  guard(on: boolean) {
    const requested = this.guardHeld && this.guardLatch;
    this.guardHeld = on;
    if (!on) {
      this.guardLatch = false;
      // A quick tap can end before the server acknowledges the start.
      if (requested || this.guarding()) this.c.house.send({ t: 'fight.block', on: false });
      return;
    }
    if (!this.canHit.peek() || this.fightDown.peek() || this.shopOpen.peek()) return;
    this.guardLatch = true;
    this.tickGuard();
  }

  /** While the guard is held: ask for it as soon as the rest is over (once; a guard that ran its time needs a new press). */
  private tickGuard() {
    if (!this.guardHeld || !this.guardLatch) return;
    const x = this.c.house.fightMeX.peek();
    const t = Date.now();
    if ((x?.guardUntil ?? 0) > t) return;
    if ((x?.restUntil ?? 0) > t) return;
    if (this.guardAsked && t - this.guardAsked < 400) return;
    this.guardAsked = t;
    this.c.house.send({ t: 'fight.block', on: true });
  }
  private guardAsked = 0;

  /** The slot keys, B (the shop at hand) and G (guard): only while my fight mode is on. */
  private fightKey(e: KeyboardEvent): boolean {
    if (
      !this.c.house.fightMe.peek() ||
      this.c.house.house.peek()?.fight?.off ||
      this.decorMode ||
      this.buildMode ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return false;
    if (e.repeat) return e.code === 'KeyG' || e.code === 'KeyB' || e.code === 'KeyQ' || /^Digit[1-3]$/.test(e.code);
    const digit = /^Digit([1-3])$/.exec(e.code);
    if (digit) {
      this.c.house.send({ t: 'fight.slot', i: Number(digit[1]) - 1 });
      return true;
    }
    if (e.code === 'KeyQ') {
      const bag = this.c.house.fightBag.peek();
      const next = [1, 2, 0].map((d) => (bag.sel + d) % 3).find((i) => i === 0 || bag.slots[i - 1]) ?? 0;
      this.c.house.send({ t: 'fight.slot', i: next });
      return true;
    }
    if (e.code === 'KeyB') {
      this.openShop(this.shopOpen.peek() ? '' : 'quick');
      return true;
    }
    if (e.code === 'KeyG') {
      this.guard(true);
      return true;
    }
    return false;
  }

  openShop(at: '' | 'stall' | 'quick') {
    if (at && this.guardHeld) this.guard(false);
    else if (at && this.guarding()) this.c.house.send({ t: 'fight.block', on: false });
    this.shopOpen.value = at;
  }

  private nextSwing(sid: number, now: number, item: FightItemId): Swing {
    const n = (this.swingCount.get(sid) ?? 0) + 1;
    this.swingCount.set(sid, n);
    return { at: now, item, n };
  }

  private fightSwing(from: number, item: FightItemId) {
    // (the house tells everybody of every blow, also those on another map)
    const who = this.c.house.ents.get(from);
    if (who && !this.onMyMap(who)) return;
    this.hot.set(from, Date.now());
    if (from !== this.c.house.sid.peek()) this.swings.set(from, this.nextSwing(from, performance.now(), item));
    this.wake();
  }

  /**
   * The house judges a shot or a throw at once, but the blow is only felt when the thing arrives. Note where the body
   * is on the swing (so the picture flies to it) and say how many ms from now the hurt is shown.
   */
  private fightHitDelay(from: number, to: number, item?: string): number {
    if (!item || !isFightItem(item) || FIGHT_ITEMS[item].kind !== 'far') return 0;
    const house = this.c.house;
    const mine = house.sid.peek();
    const at = (sid: number) => (sid === mine ? this.self : house.ents.get(sid));
    const a = at(from);
    const b = at(to);
    const swing = this.swings.get(from);
    if (!a || !b || !swing || swing.item !== item) return 0;
    const dx = b.x - a.x;
    const dy = b.y - BODY_MID - a.y;
    swing.hit = { dx, dy: b.y - a.y - BODY_MID };
    const { lead, flight } = shotPlan(item, Math.hypot(dx, dy));
    return Math.max(0, swing.at + lead + flight - performance.now());
  }

  private fightJolt(from: number, to: number, _dmg?: number, item?: string) {
    const house = this.c.house;
    const mine = house.sid.peek();
    const at = (sid: number) => (sid === mine ? this.self : house.ents.get(sid));
    const a = at(from);
    const b = at(to);
    if (!a || !b || (b !== this.self && !this.onMyMap(b as Ent))) return;
    const now = performance.now();
    const t = Date.now();
    const guarded = (to === mine ? house.fightMeX.peek() : house.ents.get(to)?.fgx)?.guardUntil ?? 0;
    const blocked = guarded > t - 300;
    const j = joltAlong(a, b, now, true);
    this.jolts.set(to, blocked ? { ...j, guard: true } : j);
    this.hot.set(to, t);
    const id0 = (item ?? 'hand') as FightItemId;
    A.SFX.hit(
      blocked
        ? 'guard'
        : ['gun', 'popper', 'flour', 'wgun', 'balloon'].includes(id0)
          ? 'zap'
          : ['bat', 'mallet', 'pan', 'knife', 'fish'].includes(id0)
            ? 'hard'
            : 'soft',
    );
    this.hot.set(from, t);
    if (!blocked) this.dizzy.set(to, now + DIZZY_MS);
    if (from !== mine) this.jolts.set(from, joltAlong(a, b, now, false));
    this.wake();
  }

  /** What a fighter holds now; it is noted when it changes. */
  private fightHeld(e: Ent | typeof this.self, own: boolean, sid: number, now: number): FightItemId {
    const item = (own ? this.heldNow() : ((e as Ent).fgx?.item ?? 'hand')) as FightItemId;
    const k = this.heldAt.get(sid);
    if (!k || k.item !== item) this.heldAt.set(sid, { item, at: now });
    return item;
  }

  /** What a person holds and their guard, drawn over their picture; and the words a guard saved. */
  private drawFightExtras(
    g: CanvasRenderingContext2D,
    e: Ent | typeof this.self,
    own: boolean,
    x: number,
    y: number,
    sid: number,
    _jolt: Jolt | undefined,
    now: number,
    stance = false,
    pid?: string,
  ) {
    const house = this.c.house;
    const fx = own ? house.fightMeX.value : (e as Ent).fgx;
    // drawn the way the picture looks, as the walk's last step leaves it
    const facing = own && e.moving ? this.facing : facingOfDir(e.dir);
    const item = (fx?.item ?? (own ? this.heldNow() : 'hand')) as FightItemId;
    const guard = (fx?.guardUntil ?? 0) > Date.now();
    if (fx?.hat) drawHat(g, x, y);
    if (fx?.shd) drawShield(g, x, y, facing);
    // a guard is the sheet's arms-up pose (see fightPoseFrame), no longer a circle
    if (!guard) {
      // what is held is drawn after everybody, so a swing is never hidden behind the one it hits
      const held = own ? this.heldNow() : item;
      const sw = this.swings.get(sid);
      const full = pid ? A.lzFull(pid) : null;
      this.heldDraws.push(() => drawHeld(g, held, facing, x, y, sw, now, stance, full));
    }
  }

  private drawDizzy(g: CanvasRenderingContext2D, now: number) {
    if (!this.dizzy.size || reducedMotion()) return;
    const house = this.c.house;
    const mine = house.sid.peek();
    for (const [sid, until] of this.dizzy) {
      if (until <= now) {
        this.dizzy.delete(sid);
        continue;
      }
      const peer = house.ents.get(sid);
      const e = sid === mine ? this.self : peer && this.onMyFloor(peer) ? peer : undefined;
      if (e) drawStars(g, Math.round(e.x), Math.round(e.y - 33), now);
    }
  }

  /** Is any part of the fight moving (a jolt, or stars over someone on the ground)? */
  private fightMoving(now: number): boolean {
    for (const j of this.jolts.values()) if (now - j.at < JOLT_MS) return true;
    for (const w of this.swings.values())
      if (now - w.at < (FIGHT_ITEMS[w.item].kind === 'far' ? SHOT_SHOWN_MS : 900)) return true;
    if (now - this.pickAt < 800 || isGunItem(this.heldNow())) return true;
    for (const h of this.hot.values()) if (Date.now() - h < BAR_HOT_MS) return true;
    for (const [, u] of this.dizzy) if (u > now) return true;
    const t = Date.now();
    if (this.guarding(t) || (this.c.house.fightMe.peek()?.downUntil ?? 0) > t) return true;
    return this.around().some(
      ({ fight, fgx }) => Math.max(fight?.safeUntil ?? 0, fight?.downUntil ?? 0, fgx?.guardUntil ?? 0) > t,
    );
  }

  /** Touch joystick input; (0, 0) releases it. */
  setStick(x: number, y: number) {
    this.stick = { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
    // walking with the joystick takes the camera back
    if (Math.hypot(this.stick.x, this.stick.y) > 0.2) this.endLook();
  }

  /** The people the doors look at, and each door's frame after the last step (see update). */
  private actors: Actor[] = [];
  private doorWas: number[] = [];
  private doorRules = {
    locked: (room: number) => {
      const r = this.layout.rooms.find((q) => q.id === room);
      return r?.meet ? this.meetLockedRoom(r) : !!r?.locked && !!r.owner;
    },
    may: (room: number, a: Actor) => this.mayUse(room, a),
  };

  /** One step of the world: `dt` seconds for walking (never more than 50 ms at once), `ms` the time that really went by, for the doors. */
  private update(dt: number, ms: number, now: number) {
    const me = this.self;
    if (now - this.trimAt > 15_000) {
      this.trimAt = now;
      A.lzTrim(now);
    }
    // an activity lasts while you stay put (and keep lying down, for sleep)
    if (this.activity.value) {
      const at = this.activityAt;
      const moved = !at || Math.hypot(me.x - at.x, me.y - at.y) > 2;
      if (moved || (this.activity.value !== 'eat' && !me.sit)) {
        this.activity.value = null;
        this.activityAt = null;
      }
    }
    this.tickPose(now);
    this.stepAreas();
    let vx = (this.keys.has('right') ? 1 : 0) - (this.keys.has('left') ? 1 : 0);
    let vy = (this.keys.has('down') ? 1 : 0) - (this.keys.has('up') ? 1 : 0);
    const push = Math.hypot(this.stick.x, this.stick.y);
    if (!vx && !vy && push > 0.2) {
      vx = this.stick.x;
      vy = this.stick.y;
    }
    if (this.office && (vx || vy)) {
      // The keys and joystick follow the camera. A click target already uses map coordinates.
      const c = Math.cos(this.office.yaw);
      const s = Math.sin(this.office.yaw);
      [vx, vy] = [c * vx + s * vy, c * vy - s * vx];
    }
    // sat down by walking into a chair with the key still down: stay seated until the keys are let go
    if (this.sitHold) {
      if (vx || vy) {
        vx = 0;
        vy = 0;
      } else this.sitHold = false;
    }
    // lifting or putting a piece down: standing still; carrying it: the keys walk me (the camera follows)
    if (this.carry && this.carry.phase !== 'hold') {
      vx = 0;
      vy = 0;
    }
    if ((this.decorMode || this.buildMode) && !this.carry) {
      // decorating or building: the keys pan the camera and the player stays where they are
      const l = Math.hypot(vx, vy);
      if (l > 0) {
        // the same screen speed at every zoom, ramping up after a key has been held for 0.3 s; Shift is faster still
        this.panHeld += dt;
        const ramp = 1 + Math.min(1.5, Math.max(0, this.panHeld - 0.3) * 2);
        const sp = (PAN_SPEED / Math.max(0.5, this.zoomLevel.value)) * ramp * (this.keys.has('shift') ? 2 : 1);
        this.panCx += (vx / l) * sp * dt;
        this.panCy += (vy / l) * sp * dt;
      } else this.panHeld = 0;
      vx = 0;
      vy = 0;
      this.target = null;
    }
    if (vx || vy) this.target = null;
    else if (this.target) {
      const dx = this.target.x - me.x;
      const dy = this.target.y - me.y;
      const d = Math.hypot(dx, dy);
      if (d < 1.5) this.target = null;
      else {
        vx = dx / d;
        vy = dy / d;
      }
    }
    // on the ground: I stay where I fell until I am up again, and steer nothing
    if (this.fallen()) vx = vy = 0;
    const inCar = this.updateCars(dt, now, vx, vy);
    if (inCar || this.fallen()) {
      vx = 0;
      vy = 0;
      this.target = null;
    }
    const len = Math.hypot(vx, vy);
    if (len > 0) {
      me.sit = false;
      // walking puts a pose away (carrying a piece is the pose of the decorate mode and stays)
      if (this.pose.value && !this.carry) this.pose.value = '';
      this.autoPhone = false;
      vx /= len;
      vy /= len;
      const run = this.keys.has('shift') || push > 0.92;
      const fast = (this.c.house.fightMeX.peek()?.fastUntil ?? 0) > Date.now() ? FIGHT_BOOST_X : 1;
      const sp = (run ? 122 : 74) * dt * (this.guarding() ? 0.5 : 1) * fast;
      const bx = me.x;
      const by = me.y;
      this.tryMove(vx * sp, 0);
      const yBefore = me.y;
      this.tryMove(0, vy * sp);
      // blocked going straight up or down beside an open doorway I may use: slide toward its centre (nowhere else)
      if (!this.level && vx === 0 && vy !== 0 && Math.abs(me.y - yBefore) < 0.001) {
        const nx = nudgeX(this.doors, me.x, me.y, vy < 0 ? -1 : 1, sp, (d) =>
          doorRooms(d).every((r) => this.mayUse(r, { x: me.x, y: me.y, uid: this.c.me.uid })),
        );
        if (nx !== null && !this.hits(nx, me.y)) me.x = nx;
      }
      this.facing = facingOf(me.x - bx, me.y - by) ?? this.facing;
      const moved = Math.hypot(me.x - bx, me.y - by);
      me.moving = moved > 0.01;
      if (this.target && moved < sp * 0.2) this.target = null;
      me.dir = Math.abs(vx) > Math.abs(vy) ? (vx < 0 ? 'left' : 'right') : vy < 0 ? 'up' : 'down';
      me.walk += dt * (run ? 13 : 9);
    } else me.moving = false;
    this.lookForCar();

    // others glide toward their last reported position
    for (const e of this.c.house.ents.values()) {
      const dx = e.tx - e.x;
      const dy = e.ty - e.y;
      const d = Math.hypot(dx, dy);
      if (d > 140) {
        e.x = e.tx;
        e.y = e.ty;
        e.moving = false;
      } else if (d > 0.6) {
        const s = Math.min(d, Math.max(70, d * 7) * dt);
        e.x += (dx / d) * s;
        e.y += (dy / d) * s;
        e.moving = true;
        e.walk += dt * 9;
        // someone who sat down on a seat (a sofa of the spy set, a chair) keeps facing the way the seat says while gliding in
        if (!e.sit || !e.sdir)
          e.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
      } else {
        e.moving = false;
        if (e.sit && e.sdir) e.dir = e.sdir;
      }
    }

    if (this.doors.length) {
      // (the list and its entries are used again on every frame)
      const people = this.actors;
      let n = 0;
      const put = (x: number, y: number, uid: string) => {
        let a = people[n];
        if (!a) {
          a = { x: 0, y: 0, uid: '' };
          people[n] = a;
        }
        a.x = x;
        a.y = y;
        a.uid = uid;
        n++;
      };
      if (!this.level) put(me.x, me.y, this.c.me.uid);
      // others by where they last said they stood, so every client reads the same positions (the glide is only for looks)
      for (const e of this.c.house.ents.values()) if (!isLevel(e.zone) && this.onMyMap(e)) put(e.tx, e.ty, e.uid);
      people.length = n;
      stepDoors(this.doors, people, ms, this.doorRules);
      // test hook: every door's frame (written when a door reaches another frame, not on every step)
      const was = this.doorWas;
      let stepped = was.length !== this.doors.length;
      was.length = this.doors.length;
      for (let i = 0; i < this.doors.length; i++) {
        const f = Math.floor(this.doors[i]!.f);
        if (was[i] !== f) stepped = true;
        was[i] = f;
      }
      if (stepped) this.hook('doorf', this.doors.map((d) => `${d.room}${d.side}:${Math.floor(d.f)}`).join(';'));
    }

    this.updateZone();
    this.updateFight();
    if (this.bump.value !== null && Math.hypot(me.x - this.bumpAt.x, me.y - this.bumpAt.y) > 48) this.bump.value = null;
    if (this.meetBump.value && Math.hypot(me.x - this.bumpAt.x, me.y - this.bumpAt.y) > 48) this.meetBump.value = null;
    const beside = ({ r: [x, y, w, h] }: { r: A.Rect }) =>
      me.x > x - 6 && me.x < x + w + 6 && me.y > y && me.y < y + h + 34;
    const spot = this.level ? undefined : (A.SPOTS.find(beside) ?? this.meetSpots.find(beside));
    if ((spot?.id ?? null) !== this.nearSpot.value) this.nearSpot.value = spot?.id ?? null;
    if (!this.level) this.checkNearSet(me);
    this.updateNearUse(me, now);
    if (this.holdUntil && now > this.holdUntil) this.hold('');
    if (this.later && now >= this.later.at) {
      const l = this.later;
      this.later = null;
      l.run();
    }
    if (this.heldBack && !FARM_POSES.has(this.pose.value)) {
      if (this.heldBack.until > now) this.hold(this.heldBack.id, this.heldBack.until - now);
      this.heldBack = null;
    }
    this.sync(now, false);
    if (now - this.lastVoice > 400) {
      this.lastVoice = now;
      this.voice();
      if (this.isMeetZone(this.zone.value.id)) this.keepOwnChair(this.zone.value.id);
    }
    if (this.flying.length)
      this.flying = this.flying.filter((f) => {
        if (now - f.t0 < f.dur) return true;
        this.impact(f);
        return false;
      });
  }

  private areaZones = new Map<string, A.Zone>();
  private areaZoneOf(id: number): A.Zone {
    const key = `${id}:${this.areaName(id)}`;
    let z = this.areaZones.get(key);
    if (!z) {
      z = { id: areaZone(id), name: this.areaName(id), r: [0, 0, 0, 0], act: null };
      this.areaZones.set(key, z);
    }
    return z;
  }

  /** The place I am in: the car I sit in, the area I am out in, or the room under my feet. */
  private placeNow(): A.Zone {
    const mine = this.myCar();
    const here = this.c.house.area.value;
    return mine ? this.carZoneOf(mine.id) : here ? this.areaZoneOf(here) : this.zoneAt(this.self.x, this.self.y);
  }

  private updateZone() {
    const z = this.placeNow();
    if (z !== this.zone.value && z.id === this.zone.value.id)
      this.zone.value = z; // yard <-> corridor: only the chip's name differs
    else if (z.id !== this.zone.value.id) {
      this.zone.value = z;
      this.lastVoice = Number.NEGATIVE_INFINITY;
      // a pass is spent when I walk in: once I walk out I have to knock again
      if (isRoomZone(z.id) && !areaOfZone(z.id)) {
        this.c.house.spendPass(Number(z.id.slice(2)));
        // a room that asks for it turns my mic off once as I walk in (I may turn it back on inside)
        if (this.layout.rooms.find((r) => roomZone(r.id) === z.id)?.autoMute && this.c.media.mic.value)
          void this.c.media.setMic(false);
      }
      if (this.isMeetZone(z.id)) {
        // the meeting I am in now is the one the board, chat and knocks belong to; a pass is spent when I walk in
        this.c.house.meetAt.value = z.id;
        this.c.house.setMeetPass(z.id, 0);
        this.meetBump.value = null;
      }
    }
  }

  /** Position at most 8 times a second, state only when it changes. */
  private sync(now: number, force: boolean) {
    const me = this.self;
    const sig = `${Math.round(me.x)},${Math.round(me.y)},${me.dir}`;
    if (force || (sig !== this.lastSig && now - this.lastSent >= 125)) {
      this.lastSig = sig;
      this.lastSent = now;
      this.c.house.sendMove({ x: me.x, y: me.y, dir: me.dir });
    }
    const m = this.c.media;
    const st = {
      zone: this.zone.value.id,
      status: this.c.status(),
      // the page sets "work" itself when I sit (see HouseShell), so the house must not
      ownStatus: true,
      label: this.c.label(),
      ring: this.radius,
      pair: this.c.pair(),
      mic: m.transmitting.value,
      cam: m.cam.value,
      share: m.share.value,
      sit: me.sit,
      lock: this.c.locked() && this.zone.value.id === 'whisper',
      call: this.c.inCall(),
      ...wirePose(this.pose.value),
      carry: this.carrying.value,
      hold: this.holding.value,
      fx: m.fx.value,
    };
    const key = JSON.stringify(st);
    if (force || key !== this.lastState) {
      this.lastState = key;
      this.syncAudience();
      this.c.house.send({ t: 'state', ...st });
    }
  }

  private syncAudience() {
    const zone = this.zone.value.id;
    const meeting =
      this.isMeetZone(zone) && roomVoice(this.layout.rooms.find((r) => roomZone(r.id) === zone)) !== 'near';
    this.c.mesh.sfu.audience(
      this.c.pair() || this.c.house.myGroup() ? '' : meeting ? zone : this.c.inCall() ? 'call' : '',
    );
  }

  /** Who can hear whom: private zones only hear themselves, otherwise distance; the house call joins everyone in it. */
  private voice() {
    this.syncAudience();
    const me = this.self;
    const myZone = this.zone.value.id;
    const m = this.c.media;
    const myMedia = m.mic.value || m.cam.value || m.share.value;
    const inCall = this.c.inCall();
    const wanted = new Set<number>();
    const allowed = new Set<number>();
    const near: number[] = [];
    const audience: number[] = [];
    // talk partners (pair / group): audible even in focus mode
    const talkers = new Set<number>();
    // group talk: people in a group hear exactly each other (any distance) and nobody else; outsiders hear none of them
    const groups = this.c.house.groupBySid.value;
    const mySid = this.c.house.sid.value;
    const myGroup = groups.get(mySid)?.members;
    const myPair = this.c.pair();
    // Compute "สองคน" from session IDs and the last network positions. Rendered positions lag behind
    // and stop interpolating altogether when the tab is hidden. Never choose across a room wall.
    const self = { sid: mySid, x: Math.round(me.x), y: Math.round(me.y), ring: this.radius };
    const candidates = [self];
    for (const e of this.c.house.ents.values()) {
      if (e.pair || groups.has(e.sid) || !this.onMyFloor(e)) continue;
      if (e.zone !== myZone && (isPrivateZone(e.zone) || isPrivateZone(myZone))) continue;
      candidates.push({ sid: e.sid, x: e.tx, y: e.ty, ring: e.ring ?? 112 });
    }
    const inCircle = voiceCircles(candidates, DUO_RING);
    const voices = new Set<number>();
    const myTable = this.playing.get(this.c.house.uid)?.table;
    // in a built room set to "near", the room's walls and my circle both count
    // an area is as open as the yard: by the circle
    const myNear =
      areaOfZone(myZone) > 0 || roomVoice(this.layout.rooms.find((r) => roomZone(r.id) === myZone)) === 'near';
    for (const e of this.c.house.ents.values()) {
      if (myGroup || groups.has(e.sid)) {
        const same = !!myGroup?.includes(e.sid);
        if (same) {
          near.push(e.sid);
          audience.push(e.sid);
          talkers.add(e.sid);
          if (e.mic) voices.add(e.sid);
          if (myMedia || e.mic || e.cam || e.share) wanted.add(e.sid);
          allowed.add(e.sid);
        }
        this.c.mesh.setVolume(e.sid, same ? 1 : 0);
        continue;
      }
      // one-to-one talk: both name each other, they hear each other anywhere in the house and nobody else
      const paired = myPair !== 0 && myPair === e.sid && e.pair === this.c.house.sid.value;
      const busy = (myPair !== 0 && !paired) || ((e.pair ?? 0) !== 0 && !paired);
      // people seated at the same game table hear each other anywhere in the house: a table opens from anywhere now,
      // so they no longer have to stand next to each other (a one-to-one talk still keeps them apart)
      const mate = !busy && myTable !== undefined && this.playing.get(e.uid)?.table === myTable;
      const hear =
        paired ||
        mate ||
        (!busy &&
          this.onMyMap(e) &&
          hearsByPlace({
            myZone,
            theirZone: e.zone,
            inCircle: inCircle(e.sid, e.tx, e.ty, e.ring ?? 112),
            nearRoom: myNear,
          }));
      const call = !busy && inCall && e.call;
      if (hear) near.push(e.sid);
      if (hear || call) {
        audience.push(e.sid);
        // Enforce both directions: a muted player alone still lets the other browser receive my mic.
        allowed.add(e.sid);
        if (e.mic) voices.add(e.sid);
      }
      if (paired) talkers.add(e.sid);
      const media = myMedia || e.mic || e.cam || e.share;
      if ((hear || call) && media) wanted.add(e.sid);
      this.c.mesh.setVolume(e.sid, voiceGain({ hear, call }));
    }
    this.audience = audience;
    this.c.mesh.sfu.route(wanted, allowed);
    const starts =
      wanted.size <= MAX_MEDIA_LINKS
        ? wanted
        : capWanted(
            wanted,
            (sid) => {
              const e = this.c.house.ents.get(sid)!;
              return { sharing: !!e.share, dist: Math.hypot(e.tx - self.x, e.ty - self.y) };
            },
            this.c.mesh.linked(),
            MAX_MEDIA_LINKS,
            voices,
          );
    this.c.mesh.update(starts, allowed);
    this.c.mesh.setTalkers(talkers);
    this.capped.value = this.c.mesh.expectVoices(voices);
    const reach: { uid: string; name: string; sid: number }[] = [];
    // (within an area it goes by distance, as out in the open: the house does the same)
    const open = (zone: string) => (areaOfZone(zone) ? 'yard' : zone);
    const here = { x: Math.round(me.x), y: Math.round(me.y), zone: open(myZone) };
    for (const e of this.c.house.ents.values())
      if (e.sid !== mySid && this.onMyMap(e) && nearChatReaches(here, { x: e.tx, y: e.ty, zone: open(e.zone) }))
        reach.push({ uid: e.uid, name: e.name, sid: e.sid });
    const was = this.c.house.nearTo.value;
    if (was.length !== reach.length || was.some((p, i) => p.sid !== reach[i]!.sid)) this.c.house.nearTo.value = reach;
    const prev = this.nearby.value;
    if (prev.length !== near.length || prev.some((s, i) => s !== near[i])) this.nearby.value = near;
    // test hook: the sids I hear (and am connected to) right now
    const hearing = (this.c.mesh.deafened ? near.filter((s) => talkers.has(s)) : near).join(',');
    this.hook('hearing', hearing);
  }

  private impact(f: Flying) {
    const target = f.to === 0 ? this.self : this.c.house.ents.get(f.to);
    if (!target) return;
    // one small bell for every item: quiet enough not to annoy when people throw a lot. Only the thrower and the
    // person hit hear it; the others see the item fly and land without a sound
    if (throwIsMine({ fromMe: f.fromMe, toMe: f.to === 0 })) A.SFX.ting();
    const lines = ITEMS[f.item].react;
    if (f.to === 0)
      target.say = { text: lines[Math.floor(Math.random() * lines.length)]!, until: performance.now() + 2200 };
  }

  private videoFor(key: string, stream: MediaStream | null): HTMLVideoElement | null {
    let v = this.videos.get(key);
    if (!stream) {
      if (v) {
        v.srcObject = null;
        v.remove();
        this.videos.delete(key);
      }
      return null;
    }
    if (!v) {
      v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.autoplay = true;
      this.videoHost.append(v);
      this.videos.set(key, v);
    }
    if (v.srcObject !== stream) {
      v.srcObject = stream;
      if (document.hidden) v.pause();
      else void v.play().catch(() => undefined);
    }
    return v.readyState >= 2 ? v : null;
  }

  private render(now: number) {
    // Reuse the layout read for the floating bars and hooks. Fitting before drawing catches a
    // change of DPR alone and avoids drawing twice when a ResizeObserver callback follows us.
    this.box = this.cv.getBoundingClientRect();
    if (!this.box.width || !this.box.height) return;
    if (!this.covered) this.resize(this.box);
    const g = this.g;
    if (!g) return;
    // the zoom glides: a share of the way each frame, then exactly onto the target
    const zooming = this.zoomLevel.value !== this.zoomTo;
    if (zooming) {
      // in ratio terms, so zooming far out moves as evenly as zooming in close
      const z = this.zoomLevel.value;
      const gap = Math.log(this.zoomTo / z);
      this.zoomLevel.value = Math.abs(gap) < 0.002 ? this.zoomTo : z * Math.exp(gap * 0.2);
      this.S = Math.max(1, this.zoomLevel.value * this.dpr);
    }
    const { S, dpr } = this;
    let d = dpr;
    const me = this.self;
    const cw = this.cv.width;
    const ch = this.cv.height;
    const vw = cw / S;
    const vh = ch / S;
    // free camera while decorating (kept inside the map); otherwise it follows us
    // the map is the first house plus every land plot; while building, the camera may go a plot's width beyond it
    const free = this.decorMode || this.buildMode || this.deskEdit.value !== null || this.look;
    const m = this.buildMode ? 18 * TILE : 0;
    const bd = {
      x0: this.geo.bounds.x0 - m,
      y0: this.geo.bounds.y0 - m,
      x1: this.geo.bounds.x1 + m,
      y1: this.geo.bounds.y1 + m,
    };
    if (this.level) Object.assign(bd, levelBounds);
    // a plan's ghost lies beyond the land: the camera may reach all of it
    const pg = this.buildMode && this.ghost.value?.tool === 'plan' ? this.ghost.value.rect : null;
    if (pg) {
      bd.x0 = Math.min(bd.x0, pg.x * TILE - m / 2);
      bd.y0 = Math.min(bd.y0, pg.y * TILE - m / 2);
      bd.x1 = Math.max(bd.x1, (pg.x + pg.w) * TILE + m / 2);
      bd.y1 = Math.max(bd.y1, (pg.y + pg.h) * TILE + m / 2);
    }
    if (now - this.hudAt >= HUD_READ_MS) {
      this.hud = hudInsets(this.cv, this.decorMode);
      this.hudAt = now;
    }
    // the HUD's strips in map px: the camera may go that far past the map, and follows us in what is left
    const k = dpr / S;
    const top = this.hud.top * k;
    // on a phone the slots, guard and hit buttons stack over the lower part of the map: the person stands higher up the screen
    const fightPad =
      this.c.house.fightMe.peek() && (innerWidth <= 900 || innerHeight <= 520) && !this.c.house.house.peek()?.fight?.off
        ? 150
        : 0;
    const bottom = (this.hud.bottom + fightPad) * k;
    const left = this.hud.left * k;
    const right = this.hud.right * k;
    const tx = cameraAt(bd.x0, bd.x1, vw, left, right, free ? this.panCx - vw / 2 : centredOn(me.x, vw, left, right));
    const ty = cameraAt(
      bd.y0,
      bd.y1,
      vh,
      top,
      bottom,
      free ? this.panCy - vh / 2 : centredOn(me.y - 12, vh, top, bottom),
    );
    if (free) {
      this.panCx = tx + vw / 2;
      this.panCy = ty + vh / 2;
    }
    if (this.locateFrom) {
      this.locateOff = { x: this.locateFrom.x - (tx + vw / 2), y: this.locateFrom.y - (ty + vh / 2) };
      this.locateFrom = null;
    }
    const off = this.locateOff;
    if (off) {
      const k = 0.84 ** (1 + Math.min(this.coverSkips, 200));
      off.x *= k;
      off.y *= k;
      if (Math.abs(off.x) < 0.3 && Math.abs(off.y) < 0.3) this.locateOff = null;
      this.camX = tx + off.x;
      this.camY = ty + off.y;
      this.first = false;
    } else if (this.first || zooming || free) {
      // while zooming, keep the view centred on us so the map grows and shrinks around the character
      this.camX = tx;
      this.camY = ty;
      this.first = false;
    } else {
      // (with the steps of the frames left out under a full-screen view, so the camera is where it would have been)
      const glide = 1 - 0.84 ** (1 + Math.min(this.coverSkips, 200));
      this.camX += (tx - this.camX) * glide;
      this.camY += (ty - this.camY) * glide;
    }
    this.coverSkips = 0;
    // test hook: the camera has arrived. The glide moves a fixed share per frame, so on a slow painter it can stand still for
    // a while and then go on: two equal readings of a piece's screen spot do not prove it is settled, this flag does.
    const settled = Math.abs(tx - this.camX) < 0.3 && Math.abs(ty - this.camY) < 0.3 ? '1' : '0';
    this.hook('camSettled', settled);
    const ox = Math.round(this.camX * S);
    const oy = Math.round(this.camY * S);
    this.ox = ox;
    this.oy = oy;
    const lighting = mode.value;
    const night = lighting === 'night';
    const house = this.c.house;
    const myPid = ensurePerson(this.c.me.uid, this.c.me.name, this.c.me.look);

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    // A fused office sits directly on its backdrop. Other maps keep the lawn or the edge of the estate.
    const backdrop = A.MAP.fused || !A.MAP.base ? A.finish.fusedOutside?.[lighting] : undefined;
    g.fillStyle = backdrop ?? (this.plots.length ? A.finish.outside : A.lawnColor());
    g.fillRect(0, 0, cw, ch);
    g.setTransform(S, 0, 0, S, -ox, -oy);
    if (this.level) drawLevel(g, this.level, house.life.value, night);
    else {
      g.drawImage(A.STATIC, 0, 0);
      for (const p of this.plots) {
        // only plots in view
        if (
          p.x + p.cv.width < this.camX ||
          p.x > this.camX + vw ||
          p.y + p.cv.height < this.camY ||
          p.y > this.camY + vh
        )
          continue;
        g.drawImage(p.cv, p.x, p.y);
      }
    }
    this.markView(ox, oy);
    const img = this.level ? null : this.decorImg;
    const moving = this.drag?.id ?? this.sizing?.id ?? this.carriedHidden(now);
    // what is in view (map px), with room around it for tall pieces, name tags and bubbles: the rest is not drawn
    const vx0 = this.camX - CULL_MARGIN;
    const vy0 = this.camY - CULL_MARGIN;
    const vx1 = this.camX + vw + CULL_MARGIN;
    const vy1 = this.camY + vh + CULL_MARGIN;
    this.view = { x0: this.camX, y0: this.camY, x1: this.camX + vw, y1: this.camY + vh };
    this.camBusy = settled === '0';
    const ix = this.index();
    const seen = (q: Piece) =>
      q.p.id !== moving && q.p.x + q.cw >= vx0 && q.p.x <= vx1 && q.p.y >= vy0 && q.p.y - q.ch <= vy1;
    if (img) {
      for (const q of ix.pieces) {
        const p = q.p;
        if (q.d.kind === 'floor' && seen(q)) drawDecor(g, img, q.d, p.x, p.y, p.turn, p.flip, p.w, p.h);
      }
    }
    if (!this.level) this.doorArt.drawLayer(g, this.doors, this.plots, this.decorImg);
    if (!this.level) {
      for (const d of this.areaDoors()) this.gates!.drawGate(g, d, this.doorPost, this.walledAt);
    }
    this.hook('doors', this.doorList.map((d) => `${d.area}:${d.x},${d.y}`).join(';'));
    this.hook('area', String(house.area.value));
    const meetLocked = !!house.meet.value?.locked;
    if (!this.level && meetLocked) drawMeetDoor(g);
    this.hook('meetlock', meetLocked ? '1' : '0');
    // test hook: the built meeting rooms that are locked now (their zones, comma apart)
    let lockedRooms = '';
    for (const z in house.meets.value) if (house.meets.value[z]!.locked) lockedRooms += `${lockedRooms ? ',' : ''}${z}`;
    this.hook('meetlocks', lockedRooms);
    const zone = this.zone.value;
    if (zone.act) {
      // a built room's outline follows its drawn floor, which runs on to a thin shared wall
      const r = isRoomZone(zone.id) ? outlineOf(this.geo, zone.r) : zone.r;
      g.strokeStyle = 'rgba(255,236,170,.75)';
      g.lineWidth = 1;
      // dashed but still: a dash that ran along the line kept the picture moving all the time
      g.setLineDash([3, 3]);
      g.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1);
      g.setLineDash([]);
    }
    if (this.target) {
      g.fillStyle = 'rgba(255,255,255,.85)';
      const x = Math.round(this.target.x);
      const y = Math.round(this.target.y);
      g.fillRect(x - 2, y, 5, 1);
      g.fillRect(x, y - 2, 1, 5);
    }

    // the map's own props: their entries are kept while the list holds the same props (the art fills that list again in
    // place when the map's version changes, so each one is compared)
    const props = A.PROPS;
    let kept = this.propItems.length === props.length;
    for (let i = 0; kept && i < props.length; i++)
      kept = this.propItems[i]!.prop === props[i] && this.propItems[i]!.y === props[i]!.y;
    if (!kept) this.propItems = props.map((p) => ({ y: p.y, o: p.y, prop: p }));
    const list: DrawItem[] = this.level ? [] : this.propItems.slice();
    if (img) {
      // the placed pieces in view: the index holds each one's entry, except a set whose table's board is live
      for (const q of ix.pieces) {
        if (!seen(q)) continue;
        const { p, d } = q;
        if (q.item) list.push(q.item);
        else if (d.kind !== 'floor')
          list.push({
            y: p.y,
            o: drawOrder(d, p),
            dec: { d, x: p.x, turn: p.turn, flip: p.flip, w: p.w, h: p.h, live: this.liveOf(p, d) },
          });
        if (q.front) list.push(q.front);
      }
      this.plotCrops(list);
    }
    if (img)
      for (const id of this.liveCars) {
        const c = this.carPlace(id);
        const item = c && DECOR_BY_ID.get(c.item);
        if (!c || !item) continue;
        // a knock shakes the car for a moment
        const jolt = this.driving?.id === id && now - this.driving.shake < 240 ? (now % 80 < 40 ? 1 : -1) : 0;
        const x = Math.round(c.pose.x) + jolt;
        const y = Math.round(c.pose.y);
        list.push({ y, o: y, dec: { d: item, x, turn: c.pose.turn } });
      }
    // (the test hook below counts everyone, drawn or not)
    const tops = this.index().tops;
    // a sitter's key already follows the seat; someone standing in front of a desk draws over the pieces on it
    const keyOf = (e: { x: number; y: number; sit: boolean }) => this.seatKey(e) ?? overTops(e.y, e.x, tops);
    // those who sit in a car are not drawn: their names float over it
    const riding = new Set<number>();
    for (const c of house.cars.value.values()) for (const sid of c.seats) if (sid !== null) riding.add(sid);
    const who: DrawItem[] = riding.has(house.sid.value) ? [] : [{ y: me.y, o: keyOf(me), pid: myPid, e: me }];
    for (const e of house.ents.values())
      if (this.onMyFloor(e) && !riding.has(e.sid))
        who.push({ y: e.y, o: keyOf(e), pid: ensurePerson(e.uid, e.name, e.look), e });
    this.markLz(who);
    for (const it of who) {
      const e = it.e!;
      if (e.x + BODY_X >= vx0 && e.x - BODY_X <= vx1 && e.y + BODY_DOWN >= vy0 && e.y - BODY_UP <= vy1) list.push(it);
      // an unseen one still keeps its pose clock, so the pose is where it would be when they come into view
      else this.poseTracker.see(e, e === me ? this.pose.value : displayPose(e as Ent), now, !e.moving);
    }
    const dog = dogAt(house, this.c.me.uid, me, now);
    const lead = house.life?.value.dog.walk;
    const dogZone =
      lead && lead.until > house.serverNow()
        ? lead.uid === house.uid
          ? this.zone.value.id
          : house.roster.value.find((p) => p.uid === lead.uid)?.zone
        : undefined;
    // (the dog sleeps under the old house; a v3 house has none, so it only shows when someone takes it for a walk)
    const dogShown = (A.MAP.base || !!dogZone) && this.visiblePeer(dogZone ?? 'yard');
    if (dogShown) list.push({ y: dog.y, o: dog.y, pid: 'dog' });
    this.dogMoves = dogShown && (dog.playing || dog.eating || dog.stepping) && personInView(dog, this.view, S);
    list.sort((a, b) => a.o - b.o);
    const marks = this.c.marks?.() ?? null;
    const speakerPid = marks?.speaker ? (marks.speaker === this.c.me.uid ? myPid : pidOf(marks.speaker)) : null;
    for (const it of list) {
      if (it.prop) {
        it.prop.draw(g, now);
        continue;
      }
      if (it.dec) {
        // the tree I chop shivers a little at the end of each swing
        const shake =
          it.dec.d.grow && this.pose.value === 'chop' && Math.hypot(it.dec.x - me.x, it.y - me.y) < 40
            ? Math.floor(now / 120) % 6 === 3 || Math.floor(now / 120) % 6 === 4
              ? Math.floor(now / 60) % 2 === 0
                ? 1
                : -1
              : 0
            : 0;
        drawDecor(
          g,
          img!,
          it.dec.d,
          it.dec.x + shake,
          it.y,
          it.dec.turn,
          it.dec.flip,
          it.dec.w,
          it.dec.h,
          it.dec.live,
          this.frameOf(it.dec.d, it.dec.x, it.y, now),
        );
        if (it.dec.d.id === 'legacy-stove') drawSteam(g, now, it.dec.x, it.y);
        if (FIGHT_SHOP_DECOR.includes(it.dec.d.id)) drawStallTop(g, it.dec.x + (it.dec.w ?? 32) / 2, it.y);
        continue;
      }
      if (it.pid === 'dog') {
        drawHouseDog(g, dog, now);
        continue;
      }
      const e = it.e!;
      const sid = e === me ? house.sid.value : (e as Ent).sid;
      const jolt = this.jolts.get(sid);
      const push = joltOffset(jolt, now);
      const x = Math.round(e.x) + push.x;
      const y = Math.round(e.y) + push.y;
      if (it.pid === speakerPid) {
        // the standup speaker stands in a soft gold spotlight
        const pulse = 0.35 + 0.15 * Math.sin(now / 260);
        g.fillStyle = `rgba(242,185,46,${pulse})`;
        g.beginPath();
        g.ellipse(x, y, 11, 4.5, 0, 0, Math.PI * 2);
        g.fill();
      }
      // a held pose (mine from my own state, others' from theirs); a phone or book put away still plays out
      const own = e === me;
      const pn: PoseNow | null = this.poseTracker.see(e, own ? this.pose.value : displayPose(e as Ent), now, !e.moving);
      if (!e.sit && pn?.pose !== 'sleep') {
        g.fillStyle = 'rgba(0,0,0,.22)';
        g.fillRect(x - 5, y - 1, 10, 2);
        g.fillRect(x - 3, y + 1, 6, 1);
      }
      if (A.MAP.hammock && e.sit && Math.abs(x - HAMMOCK.x) <= 2 && Math.abs(y - HAMMOCK.y) <= 2) {
        drawInHammock(g, A.sprite(it.pid!, 'down', 0, false), now);
        continue;
      }
      const power = house.house.value?.fight?.off
        ? undefined
        : house.shownFight(e === me ? house.sid.peek() : (e as Ent).sid);
      // the three safe seconds after getting up: the person blinks (not under reduced motion)
      g.globalAlpha = power && power.safeUntil > Date.now() && !reducedMotion() && Math.floor(now / 140) % 2 ? 0.45 : 1;
      if (power && power.downUntil > Date.now()) {
        drawDown(g, A.sprite(it.pid!, 'down', 0, false), x, y, now);
        continue;
      }
      // the red flash is over before a pose or a seat matters: the plain sprite, washed red
      if (flashing(jolt, now)) {
        // the pack's own hurt frames (they flash red and white by themselves); the washed picture when the sheet is not in yet
        const hf = jolt && !e.sit ? hurtFrame(e.dir, now - jolt.at, JOLT_MS) : null;
        const hs = hf ? fightSprite(it.pid!, hf.row, hf.col) : null;
        if (hs) g.drawImage(hs.c, x + hs.ox, y + hs.oy);
        else {
          const hurt = redden(A.spriteAnim(it.pid!, e.dir, e.moving, e.walk, e.sit, now, false), this.tinted);
          g.drawImage(hurt, x - 9, y - (hurt.height - (e.sit ? 6 : 2)));
        }
        if (power) this.drawFightExtras(g, e, own, x, y, sid, jolt, now, !!hs, it.pid);
        continue;
      }
      // a fight move of the sheet (a swing, a gun held): drawn in place of the plain picture
      if (power && !e.sit && !pn && A.lzReady(it.pid!)) {
        const held = this.fightHeld(e, own, sid, now);
        const ff = fightPoseFrame({
          item: held,
          dir: e.dir,
          moving: e.moving,
          now,
          swing: this.swings.get(sid),
          heldAt: this.heldAt.get(sid)?.at ?? 0,
          pickAt: own ? this.pickAt : 0,
          guard: ((own ? house.fightMeX.value : (e as Ent).fgx)?.guardUntil ?? 0) > Date.now(),
        });
        // the swim shorts (outfit 31) have no pictures in the phone row: they would vanish while drinking
        const noDrink = ff?.row === 6 && A.lzKey(it.pid!).includes('Outfit_31');
        const bimg = ff?.bottle && !noDrink ? itemImage('potion') : null;
        const fs =
          ff && !noDrink && (!ff.bottle || bimg)
            ? fightSprite(it.pid!, ff.row, ff.col, ff.eff, ff.bottle && bimg ? { img: bimg, ...ff.bottle } : undefined)
            : null;
        if (fs) {
          g.drawImage(fs.c, x + fs.ox, y + fs.oy);
          this.drawFightExtras(g, e, own, x, y, sid, jolt, now, true, it.pid);
          continue;
        }
      }
      const bed = e.sit ? this.beds.find((b) => Math.abs(x - b.x) <= 2 && Math.abs(y - b.y) <= 2) : undefined;
      const soft = !bed && this.softSeatUnder(e);
      if (pn && A.lzReady(it.pid!)) {
        const car = own ? this.carry : null;
        if (
          drawPosed(g, {
            pid: it.pid!,
            x,
            y,
            dir: e.dir,
            sit: e.sit,
            soft,
            moving: e.moving,
            walk: e.walk,
            now: pn,
            carry: own ? (car?.d.id ?? '') : ((e as { carry?: string }).carry ?? ''),
            hold: own ? this.holding.value : ((e as { hold?: string }).hold ?? ''),
            ...(car && car.phase !== 'hold' ? { anim: { kind: car.phase, t: now - car.t0 } } : {}),
            ...(bed
              ? {
                  bed: { d: bed.d, x: bed.p.x, y: bed.p.y, turn: bed.p.turn, flip: bed.p.flip, w: bed.p.w, h: bed.p.h },
                }
              : {}),
            img,
            t: now,
          })
        ) {
          if (bed && pn.pose === 'sleep') drawSleepBubbles(g, bed, now);
          continue;
        }
      }
      if (bed) {
        drawOnFuton(g, A.sprite(it.pid!, 'down', 0, false), bed, now);
        continue;
      }
      // feet sit 2 rows above the bottom standing (6 when sitting); new-style sprites are taller on top
      const spr = A.spriteAnim(it.pid!, e.dir, e.moving, e.walk, e.sit, now, soft);
      g.drawImage(spr, x - 9, y - (spr.height - (e.sit ? 6 : 2)));
      if (power && !e.sit) this.drawFightExtras(g, e, own, x, y, sid, jolt, now, false, it.pid);
      if (pn?.pose === 'fish' && e.sit) drawSeatedRod(g, x, y, e.dir, now);
    }
    // what people hold in a hand (test hook: who holds what)
    if (this.usable) {
      const holders: { x: number; y: number; dir: string; held: string; pose?: string }[] = [];
      for (const it of list) {
        const e = it.e;
        const held = e ? (e === this.self ? this.holding.value : ((e as { hold?: string }).hold ?? '')) : '';
        if (e && held) {
          const pose = e === this.self ? this.pose.value : displayPose(e as Ent);
          holders.push({ x: e.x, y: e.y, dir: e.dir, held, pose });
        }
      }
      this.hook('holds', this.usable.drawHolds(g, holders));
    }
    for (const draw of this.heldDraws) draw();
    this.heldDraws.length = 0;
    g.globalAlpha = 1;
    this.drawDizzy(g, now);
    // the wall above a doorway goes back over anyone standing in it
    if (!this.level && this.doors.length) this.doorArt.drawOverlay(g, this.doors, this.plots, [me, ...this.around()]);
    // the reach of my voice: only a yellow line (3 px, whatever the zoom), no tint inside and no dimming outside. It is drawn over
    // the walls, furniture and people (so nothing hides it), under the night, the name tags and the screen's own parts.
    if (this.c.media.mic.value || this.c.media.cam.value) {
      const vy = me.y - 3;
      g.strokeStyle = '#ffd23f';
      g.lineWidth = (3 * this.dpr) / S;
      g.beginPath();
      g.arc(me.x, vy, this.radius, 0, Math.PI * 2);
      g.stroke();
      // test hook: the ring on the canvas, "x,y,radius" in css px
      const k = this.dpr;
      this.hook(
        'voiceRing',
        `${Math.round((me.x * S - ox) / k)},${Math.round((vy * S - oy) / k)},${Math.round((this.radius * S) / k)}`,
      );
    } else this.hook('voiceRing', '');
    // while the chat is aimed at the people nearby: a faint dashed circle for how far the message reaches
    if (this.c.house.nearAim.value) {
      g.save();
      g.strokeStyle = 'rgba(122,85,208,.85)';
      g.fillStyle = 'rgba(122,85,208,.08)';
      g.lineWidth = (2 * this.dpr) / S;
      g.setLineDash([(5 * this.dpr) / S, (4 * this.dpr) / S]);
      g.beginPath();
      g.arc(me.x, me.y - 3, NEAR_CHAT_RADIUS, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.restore();
      this.hook('nearRing', `${Math.round(NEAR_CHAT_RADIUS)}`);
    } else this.hook('nearRing', '');
    // a lit lamp glows (the night pass adds its light on top)
    if (!this.level && this.lamps.length) {
      g.globalCompositeOperation = 'lighter';
      for (const L of this.lamps) {
        if (L.x + L.r < vx0 || L.x - L.r > vx1 || L.y + L.r < vy0 || L.y - L.r > vy1) continue;
        g.fillStyle = this.lightBrushes.gradient(g, L, 'lamp', L.x, L.y, L.r * 0.7);
        g.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2);
      }
      g.globalCompositeOperation = 'source-over';
    }
    if (this.decorMode) this.drawDecorTools(g, img);
    if (this.deskEdit.value !== null) this.drawDeskEdit(g, img);
    if (this.carry) this.drawCarryGhost(g, img, now);
    this.placeToolbar(img !== null);
    this.checkGrowth(now);
    this.markDecorScreen(ix);
    // throws in flight
    for (const f of this.flying) {
      const tgt = f.to === 0 ? me : house.ents.get(f.to);
      if (!tgt) continue;
      const t = (now - f.t0) / f.dur;
      const tx2 = tgt.x;
      const ty2 = tgt.y - 14;
      const arc = Math.min(60, 20 + Math.hypot(tx2 - f.fx, ty2 - f.fy) * 0.3);
      const x = f.fx + (tx2 - f.fx) * t;
      const y = f.fy + (ty2 - f.fy) * t - arc * 4 * t * (1 - t);
      g.save();
      g.translate(x, y);
      g.rotate(((ITEMS[f.item].spin * t) / 180) * Math.PI);
      g.drawImage(itemSprite(f.item), -4.5, -4.5);
      g.restore();
    }
    if (this.buildMode) this.drawBuildTools(g);
    g.setTransform(1, 0, 0, 1, 0, 0);

    if (night && !this.level) this.nightPass(g, now);
    else if (this.ncv.width > 1 || this.ncv.height > 1) resizeCanvas(this.ncv, { width: 1, height: 1 });

    // labels, names and tiles grow with the zoom (and shrink a little zoomed out) so they stay readable
    d = dpr * clamp(this.zoomLevel.value / 2.5, 0.85, 1.7);

    this.activityHits = [];
    if (!this.level) {
      // area labels
      g.textBaseline = 'middle';
      g.font = `600 ${Math.round(11 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
      const meetLabel = A.LABELS.find((l) => l[2] === 'ห้องประชุม');
      const builtIn = A.LABELS.length;
      for (let li = 0; li < builtIn + this.roomLabels.length; li++) {
        const label = li < builtIn ? A.LABELS[li]! : this.roomLabels[li - builtIn]!;
        const [lx, ly, txt] = label;
        // the locked meeting room: a red lock before its name
        const mz = this.meetLabels.get(label);
        const ic = (label === meetLabel ? meetLocked : !!mz && !!house.meets.value[mz]?.locked) ? 12 * d : 0;
        const sx = Math.round(lx * S - ox);
        const sy = Math.round(ly * S - oy);
        const w = g.measureText(txt).width + 16 * d + (ic ? ic + 4 * d : 0);
        const h = 20 * d;
        if (sx > cw || sy > ch || sx + w < 0 || sy + h < 0) continue;
        rrect(g, sx, sy - h, w, h, 7 * d, 'rgba(255,255,255,.88)');
        if (ic) {
          g.save();
          g.translate(sx + 7 * d, sy - h / 2 - ic / 2);
          g.scale(ic / 24, ic / 24);
          g.strokeStyle = '#d64541';
          g.lineWidth = 2.4;
          g.lineCap = 'round';
          g.lineJoin = 'round';
          for (const path of plateIcon('lock')) g.stroke(path);
          g.restore();
        }
        g.fillStyle = '#3A3F5C';
        g.fillText(txt, sx + 8 * d + (ic ? ic + 4 * d : 0), sy - h / 2 + 0.5);
      }

      if (this.gates && this.doorList.length) this.drawSigns(g, d, this.gates);

      // the small tag over each board-game set that has people at its table
      for (const { p, d: dd } of ix.sets) {
        const txt = setTag(this.setTables.get(p.table!));
        if (!txt) continue;
        const w = g.measureText(txt).width + 16 * d;
        const h = 20 * d;
        const sx = Math.round((p.x + dd.w / 2) * S - ox - w / 2);
        // a set that says how far its sitters' heads reach (the spy set) has the tag float just above them
        // (with people close together each wears a video-size tile over the head, so the tag clears those too)
        const crowd = (this.setTables.get(p.table!)?.players.length ?? 0) > 1;
        const gap = dd.tagUp ? dd.tagUp * S + (crowd ? 68 : 28) * d : 22 * d;
        const sy = Math.round((p.y - dd.h) * S - oy - gap);
        if (sx > cw || sy > ch || sx + w < 0 || sy < 0) continue;
        rrect(g, sx, sy - h, w, h, 7 * d, 'rgba(255,255,255,.92)');
        g.fillStyle = '#3A3F5C';
        g.fillText(txt, sx + 8 * d, sy - h / 2 + 0.5);
      }

      // plates over the doors of private rooms: a key for a vacant room, an open or a closed lock for an owned one
      g.font = `600 ${Math.round(12.5 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
      this.plateBoxes = [];
      for (const p of this.plates) {
        const ic = 14 * d;
        const tw = g.measureText(p.text).width;
        const w = 9 * d + ic + 6 * d + tw + 11 * d;
        const h = 24 * d;
        const sx = Math.round(p.x * S - ox - (p.wall ? 0 : w / 2));
        const sy = Math.round(p.y * S - oy - (p.wall ? h / 2 : h));
        if (sx > cw || sy > ch || sx + w < 0 || sy + h < 0) continue;
        this.plateBoxes.push({ room: p.room, x: sx, y: sy, w, h });
        const vacant = p.state === 'vacant';
        g.save();
        if (!vacant) {
          g.shadowColor = 'rgba(0,0,0,.38)';
          g.shadowBlur = 5 * d;
          g.shadowOffsetY = 1 * d;
        }
        rrect(g, sx, sy, w, h, h / 2, vacant ? 'rgba(255,255,255,.9)' : '#fff');
        g.restore();
        if (vacant) {
          g.save();
          g.strokeStyle = '#2f9e5b';
          g.lineWidth = 1.5 * d;
          g.setLineDash([4 * d, 3 * d]);
          g.beginPath();
          g.roundRect(sx + 0.75 * d, sy + 0.75 * d, w - 1.5 * d, h - 1.5 * d, h / 2);
          g.stroke();
          g.restore();
        } else if (p.mine) {
          g.save();
          g.strokeStyle = '#4a4fe0';
          g.lineWidth = 2 * d;
          g.beginPath();
          g.roundRect(sx, sy, w, h, h / 2);
          g.stroke();
          g.restore();
        }
        const color = p.state === 'locked' ? '#d64541' : '#2f9e5b';
        g.save();
        g.translate(sx + 9 * d, sy + (h - ic) / 2);
        g.scale(ic / 24, ic / 24);
        g.strokeStyle = color;
        g.lineWidth = 2;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        for (const path of plateIcon(vacant ? 'key' : p.state === 'locked' ? 'lock' : 'unlock')) g.stroke(path);
        g.restore();
        g.fillStyle = vacant ? '#1d6b3e' : '#252a47';
        g.fillText(p.text, sx + 9 * d + ic + 6 * d, sy + h / 2 + 0.5);
      }

      // test hook: where each plate is on screen (client px, its middle): room:x,y
      if (this.plateBoxes.length || this.hooked.platePt) {
        const r = this.box!;
        const pts = this.plateBoxes
          .map(
            (b) =>
              `${b.room}:${Math.round(r.left + (b.x + b.w / 2) / this.dpr)},${Math.round(r.top + (b.y + b.h / 2) / this.dpr)}`,
          )
          .join(';');
        this.hook('platePt', pts);
      }
      // notes stuck on desks: small squares on the desk top (yellow = for everyone, blue = mine alone) and a count badge
      const noteMarks = deskNoteMarks(this.c.house.deskNotes.value);
      if (noteMarks.size !== 0 || this.hooked.deskNotes) {
        const seen: string[] = [];
        const pins: string[] = [];
        for (const [chair, m] of noteMarks) {
          seen.push(`${chair}:${m.count}`);
          if (m.pin) pins.push(`${chair}:${m.pin}`);
          const pic = ix.byId.get(chair);
          const table = pic && deskTable(pic.p, this.decor);
          if (!table) continue;
          const sf = deskSurface(table);
          const q = 7 * S;
          const bx = Math.round(sf.x0 * S - ox);
          const by = Math.round((sf.y0 + 2) * S - oy);
          if (bx > cw || by > ch || bx + 60 * S < 0 || by + q < 0) continue;
          m.squares.forEach((priv, i) => {
            const x = bx + Math.round(i * (q + 2 * d));
            g.save();
            g.shadowColor = 'rgba(0,0,0,.3)';
            g.shadowBlur = 2 * d;
            g.shadowOffsetY = 1 * d;
            g.fillStyle = priv ? '#d9ecff' : '#fff3b8';
            g.fillRect(x, by + (i % 2) * d, q, q);
            g.restore();
            g.fillStyle = priv ? '#8fbbe6' : '#e8d46a';
            g.fillRect(x + Math.round(1.5 * d), by + (i % 2) * d + Math.round(2 * d), q - 3 * d, Math.max(1, d));
          });
          g.font = `700 ${Math.round(9.5 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
          const label = String(m.count);
          const bw = g.measureText(label).width + 10 * d;
          const bh = 14 * d;
          const x = Math.round(sf.x1 * S - ox - bw);
          const y = Math.round((sf.y0 - 5) * S - oy);
          rrect(g, x, y, bw, bh, bh / 2, '#2b2f4a');
          g.fillStyle = '#fff';
          g.fillText(label, x + 5 * d, y + bh / 2 + 0.5);
          // the pinned note: its text on a yellow paper above the desk, a little tilted (canvas text: no markup is ever read)
          if (m.pin) {
            g.save();
            g.font = `500 ${Math.round(10.5 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
            const tw = Math.min(g.measureText(m.pin).width, 150 * d);
            const pw = tw + 12 * d;
            const ph = 18 * d;
            const cx = Math.round(((sf.x0 + sf.x1) / 2) * S - ox);
            const cy = Math.round((sf.y0 - 14) * S - oy);
            g.translate(cx, cy);
            g.rotate(-0.035);
            g.shadowColor = 'rgba(0,0,0,.3)';
            g.shadowBlur = 3 * d;
            g.shadowOffsetY = 1.5 * d;
            g.fillStyle = '#fff3b8';
            g.fillRect(-pw / 2, -ph, pw, ph);
            g.shadowColor = 'transparent';
            g.fillStyle = '#3b3000';
            g.textBaseline = 'middle';
            g.fillText(m.pin, -pw / 2 + 6 * d, -ph / 2 + 0.5, 150 * d);
            g.restore();
          }
        }
        // test hooks: the notes on each desk (chair:count), and the pinned text shown on a desk (chair:text)
        this.hook('deskNotes', seen.join(';'));
        this.hook('deskPins', pins.join(';'));
      }
      // desk name plates: a small wooden plate on the front edge of the desk top with the owner's name (hidden while the
      // owner sits there), a purple edge for mine. Square-ish and wooden, so it does not read as a person's name tag
      const desks = this.c.house.desks.value;
      if (desks.length) {
        g.font = `600 ${Math.round(9 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
        for (const k of desks) {
          const gift = k.owner && house.social?.value.gifts.some((g) => g.to === k.owner && !g.read);
          if (!k.owner || (!gift && (k.room || k.sit === k.owner))) continue;
          const pic = ix.byId.get(k.chair);
          if (!pic) continue;
          const p = pic.p;
          const table = deskTable(p, this.decor);
          const name = (gift ? '🎁 ' : '') + (k.ownerName || 'โต๊ะประจำ');
          const w = g.measureText(name).width + 10 * d;
          const h = 12 * d;
          // the middle of the table's front edge (the chair's middle when the chair has no table)
          const sf = table ? deskSurface(table) : null;
          const cxm = sf ? (sf.x0 + sf.x1) / 2 : p.x + pic.w / 2;
          const edge = sf ? sf.y1 : p.y + 3;
          const sx = Math.round(cxm * S - ox - w / 2);
          const sy = Math.round((edge - 1) * S - oy - h);
          if (sx > cw || sy > ch || sx + w < 0 || sy + h < 0) continue;
          if (gift) this.activityHits.push({ tab: 'gifts', x: sx, y: sy, w, h });
          const mine = k.owner === this.c.me.uid;
          g.save();
          g.shadowColor = 'rgba(0,0,0,.25)';
          g.shadowBlur = 2 * d;
          g.shadowOffsetY = 1 * d;
          rrect(g, sx, sy, w, h, 2 * d, '#f3e6cf');
          g.restore();
          g.strokeStyle = mine ? '#4a4fe0' : '#b8946a';
          g.lineWidth = Math.max(1, d);
          g.beginPath();
          g.roundRect(sx + 0.5, sy + 0.5, w - 1, h - 1, 2 * d);
          g.stroke();
          g.fillStyle = '#5b4326';
          g.fillText(name, sx + 5 * d, sy + h / 2 + 0.5);
        }
      }
    }
    g.textBaseline = 'middle';
    // name tags, or live tiles for people in earshot (Gather-style)
    const near = new Set(this.nearby.value);
    const tagFont = `600 ${Math.round(11.5 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
    const talking = this.c.mesh.speaking.value;
    const people: {
      key: string;
      uid: string;
      pid: string;
      name: string;
      e: Self;
      you: boolean;
      tile: boolean;
      cam: MediaStream | null;
      mic: boolean;
      talk: boolean;
      status: Status;
      label: string;
      /** Do not disturb: a small moon on the name tag. */
      dnd: boolean;
      /** Talk group id (0 for none), shown as a speech bubble in the group's colour on the name tag. */
      grp: number;
      /** Their power while they have fight mode on: a pillow beside the name and a bar over the head. */
      power?: FightState | null;
    }[] = [];
    const fights = !house.house.value?.fight?.off;
    const groups = house.groupBySid.value;
    const grpOf = (sid: number) => groups.get(sid)?.id ?? 0;
    if (!riding.has(house.sid.value))
      people.push({
        key: 'me',
        uid: this.c.me.uid,
        pid: myPid,
        // your own name, as friends see it (not "คุณ")
        name: this.c.me.name,
        e: me,
        you: true,
        tile: near.size > 0,
        // cameras are in the floating camera box (Call.tsx), not over heads
        cam: null,
        mic: this.c.media.mic.value,
        talk: near.size > 0 && this.c.media.mic.value && this.c.media.loud.value,
        status: this.c.status(),
        label: this.c.label(),
        dnd: dndOn(),
        grp: grpOf(house.sid.value),
        power: fights ? (house.shownFight(house.sid.value) ?? null) : null,
      });
    for (const e of house.ents.values()) {
      if (!this.onMyFloor(e) || riding.has(e.sid)) continue;
      people.push({
        key: String(e.sid),
        uid: e.uid,
        pid: pidOf(e.uid),
        name: e.name,
        e,
        you: false,
        tile: near.has(e.sid),
        cam: null,
        mic: e.mic,
        talk: talking.has(e.sid),
        status: e.status,
        label: e.label ?? '',
        dnd: dndActive(e.dnd, Date.now()) > 0,
        grp: grpOf(e.sid),
        power: fights ? (house.shownFight(e.sid) ?? null) : null,
      });
    }
    this.drawCarTags(g, d, S, ox, oy);
    // test hook: who wears a group bubble (sid:group id)
    let marks2 = '';
    for (const p of people) if (p.grp) marks2 += `${marks2 ? ',' : ''}${p.you ? house.sid.value : p.key}:${p.grp}`;
    this.hook('grpMarks', marks2);
    // people sitting at a desk show as the small seated character with a name tag, not as a big tile over the desk
    this.gameTagBoxes = [];
    const nameTags: string[] = [];
    const bars: string[] = [];
    for (const p of people) {
      const e = p.e;
      const cx = Math.round(e.x * S - ox);
      // a carried piece rides over the head: the tile and name pill go above it
      const top = Math.round((e.y - (e.sit ? 19 : 23) - this.carriedHeight(e)) * S - oy) - 3 * d;
      if (cx < -TAG_X || cx > cw + TAG_X || top < -TAG_UP || top > ch + TAG_DOWN) continue;
      let head = top;
      g.font = tagFont;
      // what they play at a table (they may sit anywhere): its icon goes before their name, and pressing the tag opens it
      const plays = this.playing.get(p.uid);
      const shown = plays ? `${plays.text} ${p.name}` : p.name;
      // names stay on the screen: a tag that would cross an edge slides in, as long as the person is on the screen
      const keepIn = (x: number, w: number) => fitTag(x, w, cw, 4 * d, cx);
      // a person with a camera on shows its picture over their head while they talk; everyone else is a name tag
      const camTile = p.tile && !!p.cam;
      if (camTile) {
        const ts = Math.round(46 * d);
        head = top - ts - 12 * d;
        const x = cx - ts / 2;
        rrect(g, x - 2 * d, head - 2 * d, ts + 4 * d, ts + 4 * d, 12 * d, 'rgba(255,255,255,.96)');
        g.save();
        g.beginPath();
        g.roundRect(x, head, ts, ts, 10 * d);
        g.clip();
        const video = this.videoFor(p.key, p.cam);
        if (video) {
          const vw2 = video.videoWidth;
          const vh2 = video.videoHeight;
          const s = Math.min(vw2, vh2);
          g.imageSmoothingEnabled = true;
          g.drawImage(video, (vw2 - s) / 2, (vh2 - s) / 2, s, s, x, head, ts, ts);
          g.imageSmoothingEnabled = false;
        } else {
          g.fillStyle = A.PEOPLE[p.pid]?.bg ?? '#3B5BB5';
          g.fillRect(x, head, ts, ts);
          const face = A.porSrc(p.pid);
          const side = Math.min(face.width, face.height);
          g.drawImage(face, (face.width - side) / 2, 0, side, side, x, head, ts, ts);
        }
        g.font = `600 ${Math.round(9.5 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
        const gx = p.grp ? 12 * d : 0;
        const px = p.power ? PILLOW_W * d : 0;
        const nw = g.measureText(shown).width + 8 * d + gx + px;
        rrect(g, x + 3 * d, head + ts - 16 * d, nw, 13 * d, 4 * d, 'rgba(18,20,34,.72)');
        if (p.grp)
          groupBubble(g, x + 6 * d, head + ts - 9.5 * d, 1.2 * d, GROUP_COLS[(p.grp - 1) % GROUP_COLS.length]!);
        g.fillStyle = '#fff';
        g.fillText(shown, x + 7 * d + gx, head + ts - 9.5 * d);
        if (p.power) drawPillow(g, x + nw - PILLOW_W * d + 3 * d, head + ts - 9.5 * d, d);
        g.restore();
        if (plays) this.gameTagBoxes.push({ table: plays.table, x, y: head, w: ts, h: ts });
        nameTags.push(
          `${p.you ? 'me' : p.key}:cam,${Math.round(x / this.dpr)},${Math.round(head / this.dpr)},${ts},${ts}`,
        );
        const ring = p.uid === marks?.speaker ? GOLD : p.talk ? TALK : null;
        if (ring) {
          g.strokeStyle = ring;
          g.lineWidth = 3 * d;
          g.beginPath();
          g.roundRect(x - 1.5 * d, head - 1.5 * d, ts + 3 * d, ts + 3 * d, 11 * d);
          g.stroke();
        }
        if (!p.mic) {
          g.fillStyle = '#E5484D';
          g.beginPath();
          g.arc(x + ts - 3 * d, head + 3 * d, 6.5 * d, 0, 7);
          g.fill();
          g.strokeStyle = '#fff';
          g.lineWidth = 1.6 * d;
          g.beginPath();
          g.moveTo(x + ts - 6.5 * d, head - 0.5 * d);
          g.lineTo(x + ts + 0.5 * d, head + 6.5 * d);
          g.stroke();
        }
      } else {
        this.videoFor(p.key, null);
        const tw = g.measureText(shown).width;
        const gx = p.grp ? 14 * d : 0;
        const px = p.power ? PILLOW_W * d : 0;
        const w = tw + 26 * d + gx + px;
        const h = 20 * d;
        const x = keepIn(cx - w / 2, w);
        const y = top - h;
        rrect(g, x, y, w, h, 7 * d, p.you ? 'rgba(74,79,224,.95)' : 'rgba(30,33,54,.9)');
        const ring = p.uid === marks?.speaker ? GOLD : p.talk ? TALK : null;
        if (ring) {
          g.strokeStyle = ring;
          g.lineWidth = 2 * d;
          g.beginPath();
          g.roundRect(x - 1 * d, y - 1 * d, w + 2 * d, h + 2 * d, 8 * d);
          g.stroke();
        }
        if (p.grp) groupBubble(g, x + 5 * d, y + h / 2, 1.5 * d, GROUP_COLS[(p.grp - 1) % GROUP_COLS.length]!);
        g.fillStyle = STATUS_HEX[p.status] ?? STATUS_HEX.free;
        g.beginPath();
        g.arc(x + 10 * d + gx, y + h / 2, 3.2 * d, 0, 7);
        g.fill();
        g.fillStyle = '#fff';
        g.fillText(shown, x + 18 * d + gx, y + h / 2 + 0.5);
        if (p.power) drawPillow(g, x + w - 7 * d - 11 * d, y + h / 2, d);
        // near others and the mic is off: the same red mute mark the camera picture has, on the tag's corner
        if (p.tile && !p.mic) {
          g.fillStyle = '#E5484D';
          g.beginPath();
          g.arc(x + w - 2 * d, y + 2 * d, 6 * d, 0, 7);
          g.fill();
          g.strokeStyle = '#fff';
          g.lineWidth = 1.5 * d;
          g.beginPath();
          g.moveTo(x + w - 5 * d, y - 1 * d);
          g.lineTo(x + w + 1 * d, y + 5 * d);
          g.stroke();
        }
        // do not disturb: a small moon on the tag's left corner
        if (p.dnd) {
          g.fillStyle = '#3A3F6E';
          g.beginPath();
          g.arc(x + 1 * d, y + 2 * d, 7 * d, 0, 7);
          g.fill();
          g.strokeStyle = '#fff';
          g.lineWidth = 1.5 * d;
          g.stroke();
          g.fillStyle = '#FFD76A';
          g.beginPath();
          g.arc(x + 1 * d, y + 2 * d, 3.6 * d, 0.5 * Math.PI, 1.5 * Math.PI);
          g.arc(x + 2.8 * d, y + 2 * d, 3.1 * d, 1.5 * Math.PI, 0.5 * Math.PI, true);
          g.fill();
        }
        if (plays) this.gameTagBoxes.push({ table: plays.table, x, y, w, h });
        nameTags.push(
          `${p.you ? 'me' : p.key}:pill,${Math.round(x / this.dpr)},${Math.round(y / this.dpr)},${Math.round(w / this.dpr)},${Math.round(h / this.dpr)}`,
        );
        head = y;
      }
      if (p.power) {
        const now = Date.now();
        const hp = powerNow(p.power, now);
        // up only while power is not full, someone is down or safe, or a blow was just given or taken
        const hotAt = this.hot.get(p.you ? this.c.house.sid.peek() : Number(p.key)) ?? 0;
        if (hp < FIGHT_HP || p.power.downUntil > now || p.power.safeUntil > now || now - hotAt < BAR_HOT_MS) {
          head = drawPower(g, hp, cx, head - 2 * d, d);
          bars.push(`${p.you ? 'me' : p.key}:${hp},${p.power.downUntil > now ? 'down' : 'up'}`);
        }
      }
      {
        const badges: { text: string; bg: string; ink: string; edge?: string }[] = [];
        const help = house.office?.value.help.find((h) => h.uid === p.uid && h.until > house.serverNow());
        if (help)
          badges.push({
            text: `✋ ${help.text.length > 26 ? `${help.text.slice(0, 25)}…` : help.text}`,
            bg: '#ffc353',
            ink: '#372312',
          });
        if (p.label) badges.push({ text: p.label, bg: '#FBEFC9', ink: '#4A3A1C', edge: '#D9B35A' });
        if (marks) {
          const hand = marks.hands.get(p.uid);
          if (p.uid === marks.speaker) badges.push({ text: 'ตาพูด', bg: GOLD, ink: '#2A2210' });
          if (hand !== undefined) badges.push({ text: `✋ ${hand}`, bg: '#FFF4D6', ink: '#5A4310' });
        }
        if (badges.length) {
          g.font = `700 ${Math.round(10.5 * d)}px Anuphan, "Noto Sans Thai", sans-serif`;
          const bh = 18 * d;
          const widths = badges.map((b) => g.measureText(b.text).width + 14 * d);
          const rowW = widths.reduce((a, b) => a + b, 0) + (badges.length - 1) * 4 * d;
          let bx = keepIn(cx - rowW / 2, rowW);
          // a label sits snug on the name tag, like a speech tag; meeting marks keep a little gap
          const by = head - bh - (p.label ? 1 : 4) * d;
          badges.forEach((b, i) => {
            const bw = widths[i]!;
            if (help && i === 0) this.activityHits.push({ tab: 'help', uid: p.uid, x: bx, y: by, w: bw, h: bh });
            rrect(g, bx, by, bw, bh, 9 * d, b.bg);
            if (b.edge) {
              g.strokeStyle = b.edge;
              g.lineWidth = 1.5 * d;
              g.beginPath();
              g.roundRect(bx + 0.75 * d, by + 0.75 * d, bw - 1.5 * d, bh - 1.5 * d, 8.5 * d);
              g.stroke();
            }
            g.fillStyle = b.ink;
            g.fillText(b.text, bx + 7 * d, by + bh / 2 + 0.5);
            bx += bw + 4 * d;
          });
          head = by;
        }
      }
      const say = e.say;
      if (say && say.until > now) {
        g.font = tagFont;
        const bw = g.measureText(say.text).width + 20 * d;
        const bh = 26 * d;
        const bx = keepIn(cx - bw / 2, bw);
        const by = head - bh - 10 * d;
        g.shadowColor = 'rgba(0,0,0,.22)';
        g.shadowBlur = 8 * d;
        rrect(g, bx, by, bw, bh, 10 * d, '#fff');
        g.beginPath();
        g.moveTo(cx - 5 * d, by + bh - 1);
        g.lineTo(cx + 5 * d, by + bh - 1);
        g.lineTo(cx, by + bh + 6 * d);
        g.closePath();
        g.fill();
        g.shadowBlur = 0;
        g.fillStyle = '#252A47';
        g.fillText(say.text, bx + 10 * d, by + bh / 2 + 0.5);
        head = by;
      }
      const em = e.emote;
      if (em && em.until > now) {
        const p2 = 1 - (em.until - now) / 2600;
        g.font = `${Math.round(26 * d)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
        g.globalAlpha = Math.min(1, (1 - p2) * 3);
        g.fillText(EMOJI[em.e], cx - 13 * d, head - 18 * d - p2 * 24 * d);
        g.globalAlpha = 1;
      }
    }
    // test hook: the name tags, "who:kind,x,y,w,h;…" (css px, in the canvas)
    this.hook('nameTags', nameTags.join(';'));
    // test hook: the power bars, "who:power,up|down;…"
    this.hook('fight', bars.join(';'));
    // test hook: where the game tags are on screen, "table:x,y,w,h;…" (css px)
    if (this.gameTagBoxes.length || this.hooked.gameTags) {
      const cr = this.box!;
      const v = this.gameTagBoxes
        .map(
          (b) =>
            `${b.table}:${Math.round(cr.left + b.x / this.dpr)},${Math.round(cr.top + b.y / this.dpr)},${Math.round(b.w / this.dpr)},${Math.round(b.h / this.dpr)}`,
        )
        .join(';');
      this.hook('gameTags', v);
    }
    // drop videos of people who left
    if (this.videos.size)
      for (const key of [...this.videos.keys()]) if (!people.some((p) => p.key === key)) this.videoFor(key, null);
  }

  /**
   * The indoor spaces lit evenly at night (map px), all as bright as the space under the house: that space, the meeting
   * room, and every built room and corridor (their floors, wall to wall).
   */
  private litRooms(): A.Rect[] {
    const meet = A.ZONES.find((z) => z.id === 'meet')?.r;
    return litAreas(
      [[A.FX0, A.FY0, A.FX1 - A.FX0, A.FY1 - A.FY0], ...(meet ? [meet] : [])],
      this.geo.rooms,
      this.layout.corridors,
    );
  }

  private nightPass(g: CanvasRenderingContext2D, now: number) {
    const { S, ox, oy } = this;
    const n = this.ncv;
    resizeCanvas(n, this.cv);
    const ng = n.getContext('2d')!;
    ng.globalCompositeOperation = 'source-over';
    ng.clearRect(0, 0, n.width, n.height);
    ng.fillStyle = 'rgba(14,18,44,.58)';
    ng.fillRect(0, 0, n.width, n.height);
    ng.globalCompositeOperation = 'destination-out';
    // the rooms are lit evenly from wall to wall (ceiling lights), so only the yard outside is dark
    ng.fillStyle = 'rgba(0,0,0,.6)';
    for (const [x, y, w, h] of this.litRooms()) ng.fillRect(x * S - ox, y * S - oy, w * S, h * S);
    this.playerLight.x = this.self.x;
    this.playerLight.y = this.self.y - 8;
    const lights = [...A.LIGHTS, ...this.fires, ...this.lamps, this.playerLight];
    for (const L of lights) {
      const fl = L.f ? 0.94 + 0.06 * Math.sin(now / 90 + L.x) : 1;
      const sx = L.x * S - ox;
      const sy = L.y * S - oy;
      const r = L.r * S * fl;
      if (sx < -r || sy < -r || sx > n.width + r || sy > n.height + r) continue;
      ng.fillStyle = this.lightBrushes.gradient(ng, L, 'mask', sx, sy, r);
      ng.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
    g.drawImage(n, 0, 0);
    g.globalCompositeOperation = 'lighter';
    lights.pop(); // The player's light only cuts out the darkness. The lamps also cast a glow.
    for (const L of lights) {
      const sx = L.x * S - ox;
      const sy = L.y * S - oy;
      const r = L.r * S * 0.7;
      if (sx < -r || sy < -r || sx > n.width + r || sy > n.height + r) continue;
      g.fillStyle = this.lightBrushes.gradient(g, L, 'glow', sx, sy, r);
      g.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = 'source-over';
  }
}

/** A tiny speech bubble (7x5 units and a 2x1 tail) whose left edge is x, centred on y. */
function groupBubble(g: CanvasRenderingContext2D, x: number, y: number, u: number, col: string) {
  g.fillStyle = col;
  g.fillRect(x, y - 3 * u, 7 * u, 5 * u);
  g.fillRect(x + u, y + 2 * u, 2 * u, u);
}
