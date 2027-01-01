import {
  checkCorridor,
  checkLandDel,
  checkPlan,
  checkPrefab,
  checkRoom,
  checkRoomEdit,
  checkRoomMove,
  checkWall,
  checkWallDel,
  defaultPrefabDoors,
  doorAim,
  doorShown,
  doorsIntoOwned,
  opensIntoOwned,
  plusBuilt,
  roomChanged,
  toggleDoor,
} from '@tangwong/protocol';
import { layoutRules } from '@tangwong/protocol/layout-wasm';
import { worldWasm } from '../lib/browser-wasm';

const reference = {
  checkCorridor,
  checkLandDel,
  checkPlan,
  checkPrefab,
  checkRoom,
  checkRoomEdit,
  checkRoomMove,
  checkWall,
  checkWallDel,
  toggleDoor,
};
/** Only the preview needs these: plain TypeScript with or without Wasm. */
const preview = { defaultPrefabDoors, doorAim, doorShown, doorsIntoOwned, opensIntoOwned, plusBuilt, roomChanged };
let loaded: (ReturnType<typeof layoutRules> & typeof preview) | undefined;

/** One adapter per Wasm instance. Every preview still uses the latest room and furniture snapshot. */
export function builderRules() {
  const runtime = worldWasm();
  if (!runtime) return { ...reference, ...preview };
  loaded ??= { ...layoutRules(runtime), ...preview };
  return loaded;
}
