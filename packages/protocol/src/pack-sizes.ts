// The house server's sizes for the Modern Farm and Modern Exteriors pieces (written by tangwong-art/tools/pack_items.py,
// pack_animals.py and pack_exteriors.py next to the web client's lists). Only the Worker imports this: the web client gets the same
// numbers from its own lazily loaded lists.
import { registerGrowKinds, registerItemSizes } from './item-sizes';
import animals from './pack/animals.json';
import animatedProps from './pack/animated-props.json';
import beach from './pack/beach.json';
import camping from './pack/camping.json';
import cityProps from './pack/city-props.json';
import cropGrowth from './pack/crop-growth.json';
import farmCrops from './pack/farm-crops.json';
import farmFences from './pack/farm-fences.json';
import farmProps from './pack/farm-props.json';
import fireStation from './pack/fire-station.json';
import garageSales from './pack/garage-sales.json';
import garden from './pack/garden.json';
import graveyard from './pack/graveyard.json';
import hotelHospital from './pack/hotel-hospital.json';
import houses from './pack/houses.json';
import military from './pack/military.json';
import officeEx from './pack/office-ex.json';
import police from './pack/police.json';
import pool from './pack/pool.json';
import postOffice from './pack/post-office.json';
import school from './pack/school.json';
import shopping from './pack/shopping.json';
import station from './pack/station.json';
import vehicles from './pack/vehicles.json';
import villas from './pack/villas.json';
import worksite from './pack/worksite.json';

for (const pack of [
  animals,
  animatedProps,
  beach,
  camping,
  cityProps,
  farmCrops,
  farmFences,
  farmProps,
  fireStation,
  garageSales,
  garden,
  graveyard,
  hotelHospital,
  houses,
  military,
  officeEx,
  police,
  pool,
  postOffice,
  school,
  shopping,
  station,
  vehicles,
  villas,
  worksite,
])
  registerItemSizes(pack);
registerGrowKinds(cropGrowth as { id: string; sizes: [number, number][] }[]);
