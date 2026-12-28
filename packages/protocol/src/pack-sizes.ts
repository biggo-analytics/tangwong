// The house server's sizes for the Modern Farm and Modern Exteriors pieces (written by tangwong-art/tools/pack_items.py next to the
// web client's lists). Only the Worker imports this: the web client gets the same numbers from its own lazily loaded lists.

import { registerGrowKinds, registerItemSizes } from './item-sizes';
import animals from './pack/animals.json';
import cropGrowth from './pack/crop-growth.json';
import farmCrops from './pack/farm-crops.json';
import farmFences from './pack/farm-fences.json';
import farmProps from './pack/farm-props.json';

for (const pack of [farmCrops, farmFences, farmProps, animals]) registerItemSizes(pack);
registerGrowKinds(cropGrowth as { id: string; sizes: [number, number][] }[]);
