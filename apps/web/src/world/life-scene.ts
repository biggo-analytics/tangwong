import { signal } from '@preact/signals';
import * as A from '../art/art.js';
import type { HouseSession } from '../lib/house';
import type { MusicPlayer } from '../lib/music';
import type { World } from './engine';

export const APPLIANCES = ['fridge', 'coffee', 'jukebox', 'tv', 'bed'] as const;
export type Appliance = (typeof APPLIANCES)[number];

/** UI for this live session, never carried from one house into the next. */
function controls() {
  return {
    appliance: signal<Appliance>('fridge'),
    ambience: signal(false),
    effects: signal(true),
    world: null as World | null,
    music: null as MusicPlayer | null,
    open: null as ((tab: string) => void) | null,
  };
}
const sessions = new WeakMap<HouseSession, ReturnType<typeof controls>>();
export function lifeControls(house: HouseSession) {
  let ui = sessions.get(house);
  if (!ui) {
    ui = controls();
    sessions.set(house, ui);
  }
  return ui;
}

/** Which life appliance a placed piece is (fridge, coffee machine, tv, music box), if any. */
export function applianceOf(item: string): Appliance | null {
  return item.startsWith('fridge-')
    ? 'fridge'
    : /^coffee-(machine|vending)/.test(item)
      ? 'coffee'
      : /^(wall-)?tv(-|$)/.test(item)
        ? 'tv'
        : /^(radio-grey|boombox|jukebox)$/.test(item)
          ? 'jukebox'
          : null;
}

/** What a person gets to do at each appliance, as the line on the E prompt. */
export const APPLIANCE_USE: Record<Appliance, string> = {
  fridge: 'เปิดตู้เย็น',
  coffee: 'ชงกาแฟ',
  jukebox: 'เปิดเพลง',
  tv: 'เปิดทีวี',
  bed: 'นอน',
};

/** Beds already have their own double-click action in the world. */
export function openAppliance(house: HouseSession, item: string): boolean {
  const appliance = applianceOf(item);
  if (!appliance) return false;
  const ui = lifeControls(house);
  if (!ui.open) return false;
  ui.appliance.value = appliance;
  ui.open('furniture');
  return true;
}

interface Feet {
  x: number;
  y: number;
  dir: string;
}
interface Dog {
  x: number;
  y: number;
  left: boolean;
  stepping: boolean;
  playing: boolean;
  eating: boolean;
}
const dogs = new WeakMap<HouseSession, { x: number; y: number; frame: number; left: boolean }>();

/** The same dog already lying under the house. Follow the selected avatar locally, without a movement stream. */
export function dogAt(house: HouseSession, uid: string, me: Feet, frame: number): Dog {
  const dog = house.life?.value.dog;
  const now = house.serverNow?.() ?? Date.now();
  const lead = dog?.walk && dog.walk.until > now ? dog.walk.uid : null;
  let person: Feet | undefined;
  if (lead === uid) person = me;
  else if (lead) {
    for (const peer of house.ents.values()) {
      if (peer.uid === lead) {
        person = peer;
        break;
      }
    }
  }
  const playing = !!dog?.play && now - dog.play < 4500;
  const eating = !!dog?.feed && now - dog.feed < 4500;
  const x = (person ? person.x + (person.dir === 'left' ? 16 : -16) : 124) + (playing ? Math.sin(frame / 220) * 8 : 0);
  const y = person ? person.y + (person.dir === 'down' ? -9 : 5) : 221;
  const p = dogs.get(house) ?? { x, y, frame, left: false };
  const distance = Math.hypot(x - p.x, y - p.y);
  const amount = distance > 120 || distance < 0.5 ? 1 : 1 - Math.exp(-(frame - p.frame) / 95);
  if (Math.abs(x - p.x) > 1) p.left = x < p.x;
  else if (distance < 0.5) p.left = person?.dir === 'left';
  p.x += (x - p.x) * amount;
  p.y += (y - p.y) * amount;
  p.frame = frame;
  dogs.set(house, p);
  return { x: Math.round(p.x), y: Math.round(p.y), left: p.left, stepping: distance > 2, playing, eating };
}

export function drawHouseDog(g: CanvasRenderingContext2D, dog: Dog, now: number) {
  g.save();
  g.translate(dog.x, dog.y);
  if (dog.left) g.scale(-1, 1);
  const hop = dog.playing
    ? Math.round(5 * Math.abs(Math.sin(now / 150)))
    : dog.stepping
      ? Math.round(Math.sin(now / 70))
      : 0;
  const beat = dog.stepping || dog.eating ? 130 : 900;
  g.drawImage(A.DOG[Math.floor(now / beat) % 2]!, -11, -12 - hop);
  if (dog.playing) {
    g.fillStyle = '#ea8251';
    g.fillRect(11, -6 - hop, 5, 5);
    g.fillStyle = '#fff8d8';
    g.fillRect(12, -5 - hop, 2, 1);
  } else if (dog.eating) {
    g.fillStyle = '#9a582d';
    g.fillRect(8, -4, 7, 2);
    g.fillStyle = '#657fd3';
    g.fillRect(6, -2, 10, 2);
  }
  g.restore();
}
