import type { HouseTheme } from '@tangwong/protocol';
import type { FINISHES } from './themes';

export type Dir = 'down' | 'up' | 'left' | 'right';
export type Rect = [number, number, number, number];
export interface Person {
  name: string;
  skin: string;
  hair: string;
  hairStyle: string;
  shirt: string;
  shirt2: string;
  pants: string;
  pattern?: string;
  bg: string;
}
export interface Zone {
  id: string;
  name: string;
  r: Rect;
  act: string | null;
  label?: [number, number];
}
export interface Prop {
  y: number;
  draw(g: CanvasRenderingContext2D, t: number): void;
}
export interface Light {
  x: number;
  y: number;
  r: number;
  c: string;
  f?: number;
}
export interface Sfx {
  /** The switch for the game and effect sounds. The alerts (chat, poke, ring) are not affected by it. */
  on: boolean;
  /** The audio context, made and resumed when asked; call it from a user gesture so the browser lets it run. */
  ctx(): { state: string; resume(): Promise<void> } | null;
  /** Level, 0 to 1 (50% by default; 100% is 15 times the old top level), of the game and effect sounds. */
  volume: number;
  /** Level, 0 to 1, of the private chat alert (a message to me, a mention). */
  alertVolume: number;
  /** Level, 0 to 1, of the house chat sound. */
  houseVolume: number;
  /** Level, 0 to 1, of the ring: a call, a poke, the bell. */
  ringVolume: number;
  /** Level, 0 to 1, of a game invitation. */
  inviteVolume: number;
  /** The library sound a row plays (`alert`, `house`, `ring`, `invite`). */
  pick(bus: string): string;
  setPick(bus: string, id: string): void;
  /** Play a library sound on a bus (`fx`, `alert`, `house`, `ring`, `invite`), at that bus's level. */
  play(id: string, bus?: string): void;
  /** One plain note, for a sound that is not in the library: `slide` Hz up or down, `delay` seconds from now. */
  tone(
    hz: number,
    seconds: number,
    how?: { type?: OscillatorType; gain?: number; slide?: number; delay?: number },
  ): void;
  /** a card sliding across felt and landing */
  card(delay?: number): void;
  /** a card snapped over */
  flip(delay?: number): void;
  /** one clay chip set down */
  chip(delay?: number): void;
  /** a handful of chips raked in */
  chips(): void;
  /** cards swept off the table */
  sweep(): void;
  /** lift, set down and square a cut (timed to the deck's cut animation) */
  cut(): void;
  /** split, riffle and square (timed to the deck's shuffle animation) */
  riffle(): void;
  /** a knuckle on the felt */
  tap(delay?: number): void;
  win(): void;
  lose(): void;
  whoosh(): void;
  splat(): void;
  bonk(): void;
  hit(kind: 'soft' | 'hard' | 'zap' | 'guard'): void;
  pop(): void;
  ting(): void;
  knock(): void;
  /** A short friendly two-note chime (a poke: someone wants to talk). */
  chime(): void;
  /** The chat sounds, a little louder than pop and chime: a message in the house or a room, and a private message or an @mention. */
  chatPop(): void;
  chatChime(): void;
  /** The chosen ring sound again every 1.8 s (a poke, a call), until stopRing(), or maxMs (default 12 s; 0 never ends), softer after `quietAfter` ms. `bus` is `invite` for a game invitation. */
  ring(maxMs?: number, bus?: 'ring' | 'invite', quietAfter?: number): void;
  /** Stop ringing; with `only`, only when that bus is the one ringing. */
  stopRing(only?: 'ring' | 'invite'): void;
  readonly ringing: boolean;
}

