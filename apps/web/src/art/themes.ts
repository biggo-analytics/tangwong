import type { HouseTheme } from '@tangwong/protocol';
import catalog from './rooms.json';

interface Finish {
  name: string;
  floor: (typeof catalog.floors)[number];
  wall: (typeof catalog.walls)[number];
  outside: string;
  fusedOutside?: { day: string; night: string };
  grass: { base: string; dark: string; blade: string; edge: string; light: string; spark: string; spark2: string };
  /** The lawn is the pack's grass with small tufts (the lawn sheet, scripts/grass.mjs); `grass` above then only stands
      in until it loads. `base` is the grass's green and `edge` the darker blades that hang over the dirt path. */
  packGrass?: { base: string; edge: string };
}

/** Only the central house and garden follow the theme. The builder's rooms keep their chosen materials. */
const floor = (id: string) => catalog.floors.find((f) => f.id === id)!;
const wall = (id: string) => catalog.walls.find((w) => w.id === id)!;
export const FINISHES: Record<HouseTheme, Finish> = {
  classic: {
    name: 'ดั้งเดิม',
    floor: floor('cream'),
    wall: wall('wood'),
    outside: '#1F3F36',
    // The compact office has no lawn. The 58% night pass over #535A81 gives the preview's #2B3050.
    fusedOutside: { day: '#9EBBCF', night: '#535A81' },
    grass: {
      base: '#3D8C4F',
      dark: '#2F7947',
      blade: '#246844',
      edge: '#1F7F43',
      light: '#479B56',
      spark: '#8EBB46',
      spark2: '#56AD3C',
    },
    packGrass: { base: '#479757', edge: '#2F7F45' },
  },
  forest: {
    name: 'ป่าสน',
    floor: floor('wood-gold'),
    wall: wall('tan'),
    outside: '#153832',
    grass: {
      base: '#397B60',
      dark: '#27694D',
      blade: '#21543E',
      edge: '#1C674F',
      light: '#56936F',
      spark: '#CFCE65',
      spark2: '#83B745',
    },
  },
  coast: {
    name: 'ริมทะเล',
    floor: floor('tile-white'),
    wall: wall('sky'),
    outside: '#183C50',
    grass: {
      base: '#48A390',
      dark: '#358E7B',
      blade: '#2B7767',
      edge: '#2D8475',
      light: '#61B5A0',
      spark: '#F3D385',
      spark2: '#9DDBA0',
    },
  },
  blossom: {
    name: 'สวนดอกไม้',
    floor: floor('check-pink'),
    wall: wall('coral'),
    outside: '#433344',
    grass: {
      base: '#789B55',
      dark: '#60874B',
      blade: '#4A713D',
      edge: '#5A7840',
      light: '#93B764',
      spark: '#FFBCDB',
      spark2: '#FC7CAF',
    },
  },
};
