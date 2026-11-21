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
  on: boolean;
  card(): void;
  flip(): void;
  chip(): void;
  win(): void;
  lose(): void;
  whoosh(): void;
  splat(): void;
  bonk(): void;
  pop(): void;
  knock(): void;
}

export const INK: string;
export const SV: string[];
export const SUIT_SVG: string[];
export function icon(name: string): string;
export function svgRows(rows: string[], pal?: Record<string, string>): string;
export function mk(w: number, h: number): HTMLCanvasElement;
export const PEOPLE: Record<string, Person>;
export function sprite(pid: string, dir: Dir, frame: number, sit: boolean): HTMLCanvasElement;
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
export const WW: number;
export const WH: number;
export const FX0: number;
export const FY0: number;
export const FX1: number;
export const FY1: number;
export const STATIC: HTMLCanvasElement;
export const PROPS: Prop[];
export const SOLIDS: Rect[];
export const ZONES: Zone[];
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
export const Radio: { toggle(): boolean };
export const BM: Record<string, { rows: string[]; pal: Record<string, string> }>;