export const INK: string;
export const SV: string[];
export const SUIT_SVG: string[];
export function icon(name: string): string;
export function svgRows(rows: string[], pal?: Record<string, string>): string;
export function mk(w: number, h: number): HTMLCanvasElement;
/** fillRect shorthand: (x, y, w, h, colour). */
export function rectFn(g: CanvasRenderingContext2D): (x: number, y: number, w: number, h: number, c: string) => void;
export function mulberry32(seed: number): () => number;
export const finish: (typeof FINISHES)[HouseTheme];
export function useTheme(theme: HouseTheme): boolean;
/** The lawn pattern of the first house's map, painted into a rectangle (map px) with its own random stream. */
export function grass(
  R: (x: number, y: number, w: number, h: number, c: string) => void,
  rnd: () => number,
  x: number,
  y: number,
  w: number,
  h: number,
  palette?: typeof finish.grass,
): void;
/** The one colour that carries the lawn of the live theme on past what is painted. */
export function lawnColor(): string;
/** A lawn over a rectangle (map px): the pack's grass and tufts where the theme has them and they have loaded. */
export function lawn(
  g: CanvasRenderingContext2D,
  rnd: () => number,
  x: number,
  y: number,
  w: number,
  h: number,
  finishes?: (typeof FINISHES)[HouseTheme],
  sheet?: CanvasImageSource | null,
): void;
/** Settles once the pack lawn's pictures are in (true) or missing (false). */
export const lawnReady: Promise<boolean>;
export const PEOPLE: Record<string, Person>;
export function sprite(pid: string, dir: Dir, frame: number, sit: boolean): HTMLCanvasElement;
export function spriteAnim(
  pid: string,
  dir: Dir,
  moving: boolean,
  walk: number,
  sit: boolean,
  now: number,
  /** Sitting facing the camera on a seat: the whole front frame with legs and shoes (else cut at the hips). */
  full?: boolean,
): HTMLCanvasElement;
/** Give a person a layered look (part image urls, draw order) or clear it with null; chibi until loaded. */
export function setPersonLz(pid: string, urls: string[] | null): void;
export function lzReady(pid: string): boolean;
/** The look's key; it changes when the look does. */
export function lzKey(pid: string): string;
/** The whole 896x640 character sheet (every pose), or null while it loads (the first call starts the load). */
export function lzFull(pid: string): HTMLCanvasElement | null;
/** Let go of the full sheets that no pose has needed for a few minutes (2.3 MB each); `now` from performance.now(). */
export function lzTrim(now: number): void;
export function onLz(cb: (pid: string) => void): () => void;
export function porSrc(pid: string): HTMLCanvasElement;
export function portrait(pid: string): HTMLCanvasElement;
export const DOG: HTMLCanvasElement[];
export function setPerson(
  pid: string,
  name: string,
  colors: { skin: string; hair: string; style: string; shirt: string; pattern: string },
): Person;
export function shade(hex: string, k: number): string;
export function hashStr(s: string): number;
export const TV: { on: boolean; cv: HTMLCanvasElement | HTMLVideoElement | null };
/** A string that changes exactly when the TV's idle screen does (now: the frame time); null while it shows a moving picture. */
export function tvKey(now: number): string | null;
/** The numbers the TV's idle screen is drawn from at a time (the old TV, or the LimeZu one): the scan row, the dots' x, the white dot's offsets. */
export function tvPic(now: number, old: boolean): number[];
/** How far left of the first house the TV corner stands (live: changes with the map version). */
export const TVX: number;
export const WW: number;
export const WH: number;
export const FX0: number;
export const FY0: number;
export const FX1: number;
export const FY1: number;
/** The first house's map, current version (see useMap): what differs between the versions, as the UI and the engine ask about it. */
export const MAP: {
  /** 'v1' (every house made before map versions), 'v2' (the smaller under-house) or 'v3' (a new house: no first house at all). */
  readonly ver: string;
  /** A v2 house with a fused plan: the under-house is one building with the room block (no lawn, yard, fence, trees or stairs). */
  readonly fused: boolean;
  /** Has the built-in meeting room (the 'meet' zone, its card, its chairs). */
  readonly meet: boolean;
  /** Has the hammock. */
  readonly hammock: boolean;
  /** The entrance in the back wall: its x range in px, or null (no gap). */
  readonly gap: readonly [number, number] | null;
  /** Where the engine puts you until the house says otherwise. */
  readonly spawn: { readonly x: number; readonly y: number };
  /** A first house with its floor, walls and furniture spots (false on a v3 house, which has none: only the plan's land and rooms). */
  readonly base: boolean;
  /** The whisper room's door and the built-in meeting room's door (null: none), shut to people outside while locked. */
  readonly whisperDoor: Rect;
  /** A spot of open floor in the middle of the under-house (the side panel's ใต้ถุน row steps there). */
  readonly under: Rect | null;
  readonly meetDoor: Rect | null;
};
/**
 * Make this map version the current one ('v1' for anything else): sizes, zones, solids, labels, lights, props and the static picture
 * follow, in place. Safe to call again with the same version.
 */
export function useMap(ver: string | undefined, fuse?: boolean): void;
/** The places of a map version, whichever map is current: out in an area (ADR 0053) the page still lists those of the house. */
export function placesOf(ver: string | undefined, fuse?: boolean): Places;
export interface Places {
  readonly fused: boolean;
  readonly base: boolean;
  readonly meet: boolean;
  readonly hammock: boolean;
  readonly zones: readonly Zone[];
  readonly gameAreas: readonly { id: string; name: string; r: Rect; act: string }[];
}
export const STATIC: HTMLCanvasElement;
export const PROPS: Prop[];
export const SOLIDS: Rect[];
export const ZONES: Zone[];
/** The first house's game spots (pok deng, dummy, the OX lawn): decor pieces now, so not zones; the side panel and games popup list their tables. */
export const GAME_AREAS: { id: string; name: string; r: Rect; act: string }[];
export const UNDER: Zone;
export const YARD: Zone;
export const LABELS: [number, number, string][];
export const BULBS: [number, number][];
export const LIGHTS: Light[];
export const PROMPTS: Record<string, [string, string]>;
/** Chairs at the meeting table: x, y and the way the sitter faces. */
export const MEET_SEATS: [number, number, Dir][];
/** Where people stand after leaving the meeting room (just outside its door). */
export const MEET_EXIT: [number, number];
/** Clickable things on the map (the meeting whiteboard …). */
export const SPOTS: { id: string; r: Rect }[];
export const SFX: Sfx;
/** The ids of the sound library (the names are in lib/sounds.ts). */
export const SOUND_IDS: string[];
export const Radio: { toggle(): boolean };
export const BM: Record<string, { rows: string[]; pal: Record<string, string> }>;
