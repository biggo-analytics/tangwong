import type { TeamOverview } from '@tangwong/protocol/team';
import { worldWasm } from '../lib/browser-wasm';
import type { HouseSession } from '../lib/house';
import { watchWork } from '../lib/work-read';
import type { World } from './engine';

/** Keep labels short and readable even without colour. Only the current viewer's allowed projects arrive. */
export function lampOf(row: TeamOverview) {
  const state =
    worldWasm()?.wasm.world_work_status(row.open, row.late, row.blocked) ??
    (row.blocked ? 3 : row.late ? 2 : row.open ? 1 : 0);
  if (state === 3) return { text: `ติด ${row.blocked}`, colour: '#ff8c82' };
  if (state === 2) return { text: `เลยกำหนด ${row.late}`, colour: '#ffd875' };
  return { text: state === 1 ? `งาน ${row.open}` : 'ครบแล้ว', colour: '#74ebbc' };
}

export function projectLamps(house: HouseSession, world: Pick<World, 'drawProject' | 'projectLights' | 'resumeMap'>) {
  const stop = watchWork(house, 'team-overview', (rows) => {
    const lamps = new Map(rows?.map((r) => [r.zone, lampOf(r)]));
    world.projectLights = lamps.size ? lamps : undefined;
    world.drawProject = lamps.size
      ? (g, zone, x, y, d) => {
          const lamp = lamps.get(zone);
          if (!lamp) return 0;
          const w = Math.ceil(g.measureText(lamp.text).width + 28 * d);
          g.fillStyle = '#252b45';
          g.beginPath();
          g.roundRect(x, y, w, 20 * d, 5 * d);
          g.fill();
          g.fillStyle = lamp.colour;
          g.fillRect(x + 6 * d, y + 5 * d, 9 * d, 9 * d);
          g.fillStyle = '#ffffff';
          g.fillRect(x + 7 * d, y + 6 * d, 3 * d, 3 * d);
          g.fillText(lamp.text, x + 20 * d, y + 10 * d + 0.5);
          return w;
        }
      : undefined;
    world.resumeMap();
  });
  return () => {
    stop();
    world.projectLights = undefined;
    world.drawProject = undefined;
    world.resumeMap();
  };
}
