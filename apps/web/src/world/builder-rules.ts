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
let loaded: ReturnType<typeof layoutRules> | undefined;

/** One adapter per Wasm instance. Every preview still uses the latest room and furniture snapshot. */
export function builderRules() {
  const runtime = worldWasm();
  if (!runtime) return reference;
  loaded ??= layoutRules(runtime);
  return loaded;
}
